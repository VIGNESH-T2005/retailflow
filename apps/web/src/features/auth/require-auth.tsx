import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useSession } from './use-session';

function SessionLoading() {
  return (
    <div className="grid min-h-svh place-items-center bg-background px-4 text-foreground">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Restoring your RetailFlow session…
      </div>
    </div>
  );
}

function SessionError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="grid min-h-svh place-items-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center gap-3">
          <BrandMark />
          <div>
            <p className="text-sm font-semibold">RetailFlow</p>
            <p className="text-xs text-muted-foreground">Retail operations</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-1">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <p className="text-sm font-medium">Could not restore the session</p>
            </div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{error.message}</p>
            <Button variant="outline" className="mt-5" onClick={onRetry}>
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) {
    return <SessionLoading />;
  }

  if (session.isError) {
    return (
      <SessionError
        error={session.error}
        onRetry={() => {
          void session.refetch();
        }}
      />
    );
  }

  if (!session.data) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return children;
}
