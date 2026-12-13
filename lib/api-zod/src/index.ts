import { z } from "zod";
import { isCurrencyCode } from "../../../shared/currency";

export const currencySchema = z.string().refine(isCurrencyCode, "Unsupported ISO 4217 currency");

export const adminRoleSchema = z.enum([
  "admin",
  "manager",
  "operator",
  "warehouse",
  "accountant",
]);

export const userRoleSchema = z.enum(["user", ...adminRoleSchema.options]);

export const identityProviderSchema = z.enum([
  "local",
  "email",
  "google",
  "telegram",
  "apple",
  "github",
  "telegram_otp",
  "sms_otp",
]);

export const otpChannelSchema = z.enum(["telegram_otp", "sms_otp"]);

export const permissionSchema = z.string()
  .trim()
  .min(3)
  .max(100)
  .regex(/^[a-z][a-z0-9_-]*\.(?:[a-z][a-z0-9_-]*\.)*(?:[a-z][a-z0-9_-]*|\*)$/);

export const adminStaffCreateSchema = z.object({
  username: z.string().trim().min(3).max(50),
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(100),
  role: adminRoleSchema,
});

export const adminRoleUpdateSchema = z.object({
  role: adminRoleSchema,
});

export const adminStaffResponseSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().nullable(),
  email: z.string().nullable(),
  name: z.string(),
  role: adminRoleSchema,
  isActive: z.boolean(),
  createdAt: z.string().datetime(),
});

export const adminStaffListResponseSchema = z.array(adminStaffResponseSchema);

export const permissionResponseSchema = z.object({
  code: permissionSchema,
  description: z.string().nullable(),
});

export const permissionListResponseSchema = z.array(permissionResponseSchema);

export const rolePermissionsResponseSchema = z.object({
  role: adminRoleSchema,
  permissions: z.array(permissionSchema),
});

export const rolePermissionsUpdateSchema = z.object({
  permissions: z.array(permissionSchema).max(200).refine(
    (permissions) => new Set(permissions).size === permissions.length,
    "Permissions must be unique",
  ),
});

export const staffIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const roleParamSchema = z.object({
  role: adminRoleSchema,
});

export const publicUserSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().nullable(),
  name: z.string(),
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  role: userRoleSchema,
  permissions: z.array(permissionSchema),
  createdAt: z.string(),
  workspaces: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      organizationName: z.string(),
      organizationSlug: z.string(),
      plan: z.string(),
      role: z.string(),
      status: z.string(),
    }),
  ),
});

export const publicIdentitySchema = z.object({
  id: z.number().int().positive(),
  provider: identityProviderSchema,
  providerId: z.string(),
  createdAt: z.string().datetime(),
  verifiedAt: z.string().datetime().nullable(),
  lastUsedAt: z.string().datetime().nullable(),
});

export const identityIdParamSchema = z.object({
  identityId: z.coerce.number().int().positive(),
});

export const otpRequestSchema = z.object({
  channel: otpChannelSchema,
  destination: z.string().trim().min(3).max(254),
  purpose: z.enum(["sign_in", "link", "verify", "identity_recovery"]),
});

export const otpRequestResponseSchema = z.object({
  challengeId: z.string().min(1).max(64),
  expiresAt: z.string().datetime(),
});

export const otpVerifySchema = z.object({
  challengeId: z.string().trim().min(1).max(64),
  code: z.string().trim().regex(/^\d{6}$/),
  destination: z.string().trim().min(3).max(254),
  name: z.string().trim().min(1).max(100).optional(),
});

export const identityLinkRequestSchema = z.object({
  channel: otpChannelSchema,
  destination: z.string().trim().min(3).max(254),
});

export const identityLinkConfirmSchema = z.object({
  linkToken: z.string().trim().min(32).max(256),
  challengeId: z.string().trim().min(1).max(64),
  code: z.string().trim().regex(/^\d{6}$/),
  destination: z.string().trim().min(3).max(254),
});

export const identityLinkRequestResponseSchema = z.object({
  challengeId: z.string().min(1).max(64),
  linkToken: z.string().min(32).max(256),
  expiresAt: z.string().datetime(),
});

export const identityLinkConfirmResponseSchema = z.object({
  identities: z.array(publicIdentitySchema),
});

export const identityRecoveryConfigResponseSchema = z.object({
  enabled: z.boolean(),
  otpTtlSeconds: z.number().int().positive(),
  resendCooldownSeconds: z.number().int().positive(),
  maxAttempts: z.number().int().positive(),
});

export const identityRecoveryRequestSchema = z.object({
  currentPassword: z.string().min(1).max(100),
  destination: z.string().trim().min(3).max(254),
}).strict();

export const identityRecoveryRequestResponseSchema = z.object({
  challengeId: z.string().min(1).max(64),
  expiresAt: z.string().datetime(),
});

export const identityRecoveryVerifySchema = z.object({
  challengeId: z.string().trim().min(1).max(64),
  code: z.string().trim().regex(/^\d{6}$/),
}).strict();

export const identityRecoveryVerifyResponseSchema = z.object({
  recovered: z.literal(true),
});

export const footerConfigSchema = z.object({
  sections: z.object({
    links: z.boolean(),
    contact: z.boolean(),
    social: z.boolean(),
  }).strict(),
  socialLinks: z.object({
    instagram: z.string().trim().url().refine((value) => value.toLowerCase().startsWith("https://")).or(z.literal("")),
    telegram: z.string().trim().url().refine((value) => value.toLowerCase().startsWith("https://")).or(z.literal("")),
    facebook: z.string().trim().url().refine((value) => value.toLowerCase().startsWith("https://")).or(z.literal("")),
  }).strict(),
}).strict();

export const siteSettingsLocaleSchema = z.enum(["uz", "ru", "en"]);

const siteSettingsColorSchema = z.string()
  .trim()
  .regex(/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
const siteSettingsLogoUrlSchema = z.string()
  .trim()
  .url()
  .refine((value) => value.toLowerCase().startsWith("https://"))
  .nullable();

export const siteSettingsBrandSchema = z.object({
  name: z.string().trim().max(120).nullable(),
  logoUrl: siteSettingsLogoUrlSchema,
}).strict();

export const siteSettingsContactSchema = z.object({
  phone: z.string().trim().max(40).nullable(),
  email: z.string().trim().max(254).email().nullable(),
  address: z.string().trim().max(300).nullable(),
  deliveryInstructions: z.string().trim().max(1000).nullable(),
  paymentInstructions: z.string().trim().max(1000).nullable(),
}).strict();

export const siteSettingsThemeSchema = z.object({
  primaryColor: siteSettingsColorSchema.nullable(),
  accentColor: siteSettingsColorSchema.nullable(),
  backgroundColor: siteSettingsColorSchema.nullable(),
  textColor: siteSettingsColorSchema.nullable(),
}).strict();

const siteSettingsFooterOverrideSchema = z.object({
  sections: footerConfigSchema.shape.sections.partial().optional(),
  socialLinks: footerConfigSchema.shape.socialLinks.partial().optional(),
}).strict();

const siteSettingsLocaleOverrideSchema = z.object({
  brand: siteSettingsBrandSchema.partial().optional(),
  contact: siteSettingsContactSchema.partial().optional(),
  footer: siteSettingsFooterOverrideSchema.optional(),
  theme: siteSettingsThemeSchema.partial().optional(),
}).strict();

export const siteSettingsLocaleOverridesSchema = z.object({
  uz: siteSettingsLocaleOverrideSchema.optional(),
  ru: siteSettingsLocaleOverrideSchema.optional(),
  en: siteSettingsLocaleOverrideSchema.optional(),
}).strict();

export const siteSettingsStoredDataSchema = z.object({
  brand: siteSettingsBrandSchema.partial().default({}),
  contact: siteSettingsContactSchema.partial().default({}),
  footer: footerConfigSchema.nullable().default(null),
  theme: siteSettingsThemeSchema.partial().default({}),
  localeOverrides: siteSettingsLocaleOverridesSchema.default({}),
}).strict();

export const siteSettingsLocaleQuerySchema = z.object({
  locale: siteSettingsLocaleSchema.optional(),
});

export const siteSettingsResponseSchema = z.object({
  locale: siteSettingsLocaleSchema,
  baseLocale: siteSettingsLocaleSchema,
  brand: siteSettingsBrandSchema,
  contact: siteSettingsContactSchema,
  footer: footerConfigSchema.nullable(),
  theme: siteSettingsThemeSchema,
  localeOverrides: siteSettingsLocaleOverridesSchema,
}).strict();

export const siteSettingsAdminUpdateSchema = siteSettingsStoredDataSchema;
export const siteSettingsAdminResponseSchema = z.object({
  baseLocale: siteSettingsLocaleSchema,
  settings: siteSettingsStoredDataSchema,
}).strict();

export type SiteSettingsLocale = z.infer<typeof siteSettingsLocaleSchema>;
export type SiteSettingsResponse = z.infer<typeof siteSettingsResponseSchema>;
export type SiteSettingsStoredData = z.infer<typeof siteSettingsStoredDataSchema>;
export type SiteSettingsAdminResponse = z.infer<typeof siteSettingsAdminResponseSchema>;

export const storeSettingsUpdateSchema = z.object({
  storeName: z.string().trim().max(120),
  baseCurrency: currencySchema,
  contactPhone: z.string().trim().max(40),
  contactEmail: z.string().trim().max(254).email().or(z.literal("")),
  businessAddress: z.string().trim().max(300),
  deliveryInstructions: z.string().trim().max(1000),
  paymentInstructions: z.string().trim().max(1000),
  footerConfig: footerConfigSchema.optional(),
});

export const publicStoreSettingsResponseSchema = z.object({
  storeName: z.string().nullable(),
  baseCurrency: currencySchema,
  contactPhone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  businessAddress: z.string().nullable(),
  deliveryInstructions: z.string().nullable(),
  paymentInstructions: z.string().nullable(),
  footerConfig: footerConfigSchema.nullable(),
});

export const adminStoreSettingsResponseSchema = publicStoreSettingsResponseSchema.extend({
  setupCompletedAt: z.string().datetime().nullable(),
  hasProducts: z.boolean(),
});

export const sitePageLocaleSchema = z.object({
  title: z.string().trim().max(200).default(""),
  content: z.string().max(10000).default(""),
  imageUrl: z.string().trim().url().refine((value) => value.toLowerCase().startsWith("https://")).or(z.literal("")).default(""),
  seoTitle: z.string().trim().max(200).default(""),
  seoDescription: z.string().trim().max(300).default(""),
}).strict();

export const sitePageTranslationsSchema = z.object({
  uz: sitePageLocaleSchema,
  ru: sitePageLocaleSchema,
  en: sitePageLocaleSchema,
}).strict();

export const sitePageUpsertSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(96).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  translations: sitePageTranslationsSchema,
  published: z.boolean().default(false),
}).strict().superRefine((page, ctx) => {
  if (page.published && (!page.translations.en.title || !page.translations.en.content)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["translations", "en"],
      message: "English title and content are required before publishing",
    });
  }
});

export const sitePageResponseSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string(),
  publishedAt: z.string().datetime().nullable(),
  translations: sitePageTranslationsSchema,
});

export const publicSitePageResponseSchema = z.object({
  slug: z.string(),
  locale: z.enum(["uz", "ru", "en"]),
  title: z.string(),
  content: z.string(),
  imageUrl: z.string().url().refine((value) => value.toLowerCase().startsWith("https://")).nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
});

export const sitePageIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const sitePageSlugParamSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(96).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

export const sitePageLocaleQuerySchema = z.object({
  locale: z.enum(["uz", "ru", "en"]).default("uz"),
});

export const sitePageListResponseSchema = z.array(sitePageResponseSchema);

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export const registerSchema = z.object({
  username: z.string().trim().min(3).max(50),
  password: z.string().min(8),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().optional()
    .transform((value) => value === "" ? undefined : value)
    .pipe(z.string().email().optional()),
});

export const profileSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email().optional(),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export const emailSchema = z.object({
  email: z.string().trim().email(),
});

export const tokenSchema = z.object({
  token: z.string().trim().min(32).max(256),
});

export const csrfTokenResponseSchema = z.object({
  token: z.string().min(1),
});

export const externalIdentitySchema = z.object({
  provider: z.enum(["google", "github", "telegram"]),
  providerId: z.string().min(1).max(255),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().optional(),
  emailVerified: z.boolean(),
  credentials: z.record(z.string(), z.unknown()).optional(),
});

export const idParamSchema = z.coerce.number().int().positive();

export const PRODUCT_CATEGORIES = [
  "Seating",
  "Tables",
  "Lighting",
  "Storage",
  "Bedroom",
  "Outdoor",
  "Decor",
  "Other",
] as const;
export const productCategorySchema = z.enum(PRODUCT_CATEGORIES);
export const PRODUCT_IMAGE_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;
export const PRODUCT_IMAGE_MAX_SIZE_BYTES = 10 * 1024 * 1024;
export const PRODUCT_IMAGE_MAX_COUNT = 12;

export const productListQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(24),
  cursor: z.coerce.number().int().positive().optional(),
  category: z.string().trim().min(1).max(64).optional(),
  search: z.string().trim().max(100).optional(),
});

export const productResponseSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  description: z.string(),
  price: z.number().int().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema,
  category: z.string(),
  image: z.string(),
  stock: z.number().int(),
  material: z.string(),
  materials: z.array(z.string()),
  warranty: z.string(),
  origin: z.string(),
  assembly: z.string(),
  colors: z.array(z.string()),
  images: z.array(z.object({
    id: z.number().int().positive(),
    url: z.string(),
    altText: z.string(),
    position: z.number().int().nonnegative(),
  })),
});

export const productListResponseSchema = z.object({
  items: z.array(productResponseSchema),
  nextCursor: z.number().int().positive().nullable(),
  total: z.number().int().nonnegative(),
});

export const cartAddSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
});

export const cartUpdateSchema = z.object({
  quantity: z.number().int().min(0),
});

export const cartItemResponseSchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  productId: z.number().int().positive(),
  quantity: z.number().int().positive(),
});

export const cartListResponseSchema = z.array(
  cartItemResponseSchema.extend({ product: productResponseSchema }),
);

export const wishlistSyncSchema = z.object({
  productIds: z.array(z.number().int().positive()),
});

export const orderItemResponseSchema = z.object({
  id: z.number().int().positive(),
  orderId: z.number().int().positive(),
  productId: z.number().int().positive(),
  name: z.string(),
  price: z.number().int().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema,
  quantity: z.number().int().positive(),
  image: z.string(),
});

export const orderResponseSchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  total: z.number().int().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema,
  status: z.string(),
  address: z.string(),
  createdAt: z.string().datetime(),
  items: z.array(orderItemResponseSchema),
});

export const createOrderSchema = z.object({
  address: z.string().min(1),
  items: z.array(
    z.object({
      productId: z.number().int().positive(),
      quantity: z.number().int().positive().max(50),
    }),
  ).min(1),
});

export const orderListEntryResponseSchema = orderResponseSchema.extend({
  items: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      price: z.number().int().max(Number.MAX_SAFE_INTEGER),
      currency: currencySchema,
      quantity: z.number().int().positive(),
      image: z.string(),
    }),
  ),
});

export const orderListResponseSchema = z.array(orderListEntryResponseSchema);

export const adminOrderResponseSchema = orderResponseSchema.extend({
  user: z.object({
    id: z.number().int().positive(),
    username: z.string().nullable(),
    name: z.string(),
  }),
});

export const adminStatsResponseSchema = z.object({
  productCount: z.number().int().nonnegative(),
  userCount: z.number().int().nonnegative(),
  orderCount: z.number().int().nonnegative(),
  reviewCount: z.number().int().nonnegative(),
  totalInventoryValue: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
  lowStock: z.number().int().nonnegative(),
  outOfStock: z.number().int().nonnegative(),
});

export const adminInventoryItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  stock: z.number().int().nonnegative(),
  priceCents: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema,
});

export const adminLowStockItemSchema = adminInventoryItemSchema.extend({
  threshold: z.number().int().positive(),
});

export const adminOutOfStockItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  priceCents: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema,
});

export const adminUserResponseSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().nullable(),
  name: z.string(),
  role: userRoleSchema,
});

export const adminListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
});

export const adminUserListResponseSchema = z.object({
  items: z.array(adminUserResponseSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const adminCustomerListQuerySchema = adminListQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
});

export const adminCustomerResponseSchema = z.object({
  id: z.number().int().positive(),
  username: z.string().nullable(),
  email: z.string().nullable(),
  name: z.string(),
  createdAt: z.string().datetime(),
  orderCount: z.number().int().nonnegative(),
});

export const adminCustomerListResponseSchema = z.object({
  customers: z.array(adminCustomerResponseSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const adminCustomerOrderSchema = z.object({
  id: z.number().int().positive(),
  status: z.string(),
  total: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema,
  createdAt: z.string().datetime(),
  items: z.array(z.object({
    productId: z.number().int().positive(),
    quantity: z.number().int().positive(),
    price: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    currency: currencySchema,
  })),
});

export const adminCustomerOrdersResponseSchema = z.array(adminCustomerOrderSchema);

const adminProductImageUpdateSchema = z.union([
  z.object({
    id: z.number().int().positive(),
    altText: z.string().trim().max(200).optional(),
  }).strict(),
  z.object({
    uploadId: z.number().int().positive(),
    altText: z.string().trim().max(200).optional(),
  }).strict(),
]);

export const adminProductUpdateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  currency: currencySchema.optional(),
  category: productCategorySchema.optional(),
  stock: z.number().int().min(0).optional(),
  material: z.string().trim().min(1).max(200).optional(),
  materials: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  warranty: z.string().trim().min(1).max(100).optional(),
  origin: z.string().trim().min(1).max(100).optional(),
  assembly: z.string().trim().min(1).max(200).optional(),
  colors: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  images: z.array(adminProductImageUpdateSchema).min(1).max(PRODUCT_IMAGE_MAX_COUNT).optional(),
}).strict().superRefine((value, ctx) => {
  if (Object.keys(value).length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At least one product field must be provided",
    });
  }
  if (value.material !== undefined && value.materials !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["materials"],
      message: "Provide material or materials, not both",
    });
  }
  if (value.images) {
    const identifiers = value.images.map((image) =>
      "id" in image ? `id:${image.id}` : `upload:${image.uploadId}`,
    );
    if (new Set(identifiers).size !== identifiers.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["images"],
        message: "Product image references must be unique",
      });
    }
  }
});

export const adminProductImageUploadSchema = z.object({
  contentType: z.enum(PRODUCT_IMAGE_CONTENT_TYPES),
  contentLength: z.number().int().positive().max(PRODUCT_IMAGE_MAX_SIZE_BYTES),
}).strict();

export const adminProductImageUploadResponseSchema = z.object({
  url: z.string().url(),
  fields: z.record(z.string(), z.string()),
  uploadId: z.number().int().positive(),
});

export const adminProductCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(""),
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  currency: currencySchema.optional(),
  category: z.preprocess(
    (value) => value === "" || value === undefined ? "Other" : value,
    productCategorySchema,
  ),
  image: z.string().trim().url().or(z.literal("")).default(""),
  stock: z.number().int().min(0).default(0),
  material: z.string().trim().min(1).max(200).optional(),
  warranty: z.string().trim().min(1).max(100).optional(),
  origin: z.string().trim().min(1).max(100).optional(),
  assembly: z.string().trim().min(1).max(200).optional(),
  colors: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
});

export type AdminProductCreate = z.infer<typeof adminProductCreateSchema>;
export type AdminProductUpdate = z.infer<typeof adminProductUpdateSchema>;
export type AdminProductImageUpdate = z.infer<typeof adminProductImageUpdateSchema>;
export type AdminProductImageUpload = z.infer<typeof adminProductImageUploadSchema>;
export type AdminProductImageUploadResponse = z.infer<typeof adminProductImageUploadResponseSchema>;
export type StoreSettingsUpdate = z.input<typeof storeSettingsUpdateSchema>;
export type FooterConfig = z.infer<typeof footerConfigSchema>;
export type SitePageUpsert = z.infer<typeof sitePageUpsertSchema>;
export type SitePageResponse = z.infer<typeof sitePageResponseSchema>;
export type PublicSitePageResponse = z.infer<typeof publicSitePageResponseSchema>;

export const idempotencyKeySchema = z.string()
  .trim()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export const createOrderHeadersSchema = z.object({
  "idempotency-key": idempotencyKeySchema,
});

export const orderStatusSchema = z.enum(["Processing", "Shipped", "Delivered"]);
export const adminOrderStatusUpdateSchema = z.object({ status: orderStatusSchema });
export const adminOrderListQuerySchema = adminListQuerySchema.extend({
  status: orderStatusSchema.optional(),
  search: z.string().trim().max(100).optional(),
});
export const adminOrderListResponseSchema = z.object({
  items: z.array(adminOrderResponseSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  summary: z.object({
    orderCount: z.number().int().nonnegative(),
    totalRevenue: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
    processingCount: z.number().int().nonnegative(),
    shippedCount: z.number().int().nonnegative(),
    deliveredCount: z.number().int().nonnegative(),
  }),
});

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().max(1000).optional(),
});

export const latestReviewsQuerySchema = z.object({
  limit: z.coerce.number().int().positive().default(3),
}).transform(({ limit }) => ({ limit: Math.min(limit, 10) }));

export const reviewSummaryResponseSchema = z.object({
  count: z.number().int().nonnegative(),
  average: z.number().min(0).max(5),
});

export const reviewBaseResponseSchema = z.object({
  id: z.number().int().positive(),
  productId: z.number().int().positive(),
  userId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  body: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const reviewResponseSchema = reviewBaseResponseSchema.extend({
  user: z.object({
    id: z.number().int().positive(),
    name: z.string(),
    username: z.string().nullable(),
  }),
});

export const reviewListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(10),
});
export const reviewListResponseSchema = z.object({
  items: z.array(reviewResponseSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const latestReviewResponseSchema = reviewResponseSchema.extend({
  product: z.object({
    id: z.number().int().positive(),
    name: z.string(),
  }),
});

export const publicStatsResponseSchema = z.object({
  productCount: z.number().int().nonnegative(),
  reviewCount: z.number().int().nonnegative(),
  orderCount: z.number().int().nonnegative(),
});

export const newsletterSubscribeSchema = z.object({
  email: z.string().email("Valid email required"),
});

export const newsletterResponseSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

const checkoutItemsSchema = z.object({
  items: z.array(
    z.object({
      productId: z.number().int().positive(),
      quantity: z.number().int().positive().max(50),
    }),
  ).min(1).max(50),
});

export const shopifyCheckoutSchema = checkoutItemsSchema.extend({
  email: z.string().email().optional(),
});

export const shopifyCheckoutResponseSchema = z.object({
  checkoutUrl: z.string().url(),
});

export const externalProvidersResponseSchema = z.object({
  providers: z.array(z.enum(["google", "github", "telegram"])),
});

export const apiErrorSchema = z.object({
  error: z.string().optional(),
  code: z.string(),
  requestId: z.string(),
  errors: z.array(
    z.object({ field: z.string(), issue: z.string().optional(), message: z.string().optional() }),
  ).optional(),
});

export const okResponseSchema = z.object({ ok: z.literal(true) });

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  env: z.string(),
  timestamp: z.string().datetime(),
});

export const readyResponseSchema = z.object({
  status: z.enum(["ready", "not_ready"]),
  checks: z.object({
    database: z.enum(["ok", "error"]),
    sessionStore: z.enum(["ok", "error"]),
  }),
  timestamp: z.string().datetime(),
});

export type PublicUser = z.infer<typeof publicUserSchema>;
export type UserRole = z.infer<typeof userRoleSchema>;
export type PublicIdentity = z.infer<typeof publicIdentitySchema>;
export type IdentityLinkRequest = z.input<typeof identityLinkRequestSchema>;
export type IdentityLinkConfirm = z.input<typeof identityLinkConfirmSchema>;
export type IdentityLinkRequestResponse = z.infer<typeof identityLinkRequestResponseSchema>;
export type IdentityLinkConfirmResponse = z.infer<typeof identityLinkConfirmResponseSchema>;
export type IdentityRecoveryConfigResponse = z.infer<typeof identityRecoveryConfigResponseSchema>;
export type IdentityRecoveryRequest = z.input<typeof identityRecoveryRequestSchema>;
export type IdentityRecoveryRequestResponse = z.infer<typeof identityRecoveryRequestResponseSchema>;
export type IdentityRecoveryVerify = z.input<typeof identityRecoveryVerifySchema>;
export type IdentityRecoveryVerifyResponse = z.infer<typeof identityRecoveryVerifyResponseSchema>;
export type PublicStoreSettingsResponse = z.infer<typeof publicStoreSettingsResponseSchema>;
export type AdminStoreSettingsResponse = z.infer<typeof adminStoreSettingsResponseSchema>;
export type LoginRequest = z.input<typeof loginSchema>;
export type OtpRequest = z.input<typeof otpRequestSchema>;
export type OtpRequestResponse = z.infer<typeof otpRequestResponseSchema>;
export type OtpVerifyRequest = z.input<typeof otpVerifySchema>;
export type CsrfTokenResponse = z.infer<typeof csrfTokenResponseSchema>;
export type RegisterRequest = z.input<typeof registerSchema>;
export type UserProfileUpdate = z.input<typeof profileSchema>;
export type ProductResponse = z.infer<typeof productResponseSchema>;
export type ProductListResponse = z.infer<typeof productListResponseSchema>;
export type ProductListQuery = z.infer<typeof productListQuerySchema>;
export type CartItemResponse = z.infer<typeof cartItemResponseSchema>;
export type CartListResponse = z.infer<typeof cartListResponseSchema>;
export type OrderResponse = z.infer<typeof orderResponseSchema>;
export type OrderListResponse = z.infer<typeof orderListResponseSchema>;
export type AdminOrderResponse = z.infer<typeof adminOrderResponseSchema>;
export type AdminStatsResponse = z.infer<typeof adminStatsResponseSchema>;
export type AdminInventoryItem = z.infer<typeof adminInventoryItemSchema>;
export type AdminLowStockItem = z.infer<typeof adminLowStockItemSchema>;
export type AdminOutOfStockItem = z.infer<typeof adminOutOfStockItemSchema>;
export type AdminUserResponse = z.infer<typeof adminUserResponseSchema>;
export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;
export type AdminRole = z.infer<typeof adminRoleSchema>;
export type Permission = z.infer<typeof permissionSchema>;
export type AdminStaffCreate = z.infer<typeof adminStaffCreateSchema>;
export type AdminRoleUpdate = z.infer<typeof adminRoleUpdateSchema>;
export type AdminStaff = z.infer<typeof adminStaffResponseSchema>;
export type AdminStaffListResponse = z.infer<typeof adminStaffListResponseSchema>;
export type PermissionResponse = z.infer<typeof permissionResponseSchema>;
export type RolePermissionsResponse = z.infer<typeof rolePermissionsResponseSchema>;
export type AdminCustomerListQuery = z.infer<typeof adminCustomerListQuerySchema>;
export type AdminCustomerResponse = z.infer<typeof adminCustomerResponseSchema>;
export type AdminCustomerListResponse = z.infer<typeof adminCustomerListResponseSchema>;
export type AdminCustomerOrder = z.infer<typeof adminCustomerOrderSchema>;
export type AdminCustomerOrdersResponse = z.infer<typeof adminCustomerOrdersResponseSchema>;
export type AdminOrderListResponse = z.infer<typeof adminOrderListResponseSchema>;
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;
export type CreateOrderHeaders = z.infer<typeof createOrderHeadersSchema>;
export type IdempotencyKey = z.infer<typeof idempotencyKeySchema>;
export type ReviewResponse = z.infer<typeof reviewResponseSchema>;
export type ReviewListResponse = z.infer<typeof reviewListResponseSchema>;
export type ReviewListQuery = z.infer<typeof reviewListQuerySchema>;
export type ReviewBaseResponse = z.infer<typeof reviewBaseResponseSchema>;
export type LatestReviewResponse = z.infer<typeof latestReviewResponseSchema>;
export type ReviewSummaryResponse = z.infer<typeof reviewSummaryResponseSchema>;
export type PublicStatsResponse = z.infer<typeof publicStatsResponseSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ReadyResponse = z.infer<typeof readyResponseSchema>;
export type NewsletterResponse = z.infer<typeof newsletterResponseSchema>;
export type ShopifyCheckoutInput = z.input<typeof shopifyCheckoutSchema>;
export type ShopifyCheckoutResponse = z.infer<typeof shopifyCheckoutResponseSchema>;