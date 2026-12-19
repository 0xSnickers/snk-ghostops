import { createBrowserRouter } from 'react-router';
import { RouteErrorPage } from '@/components/error/RouteErrorPage';
import { MainLayout } from '@/components/layout/MainLayout';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { NotFoundPage } from '@/pages/NotFoundPage';

/**
 * 路由表。登录后默认直接进入 GhostOps 仪表盘（`/` 与 `/ghostops`）。
 */
export const router = createBrowserRouter([
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import('@/pages/GhostOpsPage')).GhostOpsPage }),
      },
      {
        path: 'ghostops',
        lazy: async () => ({ Component: (await import('@/pages/GhostOpsPage')).GhostOpsPage }),
      },
    ],
  },
  {
    element: <MainLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          {
            path: 'login',
            lazy: async () => ({ Component: (await import('@/pages/LoginPage')).LoginPage }),
          },
          {
            path: 'register',
            lazy: async () => ({ Component: (await import('@/pages/RegisterPage')).RegisterPage }),
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: 'profile',
            lazy: async () => ({ Component: (await import('@/pages/ProfilePage')).ProfilePage }),
          },
        ],
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
]);
