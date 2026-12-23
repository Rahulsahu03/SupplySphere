'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { LoadingSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface Balance {
  id: string;
  batchNumber: string;
  onHandQty: string;
  reservedQty: string;
  availableQty: string;
  isLowStock: boolean;
  warehouse: { code: string; name: string };
  bin: { code: string; zone: string };
  item: { sku: string; name: string; itemType: string; baseUnit: { code: string } };
}

export default function WarehousePage() {
  const { data: balances, isLoading, error } = useQuery({
    queryKey: ['inventory-balances'],
    queryFn: () => apiFetch<Balance[]>('/inventory'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Warehouses & Inventory Balances</h1>
        <p className="text-sm text-slate-500">Real-time bin-level stock: Available = On-Hand minus Active Reservations</p>
      </div>

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : !balances?.length ? (
        <EmptyState title="No inventory balances" description="Receive goods or complete work orders to populate warehouse stock." />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Warehouse / Bin</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">On-Hand</th>
                <th className="px-4 py-3">Reserved</th>
                <th className="px-4 py-3">Available</th>
                <th className="px-4 py-3">Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{b.item.sku}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{b.item.name}</div>
                    <div className="text-xs text-slate-500">{b.item.itemType.replace(/_/g, ' ')}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{b.warehouse.code} / {b.bin.code}</td>
                  <td className="px-4 py-3 font-mono text-xs">{b.batchNumber}</td>
                  <td className="px-4 py-3 font-semibold">{Number(b.onHandQty)} {b.item.baseUnit.code}</td>
                  <td className="px-4 py-3 text-amber-700">{Number(b.reservedQty)}</td>
                  <td className="px-4 py-3 font-bold text-teal-700">{Number(b.availableQty)}</td>
                  <td className="px-4 py-3">
                    {b.isLowStock ? <StatusBadge status="ON_HOLD" /> : <StatusBadge status="PASSED" />}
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
