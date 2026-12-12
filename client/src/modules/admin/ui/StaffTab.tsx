import { useEffect, useState, type FormEvent } from "react";
import { Plus, Shield, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { useAuth } from "@/hooks/use-auth";
import type { AdminRole, AdminStaffCreate } from "@shared/routes";
import {
  useAdminPermissions,
  useAdminRoles,
  useAdminStaff,
  useCreateAdminStaff,
  useDeactivateAdminStaff,
  useRolePermissions,
  useUpdateAdminStaffRole,
  useUpdateRolePermissions,
} from "../hooks/use-admin";
import { useTranslation } from "react-i18next";

const EMPTY_FORM: AdminStaffCreate = {
  username: "",
  email: "",
  name: "",
  password: "",
  role: "manager",
};

const ROLE_LABEL_KEYS: Record<AdminRole, string> = {
  admin: "admin.roleAdmin",
  manager: "admin.roleManager",
  operator: "admin.roleOperator",
  warehouse: "admin.roleWarehouse",
  accountant: "admin.roleAccountant",
};

function RolePermissionsEditor() {
  const { t } = useTranslation()
  const { data: roles = [] } = useAdminRoles();
  const { data: permissions = [], isLoading, isError, refetch } = useAdminPermissions();
  const [role, setRole] = useState<AdminRole>("manager");
  const rolePermissionsQuery = useRolePermissions(role);
  const updatePermissions = useUpdateRolePermissions();
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  useEffect(() => {
    setDraftPermissions(rolePermissionsQuery.data?.permissions ?? []);
  }, [role, rolePermissionsQuery.data]);
  const selectedPermissions = new Set(draftPermissions);

  if (isError) return <QueryErrorState onRetry={refetch} className="py-12" />;

  const groupedPermissions = permissions.reduce<Record<string, typeof permissions>>((groups, permission) => {
    const [resource] = permission.code.split(".");
    if (!resource) return groups;
    (groups[resource] ??= []).push(permission);
    return groups;
  }, {});

  return (
    <section className="space-y-5">
      <div>
        <p className="text-xs font-mono uppercase tracking-widest text-accent mb-1">{t("admin.authorization")}</p>
        <h2 className="font-display text-2xl font-medium">{t("admin.rolePermissions")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("admin.permissionDescription")}
        </p>
      </div>

      <label className="block max-w-xs space-y-2 text-sm">
        <span className="font-medium">{t("admin.role")}</span>
        <select
          value={role}
          onChange={(event) => setRole(event.target.value as AdminRole)}
          className="h-9 w-full rounded-sm border border-border bg-background px-3"
          data-testid="select-permission-role"
        >
          {roles.map((item) => (
            <option key={item} value={item}>{t(ROLE_LABEL_KEYS[item])}</option>
          ))}
        </select>
      </label>

      {isLoading || rolePermissionsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("admin.loadingPermissions")}</p>
      ) : rolePermissionsQuery.isError ? (
        <QueryErrorState onRetry={rolePermissionsQuery.refetch} className="py-8" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(groupedPermissions).map(([resource, items]) => (
            <fieldset key={resource} className="rounded-sm border border-border bg-card p-4">
              <legend className="px-1 text-sm font-semibold capitalize">{resource}</legend>
              <div className="space-y-3">
                {items.map((permission) => (
                  <label key={permission.code} className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedPermissions.has(permission.code)}
                      onChange={(event) => {
                        const next = new Set(selectedPermissions);
                        if (event.target.checked) next.add(permission.code);
                        else next.delete(permission.code);
                        setDraftPermissions(Array.from(next));
                      }}
                      className="mt-0.5"
                      data-testid={`permission-${permission.code}`}
                    />
                    <span>
                      <span className="block font-mono text-xs">{permission.code}</span>
                      {permission.description && (
                        <span className="text-xs text-muted-foreground">{permission.description}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      {!isLoading && !rolePermissionsQuery.isLoading && !rolePermissionsQuery.isError && (
        <Button
          onClick={() => updatePermissions.mutate({ role, permissions: draftPermissions })}
          disabled={updatePermissions.isPending}
        >
          {updatePermissions.isPending ? t("admin.savingPermissions") : t("admin.savePermissions")}
        </Button>
      )}
    </section>
  );
}

export function StaffTab() {
  const { t } = useTranslation()
  const { user } = useAuth();
  const [formOpen, setFormOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<"staff" | "permissions">("staff");
  const [form, setForm] = useState<AdminStaffCreate>(EMPTY_FORM);
  const { data: staff = [], isLoading, isError, refetch } = useAdminStaff();
  const { data: roles = [] } = useAdminRoles();
  const createStaff = useCreateAdminStaff();
  const updateRole = useUpdateAdminStaffRole();
  const deactivateStaff = useDeactivateAdminStaff();
  const canManageStaff = user?.permissions.includes("staff.manage") ?? false;
  const canManageRoles = user?.permissions.includes("role.manage") ?? false;

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createStaff.mutate(form, {
      onSuccess: () => {
        setForm(EMPTY_FORM);
        setFormOpen(false);
      },
    });
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-medium">{t("admin.staff")}</h1>
        <QueryErrorState onRetry={refetch} className="py-16" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-accent mb-1">{t("admin.accessControl")}</p>
          <h1 className="font-display text-3xl font-medium">{t("admin.staff")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isLoading ? t("admin.loading") : t("admin.staffAccounts", { count: staff.length })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageRoles && (
            <Button
              variant={activeSection === "permissions" ? "default" : "outline"}
              onClick={() => setActiveSection(activeSection === "staff" ? "permissions" : "staff")}
              data-testid="button-toggle-role-permissions"
            >
              <Shield className="h-4 w-4" />
              {activeSection === "permissions" ? t("admin.staffList") : t("admin.rolePermissions")}
            </Button>
          )}
          {canManageStaff && canManageRoles && activeSection === "staff" && (
            <Button onClick={() => setFormOpen(true)} data-testid="button-add-staff">
              <Plus className="h-4 w-4" />
              {t("admin.addStaff")}
            </Button>
          )}
        </div>
      </header>

      {activeSection === "permissions" && canManageRoles ? (
        <RolePermissionsEditor />
      ) : (
        <div className="overflow-hidden rounded-sm border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/20">
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("admin.staffMember")}</th>
                <th className="hidden px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground md:table-cell">{t("admin.email")}</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("admin.role")}</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("admin.status")}</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("admin.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {staff.map((member) => (
                <tr key={member.id} data-testid={`staff-row-${member.id}`} className="hover:bg-secondary/20">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/10 text-accent">
                        <UserRound className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="font-medium">{member.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {member.username ? `@${member.username}` : t("admin.staffNumber", { count: member.id })}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-5 py-4 text-muted-foreground md:table-cell">{member.email ?? "—"}</td>
                  <td className="px-5 py-4">
                    <select
                      value={member.role}
                      onChange={(event) => updateRole.mutate({
                        id: member.id,
                        role: event.target.value as AdminRole,
                      })}
                      disabled={!canManageRoles || !member.isActive || member.id === user?.id || updateRole.isPending}
                      className="h-8 rounded-sm border border-border bg-background px-2 text-xs"
                      aria-label={t("admin.roleForMember", { name: member.name })}
                    >
                      {roles.map((role) => (
                        <option key={role} value={role}>{t(ROLE_LABEL_KEYS[role])}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-5 py-4">
                    <span className={member.isActive
                      ? "rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-700"
                      : "rounded-full bg-secondary px-2 py-1 text-xs text-muted-foreground"}
                    >
                      {member.isActive ? t("admin.active") : t("admin.inactive")}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!member.isActive || member.id === user?.id || deactivateStaff.isPending}
                      onClick={() => {
                        if (window.confirm(t("admin.deactivateNamedStaff", { name: member.name }))) {
                          deactivateStaff.mutate(member.id);
                        }
                      }}
                    >
                      {t("admin.deactivate")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!isLoading && staff.length === 0 && (
            <div className="py-12 text-center text-sm text-muted-foreground">{t("admin.noStaff")}</div>
          )}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin.addStaffAccount")}</DialogTitle>
            <DialogDescription>
              {t("admin.staffPasswordDescription")}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreate} className="space-y-4">
            <label className="block space-y-1 text-sm">
              <span>{t("admin.name")}</span>
              <input
                required
                maxLength={100}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                className="h-9 w-full rounded-sm border border-border bg-background px-3"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>{t("admin.username")}</span>
              <input
                required
                minLength={3}
                maxLength={50}
                autoComplete="username"
                value={form.username}
                onChange={(event) => setForm({ ...form, username: event.target.value })}
                className="h-9 w-full rounded-sm border border-border bg-background px-3"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>{t("admin.email")}</span>
              <input
                required
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className="h-9 w-full rounded-sm border border-border bg-background px-3"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>{t("admin.temporaryPassword")}</span>
              <input
                required
                type="password"
                minLength={8}
                maxLength={100}
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                className="h-9 w-full rounded-sm border border-border bg-background px-3"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>{t("admin.role")}</span>
              <select
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value as AdminRole })}
                className="h-9 w-full rounded-sm border border-border bg-background px-3"
              >
                {roles.map((role) => (
                  <option key={role} value={role}>{t(ROLE_LABEL_KEYS[role])}</option>
                ))}
              </select>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={createStaff.isPending}>
                {createStaff.isPending ? t("admin.creatingStaff") : t("admin.createStaff")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
