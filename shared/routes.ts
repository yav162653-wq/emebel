import { apiSpec } from "../lib/api-spec/src";
import { apiErrorSchema } from "../lib/api-zod/src";

export type {
  AdminOrder,
  AdminOrderListResponse,
  AuthResponse,
  CartItem,
  CartListResponse,
  InsertCartItem,
  InsertProduct,
  InsertUser,
  LoginRequest,
  Order,
  OrderItem,
  OrderListResponse,
  Product,
  ProductListResponse,
  ProductResponse,
  Review,
  ReviewListResponse,
  ReviewSummary,
  User,
} from "./schema";

export type {
  CreateOrderHeaders,
  AdminStatsResponse,
  AdminInventoryItem,
  AdminLowStockItem,
  AdminOutOfStockItem,
  AdminListQuery,
  AdminCustomerListQuery,
  AdminCustomerListResponse,
  AdminCustomerOrder,
  AdminCustomerOrdersResponse,
  AdminCustomerResponse,
  AdminOrderListQuery,
  AdminProductCreate,
  AdminProductUpdate,
  AdminProductImageUpload,
  AdminProductImageUploadResponse,
  AdminUserListResponse,
  AdminUserResponse,
  AdminRole,
  AdminRoleUpdate,
  AdminStaff,
  AdminStaffCreate,
  AdminStaffListResponse,
  AdminStoreSettingsResponse,
  FooterConfig,
  LatestReviewResponse,
  CsrfTokenResponse,
  IdempotencyKey,
  HealthResponse,
  IdentityLinkConfirm,
  IdentityLinkConfirmResponse,
  IdentityLinkRequest,
  IdentityLinkRequestResponse,
  IdentityRecoveryConfigResponse,
  IdentityRecoveryRequest,
  IdentityRecoveryRequestResponse,
  IdentityRecoveryVerify,
  IdentityRecoveryVerifyResponse,
  OrderStatus,
  OtpRequest,
  OtpRequestResponse,
  OtpVerifyRequest,
  ProductListQuery,
  Permission,
  PermissionResponse,
  PublicIdentity,
  PublicStatsResponse,
  PublicStoreSettingsResponse,
  PublicSitePageResponse,
  SiteSettingsLocale,
  SiteSettingsResponse,
  SiteSettingsStoredData,
  SiteSettingsAdminResponse,
  SitePageResponse,
  SitePageUpsert,
  PublicUser,
  RolePermissionsResponse,
  ReadyResponse,
  RegisterRequest,
  ReviewBaseResponse,
  ReviewListQuery,
  ShopifyCheckoutInput,
  ShopifyCheckoutResponse,
  StoreSettingsUpdate,
  UserProfileUpdate,
  UserRole,
} from "../lib/api-zod/src";

export type { CurrencyCode } from "./currency";

export const api = apiSpec;
export {
  PRODUCT_CATEGORIES,
  PRODUCT_IMAGE_CONTENT_TYPES,
  PRODUCT_IMAGE_MAX_COUNT,
  PRODUCT_IMAGE_MAX_SIZE_BYTES,
  apiErrorSchema,
  csrfTokenResponseSchema,
  siteSettingsLocaleSchema,
  siteSettingsLocaleQuerySchema,
  siteSettingsAdminResponseSchema,
  siteSettingsAdminUpdateSchema,
  siteSettingsResponseSchema,
  adminRoleSchema,
  adminStaffCreateSchema,
  adminStaffListResponseSchema,
  adminStaffResponseSchema,
  permissionListResponseSchema,
  rolePermissionsResponseSchema,
  rolePermissionsUpdateSchema,
  userRoleSchema,
} from "../lib/api-zod/src";

export const errorSchemas = {
  validation: apiErrorSchema,
  notFound: apiErrorSchema,
  internal: apiErrorSchema,
  unauthorized: apiErrorSchema,
  forbidden: apiErrorSchema,
  conflict: apiErrorSchema,
};

export function buildUrl(
  path: string,
  params?: Record<string, string | number>,
): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url = url.replace(`:${key}`, String(value));
    });
  }
  return url;
}
