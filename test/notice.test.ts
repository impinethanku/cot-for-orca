import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { noticeFor } from "../src/notice.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("only a release with a version and its notes is shown", () => {
  const u = { version: "1.2.0", url: "https://github.com/x" };
  assert.deepEqual(noticeFor(u), u);
  for (const odd of [null, undefined, {}, "1.2.0", { version: "1.2.0" }]) assert.equal(noticeFor(odd), null);
});

test("the panel sends the setting and marks the gear until the settings have shown the version", () => {
  const panel = read("panel/panel.ts");
  assert.match(panel, /request\("update", \{ on: set\.notice \}\)/);
  assert.match(panel, /noticeOn\.addEventListener\("change", \(\) => \{ set\.notice = noticeOn\.checked; apply\(\); void notice\(\)/);
  assert.match(panel, /const shown = set\.notice \? newest : null/);
  assert.match(panel, /classList\.toggle\("has-update", dot\)/);
  assert.match(panel, /\$\("set"\)\.addEventListener\("toggle"[^\n]*showUpdate\(\)/);
  assert.match(panel, /setInterval\(\(\) => void notice\(\), 60_000\)/);
});

test("the release is shown first in the settings, with nothing over the panel and nothing to close", () => {
  const html = read("panel/index.html");
  assert.match(html, /<div id="set" popover[^>]*>\s*<div id="update" hidden>/);
  assert.doesNotMatch(html, /closeNotice/);
});

/** showUpdate() of panel.ts as written, run on stand-ins for the elements it touches. */
function panel({ open = false, hidden = false, notice = true, stored = null as string | null, full = false } = {}) {
  const source = read("panel/panel.ts");
  const code = source.slice(source.indexOf("let newest: Update"), source.indexOf("async function notice()"));
  const classes = new Set<string>(), saved: string[] = [];
  const els: Record<string, any> = {
    update: { hidden: true }, updateName: { textContent: "" }, set: { matches: () => open },
    gear: { title: "", ariaLabel: "", classList: { toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)) } },
  };
  const storage = { getItem: () => stored, setItem: (_: string, value: string) => { if (full) throw new Error("QuotaExceededError"); saved.push(value); } };
  const t = { newVersion: (v: string) => `new ${v}`, settings: "Settings", settingsUpdate: (v: string) => `Settings, ${v}` };
  const show = new Function("$", "set", "t", "localStorage", "document", `${stripTypeScriptTypes(code)}; return (release) => { newest = release; showUpdate(); };`)(
    (id: string) => els[id], { notice }, t, storage, { hidden });
  show({ version: "1.2.0" });
  return { card: !els.update.hidden, name: els.updateName.textContent, dot: classes.has("has-update"), title: els.gear.title, label: els.gear.ariaLabel, saved };
}

test("a release fills the top of the settings, and marks the gear until the settings have been open on a screen", () => {
  const marked = { card: true, name: "new 1.2.0", dot: true, title: "Settings, 1.2.0", label: "Settings, 1.2.0", saved: [] };
  const plain = { ...marked, dot: false, title: "Settings", label: "Settings" };
  assert.deepEqual(panel(), marked);
  assert.deepEqual(panel({ open: true, hidden: true }), marked);
  assert.deepEqual(panel({ open: true }), { ...plain, saved: ["1.2.0"] });
  assert.deepEqual(panel({ stored: "1.2.0" }), plain);
  assert.deepEqual(panel({ notice: false }), { ...plain, card: false, name: "" });
});

test("a full storage does not leave the dot and the tooltip behind", () => {
  const got = panel({ open: true, full: true });
  assert.deepEqual([got.dot, got.title, got.label], [false, "Settings", "Settings"]);
});
