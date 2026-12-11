import { describe, expect, it } from "vitest";
import i18n from "@/lib/i18n";
import { formatProductValidationIssues } from "./product-validation";

describe("product validation messages", () => {
  it("translates required-field errors into the selected language", async () => {
    await i18n.changeLanguage("ru");
    const message = formatProductValidationIssues([{
      code: "too_small",
      message: "Too small",
      path: ["name"],
      minimum: 1,
      origin: "string",
    }], i18n.t);

    expect(message).toBe("Заполните поле «Название».");
    await i18n.changeLanguage("en");
  });

  it("translates product-specific validation errors", async () => {
    await i18n.changeLanguage("uz");
    const message = formatProductValidationIssues([{
      code: "custom",
      message: "Product image references must be unique",
      path: ["images"],
    }], i18n.t);

    expect(message).toBe("Rasm havolalari takrorlanmasligi kerak.");
    await i18n.changeLanguage("en");
  });
});
