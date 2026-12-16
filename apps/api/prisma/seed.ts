import { PrismaPg } from '@prisma/adapter-pg';
import type { ProductUnit, RoleKey, TaxCategory } from '@retailflow/contracts';
import { loadEnvironment } from '../src/config/load-env.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { normalizeNameKey } from '../src/lib/decimal.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { provisionDefaultExpenseCategories } from '../src/modules/expenses/expense.defaults.js';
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
  address?: string;
  phone?: string;
  email?: string;
  opensAt?: string;
  closesAt?: string;
}

interface SeedProduct {
  name: string;
  sku: string;
  barcode: string;
  hsnCode: string;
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
  openingCredit?: string;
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
  taxAddress: string;
  users: SeedUser[];
  branches: SeedBranch[];
  categories: SeedCategory[];
  customers: SeedCustomer[];
  suppliers: SeedSupplier[];
}

const organizations: SeedOrganization[] = [
  {
    name: 'Kaveri Fresh Market',
    slug: 'riverside-market',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    taxAddress: '12 Venkatnarayana Road, T. Nagar, Chennai, Tamil Nadu 600017',
    users: [
      { email: 'owner@riverside.test', displayName: 'Vignesh', roleKey: 'owner' },
      { email: 'manager@riverside.test', displayName: 'Karthik Subramanian', roleKey: 'manager' },
      { email: 'cashier@riverside.test', displayName: 'Divya Prakash', roleKey: 'cashier' },
    ],
    branches: [
      {
        name: 'T. Nagar Flagship',
        code: 'MAIN',
        address: '12 Venkatnarayana Road, T. Nagar, Chennai, Tamil Nadu 600017',
        phone: '+91 44 4000 1000',
        email: 'main@kaverifresh.test',
        opensAt: '08:00',
        closesAt: '22:00',
      },
      {
        name: 'Adyar',
        code: 'NORTH',
        address: '45 Sardar Patel Road, Adyar, Chennai, Tamil Nadu 600020',
        phone: '+91 44 4000 2000',
        email: 'adyar@kaverifresh.test',
        opensAt: '09:00',
        closesAt: '21:00',
      },
    ],
    customers: [
      {
        name: 'Walk-in Customer',
        phone: '+91 44 4000 1001',
        email: 'walkin@riverside.test',
        address: 'T. Nagar Flagship, Chennai, Tamil Nadu 600017',
      },
      {
        name: 'Meenakshi Sundaram',
        phone: '+91 44 4000 1002',
        email: 'meenakshi.sundaram@example.test',
        address: '12 Venkatnarayana Road, T. Nagar, Chennai, Tamil Nadu 600017',
        openingCredit: '250.0000',
      },
    ],
    suppliers: [
      {
        name: 'Koyambedu Fresh Produce',
        contactName: 'S. Ramesh',
        phone: '+91 44 4000 2001',
        email: 'orders@koyambedufresh.test',
        address: 'Koyambedu Wholesale Market, Chennai, Tamil Nadu 600107',
        paymentTermsDays: 15,
        notes: 'Fresh produce delivered Tuesday and Friday mornings.',
      },
      {
        name: 'Chennai Dairy Co-operative',
        contactName: 'R. Padmavathi',
        phone: '+91 44 4000 2002',
        email: 'dispatch@chennaidairy.test',
        address: 'Ambattur Industrial Estate, Chennai, Tamil Nadu 600058',
        paymentTermsDays: 15,
      },
      {
        name: 'Mylapore Bakehouse',
        contactName: 'N. Srinivasan',
        phone: '+91 44 4000 2003',
        email: 'wholesale@mylaporebakehouse.test',
        address: '18 Kutchery Road, Mylapore, Chennai, Tamil Nadu 600004',
        paymentTermsDays: 7,
      },
    ],
    categories: [
      {
        name: 'Produce',
        description: 'Fresh fruit and vegetables.',
        products: [
          {
            name: 'Nendran Bananas',
            sku: 'BAN-001',
            barcode: '2000000000017',
            hsnCode: '0803',
            costPrice: '28.0000',
            sellingPrice: '45.0000',
            taxCategory: 'ZERO',
            unit: 'KG',
            reorderPoint: '10.000',
            openingStock: '40.000',
          },
          {
            name: 'Tomatoes',
            sku: 'TOM-001',
            barcode: '2000000000048',
            hsnCode: '0702',
            costPrice: '22.0000',
            sellingPrice: '38.0000',
            taxCategory: 'ZERO',
            unit: 'KG',
            reorderPoint: '15.000',
            openingStock: '35.000',
          },
          {
            name: 'Tender Coconut',
            sku: 'COC-001',
            barcode: '2000000000055',
            hsnCode: '0801',
            costPrice: '22.0000',
            sellingPrice: '35.0000',
            taxCategory: 'ZERO',
            unit: 'EACH',
            reorderPoint: '12.000',
            openingStock: '30.000',
          },
        ],
      },
      {
        name: 'Staples',
        description: 'Rice, dal, oil, and pantry staples.',
        products: [
          {
            name: 'Sona Masoori Rice 5kg',
            sku: 'RICE-5K',
            barcode: '2000000000062',
            hsnCode: '100630',
            costPrice: '320.0000',
            sellingPrice: '395.0000',
            taxCategory: 'REDUCED',
            unit: 'PACK',
            reorderPoint: '6.000',
            openingStock: '18.000',
          },
          {
            name: 'Urad Dal 1kg',
            sku: 'DAL-001',
            barcode: '2000000000079',
            hsnCode: '071331',
            costPrice: '140.0000',
            sellingPrice: '175.0000',
            taxCategory: 'REDUCED',
            unit: 'KG',
            reorderPoint: '8.000',
            openingStock: '24.000',
          },
          {
            name: 'Cold-Pressed Sesame Oil 1L',
            sku: 'OIL-001',
            barcode: '2000000000086',
            hsnCode: '151550',
            costPrice: '260.0000',
            sellingPrice: '310.0000',
            taxCategory: 'REDUCED',
            unit: 'L',
            reorderPoint: '6.000',
            openingStock: '20.000',
          },
        ],
      },
      {
        name: 'Beverages',
        description: 'Chilled and shelf-stable drinks.',
        products: [
          {
            name: 'Chennai Dairy Toned Milk 1L',
            sku: 'MILK-001',
            barcode: '2000000000024',
            hsnCode: '040110',
            costPrice: '38.0000',
            sellingPrice: '46.0000',
            taxCategory: 'REDUCED',
            unit: 'EACH',
            reorderPoint: '12.000',
            openingStock: '60.000',
          },
          {
            name: 'Filter Coffee Decoction 500ml',
            sku: 'COF-500',
            barcode: '2000000000093',
            hsnCode: '210112',
            costPrice: '90.0000',
            sellingPrice: '120.0000',
            taxCategory: 'REDUCED',
            unit: 'EACH',
            reorderPoint: '10.000',
            openingStock: '28.000',
          },
          {
            name: 'Tender Coconut Water 200ml',
            sku: 'CWR-200',
            barcode: '2000000000109',
            hsnCode: '220299',
            costPrice: '25.0000',
            sellingPrice: '40.0000',
            taxCategory: 'ZERO',
            unit: 'EACH',
            reorderPoint: '12.000',
            openingStock: '36.000',
          },
        ],
      },
      {
        name: 'Bakery',
        description: 'Bread and baked goods.',
        products: [
          {
            name: 'Mylapore Sourdough Loaf',
            sku: 'BRD-001',
            barcode: '2000000000031',
            hsnCode: '190590',
            costPrice: '65.0000',
            sellingPrice: '120.0000',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '8.000',
            openingStock: '25.000',
          },
          {
            name: 'Butter Croissant',
            sku: 'CRS-001',
            barcode: '2000000000116',
            hsnCode: '190590',
            costPrice: '35.0000',
            sellingPrice: '60.0000',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '10.000',
            openingStock: '30.000',
          },
          {
            name: 'Mixture Biscuits 250g',
            sku: 'BIS-250',
            barcode: '2000000000123',
            hsnCode: '190531',
            costPrice: '45.0000',
            sellingPrice: '70.0000',
            taxCategory: 'STANDARD',
            unit: 'PACK',
            reorderPoint: '12.000',
            openingStock: '40.000',
          },
        ],
      },
    ],
  },
  {
    name: 'Nilgiri Outdoor Co.',
    slug: 'summit-outdoors',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    taxAddress: '45 D.B. Road, R.S. Puram, Coimbatore, Tamil Nadu 641002',
    users: [
      { email: 'owner@summit.test', displayName: 'Arun Prakash', roleKey: 'owner' },
      { email: 'manager@summit.test', displayName: 'Revathi Iyer', roleKey: 'manager' },
      { email: 'cashier@summit.test', displayName: 'S. Vignesh', roleKey: 'cashier' },
    ],
    branches: [{ name: 'R.S. Puram Store', code: 'MAIN' }],
    customers: [
      {
        name: 'Walk-in Customer',
        phone: '+91 422 4000 1001',
        email: 'walkin@summit.test',
        address: 'R.S. Puram Store, Coimbatore, Tamil Nadu 641002',
      },
      {
        name: 'Ananya Krishnan',
        phone: '+91 422 4000 1002',
        email: 'ananya.krishnan@example.test',
        address: '45 D.B. Road, R.S. Puram, Coimbatore, Tamil Nadu 641002',
        openingCredit: '300.0000',
      },
    ],
    suppliers: [
      {
        name: 'Nilgiri Weavers Co-op',
        contactName: 'M. Selvaraj',
        phone: '+91 422 4000 2001',
        email: 'sales@nilgiriweavers.test',
        address: 'Coonoor, The Nilgiris, Tamil Nadu 643101',
        paymentTermsDays: 30,
        notes: 'Handwoven textiles and travel accessories.',
      },
      {
        name: 'Coimbatore Packaging House',
        contactName: 'K. Priya',
        phone: '+91 422 4000 2002',
        email: 'hello@cbepackaging.test',
        address: 'Peelamedu, Coimbatore, Tamil Nadu 641004',
        paymentTermsDays: 30,
      },
    ],
    categories: [
      {
        name: 'Travel',
        description: 'Packs and travel essentials.',
        products: [
          {
            name: 'Nilgiri Canvas Backpack 40L',
            sku: 'PACK-040',
            barcode: '3000000000018',
            hsnCode: '420292',
            costPrice: '1450.0000',
            sellingPrice: '2499.0000',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '4.000',
            openingStock: '12.000',
          },
          {
            name: 'Cotton Travel Pouch',
            sku: 'POU-001',
            barcode: '3000000000032',
            hsnCode: '630790',
            costPrice: '180.0000',
            sellingPrice: '349.0000',
            taxCategory: 'REDUCED',
            unit: 'EACH',
            reorderPoint: '15.000',
            openingStock: '45.000',
          },
        ],
      },
      {
        name: 'Drinkware',
        description: 'Bottles, flasks, and cups.',
        products: [
          {
            name: 'Copper Water Bottle 750ml',
            sku: 'BTL-001',
            barcode: '3000000000025',
            hsnCode: '741810',
            costPrice: '520.0000',
            sellingPrice: '899.0000',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '10.000',
            openingStock: '30.000',
          },
          {
            name: 'Coimbatore Coffee Flask 500ml',
            sku: 'FLK-500',
            barcode: '3000000000049',
            hsnCode: '961700',
            costPrice: '420.0000',
            sellingPrice: '749.0000',
            taxCategory: 'STANDARD',
            unit: 'EACH',
            reorderPoint: '8.000',
            openingStock: '22.000',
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
    await provisionDefaultExpenseCategories(prisma, createdOrganization.id);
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
        update: {
          name: branch.name,
          isActive: true,
          address: branch.address ?? null,
          phone: branch.phone ?? null,
          email: branch.email ?? null,
          opensAt: branch.opensAt ?? null,
          closesAt: branch.closesAt ?? null,
        },
        create: {
          organizationId: createdOrganization.id,
          name: branch.name,
          code: branch.code,
          address: branch.address ?? null,
          phone: branch.phone ?? null,
          email: branch.email ?? null,
          opensAt: branch.opensAt ?? null,
          closesAt: branch.closesAt ?? null,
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
      update: {
        legalName: organization.name,
        address: organization.taxAddress,
        gstScheme: 'INTRA_STATE',
      },
      create: {
        organizationId: createdOrganization.id,
        legalName: organization.name,
        address: organization.taxAddress,
        gstScheme: 'INTRA_STATE',
      },
      select: { organizationId: true },
    });

    let customerCount = 0;
    const customerIdsByEmail = new Map<string, string>();

    for (const customer of organization.customers) {
      const existingCustomer = await prisma.customer.findFirst({
        where: {
          organizationId: createdOrganization.id,
          email: customer.email,
        },
        select: { id: true },
      });

      const savedCustomer = existingCustomer
        ? await prisma.customer.update({
            where: { id: existingCustomer.id },
            data: {
              name: customer.name,
              phone: customer.phone,
              gstin: customer.gstin ?? null,
              address: customer.address,
            },
            select: { id: true },
          })
        : await prisma.customer.create({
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

      customerIdsByEmail.set(customer.email, savedCustomer.id);
      customerCount += 1;
    }

    for (const customer of organization.customers) {
      if (!customer.openingCredit) {
        continue;
      }

      const customerId = customerIdsByEmail.get(customer.email);
      if (!customerId) {
        throw new Error(`Customer ${customer.email} was not seeded.`);
      }

      const existingCredit = await prisma.customerCreditEntry.findFirst({
        where: {
          organizationId: createdOrganization.id,
          customerId,
        },
        select: { id: true },
      });

      if (existingCredit) {
        continue;
      }

      await prisma.customerCreditEntry.create({
        data: {
          organizationId: createdOrganization.id,
          customerId,
          branchId: mainBranchId,
          type: 'ISSUE',
          amount: customer.openingCredit,
          balanceAfter: customer.openingCredit,
          note: 'Opening store credit',
          createdByUserId: ownerUserId,
        },
        select: { id: true },
      });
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
            hsnCode: product.hsnCode,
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
            hsnCode: product.hsnCode,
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
      const existingSupplier = await prisma.supplier.findFirst({
        where: {
          organizationId: createdOrganization.id,
          email: supplier.email,
        },
        select: { id: true },
      });

      const supplierData = {
        name: supplier.name,
        nameKey: normalizeNameKey(supplier.name),
        contactName: supplier.contactName,
        phone: supplier.phone,
        email: supplier.email,
        gstin: supplier.gstin ?? null,
        address: supplier.address,
        paymentTermsDays: supplier.paymentTermsDays,
        notes: supplier.notes ?? null,
        status: 'ACTIVE' as const,
      };

      const createdSupplier = existingSupplier
        ? await prisma.supplier.update({
            where: { id: existingSupplier.id },
            data: supplierData,
            select: { id: true },
          })
        : await prisma.supplier.create({
            data: {
              organizationId: createdOrganization.id,
              ...supplierData,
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
