import type { TFunction } from "i18next";
import { formatMoney } from "@shared/currency";

export type ProductCardVariant = "grid" | "featured" | "compact";

export function formatProductPrice(
  priceInMinorUnits: number,
  currency: string,
  locale?: string,
): string {
  return formatMoney(priceInMinorUnits, currency, locale);
}

export function getCategoryTranslationKey(category: string): string | undefined {
  switch (category) {
    case "Seating":
      return "nav.seating";
    case "Tables":
      return "nav.tables";
    case "Lighting":
      return "nav.lighting";
    case "Storage":
      return "nav.storage";
    case "Bedroom":
      return "nav.bedroom";
    case "Outdoor":
      return "nav.outdoor";
    case "Decor":
      return "nav.decor";
    case "Other":
      return "nav.other";
    default:
      return undefined;
  }
}

export function getCategoryLabel(
  t: TFunction,
  category: string,
): string {
  const key = getCategoryTranslationKey(category);
  return key ? t(key) : category;
}
