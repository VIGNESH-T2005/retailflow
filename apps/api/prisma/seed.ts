import { PrismaPg } from '@prisma/adapter-pg';
import type { RoleKey } from '@retailflow/contracts';
import { loadEnvironment } from '../src/config/load-env.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { ensureSystemRoles } from '../src/modules/rbac/role-setup.js';

loadEnvironment();

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to seed the database.');
}

function readSeedPassword(): string {
  const value = process.env.SEED_PASSWORD;
  if (!value || value.length < 12) {
    throw new Error('SEED_PASSWORD must be set to at least 12 characters before seeding.');
  }

  return value;
}

const seedPassword = readSeedPassword();

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to seed demonstration data in production.');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl, max: 2 }),
});

interface SeedUser {
  email: string;
  displayName: string;
  roleKey: RoleKey;
}

interface SeedBranch {
  name: string;
  code: string;
}

interface SeedOrganization {
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  users: SeedUser[];
  branches: SeedBranch[];
}

const organizations: SeedOrganization[] = [
  {
    name: 'Riverside Market',
    slug: 'riverside-market',
    timezone: 'America/New_York',
    currency: 'USD',
    users: [
      { email: 'owner@riverside.test', displayName: 'Riley Owner', roleKey: 'owner' },
      { email: 'manager@riverside.test', displayName: 'Morgan Manager', roleKey: 'manager' },
      { email: 'cashier@riverside.test', displayName: 'Casey Cashier', roleKey: 'cashier' },
    ],
    branches: [
      { name: 'Riverside Main', code: 'MAIN' },
      { name: 'Riverside North', code: 'NORTH' },
    ],
  },
  {
    name: 'Summit Outdoors',
    slug: 'summit-outdoors',
    timezone: 'America/Denver',
    currency: 'USD',
    users: [
      { email: 'owner@summit.test', displayName: 'Sam Owner', roleKey: 'owner' },
      { email: 'manager@summit.test', displayName: 'Alex Manager', roleKey: 'manager' },
      { email: 'cashier@summit.test', displayName: 'Jordan Cashier', roleKey: 'cashier' },
    ],
    branches: [{ name: 'Summit Flagship', code: 'MAIN' }],
  },
];

async function seed(): Promise<void> {
  const passwordHashByEmail = new Map<string, string>();

  for (const organization of organizations) {
    const createdOrganization = await prisma.organization.upsert({
      where: { slug: organization.slug },
      update: {
        name: organization.name,
        timezone: organization.timezone,
        currency: organization.currency,
      },
      create: {
        name: organization.name,
        slug: organization.slug,
        timezone: organization.timezone,
        currency: organization.currency,
      },
      select: { id: true, name: true, slug: true },
    });

    const roles = await ensureSystemRoles(prisma, createdOrganization.id);

    for (const user of organization.users) {
      let passwordHash = passwordHashByEmail.get(user.email);
      if (!passwordHash) {
        passwordHash = await hashPassword(seedPassword);
        passwordHashByEmail.set(user.email, passwordHash);
      }

      const createdUser = await prisma.user.upsert({
        where: { email: user.email },
        update: {
          displayName: user.displayName,
          passwordHash,
          status: 'ACTIVE',
        },
        create: {
          email: user.email,
          displayName: user.displayName,
          passwordHash,
        },
        select: { id: true },
      });

      const role = roles.get(user.roleKey);
      if (!role) {
        throw new Error(`Role "${user.roleKey}" was not provisioned for ${organization.slug}.`);
      }

      await prisma.membership.upsert({
        where: {
          organizationId_userId: {
            organizationId: createdOrganization.id,
            userId: createdUser.id,
          },
        },
        update: { roleId: role.id, status: 'ACTIVE' },
        create: {
          organizationId: createdOrganization.id,
          userId: createdUser.id,
          roleId: role.id,
        },
        select: { id: true },
      });
    }

    for (const branch of organization.branches) {
      await prisma.branch.upsert({
        where: {
          organizationId_code: {
            organizationId: createdOrganization.id,
            code: branch.code,
          },
        },
        update: { name: branch.name, isActive: true },
        create: {
          organizationId: createdOrganization.id,
          name: branch.name,
          code: branch.code,
        },
        select: { id: true },
      });
    }

    process.stdout.write(
      `Seeded ${createdOrganization.name} (${createdOrganization.slug}) with ${organization.users.length} users.\n`,
    );
  }
}

seed()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    process.stderr.write(
      `Seeding failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    await prisma.$disconnect();
    process.exitCode = 1;
  });
