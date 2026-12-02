import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/layout/app-shell';
import { RequireAuth } from '@/features/auth/require-auth';
import { LoginPage } from '@/pages/login-page';
import { NotFoundPage } from '@/pages/not-found-page';
import { OverviewPage } from '@/pages/overview-page';
import { PosPage } from '@/pages/pos-page';
import { RouteErrorPage } from '@/pages/route-error-page';
import { SystemPage } from '@/pages/system-page';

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
