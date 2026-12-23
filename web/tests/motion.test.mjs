import assert from "node:assert/strict";
import test from "node:test";

import { isBeingDeleted, roomStep, tallySteps } from "../src/lib/motion.ts";

const PAGES = ["/", "/inbox", "/transactions", "/accounts", "/banks", "/rules"];

test("on phones the next page comes from the side its tab is on, and the inbox from above", () => {
  assert.deepEqual(roomStep("/", "/accounts", false), { x: 1, y: 0 });
  assert.deepEqual(roomStep("/rules", "/transactions", false), { x: -1, y: 0 });
  assert.deepEqual(roomStep("/banks", "/inbox", false), { x: 0, y: -1 });
  assert.deepEqual(roomStep("/inbox", "/", false), { x: 0, y: 1 });
});

test("with the sidebar, pages move up and down in menu order", () => {
  assert.deepEqual(roomStep("/", "/inbox", true), { x: 0, y: 1 });
  assert.deepEqual(roomStep("/rules", "/inbox", true), { x: 0, y: -1 });
});

test("going back always undoes the way there", () => {
  for (const wide of [true, false]) {
    for (const a of PAGES) {
      for (const b of PAGES.filter((page) => page !== a)) {
        const there = roomStep(a, b, wide);
        const back = roomStep(b, a, wide);
        assert.equal(Math.abs(there.x) + Math.abs(there.y), 1, `${a} → ${b} moves one room`);
        assert.equal(there.x + back.x, 0);
        assert.equal(there.y + back.y, 0);
      }
    }
  }
});

test("a score ends exactly on its amount and never overshoots", () => {
  for (const [from, to] of [[0, 7130000], [2914055, 3206455], [57045.25, -262955.4], [0, 0.07], [5, 5]]) {
    const steps = tallySteps(from, to, 12);
    assert.equal(steps.length, 12);
    assert.equal(steps.at(-1), to);
    const [low, high] = [Math.floor(Math.min(from, to)), Math.ceil(Math.max(from, to))];
    for (const step of steps) assert.ok(step >= low && step <= high, `${step} is between ${from} and ${to}`);
  }
});

test("only the row being deleted blinks, and it stops when deleting fails", () => {
  assert.equal(isBeingDeleted({ variables: "a", isError: false }, "a"), true);
  assert.equal(isBeingDeleted({ variables: "a", isError: false }, "b"), false);
  assert.equal(isBeingDeleted({ variables: "a", isError: true }, "a"), false);
  assert.equal(isBeingDeleted({ variables: undefined, isError: false }, "a"), false);
});
