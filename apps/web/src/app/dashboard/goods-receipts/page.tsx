'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { LoadingSkeleton, EmptyState, ErrorState } from '@/components/ui/States';

interface PO {
  id: string;
  poNumber: string;
  status: string;
  warehouse: { id: string; code: string; name: string };
  lines: Array<{ id: string; orderedQty: string; receivedQty: string; item: { sku: string; name: string } }>;
}

export default function GoodsReceiptsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [selectedPoId, setSelectedPoId] = useState('');
  const [selectedLineId, setSelectedLineId] = useState('');
  const [binId, setBinId] = useState('');
  const [qty, setQty] = useState('10');

  const { data: receipts, isLoading, error } = useQuery({
    queryKey: ['goods-receipts'],
    queryFn: () => apiFetch<Array<{ id: string; receiptNumber: string; receivedAt: string; purchaseOrder: { poNumber: string }; warehouse: { code: string } }>>('/goods-receipts'),
  });

  const { data: pos } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => apiFetch<PO[]>('/purchase-orders'),
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<Array<{ id: string; bins: Array<{ id: string; code: string }> }>>('/warehouses'),
  });

  const receivablePos = pos?.filter((p) => ['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(p.status)) || [];
  const activePo = receivablePos.find((p) => p.id === selectedPoId);
  const targetBins = warehouses?.find((w) => w.id === activePo?.warehouse.id)?.bins || [];

  const receiveMutation = useMutation({
    mutationFn: () =>
      apiFetch('/goods-receipts', {
        method: 'POST',
        body: JSON.stringify({
          purchaseOrderId: selectedPoId,
          warehouseId: activePo?.warehouse.id,
          idempotencyKey: `ui-gr-${selectedPoId}-${selectedLineId}-${Date.now()}`,
          lines: [{ purchaseOrderLineId: selectedLineId, binId, receivedQty: qty }],
        }),
      }),
    onSuccess: () => {
      pushToast('success', 'Goods receipt posted & inventory ledger updated');
      qc.invalidateQueries({ queryKey: ['goods-receipts'] });
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Goods Receipt</h1>
        <p className="text-sm text-slate-500">Idempotent receiving against approved POs with batch generation & bin allocation</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          receiveMutation.mutate();
        }}
        className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-4"
      >
        <select required value={selectedPoId} onChange={(e) => { setSelectedPoId(e.target.value); setSelectedLineId(''); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select Receivable PO...</option>
          {receivablePos.map((p) => <option key={p.id} value={p.id}>{p.poNumber} ({p.status})</option>)}
        </select>
        <select required value={selectedLineId} onChange={(e) => setSelectedLineId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select PO Line...</option>
          {activePo?.lines.map((l) => (
            <option key={l.id} value={l.id}>{l.item.sku} (Ord: {l.orderedQty}, Recv: {l.receivedQty})</option>
          ))}
        </select>
        <select required value={binId} onChange={(e) => setBinId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select Target Bin...</option>
          {targetBins.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
        </select>
        <input required type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty Received" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <button type="submit" disabled={receiveMutation.isPending} className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm px-4 py-2">
          {receiveMutation.isPending ? 'Posting...' : 'Post Receipt'}
        </button>
      </form>

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : !receipts?.length ? (
        <EmptyState title="No goods receipts yet" description="Post a goods receipt above to receive materials into warehouse bins." />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Receipt #</th>
                <th className="px-4 py-3">PO Number</th>
                <th className="px-4 py-3">Warehouse</th>
                <th className="px-4 py-3">Received At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{r.receiptNumber}</td>
                  <td className="px-4 py-3">{r.purchaseOrder.poNumber}</td>
                  <td className="px-4 py-3">{r.warehouse.code}</td>
                  <td className="px-4 py-3 text-slate-500">{new Date(r.receivedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
