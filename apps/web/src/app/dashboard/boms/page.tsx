'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth, useToast } from '@/components/Providers';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface BomItem {
  id: string;
  code: string;
  name: string;
  finishedItem: { id: string; sku: string; name: string };
  versions: Array<{
    id: string;
    versionLabel: string;
    isActive: boolean;
    totalUnitCost: string;
    lines: Array<{
      id: string;
      quantityPerUnit: string;
      scrapAllowancePct: string;
      componentItem: { sku: string; name: string };
      unit: { code: string };
    }>;
  }>;
}

export default function BomsPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [versionLabel, setVersionLabel] = useState('v2.0');
  const [finishedItemId, setFinishedItemId] = useState('');
  const [componentItemId, setComponentItemId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [qtyPerUnit, setQtyPerUnit] = useState('2');
  const [scrapPct, setScrapPct] = useState('2');

  const { data: boms, isLoading, error } = useQuery({
    queryKey: ['boms'],
    queryFn: () => apiFetch<BomItem[]>('/boms'),
  });

  const { data: items } = useQuery({
    queryKey: ['items'],
    queryFn: () => apiFetch<Array<{ id: string; sku: string; name: string; itemType: string; baseUnit: { id: string; code: string } }>>('/items'),
    enabled: hasPermission('bom:write'),
  });

  const createBom = useMutation({
    mutationFn: () =>
      apiFetch('/boms', {
        method: 'POST',
        body: JSON.stringify({
          finishedItemId,
          code,
          name,
          versionLabel,
          lines: [{ componentItemId, unitId, quantityPerUnit: qtyPerUnit, scrapAllowancePct: scrapPct }],
        }),
      }),
    onSuccess: () => {
      pushToast('success', 'BOM version created');
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['boms'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bill of Materials (BOM)</h1>
          <p className="text-sm text-slate-500">Versioned product structures, scrap allowances & unit cost rollups</p>
        </div>
        {hasPermission('bom:write') && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" /> New BOM Version
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createBom.mutate();
          }}
          className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4"
        >
          <input required placeholder="BOM Code (e.g. BOM-SERVO-500)" value={code} onChange={(e) => setCode(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="BOM Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Version (e.g. v2.0)" value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <select required value={finishedItemId} onChange={(e) => setFinishedItemId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="">Finished Good...</option>
            {items?.filter((i) => i.itemType === 'FINISHED_GOOD').map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>)}
          </select>
          <select
            required
            value={componentItemId}
            onChange={(e) => {
              const comp = items?.find((i) => i.id === e.target.value);
              setComponentItemId(e.target.value);
              if (comp) setUnitId(comp.baseUnit.id);
            }}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Raw Material / Component...</option>
            {items?.filter((i) => i.itemType !== 'FINISHED_GOOD').map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>)}
          </select>
          <input required type="number" step="0.01" value={qtyPerUnit} onChange={(e) => setQtyPerUnit(e.target.value)} placeholder="Qty per Unit" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required type="number" step="0.01" value={scrapPct} onChange={(e) => setScrapPct(e.target.value)} placeholder="Scrap %" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={createBom.isPending} className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm px-4 py-2">
            Save BOM Version
          </button>
        </form>
      )}

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : (
        <div className="space-y-4">
          {boms?.map((bom) => (
            <div key={bom.id} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{bom.code} — {bom.name}</h2>
                  <p className="text-xs text-slate-500">Finished Item: {bom.finishedItem.sku} ({bom.finishedItem.name})</p>
                </div>
              </div>
              <div className="space-y-3">
                {bom.versions.map((ver) => (
                  <div key={ver.id} className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-800">{ver.versionLabel}</span>
                        <StatusBadge status={ver.isActive ? 'RELEASED' : 'CANCELLED'} />
                      </div>
                      <span className="text-xs font-semibold text-slate-700">Unit Cost: ${ver.totalUnitCost}</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                      {ver.lines.map((line) => (
                        <div key={line.id} className="rounded-lg bg-white p-2.5 border border-slate-200">
                          <span className="font-mono font-semibold text-blue-700">{line.componentItem.sku}</span>
                          <p className="text-slate-700 truncate">{line.componentItem.name}</p>
                          <p className="text-slate-500 mt-1">
                            {line.quantityPerUnit} {line.unit.code} / unit (+{line.scrapAllowancePct}% scrap)
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
