"use client";

import React, { useId } from "react";
import Link from "next/link";
import { Building2, Crown, LogOut } from "lucide-react";
import { formatCentsToBRL } from "@/lib/formatters";

export interface DashboardNavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DashboardLayoutProps {
  productName: string;
  productCode: string;
  homeHref?: string;
  tenantName?: string;
  userName?: string;
  userEmail?: string;
  roleLabel?: string;
  roleBadgeClass?: string;
  planTier?: string;
  upgradePriceCents?: number;
  onOpenCheckout?: () => void;
  navItems: DashboardNavItem[];
  activeHref: string;
  onLogout?: () => void;
  footerLeft?: string;
  footerRight?: string;
  children: React.ReactNode;
}

function SensLabsMonogram() {
  const uid = useId().replace(/:/g, "");
  const lightId = `sl-cpq-light-${uid}`;
  const shadeId = `sl-cpq-shade-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      className="h-5 w-5 shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={lightId}
          x1="12"
          y1="8"
          x2="88"
          y2="92"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#fafafa" />
          <stop offset="35%" stopColor="#e4e4e7" />
          <stop offset="65%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#e4e4e7" />
        </linearGradient>
        <linearGradient
          id={shadeId}
          x1="88"
          y1="12"
          x2="14"
          y2="88"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#e4e4e7" />
          <stop offset="50%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#d4d4d8" />
        </linearGradient>
      </defs>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M49 8L13 28.8V45.4L44.2 63.4V74.8L13 56.8V71.2L50 92.6L87 71.2V42.8L76.6 48.8V65.2L55.8 77.2V68.6L49 72.5V60.2L23.4 45.4V34.8L41.8 24.2V45.4L49 49.5V8ZM25.2 35.8L34.6 41.2V30.4L25.2 35.8Z"
        fill={`url(#${lightId})`}
      />
      <path
        d="M55.8 11.9L66.2 17.9V62.4L55.8 68.4V11.9Z"
        fill={`url(#${shadeId})`}
      />
    </svg>
  );
}

export function DashboardLayout({
  productName,
  productCode,
  homeHref = "/",
  tenantName,
  userName,
  userEmail,
  roleLabel,
  roleBadgeClass,
  planTier = "PRO",
  upgradePriceCents = 29700,
  onOpenCheckout,
  navItems,
  activeHref,
  onLogout,
  footerLeft = "OrcaExato CPQ • Engenharia Paramétrica, Margem Travada e Corte 2D",
  footerRight = "SENS LABS // CENTAVOS & MILÍMETROS INTEIROS",
  children,
}: DashboardLayoutProps) {
  const isPro = planTier === "PRO";
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Blueprint Engineering Sub-bar */}
      <div className="border-b border-zinc-200 bg-zinc-100">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">SENS LABS</span>
            <span>{'//'}</span>
            <span>{productCode}</span>
          </div>
          <span className="hidden sm:inline">
            CHÃO DE FÁBRICA • ARQUITETURA PARAMÉTRICA B2B
          </span>
        </div>
      </div>

      {/* Main Sticky Factory Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-100/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <Link href={homeHref} className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-steel/40 bg-obsidian shadow-xs">
              <SensLabsMonogram />
            </span>
            <div>
              <span className="block font-display text-base font-bold tracking-tight text-slate-900">
                {productName}
              </span>
              {tenantName && (
                <span className="flex items-center gap-1 font-mono text-[11px] font-medium text-slate-500">
                  <Building2 className="h-3 w-3 text-slate-400" />
                  <span className="max-w-[210px] truncate">{tenantName}</span>
                </span>
              )}
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors sm:text-[13px] ${
                    isActive
                      ? "border-obsidian bg-obsidian text-ice shadow-2xs"
                      : "border-transparent text-slate-600 hover:border-zinc-200 hover:bg-zinc-200/70 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {onOpenCheckout && (
              isPro ? (
                <button
                  type="button"
                  onClick={onOpenCheckout}
                  title="Ver detalhes da assinatura PRO"
                  className="inline-flex items-center gap-1 rounded-sm border border-emerald-300/80 bg-emerald-50/75 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800 transition hover:bg-emerald-100"
                >
                  <Crown className="h-3 w-3" />
                  <span>PRO ATIVO</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCheckout}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/80 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                >
                  <Crown className="h-3.5 w-3.5" />
                  <span>Assinar PRO • {formatCentsToBRL(upgradePriceCents)}/mês</span>
                </button>
              )
            )}
            {(userName || userEmail) && (
              <div className="hidden text-right sm:block">
                {userName && (
                  <p className="text-xs font-semibold text-slate-900">
                    {userName}
                  </p>
                )}
                {userEmail && (
                  <p className="font-mono text-[10px] text-slate-500">
                    {userEmail}
                  </p>
                )}
              </div>
            )}
            {roleLabel && (
              <span
                className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                  roleBadgeClass ??
                  "border-zinc-300 bg-white text-slate-700"
                }`}
              >
                {roleLabel}
              </span>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Trocar Perfil / Sair"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-zinc-200/60 hover:text-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Trocar / Sair</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
        {children}
      </main>

      <footer className="mt-auto border-t border-zinc-200 bg-zinc-100/80 py-4">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 text-xs text-slate-600 sm:flex-row sm:items-center sm:px-6">
          <p>{footerLeft}</p>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            {footerRight}
          </p>
        </div>
      </footer>
    </div>
  );
}
