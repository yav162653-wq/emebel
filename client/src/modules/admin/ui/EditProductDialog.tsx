import { useEffect, useState, type FormEvent } from "react";
import { api } from "@shared/routes";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_IMAGE_CONTENT_TYPES,
  PRODUCT_IMAGE_MAX_COUNT,
} from "@shared/routes";
import {
  CURRENCY_CATALOG,
  CURRENCY_CODES,
  isCurrencyCode,
  parseMajorAmountToMinorUnits,
  type CurrencyCode,
} from "@shared/currency";
import type { Product } from "@shared/schema";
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
import { createAdminProductImageUpload } from "@/api/admin";
import { useAdminProductUpdate } from "../hooks/use-admin";
import { formatNumber } from "@/lib/intl";
import { useTranslation } from "react-i18next";
import { formatProductValidationIssues } from "./product-validation";

type ProductImageDraft =
  | { id: number; url: string; altText: string }
  | { uploadId: number; url: string; altText: string; fileName: string };

function initialPrice(product: Product, currency: CurrencyCode): string {
  const minorUnits = CURRENCY_CATALOG[currency].minorUnits;
  return formatNumber(product.price / (10 ** minorUnits), undefined, {
    minimumFractionDigits: minorUnits,
    maximumFractionDigits: minorUnits,
  });
}

export function EditProductDialog({
  product,
  open,
  onOpenChange,
}: {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation()
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("UZS");
  const [category, setCategory] = useState("");
  const [stock, setStock] = useState("");
  const [warranty, setWarranty] = useState("");
  const [origin, setOrigin] = useState("");
  const [assembly, setAssembly] = useState("");
  const [materials, setMaterials] = useState<string[]>([]);
  const [colors, setColors] = useState<string[]>([]);
  const [images, setImages] = useState<ProductImageDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const updateProduct = useAdminProductUpdate();

  useEffect(() => {
    if (!open || !product) return;
    const productCurrency = isCurrencyCode(product.currency) ? product.currency : "UZS";
    setName(product.name);
    setDescription(product.description);
    setCurrency(productCurrency);
    setPrice(initialPrice(product, productCurrency));
    setCategory(product.category);
    setStock(String(product.stock));
    setWarranty(product.warranty);
    setOrigin(product.origin);
    setAssembly(product.assembly);
    setMaterials(product.materials.length > 0
      ? [...product.materials]
      : product.material
        ? [product.material]
        : []);
    setColors([...product.colors]);
    setImages(product.images.map((image) => ({
      id: image.id,
      url: image.url,
      altText: image.altText,
    })));
    setErrorMessage(null);
  }, [open, product]);

  function updateListValue(
    values: string[],
    setValues: (values: string[]) => void,
    index: number,
    value: string,
  ) {
    setValues(values.map((item, currentIndex) => currentIndex === index ? value : item));
  }

  async function handleImageSelection(files: FileList | null) {
    if (!product || !files?.length) return;
    setErrorMessage(null);
    const selected = Array.from(files);
    if (images.length + selected.length > PRODUCT_IMAGE_MAX_COUNT) {
      setErrorMessage(t("admin.imageLimitError", { count: PRODUCT_IMAGE_MAX_COUNT }));
      return;
    }

    setUploading(true);
    try {
      for (const file of selected) {
        const upload = api.admin.createProductImageUpload.input.parse({
          contentType: file.type,
          contentLength: file.size,
        });
        const policy = await createAdminProductImageUpload(product.id, upload);
        const body = new FormData();
        for (const [field, value] of Object.entries(policy.fields)) {
          body.append(field, value);
        }
        body.append("file", file);
        const response = await fetch(policy.url, { method: "POST", body });
        if (!response.ok) throw new Error(t("admin.imageUploadFailed"));
        setImages((current) => [...current, {
          uploadId: policy.uploadId,
          url: "",
          altText: product.name,
          fileName: file.name,
        }]);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t("admin.imageUploadFailedShort"));
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product) return;
    const compactMaterials = materials.map((item) => item.trim()).filter(Boolean);
    const compactColors = colors.map((item) => item.trim()).filter(Boolean);
    let priceMinorUnits: number;
    try {
      priceMinorUnits = parseMajorAmountToMinorUnits(price, currency);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t("admin.invalidPrice"));
      return;
    }
    const parsed = api.admin.updateProduct.input.safeParse({
      name,
      description,
      price: priceMinorUnits,
      currency,
      category,
      stock: Number(stock),
      warranty,
      origin,
      assembly,
      materials: compactMaterials,
      colors: compactColors,
      images: images.map((image) => ({
        ...("id" in image ? { id: image.id } : { uploadId: image.uploadId }),
        altText: image.altText,
      })),
    });
    if (!parsed.success) {
      setErrorMessage(formatProductValidationIssues(parsed.error.issues, t));
      return;
    }

    setErrorMessage(null);
    try {
      await updateProduct.mutateAsync({ id: product.id, ...parsed.data });
      onOpenChange(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t("admin.updateProductFailed"));
    }
  }

  function moveImage(index: number, offset: -1 | 1) {
    setImages((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const updated = [...current];
      [updated[index], updated[target]] = [updated[target]!, updated[index]!];
      return updated;
    });
  }

  const busy = uploading || updateProduct.isPending;
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onOpenChange(false);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("admin.editProduct")}</DialogTitle>
          <DialogDescription>
            {t("admin.editProductDescription")}
          </DialogDescription>
        </DialogHeader>
        {product && (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-product-name">{t("admin.name")}</Label>
                <Input id="edit-product-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-product-category">{t("admin.category")}</Label>
                <select
                  id="edit-product-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  required
                >
                  {PRODUCT_CATEGORIES.map((item) => (
                    <option key={item} value={item}>{t(`nav.${item.toLowerCase()}`)}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-product-description">{t("admin.description")}</Label>
              <Textarea id="edit-product-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={2000} required />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="edit-product-price">{t("admin.price")}</Label>
                <Input id="edit-product-price" type="number" min={1} step={1 / (10 ** CURRENCY_CATALOG[currency].minorUnits)} value={price} onChange={(event) => setPrice(event.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-product-currency">{t("admin.currency")}</Label>
                <select
                  id="edit-product-currency"
                  value={currency}
                  onChange={(event) => {
                    if (isCurrencyCode(event.target.value)) setCurrency(event.target.value);
                  }}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code} — {CURRENCY_CATALOG[code].name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-product-stock">{t("admin.stock")}</Label>
                <Input id="edit-product-stock" type="number" min={0} step={1} value={stock} onChange={(event) => setStock(event.target.value)} required />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>{t("admin.materials")}</Label>
                {materials.map((material, index) => (
                  <div key={`material-${index}`} className="flex gap-2">
                    <Input value={material} maxLength={200} onChange={(event) => updateListValue(materials, setMaterials, index, event.target.value)} aria-label={t("admin.materialNumber", { count: index + 1 })} />
                    <Button type="button" variant="outline" onClick={() => setMaterials((current) => current.filter((_, currentIndex) => currentIndex !== index))}>{t("admin.remove")}</Button>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={() => setMaterials((current) => [...current, ""])}>{t("admin.addMaterial")}</Button>
              </div>
              <div className="space-y-2">
                <Label>{t("admin.colors")}</Label>
                {colors.map((color, index) => (
                  <div key={`color-${index}`} className="flex gap-2">
                    <Input value={color} maxLength={100} onChange={(event) => updateListValue(colors, setColors, index, event.target.value)} aria-label={t("admin.colorNumber", { count: index + 1 })} />
                    <Button type="button" variant="outline" onClick={() => setColors((current) => current.filter((_, currentIndex) => currentIndex !== index))}>{t("admin.remove")}</Button>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={() => setColors((current) => [...current, ""])}>{t("admin.addColor")}</Button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-product-warranty">{t("admin.warranty")}</Label>
                <Input id="edit-product-warranty" value={warranty} onChange={(event) => setWarranty(event.target.value)} maxLength={100} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-product-origin">{t("admin.origin")}</Label>
                <Input id="edit-product-origin" value={origin} onChange={(event) => setOrigin(event.target.value)} maxLength={100} required />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="edit-product-assembly">{t("admin.assembly")}</Label>
                <Input id="edit-product-assembly" value={assembly} onChange={(event) => setAssembly(event.target.value)} maxLength={200} required />
              </div>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="edit-product-images">{t("admin.imageCountLabel", { count: PRODUCT_IMAGE_MAX_COUNT })}</Label>
                <Input
                  id="edit-product-images"
                  type="file"
                  accept={PRODUCT_IMAGE_CONTENT_TYPES.join(",")}
                  multiple
                  disabled={busy || images.length >= PRODUCT_IMAGE_MAX_COUNT}
                  onChange={(event) => {
                    void handleImageSelection(event.target.files);
                    event.currentTarget.value = "";
                  }}
                  className="max-w-xs"
                />
              </div>
              <div className="space-y-2">
                {images.map((image, index) => (
                  <div key={"id" in image ? `image-${image.id}` : `upload-${image.uploadId}`} className="flex items-center gap-3 rounded border p-2">
                    {image.url ? (
                      <img src={image.url} alt={image.altText} className="h-14 w-14 rounded object-cover" />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded bg-secondary text-xs">{t("admin.newImage")}</div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input
                        value={image.altText}
                        maxLength={200}
                        aria-label={t("admin.imageAltText", { count: index + 1 })}
                        onChange={(event) => setImages((current) => current.map((item, currentIndex) =>
                          currentIndex === index ? { ...item, altText: event.target.value } : item,
                        ))}
                      />
                      {"fileName" in image && <p className="truncate text-xs text-muted-foreground">{image.fileName}</p>}
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => moveImage(index, -1)} disabled={index === 0}>{t("admin.moveUp")}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => moveImage(index, 1)} disabled={index === images.length - 1}>{t("admin.moveDown")}</Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => setImages((current) => current.filter((_, currentIndex) => currentIndex !== index))}
                      disabled={images.length === 1}
                    >
                      {t("admin.remove")}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t("common.cancel")}</Button>
              <Button type="submit" disabled={busy || images.length === 0}>
                {busy ? t("admin.saving") : t("admin.saveChanges")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
