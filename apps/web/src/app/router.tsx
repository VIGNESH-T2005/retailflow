import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/layout/app-shell';
import { NotFoundPage } from '@/pages/not-found-page';
import { OverviewPage } from '@/pages/overview-page';
import { RouteErrorPage } from '@/pages/route-error-page';
import { SystemPage } from '@/pages/system-page';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        index: true,
        element: <OverviewPage />,
        handle: { title: 'Overview' },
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
