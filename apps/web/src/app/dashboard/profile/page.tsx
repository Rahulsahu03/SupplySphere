'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';

interface Profile {
  email: string;
  fullName: string;
  approvalLimit: string | null;
  role: { name: string; description: string; approvalLimit: string | null };
  supplier: { code: string; name: string } | null;
  scopes: Array<{
    id: string;
    plant: { code: string; name: string } | null;
    warehouse: { code: string; name: string } | null;
    department: { code: string; name: string } | null;
  }>;
}

export default function ProfilePage() {
  const { data: profile, isLoading, error } = useQuery({
    queryKey: ['my-profile'],
    queryFn: () => apiFetch<Profile>('/users/profile'),
  });

  if (isLoading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!profile) return null;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">User Profile & Authorization Scopes</h1>
        <p className="text-sm text-slate-500">RBAC role, approval limit, and assigned plant/warehouse/department permissions</p>
      </div>

      <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-xs text-slate-500 uppercase">Full Name</span>
            <p className="font-semibold text-slate-900">{profile.fullName}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 uppercase">Email</span>
            <p className="font-semibold text-slate-900">{profile.email}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 uppercase">Role</span>
            <p className="font-semibold text-blue-700">{profile.role.name}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 uppercase">Approval Limit</span>
            <p className="font-semibold text-teal-700">
              {profile.approvalLimit || profile.role.approvalLimit ? `$${Number(profile.approvalLimit || profile.role.approvalLimit).toLocaleString()}` : 'N/A'}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">Assigned Operational Scopes</h3>
          {profile.scopes.length ? (
            <div className="space-y-2">
              {profile.scopes.map((s) => (
                <div key={s.id} className="rounded-xl bg-slate-50 p-3 text-xs border border-slate-200">
                  Plant: <strong>{s.plant?.code || 'ALL'}</strong> • Warehouse: <strong>{s.warehouse?.code || 'ALL'}</strong> • Dept: <strong>{s.department?.code || 'ALL'}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {profile.supplier ? `Isolated to Supplier: ${profile.supplier.name} (${profile.supplier.code})` : 'Enterprise-wide scope'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
