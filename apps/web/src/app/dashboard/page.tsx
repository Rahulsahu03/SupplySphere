'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import {
  Building2, ShoppingCart, DollarSign, Package, AlertTriangle,
  Factory, CheckCircle2, ShieldAlert, Truck, Activity,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { LoadingSkeleton, ErrorState } from '@/components/ui/States';

interface DashboardData {
  kpis: {
    totalSuppliers: number;
    activePurchaseOrders: number;
    inventoryValue: number;
    rawMaterialAvailable: number;
    lowStockAlerts: number;
    activeWorkOrders: number;
    productionOutput: number;
    qualityPassRate: number;
    pendingInspections: number;
    dispatchPerformance: number;
  };
  supplierPerformance: Array<{
    name: string;
    deliveryReliability: number;
    qualityAcceptance: number;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    user?: { fullName: string; role: { name: string } } | null;
  }>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-kpis'],
    queryFn: () => apiFetch<DashboardData>('/analytics/dashboard'),
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data) return null;

  const kpis = [
    { label: 'Active Suppliers', value: data.kpis.totalSuppliers, icon: Building2, accent: 'text-blue-600 bg-blue-50' },
    { label: 'Active Purchase Orders', value: data.kpis.activePurchaseOrders, icon: ShoppingCart, accent: 'text-teal-600 bg-teal-50' },
    { label: 'Inventory Valuation', value: `$${data.kpis.inventoryValue.toLocaleString()}`, icon: DollarSign, accent: 'text-emerald-600 bg-emerald-50' },
    { label: 'Raw Material Available', value: data.kpis.rawMaterialAvailable.toLocaleString(), icon: Package, accent: 'text-indigo-600 bg-indigo-50' },
    { label: 'Low Stock Alerts', value: data.kpis.lowStockAlerts, icon: AlertTriangle, accent: 'text-amber-600 bg-amber-50' },
    { label: 'Active Work Orders', value: data.kpis.activeWorkOrders, icon: Factory, accent: 'text-blue-600 bg-blue-50' },
    { label: 'Production Output', value: data.kpis.productionOutput.toLocaleString(), icon: Activity, accent: 'text-teal-600 bg-teal-50' },
    { label: 'Quality Pass Rate', value: `${data.kpis.qualityPassRate}%`, icon: CheckCircle2, accent: 'text-emerald-600 bg-emerald-50' },
    { label: 'Pending Inspections', value: data.kpis.pendingInspections, icon: ShieldAlert, accent: 'text-orange-600 bg-orange-50' },
    { label: 'Dispatch Performance', value: `${data.kpis.dispatchPerformance}%`, icon: Truck, accent: 'text-cyan-600 bg-cyan-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {user?.role === 'SUPPLIER' ? 'Supplier Portal Dashboard' : 'Executive Operations Dashboard'}
          </h1>
          <p className="text-sm text-slate-500">
            Signed in as <span className="font-semibold text-slate-700">{user?.fullName}</span> ({user?.role.replace(/_/g, ' ')})
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <div className={`p-2 rounded-xl ${kpi.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{kpi.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Supplier Delivery Reliability & Quality Acceptance (%)</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.supplierPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis domain={[80, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="deliveryReliability" name="Delivery Reliability %" fill="#2563eb" radius={[6, 6, 0, 0]} />
                <Bar dataKey="qualityAcceptance" name="Quality Acceptance %" fill="#0d9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Recent Audit Activities</h2>
          <div className="space-y-3 max-h-72 overflow-y-auto">
            {data.recentActivities.map((act) => (
              <div key={act.id} className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-blue-700">{act.action.replace(/_/g, ' ')}</span>
                  <span className="text-[11px] text-slate-400">{new Date(act.createdAt).toLocaleTimeString()}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  {act.entityType} • {act.user?.fullName || 'System'}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
