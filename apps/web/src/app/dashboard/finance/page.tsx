'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { apiFetch } from '@/lib/api';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';

interface FinanceData {
  totalExpenditure: string;
  approvedPurchaseValue: string;
  pendingApprovals: number;
  supplierExpenditure: Array<{ supplier: string; amount: number }>;
}

export default function FinancePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['finance-summary'],
    queryFn: () => apiFetch<FinanceData>('/analytics/finance'),
  });

  if (isLoading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Finance & Valuation Dashboard</h1>
        <p className="text-sm text-slate-500">Purchase expenditure, approval queue & supplier spend analysis (no live banking)</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <span className="text-xs font-medium text-slate-500">Total PO Expenditure</span>
          <p className="mt-2 text-3xl font-bold text-slate-900">${Number(data.totalExpenditure).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <span className="text-xs font-medium text-slate-500">Approved Purchase Value</span>
          <p className="mt-2 text-3xl font-bold text-teal-700">${Number(data.approvedPurchaseValue).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <span className="text-xs font-medium text-slate-500">Pending PO Approvals</span>
          <p className="mt-2 text-3xl font-bold text-amber-600">{data.pendingApprovals}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">Expenditure by Supplier ($)</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.supplierExpenditure}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="supplier" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="amount" fill="#0d9488" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
