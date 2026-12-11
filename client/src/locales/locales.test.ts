import assert from "node:assert/strict";
import test from "node:test";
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

test("Uzbek and Russian locale resources contain every English key", () => {
  const enKeys = flatten(en);
  const uzKeys = flatten(uz);
  const ruKeys = flatten(ru);

  assert.deepEqual([...enKeys].filter((key) => !uzKeys.has(key)), []);
  assert.deepEqual([...enKeys].filter((key) => !ruKeys.has(key)), []);
});

test("Locale resources contain no TODO markers", () => {
  for (const [name, resources] of [["en", en], ["uz", uz], ["ru", ru]] as const) {
    const serialized = JSON.stringify(resources);
    assert.equal(serialized.includes("TODO"), false, `${name} locale contains a TODO marker`);
  }
});
