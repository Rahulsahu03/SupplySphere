'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/Providers';
import { LoadingSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { StatusBadge } from '@/components/ui/Badge';

interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  leadTimeDays: number;
  deliveryReliability: string;
  qualityAcceptancePct: string;
  isActive: boolean;
}

export default function SuppliersPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    code: '', name: '', category: 'Metals & Alloys', contactName: '',
    contactEmail: '', contactPhone: '+1-555-0100', leadTimeDays: 5, address: '100 Industrial Way',
  });

  const { data: suppliers, isLoading, error } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<Supplier[]>('/suppliers'),
  });

  const createMutation = useMutation({
    mutationFn: (body: typeof form) => apiFetch('/suppliers', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      pushToast('success', 'Supplier created successfully');
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (s: Supplier) => apiFetch(`/suppliers/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.isActive }) }),
    onSuccess: () => {
      pushToast('info', 'Supplier status updated');
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (e: Error) => pushToast('error', e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Supplier Management</h1>
          <p className="text-sm text-slate-500">Vendor master, lead times, delivery reliability & quality metrics</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" /> Add Supplier
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate({ ...form, leadTimeDays: Number(form.leadTimeDays) });
          }}
          className="rounded-2xl bg-white p-5 border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4"
        >
          <input required placeholder="Code (e.g. SUP-TITAN)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Company Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Contact Name" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required type="email" placeholder="Contact Email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Phone" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <input required type="number" min={1} placeholder="Lead Time (days)" value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" disabled={createMutation.isPending} className="rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm px-4 py-2">
            {createMutation.isPending ? 'Saving...' : 'Save Supplier'}
          </button>
        </form>
      )}

      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : !suppliers?.length ? (
        <EmptyState title="No suppliers found" description="Add your first industrial supplier to start procurement." />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Lead Time</th>
                <th className="px-4 py-3">Reliability</th>
                <th className="px-4 py-3">Quality</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{s.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{s.name}</div>
                    <div className="text-xs text-slate-500">{s.contactName} • {s.contactEmail}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{s.category}</td>
                  <td className="px-4 py-3">{s.leadTimeDays} days</td>
                  <td className="px-4 py-3 font-semibold text-blue-700">{s.deliveryReliability}%</td>
                  <td className="px-4 py-3 font-semibold text-teal-700">{s.qualityAcceptancePct}%</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={s.isActive ? 'RELEASED' : 'CANCELLED'} />
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => toggleMutation.mutate(s)} className="text-xs font-semibold text-blue-600 hover:underline">
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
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
