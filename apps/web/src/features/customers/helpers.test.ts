import { describe, expect, it } from 'vitest';
import { customerInitials, validateCustomerForm, type CustomerFormValues } from './helpers';

const validForm: CustomerFormValues = {
  name: 'Meera Krishnan',
  phone: '+91 98400 12345',
  email: 'meera@example.com',
  gstin: '33ABCDE1234F1Z5',
  address: '18 Kasturi Street, Adyar, Chennai 600020',
};

describe('customer form validation', () => {
  it('accepts a complete customer form and a name-only customer', () => {
    expect(validateCustomerForm(validForm)).toEqual({});
    expect(
      validateCustomerForm({ name: 'Ravi', phone: '', email: '', gstin: '', address: '' }),
    ).toEqual({});
  });

  it('requires a real name and well-formed contact details', () => {
    const errors = validateCustomerForm({
      name: ' ',
      phone: '12',
      email: 'not-an-email',
      gstin: 'AB-12',
      address: 'x'.repeat(501),
    });

    expect(errors.name).toBeDefined();
    expect(errors.phone).toBeDefined();
    expect(errors.email).toBeDefined();
    expect(errors.gstin).toBeDefined();
    expect(errors.address).toBeDefined();
  });

  it('accepts lowercase GSTIN input because the API normalizes case', () => {
    expect(validateCustomerForm({ ...validForm, gstin: '33abcde1234f1z5' })).toEqual({});
  });
});

describe('customer initials', () => {
  it('builds a two-letter monogram', () => {
    expect(customerInitials('Meera Krishnan')).toBe('MK');
    expect(customerInitials('Ravi')).toBe('R');
    expect(customerInitials('  ')).toBe('');
  });
});
