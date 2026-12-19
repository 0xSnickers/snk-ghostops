import { safeStorage, storageKey } from '../utils/storage';

/**
 * 三端统一使用 BCP 47 语言代码；当前项目默认固定中文。
 */
export const locales = ['zh-CN', 'en-US'] as const;

export type AppLocale = (typeof locales)[number];

export const defaultLocale: AppLocale = 'zh-CN';

/** 默认时区，日期格式化与 next-intl 共用。 */
export const defaultTimeZone = 'Asia/Shanghai';

export const localeLabels: Record<AppLocale, string> = {
  'zh-CN': '中文',
  'en-US': 'English',
};

const LOCALE_STORAGE_KEY = storageKey('locale');

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

/**
 * 把任意语言标识匹配到受支持的语言：精确匹配 > 语言前缀匹配（en-GB -> en-US）> 默认语言。
 */
export function matchLocale(candidate: string | null | undefined): AppLocale | null {
  if (!candidate) return null;
  if (isAppLocale(candidate)) return candidate;

  const language = candidate.toLowerCase().split('-')[0];
  return locales.find((locale) => locale.toLowerCase().split('-')[0] === language) ?? null;
}

/** 当前默认固定使用中文，暂不跟随浏览器切换英文。 */
export function getStoredLocale(): AppLocale {
  return defaultLocale;
}

export function storeLocale(locale: AppLocale): void {
  safeStorage.set(LOCALE_STORAGE_KEY, locale);
}

export function applyDocumentLocale(locale: AppLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}
