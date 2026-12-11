import { z } from 'zod';

export const roleKeySchema = z.enum(['owner', 'admin', 'manager', 'cashier']);
export const assignableRoleKeySchema = z.enum(['admin', 'manager', 'cashier']);
export const userStatusSchema = z.enum(['ACTIVE', 'DISABLED']);
export const membershipStatusSchema = z.enum(['ACTIVE', 'INVITED', 'SUSPENDED']);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address.').max(254));

export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters.')
  .max(128, 'Password must be at most 128 characters.');

export const organizationSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Slug must be at least 3 characters.')
  .max(64, 'Slug must be at most 64 characters.')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug may contain lowercase letters, numbers, and single hyphens.',
  );

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Currency must be a three-letter ISO 4217 code.');

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-IN', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Timezone must be a valid IANA timezone.');

export const registerRequestSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100),
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export const loginRequestSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();

export const createOrganizationRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: organizationSlugSchema,
    timezone: timezoneSchema.default('Asia/Kolkata'),
    currency: currencySchema.default('INR'),
  })
  .strict();

export const addMemberRequestSchema = z
  .object({
    email: emailSchema,
    roleKey: assignableRoleKeySchema,
  })
  .strict();

export const updateMemberRoleRequestSchema = z
  .object({
    roleKey: assignableRoleKeySchema,
  })
  .strict();

export const branchCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, 'Branch code must be at least 2 characters.')
  .max(16, 'Branch code must be at most 16 characters.')
  .regex(/^[A-Z0-9]+$/, 'Branch code may contain letters and numbers only.');

const branchAddressSchema = z
  .string()
  .trim()
  .min(1, 'Enter a branch address.')
  .max(500, 'Branch address must be at most 500 characters.')
  .nullable();

const branchPhoneSchema = z
  .string()
  .trim()
  .min(6, 'Branch phone must be at least 6 characters.')
  .max(32, 'Branch phone must be at most 32 characters.')
  .regex(/^[0-9+()\-\s]+$/, 'Branch phone may contain digits, spaces, and + ( ) - only.')
  .nullable();

const branchTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time such as 09:00.')
  .nullable();

function operatingHoursAreComplete(value: {
  opensAt?: string | null | undefined;
  closesAt?: string | null | undefined;
}): boolean {
  return (value.opensAt != null) === (value.closesAt != null);
}

function operatingHoursAreDistinct(value: {
  opensAt?: string | null | undefined;
  closesAt?: string | null | undefined;
}): boolean {
  return value.opensAt == null || value.closesAt == null || value.opensAt !== value.closesAt;
}

export const createBranchRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: branchCodeSchema,
    address: branchAddressSchema.optional(),
    phone: branchPhoneSchema.optional(),
    email: emailSchema.nullable().optional(),
    opensAt: branchTimeSchema.optional(),
    closesAt: branchTimeSchema.optional(),
  })
  .strict()
  .refine(operatingHoursAreComplete, {
    path: ['closesAt'],
    message: 'Provide both opening and closing times, or neither.',
  })
  .refine(operatingHoursAreDistinct, {
    path: ['closesAt'],
    message: 'Opening and closing times must be different.',
  });

export const updateBranchRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    isActive: z.boolean().optional(),
    address: branchAddressSchema.optional(),
    phone: branchPhoneSchema.optional(),
    email: emailSchema.nullable().optional(),
    opensAt: branchTimeSchema.optional(),
    closesAt: branchTimeSchema.optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide at least one branch field to update.',
  })
  .refine(operatingHoursAreDistinct, {
    path: ['closesAt'],
    message: 'Opening and closing times must be different.',
  });

export const userSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  status: userStatusSchema,
  createdAt: z.iso.datetime(),
});

export const organizationSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  timezone: z.string(),
  currency: z.string().length(3),
  roleKey: roleKeySchema,
  permissions: z.array(z.string()),
});

export const organizationSchema = organizationSummarySchema.extend({
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const authSessionSchema = z.object({
  user: userSchema,
  organizations: z.array(organizationSummarySchema),
});

export const membershipSchema = z.object({
  id: z.uuid(),
  user: z.object({
    id: z.uuid(),
    email: z.email(),
    displayName: z.string(),
    status: userStatusSchema,
  }),
  roleKey: roleKeySchema,
  status: membershipStatusSchema,
  createdAt: z.iso.datetime(),
});

export const branchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.email().nullable(),
  opensAt: branchTimeSchema,
  closesAt: branchTimeSchema,
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
});

export const roleSchema = z.object({
  key: roleKeySchema,
  name: z.string(),
  description: z.string(),
  isSystem: z.boolean(),
  permissions: z.array(z.string()),
});

export const authSessionEnvelopeSchema = z.object({
  data: authSessionSchema,
});

export const organizationsEnvelopeSchema = z.object({
  data: z.array(organizationSummarySchema),
});

export const organizationEnvelopeSchema = z.object({
  data: organizationSchema,
});

export const membersEnvelopeSchema = z.object({
  data: z.array(membershipSchema),
});

export const branchesEnvelopeSchema = z.object({
  data: z.array(branchSchema),
});

export const branchEnvelopeSchema = z.object({
  data: branchSchema,
});

export const membershipEnvelopeSchema = z.object({
  data: membershipSchema,
});

export const rolesEnvelopeSchema = z.object({
  data: z.array(roleSchema),
});

export type RoleKey = z.infer<typeof roleKeySchema>;
export type AssignableRoleKey = z.infer<typeof assignableRoleKeySchema>;
export type UserStatus = z.infer<typeof userStatusSchema>;
export type MembershipStatus = z.infer<typeof membershipStatusSchema>;
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type CreateOrganizationRequest = z.infer<typeof createOrganizationRequestSchema>;
export type AddMemberRequest = z.infer<typeof addMemberRequestSchema>;
export type UpdateMemberRoleRequest = z.infer<typeof updateMemberRoleRequestSchema>;
export type CreateBranchRequest = z.infer<typeof createBranchRequestSchema>;
export type UpdateBranchRequest = z.infer<typeof updateBranchRequestSchema>;
export type User = z.infer<typeof userSchema>;
export type OrganizationSummary = z.infer<typeof organizationSummarySchema>;
export type Organization = z.infer<typeof organizationSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
export type Membership = z.infer<typeof membershipSchema>;
export type Branch = z.infer<typeof branchSchema>;
export type Role = z.infer<typeof roleSchema>;
