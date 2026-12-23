'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface DispatchOrder {
  id: string;
  dispatchNumber: string;
  customerName: string;
  carrierName: string;
  trackingNumber: string | null;
  status: string;
}

export default function DispatchPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [customerName, setCustomerName] = useState('Pacific Robotics Inc');
  const [destinationAddress, setDestinationAddress] = useState('900 Automation Blvd, Seattle, WA');
  const [carrierName, setCarrierName] = useState('FedEx Freight Sandbox');
  const [batchId, setBatchId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [binId, setBinId] = useState('');
  const [quantity, setQuantity] = useState('5');

  const { data: dispatches, isLoading, error } = useQuery({
    queryKey: ['dispatches'],
    queryFn: () => apiFetch<DispatchOrder[]>('/dispatch'),
  });

  const { data: batches } = useQuery({
    queryKey: ['batches'],
    queryFn: () => apiFetch<Array<{ id: string; batchNumber: string; qualityStatus: string }>>('/batches'),
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<Array<{ id: string; name: string; bins: Array<{ id: string; code: string }> }>>('/warehouses'),
  });

  const createDispatch = useMutation({
    mutationFn: () =>
      apiFetch('/dispatch', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId,
          customerName,
          destinationAddress,
          carrierName,
          idempotencyKey: `ui-dsp-${batchId}-${Date.now()}`,
          lines: [{ batchId, binId, quantity }],
        }),
      }),
    onSuccess: () => {
      pushToast('success', 'Dispatch order packed');
      qc.invalidateQueries({ queryKey: ['dispatches'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const confirmDispatch = useMutation({
    mutationFn: (id: string) => apiFetch(`/dispatch/${id}/confirm`, { method: 'POST' }),
    onSuccess: () => {
      pushToast('success', 'Dispatch confirmed & inventory deducted');
      qc.invalidateQueries({ queryKey: ['dispatches'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const selectedWhBins = warehouses?.find((w) => w.id === warehouseId)?.bins || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dispatch Management</h1>
        <p className="text-sm text-slate-500">Quality-gated finished goods dispatch & shipping sandbox integration</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createDispatch.mutate();
        }}
        className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer Name" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <input required value={destinationAddress} onChange={(e) => setDestinationAddress(e.target.value)} placeholder="Destination Address" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <input required value={carrierName} onChange={(e) => setCarrierName(e.target.value)} placeholder="Carrier" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <select required value={batchId} onChange={(e) => setBatchId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select Batch (Released Only)...</option>
          {batches?.map((b) => <option key={b.id} value={b.id}>{b.batchNumber} ({b.qualityStatus})</option>)}
        </select>
        <select required value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setBinId(''); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select Warehouse...</option>
          {warehouses?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <div className="flex gap-2">
          <select required value={binId} onChange={(e) => setBinId(e.target.value)} className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="">Bin...</option>
            {selectedWhBins.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
          </select>
          <input required type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" disabled={createDispatch.isPending} className="md:col-span-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm px-4 py-2">
          Create Dispatch Order
        </button>
      </form>

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Dispatch #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Carrier / Tracking</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dispatches?.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{d.dispatchNumber}</td>
                  <td className="px-4 py-3">{d.customerName}</td>
                  <td className="px-4 py-3 text-xs">{d.carrierName} • {d.trackingNumber}</td>
                  <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                  <td className="px-4 py-3">
                    {d.status === 'PACKED' && (
                      <button onClick={() => confirmDispatch.mutate(d.id)} className="text-xs font-semibold text-blue-600 hover:underline">
                        Confirm Dispatch
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
