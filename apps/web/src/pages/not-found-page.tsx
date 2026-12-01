import { ArrowLeft, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function NotFoundPage() {
  return (
    <div className="grid min-h-[55vh] place-items-center">
      <Card className="w-full max-w-lg py-0">
        <CardContent className="px-6 py-10 text-center sm:px-10">
          <div className="mx-auto grid size-12 place-items-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
            <SearchX className="size-5" aria-hidden="true" />
          </div>
          <Badge variant="muted" className="mt-5">
            404
          </Badge>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Page not found</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            The page may have moved, or the link is incomplete. Only the Phase 1 foundation routes
            exist today.
          </p>
          <Button asChild className="mt-6">
            <Link to="/">
              <ArrowLeft aria-hidden="true" />
              Back to overview
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
