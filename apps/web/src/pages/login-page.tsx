import { IndianRupee, LockKeyhole, LogIn, ScanBarcode, ShieldCheck, Sparkles } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/brand-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mandala } from '@/components/ui/mandala';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { ApiRequestError } from '@/lib/api-client';
import { useLoginMutation, useSession } from '@/features/auth/use-session';

function nextPathFromState(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) {
    return '/pos';
  }

  const from = state.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/pos';
}

const highlights = [
  {
    icon: ScanBarcode,
    title: 'Barcode-first billing',
    detail: 'Scan, search, and settle a sale without leaving the counter.',
  },
  {
    icon: IndianRupee,
    title: 'GST-ready invoices',
    detail: 'Show CGST, SGST, or IGST on every printed receipt.',
  },
  {
    icon: ShieldCheck,
    title: 'Stock that reconciles',
    detail: 'Every sale, purchase, and return posts to one ledger.',
  },
] as const;

export function LoginPage() {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const login = useLoginMutation();
  const [email, setEmail] = useState('cashier@riverside.test');
  const [password, setPassword] = useState('');
  const nextPath = nextPathFromState(location.state);

  if (session.data) {
    return <Navigate to={nextPath} replace />;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void login.mutate(
      { email, password },
      {
        onSuccess: () => {
          void navigate(nextPath, { replace: true });
        },
      },
    );
  }

  const errorMessage =
    login.error instanceof ApiRequestError
      ? login.error.message
      : login.error instanceof Error
        ? login.error.message
        : undefined;

  return (
    <div className="relative min-h-svh overflow-hidden bg-background text-foreground">
      <div className="absolute top-4 right-4 z-20 rounded-full border border-border/70 bg-card/85 shadow-[var(--elevation-soft)] backdrop-blur">
        <ThemeToggle />
      </div>

      <div className="grid min-h-svh lg:grid-cols-[1.08fr_1fr]">
        <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar px-10 py-10 text-sidebar-foreground lg:flex">
          <Mandala className="absolute -top-28 -right-28 size-[30rem] text-sidebar-primary opacity-[0.09]" />
          <Mandala className="absolute -bottom-40 -left-36 size-[34rem] text-sidebar-foreground opacity-[0.06]" />
          <div className="kolam-field absolute inset-0 text-sidebar-foreground opacity-[0.07]" />

          <div className="relative flex items-center gap-3">
            <BrandMark className="ring-1 ring-white/15" />
            <div>
              <p className="text-sm font-bold tracking-tight text-sidebar-foreground">RetailFlow</p>
              <p className="text-xs text-sidebar-foreground/60">Retail operations</p>
            </div>
          </div>

          <div className="relative max-w-lg">
            <Badge
              variant="outline"
              className="border-sidebar-primary/30 bg-sidebar-primary/15 text-sidebar-primary"
            >
              <Sparkles aria-hidden="true" />
              Made for the Indian counter
            </Badge>
            <h1 className="mt-5 font-display text-5xl leading-[1.02] font-semibold tracking-tight text-balance">
              Your counter,
              <br />
              in rhythm.
            </h1>
            <p className="mt-4 max-w-md text-sm leading-6 text-sidebar-foreground/70">
              Barcode billing, GST invoices, split payments, and a stock ledger that keeps every
              branch honest — from the first scan to the final receipt.
            </p>

            <div className="mt-8 grid gap-3">
              {highlights.map((highlight) => (
                <div
                  key={highlight.title}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 px-3.5 py-3"
                >
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary/15 text-sidebar-primary">
                    <highlight.icon className="size-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-sidebar-foreground">
                      {highlight.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-sidebar-foreground/60">
                      {highlight.detail}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="relative max-w-sm text-xs leading-5 text-sidebar-foreground/45">
            Sessions use an HTTP-only cookie. Tenant data, permissions, and stock checks stay
            server-authoritative. Sign in with a seeded RetailFlow account to begin.
          </p>
        </section>

        <section className="relative flex items-center justify-center px-4 py-12 sm:px-8">
          <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden lg:hidden">
            <Mandala className="absolute -top-24 -right-28 size-80 text-primary opacity-[0.07]" />
            <div className="kolam-field absolute inset-x-0 top-0 h-72 text-primary opacity-[0.07]" />
          </div>

          <div className="w-full max-w-sm">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <BrandMark />
              <div>
                <p className="text-sm font-bold tracking-tight">RetailFlow</p>
                <p className="text-xs text-muted-foreground">Retail operations</p>
              </div>
            </div>

            <Card className="border-border/80 bg-card/95 shadow-[var(--elevation-float)]">
              <CardContent className="pt-2">
                <div className="flex items-center gap-2 text-primary">
                  <LockKeyhole className="size-4" aria-hidden="true" />
                  <p className="text-[0.6875rem] font-bold tracking-[0.16em] uppercase">
                    Vanakkam · sign in
                  </p>
                </div>
                <h2 className="mt-2 font-display text-3xl leading-tight font-semibold tracking-tight">
                  Open the register
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Use the cashier, manager, or owner account for a seeded organization.
                </p>

                <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email">Email</Label>
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="username"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="login-password">Password</Label>
                    <Input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                  </div>

                  {errorMessage ? (
                    <p
                      role="alert"
                      className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
                    >
                      {errorMessage}
                    </p>
                  ) : null}

                  <Button type="submit" size="lg" className="w-full" disabled={login.isPending}>
                    <LogIn aria-hidden="true" />
                    {login.isPending ? 'Signing in…' : 'Sign in'}
                  </Button>
                </form>

                <div className="mt-6 rounded-xl border border-border/70 bg-muted/35 px-3.5 py-3 text-xs leading-5 text-muted-foreground">
                  <p className="font-semibold text-foreground">Seeded demo accounts</p>
                  <p className="mt-1 font-mono text-[0.6875rem] break-all">
                    owner@riverside.test · manager@riverside.test · cashier@riverside.test
                  </p>
                  <p className="mt-1">Use the password set through SEED_PASSWORD when seeding.</p>
                </div>
              </CardContent>
            </Card>

            <p className="mt-5 text-center text-[0.6875rem] leading-5 text-muted-foreground">
              Protected by a server-side session, role permissions, and tenant-scoped data.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
