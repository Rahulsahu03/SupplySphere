'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@supplysphere/validation';
import { z } from 'zod';
import { ShieldCheck, Factory } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth, UserSession } from '@/components/Providers';

type LoginForm = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  { role: 'Procurement Officer', email: 'procurement@supplysphere.demo' },
  { role: 'Supplier (Kestrel)', email: 'supplier@kestrelalloys.demo' },
  { role: 'Warehouse Operator', email: 'warehouse@supplysphere.demo' },
  { role: 'Production Planner', email: 'planner@supplysphere.demo' },
  { role: 'Quality Inspector', email: 'quality@supplysphere.demo' },
  { role: 'Finance Officer', email: 'finance@supplysphere.demo' },
];

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [errorMsg, setErrorMsg] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginForm) => {
    setErrorMsg('');
    try {
      const data = await apiFetch<{ accessToken: string; refreshToken: string; user: UserSession }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(data.user, data.accessToken, data.refreshToken);
      router.push('/dashboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const fillDemo = (email: string) => {
    setValue('email', email);
    setValue('password', 'SupplySphere!2026');
  };

  return (
    <div className="min-h-screen bg-navy-900 flex flex-col lg:flex-row">
      <div className="lg:w-1/2 p-8 lg:p-16 flex flex-col justify-between text-white bg-gradient-to-br from-navy-900 via-navy-800 to-slate-900">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500 to-teal-500 flex items-center justify-center font-bold text-lg">
            S
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">SupplySphere</h1>
            <p className="text-xs text-teal-400">Enterprise Manufacturing & Supply Chain ERP</p>
          </div>
        </div>

        <div className="my-12 max-w-lg">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/10 border border-blue-400/30 px-3 py-1 text-xs text-blue-300 mb-4">
            <Factory className="h-3.5 w-3.5" />
            <span>Precision Operations Platform</span>
          </div>
          <h2 className="text-3xl lg:text-4xl font-bold leading-tight">
            Unified Procurement, Warehouse, MRP & Quality Control.
          </h2>
          <p className="mt-4 text-slate-300 text-sm leading-relaxed">
            Enforcing atomic stock reservations, immutable ledger traceability, role-scoped approvals, and real-time Python MRP analytics.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-teal-400" />
          <span>Synthetic Local Development Environment • RBAC & JWT Rotation Enabled</span>
        </div>
      </div>

      <div className="lg:w-1/2 bg-slate-50 p-8 lg:p-16 flex items-center justify-center">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <h3 className="text-xl font-bold text-slate-900">Sign in to SupplySphere</h3>
          <p className="text-sm text-slate-500 mt-1">Enter your enterprise credentials or select a demo role below.</p>

          {errorMsg && (
            <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700" role="alert">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                {...register('email')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="procurement@supplysphere.demo"
              />
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                {...register('password')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="••••••••••••"
              />
              {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 text-sm transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-slate-200">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
              Local Dev Demo Accounts (Quick Fill)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc.email)}
                  className="text-left rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 px-2.5 py-2 transition-colors"
                >
                  <span className="block text-xs font-semibold text-slate-800">{acc.role}</span>
                  <span className="block text-[10px] text-slate-500 truncate">{acc.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
