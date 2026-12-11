import type { PaymentMethod } from '@retailflow/contracts';
import { ApiRequestError } from './api-client';

export const APP_LOCALE = 'en-IN';
export const APP_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_CURRENCY = 'INR';

const paymentMethodLabels: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  STORE_CREDIT: 'Store credit',
};

export function formatPaymentMethod(method: PaymentMethod): string {
  return paymentMethodLabels[method];
}

export function formatUptime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainingSeconds = seconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  return `${remainingSeconds}s`;
}

export function formatClock(date: Date | undefined, timeZone = APP_TIMEZONE): string {
  if (!date) {
    return 'Not checked yet';
  }

  return new Intl.DateTimeFormat(APP_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);
}

export function formatLatency(milliseconds: number): string {
  if (milliseconds < 1_000) {
    return `${milliseconds} ms`;
  }

  return `${(milliseconds / 1_000).toFixed(2)} s`;
}

export function formatCurrency(value: string | number, currency = DEFAULT_CURRENCY): string {
  const numericValue = typeof value === 'string' ? Number(value) : value;

  if (!Number.isFinite(numericValue)) {
    return `${currency} ${value}`;
  }

  try {
    return new Intl.NumberFormat(APP_LOCALE, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numericValue);
  } catch {
    return `${currency} ${value}`;
  }
}

export function formatCompactCurrency(value: string | number, currency = DEFAULT_CURRENCY): string {
  const numericValue = typeof value === 'string' ? Number(value) : value;

  if (!Number.isFinite(numericValue)) {
    return `${currency} ${value}`;
  }

  try {
    if (Math.abs(numericValue) < 1_000) {
      return new Intl.NumberFormat(APP_LOCALE, {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(numericValue);
    }

    return new Intl.NumberFormat(APP_LOCALE, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(numericValue);
  } catch {
    return `${currency} ${value}`;
  }
}

export function formatDate(value: string | Date, timeZone = APP_TIMEZONE): string {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat(APP_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(date);
}

export function formatDateTime(value: string | Date, timeZone = APP_TIMEZONE): string {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat(APP_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);
}

export function formatNumber(value: string | number): string {
  const numericValue = typeof value === 'string' ? Number(value) : value;

  if (!Number.isFinite(numericValue)) {
    return String(value);
  }

  return new Intl.NumberFormat(APP_LOCALE).format(numericValue);
}

export function formatQuantity(value: string | number): string {
  const numericValue = typeof value === 'string' ? Number(value) : value;

  if (!Number.isFinite(numericValue)) {
    return String(value);
  }

  return new Intl.NumberFormat(APP_LOCALE, {
    maximumFractionDigits: 3,
  }).format(numericValue);
}

export function formatTime(value: string | Date, timeZone = APP_TIMEZONE): string {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat(APP_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);
}

const unitLabels: Record<string, string> = {
  EACH: 'pcs',
  KG: 'kg',
  G: 'g',
  L: 'L',
  ML: 'ml',
  PACK: 'pack',
  BOX: 'box',
};

export function formatUnit(unit: string): string {
  return unitLabels[unit] ?? unit.toLowerCase();
}

export function formatTaxRate(basisPoints: number): string {
  return `${(basisPoints / 100).toFixed(basisPoints % 100 === 0 ? 0 : 2)}%`;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'An unexpected error occurred.';
}

export function getRequestId(error: unknown): string | undefined {
  return error instanceof ApiRequestError ? error.requestId : undefined;
}
