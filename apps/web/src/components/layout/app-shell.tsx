import {
  Activity,
  ArrowLeftRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardList,
  Clock3,
  HandCoins,
  History,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptText,
  RotateCcw,
  ScanBarcode,
  Settings2,
  ShoppingCart,
  Store,
  Truck,
  UserCog,
  UsersRound,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useMatches, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/brand-mark';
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
  permission?: string;
}

interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

const navigationGroups: NavigationGroup[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/pos', label: 'Point of sale', icon: ScanBarcode },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/catalog', label: 'Products & categories', icon: Package, permission: 'product:read' },
      { to: '/inventory', label: 'Stock & movements', icon: Warehouse, permission: 'product:read' },
      {
        to: '/transfers',
        label: 'Stock transfers',
        icon: ArrowLeftRight,
        permission: 'product:read',
      },
      {
        to: '/stock-counts',
        label: 'Stock counts',
        icon: ClipboardList,
        permission: 'product:read',
      },
      { to: '/customers', label: 'Customers', icon: UsersRound, permission: 'customer:read' },
      { to: '/purchases', label: 'Purchase orders', icon: ShoppingCart },
      { to: '/suppliers', label: 'Suppliers', icon: Truck },
      { to: '/purchase-history', label: 'Purchase history', icon: ReceiptText },
      { to: '/payables', label: 'Payables', icon: HandCoins, permission: 'purchase:read' },
      { to: '/expenses', label: 'Expenses', icon: IndianRupee, permission: 'expense:read' },
      { to: '/returns', label: 'Returns & refunds', icon: RotateCcw, permission: 'sale:create' },
      {
        to: '/reports',
        label: 'Reports & reconciliation',
        icon: ChartNoAxesCombined,
        permission: 'report:read',
      },
      {
        to: '/gst',
        label: 'GST returns',
        icon: Landmark,
        permission: 'gst:read',
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      {
        to: '/branches',
        label: 'Branches',
        icon: Store,
        permission: 'branch:read',
      },
      {
        to: '/team',
        label: 'Team & access',
        icon: UserCog,
        permission: 'member:read',
      },
      {
        to: '/activity',
        label: 'Activity log',
        icon: History,
        permission: 'audit:read',
      },
      {
        to: '/settings',
        label: 'Business settings',
        icon: Settings2,
        permission: 'organization:manage',
      },
      { to: '/system', label: 'System status', icon: Activity },
    ],
  },
];

const quickActions = [
  { to: '/pos', label: 'New sale', icon: ScanBarcode },
  { to: '/suppliers', label: 'Add supplier', icon: Truck },
  { to: '/purchases', label: 'Create purchase', icon: Plus },
] as const;

const sidebarStorageKey = 'retailflow-sidebar-collapsed';

function pageTitleFromHandle(handle: unknown): string | undefined {
  if (typeof handle === 'object' && handle !== null && 'title' in handle) {
    const title = handle.title;
    return typeof title === 'string' ? title : undefined;
  }

  return undefined;
}

function initialsFrom(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function SidebarNavigation({
  collapsed = false,
  permissions,
  onNavigate,
}: {
  collapsed?: boolean;
  permissions: string[];
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Primary" className="space-y-6">
      {navigationGroups.map((group) => {
        const visibleItems = group.items.filter(
          (item) => !item.permission || permissions.includes(item.permission),
        );

        if (visibleItems.length === 0) {
          return null;
        }

        return (
          <div key={group.label}>
            {collapsed ? (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" aria-hidden="true" />
            ) : (
              <p className="mb-2 px-3 text-[0.6875rem] font-bold tracking-[0.14em] text-sidebar-foreground/45 uppercase">
                {group.label}
              </p>
            )}
            <div className="space-y-1">
              {visibleItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  {...(item.end ? { end: true } : {})}
                  {...(onNavigate ? { onClick: onNavigate } : {})}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group flex h-9 items-center gap-3 rounded-xl text-sm font-semibold transition-colors',
                      collapsed ? 'justify-center px-0' : 'px-3',
                      isActive
                        ? 'bg-[#f6e7c8] text-[#0f3d2e] shadow-sm'
                        : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon
                        className={cn(
                          'size-4 shrink-0',
                          isActive ? 'text-primary' : 'text-sidebar-foreground/50',
                        )}
                        aria-hidden="true"
                      />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarContent({
  collapsed = false,
  permissions,
  organizationName,
  organizationInitials,
  roleLabel,
  currency,
  timeZone,
  onNavigate,
  onToggleCollapse,
}: {
  collapsed?: boolean;
  permissions: string[];
  organizationName: string;
  organizationInitials: string;
  roleLabel: string;
  currency: string;
  timeZone: string;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  return (
    <div className={cn('flex h-full flex-col px-3 py-4', collapsed && 'items-center')}>
      <div
        className={cn(
          'flex w-full items-center',
          collapsed ? 'justify-center' : 'justify-between gap-2',
        )}
      >
        <Link
          to="/"
          {...(onNavigate ? { onClick: onNavigate } : {})}
          className={cn(
            'flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none',
            collapsed && 'justify-center',
          )}
          aria-label="RetailFlow home"
        >
          <BrandMark />
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block text-sm font-bold tracking-tight text-sidebar-foreground">
                RetailFlow
              </span>
              <span className="block truncate text-[0.6875rem] text-sidebar-foreground/55">
                Retail operations
              </span>
            </span>
          ) : null}
        </Link>
        {onToggleCollapse && !collapsed ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-sidebar-foreground/55 hover:bg-white/10 hover:text-sidebar-foreground"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {collapsed && onToggleCollapse ? (
        <Button
          variant="ghost"
          size="icon"
          className="mt-4 size-8 text-sidebar-foreground/55 hover:bg-white/10 hover:text-sidebar-foreground"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar"
        >
          <PanelLeftOpen aria-hidden="true" />
        </Button>
      ) : null}

      {!collapsed ? (
        <div className="mt-5 rounded-xl border border-sidebar-border bg-white/5 p-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-[0.6875rem] font-bold text-sidebar-primary-foreground">
              {organizationInitials || 'RF'}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-sidebar-foreground">
                {organizationName}
              </p>
              <p className="truncate text-[0.6875rem] text-sidebar-foreground/60 capitalize">
                {roleLabel} · {currency}
              </p>
            </div>
          </div>
          <p className="mt-2.5 flex items-center gap-1.5 text-[0.6875rem] text-sidebar-foreground/55">
            <Clock3 className="size-3 shrink-0" aria-hidden="true" />
            {timeZone.replace('_', ' ')}
            <span className="ml-auto inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sidebar-primary" aria-hidden="true" />
              GST
            </span>
          </p>
        </div>
      ) : (
        <span
          className="mt-5 grid size-9 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-[0.6875rem] font-bold text-sidebar-primary-foreground"
          title={organizationName}
        >
          {organizationInitials || 'RF'}
        </span>
      )}

      <div className={cn('mt-6 min-h-0 flex-1 overflow-y-auto', collapsed && 'w-full')}>
        <SidebarNavigation
          collapsed={collapsed}
          permissions={permissions}
          {...(onNavigate ? { onNavigate } : {})}
        />
      </div>

      <div className={cn('w-full space-y-3 pt-4', collapsed && 'grid place-items-center')}>
        {!collapsed ? (
          <>
            <Button
              className="w-full justify-start bg-[#f97316] text-white shadow-sm hover:bg-[#fb923c]"
              asChild
            >
              <Link to="/pos" onClick={onNavigate}>
                <ScanBarcode aria-hidden="true" />
                New sale
              </Link>
            </Button>
            <div className="flex items-center justify-between px-1 text-[0.6875rem] text-sidebar-foreground/50">
              <span>GST · {currency}</span>
              {permissions.includes('organization:manage') ? (
                <Link to="/settings" onClick={onNavigate} className="hover:text-sidebar-foreground">
                  Tax settings
                </Link>
              ) : null}
            </div>
          </>
        ) : (
          quickActions.map((action) => (
            <Link
              key={action.to}
              to={action.to}
              title={action.label}
              onClick={onNavigate}
              className="grid size-9 place-items-center rounded-lg text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <action.icon className="size-4" aria-hidden="true" />
              <span className="sr-only">{action.label}</span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

export function AppShell() {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(sidebarStorageKey) === 'true';
    } catch {
      return false;
    }
  });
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
  const organization = session.data?.organizations[0];
  const organizationName = organization?.name ?? 'Your workspace';
  const organizationInitials = initialsFrom(organizationName);
  const roleLabel = organization?.roleKey ?? 'member';
  const currency = organization?.currency ?? 'INR';
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const permissions = organization?.permissions ?? [];
  const userInitials = initialsFrom(user?.displayName ?? '');
  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date());

  useEffect(() => {
    if (!mobileNavigationOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setMobileNavigationOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileNavigationOpen]);

  function toggleCollapsed(): void {
    setCollapsed((current) => {
      const next = !current;

      try {
        localStorage.setItem(sidebarStorageKey, String(next));
      } catch {
        // Storage can be unavailable in private or restricted browser contexts.
      }

      return next;
    });
  }

  function handleSignOut(): void {
    void logout.mutate(undefined, {
      onSuccess: () => {
        void navigate('/login', { replace: true });
      },
    });
  }

  return (
    <div
      className={cn(
        'min-h-svh bg-background text-foreground lg:grid',
        collapsed ? 'lg:grid-cols-[4.75rem_1fr]' : 'lg:grid-cols-[16rem_1fr]',
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <aside className="relative sticky top-0 hidden h-svh flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div
          aria-hidden="true"
          className="kolam-dots pointer-events-none absolute inset-0 text-white opacity-[0.035]"
        />
        <div className="relative h-full overflow-y-auto">
          <SidebarContent
            collapsed={collapsed}
            permissions={permissions}
            organizationName={organizationName}
            organizationInitials={organizationInitials}
            roleLabel={roleLabel}
            currency={currency}
            timeZone={timeZone}
            onToggleCollapse={toggleCollapsed}
          />
        </div>
      </aside>

      <div className="flex min-h-svh min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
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

          <span className="min-w-0 truncate text-sm font-bold sm:hidden">{pageTitle}</span>

          <div className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
            <span className="max-w-48 truncate text-muted-foreground">{organizationName}</span>
            <ChevronRight
              className="size-3.5 shrink-0 text-muted-foreground/50"
              aria-hidden="true"
            />
            <span className="truncate font-semibold text-foreground">{pageTitle}</span>
          </div>

          <div className="ml-auto flex items-center gap-1">
            <span className="mr-1 hidden items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground xl:inline-flex">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {todayLabel}
            </span>
            <div className="hidden sm:block">
              <HealthStatusPill />
            </div>
            <ThemeToggle />
            {user ? (
              <>
                <div className="mx-2 hidden h-5 w-px bg-border lg:block" aria-hidden="true" />
                <div className="hidden min-w-0 text-right lg:block">
                  <p className="max-w-36 truncate text-xs font-bold">{user.displayName}</p>
                  <p className="max-w-36 truncate text-[0.6875rem] text-muted-foreground capitalize">
                    {roleLabel}
                  </p>
                </div>
                <span
                  className="ml-1 grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-primary text-[0.6875rem] font-bold text-sidebar-primary-foreground ring-2 ring-background"
                  title={user.displayName}
                >
                  {userInitials || 'RF'}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground"
                  onClick={handleSignOut}
                  disabled={logout.isPending}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut aria-hidden="true" />
                </Button>
              </>
            ) : null}
          </div>
        </header>

        {mobileNavigationOpen ? (
          <div
            id="mobile-navigation"
            className="fixed inset-0 z-50 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
          >
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute inset-0 bg-[#1a120b]/50 backdrop-blur-sm"
              onClick={() => setMobileNavigationOpen(false)}
            />
            <div className="animate-rise-in absolute inset-y-0 left-0 w-[18rem] max-w-[86vw] border-r border-sidebar-border bg-sidebar shadow-[var(--elevation-float)]">
              <div
                aria-hidden="true"
                className="kolam-dots pointer-events-none absolute inset-0 text-white opacity-[0.035]"
              />
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-3 right-3 z-10 size-8 text-sidebar-foreground/60 hover:bg-white/10 hover:text-sidebar-foreground"
                onClick={() => setMobileNavigationOpen(false)}
                aria-label="Close navigation"
              >
                <X aria-hidden="true" />
              </Button>
              <div className="relative h-full overflow-y-auto">
                <SidebarContent
                  permissions={permissions}
                  organizationName={organizationName}
                  organizationInitials={organizationInitials}
                  roleLabel={roleLabel}
                  currency={currency}
                  timeZone={timeZone}
                  onNavigate={() => setMobileNavigationOpen(false)}
                />
              </div>
            </div>
          </div>
        ) : null}

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-[90rem]">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-border px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>© 2026 RetailFlow · Retail operations platform</span>
            <span>{currency} · GST-ready · API v1</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
