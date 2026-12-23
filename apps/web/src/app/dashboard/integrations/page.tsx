'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { StatusBadge } from '@/components/ui/Badge';

export default function IntegrationsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [barcode, setBarcode] = useState('RM-ALU-HSG-01');
  const [scanResult, setScanResult] = useState<unknown>(null);

  const { data } = useQuery({
    queryKey: ['integration-events'],
    queryFn: () => apiFetch<{ events: Array<{ id: string; source: string; eventType: string; status: string; attempts: number }> }>('/integrations/events'),
  });

  const scanMutation = useMutation({
    mutationFn: () => apiFetch(`/integrations/barcode/${encodeURIComponent(barcode)}`),
    onSuccess: (res) => setScanResult(res),
    onError: (e: Error) => pushToast('error', e.message),
  });

  const ediMutation = useMutation({
    mutationFn: () =>
      apiFetch('/integrations/import/edi-po', {
        method: 'POST',
        body: JSON.stringify({ ediPayload: 'ISA*00*...~ST*850*0001~BEG*00*NE*PO-EDI-99~SE*3*0001~' }),
      }),
    onSuccess: () => {
      pushToast('success', 'EDI 850 sandbox order imported');
      qc.invalidateQueries({ queryKey: ['integration-events'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Supply Chain Integrations (Sandbox)</h1>
        <p className="text-sm text-slate-500">Barcode/QR scanner, EDI 850 import, CSV export & webhook queue</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Barcode / QR Lookup</h2>
          <div className="flex gap-2">
            <input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Scan SKU or Batch..." />
            <button onClick={() => scanMutation.mutate()} className="rounded-xl bg-blue-600 text-white px-4 py-2 text-sm font-semibold">Scan</button>
          </div>
          {Boolean(scanResult) && (
            <pre className="rounded-xl bg-slate-900 text-teal-300 p-3 text-xs overflow-x-auto">{JSON.stringify(scanResult, null, 2)}</pre>
          )}
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">EDI 850 Sandbox & Exports</h2>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => ediMutation.mutate()} className="rounded-xl bg-teal-600 text-white px-4 py-2 text-sm font-semibold">
              Import Sample EDI 850
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Event Type</th>
              <th className="px-4 py-3">Attempts</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.events.map((ev) => (
              <tr key={ev.id}>
                <td className="px-4 py-3 font-mono text-xs">{ev.source}</td>
                <td className="px-4 py-3">{ev.eventType}</td>
                <td className="px-4 py-3">{ev.attempts}</td>
                <td className="px-4 py-3"><StatusBadge status={ev.status === 'PROCESSED' ? 'PASSED' : 'PENDING'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
