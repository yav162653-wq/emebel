import { useState, type FormEvent } from "react";
import { api } from "@shared/routes";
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

const categories = ["Seating", "Tables", "Lighting", "Storage", "Bedroom", "Outdoor", "Decor"];

export function CreateProductDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const createProduct = useAdminProductCreate();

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
    const parsed = api.admin.createProduct.input.safeParse({
      name: values.get("name"),
      description: values.get("description"),
      priceCents: Number(values.get("priceCents")),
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
      setValidationError(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }

    setValidationError(null);
    createProduct.mutate(parsed.data, {
      onSuccess: () => {
        form.reset();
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
          <DialogTitle>Add product</DialogTitle>
          <DialogDescription>
            Add a product to the catalog. Price is entered in cents.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="admin-product-name">Name</Label>
              <Input id="admin-product-name" name="name" required maxLength={200} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-category">Category</Label>
              <select
                id="admin-product-category"
                name="category"
                required
                defaultValue=""
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="" disabled>Select a category</option>
                {categories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-product-description">Description</Label>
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
              <Label htmlFor="admin-product-price">Price (cents)</Label>
              <Input
                id="admin-product-price"
                name="priceCents"
                type="number"
                min={1}
                step={1}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-stock">Stock</Label>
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
            <Label htmlFor="admin-product-image">Image URL</Label>
            <Input id="admin-product-image" name="image" type="url" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="admin-product-material">Material (optional)</Label>
              <Input id="admin-product-material" name="material" maxLength={200} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-warranty">Warranty (optional)</Label>
              <Input id="admin-product-warranty" name="warranty" maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-origin">Origin (optional)</Label>
              <Input id="admin-product-origin" name="origin" maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-product-assembly">Assembly (optional)</Label>
              <Input id="admin-product-assembly" name="assembly" maxLength={200} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-product-colors">Colors (comma-separated, optional)</Label>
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
              Cancel
            </Button>
            <Button type="submit" disabled={createProduct.isPending}>
              {createProduct.isPending ? "Adding…" : "Add Product"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
