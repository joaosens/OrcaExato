"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Layers,
  LayoutDashboard,
  PlusCircle,
  Settings,
  Wrench,
} from "lucide-react";
import {
  DashboardLayout,
  type DashboardNavItem,
} from "@/components/DashboardLayout";
import { LandingCpqShowcase } from "@/components/LandingCpqShowcase";
import {
  PaywallModalProvider,
  usePaywallModal,
} from "@/components/PaywallModalContext";
import {
  AUTH_EVENT_NAME,
  AuthSession,
  clearStoredSession,
  getStoredSession,
  UserRole,
} from "@/lib/api";

interface NavItem extends DashboardNavItem {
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
  ADMIN: "border-zinc-300 bg-white text-slate-800",
  VENDEDOR: "border-emerald-300/80 bg-emerald-50/80 text-emerald-800",
  OFICINA: "border-amber-300/80 bg-amber-50/80 text-amber-800",
};

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { openPaywallModal } = usePaywallModal();
  const isBypassShell =
    pathname?.startsWith("/p/") ||
    pathname?.startsWith("/login") ||
    pathname?.startsWith("/landing");
  const isRootRoute = pathname === "/";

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
      if (!isRootRoute) {
        router.replace("/login");
      }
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
  }, [hydrated, isBypassShell, isRootRoute, pathname, router, session]);

  if (isBypassShell) {
    return <div className="min-h-screen">{children}</div>;
  }

  if (isRootRoute && (!hydrated || !session)) {
    return <LandingCpqShowcase />;
  }

  if (!hydrated || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 font-mono text-xs uppercase tracking-wider text-slate-500">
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
  const activeItem = allowedNav.find((item) =>
    item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href)
  );

  return (
    <DashboardLayout
      productName="OrcaExato"
      productCode="CPQ-03 // PARAMETRIC ENGINE"
      homeHref={homeHref}
      tenantName={session.tenant.name}
      userName={session.user.full_name}
      userEmail={session.user.email}
      roleLabel={session.user.role}
      roleBadgeClass={ROLE_BADGE_STYLE[session.user.role]}
      planTier={session.tenant.plan_tier ?? "PRO"}
      upgradePriceCents={session.tenant.upgrade_price_cents ?? 29700}
      onOpenCheckout={() => void openPaywallModal()}
      navItems={allowedNav}
      activeHref={activeItem?.href ?? homeHref}
      onLogout={handleLogout}
    >
      {children}
    </DashboardLayout>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <PaywallModalProvider>
      <AppShellInner>{children}</AppShellInner>
    </PaywallModalProvider>
  );
}
