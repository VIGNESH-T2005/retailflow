import {
  Activity,
  ArrowUpRight,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  ScanBarcode,
  ShoppingCart,
  Truck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useMatches, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/brand-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useLogoutMutation, useSession } from '@/features/auth/use-session';
import { HealthStatusPill } from '@/features/health/health-status-pill';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './theme-toggle';

interface NavigationItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const navigation: NavigationItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/pos', label: 'Point of sale', icon: ScanBarcode },
  { to: '/suppliers', label: 'Suppliers', icon: Truck },
  { to: '/purchases', label: 'Purchase orders', icon: ShoppingCart },
  { to: '/purchase-history', label: 'Purchase history', icon: ReceiptText },
  { to: '/system', label: 'System status', icon: Activity },
];

function pageTitleFromHandle(handle: unknown): string | undefined {
  if (typeof handle === 'object' && handle !== null && 'title' in handle) {
    const title = handle.title;
    return typeof title === 'string' ? title : undefined;
  }

  return undefined;
}

function SidebarNavigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Primary" className="space-y-1">
      {navigation.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          {...(item.end ? { end: true } : {})}
          {...(onNavigate ? { onClick: onNavigate } : {})}
          className={({ isActive }) =>
            cn(
              'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
            )
          }
        >
          {({ isActive }) => (
            <>
              <item.icon className="size-4" aria-hidden="true" />
              <span>{item.label}</span>
              {isActive ? (
                <span
                  className="ml-auto size-1.5 rounded-full bg-sidebar-primary"
                  aria-hidden="true"
                />
              ) : null}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link
        to="/"
        {...(onNavigate ? { onClick: onNavigate } : {})}
        className="flex items-center gap-3 rounded-lg px-1 py-1 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
      >
        <BrandMark />
        <span className="min-w-0">
          <span className="block text-sm font-semibold tracking-tight">RetailFlow</span>
          <span className="block text-xs text-muted-foreground">Retail operations</span>
        </span>
      </Link>

      <div className="space-y-2">
        <p className="px-3 text-[0.6875rem] font-semibold tracking-[0.16em] text-muted-foreground/80 uppercase">
          Workspace
        </p>
        <SidebarNavigation {...(onNavigate ? { onNavigate } : {})} />
      </div>

      <div className="mt-auto space-y-3">
        <div className="rounded-xl border border-sidebar-border bg-background/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="success" className="px-2 py-0.5 text-[0.6875rem]">
              Phase 5
            </Badge>
            <span className="text-[0.6875rem] font-medium tracking-wider text-muted-foreground uppercase">
              Purchasing
            </span>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Supplier directory, purchase orders, stock receiving, invoices, and returns.
          </p>
          <Link
            to="/purchases"
            onClick={onNavigate}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Open purchasing
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </Link>
        </div>

        <div className="flex items-center justify-between px-1 text-[0.6875rem] text-muted-foreground">
          <span>API v1</span>
          <span>Shared contracts</span>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const matches = useMatches();
  const session = useSession();
  const logout = useLogoutMutation();
  const navigate = useNavigate();
  const pageTitle =
    [...matches]
      .reverse()
      .map((match) => pageTitleFromHandle(match.handle))
      .find((title): title is string => Boolean(title)) ?? 'RetailFlow';
  const user = session.data?.user;

  function handleSignOut(): void {
    void logout.mutate(undefined, {
      onSuccess: () => {
        void navigate('/login', { replace: true });
      },
    });
  }

  return (
    <div className="min-h-svh bg-background text-foreground lg:grid lg:grid-cols-[17.5rem_1fr]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-svh flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <SidebarContent />
      </aside>

      <div className="flex min-h-svh min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={mobileNavigationOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileNavigationOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileNavigationOpen((open) => !open)}
          >
            {mobileNavigationOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>

          <Link to="/" className="flex items-center gap-2 lg:hidden" aria-label="RetailFlow home">
            <BrandMark className="size-8 rounded-lg" />
          </Link>

          <div className="hidden min-w-0 items-center gap-2 text-sm sm:flex">
            <span className="text-muted-foreground">RetailFlow</span>
            <span className="text-muted-foreground/60">/</span>
            <span className="truncate font-medium">{pageTitle}</span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="hidden md:inline-flex">
              Purchasing build
            </Badge>
            <HealthStatusPill />
            {user ? (
              <div className="hidden items-center gap-2 rounded-lg border border-border/70 bg-card/60 py-1 pr-1 pl-2.5 sm:flex">
                <div className="min-w-0 text-right">
                  <p className="max-w-36 truncate text-xs font-medium">{user.displayName}</p>
                  <p className="max-w-36 truncate text-[0.625rem] text-muted-foreground">
                    {user.email}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  onClick={handleSignOut}
                  disabled={logout.isPending}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut aria-hidden="true" />
                </Button>
              </div>
            ) : null}
            {user ? (
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground sm:hidden"
                onClick={handleSignOut}
                disabled={logout.isPending}
                aria-label="Sign out"
              >
                <LogOut aria-hidden="true" />
              </Button>
            ) : null}
            <ThemeToggle />
          </div>
        </header>

        {mobileNavigationOpen ? (
          <div
            id="mobile-navigation"
            className="border-b border-border bg-background/95 px-4 py-4 backdrop-blur-xl lg:hidden"
          >
            <SidebarNavigation onNavigate={() => setMobileNavigationOpen(false)} />
          </div>
        ) : null}

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-7xl">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-border/70 px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>RetailFlow · multi-tenant retail operations platform</span>
            <span>Phase 5 · Purchasing · API v1</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
