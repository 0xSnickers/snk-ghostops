import { createBrowserRouter } from 'react-router';
import { RouteErrorPage } from '@/components/error/RouteErrorPage';
import { MainLayout } from '@/components/layout/MainLayout';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { NotFoundPage } from '@/pages/NotFoundPage';

/**
 * 路由表。`/ghostops` 采用独立全宽蓝色侧边栏仪表盘布局。
 */
export const router = createBrowserRouter([
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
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
        index: true,
        lazy: async () => ({ Component: (await import('@/pages/HomePage')).HomePage }),
      },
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
