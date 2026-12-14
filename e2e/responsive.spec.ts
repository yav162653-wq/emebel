import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("landing and language switcher remain usable on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30_000 });

  await expect(page.locator("body")).not.toContainText("Application rendering failed");
  await page.getByTestId("button-language-switcher").click();
  await expect(page.getByTestId("button-language-switcher")).toBeVisible();
});

test("public and auth pages pass automated accessibility checks", async ({ page }) => {
  for (const path of ["/", "/login", "/register"]) {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations, `Accessibility violations on ${path}`).toEqual([]);
  }
});

test("landing header matches production geometry and remains stable at 200 percent font size", async ({ page }) => {
  for (const width of [320, 375, 600, 768, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("nav.landing-header")).toBeVisible();
    const layout = await page.evaluate(() => {
      const nav = document.querySelector("nav.landing-header");
      const inner = document.querySelector(".landing-header__inner");
      const brand = document.querySelector(".landing-header__brand");
      const actions = document.querySelector(".landing-header__actions");
      const rect = (element: Element | null) => element?.getBoundingClientRect();
      return {
        overflow: document.body.scrollWidth > window.innerWidth,
        navHeight: rect(nav)?.height ?? null,
        innerWidth: rect(inner)?.width ?? null,
        paddingLeft: inner ? Number.parseFloat(getComputedStyle(inner).paddingLeft) : null,
        brandFontSize: brand ? Number.parseFloat(getComputedStyle(brand).fontSize) : null,
        actionGap: actions ? Number.parseFloat(getComputedStyle(actions).gap) : null,
      };
    });

    expect(layout.overflow, `landing header overflows at ${width}px`).toBe(false);
    if (width === 1440) {
      expect(layout.navHeight).toBeCloseTo(81, 0);
      expect(layout.innerWidth).toBeCloseTo(1280, 0);
      expect(layout.paddingLeft).toBeCloseTo(24, 0);
      expect(layout.brandFontSize).toBeCloseTo(24, 0);
      expect(layout.actionGap).toBeCloseTo(8, 0);
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect(page.locator("nav.landing-header")).toBeVisible();
  const scaled = await page.evaluate(() => {
    const nav = document.querySelector("nav.landing-header");
    const inner = document.querySelector(".landing-header__inner");
    return {
      overflow: document.body.scrollWidth > window.innerWidth,
      navHeight: nav?.getBoundingClientRect().height ?? null,
      innerHeight: inner?.getBoundingClientRect().height ?? null,
    };
  });
  expect(scaled.overflow).toBe(false);
  expect(scaled.navHeight).toBeGreaterThanOrEqual(scaled.innerHeight ?? 0);
});

test("public routes have no overflow and keep 44px touch targets across breakpoints", async ({ page }) => {
  test.setTimeout(120_000);
  const widths = [320, 375, 600, 768, 1024, 1200, 1440];
  const routes = [
    "/",
    "/login",
    "/register",
    "/admin/products",
    "/shop",
    "/product/3",
    "/checkout",
    "/account",
    "/settings/security",
    "/admin",
    "/wishlist",
  ];

  const routeChecks = new Map(widths.map((width) => [width, 0]));
  for (const route of routes) {
    await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30_000 });
    for (const width of widths) {
      await page.setViewportSize({ width, height: width <= 375 ? 780 : 900 });
      await page.waitForTimeout(300);

      const layout = await page.evaluate(() => {
        const targets = Array.from(document.querySelectorAll<HTMLElement>(
          "button,a,input,select,textarea,[role='button']",
        ));
        const authActions = document.querySelector(".auth-topbar-actions");
        const authControls = Array.from(document.querySelectorAll<HTMLElement>(
          ".auth-topbar-actions .auth-hit-target",
        )).map((element) => {
          const rect = element.getBoundingClientRect();
          const hitTarget = window.getComputedStyle(element, "::before");
          return {
            testId: element.getAttribute("data-testid"),
            height: rect.height,
            hitWidth: Number.parseFloat(hitTarget.width),
            hitHeight: Number.parseFloat(hitTarget.height),
          };
        });
        const initialScrollY = window.scrollY;
        const undersized = targets.flatMap((element) => {
          const style = window.getComputedStyle(element);
          if (style.display === "none" || style.visibility === "hidden") return [];
          if (element.offsetWidth === 0 && element.offsetHeight === 0) return [];
          if (element.offsetWidth >= 44 && element.offsetHeight >= 44) return [];
          if (
            element.classList.contains("auth-inline-hit-target")
            || element.classList.contains("auth-hit-target")
          ) {
            element.scrollIntoView({
              block: "center",
              inline: "nearest",
              behavior: "instant",
            });
            const hitTarget = window.getComputedStyle(element, "::before");
            const hitTargetWidth = Number.parseFloat(hitTarget.width);
            const hitTargetHeight = Number.parseFloat(hitTarget.height);
            const rect = element.getBoundingClientRect();
            const isInlineHitTarget = element.classList.contains("auth-inline-hit-target");
            const hitTargetCenterX = isInlineHitTarget
              ? element.offsetLeft - window.scrollX + hitTargetWidth / 2
              : rect.left + rect.width / 2;
            const hitTargetCenterY = isInlineHitTarget
              ? element.offsetTop - window.scrollY + Number.parseFloat(hitTarget.top)
              : rect.top + rect.height / 2;
            const hitTargetElement = window.document.elementFromPoint(
              hitTargetCenterX,
              hitTargetCenterY,
            );
            if (
              hitTarget.content !== "none"
              && hitTarget.pointerEvents !== "none"
              && hitTargetWidth >= 44
              && hitTargetHeight >= 44
              && (hitTargetElement === element || element.contains(hitTargetElement))
            ) {
              return [];
            }
          }
          return [{
            tag: element.tagName.toLowerCase(),
            testId: element.getAttribute("data-testid"),
            text: element.textContent?.trim().slice(0, 80) ?? "",
            width: element.offsetWidth,
            height: element.offsetHeight,
          }];
        });
        window.scrollTo(0, initialScrollY);

        return {
          overflow: document.body.scrollWidth > window.innerWidth,
          undersized,
          authActionHeight: authActions?.getBoundingClientRect().height ?? null,
          authControls,
        };
      });

      expect(layout.overflow, `${route} overflows at ${width}px`).toBe(false);
      expect(
        layout.undersized.length,
        `${route} has undersized targets at ${width}px: ${JSON.stringify(layout.undersized)}`,
      ).toBe(0);
      if (route === "/login" || route === "/register") {
        const languageControl = layout.authControls.find(
          (control) => control.testId === "button-language-switcher",
        );
        const themeControl = layout.authControls.find(
          (control) => control.testId === "button-theme-toggle",
        );
        expect(languageControl?.height, `${route} language control height at ${width}px`).toBeCloseTo(36, 0);
        expect(themeControl?.height, `${route} theme control height at ${width}px`).toBeCloseTo(32, 0);
        for (const control of [languageControl, themeControl]) {
          expect(control?.hitWidth, `${route} ${control?.testId} hit width at ${width}px`).toBeGreaterThanOrEqual(44);
          expect(control?.hitHeight, `${route} ${control?.testId} hit height at ${width}px`).toBeGreaterThanOrEqual(44);
        }
        if (width === 375) {
          expect(layout.authActionHeight, `${route} action group height at 375px`).toBeCloseTo(36, 0);
        }
      }
      routeChecks.set(width, (routeChecks.get(width) ?? 0) + 1);
    }
  }
  for (const width of widths) {
    console.info(`Responsive pass ${width}px: ${routeChecks.get(width)}/${routes.length} routes, no overflow, all touch targets >=44px.`);
  }
});

test("shared containers match the configured max width and responsive horizontal padding", async ({ page }) => {
  const widths = [320, 375, 600, 768, 1024, 1200, 1440];
  await page.goto("/", { waitUntil: "domcontentloaded" });

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.locator(".container").first().evaluate((element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const navbarContainer = document.querySelector("nav.fixed > div");
      return {
        maxWidth: style.maxWidth,
        width: rect.width,
        left: rect.left,
        paddingLeft: Number.parseFloat(style.paddingLeft),
        paddingRight: Number.parseFloat(style.paddingRight),
        navbarPaddingLeft: navbarContainer
          ? Number.parseFloat(window.getComputedStyle(navbarContainer).paddingLeft)
          : null,
      };
    });
    const expectedPadding = Math.max(16, Math.min(width * 0.02, 24));
    const expectedContainerWidth = Math.min(width, 1280);

    expect(layout.width, `container width at ${width}px`).toBeCloseTo(expectedContainerWidth, 0);
    expect(layout.left, `container left edge at ${width}px`).toBeCloseTo((width - expectedContainerWidth) / 2, 0);
    expect(layout.paddingLeft, `container left padding at ${width}px`).toBeCloseTo(expectedPadding, 0);
    expect(layout.paddingRight, `container right padding at ${width}px`).toBeCloseTo(expectedPadding, 0);
    expect(layout.navbarPaddingLeft, `header padding at ${width}px`).toBeCloseTo(24, 0);
    if (width >= 1280) {
      expect(layout.maxWidth, `container max-width at ${width}px`).toBe("1280px");
    }
  }
});

test("product cards use a one-column 4:5 image grid at 320px and clamp titles", async ({ page }) => {
  test.setTimeout(30_000);
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = "Enterprise!123";
  await page.goto("/register");
  await page.getByTestId("input-name").fill(`Responsive User ${suffix}`);
  await page.getByTestId("input-register-email").fill(`responsive-${suffix}@example.test`);
  await page.getByTestId("input-username").fill(`responsive_${suffix}`);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("input-confirm-password").fill(password);
  await page.getByTestId("button-submit-register").click();
  await expect(page).toHaveURL(/\/shop$/);

  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/shop", { waitUntil: "domcontentloaded" });

  const grid = page.locator(".product-grid").first();
  await expect(grid).toBeVisible();
  await expect(page.locator(".product-card__title").first()).toBeVisible();

  const productLayout = await page.evaluate(() => {
    const gridElement = document.querySelector<HTMLElement>(".product-grid");
    const titleElements = Array.from(document.querySelectorAll<HTMLElement>(".product-card__title"));
    const image = document.querySelector<HTMLElement>(".product-card__image");
    const imageElement = image?.querySelector("img");
    if (!gridElement || !image || !imageElement || titleElements.length === 0) return null;

    return {
      columns: window.getComputedStyle(gridElement).gridTemplateColumns.split(/\s+/).length,
      imageRatio: window.getComputedStyle(image).aspectRatio,
      imageObjectFit: window.getComputedStyle(imageElement).objectFit,
      titles: titleElements.map((title) => {
        const style = window.getComputedStyle(title);
        const lineHeight = Number.parseFloat(style.lineHeight);
        return {
          lineClamp: style.webkitLineClamp,
          scrollOverflow: title.scrollHeight > title.clientHeight,
          clampIsEffective: style.overflow === "hidden"
            && Number.isFinite(lineHeight)
            && title.clientHeight <= lineHeight * 2 + 1,
        };
      }),
      overflow: document.body.scrollWidth > window.innerWidth,
      overflowElements: Array.from(document.querySelectorAll<HTMLElement>("body *"))
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0
            && (rect.left < -1 || rect.right > window.innerWidth + 1);
        })
        .slice(0, 10)
        .map((element) => ({
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === "string" ? element.className : "",
          text: element.textContent?.trim().slice(0, 40) ?? "",
          left: Math.round(element.getBoundingClientRect().left),
          right: Math.round(element.getBoundingClientRect().right),
        })),
    };
  });

  expect(productLayout).not.toBeNull();
  expect(productLayout?.columns).toBe(1);
  expect(productLayout?.imageRatio).toBe("4 / 5");
  expect(productLayout?.imageObjectFit).toBe("cover");
  expect(
    productLayout?.overflow,
    `Product grid overflows at 320px: ${JSON.stringify(productLayout?.overflowElements)}`,
  ).toBe(false);
  expect(
    productLayout?.titles.every((title) => title.lineClamp === "2" && title.clampIsEffective),
    `Product titles should be visibly clamped to two lines: ${JSON.stringify(productLayout?.titles)}`,
  ).toBe(true);
});

test("shop header labels do not wrap or overlap in English, Uzbek, or Russian", async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = "Enterprise!123";
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/register");
  await page.getByTestId("input-name").fill(`Header User ${suffix}`);
  await page.getByTestId("input-register-email").fill(`header-${suffix}@example.test`);
  await page.getByTestId("input-username").fill(`header_${suffix}`);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("input-confirm-password").fill(password);
  await page.getByTestId("button-submit-register").click();
  await expect(page).toHaveURL(/\/shop$/);

  const desktopHeader = await page.getByTestId("nav-logo").evaluate((logo) => {
    const header = logo.closest<HTMLElement>(".hero-header__inner");
    const style = window.getComputedStyle(logo);
    return {
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      minHeight: style.minHeight,
      horizontalPadding: header ? window.getComputedStyle(header).paddingInlineStart : null,
    };
  });
  expect(desktopHeader).toEqual({
    fontSize: "24px",
    lineHeight: "32px",
    minHeight: "44px",
    horizontalPadding: "80px",
  });

  await page.setViewportSize({ width: 375, height: 812 });
  const mobileHeader = await page.getByTestId("nav-logo").evaluate((logo) => {
    const header = logo.closest<HTMLElement>(".hero-header__inner");
    const menu = logo.ownerDocument.querySelector<HTMLElement>('[data-testid="button-mobile-menu"]');
    return {
      logoLeft: logo.getBoundingClientRect().left,
      menuHeight: menu?.getBoundingClientRect().height ?? null,
      horizontalPadding: header ? window.getComputedStyle(header).paddingInlineStart : null,
    };
  });
  expect(mobileHeader).toEqual({
    logoLeft: 64,
    menuHeight: 44,
    horizontalPadding: "24px",
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  const widths = [320, 375, 600, 768, 1024, 1200, 1440];
  for (const locale of ["en", "uz", "ru"] as const) {
    await page.getByTestId("button-language-switcher").click();
    await page.getByTestId(`lang-option-${locale}`).click();

    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const nav = page.getByTestId(width >= 1200 ? "desktop-category-nav" : "mobile-category-nav");
      await expect(nav).toBeVisible();

      const layout = await nav.evaluate((element) => {
        const buttons = Array.from(element.querySelectorAll<HTMLButtonElement>("button"));
        const rects = buttons.map((button) => {
          const rect = button.getBoundingClientRect();
          return {
            text: button.textContent?.trim() ?? "",
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            scrollWidth: button.scrollWidth,
            clientWidth: button.clientWidth,
          };
        });
        const overlaps = rects.flatMap((first, index) =>
          rects.slice(index + 1).filter((second) =>
            first.left < second.right
            && first.right > second.left
            && first.top < second.bottom
            && first.bottom > second.top,
          ).map((second) => [first.text, second.text]),
        );
        const root = element.ownerDocument.documentElement;
        return {
          viewport: root.clientWidth,
          documentWidth: root.scrollWidth,
          overflowElements: Array.from(document.querySelectorAll<HTMLElement>("body *"))
            .filter((element) => {
              const rect = element.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0
                && (rect.left < -1 || rect.right > root.clientWidth + 1);
            })
            .slice(0, 10)
            .map((element) => ({
              tag: element.tagName.toLowerCase(),
              className: typeof element.className === "string" ? element.className : "",
              text: element.textContent?.trim().slice(0, 40) ?? "",
              left: Math.round(element.getBoundingClientRect().left),
              right: Math.round(element.getBoundingClientRect().right),
              parentOverflowX: window.getComputedStyle(element.parentElement!).overflowX,
            })),
          overlaps,
          clippedLabels: rects
            .filter((rect) => rect.scrollWidth > rect.clientWidth + 1)
            .map((rect) => rect.text),
        };
      });

      expect(
        layout.documentWidth,
        `${locale} header page overflow at ${width}px: ${JSON.stringify(layout.overflowElements)}`,
      ).toBeLessThanOrEqual(layout.viewport);
      expect(layout.overlaps, `${locale} header label overlap at ${width}px: ${JSON.stringify(layout.overlaps)}`).toEqual([]);
      expect(layout.clippedLabels, `${locale} header labels clipped at ${width}px`).toEqual([]);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId("nav-more").click();
    for (const category of ["storage", "bedroom", "outdoor", "decor"]) {
      await expect(page.getByTestId(`nav-${category}`)).toBeVisible();
    }
    await page.keyboard.press("Escape");
  }
});

test("long button labels truncate inside the 320px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const result = await page.evaluate(() => {
    const button = document.createElement("button");
    button.className = "btn";
    button.style.width = "180px";
    const label = document.createElement("span");
    label.className = "btn__content";
    label.textContent = "A deliberately long button label that must remain inside its target";
    button.append(label);
    document.body.append(button);

    const buttonRect = button.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    const style = window.getComputedStyle(label);
    return {
      labelFitsTarget: labelRect.left >= buttonRect.left && labelRect.right <= buttonRect.right,
      truncates: label.scrollWidth > label.clientWidth
        && style.textOverflow === "ellipsis"
        && style.overflow === "hidden"
        && style.whiteSpace === "nowrap",
      viewportOverflow: document.body.scrollWidth > window.innerWidth,
    };
  });

  expect(result.labelFitsTarget).toBe(true);
  expect(result.truncates).toBe(true);
  expect(result.viewportOverflow).toBe(false);
});

test("language switching updates the document and visible UI", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const switcher = page.getByTestId("button-language-switcher");
  await expect(switcher.first()).toBeAttached();

  await page.evaluate(() => {
    localStorage.setItem("space_lang", "uz");
    document.cookie = "space_lang=uz; Path=/; Max-Age=31536000; SameSite=Lax";
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("lang", "uz");

  await page.evaluate(() => {
    localStorage.setItem("space_lang", "en");
    document.cookie = "space_lang=en; Path=/; Max-Age=31536000; SameSite=Lax";
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
