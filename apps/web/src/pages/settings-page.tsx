import type { GstScheme } from '@retailflow/contracts';
import { updateTaxSettingRequestSchema } from '@retailflow/contracts';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  FileText,
  IndianRupee,
  Landmark,
  LoaderCircle,
  Percent,
  ReceiptText,
  Save,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/use-session';
import { useTaxSetting, useUpdateTaxSetting } from '@/features/pos/use-pos-queries';
import { getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

interface SettingsFormState {
  legalName: string;
  gstin: string;
  address: string;
  standardRate: string;
  reducedRate: string;
  pricesIncludeTax: boolean;
  gstScheme: GstScheme;
  invoicePrefix: string;
}

const emptyForm: SettingsFormState = {
  legalName: '',
  gstin: '',
  address: '',
  standardRate: '18',
  reducedRate: '5',
  pricesIncludeTax: false,
  gstScheme: 'INTRA_STATE',
  invoicePrefix: 'INV',
};

function basisPointsToPercent(basisPoints: number): string {
  return (basisPoints / 100).toFixed(basisPoints % 100 === 0 ? 0 : 2);
}

export function SettingsPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const taxSetting = useTaxSetting(organization?.id);
  const updateTaxSetting = useUpdateTaxSetting(organization?.id);
  const [form, setForm] = useState<SettingsFormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const initializedVersion = useRef<string | null>(null);

  const canManage = organization?.permissions.includes('organization:manage') ?? false;

  useEffect(() => {
    const setting = taxSetting.data;

    if (!setting || initializedVersion.current === setting.updatedAt) {
      return;
    }

    initializedVersion.current = setting.updatedAt;
    setForm({
      legalName: setting.legalName ?? '',
      gstin: setting.gstin ?? '',
      address: setting.address ?? '',
      standardRate: basisPointsToPercent(setting.standardRateBps),
      reducedRate: basisPointsToPercent(setting.reducedRateBps),
      pricesIncludeTax: setting.pricesIncludeTax,
      gstScheme: setting.gstScheme,
      invoicePrefix: setting.invoicePrefix,
    });
  }, [taxSetting.data]);

  function updateField<Key extends keyof SettingsFormState>(
    key: Key,
    value: SettingsFormState[Key],
  ): void {
    setSaved(false);
    setError(null);
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (!organization) {
      return;
    }

    const standardRate = Number(form.standardRate);
    const reducedRate = Number(form.reducedRate);

    if (
      form.standardRate.trim() === '' ||
      form.reducedRate.trim() === '' ||
      !Number.isFinite(standardRate) ||
      !Number.isFinite(reducedRate) ||
      standardRate < 0 ||
      standardRate > 100 ||
      reducedRate < 0 ||
      reducedRate > 100
    ) {
      setSaved(false);
      setError('Enter a GST rate between 0 and 100 for both fields.');
      return;
    }

    const parsed = updateTaxSettingRequestSchema.safeParse({
      legalName: form.legalName.trim() || null,
      gstin: form.gstin.trim() || null,
      address: form.address.trim() || null,
      standardRateBps: Math.round(standardRate * 100),
      reducedRateBps: Math.round(reducedRate * 100),
      pricesIncludeTax: form.pricesIncludeTax,
      gstScheme: form.gstScheme,
      invoicePrefix: form.invoicePrefix.trim().toUpperCase(),
    });

    if (!parsed.success) {
      setSaved(false);
      setError(parsed.error.issues[0]?.message ?? 'Check the highlighted fields.');
      return;
    }

    updateTaxSetting.mutate(parsed.data, {
      onSuccess: () => {
        setError(null);
        setSaved(true);
      },
      onError: (mutationError) => {
        setSaved(false);
        setError(getErrorMessage(mutationError));
      },
    });
  }

  if (!organization) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization available"
        description="Create or join an organization before configuring business settings."
      />
    );
  }

  const loading = taxSetting.isPending && !taxSetting.data;

  return (
    <div className="relative isolate space-y-6">
      <PageOrnament />

      <PageHeader
        eyebrow="Administration"
        title="Business and GST settings"
        description="Set the seller details and tax presentation used on future invoices. Existing invoices keep their original snapshot."
        actions={
          <Button
            type="submit"
            form="settings-form"
            disabled={!canManage || updateTaxSetting.isPending}
          >
            {updateTaxSetting.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Save aria-hidden="true" />
            )}
            {updateTaxSetting.isPending ? 'Saving…' : 'Save settings'}
          </Button>
        }
      />

      {!canManage ? (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/25 bg-warning/10 p-4 text-sm text-warning">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <p>
            Your role can view these settings but not change them. Ask an owner or administrator for
            access.
          </p>
        </div>
      ) : null}

      {saved ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2 className="size-4" aria-hidden="true" />
          Business settings saved. New invoices will use this GST presentation.
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
          <Skeleton className="h-96 rounded-2xl" />
          <div className="space-y-6">
            <Skeleton className="h-52 rounded-2xl" />
            <Skeleton className="h-40 rounded-2xl" />
          </div>
        </div>
      ) : (
        <form id="settings-form" onSubmit={handleSubmit}>
          <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
            <Card className="animate-rise-in">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                    <Building2 className="size-[1.1rem]" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle className="font-display text-lg">Seller identity</CardTitle>
                    <CardDescription>
                      Printed on invoices and thermal receipts. GSTIN is optional for demos.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="legal-name">Legal business name</Label>
                  <Input
                    id="legal-name"
                    value={form.legalName}
                    onChange={(event) => updateField('legalName', event.target.value)}
                    disabled={!canManage}
                    maxLength={200}
                    placeholder="Kaveri Fresh Market"
                  />
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="gstin">GSTIN</Label>
                    <Input
                      id="gstin"
                      value={form.gstin}
                      onChange={(event) => updateField('gstin', event.target.value.toUpperCase())}
                      disabled={!canManage}
                      maxLength={32}
                      placeholder="Optional"
                      className="font-mono tracking-wide"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invoice-prefix">Invoice prefix</Label>
                    <Input
                      id="invoice-prefix"
                      value={form.invoicePrefix}
                      onChange={(event) =>
                        updateField('invoicePrefix', event.target.value.toUpperCase())
                      }
                      disabled={!canManage}
                      maxLength={16}
                      placeholder="INV"
                      className="font-mono tracking-wide"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="business-address">Registered address</Label>
                  <textarea
                    id="business-address"
                    value={form.address}
                    onChange={(event) => updateField('address', event.target.value)}
                    disabled={!canManage}
                    maxLength={500}
                    rows={3}
                    placeholder="Street, area, city, state, PIN"
                    className="flex min-h-24 w-full rounded-xl border border-input bg-card/75 px-3.5 py-3 text-sm shadow-[inset_0_1px_2px_rgba(61,47,32,0.05)] transition-all outline-none placeholder:text-muted-foreground/65 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>

                <div className="surface-sunken grid gap-3 rounded-xl p-4 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                      Currency
                    </p>
                    <p className="mt-1 font-medium">{organization.currency}</p>
                  </div>
                  <div>
                    <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                      Timezone
                    </p>
                    <p className="mt-1 font-medium">{organization.timezone}</p>
                  </div>
                  <div>
                    <p className="text-[0.625rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                      Role
                    </p>
                    <p className="mt-1 font-medium capitalize">{organization.roleKey}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card className="animate-rise-in [animation-delay:70ms]">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-xl border border-success/20 bg-success/10 text-success">
                      <Landmark className="size-[1.1rem]" aria-hidden="true" />
                    </div>
                    <div>
                      <CardTitle className="font-display text-lg">GST presentation</CardTitle>
                      <CardDescription>
                        Choose how tax is split on receipts. This does not change the tax
                        calculation.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <fieldset className="grid gap-3 sm:grid-cols-2" disabled={!canManage}>
                    <legend className="sr-only">GST scheme</legend>
                    {(
                      [
                        {
                          value: 'INTRA_STATE',
                          title: 'Intra-state',
                          detail: 'CGST + SGST',
                          example: '9% + 9% for 18% GST',
                        },
                        {
                          value: 'INTER_STATE',
                          title: 'Inter-state',
                          detail: 'IGST',
                          example: '18% for 18% GST',
                        },
                      ] as const
                    ).map((option) => {
                      const selected = form.gstScheme === option.value;

                      return (
                        <label
                          key={option.value}
                          className={cn(
                            'relative cursor-pointer rounded-xl border p-3.5 transition-all',
                            selected
                              ? 'border-primary/35 bg-[linear-gradient(145deg,color-mix(in_oklab,var(--primary)_10%,var(--card)),var(--card))] shadow-[var(--elevation-soft)]'
                              : 'border-border bg-card/60 hover:border-primary/25',
                            !canManage && 'cursor-not-allowed opacity-70',
                          )}
                        >
                          <input
                            type="radio"
                            name="gstScheme"
                            value={option.value}
                            checked={selected}
                            onChange={() => updateField('gstScheme', option.value)}
                            disabled={!canManage}
                            className="sr-only"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">{option.title}</span>
                            {selected ? (
                              <BadgeCheck className="size-4 text-primary" aria-hidden="true" />
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs font-medium text-primary/90">
                            {option.detail}
                          </p>
                          <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                            {option.example}
                          </p>
                        </label>
                      );
                    })}
                  </fieldset>

                  <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/40 p-3 text-[0.6875rem] leading-5 text-muted-foreground">
                    <ReceiptText
                      className="mt-0.5 size-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <p>
                      Intra-state invoices show CGST and SGST at half the total rate. Inter-state
                      invoices show IGST at the full rate.
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card className="animate-rise-in [animation-delay:140ms]">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-xl border border-gold/25 bg-gold/10 text-gold">
                      <Percent className="size-[1.1rem]" aria-hidden="true" />
                    </div>
                    <div>
                      <CardTitle className="font-display text-lg">Tax rates and pricing</CardTitle>
                      <CardDescription>
                        Applied to new sales. Existing invoices keep their original rates.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="standard-rate">Standard GST %</Label>
                      <Input
                        id="standard-rate"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        required
                        value={form.standardRate}
                        onChange={(event) => updateField('standardRate', event.target.value)}
                        disabled={!canManage}
                        inputMode="decimal"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reduced-rate">Reduced GST %</Label>
                      <Input
                        id="reduced-rate"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        required
                        value={form.reducedRate}
                        onChange={(event) => updateField('reducedRate', event.target.value)}
                        disabled={!canManage}
                        inputMode="decimal"
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card/60 p-3.5 transition-colors hover:border-primary/25">
                    <input
                      type="checkbox"
                      checked={form.pricesIncludeTax}
                      onChange={(event) => updateField('pricesIncludeTax', event.target.checked)}
                      disabled={!canManage}
                      className="mt-0.5 size-4 rounded border-input accent-[var(--primary)]"
                    />
                    <span>
                      <span className="block text-sm font-medium">Prices include GST</span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                        Use MRP-style pricing where the shelf price already contains tax.
                      </span>
                    </span>
                  </label>
                </CardContent>
              </Card>

              <Card className="animate-rise-in [animation-delay:210ms]">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 font-display text-lg">
                    <IndianRupee className="size-4 text-primary" aria-hidden="true" />
                    Indian formatting preview
                  </CardTitle>
                  <CardDescription>
                    Dates and amounts use the organization currency and locale.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="surface-sunken space-y-2 rounded-xl p-4 font-mono text-sm">
                    <p>
                      {new Intl.NumberFormat('en-IN', {
                        style: 'currency',
                        currency: organization.currency,
                        minimumFractionDigits: 2,
                      }).format(125000)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Intl.DateTimeFormat('en-IN', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                        timeZone: organization.timezone,
                      }).format(new Date())}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </form>
      )}

      <div className="flex items-start gap-3 rounded-2xl border border-border/70 bg-card/60 p-4 text-xs leading-5 text-muted-foreground">
        <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          RetailFlow records the GST presentation you choose but does not determine your tax
          liability or legal compliance. Confirm rates and intra-state or inter-state treatment with
          your accountant.
        </p>
      </div>
    </div>
  );
}
