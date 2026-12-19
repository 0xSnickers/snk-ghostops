import { Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ThemeSwitcher } from '@/components/layout/ThemeSwitcher';

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <div className="ghostops-backdrop min-h-screen px-4 py-8 md:px-10 flex items-center justify-center">
      <main className="ghostops-window-shadow w-full max-w-[820px] min-h-[420px] rounded-[28px] bg-[var(--ghostops-panel)] flex flex-col md:flex-row overflow-hidden">
        <aside className="w-full md:w-[220px] shrink-0 bg-primary text-white p-8 flex flex-col justify-between gap-6">
          <div>
            <Link to="/" className="text-[21px] font-semibold tracking-tight text-white">
              GhostOps
            </Link>
            <p className="mt-2 text-xs text-white/70">Navigation</p>
          </div>
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold w-fit">
              <Compass className="h-3.5 w-3.5" />
              <span>HTTP 404</span>
            </div>
            <ThemeSwitcher variant="sidebar" />
          </div>
        </aside>

        <section className="flex-1 bg-[var(--ghostops-panel)] p-8 md:p-12 flex flex-col justify-center items-start gap-5 min-w-0">
          <span className="rounded-full bg-[var(--ghostops-pill)] px-3.5 py-1 text-xs font-bold text-primary">
            404
          </span>
          <div className="space-y-2">
            <h1 className="text-[26px] font-bold tracking-tight text-[var(--ghostops-ink)]">
              {t('common.notFound')}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--ghostops-ink-muted)]">
              {t('common.notFoundDescription')}
            </p>
          </div>
          <Link
            to="/"
            className="ghostops-primary-shadow mt-1 inline-flex items-center rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90 transition"
          >
            {t('common.backHome')}
          </Link>
        </section>
      </main>
    </div>
  );
}
