import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { analyzeSource, exitCodeForFindings } from "./i18n-hardcode-scan.mjs";

describe("i18n hardcoded UI scanner", () => {
  it("finds rendered text, accessible labels, placeholders, and literal toast copy", () => {
    const findings = analyzeSource(`
      export function Example() {
        return <section aria-label="Account settings">
          <h1>My account</h1>
          <input placeholder="Email address" />
          {toast({ title: "Profile saved", description: "Changes were saved." })}
        </section>;
      }
    `, "client/src/Example.tsx");

    assert.deepEqual(findings.map(({ value }) => value), [
      "Account settings",
      "My account",
      "Email address",
      "Profile saved",
      "Changes were saved.",
    ]);
  });

  it("ignores CSS class names, test mocks, and translated dynamic labels", () => {
    const cssFindings = analyzeSource(
      `<div className="text-sm font-medium rounded-full" />`,
      "client/src/Example.tsx",
    );
    const mockFindings = analyzeSource(
      `<button>Mock translated text</button>`,
      "client/src/Example.test.tsx",
    );
    const translatedFindings = analyzeSource(
      `<button aria-label={\`\${current.code} - \${t("common.changeLanguage")}\`} />`,
      "client/src/Example.tsx",
    );

    assert.deepEqual(cssFindings, []);
    assert.deepEqual(mockFindings, []);
    assert.deepEqual(translatedFindings, []);
  });

  it("finds literal validation messages without flagging internal errors", () => {
    const findings = analyzeSource(`
      setValidationError("Invalid price");
      throw new Error("Missing query context");
      const style = "text-sm font-medium";
    `, "client/src/Example.ts");

    assert.deepEqual(findings.map(({ value }) => value), ["Invalid price"]);
  });

  it("fails strict mode when findings remain", () => {
    assert.equal(exitCodeForFindings([{ value: "Hardcoded label" }], true), 1);
    assert.equal(exitCodeForFindings([{ value: "Hardcoded label" }], false), 0);
    assert.equal(exitCodeForFindings([], true), 0);
  });
});
