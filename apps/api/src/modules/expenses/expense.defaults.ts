import type { Prisma } from '../../generated/prisma/client.js';
import { normalizeNameKey } from '../../lib/decimal.js';

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Rent', description: 'Shop rent and lease payments.' },
  { name: 'Salaries', description: 'Staff salaries, wages, and bonuses.' },
  { name: 'Utilities', description: 'Electricity, water, internet, and phone bills.' },
  { name: 'Transport', description: 'Delivery, fuel, and local transport.' },
  { name: 'Packaging', description: 'Bags, boxes, and labelling supplies.' },
  { name: 'Store Maintenance', description: 'Repairs, cleaning, and upkeep.' },
  { name: 'Marketing', description: 'Advertising and promotional spend.' },
  { name: 'Miscellaneous', description: 'Other operating costs.' },
] as const;

type ExpenseCategoryWriter = Pick<Prisma.TransactionClient, 'expenseCategory'>;

export function provisionDefaultExpenseCategories(
  database: ExpenseCategoryWriter,
  organizationId: string,
) {
  return database.expenseCategory.createMany({
    data: DEFAULT_EXPENSE_CATEGORIES.map((category) => ({
      organizationId,
      name: category.name,
      nameKey: normalizeNameKey(category.name),
      description: category.description,
    })),
    skipDuplicates: true,
  });
}
