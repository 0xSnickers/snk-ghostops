import { AlertTriangle, RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ThemeSwitcher } from '@/components/layout/ThemeSwitcher';

interface ErrorFallbackProps {
  onRetry?: () => void;
  error?: unknown;
}

function formatErrorDetail(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function ErrorFallback({ onRetry, error }: ErrorFallbackProps) {
  const { t } = useTranslation();
  const detail = import.meta.env.DEV ? formatErrorDetail(error) : null;

  return (
    <div className="ghostops-backdrop min-h-screen px-4 py-8 md:px-10 flex items-center justify-center">
      <main
        role="alert"
        className="ghostops-window-shadow w-full max-w-[820px] min-h-[420px] rounded-[28px] bg-[var(--ghostops-panel)] flex flex-col md:flex-row overflow-hidden"
      >
        <aside className="w-full md:w-[220px] shrink-0 bg-primary text-white p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="text-[21px] font-semibold tracking-tight">GhostOps</div>
            <p className="mt-2 text-xs text-white/70">System Status</p>
          </div>
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold w-fit">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Runtime Error</span>
            </div>
            <ThemeSwitcher variant="sidebar" />
          </div>
        </aside>

        <section className="flex-1 bg-[var(--ghostops-panel)] p-8 md:p-12 flex flex-col justify-center items-start gap-5 min-w-0">
          <span className="rounded-full bg-rose-500/12 px-3.5 py-1 text-xs font-semibold text-[#F27474]">
            Unexpected Error
          </span>
          <div className="space-y-2 max-w-full">
            <h1 className="text-[26px] font-bold tracking-tight text-[var(--ghostops-ink)]">
              {t('error.title')}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--ghostops-ink-muted)]">
              {t('error.description')}
            </p>
            {detail ? (
              <pre className="mt-3 max-w-full overflow-x-auto rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-300 whitespace-pre-wrap break-all">
                {detail}
              </pre>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onRetry ?? (() => window.location.reload())}
              className="ghostops-primary-shadow inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90 transition"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>{t('common.retry')}</span>
            </button>
            <a
              href="/"
              className="inline-flex items-center rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] px-5 py-2.5 text-xs font-semibold text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-surface)] transition"
            >
              {t('common.backHome')}
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
