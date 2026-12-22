/** fix_46의 재현 시험. 저장소의 test/cot46.test.ts로 두고 돌린다. 합성 기록만 쓴다. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { botName, builder, full, type Texts } from "../src/thoughts.ts";

const dir = mkdtempSync(join(tmpdir(), "cot46-")), was = process.env.ORCA_USER_DATA_PATH;
after(() => {
  if (was === undefined) delete process.env.ORCA_USER_DATA_PATH; else process.env.ORCA_USER_DATA_PATH = was;
  // 기록 파일은 5초 동안 열려 있다(records.ts의 IDLE_MS).
  setTimeout(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }), 5200).ref();
});
const folder = (name: string, bot?: string) => { const d = join(dir, name); mkdirSync(d); if (bot !== undefined) writeFileSync(join(d, "bot.json"), bot); return d; };

test("ㄱ 원문 키가 30개를 넘어도 이어 받아 모두 온다", async () => {
  process.env.ORCA_USER_DATA_PATH = dir;
  const j = new DatabaseSync(join(dir, "agent-session-domain.db"));
  j.exec("CREATE TABLE journal_items (session_id TEXT, epoch TEXT, item_id TEXT, sequence INTEGER, sequence_index INTEGER, ordinal INTEGER, hidden INTEGER, root INTEGER, kind TEXT, message_role TEXT, lifecycle_state TEXT, payload_json TEXT, turn_completed_at REAL, context_clear INTEGER NOT NULL DEFAULT 0)");
  const keys = Array.from({ length: 70 }, (_, i) => `k${i}`);
  keys.forEach((k, i) => j.prepare("INSERT INTO journal_items VALUES ('s', 'e1', ?, ?, 0, 0, 0, 1, 'tool-call', NULL, 'completed', ?, NULL, 0)").run(k, i + 1, JSON.stringify({ body: { name: "Bash", input: { command: `echo ${i}\necho end` } } })));
  j.close();
  const got: Record<string, string> = {};
  let from: Texts["next"], pages = 0;
  do {
    const r = await full("s", "e1", keys, from);
    assert.ok(r);
    for (const [k, v] of Object.entries(r.texts)) got[k] = (got[k] ?? "") + v;
    from = r.next;
  } while (from && ++pages < 100);
  assert.deepEqual(Object.keys(got), keys);
  assert.equal(got.k69, "echo 69\necho end");
});
