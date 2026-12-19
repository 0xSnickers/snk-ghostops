import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAuth } from '@/features/auth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export function ProfilePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  useDocumentTitle(t('profile.title'));

  if (!user) return null;

  const rows = [
    { label: t('profile.fields.id'), value: user.id },
    { label: t('auth.fields.name'), value: user.name },
    { label: t('auth.fields.email'), value: user.email ?? '—' },
    { label: t('profile.fields.role'), value: user.role },
  ];

  return (
    <section className="mx-auto w-full max-w-[640px] space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#1C2338]">
            {t('profile.title')}
          </h1>
          <p className="mt-1 text-[13px] text-[#9AA2B5]">{t('profile.description')}</p>
        </div>
        <span className="h-12 w-12 rounded-full bg-[#0D47F1] text-white flex items-center justify-center text-sm font-bold shadow-[0_10px_22px_-6px_rgba(13,71,241,0.5)]">
          {user.name.slice(0, 2).toUpperCase()}
        </span>
      </div>

      <div className="space-y-3">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-xl border border-[#F2F4F9] bg-white px-5 py-4 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] flex items-center justify-between gap-4 text-sm"
          >
            <span className="text-xs font-medium text-[#9AA2B5]">{row.label}</span>
            <span className="font-medium text-[#1C2338] truncate">{row.value}</span>
          </div>
        ))}
      </div>

      <div>
        <Link
          to="/"
          className="inline-flex items-center rounded-xl bg-[#0D47F1] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_10px_22px_-8px_rgba(13,71,241,0.55)] hover:bg-[#0B3ED4] transition"
        >
          Back to Dashboard
        </Link>
      </div>
    </section>
  );
}
