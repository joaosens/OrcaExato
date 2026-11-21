"use client";

import React, { useId } from "react";

interface AuthLayoutProps {
  productName: string;
  productCode: string;
  moduleTag?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  domain?: string;
  maxWidth?: "md" | "wide";
  children: React.ReactNode;
}

function SensLabsHexLogo() {
  const uid = useId().replace(/:/g, "");
  const lightId = `sl-auth-light-${uid}`;
  const shadeId = `sl-auth-shade-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      className="h-6 w-6 shrink-0"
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

export function AuthLayout({
  productName,
  productCode,
  moduleTag = "GATEWAY B2B // AUTH",
  eyebrow,
  title,
  subtitle,
  domain = "senslabs.com.br",
  maxWidth = "md",
  children,
}: AuthLayoutProps) {
  const containerMaxWidth = maxWidth === "wide" ? "max-w-5xl" : "max-w-md";

  return (
    <div className="relative isolate flex min-h-screen flex-col justify-between overflow-x-hidden bg-obsidian text-ice">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-blueprint-grid bg-[length:36px_36px] opacity-95"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(228,228,231,0.08),transparent_60%)]"
      />

      <header className="border-b border-steel/25 bg-obsidian/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-steel/40 bg-graphite shadow-inner">
              <SensLabsHexLogo />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-bold tracking-[0.14em] text-ice">
                SENS LABS
              </span>
              <span className="font-mono text-xs text-steel">{'//'}</span>
              <span className="font-mono text-xs uppercase tracking-widest text-titanium">
                {productName}
              </span>
              <span className="hidden rounded-sm border border-steel/35 bg-graphite px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-silver sm:inline-block">
                {productCode}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-titanium">
            <span
              className="inline-block h-2 w-2 rounded-sm bg-emerald-400/80"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">{moduleTag}</span>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className={`w-full ${containerMaxWidth} space-y-6`}>
          <div className="text-center">
            <span className="inline-flex items-center gap-2 rounded-sm border border-steel/35 bg-graphite/90 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-silver">
              {eyebrow}
            </span>
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ice sm:text-3xl">
              {title}
            </h1>
            <p className="mx-auto mt-1.5 max-w-2xl text-sm text-silver/75">
              {subtitle}
            </p>
          </div>

          <div className="relative rounded-md border border-steel/35 bg-graphite/95 p-6 shadow-2xl sm:p-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-titanium/65 to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l-2 border-t-2 border-titanium/60"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r-2 border-t-2 border-titanium/60"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b-2 border-l-2 border-titanium/60"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2 border-titanium/60"
            />

            {children}
          </div>
        </div>
      </main>

      <footer className="border-t border-steel/20 bg-obsidian/85 py-3.5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-steel sm:px-6">
          <span>SENS LABS SOFTWARE HOUSE // ARQUITETURA DETERMINÍSTICA</span>
          <span className="text-titanium/80">{domain}</span>
        </div>
      </footer>
    </div>
  );
}
