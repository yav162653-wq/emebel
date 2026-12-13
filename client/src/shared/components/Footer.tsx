import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useSiteSettings } from "@/modules/store-settings/application/use-store-settings";
import { NotConfiguredWarning } from "./NotConfiguredWarning";
import { StoreBrandName } from "./StoreBrandName";

const DEFAULT_SECTIONS = { links: true, contact: true, social: false };
const EMPTY_SOCIAL_LINKS = { instagram: "", telegram: "", facebook: "" };

export function Footer() {
  const { t } = useTranslation();
  const { data: settings } = useSiteSettings();
  if (settings?.source === "fallback") return null;

  const config = settings?.footer;
  const contact = settings?.contact;
  const sections = config?.sections ?? DEFAULT_SECTIONS;
  const socialLinks = config?.socialLinks ?? EMPTY_SOCIAL_LINKS;
  const socials = [
    { key: "instagram", href: socialLinks.instagram },
    { key: "telegram", href: socialLinks.telegram },
    { key: "facebook", href: socialLinks.facebook },
  ].filter((social) => social.href);
  const hasContact = Boolean(contact?.phone || contact?.email || contact?.address);

  return (
    <footer className="border-t bg-background" data-testid="site-footer">
      <div className="container grid grid-cols-1 gap-8 py-10 md:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-3">
          <span className="font-display text-2xl font-bold tracking-tighter">
            <StoreBrandName />
          </span>
          <p className="text-sm text-muted-foreground">
            {t("landing.copyright", { year: new Date().getFullYear() })}
          </p>
        </div>

        {sections.links && (
          <nav aria-label={t("footer.links")} className="space-y-3">
            <h2 className="font-medium">{t("footer.links")}</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link href="/shop" className="inline-flex min-h-11 items-center">{t("common.shop")}</Link></li>
              <li><Link href="/login" className="inline-flex min-h-11 items-center">{t("nav.myAccount")}</Link></li>
            </ul>
          </nav>
        )}

        {sections.contact && (hasContact ? (
          <section aria-labelledby="footer-contact-title" className="space-y-3">
            <h2 id="footer-contact-title" className="font-medium">{t("footer.contact")}</h2>
              <address className="space-y-2 text-sm not-italic text-muted-foreground">
                {contact?.phone && <a className="inline-flex min-h-11 items-center" href={`tel:${contact.phone}`}>{contact.phone}</a>}
                {contact?.email && <a className="inline-flex min-h-11 items-center" href={`mailto:${contact.email}`}>{contact.email}</a>}
                {contact?.address && <p>{contact.address}</p>}
              </address>
          </section>
        ) : <NotConfiguredWarning field="contact" />)}

        {sections.social && (socials.length > 0 ? (
          <nav aria-label={t("footer.social")} className="space-y-3">
            <h2 className="font-medium">{t("footer.social")}</h2>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {socials.map(({ key, href }) => (
                  <li key={key}>
                    <a className="inline-flex min-h-11 items-center" href={href} target="_blank" rel="noreferrer">
                      {t(`footer.${key}`)}
                    </a>
                  </li>
                ))}
              </ul>
          </nav>
        ) : <NotConfiguredWarning field="social" />)}
      </div>
    </footer>
  );
}
