import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <section className="mx-auto flex max-w-md flex-col items-center justify-center gap-4 text-center py-12">
      <span className="rounded-full bg-[#EEF2FB] px-4 py-1 text-xs font-bold text-[#0D47F1]">
        404
      </span>
      <h1 className="text-[26px] font-bold tracking-tight text-[#1C2338]">
        {t('common.notFound')}
      </h1>
      <p className="text-[13px] text-[#9AA2B5]">{t('common.notFoundDescription')}</p>
      <Link
        to="/"
        className="mt-2 inline-flex items-center rounded-xl bg-[#0D47F1] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_10px_22px_-8px_rgba(13,71,241,0.55)] hover:bg-[#0B3ED4] transition"
      >
        {t('common.backHome')}
      </Link>
    </section>
  );
}
