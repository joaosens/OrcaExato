"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  Calculator,
  Layers,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Settings,
  Wrench,
} from "lucide-react";
import {
  AUTH_EVENT_NAME,
  AuthSession,
  clearStoredSession,
  getStoredSession,
  UserRole,
} from "@/lib/api";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Dashboard",
    icon: LayoutDashboard,
    roles: ["ADMIN", "VENDEDOR"],
  },
  {
    href: "/quotes/new",
    label: "Novo Orçamento",
    icon: PlusCircle,
    roles: ["ADMIN", "VENDEDOR"],
  },
  {
    href: "/workshop",
    label: "Oficina & Corte 2D",
    icon: Wrench,
    roles: ["ADMIN", "OFICINA"],
  },
  {
    href: "/catalog",
    label: "Catálogo & Fórmulas",
    icon: Layers,
    roles: ["ADMIN"],
  },
  {
    href: "/settings",
    label: "Regras & Pix",
    icon: Settings,
    roles: ["ADMIN"],
  },
];

const ROLE_BADGE_STYLE: Record<UserRole, string> = {
  ADMIN: "bg-indigo-500/20 text-indigo-200 border-indigo-400/30",
  VENDEDOR: "bg-emerald-500/20 text-emerald-200 border-emerald-400/30",
  OFICINA: "bg-amber-500/20 text-amber-200 border-amber-400/30",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isBypassShell =
    pathname?.startsWith("/p/") || pathname?.startsWith("/login");

  const [session, setSession] = useState<AuthSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const sync = () => {
      setSession(getStoredSession());
      setHydrated(true);
    };
    sync();
    window.addEventListener(AUTH_EVENT_NAME, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_EVENT_NAME, sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);

  useEffect(() => {
    if (!hydrated || isBypassShell) return;
    if (!session) {
      router.replace("/login");
      return;
    }

    const role = session.user.role;
    if (role === "OFICINA" && !pathname?.startsWith("/workshop")) {
      router.replace("/workshop");
    } else if (
      role === "VENDEDOR" &&
      (pathname?.startsWith("/catalog") ||
        pathname?.startsWith("/settings") ||
        pathname?.startsWith("/workshop"))
    ) {
      router.replace("/");
    }
  }, [hydrated, isBypassShell, pathname, router, session]);

  if (isBypassShell) {
    return <div className="min-h-screen bg-slate-50">{children}</div>;
  }

  if (!hydrated || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verificando sessão...
      </div>
    );
  }

  const handleLogout = () => {
    clearStoredSession();
    router.push("/login");
  };

  const allowedNav = NAV_ITEMS.filter((item) =>
    item.roles.includes(session.user.role)
  );
  const homeHref = session.user.role === "OFICINA" ? "/workshop" : "/";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href={homeHref} className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-inner">
                <Calculator className="h-5 w-5" />
              </span>
              <div>
                <span className="block text-base font-bold tracking-tight">
                  OrcaExato
                </span>
                <span className="flex items-center gap-1 text-[11px] font-medium text-slate-400">
                  <Building2 className="h-3 w-3 text-slate-400" />
                  <span className="max-w-[190px] truncate">
                    {session.tenant.name}
                  </span>
                </span>
              </div>
            </Link>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {allowedNav.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    isActive
                      ? "bg-indigo-600 text-white"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-white">
                {session.user.full_name}
              </p>
              <p className="text-[10px] text-slate-400">{session.user.email}</p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                ROLE_BADGE_STYLE[session.user.role]
              }`}
            >
              {session.user.role}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title="Trocar Perfil / Sair"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Trocar / Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {children}
      </main>
    </div>
  );
}
