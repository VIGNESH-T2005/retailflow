import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/layout/app-shell';
import { RequireAuth } from '@/features/auth/require-auth';
import { ActivityPage } from '@/pages/activity-page';
import { BranchesPage } from '@/pages/branches-page';
import { CatalogPage } from '@/pages/catalog-page';
import { CustomersPage } from '@/pages/customers-page';
import { ExpensesPage } from '@/pages/expenses-page';
import { GstPage } from '@/pages/gst-page';
import { InventoryPage } from '@/pages/inventory-page';
import { LoginPage } from '@/pages/login-page';
import { NotFoundPage } from '@/pages/not-found-page';
import { OverviewPage } from '@/pages/overview-page';
import { PayablesPage } from '@/pages/payables-page';
import { PosPage } from '@/pages/pos-page';
import { PurchaseHistoryPage } from '@/pages/purchase-history-page';
import { PurchasesPage } from '@/pages/purchases-page';
import { ReportsPage } from '@/pages/reports-page';
import { ReturnsPage } from '@/pages/returns-page';
import { RouteErrorPage } from '@/pages/route-error-page';
import { SettingsPage } from '@/pages/settings-page';
import { StockCountsPage } from '@/pages/stock-counts-page';
import { SuppliersPage } from '@/pages/suppliers-page';
import { SystemPage } from '@/pages/system-page';
import { TeamPage } from '@/pages/team-page';
import { TransfersPage } from '@/pages/transfers-page';

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
    errorElement: <RouteErrorPage />,
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      {
        index: true,
        element: <OverviewPage />,
        handle: { title: 'Overview' },
      },
      {
        path: 'pos',
        element: <PosPage />,
        handle: { title: 'Point of sale' },
      },
      {
        path: 'catalog',
        element: <CatalogPage />,
        handle: { title: 'Products & categories' },
      },
      {
        path: 'inventory',
        element: <InventoryPage />,
        handle: { title: 'Stock & movements' },
      },
      {
        path: 'transfers',
        element: <TransfersPage />,
        handle: { title: 'Stock transfers' },
      },
      {
        path: 'stock-counts',
        element: <StockCountsPage />,
        handle: { title: 'Stock counts' },
      },
      {
        path: 'customers',
        element: <CustomersPage />,
        handle: { title: 'Customer directory' },
      },
      {
        path: 'returns',
        element: <ReturnsPage />,
        handle: { title: 'Returns & refunds' },
      },
      {
        path: 'reports',
        element: <ReportsPage />,
        handle: { title: 'Reports & reconciliation' },
      },
      {
        path: 'gst',
        element: <GstPage />,
        handle: { title: 'GST returns & HSN summary' },
      },
      {
        path: 'suppliers',
        element: <SuppliersPage />,
        handle: { title: 'Suppliers' },
      },
      {
        path: 'purchases',
        element: <PurchasesPage />,
        handle: { title: 'Purchase orders' },
      },
      {
        path: 'purchase-history',
        element: <PurchaseHistoryPage />,
        handle: { title: 'Purchase history' },
      },
      {
        path: 'payables',
        element: <PayablesPage />,
        handle: { title: 'Supplier payables' },
      },
      {
        path: 'expenses',
        element: <ExpensesPage />,
        handle: { title: 'Operating expenses' },
      },
      {
        path: 'settings',
        element: <SettingsPage />,
        handle: { title: 'Business settings' },
      },
      {
        path: 'branches',
        element: <BranchesPage />,
        handle: { title: 'Branches' },
      },
      {
        path: 'team',
        element: <TeamPage />,
        handle: { title: 'Team & access' },
      },
      {
        path: 'activity',
        element: <ActivityPage />,
        handle: { title: 'Activity log' },
      },
      {
        path: 'system',
        element: <SystemPage />,
        handle: { title: 'System status' },
      },
      {
        path: '*',
        element: <NotFoundPage />,
        handle: { title: 'Not found' },
      },
    ],
  },
]);
