'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth, useToast } from '@/components/Providers';
import { LoadingSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  totalAmount: string;
  createdAt: string;
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  lines: Array<{ id: string; orderedQty: string; receivedQty: string; unitPrice: string; item: { sku: string; name: string } }>;
}

export default function PurchaseOrdersPage() {
  const qc = useQueryClient();
  const { user, hasPermission } = useAuth();
  const { pushToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [plantId, setPlantId] = useState('');
  const [itemId, setItemId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [qty, setQty] = useState('50');
  const [price, setPrice] = useState('42.50');

  const { data: orders, isLoading, error } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => apiFetch<PurchaseOrder[]>('/purchase-orders'),
  });

  const { data: suppliers } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<Array<{ id: string; name: string }>>('/suppliers'),
    enabled: hasPermission('po:write'),
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<Array<{ id: string; name: string; plant: { id: string } }>>('/warehouses'),
    enabled: hasPermission('po:write'),
  });

  const { data: items } = useQuery({
    queryKey: ['items'],
    queryFn: () => apiFetch<Array<{ id: string; sku: string; name: string; baseUnit: { id: string; code: string }; standardCost: string }>>('/items'),
    enabled: hasPermission('po:write'),
  });

  const createPo = useMutation({
    mutationFn: () =>
      apiFetch('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId,
          plantId,
          warehouseId,
          lines: [{ itemId, unitId, orderedQty: qty, unitPrice: price }],
        }),
      }),
    onSuccess: () => {
      pushToast('success', 'Purchase order created');
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) =>
      apiFetch(`/purchase-orders/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => {
      pushToast('success', 'Purchase order status updated');
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Purchase Orders</h1>
          <p className="text-sm text-slate-500">
            {user?.role === 'SUPPLIER' ? 'Supplier Portal: Your isolated purchase orders' : 'Procurement lifecycle, approval limits & supplier confirmation'}
          </p>
        </div>
        {hasPermission('po:write') && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" /> New Purchase Order
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPo.mutate();
          }}
          className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select Supplier...</option>
            {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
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
            <option value="">Select Target Warehouse...</option>
            {warehouses?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <select
            required
            value={itemId}
            onChange={(e) => {
              const it = items?.find((i) => i.id === e.target.value);
              setItemId(e.target.value);
              if (it) {
                setUnitId(it.baseUnit.id);
                setPrice(it.standardCost);
              }
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Material...</option>
            {items?.map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>)}
          </select>
          <input required type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Quantity" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Unit Price" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={createPo.isPending} className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm px-4 py-2">
            Create Draft PO
          </button>
        </form>
      )}

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : !orders?.length ? (
        <EmptyState title="No purchase orders" description="Create a purchase order to begin procurement." />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">PO Number</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Warehouse</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((po) => (
                <tr key={po.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">{po.poNumber}</td>
                  <td className="px-4 py-3">{po.supplier.name}</td>
                  <td className="px-4 py-3 text-slate-600">{po.warehouse.code}</td>
                  <td className="px-4 py-3 font-semibold">${Number(po.totalAmount).toLocaleString()}</td>
                  <td className="px-4 py-3"><StatusBadge status={po.status} /></td>
                  <td className="px-4 py-3 flex flex-wrap gap-2">
                    {po.status === 'DRAFT' && hasPermission('po:write') && (
                      <button onClick={() => actionMutation.mutate({ id: po.id, action: 'submit' })} className="text-xs font-semibold text-blue-600 hover:underline">Submit</button>
                    )}
                    {po.status === 'SUBMITTED' && hasPermission('po:approve') && (
                      <button onClick={() => actionMutation.mutate({ id: po.id, action: 'approve' })} className="text-xs font-semibold text-teal-600 hover:underline">Approve</button>
                    )}
                    {po.status === 'APPROVED' && hasPermission('po:write') && (
                      <button onClick={() => actionMutation.mutate({ id: po.id, action: 'send' })} className="text-xs font-semibold text-indigo-600 hover:underline">Send to Supplier</button>
                    )}
                    {po.status === 'SENT' && hasPermission('po:confirm') && (
                      <button onClick={() => actionMutation.mutate({ id: po.id, action: 'confirm' })} className="text-xs font-semibold text-emerald-600 hover:underline">Confirm Order</button>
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
