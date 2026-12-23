'use client';

import React, { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Calculator } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { StatusBadge } from '@/components/ui/Badge';

interface MrpOutput {
  finished_sku: string;
  production_quantity: number;
  materials: Array<{
    sku: string;
    name: string;
    gross_requirement: number;
    available_stock: number;
    net_shortage: number;
    reorder_point: number;
    suggested_order_qty: number;
    explanation?: string;
  }>;
  assumptions?: string[];
}

export default function PlanningPage() {
  const { pushToast } = useToast();
  const [bomVersionId, setBomVersionId] = useState('');
  const [plannedQty, setPlannedQty] = useState('250');
  const [mrpResult, setMrpResult] = useState<MrpOutput | null>(null);

  const { data: boms } = useQuery({
    queryKey: ['boms'],
    queryFn: () => apiFetch<Array<{ id: string; code: string; name: string; versions: Array<{ id: string; versionLabel: string; isActive: boolean }> }>>('/boms'),
  });

  const runMrp = useMutation({
    mutationFn: () =>
      apiFetch<MrpOutput>('/analytics/mrp/run', {
        method: 'POST',
        body: JSON.stringify({ bomVersionId, plannedQty: Number(plannedQty) }),
      }),
    onSuccess: (data) => {
      setMrpResult(data);
      pushToast('success', 'MRP calculation completed');
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const activeVersions =
    boms?.flatMap((b) => b.versions.filter((v) => v.isActive).map((v) => ({ id: v.id, label: `${b.code} (${v.versionLabel}) — ${b.name}` }))) || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">MRP & Production Planning</h1>
        <p className="text-sm text-slate-500">Material Requirement Planning, shortage detection, reorder points & capacity baseline</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runMrp.mutate();
        }}
        className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <select required value={bomVersionId} onChange={(e) => setBomVersionId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select Active BOM Version...</option>
          {activeVersions.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
        <input required type="number" min={1} value={plannedQty} onChange={(e) => setPlannedQty(e.target.value)} placeholder="Target Production Qty" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <button type="submit" disabled={runMrp.isPending} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-2">
          <Calculator className="h-4 w-4" /> {runMrp.isPending ? 'Calculating...' : 'Run MRP Explosion'}
        </button>
      </form>

      {mrpResult && (
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              MRP Explosion: {mrpResult.finished_sku} ({mrpResult.production_quantity} units)
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3">Gross Req</th>
                  <th className="px-4 py-3">Available</th>
                  <th className="px-4 py-3">Net Shortage</th>
                  <th className="px-4 py-3">Reorder Point</th>
                  <th className="px-4 py-3">Suggested PO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mrpResult.materials.map((m) => (
                  <tr key={m.sku}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{m.sku}</td>
                    <td className="px-4 py-3">{m.name}</td>
                    <td className="px-4 py-3 font-semibold">{m.gross_requirement}</td>
                    <td className="px-4 py-3 text-teal-700 font-semibold">{m.available_stock}</td>
                    <td className="px-4 py-3">
                      {m.net_shortage > 0 ? <StatusBadge status="FAILED" /> : <StatusBadge status="PASSED" />}
                      <span className="ml-2 font-semibold">{m.net_shortage}</span>
                    </td>
                    <td className="px-4 py-3">{m.reorder_point}</td>
                    <td className="px-4 py-3 font-bold text-blue-700">{m.suggested_order_qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
