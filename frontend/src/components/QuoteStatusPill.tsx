import React from "react";
import { QuoteStatus } from "@/lib/api";

const STATUS_STYLE: Record<
  QuoteStatus,
  { label: string; className: string }
> = {
  DRAFT: {
    label: "Rascunho",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
  SENT: {
    label: "Enviado",
    className: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  APPROVED: {
    label: "Aprovado",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  REJECTED: {
    label: "Recusado",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
};

export function QuoteStatusPill({ status }: { status: QuoteStatus }) {
  const cfg = STATUS_STYLE[status] ?? {
    label: status,
    className: "border-slate-200 bg-slate-100 text-slate-700",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
