import assert from "node:assert/strict";
import test from "node:test";

import { formatCompactMoney, formatDate, formatMoney, formatSigned } from "../src/lib/format.ts";
import { AMOUNTS_STORAGE_KEY, HIDDEN_AMOUNT, privateFormatter, readAmountsHidden, writeAmountsHidden } from "../src/lib/privacy.ts";

test("hidden amounts expose no digits, sign, currency, or magnitude across formats and languages", () => {
  for (const formatter of [formatMoney, formatSigned, formatCompactMoney]) {
    const hidden = privateFormatter(formatter, true);
    for (const language of ["en", "es", "ja"]) {
      for (const currency of ["COP", "USD", "JPY"]) {
        for (const amount of [0, 12.34, -987654321, "456789.25", "invalid"]) {
          assert.equal(hidden(amount, currency, language), HIDDEN_AMOUNT);
        }
      }
    }
  }
});

test("revealing restores the original amount and localized formatting", () => {
  for (const formatter of [formatMoney, formatSigned, formatCompactMoney]) {
    for (const language of ["en", "es", "ja"]) {
      assert.equal(privateFormatter(formatter, false)(-12345.67, "USD", language), formatter(-12345.67, "USD", language));
    }
  }
  assert.match(formatDate("2026-12-21T12:00:00Z", "en"), /2026/);
});

test("the preference survives reloads, can be cleared, and tolerates blocked storage", (t) => {
  const data = new Map();
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: { localStorage: {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  } } });
  t.after(() => { delete globalThis.window; });
  assert.equal(readAmountsHidden(), false);
  writeAmountsHidden(true);
  assert.equal(data.get(AMOUNTS_STORAGE_KEY), "true");
  assert.equal(readAmountsHidden(), true);
  writeAmountsHidden(false);
  assert.equal(readAmountsHidden(), false);
  data.set(AMOUNTS_STORAGE_KEY, "invalid");
  assert.equal(readAmountsHidden(), false);
  globalThis.window = { get localStorage() { throw new Error("blocked"); } };
  assert.equal(readAmountsHidden(), false);
  assert.doesNotThrow(() => writeAmountsHidden(true));
});
