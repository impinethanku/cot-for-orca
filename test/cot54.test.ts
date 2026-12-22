/** fix_54의 재현 시험. 저장소의 test/cot54.test.ts로 두고 돌린다. 합성 기록만 쓴다. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { botName, read } from "../src/thoughts.ts";

const dir = mkdtempSync(join(tmpdir(), "cot54-")), was = process.env.ORCA_USER_DATA_PATH;
after(() => {
  db?.close();
  if (was === undefined) delete process.env.ORCA_USER_DATA_PATH; else process.env.ORCA_USER_DATA_PATH = was;
  // 기록 파일은 5초 동안 열려 있다(records.ts의 IDLE_MS).
  setTimeout(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }), 5200).ref();
});

test("F1 저장 중이라 bot.json이 잠깐 비어 있으면 앞서 읽은 이름을 지킨다", async () => {
  const d = join(dir, "empty"); mkdirSync(d); writeFileSync(join(d, "bot.json"), '{"name":"봇"}');
  assert.equal(await botName(d), "봇");
  writeFileSync(join(d, "bot.json"), "");
  assert.equal(await botName(d), "봇");
  writeFileSync(join(d, "bot.json"), '{"name":"새 이름"}');
  assert.equal(await botName(d), "새 이름");
});

const T = 1e12;
let db: DatabaseSync | null = null;
/** 차례 줄, 끝난 도구 320개, 도는 도구, 그 뒤 4분에 온 봇 메일. read(300)에는 차례 줄이 들어가지 않는다. */
function longTurn(id: string, done: number | null) {
  process.env.ORCA_USER_DATA_PATH = dir;
  if (!db) {
    db = new DatabaseSync(join(dir, "agent-session-domain.db"));
    db.exec(`CREATE TABLE journal_chat_state (session_id TEXT PRIMARY KEY, workspace_id TEXT, epoch TEXT, last_sequence INTEGER);
      CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT);
      CREATE TABLE journal_items (session_id TEXT, epoch TEXT, item_id TEXT, sequence INTEGER, sequence_index INTEGER, ordinal INTEGER, hidden INTEGER, root INTEGER, kind TEXT, message_role TEXT, lifecycle_state TEXT, payload_json TEXT, turn_completed_at REAL, context_clear INTEGER NOT NULL DEFAULT 0)`);
  }
  let seq = 0;
  const row = (kind: string, role: string | null, state: string, body: object, at: number, end: number | null = null) =>
    db!.prepare("INSERT INTO journal_items VALUES (?, 'e1', ?, ?, 0, 0, 0, 1, ?, ?, ?, ?, ?, 0)").run(id, `${id}${++seq}`, seq, kind, role, state, JSON.stringify({ body, observedAt: at }), end);
  row("turn", null, done === null ? "running" : "completed", {}, T, done);
  for (let i = 0; i < 320; i++) row("tool-call", null, "completed", { name: "Bash", input: { command: `echo ${i}` } }, T + 1000 + i);
  row("tool-call", null, done === null ? "running" : "completed", { name: "Bash", input: { command: "sleep 999" } }, T + 5000);
  row("message", "user", "completed", { from: "bot", blocks: [{ type: "text", text: "mail" }] }, T + 240_000);
  db.prepare("INSERT INTO journal_chat_state VALUES (?, 'w', 'e1', ?)").run(id, seq);
  db.prepare("INSERT INTO agent_session_records VALUES (?, ?)").run(id, JSON.stringify({ provider: "claude", location: { executionHostId: "local" } }));
}
const lastWork = async (id: string) => { const c = (await read(id, 300))!; return { c, w: c.items.findLast((i) => i.kind === "work")! }; };

test("F2 차례 줄이 읽은 범위 밖이어도 도는 중에 온 메일은 시계를 닫지 않는다", async () => {
  longTurn("run", null);
  const { c, w } = await lastWork("run");
  assert.notEqual(c.since, undefined);
  assert.equal(w.ms, undefined);
});
test("F2 그 차례가 끝난 뒤 다시 읽으면 걸린 시간은 차례 끝까지", async () => {
  longTurn("end", T + 600_000);
  const { w } = await lastWork("end");
  assert.equal(w.at! + w.ms!, T + 600_000);
});
