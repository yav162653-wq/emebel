import assert from "node:assert/strict";
import test from "node:test";
import {
  formatMoney,
  isCurrencyCode,
  parseMajorAmountToMinorUnits,
} from "./currency";

test("currency catalog validates supported ISO 4217 codes", () => {
  assert.equal(isCurrencyCode("UZS"), true);
  assert.equal(isCurrencyCode("USD"), true);
  assert.equal(isCurrencyCode("XYZ"), false);
  assert.equal(isCurrencyCode("usd"), false);
});

test("major amounts convert exactly using each currency's minor-unit scale", () => {
  assert.equal(parseMajorAmountToMinorUnits("30368000", "UZS"), 30_368_000);
  assert.equal(parseMajorAmountToMinorUnits("12.34", "USD"), 1234);
  assert.equal(parseMajorAmountToMinorUnits("12.3", "KZT"), 1230);
  assert.throws(() => parseMajorAmountToMinorUnits("12.01", "UZS"), RangeError);
  assert.throws(() => parseMajorAmountToMinorUnits("1.234", "USD"), RangeError);
});

test("money formatter respects the configured currency and fraction scale", () => {
  assert.equal(formatMoney(30_368_000, "UZS"), "30,368,000 so'm");
  assert.equal(formatMoney(1234, "USD"), "$12.34");
  assert.equal(formatMoney(1234, "KZT"), "12.34 ₸");
  assert.equal(formatMoney(1234, "RUB"), "12.34 ₽");
  assert.equal(formatMoney(Number.MAX_SAFE_INTEGER + 1, "USD"), "");
});
