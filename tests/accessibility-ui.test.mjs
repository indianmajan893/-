import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../style.css", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("keyboard focus is visible on visually-hidden custom toggle inputs", () => {
  assert.match(css, /\.toggle-row input:focus-visible\s*\+\s*\.toggle-switch\s*\{[^}]*outline:\s*3px solid #ffd76b/s);
  assert.match(css, /\.toggle-row input:focus-visible\s*\+\s*\.toggle-switch\s*\{[^}]*outline-offset:\s*4px/s);
  const toggle = html.match(/<label class="toggle-row" for="exchangeEnabled">([\s\S]*?)<\/label>/)?.[1] ?? "";
  assert.match(toggle, /<input id="exchangeEnabled"[^>]*>\s*<span class="toggle-switch"/);
});

test("disclosure summaries have a consistent visible keyboard focus indicator", () => {
  assert.match(css, /summary:focus-visible\s*\{[^}]*outline:\s*3px solid #ffd76b/s);
});

test("fixed toast stays above the mobile safe-area inset", () => {
  const toastRule = css.match(/\.toast\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(toastRule, /bottom:\s*calc\(25px \+ env\(safe-area-inset-bottom, 0px\)\)/);
});
