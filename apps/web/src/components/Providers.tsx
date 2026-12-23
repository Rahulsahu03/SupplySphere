'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiFetch, clearStoredTokens, setStoredTokens } from '@/lib/api';

export interface UserSession {
  id: string;
  email: string;
  fullName: string;
  role: string;
  supplierId: string | null;
  approvalLimit: string | null;
  permissions: string[];
}

interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AuthContextValue {
  user: UserSession | null;
  loading: boolean;
  setSession: (user: UserSession, accessToken: string, refreshToken: string) => void;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ToastContext = createContext<{ pushToast: (type: ToastItem['type'], message: string) => void } | null>(null);

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } }));
  const [user, setUser] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const raw = localStorage.getItem('ss_user');
    const token = localStorage.getItem('ss_access_token');
    if (raw && token) {
      try {
        setUser(JSON.parse(raw));
      } catch {
        clearStoredTokens();
      }
    }
    setLoading(false);
  }, []);

  const setSession = (u: UserSession, accessToken: string, refreshToken: string) => {
    setStoredTokens(accessToken, refreshToken);
    localStorage.setItem('ss_user', JSON.stringify(u));
    setUser(u);
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' }, false);
    } catch {
      // ignore
    }
    clearStoredTokens();
    setUser(null);
    queryClient.clear();
    window.location.href = '/login';
  };

  const hasPermission = (perm: string) => Boolean(user?.permissions?.includes(perm));

  const pushToast = (type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ user, loading, setSession, logout, hasPermission }}>
        <ToastContext.Provider value={{ pushToast }}>
          {children}
          <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2" aria-live="polite">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`rounded-lg px-4 py-3 text-sm font-medium shadow-lg border ${
                  t.type === 'success'
                    ? 'bg-teal-900 text-white border-teal-700'
                    : t.type === 'error'
                    ? 'bg-rose-900 text-white border-rose-700'
                    : 'bg-navy-900 text-white border-slate-700'
                }`}
              >
                {t.message}
              </div>
            ))}
          </div>
        </ToastContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside Providers');
  return ctx;
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside Providers');
  return ctx;
}
