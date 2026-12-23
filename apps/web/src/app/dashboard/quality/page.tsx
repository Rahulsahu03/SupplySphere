'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface Batch {
  id: string;
  batchNumber: string;
  quantity: string;
  qualityStatus: string;
  item: { sku: string; name: string };
  workOrder: { workOrderNumber: string };
}

export default function QualityPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [outcome, setOutcome] = useState<'PASSED' | 'ON_HOLD' | 'FAILED'>('PASSED');
  const [notes, setNotes] = useState('Dimensional & electrical load verified');

  const { data: batches, isLoading, error } = useQuery({
    queryKey: ['batches'],
    queryFn: () => apiFetch<Batch[]>('/batches'),
  });

  const inspectMutation = useMutation({
    mutationFn: () =>
      apiFetch('/quality/inspections', {
        method: 'POST',
        body: JSON.stringify({
          batchId: selectedBatchId,
          outcome,
          rejectionReason: outcome !== 'PASSED' ? notes : undefined,
          notes,
          checklist: [
            { criterion: 'Torque Load Endurance', passed: outcome === 'PASSED', measuredValue: '12.5 Nm' },
            { criterion: 'Insulation Resistance', passed: outcome === 'PASSED', measuredValue: '500 MOhm' },
          ],
        }),
      }),
    onSuccess: () => {
      pushToast('success', 'Quality inspection recorded');
      qc.invalidateQueries({ queryKey: ['batches'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const releaseMutation = useMutation({
    mutationFn: (batchId: string) => apiFetch(`/quality/batches/${batchId}/release`, { method: 'POST' }),
    onSuccess: () => {
      pushToast('success', 'Batch released for dispatch');
      qc.invalidateQueries({ queryKey: ['batches'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quality Control & Batch Release</h1>
        <p className="text-sm text-slate-500">Inspection checklists, quality holds & dispatch release gating</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          inspectMutation.mutate();
        }}
        className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4"
      >
        <select required value={selectedBatchId} onChange={(e) => setSelectedBatchId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="">Select Production Batch...</option>
          {batches?.map((b) => <option key={b.id} value={b.id}>{b.batchNumber} ({b.qualityStatus})</option>)}
        </select>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value as 'PASSED' | 'ON_HOLD' | 'FAILED')} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="PASSED">PASSED</option>
          <option value="ON_HOLD">ON_HOLD</option>
          <option value="FAILED">FAILED</option>
        </select>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Inspection notes / reason" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <button type="submit" disabled={inspectMutation.isPending} className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-2">
          Record Inspection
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
                <th className="px-4 py-3">Batch Number</th>
                <th className="px-4 py-3">Work Order</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Quality Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches?.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{b.batchNumber}</td>
                  <td className="px-4 py-3 font-mono text-xs">{b.workOrder.workOrderNumber}</td>
                  <td className="px-4 py-3">{b.item.sku} — {b.item.name}</td>
                  <td className="px-4 py-3 font-semibold">{b.quantity}</td>
                  <td className="px-4 py-3"><StatusBadge status={b.qualityStatus} /></td>
                  <td className="px-4 py-3">
                    {b.qualityStatus !== 'RELEASED' && b.qualityStatus !== 'FAILED' && (
                      <button onClick={() => releaseMutation.mutate(b.id)} className="text-xs font-semibold text-teal-600 hover:underline">
                        Release Batch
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
