export interface CustomerFormValues {
  name: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
}

export type CustomerFormField = keyof CustomerFormValues;
export type CustomerFormErrors = Partial<Record<CustomerFormField, string>>;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const gstinPattern = /^[0-9A-Z]+$/;

/** Mirrors the shared customer contracts so the API never sees avoidable errors. */
export function validateCustomerForm(values: CustomerFormValues): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  const name = values.name.trim();
  const phone = values.phone.trim();
  const email = values.email.trim();
  const gstin = values.gstin.trim().toUpperCase();
  const address = values.address.trim();

  if (name.length < 2) {
    errors.name = 'Customer name must be at least 2 characters.';
  } else if (name.length > 120) {
    errors.name = 'Customer name must be at most 120 characters.';
  }

  if (phone.length > 0 && phone.length < 3) {
    errors.phone = 'Phone must be at least 3 characters.';
  } else if (phone.length > 32) {
    errors.phone = 'Phone must be at most 32 characters.';
  }

  if (email.length > 0) {
    if (email.length > 254) {
      errors.email = 'Email must be at most 254 characters.';
    } else if (!emailPattern.test(email)) {
      errors.email = 'Enter a valid email address.';
    }
  }

  if (gstin.length > 0) {
    if (gstin.length < 5) {
      errors.gstin = 'GSTIN must be at least 5 characters.';
    } else if (gstin.length > 32) {
      errors.gstin = 'GSTIN must be at most 32 characters.';
    } else if (!gstinPattern.test(gstin)) {
      errors.gstin = 'GSTIN may contain letters and numbers only.';
    }
  }

  if (address.length > 500) {
    errors.address = 'Address must be at most 500 characters.';
  }

  return errors;
}

/** Two-letter monogram for the customer directory avatar. */
export function customerInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
