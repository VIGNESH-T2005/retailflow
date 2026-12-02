import { PrismaPg } from '@prisma/adapter-pg';
import type { ProductUnit, RoleKey, TaxCategory } from '@retailflow/contracts';
import { loadEnvironment } from '../src/config/load-env.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { normalizeNameKey } from '../src/lib/decimal.js';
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

interface SeedProduct {
  name: string;
  sku: string;
  barcode: string;
  costPrice: string;
  sellingPrice: string;
  taxCategory: TaxCategory;
  unit: ProductUnit;
  reorderPoint: string;
  openingStock: string;
}

interface SeedCategory {
  name: string;
  description: string;
  products: SeedProduct[];
}

interface SeedCustomer {
  name: string;
  phone: string;
  email: string;
  gstin?: string;
  address: string;
}

interface SeedSupplier {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  gstin?: string;
  address: string;
  paymentTermsDays: number;
  notes?: string;
}

interface SeedOrganization {
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  users: SeedUser[];
  branches: SeedBranch[];
  categories: SeedCategory[];
  customers: SeedCustomer[];
  suppliers: SeedSupplier[];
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
    customers: [
      {
        name: 'Walk-in Customer',
        phone: '5550101001',
        email: 'walkin@riverside.test',
        address: 'Riverside Main counter',
      },
      {
        name: 'Priya Sharma',
        phone: '5550101002',
        email: 'priya.sharma@example.test',
        gstin: '27AAPFU0939F1ZV',
        address: '14 Market Street, Riverside',
      },
    ],
    suppliers: [
      {
        name: 'Hudson Valley Produce',
        contactName: 'Dana Whitfield',
        phone: '5550102001',
        email: 'orders@hudsonvalleyproduce.test',
        gstin: '27AAPFU0939F1ZV',
        address: '42 Orchard Lane, Kingston',
        paymentTermsDays: 30,
        notes: 'Fresh produce delivered Tuesday and Friday mornings.',
      },
      {
        name: 'Riverside Dairy Co.',
        contactName: 'Miguel Santos',
        phone: '5550102002',
        email: 'dispatch@riversidedairy.test',
        address: '8 Creamery Road, Riverside',
        paymentTermsDays: 15,
      },
      {
        name: 'Artisan Bakehouse',
        contactName: 'Nora Kim',
        phone: '5550102003',
        email: 'wholesale@artisanbakehouse.test',
        address: '19 Mill Street, Riverside',
        paymentTermsDays: 7,
      },
    ],
    categories: [
      {
        name: 'Produce',
        description: 'Fresh fruit and vegetables.',
        products: [
          {
            name: 'Organic Bananas',
            sku: 'BAN-001',
            barcode: '2000000000017',
            costPrice: '0.4500',
            sellingPrice: '0.7900',
            taxCategory: 'ZERO',
            unit: 'KG',
            reorderPoint: '10.000',
            openingStock: '40.000',
          },
        ],
      },
      {
        name: 'Beverages',
        description: 'Chilled and shelf-stable drinks.',
        products: [
          {
            name: 'Whole Milk 1L',
            sku: 'MILK-001',
            barcode: '2000000000024',
            costPrice: '1.2000',
            sellingPrice: '1.9900',
            taxCategory: 'REDUCED',
            unit: 'EACH',
            reorderPoint: '12.000',
            openingStock: '60.000',
          },
        ],
      },
      {
        name: 'Bakery',
        description: 'Bread and baked goods.',
        products: [
          {
            name: 'Sourdough Bread',
            sku: 'BRD-001',
            barcode: '2000000000031',
            costPrice: '2.1000',
            sellingPrice: '3.9900',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '8.000',
            openingStock: '25.000',
          },
        ],
      },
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
    customers: [
      {
        name: 'Walk-in Customer',
        phone: '5550202001',
        email: 'walkin@summit.test',
        address: 'Summit Flagship counter',
      },
      {
        name: 'Arjun Patel',
        phone: '5550202002',
        email: 'arjun.patel@example.test',
        gstin: '29AABCU9603R1ZM',
        address: '88 Trailhead Road, Summit',
      },
    ],
    suppliers: [
      {
        name: 'Alpine Gear Supply',
        contactName: 'Tessa Brooks',
        phone: '5550202001',
        email: 'sales@alpinegearsupply.test',
        gstin: '29AABCU9603R1ZM',
        address: '120 Basecamp Drive, Denver',
        paymentTermsDays: 45,
        notes: 'Outdoor hardgoods and seasonal camping inventory.',
      },
      {
        name: 'Summit Packaging',
        contactName: 'Leo Martin',
        phone: '5550202002',
        email: 'hello@summitpackaging.test',
        address: '5 Container Way, Denver',
        paymentTermsDays: 30,
      },
    ],
    categories: [
      {
        name: 'Camping',
        description: 'Packs, shelters, and camp essentials.',
        products: [
          {
            name: 'Trail Backpack 40L',
            sku: 'PACK-040',
            barcode: '3000000000018',
            costPrice: '55.0000',
            sellingPrice: '99.9900',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '4.000',
            openingStock: '12.000',
          },
        ],
      },
      {
        name: 'Drinkware',
        description: 'Bottles, flasks, and cups.',
        products: [
          {
            name: 'Insulated Bottle 750ml',
            sku: 'BTL-001',
            barcode: '3000000000025',
            costPrice: '14.5000',
            sellingPrice: '29.9900',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '10.000',
            openingStock: '30.000',
          },
        ],
      },
    ],
  },
];

interface SeededProduct {
  id: string;
  name: string;
  sku: string;
  unit: ProductUnit;
  costPrice: string;
  taxCategory: TaxCategory;
}

function roundMoney(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function money(value: number): string {
  return value.toFixed(4);
}

function taxRateBps(category: TaxCategory): number {
  if (category === 'STANDARD') {
    return 1800;
  }

  return category === 'REDUCED' ? 500 : 0;
}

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
    let ownerUserId: string | undefined;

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

      if (user.roleKey === 'owner') {
        ownerUserId = createdUser.id;
      }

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

    let mainBranchId: string | undefined;

    for (const branch of organization.branches) {
      const createdBranch = await prisma.branch.upsert({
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

      if (branch.code === 'MAIN') {
        mainBranchId = createdBranch.id;
      }
    }

    if (!ownerUserId) {
      throw new Error(`Organization ${organization.slug} did not provision an owner account.`);
    }

    if (!mainBranchId) {
      throw new Error(`Organization ${organization.slug} did not provision a MAIN branch.`);
    }

    await prisma.taxSetting.upsert({
      where: { organizationId: createdOrganization.id },
      update: {},
      create: {
        organizationId: createdOrganization.id,
        legalName: organization.name,
        address: organization.branches[0]?.name ?? null,
      },
      select: { organizationId: true },
    });

    let customerCount = 0;

    for (const customer of organization.customers) {
      const existingCustomer = await prisma.customer.findFirst({
        where: {
          organizationId: createdOrganization.id,
          phone: customer.phone,
        },
        select: { id: true },
      });

      if (!existingCustomer) {
        await prisma.customer.create({
          data: {
            organizationId: createdOrganization.id,
            name: customer.name,
            phone: customer.phone,
            email: customer.email,
            gstin: customer.gstin ?? null,
            address: customer.address,
          },
          select: { id: true },
        });
      }

      customerCount += 1;
    }

    let productCount = 0;
    const seededProducts: SeededProduct[] = [];

    for (const category of organization.categories) {
      const createdCategory = await prisma.category.upsert({
        where: {
          organizationId_nameKey: {
            organizationId: createdOrganization.id,
            nameKey: normalizeNameKey(category.name),
          },
        },
        update: {
          name: category.name,
          description: category.description,
        },
        create: {
          organizationId: createdOrganization.id,
          name: category.name,
          nameKey: normalizeNameKey(category.name),
          description: category.description,
        },
        select: { id: true, name: true },
      });

      for (const product of category.products) {
        const createdProduct = await prisma.product.upsert({
          where: {
            organizationId_sku: {
              organizationId: createdOrganization.id,
              sku: product.sku,
            },
          },
          update: {
            categoryId: createdCategory.id,
            name: product.name,
            barcode: product.barcode,
            costPrice: product.costPrice,
            sellingPrice: product.sellingPrice,
            taxCategory: product.taxCategory,
            unit: product.unit,
            status: 'ACTIVE',
            reorderPoint: product.reorderPoint,
          },
          create: {
            organizationId: createdOrganization.id,
            categoryId: createdCategory.id,
            name: product.name,
            sku: product.sku,
            barcode: product.barcode,
            costPrice: product.costPrice,
            sellingPrice: product.sellingPrice,
            taxCategory: product.taxCategory,
            unit: product.unit,
            reorderPoint: product.reorderPoint,
          },
          select: { id: true, name: true },
        });

        const existingMovement = await prisma.stockMovement.findFirst({
          where: {
            organizationId: createdOrganization.id,
            branchId: mainBranchId,
            productId: createdProduct.id,
            type: 'OPENING_BALANCE',
          },
          select: { id: true },
        });

        if (!existingMovement) {
          await prisma.stockMovement.create({
            data: {
              organizationId: createdOrganization.id,
              branchId: mainBranchId,
              productId: createdProduct.id,
              type: 'OPENING_BALANCE',
              quantityDelta: product.openingStock,
              note: 'Development seed opening balance.',
              createdByUserId: ownerUserId,
            },
            select: { id: true },
          });
        }

        productCount += 1;
        seededProducts.push({
          id: createdProduct.id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          costPrice: product.costPrice,
          taxCategory: product.taxCategory,
        });
      }
    }

    const supplierIds = new Map<string, string>();
    for (const supplier of organization.suppliers) {
      const createdSupplier = await prisma.supplier.upsert({
        where: {
          organizationId_nameKey: {
            organizationId: createdOrganization.id,
            nameKey: normalizeNameKey(supplier.name),
          },
        },
        update: {
          contactName: supplier.contactName,
          phone: supplier.phone,
          email: supplier.email,
          gstin: supplier.gstin ?? null,
          address: supplier.address,
          paymentTermsDays: supplier.paymentTermsDays,
          notes: supplier.notes ?? null,
          status: 'ACTIVE',
        },
        create: {
          organizationId: createdOrganization.id,
          name: supplier.name,
          nameKey: normalizeNameKey(supplier.name),
          contactName: supplier.contactName,
          phone: supplier.phone,
          email: supplier.email,
          gstin: supplier.gstin ?? null,
          address: supplier.address,
          paymentTermsDays: supplier.paymentTermsDays,
          notes: supplier.notes ?? null,
        },
        select: { id: true },
      });

      supplierIds.set(supplier.name, createdSupplier.id);
    }

    const primarySupplier = organization.suppliers[0];
    const primaryProduct = seededProducts[0];
    const primarySupplierId = primarySupplier ? supplierIds.get(primarySupplier.name) : undefined;

    if (primarySupplierId && primaryProduct) {
      const seedNote = 'Development seed purchase order.';
      const existingOrder = await prisma.purchaseOrder.findFirst({
        where: {
          organizationId: createdOrganization.id,
          supplierId: primarySupplierId,
          notes: seedNote,
        },
        select: { id: true },
      });

      if (!existingOrder) {
        const quantity = 10;
        const gross = roundMoney(Number(primaryProduct.costPrice) * quantity);
        const rate = taxRateBps(primaryProduct.taxCategory);
        const tax = roundMoney((gross * rate) / 10_000);
        const lineTotal = roundMoney(gross + tax);

        const sequence = await prisma.purchaseSequence.upsert({
          where: { organizationId: createdOrganization.id },
          update: { lastOrderNumber: { increment: 1 } },
          create: {
            organizationId: createdOrganization.id,
            lastOrderNumber: 1,
          },
          select: { lastOrderNumber: true },
        });
        const orderNumber = `PO-${String(sequence.lastOrderNumber).padStart(6, '0')}`;

        const order = await prisma.purchaseOrder.create({
          data: {
            organizationId: createdOrganization.id,
            branchId: mainBranchId,
            supplierId: primarySupplierId,
            orderNumber,
            sequence: sequence.lastOrderNumber,
            status: 'DRAFT',
            currency: organization.currency,
            subtotal: money(gross),
            taxTotal: money(tax),
            total: money(lineTotal),
            notes: seedNote,
            createdByUserId: ownerUserId,
          },
          select: { id: true },
        });

        await prisma.purchaseOrderItem.create({
          data: {
            organizationId: createdOrganization.id,
            purchaseOrderId: order.id,
            productId: primaryProduct.id,
            name: primaryProduct.name,
            sku: primaryProduct.sku,
            unit: primaryProduct.unit,
            quantityOrdered: quantity.toFixed(3),
            unitCost: primaryProduct.costPrice,
            taxCategory: primaryProduct.taxCategory,
            taxRateBps: rate,
            taxAmount: money(tax),
            lineTotal: money(lineTotal),
          },
          select: { id: true },
        });

        await prisma.purchaseOrder.update({
          where: {
            organizationId_id: {
              organizationId: createdOrganization.id,
              id: order.id,
            },
          },
          data: { status: 'ORDERED', orderedAt: new Date() },
          select: { id: true },
        });
      }
    }

    process.stdout.write(
      `Seeded ${createdOrganization.name} (${createdOrganization.slug}) with ${organization.users.length} users, ${organization.categories.length} categories, ${productCount} products, ${customerCount} customers, and ${organization.suppliers.length} suppliers.\n`,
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
