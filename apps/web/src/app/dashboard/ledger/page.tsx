'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface LedgerEntry {
  id: string;
  batchNumber: string;
  movementType: string;
  quantityDelta: string;
  balanceAfter: string;
  referenceType: string;
  notes: string | null;
  createdAt: string;
  warehouse: { code: string };
  bin: { code: string };
  item: { sku: string; name: string };
  createdBy: { fullName: string };
}

export default function StockLedgerPage() {
  const [batchFilter, setBatchFilter] = useState('');
  const { data: entries, isLoading, error } = useQuery({
    queryKey: ['stock-ledger', batchFilter],
    queryFn: () => apiFetch<LedgerEntry[]>(`/stock-ledger${batchFilter ? `?batchNumber=${encodeURIComponent(batchFilter)}` : ''}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Immutable Inventory Ledger</h1>
          <p className="text-sm text-slate-500">Full batch traceability & auditable stock movement history</p>
        </div>
        <input
          type="search"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          placeholder="Filter by Batch Number..."
          className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm w-64"
        />
      </div>

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Movement</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Delta</th>
                <th className="px-4 py-3">Balance After</th>
                <th className="px-4 py-3">User</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries?.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 text-xs text-slate-500">{new Date(e.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3"><StatusBadge status={e.movementType} /></td>
                  <td className="px-4 py-3 font-mono text-xs">{e.item.sku}</td>
                  <td className="px-4 py-3 font-mono text-xs">{e.batchNumber}</td>
                  <td className={`px-4 py-3 font-semibold ${Number(e.quantityDelta) >= 0 ? 'text-teal-700' : 'text-rose-700'}`}>
                    {Number(e.quantityDelta) >= 0 ? `+${e.quantityDelta}` : e.quantityDelta}
                  </td>
                  <td className="px-4 py-3 font-semibold">{e.balanceAfter}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{e.createdBy.fullName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
