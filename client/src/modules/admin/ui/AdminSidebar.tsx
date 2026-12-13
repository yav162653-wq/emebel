import { BarChart3, Boxes, ChevronRight, FileText, LogOut, Package, Settings, ShoppingBag, Shield, Store, UserRound, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { StoreBrandName } from "@/shared/components/StoreBrandName";

export type AdminTab =
  | "overview"
  | "products"
  | "inventory"
  | "customers"
  | "users"
  | "staff"
  | "orders"
  | "settings"
  | "storeSetup"
  | "siteContent"
  | "siteSettings";

const NAV_ITEMS: { id: AdminTab; icon: React.ElementType }[] = [
  { id: "overview", icon: BarChart3 },
  { id: "products", icon: Package },
  { id: "inventory", icon: Boxes },
  { id: "customers", icon: UserRound },
  { id: "orders", icon: ShoppingBag },
  { id: "staff", icon: Shield },
  { id: "users", icon: Users },
  { id: "settings", icon: Settings },
  { id: "storeSetup", icon: Store },
  { id: "siteContent", icon: FileText },
  { id: "siteSettings", icon: Settings },
];

const NAV_LABEL_KEYS: Record<AdminTab, string> = {
  overview: "admin.navOverview",
  products: "admin.navProducts",
  inventory: "admin.navInventory",
  customers: "admin.navCustomers",
  orders: "admin.navOrders",
  staff: "admin.navStaff",
  users: "admin.navUsers",
  settings: "admin.navSettings",
  storeSetup: "storeSetup.title",
  siteContent: "siteContent.heading",
  siteSettings: "siteSettingsAdmin.title",
};

const TAB_PERMISSIONS: Partial<Record<AdminTab, string>> = {
  overview: "stats.read",
  products: "product.read",
  inventory: "inventory.read",
  customers: "customer.read",
  users: "staff.manage",
  staff: "staff.manage",
  orders: "order.read",
  storeSetup: "store.settings.manage",
  siteContent: "store.settings.manage",
  siteSettings: "store.settings.manage",
};

export function getVisibleAdminTabs(permissions: string[]): AdminTab[] {
  if (permissions.length === 0) return [];
  return NAV_ITEMS
    .filter(({ id }) => {
      const requiredPermission = TAB_PERMISSIONS[id];
      return !requiredPermission || permissions.includes(requiredPermission);
    })
    .map(({ id }) => id);
}

interface AdminSidebarProps {
  active: AdminTab;
  onSelect: (tab: AdminTab) => void;
}

export function AdminSidebar({ active, onSelect }: AdminSidebarProps) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const visibleTabs = new Set(getVisibleAdminTabs(user?.permissions ?? []));

  return (
    <aside className="w-60 shrink-0 flex flex-col border-r bg-card h-screen sticky top-0">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 h-16 border-b shrink-0">
        <span className="font-display text-xl font-bold tracking-tighter"><StoreBrandName /></span>
        <span className="px-1.5 py-0.5 rounded-full bg-accent/15 text-accent text-[length:var(--type-9)] font-bold uppercase tracking-wider">
          {t("common.admin")}
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {NAV_ITEMS.filter(({ id }) => visibleTabs.has(id)).map(({ id, icon: Icon }) => (
          <button
            key={id}
            data-testid={`sidebar-nav-${id}`}
            onClick={() => onSelect(id)}
            className={cn(
              "w-full min-h-11 flex items-center justify-between px-3 py-2.5 rounded-sm text-sm transition-all group",
              active === id
                ? "bg-accent/10 text-accent font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
            )}
          >
            <div className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0" />
              {t(NAV_LABEL_KEYS[id])}
            </div>
            {active === id && <ChevronRight className="h-3.5 w-3.5 opacity-60" />}
          </button>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 py-4 border-t space-y-1 shrink-0">
        <div className="px-3 py-2">
          <p className="text-xs font-medium text-foreground truncate">{user?.name}</p>
          <p className="text-[length:var(--type-11)] text-muted-foreground truncate">@{user?.username}</p>
        </div>
        <button
          onClick={() => logout()}
          className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-sm text-sm text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
          data-testid="button-admin-logout"
        >
          <LogOut className="h-4 w-4" />
          {t("admin.signOut")}
        </button>
      </div>
    </aside>
  );
}
