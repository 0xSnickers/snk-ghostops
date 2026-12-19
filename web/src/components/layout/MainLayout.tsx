import { LayoutGrid, LogIn, User } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { RouteTracker } from './RouteTracker';
import { ThemeSwitcher } from './ThemeSwitcher';

const navItems = [
  { to: '/', label: '工作台', icon: LayoutGrid },
  { to: '/profile', label: '个人中心', icon: User },
  { to: '/login', label: '登录', icon: LogIn },
] as const;

export function MainLayout() {
  return (
    <div className="ghostops-backdrop min-h-screen px-4 py-6 md:px-12 md:py-10 flex items-center justify-center">
      <RouteTracker />
      <div className="ghostops-window-shadow w-full max-w-[1160px] min-h-[680px] rounded-[28px] bg-[var(--ghostops-panel)] flex flex-col lg:flex-row overflow-hidden">
        {/* 左侧品牌导航栏 */}
        <aside className="w-full lg:w-[220px] shrink-0 bg-primary text-white flex flex-col justify-between p-6 lg:pt-9 lg:pb-7 lg:pl-6 lg:pr-0">
          <div>
            <Link
              to="/"
              className="block pr-6 text-[21px] font-semibold tracking-tight text-white hover:opacity-90"
            >
              GhostOps
            </Link>
            <p className="mt-1.5 pr-6 text-xs text-white/65">多平台社媒运营引擎</p>

            <nav className="mt-6 lg:mt-10 flex flex-wrap gap-2 lg:block lg:space-y-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-4 py-2.5 lg:w-full lg:px-5 lg:py-3.5 text-[14px] transition-colors ${
                        isActive
                          ? 'ghostops-nav-active font-semibold'
                          : 'text-white/75 hover:text-white font-normal'
                      }`
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="mt-8 space-y-4 lg:pr-6">
            <ThemeSwitcher variant="sidebar" />
            <div className="flex items-center gap-4 text-[11px] text-white/75">
              <span className="underline underline-offset-4 decoration-white/40">X</span>
              <span className="underline underline-offset-4 decoration-white/40">Telegram</span>
              <span className="underline underline-offset-4 decoration-white/40">小红书</span>
            </div>
          </div>
        </aside>

        {/* 右侧内容画布 */}
        <main className="flex-1 bg-[var(--ghostops-panel)] px-6 py-8 md:px-12 md:py-10 flex flex-col justify-center min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
