import { LockKeyhole, LogIn, ScanBarcode } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/brand-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
    <div className="relative grid min-h-svh bg-background text-foreground lg:grid-cols-[1.1fr_1fr]">
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle />
      </div>

      <section className="app-aurora relative hidden flex-col justify-between border-r border-border/70 px-10 py-10 lg:flex">
        <div className="flex items-center gap-3">
          <BrandMark />
          <div>
            <p className="text-sm font-semibold tracking-tight">RetailFlow</p>
            <p className="text-xs text-muted-foreground">Retail operations</p>
          </div>
        </div>

        <div className="max-w-md">
          <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
            <ScanBarcode aria-hidden="true" />
            Point of sale
          </Badge>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-balance">
            Scan, sell, and print in seconds.
          </h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            A barcode-first checkout with exact GST, split payments, customer invoices, and a stock
            ledger that reconciles every sale.
          </p>
        </div>

        <p className="max-w-sm text-xs leading-5 text-muted-foreground">
          Sessions use an HTTP-only cookie. Tenant data, permissions, and stock checks stay
          server-authoritative. Sign in with a seeded RetailFlow account to begin.
        </p>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <BrandMark />
            <div>
              <p className="text-sm font-semibold tracking-tight">RetailFlow</p>
              <p className="text-xs text-muted-foreground">Retail operations</p>
            </div>
          </div>

          <Card>
            <CardContent className="pt-1">
              <div className="flex items-center gap-2 text-primary">
                <LockKeyhole className="size-4" aria-hidden="true" />
                <p className="text-xs font-semibold tracking-[0.14em] uppercase">Sign in</p>
              </div>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight">Open the register</h2>
              <p className="mt-1 text-sm text-muted-foreground">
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
                    className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
                  >
                    {errorMessage}
                  </p>
                ) : null}

                <Button type="submit" className="w-full" disabled={login.isPending}>
                  <LogIn aria-hidden="true" />
                  {login.isPending ? 'Signing in…' : 'Sign in'}
                </Button>
              </form>

              <div className="mt-6 rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5 text-xs leading-5 text-muted-foreground">
                <p className="font-medium text-foreground">Seeded demo accounts</p>
                <p className="mt-1 font-mono text-[0.6875rem]">
                  owner@riverside.test · manager@riverside.test · cashier@riverside.test
                </p>
                <p className="mt-1">Use the password set through SEED_PASSWORD when seeding.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
