import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { resolveColorMode, themeNames, themes, type AppTheme } from '@/core/theme/theme';
import { useAppPreferences } from '@/providers/appPreferencesContext';

interface ThemeSwitcherProps {
  variant?: 'header' | 'sidebar';
}

/** 主题色点阵 + 白天/黑夜一键切换控件。 */
export function ThemeSwitcher({ variant = 'header' }: ThemeSwitcherProps) {
  const { t } = useTranslation();
  const { theme, colorMode, changeTheme, changeColorMode } = useAppPreferences();
  const isDark = resolveColorMode(colorMode) === 'dark';

  const toggleDarkMode = () => {
    changeColorMode(isDark ? 'light' : 'dark');
  };

  if (variant === 'sidebar') {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/12 px-3 py-2">
        <div className="flex items-center gap-1.5" role="group" aria-label={t('settings.theme')}>
          {themeNames.map((name: AppTheme) => {
            const active = theme === name;
            return (
              <button
                key={name}
                type="button"
                title={t(`settings.themeNames.${name}`)}
                aria-label={t(`settings.themeNames.${name}`)}
                aria-pressed={active}
                onClick={() => changeTheme(name)}
                className={`h-4 w-4 rounded-full border transition-transform ${
                  active
                    ? 'scale-115 border-white ring-2 ring-white/50'
                    : 'border-white/50 opacity-80 hover:opacity-100 hover:scale-105'
                }`}
                style={{ backgroundColor: themes[name].primary }}
              />
            );
          })}
        </div>
        <button
          type="button"
          title={isDark ? t('settings.colorModeNames.light') : t('settings.colorModeNames.dark')}
          aria-label={t('settings.colorMode')}
          onClick={toggleDarkMode}
          className="h-7 w-7 rounded-lg bg-white/15 text-white hover:bg-white/25 flex items-center justify-center transition"
        >
          {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] px-2.5 py-1">
      <div className="flex items-center gap-1.5" role="group" aria-label={t('settings.theme')}>
        {themeNames.map((name: AppTheme) => {
          const active = theme === name;
          return (
            <button
              key={name}
              type="button"
              title={t(`settings.themeNames.${name}`)}
              aria-label={t(`settings.themeNames.${name}`)}
              aria-pressed={active}
              onClick={() => changeTheme(name)}
              className={`h-4 w-4 rounded-full transition-transform ${
                active
                  ? 'scale-115 ring-2 ring-offset-2 ring-offset-[var(--ghostops-surface)] ring-primary'
                  : 'opacity-75 hover:opacity-100 hover:scale-105'
              }`}
              style={{ backgroundColor: themes[name].primary }}
            />
          );
        })}
      </div>

      <span className="h-3.5 w-px bg-[var(--ghostops-border)]" aria-hidden="true" />

      <button
        type="button"
        title={isDark ? t('settings.colorModeNames.light') : t('settings.colorModeNames.dark')}
        aria-label={t('settings.colorMode')}
        onClick={toggleDarkMode}
        className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-pill)] transition"
      >
        {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
    </div>
  );
}
