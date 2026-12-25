import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { noticeFor, showNotice } from "../src/notice.ts";

test("a newer release shows until its own notice is closed; a later one shows again", () => {
  const u = { version: "1.2.0", url: "https://github.com/x" };
  assert.deepEqual(noticeFor(u, null), u);
  assert.equal(noticeFor(u, "1.2.0"), null);
  assert.deepEqual(noticeFor(u, "1.1.0"), u);
  for (const odd of [null, undefined, {}, "1.2.0"]) assert.equal(noticeFor(odd, null), null);
});

test("알림 영역은 바뀔 때만 다시 씀", () => {
  let writes = 0;
  const box = new Proxy({ hidden: true }, { set: (o, k, v) => (writes++, Reflect.set(o, k, v)) });
  const name = new Proxy({ textContent: "" as string | null }, { set: (o, k, v) => (writes++, Reflect.set(o, k, v)) });
  showNotice(box, name, "새 버전 2.0.0"); showNotice(box, name, "새 버전 2.0.0");
  assert.equal(writes, 2);
  showNotice(box, name, null); showNotice(box, name, null);
  assert.equal(writes, 3);
  assert.equal(box.hidden, true);
});

test("패널이 설정을 워커에 보내고, 닫은 알림은 닫힌 채로 둠", () => {
  const panel = readFileSync(new URL("../panel/panel.ts", import.meta.url), "utf8");
  assert.match(panel, /request\("update", \{ on: set\.notice \}\)/);
  assert.match(panel, /noticeOn\.addEventListener\("change", \(\) => \{ set\.notice = noticeOn\.checked; apply\(\); void notice\(\)/);
  assert.match(panel, /\$\("closeNotice"\)\.addEventListener[^\n]*localStorage\.setItem\("closed", \(closedVersion = newest\.version\)\)/);
  assert.match(panel, /setInterval\(\(\) => void notice\(\), 60_000\)/);
});
