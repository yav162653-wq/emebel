import { I18nextProvider } from "react-i18next";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import i18n from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";

beforeEach(async () => {
  await i18n.changeLanguage("uz");
});

afterEach(() => cleanup());

describe("LanguageSwitcher", () => {
  it("changes locale and exposes locale selector options", async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <LanguageSwitcher />
      </I18nextProvider>,
    );

    await user.click(screen.getByTestId("button-language-switcher"));
    await user.click(screen.getByTestId("lang-option-en"));

    expect(i18n.resolvedLanguage).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
});
