import { describe, expect, it } from "vitest";
import en from "./en/index";
import uz from "./uz/index";
import ru from "./ru/index";

function flatten(value: unknown, prefix = "", result = new Set<string>()): Set<string> {
  if (!value || typeof value !== "object") return result;
  for (const [key, child] of Object.entries(value)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object") flatten(child, fullKey, result);
    else result.add(fullKey);
  }
  return result;
}

describe("locale resources", () => {
  it("contains every English key in Uzbek and Russian", () => {
    const enKeys = flatten(en);
    const uzKeys = flatten(uz);
    const ruKeys = flatten(ru);

    expect([...enKeys].filter((key) => !uzKeys.has(key))).toEqual([]);
    expect([...enKeys].filter((key) => !ruKeys.has(key))).toEqual([]);
  });

  it("contains no TODO markers", () => {
    for (const [name, resources] of [["en", en], ["uz", uz], ["ru", ru]] as const) {
      expect(JSON.stringify(resources).includes("TODO"), `${name} locale contains a TODO marker`).toBe(false);
    }
  });
});
