import { createBrowserRouter } from 'react-router';
import { RouteErrorPage } from '@/components/error/RouteErrorPage';
import { MainLayout } from '@/components/layout/MainLayout';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { NotFoundPage } from '@/pages/NotFoundPage';

/**
 * 路由表。
 * TODO: 验证完成后恢复 `/` 与 `/ghostops` 的 `<RequireAuth />` 登录守卫。
 */
export const router = createBrowserRouter([
  {
    index: true,
    errorElement: <RouteErrorPage />,
    lazy: async () => ({ Component: (await import('@/pages/GhostOpsPage')).GhostOpsPage }),
  },
  {
    path: 'ghostops',
    errorElement: <RouteErrorPage />,
    lazy: async () => ({ Component: (await import('@/pages/GhostOpsPage')).GhostOpsPage }),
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
