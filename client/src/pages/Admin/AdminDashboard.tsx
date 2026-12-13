import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, Menu } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { PremiumButton } from "@/shared/components/PremiumButton";
import { AdminSidebar, getVisibleAdminTabs, type AdminTab } from "@/modules/admin/ui/AdminSidebar";
import { OverviewTab } from "@/modules/admin/ui/OverviewTab";
import { ProductsTab } from "@/modules/admin/ui/ProductsTab";
import { InventoryTab } from "@/modules/admin/ui/InventoryTab";
import { CustomersTab } from "@/modules/admin/ui/CustomersTab";
import { UsersTab } from "@/modules/admin/ui/UsersTab";
import { StaffTab } from "@/modules/admin/ui/StaffTab";
import { OrdersTab } from "@/modules/admin/ui/OrdersTab";
import { AccountSettingsTab, type AccountSettingsTabProps } from "@/pages/Account/sections/AccountSettingsTab";
import { changePassword, requestAccountLink, updateProfile } from "@/api/account";
import { StoreSetupWizard } from "@/modules/store-settings/ui/StoreSetupWizard";
import { StoreBrandName } from "@/shared/components/StoreBrandName";
import { SiteContentTab } from "@/modules/site-content/ui/SiteContentTab";
import {
  AdminSiteSettingsTab,
  type SiteSettingsSection,
} from "@/modules/store-settings/ui/AdminSiteSettingsTab";

const ADMIN_TAB_LABELS: Record<AdminTab, string> = {
  overview: "admin.navOverview",
  products: "admin.navProducts",
  inventory: "admin.navInventory",
  customers: "admin.navCustomers",
  users: "admin.navUsers",
  staff: "admin.navStaff",
  orders: "admin.navOrders",
  settings: "admin.navSettings",
  storeSetup: "storeSetup.title",
  siteContent: "siteContent.heading",
  siteSettings: "siteSettingsAdmin.title",
};

function TabContent({
  tab,
  settings,
  onOpenProducts,
  siteSettingsSection,
}: {
  tab: AdminTab;
  settings: AccountSettingsTabProps;
  onOpenProducts: () => void;
  siteSettingsSection: SiteSettingsSection;
}) {
  if (tab === "overview") return <OverviewTab />;
  if (tab === "products") return <ProductsTab />;
  if (tab === "inventory") return <InventoryTab />;
  if (tab === "customers") return <CustomersTab />;
  if (tab === "users")    return <UsersTab />;
  if (tab === "staff")    return <StaffTab />;
  if (tab === "orders")   return <OrdersTab />;
  if (tab === "settings") {
    return (
      <div className="max-w-lg space-y-6">
        <AccountSettingsTab {...settings} />
      </div>
    );
  }
  if (tab === "storeSetup") return <StoreSetupWizard onOpenProducts={onOpenProducts} />;
  if (tab === "siteContent") return <SiteContentTab />;
  if (tab === "siteSettings") return <AdminSiteSettingsTab section={siteSettingsSection} />;
  return null;
}

export default function AdminDashboard({
  initialTab = "overview",
  initialSiteSettingsSection = "brand",
}: {
  initialTab?: AdminTab;
  initialSiteSettingsSection?: SiteSettingsSection;
}) {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [authEmail, setAuthEmail] = useState(user?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const visibleTabs = getVisibleAdminTabs(user?.permissions ?? []);
  const displayedTab = visibleTabs.includes(activeTab) ? activeTab : visibleTabs[0];

  const updateProfileMutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: t("account.saveChanges"), description: t("account.updatedField", { field: t("account.fullName") }) });
    },
    onError: () => {
      toast({ variant: "destructive", title: t("common.error"), description: t("common.retry") });
    },
  });

  const accountLinkMutation = useMutation({
    mutationFn: requestAccountLink,
    onSuccess: () => {
      toast({
        title: t("account.emailVerificationSent"),
        description: t("account.checkEmailToVerify"),
      });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: t("common.error"), description: error.message });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: ({ current, next }: { current: string; next: string }) =>
      changePassword(current, next),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({ title: t("account.passwordChanged") });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: t("common.error"), description: error.message });
    },
  });

  const settings: AccountSettingsTabProps = {
    name,
    fullName: user?.name || "",
    username: user?.username || "",
    email: authEmail,
    emailVerified: !!user?.emailVerified,
    isSaving: updateProfileMutation.isPending,
    isSendingVerification: accountLinkMutation.isPending,
    isChangingPassword: changePasswordMutation.isPending,
    currentPassword,
    newPassword,
    confirmPassword,
    onNameChange: setName,
    onEmailChange: setAuthEmail,
    onSave: () => updateProfileMutation.mutate(name),
    onSendVerification: () => accountLinkMutation.mutate(authEmail.trim()),
    onCurrentPasswordChange: setCurrentPassword,
    onNewPasswordChange: setNewPassword,
    onConfirmPasswordChange: setConfirmPassword,
    onChangePassword: () =>
      changePasswordMutation.mutate({ current: currentPassword, next: newPassword }),
  };

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">{t("common.loading")}</div>;
  }

  if (
    initialTab === "siteSettings"
    && !user?.permissions.includes("store.settings.manage")
  ) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
            <Eye className="h-8 w-8 text-destructive" />
          </div>
          <h2 className="font-display text-3xl font-medium">{t("common.accessDenied")}</h2>
          <p className="text-muted-foreground">{t("common.noPermission")}</p>
          <Link href="/admin">
            <PremiumButton>{t("common.admin")}</PremiumButton>
          </Link>
        </div>
      </div>
    );
  }

  if (!displayedTab) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
            <Eye className="h-8 w-8 text-destructive" />
          </div>
          <h2 className="font-display text-3xl font-medium">{t("common.accessDenied")}</h2>
          <p className="text-muted-foreground">{t("common.noPermission")}</p>
          <Link href="/shop">
            <PremiumButton>{t("common.backToShop")}</PremiumButton>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <div className="hidden lg:flex">
        <AdminSidebar active={displayedTab} onSelect={setActiveTab} />
      </div>

      {/* Mobile sidebar overlay */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative z-10">
            <AdminSidebar
              active={displayedTab}
              onSelect={(tab) => { setActiveTab(tab); setMobileSidebarOpen(false); }}
            />
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile top bar */}
        <header className="lg:hidden flex items-center justify-between px-4 h-14 border-b bg-card shrink-0">
          <button
            onClick={() => setMobileSidebarOpen(true)}
            className="min-h-11 min-w-11 p-2 rounded-sm text-muted-foreground hover:text-foreground transition-colors"
            data-testid="button-mobile-menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-lg font-bold tracking-tighter"><StoreBrandName /> {t("common.admin")}</span>
          <Link href="/shop">
            <button className="min-h-11 min-w-11 p-2 rounded-sm text-muted-foreground hover:text-foreground transition-colors text-xs flex items-center gap-1">
              <ArrowLeft className="h-4 w-4" />
              {t("common.shop")}
            </button>
          </Link>
        </header>

        {/* Desktop top breadcrumb */}
        <div className="hidden lg:flex items-center justify-between px-8 h-14 border-b shrink-0 bg-background/50">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-display font-bold text-foreground"><StoreBrandName /></span>
            <span>/</span>
            <span>{t(ADMIN_TAB_LABELS[displayedTab])}</span>
          </div>
          <Link href="/shop">
            <button className="min-h-11 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("common.backToShop")}
            </button>
          </Link>
        </div>

        {/* Scrollable content */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-8 py-8">
          <TabContent
            tab={displayedTab}
            settings={settings}
            onOpenProducts={() => setActiveTab("products")}
            siteSettingsSection={initialSiteSettingsSection}
          />
        </main>
      </div>
    </div>
  );
}
