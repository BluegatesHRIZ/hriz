import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import { endExpiredSession, isPublicPath } from "./session";

let stored: string | null;
let wentTo: string | null;
let events: string[];
const location = { pathname: "/employees", replace: (url: string) => { wentTo = url; } };

Object.assign(globalThis, {
  localStorage: { getItem: () => stored, removeItem: () => { stored = null; } },
  window: { location, dispatchEvent: (e: Event) => events.push(e.type) },
});

beforeEach(() => {
  stored = "old";
  wentTo = null;
  events = [];
  location.pathname = "/employees";
});

test("a refused token is forgotten and the sign-in page opens", () => {
  endExpiredSession("old");
  assert.equal(stored, null);
  assert.equal(wentTo, "/login?expired=1");
});

test("a late refusal of an old token does not end a newer session", () => {
  stored = "new";
  endExpiredSession("old");
  assert.equal(stored, "new");
  assert.equal(wentTo, null);
});

test("on the sign-in page the token is dropped without reloading", () => {
  location.pathname = "/login";
  endExpiredSession("old");
  assert.equal(stored, null);
  assert.equal(wentTo, null);
  assert.deepEqual(events, ["auth-storage-change"]);
});

test("only the sign-in, home and unauthorized pages are public", () => {
  assert.ok(isPublicPath("/login"));
  assert.ok(!isPublicPath("/employees/000001"));
});
