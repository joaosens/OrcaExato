import React from "react";
import { QuoteStatus } from "@/lib/api";

const STATUS_STYLE: Record<
  QuoteStatus,
  { label: string; className: string }
> = {
  DRAFT: {
    label: "Rascunho",
    className: "border-zinc-300 bg-zinc-100 text-zinc-700",
  },
  SENT: {
    label: "Enviado",
    className: "border-slate-300 bg-slate-100 text-slate-800",
  },
  APPROVED: {
    label: "Aprovado",
    className: "border-emerald-300/80 bg-emerald-50/75 text-emerald-800",
  },
  REJECTED: {
    label: "Recusado",
    className: "border-rose-300/80 bg-rose-50/75 text-rose-800",
  },
};

export function QuoteStatusPill({ status }: { status: QuoteStatus }) {
  const cfg = STATUS_STYLE[status] ?? {
    label: status,
    className: "border-zinc-300 bg-zinc-100 text-zinc-700",
  };

  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[11px] font-semibold ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
