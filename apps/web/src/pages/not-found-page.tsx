import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Mandala, PageOrnament } from '@/components/ui/mandala';

export function NotFoundPage() {
  return (
    <div className="relative isolate grid min-h-[60vh] place-items-center py-6">
      <PageOrnament />
      <Card className="relative w-full max-w-lg overflow-hidden py-0">
        <Mandala className="pointer-events-none absolute -top-20 -right-16 size-56 text-gold opacity-[0.08]" />
        <Mandala className="pointer-events-none absolute -bottom-24 -left-20 size-60 text-primary opacity-[0.06]" />
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-gold to-success"
        />
        <CardContent className="relative px-6 py-12 text-center sm:px-10">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
            <Compass className="size-6" aria-hidden="true" />
          </div>
          <Badge variant="muted" className="mt-5 font-mono tracking-[0.18em]">
            404
          </Badge>
          <h1 className="mt-3 font-display text-3xl leading-tight font-semibold tracking-tight">
            This page slipped away
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            The link may be incomplete, or the page has moved. Return to the counter and pick up
            where you left off.
          </p>
          <Button asChild size="lg" className="mt-6">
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
