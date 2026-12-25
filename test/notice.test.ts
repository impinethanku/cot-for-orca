import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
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
  assert.match(panel, /matches\(":popover-open"\) && !document\.hidden\) localStorage\.setItem\("seen", \(seenVersion = shown\.version\)\)/);
  assert.match(panel, /classList\.toggle\("has-update", dot\)/);
  assert.match(panel, /\$\("set"\)\.addEventListener\("toggle"[^\n]*showUpdate\(\)/);
  assert.match(panel, /setInterval\(\(\) => void notice\(\), 60_000\)/);
});

test("the release is shown first in the settings, with nothing over the panel and nothing to close", () => {
  const html = read("panel/index.html");
  assert.match(html, /<div id="set" popover[^>]*>\s*<div id="update" hidden>/);
  assert.doesNotMatch(html, /closeNotice/);
});
