"use client";

import React, { useId } from "react";

interface SvgIconProps {
  className?: string;
}

/**
 * Ícone SVG técnico puro: Precificação Determinística em Centavos & Divisor de Margem.
 */
export function PricingSvgIcon({ className = "h-12 w-12" }: SvgIconProps) {
  const uid = useId().replace(/:/g, "");
  const metalId = `pricing-metal-${uid}`;
  const accentId = `pricing-accent-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={metalId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fafafa" />
          <stop offset="50%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#e4e4e7" />
        </linearGradient>
        <linearGradient id={accentId} x1="16" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>

      {/* Blueprint Frame */}
      <rect x="4" y="4" width="56" height="56" rx="3" fill="#121214" stroke="#71717a" strokeOpacity="0.45" strokeWidth="1.2" />
      <path d="M4 12V4H12M52 4H60V12M4 52V60H12M52 60H60V52" stroke="#e4e4e7" strokeWidth="1.4" />

      {/* Micrometer / Margin Scale Grid */}
      <line x1="12" y1="20" x2="52" y2="20" stroke="#71717a" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 2" />
      <line x1="12" y1="44" x2="52" y2="44" stroke="#71717a" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 2" />

      {/* Monospace Integer Bars (Cents & Margin Divisor) */}
      <rect x="13" y="34" width="7" height="16" rx="1" fill="#27272a" stroke="#a1a1aa" strokeWidth="1.2" />
      <rect x="24" y="26" width="7" height="24" rx="1" fill="#27272a" stroke="#e4e4e7" strokeWidth="1.2" />
      <rect x="35" y="16" width="7" height="34" rx="1" fill={`url(#${accentId})`} fillOpacity="0.25" stroke="#34d399" strokeWidth="1.4" />

      {/* Precision Lock Line & Crosshair */}
      <path d="M11 23H45L51 15" stroke={`url(#${metalId})`} strokeWidth="1.8" strokeLinecap="square" />
      <circle cx="51" cy="15" r="2.5" fill="#10b981" stroke="#fafafa" strokeWidth="1" />

      {/* Cents Monogram Badge */}
      <rect x="44" y="36" width="11" height="14" rx="1" fill="#18181b" stroke="#71717a" strokeWidth="1" />
      <path d="M49.5 39V47M47.5 41.2C47.5 40.3 48.3 39.8 49.5 39.8C50.7 39.8 51.3 40.3 51.3 41.1C51.3 42.6 47.7 42.4 47.7 44.3C47.7 45.2 48.4 45.7 49.5 45.7C50.6 45.7 51.4 45.1 51.4 44.2" stroke="#fafafa" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Ícone SVG técnico puro: Regras Paramétricas AST & Escudo Margin Guard.
 */
export function RulesSvgIcon({ className = "h-12 w-12" }: SvgIconProps) {
  const uid = useId().replace(/:/g, "");
  const steelId = `rules-steel-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={steelId} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fafafa" />
          <stop offset="55%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#71717a" />
        </linearGradient>
      </defs>

      {/* Blueprint Frame */}
      <rect x="4" y="4" width="56" height="56" rx="3" fill="#121214" stroke="#71717a" strokeOpacity="0.45" strokeWidth="1.2" />
      <path d="M4 12V4H12M52 4H60V12M4 52V60H12M52 60H60V52" stroke="#e4e4e7" strokeWidth="1.4" />

      {/* AST Tree Connections */}
      <path d="M24 19L16 32M24 19L32 32M32 32L26 46M32 32L38 46" stroke="#a1a1aa" strokeWidth="1.4" />

      {/* AST Nodes */}
      <rect x="19" y="13" width="10" height="8" rx="1" fill="#18181b" stroke={`url(#${steelId})`} strokeWidth="1.3" />
      <rect x="11" y="31" width="10" height="8" rx="1" fill="#18181b" stroke="#e4e4e7" strokeWidth="1.2" />
      <rect x="27" y="31" width="10" height="8" rx="1" fill="#18181b" stroke="#e4e4e7" strokeWidth="1.2" />
      <rect x="21" y="45" width="8" height="7" rx="1" fill="#27272a" stroke="#71717a" strokeWidth="1.1" />
      <rect x="34" y="45" width="8" height="7" rx="1" fill="#27272a" stroke="#71717a" strokeWidth="1.1" />

      {/* Operator Symbols inside nodes */}
      <path d="M22.5 17H25.5M24 15.5V18.5" stroke="#fafafa" strokeWidth="1.2" />
      <path d="M14.5 33.5L17.5 36.5M17.5 33.5L14.5 36.5" stroke="#fafafa" strokeWidth="1.2" />

      {/* Margin Guard Shield Overlay (Right Side) */}
      <path
        d="M47 16L55 19.5V29.5C55 36.2 51.3 41.7 47 44C42.7 41.7 39 36.2 39 29.5V19.5L47 16Z"
        fill="#18181b"
        stroke="#f59e0b"
        strokeWidth="1.5"
      />
      <path d="M44 29.5L46.2 31.8L50.5 27" stroke="#fbbf24" strokeWidth="1.6" strokeLinecap="square" />
    </svg>
  );
}

/**
 * Ícone SVG técnico puro: Documentos Instantâneos (Proposta PDF, BOM e Corte 2D).
 */
export function DocumentsSvgIcon({ className = "h-12 w-12" }: SvgIconProps) {
  const uid = useId().replace(/:/g, "");
  const sheetId = `docs-sheet-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={sheetId} x1="12" y1="10" x2="46" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#27272a" />
          <stop offset="100%" stopColor="#18181b" />
        </linearGradient>
      </defs>

      {/* Blueprint Frame */}
      <rect x="4" y="4" width="56" height="56" rx="3" fill="#121214" stroke="#71717a" strokeOpacity="0.45" strokeWidth="1.2" />
      <path d="M4 12V4H12M52 4H60V12M4 52V60H12M52 60H60V52" stroke="#e4e4e7" strokeWidth="1.4" />

      {/* Back Sheet (2D Guillotine Cutting Plan) */}
      <rect x="24" y="13" width="27" height="34" rx="2" fill="#18181b" stroke="#71717a" strokeWidth="1.2" />
      <rect x="28" y="18" width="11" height="10" stroke="#a1a1aa" strokeOpacity="0.6" strokeWidth="1" />
      <rect x="41" y="18" width="6" height="16" stroke="#a1a1aa" strokeOpacity="0.6" strokeWidth="1" />
      <rect x="28" y="30" width="11" height="12" stroke="#a1a1aa" strokeOpacity="0.6" strokeWidth="1" />

      {/* Front Sheet (Client Commercial PDF) */}
      <rect x="13" y="17" width="28" height="35" rx="2" fill={`url(#${sheetId})`} stroke="#e4e4e7" strokeWidth="1.4" />
      <rect x="13" y="17" width="28" height="4" fill="#fafafa" fillOpacity="0.85" />

      {/* Structured Document Lines */}
      <line x1="17" y1="26" x2="36" y2="26" stroke="#fafafa" strokeWidth="1.5" />
      <line x1="17" y1="31" x2="32" y2="31" stroke="#a1a1aa" strokeWidth="1.2" />
      <line x1="17" y1="36" x2="35" y2="36" stroke="#a1a1aa" strokeWidth="1.2" />
      <line x1="17" y1="41" x2="27" y2="41" stroke="#71717a" strokeWidth="1.2" />

      {/* Approval Stamp */}
      <rect x="33" y="39" width="17" height="13" rx="1.5" fill="#064e3b" stroke="#10b981" strokeWidth="1.3" />
      <path d="M37.5 45.5L40.3 48.2L45.5 42.8" stroke="#6ee7b7" strokeWidth="1.6" strokeLinecap="square" />
    </svg>
  );
}
