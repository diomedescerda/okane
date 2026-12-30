import assert from "node:assert/strict";
import test from "node:test";

import { STYLE_METAS, bootScript, resolveStyle } from "../src/styles/boot.ts";
import { STYLE_STORAGE_KEY } from "../src/styles/ids.ts";

test("a stored style is used when it exists, and anything else falls back to 16-bit", () => {
  for (const { id } of STYLE_METAS) assert.equal(resolveStyle(id), id);
  for (const stored of [null, undefined, "", "baroque", "constructor", "Sumi"]) {
    assert.equal(resolveStyle(stored), "bit");
  }
});

/** Runs the inline script against a stand-in page. */
function boot(getItem) {
  const root = { dataset: {}, style: {} };
  const themeColor = {};
  const document = { documentElement: root, querySelector: () => themeColor };
  new Function("document", "localStorage", bootScript())(document, { getItem });
  return { style: root.dataset.style, scheme: root.style.colorScheme, themeColor: themeColor.content };
}

test("the script in index.html picks the same style as the app, before it loads", () => {
  for (const stored of [...STYLE_METAS.map((meta) => meta.id), null, "baroque"]) {
    const expected = STYLE_METAS.find((meta) => meta.id === resolveStyle(stored));
    assert.deepEqual(
      boot((key) => (key === STYLE_STORAGE_KEY ? stored : null)),
      { style: expected.id, scheme: expected.scheme, themeColor: expected.themeColor },
    );
  }
});

test("blocked storage still gets the default style", () => {
  assert.equal(boot(() => { throw new Error("denied"); }).style, "bit");
});
