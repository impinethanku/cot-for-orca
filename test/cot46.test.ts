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

test("ㄷ 잠깐 못 읽어도 앞서 읽은 이름을 지킨다(파일이 잠겨 있음)", async () => {
  const d = folder("busy", '{"name":"봇"}');
  assert.equal(await botName(d), "봇");
  const real = fs.realpath;
  fs.realpath = (async () => { throw Object.assign(new Error("busy"), { code: "EBUSY" }); }) as never; syncBuiltinESMExports();
  try { assert.equal(await botName(d), "봇"); } finally { fs.realpath = real; syncBuiltinESMExports(); }
});
test("ㄷ 잠깐 못 읽어도 앞서 읽은 이름을 지킨다(저장 중이라 반만 적힘)", async () => {
  const d = folder("half", '{"name":"봇"}');
  assert.equal(await botName(d), "봇");
  writeFileSync(join(d, "bot.json"), '{"na');
  assert.equal(await botName(d), "봇");
});
test("ㄷ 폴더에 닿지 않으면(끊긴 드라이브) 앞서 읽은 이름을 지킨다", async () => {
  const d = folder("gone", '{"name":"봇"}');
  assert.equal(await botName(d), "봇");
  renameSync(d, `${d}-away`);
  assert.equal(await botName(d), "봇");
});
// 아래는 고치기 전에도 통과한다. 고친 뒤에도 통과해야 한다.
test("ㄷ 이름이 정말 없어지거나 바뀌면 따라간다", async () => {
  const d = folder("real", '{"name":"봇"}');
  assert.equal(await botName(d), "봇");
  writeFileSync(join(d, "bot.json"), '{"name":"새 이름"}'); assert.equal(await botName(d), "새 이름");
  writeFileSync(join(d, "bot.json"), "{}"); assert.equal(await botName(d), "");
  writeFileSync(join(d, "bot.json"), '{"name":"봇"}'); assert.equal(await botName(d), "봇");
  rmSync(join(d, "bot.json")); assert.equal(await botName(d), "");
});

test("ㄹ 끝나지 않은 읽기가 있으면 다시 기다리지 않고, 나중에 읽히면 이름이 온다", async () => {
  let calls = 0, finish!: (name: string) => void;
  const slow = () => { calls++; return new Promise<string>((done) => { finish = done; }); };
  assert.equal(await botName("/cot46/hung", slow, 50), "");
  const start = performance.now();
  for (let i = 0; i < 3; i++) assert.equal(await botName("/cot46/hung", slow, 2000), "");
  assert.ok(performance.now() - start < 1000, `다시 기다림: ${Math.round(performance.now() - start)}ms`);
  assert.equal(calls, 1);
  finish("늦은 봇"); await new Promise((r) => setTimeout(r));
  assert.equal(await botName("/cot46/hung", async () => "늦은 봇", 50), "늦은 봇");
});

// ㅁ. 도는 도구 묶음의 걸린 시간.
const M = 60_000, T = 1e12, at = (r: object, m: number, done?: number) => ({ ...r, seen: T + m * M, ...(done !== undefined && { done: T + done * M }) }) as any;
const turn = (done?: number) => at({ item_id: "t", kind: "turn", lifecycle_state: done === undefined ? "running" : "completed" }, 0, done);
const tool = (id: string, state: string, m: number) => at({ item_id: id, kind: "tool-call", name: "Bash", command: `echo ${id}`, lifecycle_state: state }, m);
/** 차례가 도는 중에 온 글. typed=1은 사람이 보낸 글(목록에 보임), 0은 다른 봇의 메일(안 보임). */
const mail = (id: string, typed: number, m: number) => at({ item_id: id, kind: "message", message_role: "user", lifecycle_state: "completed", ask: id, typed }, m);
const run = (rows: any[]) => { const b = builder(); rows.forEach(b.push); const now = b.now(); return [b.out.map((i) => [i.kind, i.ms === undefined ? null : i.ms / M]), now]; };
for (const [who, typed] of [["사람이 보낸 글", 1], ["봇 메일", 0]] as const) {
  const ask = typed ? [["ask", null]] : [];
  test(`ㅁ 도구가 도는 중에 온 ${who}은 걸린 시간을 멈추지 않는다`, () => {
    assert.deepEqual(run([turn(), tool("1", "running", 1), mail("m", typed, 5)]), [[["work", null], ...ask], { since: T + M }]);
  });
  // 끝난 도구(completed)로 다시 읽어도 같은 시간이어야 한다.
  for (const state of ["running", "completed"]) test(`ㅁ ${who} 뒤에 새 도구가 시작되면 앞 묶음은 그때까지(${state})`, () => {
    assert.deepEqual(run([turn(), tool("1", state, 1), mail("m", typed, 5), tool("2", "running", 6)]), [[["work", 5], ...ask, ["work", null]], { since: T + 6 * M }]);
  });
  test(`ㅁ ${who} 뒤에 차례가 끝나면 끝까지`, () => {
    assert.deepEqual(run([turn(10), tool("1", "completed", 1), mail("m", typed, 5)]), [[["work", 9], ...ask], { idle: T + 10 * M }]);
  });
}
