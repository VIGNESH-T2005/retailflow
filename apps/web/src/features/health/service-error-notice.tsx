import { AlertTriangle, Terminal } from 'lucide-react';
import { getErrorMessage, getRequestId } from '@/lib/format';

export function ServiceErrorNotice({ error }: { error: unknown }) {
  const requestId = getRequestId(error);

  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm"
    >
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-foreground">The web client could not reach the API.</p>
          <p className="break-words text-muted-foreground">{getErrorMessage(error)}</p>
          {requestId ? (
            <p className="font-mono text-xs text-muted-foreground">Request ID: {requestId}</p>
          ) : null}
          <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <Terminal className="size-3.5" aria-hidden="true" />
            Start the workspace with{' '}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.7rem]">
              npm run dev
            </code>
          </p>
        </div>
      </div>
    </div>
  );
}
