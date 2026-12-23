'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';

interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string | null;
  createdAt: string;
  user: { fullName: string; email: string } | null;
}

export default function AuditPage() {
  const { data: logs, isLoading, error } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<AuditItem[]>('/audit'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Audit Trail</h1>
        <p className="text-sm text-slate-500">Immutable record of approvals, stock adjustments, quality releases & logins</p>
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
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs?.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 text-xs text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-700">{log.action}</td>
                  <td className="px-4 py-3 text-xs">{log.entityType}</td>
                  <td className="px-4 py-3 text-xs">{log.user?.fullName || 'System'}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-400">{log.requestId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
