import { Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <div className="ghostops-backdrop min-h-screen px-4 py-8 md:px-10 flex items-center justify-center">
      <main className="w-full max-w-[820px] min-h-[420px] rounded-[28px] bg-white shadow-[0_32px_80px_-24px_rgba(13,71,241,0.18)] flex flex-col md:flex-row overflow-hidden">
        <aside className="w-full md:w-[220px] shrink-0 bg-[#0D47F1] text-white p-8 flex flex-col justify-between">
          <div>
            <Link to="/" className="text-[21px] font-semibold tracking-tight text-white">
              GhostOps
            </Link>
            <p className="mt-2 text-xs text-white/70">Navigation</p>
          </div>
          <div className="mt-8 md:mt-0 inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold w-fit">
            <Compass className="h-3.5 w-3.5" />
            <span>HTTP 404</span>
          </div>
        </aside>

        <section className="flex-1 bg-white p-8 md:p-12 flex flex-col justify-center items-start gap-5 min-w-0">
          <span className="rounded-full bg-[#EEF2FB] px-3.5 py-1 text-xs font-bold text-[#0D47F1]">
            404
          </span>
          <div className="space-y-2">
            <h1 className="text-[26px] font-bold tracking-tight text-[#1C2338]">
              {t('common.notFound')}
            </h1>
            <p className="text-sm leading-relaxed text-[#9AA2B5]">
              {t('common.notFoundDescription')}
            </p>
          </div>
          <Link
            to="/"
            className="mt-1 inline-flex items-center rounded-xl bg-[#0D47F1] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_10px_22px_-8px_rgba(13,71,241,0.55)] hover:bg-[#0B3ED4] transition"
          >
            {t('common.backHome')}
          </Link>
        </section>
      </main>
    </div>
  );
}
