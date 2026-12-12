import { useTranslation } from "react-i18next";
import type { FooterConfig } from "@shared/routes";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function FooterSettingsSection({
  value,
  onChange,
}: {
  value: FooterConfig;
  onChange: (value: FooterConfig) => void;
}) {
  const { t } = useTranslation();

  function updateSection(section: keyof FooterConfig["sections"], checked: boolean) {
    onChange({ ...value, sections: { ...value.sections, [section]: checked } });
  }

  function updateSocial(
    social: keyof FooterConfig["socialLinks"],
    href: string,
  ) {
    onChange({
      ...value,
      socialLinks: { ...value.socialLinks, [social]: href },
    });
  }

  return (
    <section className="space-y-4 rounded-md border border-border p-4" aria-labelledby="footer-settings-title">
      <h2 id="footer-settings-title" className="font-display text-xl">{t("siteContent.footerTitle")}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {(["links", "contact", "social"] as const).map((section) => (
          <label key={section} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.sections[section]}
              onChange={(event) => updateSection(section, event.target.checked)}
            />
            {t(`siteContent.footerSections.${section}`)}
          </label>
        ))}
      </div>
      {value.sections.social && (
        <div className="grid gap-4 md:grid-cols-3">
          {(["instagram", "telegram", "facebook"] as const).map((social) => (
            <div key={social} className="space-y-2">
              <Label htmlFor={`footer-${social}`}>{t(`footer.${social}`)}</Label>
              <Input
                id={`footer-${social}`}
                type="url"
                value={value.socialLinks[social]}
                onChange={(event) => updateSocial(social, event.target.value)}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
