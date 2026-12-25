/** 합성 기록으로 실제 워커를 돌려 본다. 실제 Orca 자료는 읽지 않는다. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import fsp from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import activate, { deactivate } from "../src/worker.ts";
import { orcaDir } from "../src/records.ts";
import { LONG } from "../src/thoughts.ts";

const dir = mkdtempSync(join(tmpdir(), "cot-orca-")), work = join(dir, "work"), was = process.env.ORCA_USER_DATA_PATH;
let j: DatabaseSync, p: DatabaseSync, now: unknown = null, seq = 0;
const handlers = new Map<string, (input: unknown, ctx: unknown) => Promise<any>>();
const ask = (name: string, input: object = {}, panel = "p1") => handlers.get(name)!(input, { panel: { id: panel } });
const doc = (key: string[], value: unknown, domain = "workspaceSession") => p.prepare("INSERT OR REPLACE INTO profile_state_document_parts VALUES (?, ?, ?)").run(domain, JSON.stringify(key), JSON.stringify(value));
const tab = (ws: string, id: string | null) => { doc(["tabGroups", ws], [{ id: "g", activeTabId: id }]); doc(["activeGroupIdByWorktree", ws], "g"); };
const chat = (id: string, ws: string, location: object = { executionHostId: "local", wslDistro: null }) => {
  j.prepare("INSERT OR REPLACE INTO journal_chat_state VALUES (?, ?, 'e1', 0)").run(id, ws);
  j.prepare("INSERT OR REPLACE INTO agent_session_records VALUES (?, ?)").run(id, JSON.stringify({ provider: "claude", conversationName: `채팅 ${id}`, launchDirectory: work, location }));
};
const row = (id: string, item: string, kind: string, body: object, o: { epoch?: string; hidden?: number; role?: string; state?: string } = {}) => {
  j.prepare("INSERT INTO journal_items VALUES (?, ?, ?, ?, 0, 0, ?, 1, ?, ?, ?, ?, NULL, 0)").run(id, o.epoch ?? "e1", item, ++seq, o.hidden ?? 0, kind, o.role ?? null, o.state ?? "completed", JSON.stringify({ body }));
  j.prepare("UPDATE journal_chat_state SET last_sequence = ? WHERE session_id = ?").run(seq, id);
};
const think = (id: string, item: string, text: string) => row(id, item, "message", { blocks: [{ type: "text", text }] }, { role: "reasoning" });
const said = (id: string, item: string, text: string) => row(id, item, "message", { typedBy: "me", blocks: [{ type: "text", text }] }, { role: "user" });
const tool = (id: string, item: string, input: object, o = {}) => row(id, item, "tool-call", { name: "Bash", input }, o);
async function save(panel: string, start: object) {
  let out = "", r = await ask("export", start, panel), part = 0;
  while (r) { out += r.text; if (!r.more) break; r = await ask("export", { token: r.token, part: ++part }, panel); }
  return out;
}

const realFetch = globalThis.fetch;
before(() => {
  // 시험이 진짜 GitHub에 묻지 않게 한다. 워커는 시작할 때의 fetch를 쓴다.
  globalThis.fetch = (async () => new Response('{"statusVersion":1,"repos":{"impinethanku/cot-for-orca":{"state":"listed","ref":"refs/tags/impinethanku/cot-for-orca/99.0.0"}}}')) as typeof fetch;
  process.env.ORCA_USER_DATA_PATH = dir;
  mkdirSync(join(dir, "profiles", "dev"), { recursive: true }); mkdirSync(work);
  writeFileSync(join(dir, "orca-profile-index.json"), JSON.stringify({ activeProfileId: "dev" }));
  p = new DatabaseSync(join(dir, "profiles", "dev", "profile-state.db")); p.exec("CREATE TABLE profile_state_document_parts (domain TEXT, part_key TEXT, payload TEXT, PRIMARY KEY(domain, part_key))");
  j = new DatabaseSync(join(dir, "agent-session-domain.db"));
  j.exec(`CREATE TABLE journal_chat_state (session_id TEXT PRIMARY KEY, workspace_id TEXT, epoch TEXT, last_sequence INTEGER);
    CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT); CREATE TABLE agent_session_tabs (tab_id TEXT PRIMARY KEY, session_id TEXT, position INTEGER);
    CREATE TABLE journal_items (session_id TEXT, epoch TEXT, item_id TEXT, sequence INTEGER, sequence_index INTEGER, ordinal INTEGER, hidden INTEGER, root INTEGER, kind TEXT, message_role TEXT, lifecycle_state TEXT, payload_json TEXT, turn_completed_at REAL, context_clear INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(session_id, epoch, item_id))`);
  chat("a", "folder:a"); tab("folder:a", "structured-agent-session-a"); think("a", "1", "A 채팅 생각."); doc(["activeWorktreeId"], "folder:a");
  activate({ host: { call: async () => { if (now instanceof Error) throw now; return now; } }, panels: { handle: (n: string, h: any) => { handlers.set(n, h); } }, commands: { register: (n: string, h: any) => { handlers.set(`command:${n}`, h); } }, log: () => {} } as any);
});
after(() => { deactivate(); globalThis.fetch = realFetch; j.close(); p.close(); if (was === undefined) delete process.env.ORCA_USER_DATA_PATH; else process.env.ORCA_USER_DATA_PATH = was; setTimeout(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }), 5200).ref(); });

test("프로필 폴더는 Orca가 알려 준 곳", () => assert.equal(orcaDir(), dir));
test("아직 안 적힌 작업 공간에서는 다른 채팅을 안 보임", async () => {
  now = { workspaceId: "folder:a" }; assert.equal((await ask("read")).chat.id, "a");
  now = { workspaceId: "folder:b" }; assert.deepEqual(await ask("read"), { why: "loading" });
  assert.equal(await ask("full", { id: "a", epoch: "e1", items: ["1"] }), null);
  now = null; assert.deepEqual(await ask("read"), { why: "none" });
  now = { workspaceId: undefined }; assert.deepEqual(await ask("read"), { why: "remote" });
  now = { workspaceId: "identity:wt2:ssh-1:zz" }; assert.deepEqual(await ask("read"), { why: "remote" });
  now = new Error("host gone"); await assert.rejects(ask("read")); now = { workspaceId: "folder:a" };
});
test("다른 컴퓨터의 작업 공간을 보고 있으면 기다리지 않고 알림", async () => {
  doc(["activeWorkspaceExecutionHostId"], "runtime:r1"); doc(["activeWorkspaceKey"], "folder:far");
  now = { workspaceId: "folder:far" }; assert.deepEqual(await ask("read"), { why: "remote" });
  now = { workspaceId: "identity:wt2:local:far" }; assert.deepEqual(await ask("read"), { why: "remote" });
  // 저장소 워크트리는 화면 배치에 worktree:를 붙여 적고, 플러그인에는 붙이지 않고 알려 준다.
  doc(["activeWorkspaceKey"], "worktree:repo1::/srv/app");
  now = { workspaceId: "repo1::/srv/app" }; assert.deepEqual(await ask("read"), { why: "remote" });
  now = { workspaceId: "repo1::/srv/other" }; assert.deepEqual(await ask("read"), { why: "loading" });
  doc(["activeWorkspaceKey"], "folder:far");
  // 방금 만든 이 컴퓨터의 작업 공간은 아직 안 적혔을 뿐이다.
  now = { workspaceId: "folder:new" }; assert.deepEqual(await ask("read"), { why: "loading" });
  now = { workspaceId: "folder:a" }; assert.equal((await ask("read")).chat.id, "a");
  doc(["activeWorkspaceExecutionHostId"], "local"); now = { workspaceId: "folder:far" }; assert.deepEqual(await ask("read"), { why: "loading" });
  now = { workspaceId: "folder:a" };
});
test("탭이 가리키는 채팅의 작업 공간이 다르면 안 보임", async () => {
  tab("folder:c", "structured-agent-session-a"); now = { workspaceId: "folder:c" }; assert.deepEqual(await ask("read"), { why: "loading" });
});
test("같은 작업 공간의 다른 탭으로 가면 보던 채팅, 새 채팅이면 빈 화면", async () => {
  now = { workspaceId: "folder:a" }; await ask("read"); tab("folder:a", "terminal-1"); assert.equal((await ask("read")).chat.id, "a");
  tab("folder:a", "structured-agent-session-new"); assert.deepEqual(await ask("read"), { why: "empty" });
  tab("folder:d", "terminal-2"); now = { workspaceId: "folder:d" }; assert.deepEqual(await ask("read"), { why: "none" });
  tab("folder:a", "structured-agent-session-a"); now = { workspaceId: "folder:a" };
});
test("worktree는 Orca의 새 이름을 파일의 이름으로 바꿔 찾음", async () => {
  chat("w", "repo::C:/x"); think("w", "1", "W."); tab("repo::C:/x", "structured-agent-session-w"); doc(["local|repo::C:/x"], ["wt2:local:i1"], "worktreeIdentityAliases");
  now = { workspaceId: "identity:wt2:local:i1" }; assert.equal((await ask("read")).chat.id, "w"); now = { workspaceId: "identity:wt2:local:i2" }; assert.deepEqual(await ask("read"), { why: "loading" });
});
test("옛 기록과 숨긴 줄, 다른 패널의 채팅은 안 줌", async () => {
  chat("f", "folder:f"); tab("folder:f", "structured-agent-session-f");
  tool("f", "x", { command: "OLD FIXTURE" }, { epoch: "e0" }); tool("f", "x", { command: `NOW\n${"y".repeat(400)}` }); tool("f", "h", { command: "HIDDEN FIXTURE" }, { hidden: 1 }); think("f", "t", "생각.");
  now = { workspaceId: "folder:f" }; const c = (await ask("read")).chat;
  assert.deepEqual(await ask("full", { id: "f", epoch: "e1", items: ["x", "h", "t"] }), { texts: { x: `NOW\n${"y".repeat(400)}` } });
  assert.equal(await ask("full", { id: "f", epoch: "e0", items: ["x"] }), null); assert.equal(await ask("full", { id: "f", epoch: "e1", items: ["x"] }, "p2"), null);
  assert.ok(!JSON.stringify(c).includes("FIXTURE"));
});
test("여러 줄 명령은 복사할 때 줄바꿈이 있는 원문을 받음", async () => {
  chat("ml", "folder:ml"); tab("folder:ml", "structured-agent-session-ml"); tool("ml", "c", { command: "python x.py # note\nrm -rf build" });
  now = { workspaceId: "folder:ml" }; const [part] = (await ask("read")).chat.items[0].parts;
  assert.deepEqual([part.text, part.cut], ["python x.py # note rm -rf build", "c"]);
  assert.deepEqual(await ask("full", { id: "ml", epoch: "e1", items: ["c"] }), { texts: { c: "python x.py # note\nrm -rf build" } });
  now = { workspaceId: "folder:a" };
});
test("내보내기는 원문 전체이고 두 채팅이 안 섞임", async () => {
  j.exec("BEGIN");
  for (const id of ["m", "n"]) {
    chat(id, `folder:${id}`); tab(`folder:${id}`, `structured-agent-session-${id}`);
    for (let i = 0; i < 450; i++) think(id, `t${i}`, `${id}${i}:${id.repeat(1200)}.`);
    said(id, "q", `${"질문 ".repeat(300)}\n둘째 줄 END`); tool(id, "c", { command: `echo 1\n${"z".repeat(900)} CMDEND` }); for (let i = 0; i < 40; i++) tool(id, `k${i}`, { description: `일 ${i}` }); think(id, "z", "😀끝.");
  }
  j.exec("COMMIT");
  now = { workspaceId: "folder:m" }; const m = (await ask("read", {}, "pm")).chat, a0 = await ask("export", { id: "m", epoch: m.epoch, when: "now" }, "pm"); now = { workspaceId: "folder:n" }; const n = (await ask("read", {}, "pn")).chat;
  // 시작한 저장은 채팅을 옮겨도 끝까지 간다.
  const b0 = await ask("export", { id: "n", epoch: n.epoch, when: "now" }, "pn");
  assert.equal(await ask("export", { token: a0.token, part: 1 }, "pn"), null);
  let a = a0, text = a0.text; for (let i = 1; a.more; i++) { a = await ask("export", { token: a0.token, part: i }, "pm"); text += a.text; }
  assert.ok(b0.more && !text.includes("nnnn")); for (let i = 0; i < 450; i++) assert.equal(text.split(`m${i}:`).length, 2);
  for (const x of ["둘째 줄 END", "CMDEND", "일 0", "일 39", "😀끝."]) assert.ok(text.includes(x), x);
  assert.equal(await ask("export", { token: b0.token, part: 5 }, "pn"), null, "순서가 틀리면 멈춤"); assert.equal(await ask("export", { token: b0.token, part: 1 }, "pn"), null);
  assert.ok((await save("pn", { id: "n", epoch: "e1", when: "now" })).endsWith("😀끝.\n\n")); assert.equal(await ask("export", { id: "n", epoch: "e0", when: "now" }, "pn"), null);
});
test("긴 채팅도 한 번에 1MiB를 안 넘고, 긴 답변 중에도 상태를 앎", async () => {
  chat("l", "folder:l"); tab("folder:l", "structured-agent-session-l"); row("l", "turn", "turn", {}, { state: "running" });
  j.exec("BEGIN"); for (let i = 0; i < 2500; i++) think("l", `t${i}`, `${i} ${"가나다 ".repeat(200)}`); j.exec("COMMIT");
  now = { workspaceId: "folder:l" }; const c = (await ask("read", { limit: 4000 })).chat;
  assert.ok(Buffer.byteLength(JSON.stringify(c)) < 1_000_000); assert.deepEqual([c.capped, c.more, c.state], [true, false, "thinking"]); assert.ok(c.items.at(-1).text.startsWith("2499 "));
  assert.deepEqual(await ask("read", { id: "l", rev: c.rev, limit: 4000 }), { same: true });
});
/** Orca가 패널 답을 재는 법(1MiB, plugin-panel-bridge-protocol.ts)보다 늘 크게 나오는 값으로 잰다. */
const fits = (v: unknown) => { const n = Buffer.byteLength(JSON.stringify(v)); assert.ok(n <= 1_000_000, `${n}바이트`); return v as any; };
async function whole(at: object, items: string[]) {
  const out: Record<string, string> = {}; let from: object | undefined, calls = 0;
  do { const r = fits(await ask("full", { ...at, items, ...(from && { from }) })); calls++; for (const [k, v] of Object.entries(r.texts)) out[k] = (out[k] ?? "") + v; from = r.next; } while (from);
  return { out, calls };
}
test("아주 긴 생각 하나, 질문 하나도 한도 안에서 나눠 줌", async () => {
  chat("big", "folder:big"); tab("folder:big", "structured-agent-session-big"); now = { workspaceId: "folder:big" };
  const thought = "긴 생각 문장. ".repeat(120_000), asked = `${"가\"😀\n".repeat(220_000)}끝`;
  think("big", "t0", "앞 생각."); think("big", "t", thought);
  let c = fits(await ask("read")).chat; assert.deepEqual([c.items.at(-1).cut, c.items.at(-1).text.length <= LONG], [true, true]);
  said("big", "q", asked); c = fits(await ask("read")).chat; assert.equal(c.items.at(-1).cut, true);
  const { out, calls } = await whole({ id: "big", epoch: "e1" }, ["q"]); assert.ok(calls > 1); assert.equal(out.q, asked);
  assert.ok((await save("p1", { id: "big", epoch: "e1", when: "now" })).includes(thought.trim()), "내보내기는 전체");
  assert.equal(await ask("full", { id: "big", epoch: "e1", items: ["q"], from: { item: "q", at: 10, of: 5 } }), null, "받는 중에 글이 바뀌면 멈춤");
});
test("명령 30개 묶음의 합계도 한도 안에서 나눠 줌", async () => {
  chat("sum", "folder:sum"); tab("folder:sum", "structured-agent-session-sum"); now = { workspaceId: "folder:sum" };
  const cmd = (i: number) => `${i} ${"x".repeat(40_000)} END${i}`; for (let i = 0; i < 30; i++) tool("sum", `c${i}`, { command: cmd(i) });
  const keys = fits(await ask("read")).chat.items[0].parts.map((p: any) => p.cut); assert.equal(keys.length, 30);
  const { out, calls } = await whole({ id: "sum", epoch: "e1" }, keys); assert.equal(calls, 2); for (let i = 0; i < 30; i++) assert.equal(out[`c${i}`], cmd(i));
});
test("긴 경로가 몰려도 한도 안", async () => {
  chat("path", "folder:path"); tab("folder:path", "structured-agent-session-path"); now = { workspaceId: "folder:path" };
  j.exec("BEGIN"); for (let i = 0; i < 1500; i++) { think("path", `t${i}`, "."); row("path", `r${i}`, "tool-call", { name: "Read", input: { file_path: `C:/${"가".repeat(900)}/${i}.md` } }); } j.exec("COMMIT");
  const c = fits(await ask("read", { limit: 4000 })).chat; assert.deepEqual([c.capped, c.items.at(-1).parts[0].text], [true, "1499.md"]);
});
test("작업 공간을 확인하지 못하면 앞 채팅을 더 안 주고, 확인되면 다시 줌", async () => {
  const f = join(work, "a.md"), at = { id: "v2", epoch: "e1" }; writeFileSync(f, "첫 줄");
  chat("v2", "folder:v2"); tab("folder:v2", "structured-agent-session-v2"); tool("v2", "c", { command: "z".repeat(40_000) }); row("v2", "r", "tool-call", { name: "Read", input: { file_path: f } });
  now = { workspaceId: "folder:v2" }; const c = (await ask("read")).chat; assert.equal((await ask("full", { ...at, items: ["c"] })).texts.c.length, 40_000); assert.equal(await ask("text", { ...at, path: f }), "첫 줄");
  now = new Error("host gone"); await assert.rejects(ask("read", { id: "v2", rev: c.rev, limit: 300 }));
  assert.equal(await ask("full", { ...at, items: ["c"] }), null); assert.equal(await ask("text", { ...at, path: f }), null); assert.equal(await ask("open", { ...at, path: f }), "refused"); assert.equal(await ask("export", { ...at, when: "now" }), null);
  now = { workspaceId: "folder:v2" }; assert.equal((await ask("read", { id: "v2", rev: c.rev, limit: 300 })).chat.id, "v2", "바뀐 게 없어도 전체를 다시 줌");
  assert.equal((await ask("full", { ...at, items: ["c"] })).texts.c.length, 40_000); assert.deepEqual(await ask("read", { id: "v2", rev: c.rev, limit: 300 }), { same: true });
});
test("짧은 일이 많은 긴 채팅은 4000줄까지 싣고, 마지막 생각의 시각을 앎", async () => {
  chat("tl", "folder:tl"); tab("folder:tl", "structured-agent-session-tl"); now = { workspaceId: "folder:tl" };
  j.exec("BEGIN"); for (let i = 0; i < 3600; i++) i % 9 ? tool("tl", `c${i}`, { command: `node case.mjs ${i} ${"x".repeat(80)}` }) : think("tl", `t${i}`, `${i} 생각 문장 하나.`); j.exec("COMMIT");
  j.prepare("UPDATE journal_items SET payload_json = json_set(payload_json, '$.observedAt', 1234567) WHERE item_id = 't3591'").run();
  const c = fits(await ask("read", { limit: 4000 })).chat; assert.deepEqual([c.capped, c.more, c.items[0].id, c.since], [false, false, "t0", 1234567]);
});
test("/clear 앞의 생각은 설정을 켰을 때만", async () => {
  chat("cl", "folder:cl"); tab("folder:cl", "structured-agent-session-cl"); now = { workspaceId: "folder:cl" }; const at = { id: "cl", epoch: "e1", locale: "ko" }, texts = (r: any) => r.chat.items.map((i: any) => i.text);
  const clear = (n: number) => { row("cl", `clear${n}`, "status", { kind: "status" }); j.prepare("UPDATE journal_items SET context_clear = 1 WHERE session_id = 'cl' AND item_id = ?").run(`clear${n}`); };
  think("cl", "a", "비우기 전 생각."); const first = (await ask("read", {}, "pc")).chat; assert.equal(first.floor, 0); clear(1);
  const r = (await ask("read", { id: "cl", rev: first.rev }, "pc")).chat; assert.deepEqual([r.items, r.state, r.floor > 0, r.more], [[], "done", true, false]);
  think("cl", "b", "첫 비움 뒤 생각."); clear(2); think("cl", "c", "마지막 생각."); assert.deepEqual(texts(await ask("read", {}, "pc")), ["마지막 생각."]);
  assert.equal((await ask("find", { ...at, query: "생각" }, "pc")).total, 1); const out = await save("pc", { ...at, when: "x" }); assert.ok(out.includes("마지막") && !out.includes("비움 뒤"));
  const cur = (await ask("read", {}, "pc")).chat, all = (await ask("read", { id: "cl", rev: cur.rev, keep: true }, "pc")).chat; assert.deepEqual([all.items.length, all.floor], [3, 0]);
  assert.deepEqual(await ask("read", { id: "cl", rev: all.rev, keep: true }, "pc"), { same: true }); assert.equal((await ask("find", { ...at, query: "생각", keep: true }, "pc")).total, 3); assert.ok((await save("pc", { ...at, when: "x", keep: true })).includes("비우기 전"));
});
test("/clear 앞의 것은 번호를 알아도 안 줌", async () => {
  const at = { id: "cl", epoch: "e1", items: ["old-tool"] }; now = { workspaceId: "folder:cl" };
  tool("cl", "old-tool", { command: "BEFORE CLEAR" }); await ask("read", {}, "pc"); assert.equal((await ask("full", at, "pc")).texts["old-tool"], "BEFORE CLEAR");
  row("cl", "clear3", "status", { kind: "status" }); j.prepare("UPDATE journal_items SET context_clear = 1 WHERE session_id = 'cl' AND item_id = 'clear3'").run();
  assert.deepEqual(await ask("full", at, "pc"), { texts: {} }, "비운 바로 뒤"); await ask("read", {}, "pc"); assert.deepEqual(await ask("full", at, "pc"), { texts: {} });
  await ask("read", { keep: true }, "pc"); assert.equal((await ask("full", at, "pc")).texts["old-tool"], "BEFORE CLEAR", "남겨 두는 설정이면 줌");
});
test("칸이 여럿인데 앞 칸을 모르면 다른 채팅을 안 보임", async () => {
  for (const id of ["g1", "g2"]) { chat(id, "folder:g"); think(id, "t", `${id} 생각.`); }
  const name = (id: string) => `structured-agent-session-${id}`, group = (v: unknown) => doc(["activeGroupIdByWorktree", "folder:g"], v), shown = async () => { const r = await ask("read", {}, "pg"); return r.chat?.id ?? r.why; };
  doc(["tabGroups", "folder:g"], [{ id: "l", activeTabId: name("g1") }, { id: "r", activeTabId: name("g2") }]); now = { workspaceId: "folder:g" };
  group("gone"); assert.equal(await shown(), "loading"); doc(["activeTabIdByWorktree", "folder:g"], name("g2")); assert.equal(await shown(), "g2");
  doc(["tabGroups", "folder:g"], [{ id: "l", activeTabId: name("g1") }]); assert.equal(await shown(), "g2", "칸이 하나라도 이름이 다르면 탭을 따름"); doc(["activeTabIdByWorktree", "folder:g"], null); assert.equal(await shown(), "loading");
  doc(["tabGroups", "folder:g"], [{ id: "l", activeTabId: name("g1") }, { id: "r", activeTabId: name("g2") }]); group("l"); assert.equal(await shown(), "g1"); group("r"); assert.equal(await shown(), "g2");
});
test("채팅을 옮기면 다음 확인 전에도 앞 채팅을 안 줌", async () => {
  const f = join(work, "only-x.md"), pic = join(work, "only-x.png"), png = Buffer.alloc(40); writeFileSync(f, "X FILE"); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(2, 16); png.writeUInt32BE(2, 20); writeFileSync(pic, png);
  for (const id of ["x", "y"]) { chat(id, `folder:${id}`); tab(`folder:${id}`, `structured-agent-session-${id}`); tool(id, "c", { command: `${id} command` }); }
  for (const [i, p] of [f, pic].entries()) row("x", `r${i}`, "tool-call", { name: "Read", input: { file_path: p } });
  const at = { id: "x", epoch: "e1", locale: "en" }, all = async () => [await ask("full", { ...at, items: ["c"] }, "px"), await ask("text", { ...at, path: f }, "px"), await ask("image", { ...at, path: pic, part: 0 }, "px"), await ask("find", { ...at, query: "command" }, "px"), await ask("export", { ...at, when: "now" }, "px")];
  now = { workspaceId: "folder:x" }; await ask("read", {}, "px"); assert.ok((await all()).every(Boolean));
  now = { workspaceId: "folder:y" }; assert.deepEqual(await all(), [null, null, null, null, null]); assert.equal(await ask("open", { ...at, path: f }, "px"), "refused");
  now = { workspaceId: "folder:x" }; assert.ok((await all()).every(Boolean), "돌아오면 다시 줌");
  tab("folder:x", "structured-agent-session-none"); assert.deepEqual(await all(), [null, null, null, null, null], "같은 작업 공간의 새 채팅"); tab("folder:x", "structured-agent-session-x");
  const slow = ask("full", { ...at, items: ["c"] }, "px"); now = { workspaceId: "folder:y" }; assert.equal(await slow, null, "읽는 사이에 옮김");
  now = { workspaceId: "folder:x" }; const late = ask("read", {}, "px"); now = { workspaceId: "folder:y" }; assert.deepEqual(await late, { why: "loading" }, "늦게 온 앞 채팅은 안 보냄"); assert.equal((await ask("read", {}, "px")).chat.id, "y");
});
test("빈 목록으로 원문을 물으면 지금 채팅일 때만 답하고, 옮긴 뒤에는 null", async () => {
  // 패널은 받는 중에 null이 오면 이것으로 채팅을 옮겼는지(받던 글을 버림) 글만 바뀌었는지(다 받은 글은 둠) 가린다.
  for (const id of ["s1", "s2"]) { chat(id, `folder:${id}`); tab(`folder:${id}`, `structured-agent-session-${id}`); tool(id, "c", { command: `${id} command` }); }
  const at = { id: "s1", epoch: "e1" };
  now = { workspaceId: "folder:s1" }; await ask("read", {}, "ps");
  assert.deepEqual(await ask("full", { ...at, items: [] }, "ps"), { texts: {} });
  now = { workspaceId: "folder:s2" }; assert.equal(await ask("full", { ...at, items: [] }, "ps"), null);
});
test("기록 파일이 아직 없으면 기다리고, 생기면 읽음", async () => {
  const list = join(dir, "orca-profile-index.json"); now = { workspaceId: "folder:a" };
  writeFileSync(list, JSON.stringify({ activeProfileId: "fresh" })); assert.deepEqual(await ask("read"), { why: "loading" });
  const real = Date.now; Date.now = () => real() + 31_000; try { assert.deepEqual(await ask("read"), { why: "format" }, "오래 없으면 알림"); } finally { Date.now = real; }
  writeFileSync(list, JSON.stringify({ activeProfileId: "dev" })); assert.equal((await ask("read")).chat.id, "a");
});
test("버전 정보는 manifest와 같음", async () => {
  const a = await ask("about"); assert.equal(a.plugin, JSON.parse(readFileSync(new URL("../orca-plugin.json", import.meta.url), "utf8")).version); assert.deepEqual(Object.keys(a), ["plugin", "os", "node"]);
});
test("찾기는 이 채팅의 지금 기록 전체에서", async () => {
  chat("s", "folder:s"); tab("folder:s", "structured-agent-session-s"); now = { workspaceId: "folder:s" }; const at = { id: "s", epoch: "e1", locale: "en" };
  think("s", "old", "바늘이 옛 기록에 있다."); j.prepare("UPDATE journal_items SET epoch = 'e0' WHERE session_id = 's'").run();
  j.exec("BEGIN"); think("s", "t0", "첫 문장은 그냥 평범하게 길게 적어 두고 혼자 한 줄을 차지한다. **Needle** is in the second sentence here."); for (let i = 0; i < 4500; i++) think("s", `f${i}`, `${i} filler text.`);
  said("s", "q", `${"앞말 ".repeat(200)}NEEDLE 질문`); tool("s", "c", { command: `echo ${"x".repeat(500)} needle-in-command` }); tool("s", "h", { command: "needle hidden" }, { hidden: 1 }); j.exec("COMMIT");
  assert.equal(await ask("find", { ...at, query: "needle" }, "ps"), null, "안 보여 준 패널은 못 찾음"); await ask("read", {}, "ps");
  const r = fits(await ask("find", { ...at, query: "  needle " }, "ps")); assert.equal(r.total, 3); assert.deepEqual(r.hits.map((h: any) => [h.key, h.kind]), [["c", "work"], ["q", "ask"], ["t0#1", "thought"]]);
  assert.deepEqual((await ask("find", { ...at, query: "needle", tools: false }, "ps")).hits.map((h: any) => h.kind), ["ask", "thought"], "도구 사용을 끄면 빼고 찾음");
  for (const h of r.hits) { assert.equal(h.text.slice(h.at, h.at + 6).toLowerCase(), "needle"); assert.ok(h.text.length < 250); }
  const many = fits(await ask("find", { ...at, query: "filler" }, "ps")); assert.deepEqual([many.total, many.hits.length, many.hits[0].key], [4500, 200, "f4499#0"]);
  assert.deepEqual(await ask("find", { ...at, query: "바늘" }, "ps"), { hits: [], total: 0 }); assert.deepEqual(await ask("find", { ...at, query: " " }, "ps"), { hits: [], total: 0 });
  const [a, b] = await Promise.all([ask("find", { ...at, query: "filler" }, "ps"), ask("find", { ...at, query: "needle" }, "ps")]); assert.equal(a, null, "새로 찾으면 앞의 찾기는 그만둠"); assert.equal(b.total, 3);
  now = new Error("host gone"); await assert.rejects(ask("read", {}, "ps")); assert.equal(await ask("find", { ...at, query: "needle" }, "ps"), null); now = { workspaceId: "folder:s" };
});
test("보낸 사진은 그 글에 달리고, 적힌 곳이 없으면 끝에 붙음", async () => {
  const pic = join(work, "shot.png"), two = join(work, "two.png"), other = join(work, "nope.png"), png = Buffer.alloc(40); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(2, 16); png.writeUInt32BE(2, 20); for (const f of [pic, two, other]) writeFileSync(f, png);
  const send = (id: string, item: string, text: string | null, paths: string[], typed = true) => row(id, item, "message", { ...(typed && { typedBy: "me" }), blocks: [...(text === null ? [] : [{ type: "text", text }]), ...paths.map((path) => ({ type: "image-ref", path }))] }, { role: "user" });
  chat("im", "folder:im"); tab("folder:im", "structured-agent-session-im"); send("im", "a", "[Image #1] 왜 끊겨", [pic, two]); send("im", "b", null, [pic]); send("im", "c", "시킨 일", [other], false); think("im", "d", "생각.");
  now = { workspaceId: "folder:im" }; const c = (await ask("read")).chat, at = { id: "im", epoch: "e1" };
  assert.deepEqual(c.items.filter((i: any) => i.kind === "ask").map((i: any) => [i.text, i.parts.map((p: any) => p.file)]), [["[Image #1] 왜 끊겨 [Image #2]", [pic, two]], ["[Image #1]", [pic]]]);
  assert.ok((await ask("image", { ...at, path: pic, part: 0 })).data); assert.equal(await ask("image", { ...at, path: other, part: 0 }), null, "사람이 보내지 않은 글의 사진은 안 줌");
  assert.equal((await ask("full", { ...at, items: ["a"] })).texts.a, "[Image #1] 왜 끊겨 [Image #2]");
  chat("im2", "folder:im2", { executionHostId: "ssh-1", wslDistro: null }); tab("folder:im2", "structured-agent-session-im2"); send("im2", "a", "[Image #1] x", [pic]); now = { workspaceId: "folder:im2" }; assert.ok(!JSON.stringify((await ask("read")).chat).includes('"file"'));
});
test("미리보기와 열기는 지금 채팅에 나온 파일만", async () => {
  const put = (n: string, b: string) => { const f = join(work, n); writeFileSync(f, b); return f; };
  const ok = put("a.md", "첫 줄"), other = put("b.md", "다른 글"), config = put("config.json", '{"apiKey":"FIXTURE-0000000000"}'), leak = put("c.ts", 'const token = "FIXTURE-0000000000";');
  chat("v", "folder:v"); tab("folder:v", "structured-agent-session-v"); for (const [i, f] of [ok, config, leak].entries()) row("v", `r${i}`, "tool-call", { name: "Read", input: { file_path: f } });
  now = { workspaceId: "folder:v" }; await ask("read"); const at = { id: "v", epoch: "e1" };
  assert.equal(await ask("text", { ...at, path: ok }), "첫 줄");
  for (const path of [other, config, leak]) assert.equal(await ask("text", { ...at, path }), null, path);
  assert.equal(await ask("text", { id: "a", epoch: "e1", path: ok }), null); assert.equal(await ask("open", { ...at, path: other }), "refused"); assert.equal(await ask("image", { ...at, path: other, part: 0 }), null);
  chat("r", "folder:r", { executionHostId: "ssh-1", wslDistro: null }); tab("folder:r", "structured-agent-session-r"); row("r", "r", "tool-call", { name: "Read", input: { file_path: ok } });
  now = { workspaceId: "folder:r" }; assert.ok(!JSON.stringify((await ask("read")).chat).includes('"file"')); assert.equal(await ask("text", { id: "r", epoch: "e1", path: ok }), null);
});
test("링크는 실제 파일 이름으로 판단", async (c) => {
  const target = join(work, "secret.env"), link = join(work, "notes.md"); writeFileSync(target, "A=1");
  try { symlinkSync(target, link); } catch { return c.skip("링크를 만들 권한이 없음"); }
  row("v", "ln", "tool-call", { name: "Read", input: { file_path: link } }); now = { workspaceId: "folder:v" }; await ask("read"); assert.equal(await ask("text", { id: "v", epoch: "e1", path: link }), null);
});

test("bot.json은 이 컴퓨터의 작은 보통 파일만 읽음", async (c) => {
  const bot = async (id: string, folder: string, location: object = { executionHostId: "local", wslDistro: null }) => {
    j.prepare("INSERT OR REPLACE INTO journal_chat_state VALUES (?, ?, 'e1', 0)").run(id, `folder:${id}`);
    j.prepare("INSERT OR REPLACE INTO agent_session_records VALUES (?, ?)").run(id, JSON.stringify({ provider: "agent", launchDirectory: folder, location }));
    tab(`folder:${id}`, `structured-agent-session-${id}`); think(id, "1", "생각."); now = { workspaceId: `folder:${id}` };
    return (await ask("read")).chat.bot;
  };
  const folder = (n: string, body?: string) => { const d = join(dir, n); mkdirSync(d); if (body !== undefined) writeFileSync(join(d, "bot.json"), body); return d; };
  assert.equal(await bot("b1", folder("bot-ok", '{"name":"리뷰 봇"}')), "리뷰 봇");
  assert.equal(await bot("b2", folder("bot-none")), "agent");
  assert.equal(await bot("b3", folder("bot-bad", "{")), "agent");
  assert.equal(await bot("b4", folder("bot-big", JSON.stringify({ name: "큰 봇", pad: "x".repeat(70 * 1024) }))), "agent");
  // 다른 컴퓨터나 WSL의 채팅은 이 컴퓨터에 같은 경로가 있어도 읽지 않는다.
  const same = folder("bot-far", '{"name":"이 컴퓨터의 봇"}');
  assert.equal(await bot("b5", same, { executionHostId: "ssh-1", wslDistro: null }), "agent");
  assert.equal(await bot("b6", same, { executionHostId: "local", wslDistro: "Ubuntu" }), "agent");
  if (process.platform === "win32") assert.equal(await bot("b7", "\\\\server\\share\\bot"), "agent");
  else {
    // 이름 붙은 파이프는 읽으면 워커가 멈춘다. 장치를 가리키는 링크도 보통 파일이 아니다.
    const fifo = folder("bot-fifo"); try { execFileSync("mkfifo", [join(fifo, "bot.json")]); } catch { return c.skip("mkfifo가 없음"); }
    assert.equal(await bot("b8", fifo), "agent");
    const dev = folder("bot-dev"); symlinkSync("/dev/zero", join(dev, "bot.json"));
    assert.equal(await bot("b9", dev), "agent");
  }
  now = { workspaceId: "folder:a" };
});

test("bot.json을 늦게 읽으면 새 기록이 없어도 다음 확인에서 진짜 이름을 줌", async () => {
  const d = join(dir, "bot-slow"), id = "bs"; mkdirSync(d); writeFileSync(join(d, "bot.json"), '{"name":"리뷰 봇"}');
  // 느린 폴더 대신 처음 한 번만 bot.json의 실제 위치를 늦게 알려 준다.
  const realpath = fsp.realpath; let n = 0;
  fsp.realpath = (async (f: any, ...a: any[]) => { if (String(f) === join(d, "bot.json") && n++ === 0) await new Promise((r) => setTimeout(r, 600)); return (realpath as any)(f, ...a); }) as any;
  syncBuiltinESMExports();
  try {
    j.prepare("INSERT OR REPLACE INTO journal_chat_state VALUES (?, ?, 'e1', 0)").run(id, `folder:${id}`);
    j.prepare("INSERT OR REPLACE INTO agent_session_records VALUES (?, ?)").run(id, JSON.stringify({ provider: "agent", launchDirectory: d, location: { executionHostId: "local", wslDistro: null } }));
    tab(`folder:${id}`, `structured-agent-session-${id}`); think(id, "1", "생각."); now = { workspaceId: `folder:${id}` };
    const start = performance.now(), c = (await ask("read")).chat;
    assert.ok(performance.now() - start < 600, "확인은 bot.json을 기다리지 않음"); assert.equal(c.bot, "agent");
    await new Promise((r) => setTimeout(r, 1000));
    const r = await ask("read", { id, rev: c.rev }); assert.equal(r.chat?.bot, "리뷰 봇");
    // 이름이 그대로면 다시 바뀐 게 없다.
    assert.deepEqual(await ask("read", { id, rev: r.chat.rev }), { same: true });
  } finally { fsp.realpath = realpath; syncBuiltinESMExports(); now = { workspaceId: "folder:a" }; }
});

test("표시줄 버튼은 누른 그 판의 키만 고름", async () => {
  const { ownKey } = await import("../src/openpanel.ts");
  const p = (pluginKey: string, status: string, isDev: boolean, panel = "thoughts") => ({ pluginKey, status, isDev, panels: [{ id: panel }] });
  const market = p("impinethanku.cot-panel", "running", false), dev = p("local.cot-panel", "running", true);
  const inMarket = "C:\\Users\\a\\AppData\\Roaming\\orca\\plugins\\impinethanku.cot-panel\\0a1b2c", inDev = "/home/a/code/cot-for-orca";
  for (const list of [[market, dev], [dev, market]]) {
    assert.equal(ownKey(list, inMarket), "impinethanku.cot-panel");
    assert.equal(ownKey(list, inDev), "local.cot-panel");
  }
  assert.equal(ownKey([market], inDev), null);
  assert.equal(ownKey([dev, p("local2.cot-panel", "idle", true)], inDev), null);
  assert.equal(ownKey([p("impinethanku.cot-panel", "disabled", false), dev], inMarket), null);
  assert.equal(ownKey([p("x.cot-panel", "running", false, "other")], "/p/plugins/x.cot-panel/h"), null);
  assert.equal(ownKey([dev], inMarket), null);
  assert.equal(ownKey([market, dev], "/home/a/impinethanku.cot-panel/cot"), "local.cot-panel");
});

test("새 버전 알림: 시작 뒤 확인을 걸고, 패널이 켬을 알려 주면 새 버전을 주고, 끄면 안 줌", async () => {
  mkdirSync(join(dir, "cot-panel"), { recursive: true });
  writeFileSync(join(dir, "cot-panel", "update.json"), JSON.stringify({ checkedAt: 0, tag: "" }));
  const fresh = new Map<string, (input: unknown, ctx: unknown) => Promise<any>>(), checks: (() => void)[] = [], real = globalThis.setTimeout;
  globalThis.setTimeout = ((run: () => void, ms?: number) => { if (ms === 30_000) checks.push(run); return real(run, ms); }) as typeof setTimeout;
  try { activate({ panels: { handle: (name: string, f: any) => fresh.set(name, f) }, commands: { register: () => {} }, log: () => {} } as never); }
  finally { globalThis.setTimeout = real; }
  const update = (on: boolean) => fresh.get("update")!({ on }, { panel: { id: "p1" } });
  assert.equal(await update(true), null); // 아직 안 물었다
  assert.equal(checks.length, 1);
  checks[0]!();
  for (let i = 0; i < 50 && !(await update(true)); i++) await new Promise((done) => real(done, 20));
  assert.equal((await update(true)).version, "99.0.0");
  assert.equal(await update(false), null);
  assert.equal((await update(true)).version, "99.0.0");
});
