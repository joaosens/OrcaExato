"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Calculator,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";
import {
  api,
  ApiError,
  AuthSession,
  setStoredSession,
  UserRole,
} from "@/lib/api";

const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  email: string;
  description: string;
  badgeClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: "ADMIN",
    title: "Diretoria / Admin",
    email: "admin@orcaexato.com.br",
    description:
      "Acesso total: custos diretos, margens, catálogo de insumos, fórmulas AST, revisões, oficina e Pix.",
    badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
    icon: ShieldCheck,
  },
  {
    role: "VENDEDOR",
    title: "Comercial / Vendedor",
    email: "vendedor@orcaexato.com.br",
    description:
      "Simulador CPQ com trava de margem e revisões. Zero exposição de custos internos ou BOM.",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
    icon: UserCheck,
  },
  {
    role: "OFICINA",
    title: "Oficina / Produção",
    email: "oficina@orcaexato.com.br",
    description:
      "Painel exclusivo de ordens físicas, separação de insumos e Plano de Corte 2D sem preços.",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    icon: Wrench,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@orcaexato.com.br");
  const [password, setPassword] = useState("demo123");
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const finishAuth = (session: AuthSession) => {
    setStoredSession(session);
    if (session.user.role === "OFICINA") {
      router.push("/workshop");
    } else {
      router.push("/");
    }
  };

  const handleFormLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoadingKey("form");
    try {
      const session = await api.login(email, password);
      finishAuth(session);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Falha ao autenticar. Verifique e-mail e senha."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  const handleDemoLogin = async (role: UserRole, tenantSlug: string) => {
    setErrorMsg(null);
    const key = `${tenantSlug}:${role}`;
    setLoadingKey(key);
    try {
      const session = await api.demoLogin(role, tenantSlug);
      finishAuth(session);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Erro ao realizar login rápido de demonstração."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Cabeçalho */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-md">
            <Calculator className="h-6 w-6 text-indigo-400" />
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900">
            OrcaExato Enterprise CPQ
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Plataforma multi-tenant de orçamentação paramétrica com trava de margem,
            RBAC por perfil, revisões auditáveis, corte 2D guilhotinado e Pix de sinal.
          </p>
        </div>

        {errorMsg && (
          <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Cards 1-Click Tenant 1 */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                Acesso Rápido 1-Clique — Atelier Metais, Vidros & Planejados (Tenant 1)
              </h2>
            </div>
            <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
              Senha padrão: demo123
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const isLoading = loadingKey === `atelier-metais:${card.role}`;
              return (
                <button
                  key={card.role}
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() => void handleDemoLogin(card.role, "atelier-metais")}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-indigo-400 hover:shadow-md disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${card.badgeClass}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {card.role}
                      </span>
                      <span className="text-xs font-semibold text-indigo-600 group-hover:underline">
                        {isLoading ? "Entrando..." : "Entrar →"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold text-slate-900">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {card.description}
                    </p>
                  </div>
                  <p className="mt-4 border-t border-slate-100 pt-2.5 font-mono text-[11px] text-slate-500">
                    {card.email}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tenant 2 + Formulário Tradicional */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-emerald-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Tenant 2 — Marcenaria Prime Design Ltda
                </h2>
                <p className="text-xs text-slate-500">
                  Valide o isolamento multi-tenant com catálogo, alíquotas e Pix próprios.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
              <p>
                <strong>Slug:</strong>{" "}
                <code className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-800">
                  marcenaria-prime
                </code>
              </p>
              <p className="mt-1">
                Insumos exclusivos (ex: <code className="font-mono">MDF-GRAF-18</code>),
                margem mínima 18,00% e chave Pix independente.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(["ADMIN", "VENDEDOR", "OFICINA"] as UserRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() => void handleDemoLogin(role, "marcenaria-prime")}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  {loadingKey === `marcenaria-prime:${role}`
                    ? "Entrando..."
                    : `Prime ${role}`}
                </button>
              ))}
            </div>
          </section>

          <form
            onSubmit={handleFormLogin}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-slate-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Login com E-mail e Senha
                </h2>
                <p className="text-xs text-slate-500">
                  Autenticação JWT HS256 determinística (PBKDF2-SHA256).
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  E-mail Corporativo
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Senha
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingKey !== null}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {loadingKey === "form" ? "Autenticando..." : "Entrar na Conta"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
