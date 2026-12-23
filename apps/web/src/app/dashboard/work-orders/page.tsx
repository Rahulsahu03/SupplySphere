'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface WorkOrder {
  id: string;
  workOrderNumber: string;
  status: string;
  plannedQty: string;
  producedQty: string;
  warehouse: { code: string; name: string };
  bomVersion: { versionLabel: string; bom: { code: string; finishedItem: { sku: string; name: string } } };
  reservations: Array<{ id: string; reservedQty: string; issuedQty: string; status: string; item: { sku: string } }>;
}

export default function WorkOrdersPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [bomVersionId, setBomVersionId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [plantId, setPlantId] = useState('');
  const [plannedQty, setPlannedQty] = useState('10');

  const { data: workOrders, isLoading, error } = useQuery({
    queryKey: ['work-orders'],
    queryFn: () => apiFetch<WorkOrder[]>('/work-orders'),
  });

  const { data: boms } = useQuery({
    queryKey: ['boms'],
    queryFn: () => apiFetch<Array<{ id: string; code: string; versions: Array<{ id: string; versionLabel: string; isActive: boolean }> }>>('/boms'),
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<Array<{ id: string; name: string; plant: { id: string }; bins: Array<{ id: string; code: string }> }>>('/warehouses'),
  });

  const createWo = useMutation({
    mutationFn: () =>
      apiFetch('/work-orders', {
        method: 'POST',
        body: JSON.stringify({ plantId, warehouseId, bomVersionId, plannedQty }),
      }),
    onSuccess: () => {
      pushToast('success', 'Work order created with BOM snapshot');
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['work-orders'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const transitionWo = useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: unknown }) =>
      apiFetch(`/work-orders/${id}/${action}`, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      }),
    onSuccess: () => {
      pushToast('success', 'Work order updated');
      qc.invalidateQueries({ queryKey: ['work-orders'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const activeVersions = boms?.flatMap((b) => b.versions.filter((v) => v.isActive).map((v) => ({ id: v.id, label: `${b.code} (${v.versionLabel})` }))) || [];
  const defaultBinId = warehouses?.find((w) => w.bins.length > 0)?.bins[0]?.id || '';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Production Work Orders</h1>
          <p className="text-sm text-slate-500">Atomic material reservation, release, consumption & batch output</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" /> Create Work Order
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createWo.mutate();
          }}
          className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4"
        >
          <select required value={bomVersionId} onChange={(e) => setBomVersionId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select Active BOM...</option>
            {activeVersions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <select
            required
            value={warehouseId}
            onChange={(e) => {
              const wh = warehouses?.find((w) => w.id === e.target.value);
              setWarehouseId(e.target.value);
              if (wh) setPlantId(wh.plant.id);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Material Warehouse...</option>
            {warehouses?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <input required type="number" min={1} value={plannedQty} onChange={(e) => setPlannedQty(e.target.value)} placeholder="Planned Qty" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={createWo.isPending} className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm px-4 py-2">
            Create Work Order
          </button>
        </form>
      )}

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">WO Number</th>
                <th className="px-4 py-3">Finished Item</th>
                <th className="px-4 py-3">Planned / Produced</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workOrders?.map((wo) => (
                <tr key={wo.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{wo.workOrderNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{wo.bomVersion.bom.finishedItem.sku}</div>
                    <div className="text-xs text-slate-500">{wo.bomVersion.bom.code} ({wo.bomVersion.versionLabel})</div>
                  </td>
                  <td className="px-4 py-3 font-semibold">{wo.producedQty} / {wo.plannedQty}</td>
                  <td className="px-4 py-3"><StatusBadge status={wo.status} /></td>
                  <td className="px-4 py-3 flex flex-wrap gap-2">
                    {wo.status === 'PLANNED' && (
                      <button onClick={() => transitionWo.mutate({ id: wo.id, action: 'reserve' })} className="text-xs font-semibold text-blue-600 hover:underline">
                        Reserve Materials
                      </button>
                    )}
                    {wo.status === 'MATERIALS_RESERVED' && (
                      <button onClick={() => transitionWo.mutate({ id: wo.id, action: 'release' })} className="text-xs font-semibold text-indigo-600 hover:underline">
                        Release to Floor
                      </button>
                    )}
                    {wo.status === 'RELEASED' && wo.reservations.length > 0 && (
                      <button
                        onClick={() =>
                          transitionWo.mutate({
                            id: wo.id,
                            action: 'issue-materials',
                            body: {
                              idempotencyKey: `ui-issue-${wo.id}-${Date.now()}`,
                              issues: wo.reservations.map((r) => ({ reservationId: r.id, issuedQty: r.reservedQty })),
                            },
                          })
                        }
                        className="text-xs font-semibold text-amber-600 hover:underline"
                      >
                        Consume Reserved
                      </button>
                    )}
                    {(wo.status === 'RELEASED' || wo.status === 'IN_PROGRESS') && defaultBinId && (
                      <button
                        onClick={() =>
                          transitionWo.mutate({
                            id: wo.id,
                            action: 'complete',
                            body: {
                              idempotencyKey: `ui-complete-${wo.id}-${Date.now()}`,
                              producedQty: wo.plannedQty,
                              binId: defaultBinId,
                            },
                          })
                        }
                        className="text-xs font-semibold text-teal-600 hover:underline"
                      >
                        Complete & Output Batch
                      </button>
                    )}
                    {!['COMPLETED', 'CANCELLED'].includes(wo.status) && (
                      <button onClick={() => transitionWo.mutate({ id: wo.id, action: 'cancel' })} className="text-xs font-semibold text-rose-600 hover:underline">
                        Cancel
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
