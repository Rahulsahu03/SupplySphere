'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard, Building2, ShoppingCart, PackageCheck, Warehouse,
  BookOpen, Layers, CalendarClock, Factory, ShieldCheck, Truck,
  DollarSign, PlugZap, History, UserCircle, Bell, Search, Menu, ChevronLeft, LogOut,
} from 'lucide-react';
import { useAuth } from '@/components/Providers';
import { apiFetch } from '@/lib/api';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Executive Dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard:read' },
  { label: 'Suppliers', href: '/dashboard/suppliers', icon: Building2, permission: 'suppliers:read' },
  { label: 'Purchase Orders', href: '/dashboard/purchase-orders', icon: ShoppingCart, permission: 'po:read' },
  { label: 'Goods Receipt', href: '/dashboard/goods-receipts', icon: PackageCheck, permission: 'gr:read' },
  { label: 'Warehouses & Stock', href: '/dashboard/warehouse', icon: Warehouse, permission: 'inventory:read' },
  { label: 'Inventory Ledger', href: '/dashboard/ledger', icon: BookOpen, permission: 'inventory:read' },
  { label: 'Bill of Materials', href: '/dashboard/boms', icon: Layers, permission: 'bom:read' },
  { label: 'MRP & Planning', href: '/dashboard/planning', icon: CalendarClock, permission: 'planning:read' },
  { label: 'Work Orders', href: '/dashboard/work-orders', icon: Factory, permission: 'wo:read' },
  { label: 'Quality Control', href: '/dashboard/quality', icon: ShieldCheck, permission: 'quality:read' },
  { label: 'Dispatch', href: '/dashboard/dispatch', icon: Truck, permission: 'dispatch:read' },
  { label: 'Finance', href: '/dashboard/finance', icon: DollarSign, permission: 'finance:read' },
  { label: 'Integrations', href: '/dashboard/integrations', icon: PlugZap, permission: 'integrations:write' },
  { label: 'Audit Trail', href: '/dashboard/audit', icon: History, permission: 'audit:read' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout, hasPermission } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { data: notifications } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<Array<{ id: string; title: string; message: string; severity: string; isRead: boolean }>>('/notifications'),
    enabled: Boolean(user),
  });

  const unreadCount = notifications?.filter((n) => !n.isRead).length || 0;
  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(item.permission));

  const segments = pathname.split('/').filter(Boolean);

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col bg-navy-900 text-slate-200 transition-all duration-200 lg:static ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex h-16 items-center justify-between px-4 border-b border-slate-800">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-blue-500 to-teal-500 flex items-center justify-center font-bold text-white">
                S
              </div>
              <div>
                <span className="font-bold text-white tracking-tight">SupplySphere</span>
                <span className="block text-[10px] text-teal-400 uppercase tracking-wider">Industrial ERP</span>
              </div>
            </div>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex p-1.5 rounded-lg hover:bg-navy-800 text-slate-400"
            aria-label="Toggle sidebar"
          >
            <ChevronLeft className={`h-5 w-5 transition-transform ${collapsed ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary Navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3 space-y-1">
          <Link
            href="/dashboard/profile"
            className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-navy-800"
          >
            <UserCircle className="h-5 w-5 shrink-0" />
            {!collapsed && <span>Profile & Scopes</span>}
          </Link>
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-rose-300 hover:bg-rose-950/50"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center text-xs text-slate-500 gap-1.5">
              {segments.map((seg, i) => (
                <React.Fragment key={seg}>
                  {i > 0 && <span>/</span>}
                  <span className="capitalize font-medium text-slate-700">{seg.replace(/-/g, ' ')}</span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative hidden md:block">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search SKU, PO, Batch..."
                aria-label="Global search"
                className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 w-56"
              />
            </div>

            <div className="relative">
              <button
                onClick={() => setShowNotif(!showNotif)}
                className="relative p-2 rounded-lg hover:bg-slate-100 text-slate-600"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 h-4 w-4 rounded-full bg-teal-600 text-[10px] font-bold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {showNotif && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-white shadow-xl border border-slate-200 p-3 z-50">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Notifications</h4>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {notifications?.length ? (
                      notifications.map((n) => (
                        <div key={n.id} className="rounded-lg bg-slate-50 p-2.5 text-xs border border-slate-100">
                          <p className="font-semibold text-slate-900">{n.title}</p>
                          <p className="text-slate-600 mt-0.5">{n.message}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500 py-4 text-center">No notifications</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {user && (
              <Link href="/dashboard/profile" className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
                <div className="text-right hidden sm:block">
                  <p className="text-xs font-semibold text-slate-900">{user.fullName}</p>
                  <p className="text-[11px] font-medium text-teal-700">{user.role.replace(/_/g, ' ')}</p>
                </div>
                <div className="h-8 w-8 rounded-full bg-navy-900 text-white text-xs font-bold flex items-center justify-center">
                  {user.fullName.slice(0, 2).toUpperCase()}
                </div>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
