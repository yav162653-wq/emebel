import i18n from "./i18n";

export function getLocale(language = i18n.resolvedLanguage ?? i18n.language): string {
  if (language.startsWith("uz")) return "uz-UZ";
  if (language.startsWith("ru")) return "ru-RU";
  return "en-US";
}

export function formatNumber(value: number, language?: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(getLocale(language), options).format(value);
}

export function formatCurrency(
  value: number,
  currency: string,
  language?: string,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(getLocale(language), {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
    ...options,
  }).format(value);
}

export function formatDate(
  value: string | number | Date,
  language?: string,
  options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" },
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(getLocale(language), options).format(date);
}

export function formatDateTime(
  value: string | number | Date,
  language?: string,
  options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  },
): string {
  return formatDate(value, language, options);
}
