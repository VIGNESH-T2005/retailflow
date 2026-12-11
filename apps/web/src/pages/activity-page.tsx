import type { AuditLogEntry, AuditOutcome } from '@retailflow/contracts';
import {
  Activity,
  CalendarDays,
  Eye,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TablePagination } from '@/components/ui/table-pagination';
import {
  auditActionCategoryLabel,
  auditActionLabel,
  auditActionOptions,
  auditOutcomeBadgeVariant,
  formatAuditMetadata,
} from '@/features/activity/helpers';
import { useAuditLogs } from '@/features/activity/use-audit-log-queries';
import { useSession } from '@/features/auth/use-session';
import { formatDateTime, getErrorMessage } from '@/lib/format';

const PAGE_SIZE = 25;

const selectClassName =
  'h-9 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

function OutcomeBadge({ outcome }: { outcome: AuditOutcome }) {
  return (
    <Badge variant={auditOutcomeBadgeVariant(outcome)}>
      {outcome === 'SUCCESS' ? 'Success' : 'Failure'}
    </Badge>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-1 text-xs leading-5 break-words">{children}</dd>
    </div>
  );
}

export function ActivityPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const canRead = organization?.permissions.includes('audit:read') ?? false;
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [action, setAction] = useState('all');
  const [outcome, setOutcome] = useState<AuditOutcome | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);
  const auditLogs = useAuditLogs(canRead ? organization?.id : undefined, {
    page,
    pageSize: PAGE_SIZE,
    ...(deferredQuery.trim() ? { q: deferredQuery.trim() } : {}),
    ...(action !== 'all' ? { action } : {}),
    ...(outcome !== 'all' ? { outcome } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const items = auditLogs.data?.items ?? [];
  const meta = auditLogs.data?.meta;
  const hasFilters =
    query.trim() !== '' || action !== 'all' || outcome !== 'all' || from !== '' || to !== '';

  if (!organization) {
    return null;
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Administration"
          title="Activity log"
          description="Review an append-only trail of sensitive actions in this organization."
        />
        <EmptyState
          icon={ShieldAlert}
          title="You do not have access to the activity log"
          description="Owners and administrators can review audit events for this organization."
        />
      </div>
    );
  }

  const actionGroups = new Map<string, typeof auditActionOptions>();
  for (const option of auditActionOptions) {
    const group = actionGroups.get(option.category) ?? [];
    group.push(option);
    actionGroups.set(option.category, group);
  }

  function clearFilters(): void {
    setQuery('');
    setAction('all');
    setOutcome('all');
    setFrom('');
    setTo('');
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Activity log"
        description="An append-only audit trail of team, catalog, inventory, sales, purchasing, and reporting actions."
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void auditLogs.refetch();
            }}
            disabled={auditLogs.isFetching}
          >
            {auditLogs.isFetching ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            Refresh
          </Button>
        }
      />

      <Card className="gap-0 py-0">
        <CardContent className="px-5 py-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <label
                htmlFor="activity-search"
                className="mb-1 block text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase"
              >
                Search
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="activity-search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search action, target, or actor"
                  className="h-9 pl-9"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="activity-action"
                className="mb-1 block text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase"
              >
                Action
              </label>
              <select
                id="activity-action"
                className={`${selectClassName} w-full sm:w-56`}
                value={action}
                onChange={(event) => {
                  setAction(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All actions</option>
                {[...actionGroups.entries()].map(([category, options]) => (
                  <optgroup key={category} label={category}>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="activity-outcome"
                className="mb-1 block text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase"
              >
                Outcome
              </label>
              <select
                id="activity-outcome"
                className={`${selectClassName} w-full sm:w-36`}
                value={outcome}
                onChange={(event) => {
                  setOutcome(event.target.value as AuditOutcome | 'all');
                  setPage(1);
                }}
              >
                <option value="all">All outcomes</option>
                <option value="SUCCESS">Success</option>
                <option value="FAILURE">Failure</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="activity-from"
                className="mb-1 block text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase"
              >
                From
              </label>
              <Input
                id="activity-from"
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPage(1);
                }}
                className="h-9 w-[9.5rem]"
              />
            </div>

            <div>
              <label
                htmlFor="activity-to"
                className="mb-1 block text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase"
              >
                To
              </label>
              <Input
                id="activity-to"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPage(1);
                }}
                className="h-9 w-[9.5rem]"
              />
            </div>

            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <CardTitle>Audit events</CardTitle>
            <CardDescription>
              {meta
                ? `${meta.total} ${meta.total === 1 ? 'event' : 'events'} in this organization`
                : 'Loading audit events'}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            Dates use {organization.timezone}
          </div>
        </div>

        {auditLogs.isError ? (
          <div className="space-y-3 px-5 py-10 text-center">
            <TriangleAlert className="mx-auto size-5 text-destructive" aria-hidden="true" />
            <p className="text-sm font-semibold">Could not load the activity log.</p>
            <p className="text-xs text-muted-foreground">{getErrorMessage(auditLogs.error)}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void auditLogs.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : auditLogs.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading audit events">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-4">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-3 w-52" />
                <Skeleton className="h-3 w-40" />
                <Skeleton className="ml-auto h-6 w-16" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Activity}
              title={hasFilters ? 'No audit events match these filters' : 'No audit events yet'}
              description={
                hasFilters
                  ? 'Try a wider date range, another action, or clear the filters.'
                  : 'Team, catalog, inventory, sales, and reporting actions will appear here.'
              }
              action={
                hasFilters ? (
                  <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          </div>
        ) : (
          <div className={auditLogs.isFetching ? 'opacity-60 transition-opacity' : ''}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <caption className="sr-only">
                  Audit events with time, action, actor, target, and outcome
                </caption>
                <thead className="bg-muted/45 text-[0.6875rem] tracking-[0.1em] text-muted-foreground uppercase">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">
                      When
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Event
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Actor
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Target
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Outcome
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((entry) => (
                    <tr key={entry.id} className="align-top">
                      <td className="px-5 py-3.5 text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(entry.createdAt, organization.timezone)}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold">{auditActionLabel(entry.action)}</p>
                        <p className="text-[0.6875rem] text-muted-foreground">
                          {auditActionCategoryLabel(entry.action)} · {entry.action}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {entry.actor ? (
                          <>
                            <p className="font-medium">{entry.actor.displayName}</p>
                            <p className="text-xs text-muted-foreground">{entry.actor.email}</p>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">System</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {entry.targetType ? (
                          <>
                            <p className="font-medium capitalize">{entry.targetType}</p>
                            <p className="font-mono text-[0.6875rem] text-muted-foreground">
                              {entry.targetId ? `${entry.targetId.slice(0, 8)}…` : '—'}
                            </p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <OutcomeBadge outcome={entry.outcome} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`View details for ${auditActionLabel(entry.action)}`}
                          onClick={() => setSelectedEntry(entry)}
                        >
                          <Eye aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <TablePagination
              page={meta?.page ?? 1}
              pageSize={meta?.pageSize ?? PAGE_SIZE}
              total={meta?.total ?? 0}
              isFetching={auditLogs.isFetching}
              itemLabel="events"
              onPageChange={setPage}
            />
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title={selectedEntry ? auditActionLabel(selectedEntry.action) : 'Audit event'}
        description={
          selectedEntry
            ? `${auditActionCategoryLabel(selectedEntry.action)} · ${formatDateTime(
                selectedEntry.createdAt,
                organization.timezone,
              )}`
            : 'Review the recorded event.'
        }
        size="lg"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedEntry(null)}
            >
              Close
            </Button>
          </div>
        }
      >
        {selectedEntry ? (
          <div className="space-y-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <DetailRow label="Action">
                <code className="rounded bg-muted/60 px-1.5 py-0.5 text-[0.6875rem]">
                  {selectedEntry.action}
                </code>
              </DetailRow>
              <DetailRow label="Outcome">
                <OutcomeBadge outcome={selectedEntry.outcome} />
              </DetailRow>
              <DetailRow label="Actor">
                {selectedEntry.actor
                  ? `${selectedEntry.actor.displayName} (${selectedEntry.actor.email})`
                  : 'System'}
              </DetailRow>
              <DetailRow label="Target">
                {selectedEntry.targetType ?? 'Not recorded'}
                {selectedEntry.targetId ? ` · ${selectedEntry.targetId}` : ''}
              </DetailRow>
              <DetailRow label="Request ID">
                {selectedEntry.requestId ? (
                  <code className="font-mono text-[0.6875rem]">{selectedEntry.requestId}</code>
                ) : (
                  'Not recorded'
                )}
              </DetailRow>
              <DetailRow label="IP address">{selectedEntry.ipAddress ?? 'Not recorded'}</DetailRow>
              <DetailRow label="User agent">{selectedEntry.userAgent ?? 'Not recorded'}</DetailRow>
            </dl>

            <div>
              <p className="text-[0.6875rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                Metadata
              </p>
              <pre className="mt-1 max-h-72 overflow-auto rounded-xl border border-border bg-muted/35 p-3 text-[0.6875rem] leading-5 whitespace-pre-wrap">
                {formatAuditMetadata(selectedEntry.metadata)}
              </pre>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
