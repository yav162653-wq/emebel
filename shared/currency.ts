export const CURRENCY_CATALOG = {
  USD: { name: "US Dollar", symbol: "$", symbolPosition: "before", minorUnits: 2 },
  UZS: { name: "Uzbekistani Som", symbol: "so'm", symbolPosition: "after", minorUnits: 0 },
  KZT: { name: "Kazakhstani Tenge", symbol: "₸", symbolPosition: "after", minorUnits: 2 },
  RUB: { name: "Russian Ruble", symbol: "₽", symbolPosition: "after", minorUnits: 2 },
} as const;

export type CurrencyCode = keyof typeof CURRENCY_CATALOG;

export const SHOPIFY_CHECKOUT_CURRENCY: CurrencyCode = "USD";

export const CURRENCY_CODES = Object.keys(CURRENCY_CATALOG) as CurrencyCode[];

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && Object.hasOwn(CURRENCY_CATALOG, value);
}

export function parseCurrencyCode(value: string): CurrencyCode {
  if (!isCurrencyCode(value)) {
    throw new RangeError(`Unsupported currency stored in the database: ${value}`);
  }
  return value;
}

export function getCurrency(code: string) {
  if (!isCurrencyCode(code)) {
    throw new RangeError(`Unsupported currency: ${code}`);
  }
  return CURRENCY_CATALOG[code];
}

export function parseMajorAmountToMinorUnits(amount: string, currency: string): number {
  const { minorUnits } = getCurrency(currency);
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) throw new RangeError("Amount must be a non-negative decimal number");

  const fraction = match[2] ?? "";
  if (fraction.length > minorUnits) {
    throw new RangeError(`Amount supports at most ${minorUnits} decimal places`);
  }

  const scale = BigInt(10 ** minorUnits);
  const minor = BigInt(match[1]) * scale
    + BigInt(fraction.padEnd(minorUnits, "0") || "0");
  const value = Number(minor);
  if (!Number.isSafeInteger(value)) throw new RangeError("Amount exceeds the supported range");
  return value;
}

export function formatMoney(
  amountInMinorUnits: number,
  currency: string,
  locale?: string,
): string {
  if (!Number.isSafeInteger(amountInMinorUnits)) return "";
  const { minorUnits, symbol, symbolPosition } = getCurrency(currency);
  const amount = amountInMinorUnits / (10 ** minorUnits);
  const resolvedLocale = locale
    ?? (typeof document !== "undefined"
      ? (document.documentElement.lang.startsWith("uz") ? "uz-UZ"
        : document.documentElement.lang.startsWith("ru") ? "ru-RU"
        : "en-US")
      : "en-US");
  const formattedAmount = new Intl.NumberFormat(resolvedLocale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: minorUnits,
  }).format(amount);
  return symbolPosition === "before"
    ? `${symbol}${formattedAmount}`
    : `${formattedAmount} ${symbol}`;
}
