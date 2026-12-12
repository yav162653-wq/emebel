import type { TFunction } from "i18next";

type ValidationIssue = {
  code: string;
  message: string;
  path: readonly (string | number | symbol)[];
};

const FIELD_KEYS: Record<string, string> = {
  name: "admin.name",
  description: "admin.description",
  price: "admin.price",
  currency: "admin.currency",
  category: "admin.category",
  image: "admin.imageUrl",
  stock: "admin.stock",
  material: "admin.material",
  materials: "admin.materials",
  warranty: "admin.warranty",
  origin: "admin.origin",
  assembly: "admin.assembly",
  colors: "admin.colors",
  images: "admin.images",
};

export function formatProductValidationIssues(
  issues: readonly ValidationIssue[],
  t: TFunction,
): string {
  return issues.map((issue) => {
    const field = t(FIELD_KEYS[String(issue.path[0])] ?? "admin.productDetails");

    if (issue.code === "custom") {
      if (issue.message === "At least one product field must be provided") {
        return t("admin.validationNoProductFields");
      }
      if (issue.message === "Provide material or materials, not both") {
        return t("admin.validationMaterialConflict");
      }
      if (issue.message === "Product image references must be unique") {
        return t("admin.validationDuplicateImages");
      }
    }

    if (issue.code === "too_small" && "minimum" in issue) {
      const minimum = issue.minimum;
      const origin = "origin" in issue ? issue.origin : undefined;
      if (origin === "string" && minimum === 1) {
        return t("admin.validationRequired", { field });
      }
      return t("admin.validationTooSmall", { field, minimum: String(minimum) });
    }

    if (issue.code === "too_big" && "maximum" in issue) {
      return t("admin.validationTooBig", { field, maximum: String(issue.maximum) });
    }

    return t("admin.validationInvalid", { field });
  }).join(" ");
}
