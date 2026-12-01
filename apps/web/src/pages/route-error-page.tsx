import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom';
import { BrandMark } from '@/components/brand-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

function describeError(error: unknown): { title: string; detail: string } {
  if (isRouteErrorResponse(error)) {
    return {
      title: `${error.status} ${error.statusText}`,
      detail: 'The route could not be rendered. Return to the overview and try again.',
    };
  }

  if (error instanceof Error) {
    return {
      title: 'The application hit an unexpected error',
      detail: error.message,
    };
  }

  return {
    title: 'The application hit an unexpected error',
    detail: 'Reload the page or return to the overview.',
  };
}

export function RouteErrorPage() {
  const error = useRouteError();
  const { title, detail } = describeError(error);

  return (
    <div className="grid min-h-svh place-items-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-lg">
        <div className="mb-5 flex items-center gap-3">
          <BrandMark />
          <div>
            <p className="text-sm font-semibold">RetailFlow</p>
            <p className="text-xs text-muted-foreground">Retail operations</p>
          </div>
        </div>

        <Card>
          <CardContent className="pt-1">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />
              <Badge variant="destructive">Application error</Badge>
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-2 text-sm leading-6 break-words text-muted-foreground">{detail}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/">
                  <ArrowLeft aria-hidden="true" />
                  Back to overview
                </Link>
              </Button>
              <Button variant="outline" onClick={() => window.location.reload()}>
                <RefreshCw aria-hidden="true" />
                Reload page
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
