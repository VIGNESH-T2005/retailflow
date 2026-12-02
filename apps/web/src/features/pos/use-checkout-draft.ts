import type { PaymentMethod, PosProduct } from '@retailflow/contracts';
import { formatMoney, formatQuantity } from '@retailflow/contracts';
import Decimal from 'decimal.js';
import { useState } from 'react';

export type CartLine = {
  product: PosProduct;
  quantity: string;
  discount: string;
};

export type PaymentDraft = {
  id: string;
  method: PaymentMethod;
  amount: string;
  tenderedAmount: string;
  reference: string;
};

type DraftState = {
  cart: CartLine[];
  customerId: string | null;
  payments: PaymentDraft[];
  notes: string;
  checkoutKey: string;
};

export type AddProductResult = 'added' | 'incremented' | 'limit-reached' | 'out-of-stock';

function newCheckoutKey(): string {
  return `pos-${crypto.randomUUID()}`;
}

function newPaymentId(): string {
  return `pay-${crypto.randomUUID()}`;
}

function initialDraft(): DraftState {
  return {
    cart: [],
    customerId: null,
    payments: [],
    notes: '',
    checkoutKey: newCheckoutKey(),
  };
}

export function useCheckoutDraft() {
  const [draft, setDraft] = useState<DraftState>(initialDraft);

  function update(updater: (current: DraftState) => DraftState): void {
    setDraft((current) => ({
      ...updater(current),
      checkoutKey: newCheckoutKey(),
    }));
  }

  function addProduct(product: PosProduct): AddProductResult {
    const available = new Decimal(product.availableQuantity);

    if (available.lessThanOrEqualTo(0)) {
      return 'out-of-stock';
    }

    const existing = draft.cart.find((line) => line.product.id === product.id);

    if (!existing) {
      update((current) => ({
        ...current,
        cart: [...current.cart, { product, quantity: formatQuantity(1), discount: formatMoney(0) }],
      }));
      return 'added';
    }

    const nextQuantity = new Decimal(existing.quantity).plus(1);
    if (nextQuantity.greaterThan(available)) {
      return 'limit-reached';
    }

    update((current) => ({
      ...current,
      cart: current.cart.map((line) =>
        line.product.id === product.id
          ? {
              ...line,
              product: { ...line.product, availableQuantity: product.availableQuantity },
              quantity: formatQuantity(nextQuantity),
            }
          : line,
      ),
    }));
    return 'incremented';
  }

  function setQuantity(productId: string, quantity: string): void {
    update((current) => ({
      ...current,
      cart: current.cart.map((line) =>
        line.product.id === productId ? { ...line, quantity } : line,
      ),
    }));
  }

  function nudgeQuantity(productId: string, delta: number): void {
    const line = draft.cart.find((entry) => entry.product.id === productId);
    if (!line) {
      return;
    }

    const next = new Decimal(line.quantity).plus(delta);
    if (next.lessThanOrEqualTo(0)) {
      removeLine(productId);
      return;
    }

    if (next.greaterThan(line.product.availableQuantity)) {
      return;
    }

    setQuantity(productId, formatQuantity(next));
  }

  function setDiscount(productId: string, discount: string): void {
    update((current) => ({
      ...current,
      cart: current.cart.map((line) =>
        line.product.id === productId ? { ...line, discount } : line,
      ),
    }));
  }

  function removeLine(productId: string): void {
    update((current) => ({
      ...current,
      cart: current.cart.filter((line) => line.product.id !== productId),
    }));
  }

  function clearCart(): void {
    update((current) => ({ ...current, cart: [] }));
  }

  function setCustomerId(customerId: string | null): void {
    update((current) => ({ ...current, customerId }));
  }

  function setNotes(notes: string): void {
    update((current) => ({ ...current, notes }));
  }

  function addPayment(method: PaymentMethod, amount: string): void {
    update((current) => ({
      ...current,
      payments: [
        ...current.payments,
        {
          id: newPaymentId(),
          method,
          amount,
          tenderedAmount: method === 'CASH' ? amount : '',
          reference: '',
        },
      ],
    }));
  }

  function updatePayment(id: string, patch: Partial<Omit<PaymentDraft, 'id'>>): void {
    update((current) => ({
      ...current,
      payments: current.payments.map((payment) =>
        payment.id === id ? { ...payment, ...patch } : payment,
      ),
    }));
  }

  function removePayment(id: string): void {
    update((current) => ({
      ...current,
      payments: current.payments.filter((payment) => payment.id !== id),
    }));
  }

  function clearPayments(): void {
    update((current) => ({ ...current, payments: [] }));
  }

  function resetAfterSale(): void {
    setDraft(initialDraft());
  }

  return {
    cart: draft.cart,
    customerId: draft.customerId,
    payments: draft.payments,
    notes: draft.notes,
    checkoutKey: draft.checkoutKey,
    addProduct,
    setQuantity,
    nudgeQuantity,
    setDiscount,
    removeLine,
    clearCart,
    setCustomerId,
    setNotes,
    addPayment,
    updatePayment,
    removePayment,
    clearPayments,
    resetAfterSale,
  };
}
