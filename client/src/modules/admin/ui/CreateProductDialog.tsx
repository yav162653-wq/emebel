import { useState, type FormEvent } from "react";
import { api } from "@shared/routes";
import {
  CURRENCY_CATALOG,
  CURRENCY_CODES,
  isCurrencyCode,
  parseMajorAmountToMinorUnits,
  type CurrencyCode,
} from "@shared/currency";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAdminProductCreate } from "../hooks/use-admin";
import { useAdminStoreSettings } from "@/modules/store-settings/application/use-store-settings";
import { PRODUCT_CATEGORIES } from "@shared/routes";
import { useTranslation } from "react-i18next";
import { formatProductValidationIssues } from "./product-validation";

export function CreateProductDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation()
  const [validationError, setValidationError] = useState<string | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode | undefined>();
  const createProduct = useAdminProductCreate();
  const storeSettings = useAdminStoreSettings(open);
  const baseCurrency = isCurrencyCode(storeSettings.data?.baseCurrency)
    ? storeSettings.data.baseCurrency
    : "UZS";
  const currency = selectedCurrency ?? baseCurrency;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const optionalValue = (name: string) => {
      const value = String(values.get(name) ?? "").trim();
      return value || undefined;
    };
    const material = optionalValue("material");
    const warranty = optionalValue("warranty");
    const origin = optionalValue("origin");
    const assembly = optionalValue("assembly");
    const colors = String(values.get("colors") ?? "")
      .split(",")
      .map((color) => color.trim())
      .filter(Boolean);
    const formCurrency = String(values.get("currency") ?? currency);
    let price: number;
    try {
      price = parseMajorAmountToMinorUnits(
        String(values.get("price") ?? ""),
        formCurrency,
      );
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : t("admin.invalidPrice"));
      return;
    }

    const parsed = api.admin.createProduct.input.safeParse({
      name: values.get("name"),
      description: values.get("description"),
      price,
      currency: formCurrency,
      category: values.get("category"),
      image: values.get("image"),
      stock: Number(values.get("stock")),
      ...(material ? { material } : {}),
      ...(warranty ? { warranty } : {}),
      ...(origin ? { origin } : {}),
      ...(assembly ? { assembly } : {}),
      ...(colors.length > 0 ? { colors } : {}),
    });

    if (!parsed.success) {
      setValidationError(formatProductValidationIssues(parsed.error.issues, t));
      return;
    }

    setValidationError(null);
    createProduct.mutate(parsed.data, {
      onSuccess: () => {
        form.reset();
        setSelectedCurrency(undefined);
        onOpenChange(false);
      },
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setValidationError(null);
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("admin.addProduct")}</DialogTitle>
          <DialogDescription>
            {t("admin.addProductDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="admin-product-name">{t("admin.name")}</Label>
              <Input id="admin-product-name" name="name" required maxLength={200} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-category">{t("admin.category")}</Label>
              <select
                id="admin-product-category"
                name="category"
                required
                defaultValue=""
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="" disabled>{t("admin.selectCategory")}</option>
                {PRODUCT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{t(`nav.${category.toLowerCase()}`)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-product-description">{t("admin.description")}</Label>
            <Textarea
              id="admin-product-description"
              name="description"
              required
              maxLength={2000}
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="admin-product-price">{t("admin.price")} ({currency})</Label>
              <Input
                id="admin-product-price"
                name="price"
                type="number"
                min={1}
                step={1 / (10 ** CURRENCY_CATALOG[currency].minorUnits)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-currency">{t("admin.currency")}</Label>
              <select
                id="admin-product-currency"
                name="currency"
                value={currency}
                onChange={(event) => {
                  if (isCurrencyCode(event.target.value)) setSelectedCurrency(event.target.value);
                }}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code} — {CURRENCY_CATALOG[code].name} ({CURRENCY_CATALOG[code].symbol})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-stock">{t("admin.stock")}</Label>
              <Input
                id="admin-product-stock"
                name="stock"
                type="number"
                min={0}
                step={1}
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-product-image">{t("admin.imageUrl")}</Label>
            <Input id="admin-product-image" name="image" type="url" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="admin-product-material">{t("admin.materialOptional")}</Label>
              <Input id="admin-product-material" name="material" maxLength={200} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-warranty">{t("admin.warrantyOptional")}</Label>
              <Input id="admin-product-warranty" name="warranty" maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-origin">{t("admin.originOptional")}</Label>
              <Input id="admin-product-origin" name="origin" maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-assembly">{t("admin.assemblyOptional")}</Label>
              <Input id="admin-product-assembly" name="assembly" maxLength={200} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-product-colors">{t("admin.colorsOptional")}</Label>
            <Input id="admin-product-colors" name="colors" />
          </div>
          {validationError && (
            <p role="alert" className="text-sm text-destructive">{validationError}</p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createProduct.isPending}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={createProduct.isPending}>
              {createProduct.isPending ? t("admin.addingProduct") : t("admin.addProductSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
