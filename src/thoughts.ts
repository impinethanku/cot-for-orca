/** 채팅 하나의 기록에서 생각, 도구 묶음, 질문, 답변 끝을 화면용 줄로 만든다. DB는 읽기만 한다. */
import { stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { chats, type Row } from "./records.ts";
import { real, withFile } from "./files.ts";
import { type Chat, type Item, type Part, type State } from "./parts.ts";

const parse = (json: unknown): any => {
  try { return JSON.parse(String(json)); } catch { return undefined; }
};
/** 앞의 n글자. 이모지 같은 두 칸 글자의 가운데를 자르지 않는다. */
const first = (s: string, n: number) => s.slice(0, n < s.length && /[\uD800-\uDBFF]/.test(s[n - 1]!) ? n - 1 : n);
const clip = (s: string, n: number) => { const one = s.replace(/\s+/g, " ").trim(); return one.length > n ? `${one.slice(0, n)}…` : one; };

export const base = (path: unknown) => String(path).replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";

/** 사람이 보낸 글. 같이 보낸 사진은 Orca가 "[Image #1]"로 적어 두고, 적힌 곳이 없으면 끝에 붙인다. */
function said(r: Row): { text: string; shots: string[] } {
  const all = r.typed ? (parse(r.shots) as unknown[] | undefined) ?? [] : [], shots = all.map((p) => String(p ?? ""));
  let text = r.typed ? String(r.ask ?? "").trim() : "";
  shots.forEach((_, i) => { if (!text.includes(`[Image #${i + 1}]`)) text += `${text && " "}[Image #${i + 1}]`; });
  return { text, shots };
}

/** 한 일 한 줄. 실행할 때 같이 적힌 설명이 있으면 그대로, 없으면 파일 이름이나 명령 그대로 쓴다(모델로 바꾸지 않음). max가 없으면 줄바꿈까지 원문 그대로. */
export function workPart(r: Row, cwd = "", max?: number): Part {
  const name = String(r.name ?? "").toLowerCase(), show = (v: unknown) => (max ? clip(String(v), max) : String(v).trim());
  if (r.query) return { verb: "search", text: show(r.query) };
  if (r.description) return { text: show(r.description) };
  if (r.command) {
    const cmd = String(r.command).trim()
      .replace(/^(?:"(?:[^"\n]*[\\/])?|(?:\S*[\\/])?)(?:pwsh|powershell|bash|cmd|zsh|sh)(?:\.exe)?"?(?:\s+-\w+)*\s+(?:-c(?:ommand)?|-lc|\/c)\s+(['"]?)([\s\S]*)\1$/i, "$2")
      .replace(/^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&]+)\s*(?:&&|;|\n)\s*/, "");
    return { text: show(cmd) };
  }
  if (r.pattern) return { verb: "find", text: show(r.pattern) };
  if (r.path) {
    const path = String(r.path), file = isAbsolute(path) || !cwd ? path : join(cwd, path);
    const verb = /edit|write|patch|create/.test(name) ? "edit" as const : /read|view/.test(name) ? "read" as const : undefined;
    const leaf = base(path);
    return { ...(verb ? { verb } : { name: clip(String(r.name ?? ""), 30) }), text: max && leaf.length > max ? `${first(leaf, max)}…` : leaf, ...(file.length <= 1000 && { file }) };
  }
  if (r.url) return { verb: "open", text: show(r.url) };
  return { text: clip(String(r.name ?? ""), 60) };
}

/** 화면에 싣는 생각 하나의 길이. 이보다 길면 앞부분만 싣고 잘렸다고 알린다(전체는 내보내기). */
export const LONG = 100_000;

/** 이보다 짧은 빈 시간은 싣지 않는다. */
const QUIET = 60_000;

/** DB 줄(오래된 것부터)에서 생각, 그 사이에 한 일, 사람이 보낸 글만 남긴다. 답변 글은 넣지 않는다. whole이면 줄이지 않는다(내보내기). 나눠 읽을 수 있게 push로 이어 받는다. */
export function builder(cwd = "", whole = false) {
  const out: Item[] = [];
  let turn = false, work: Item | null = null, any = false;
  const add = (it: Omit<Item, "turn">) => { const full = { ...it, turn }; out.push(full); turn = false; any = true; return full; };
  // open은 아직 끝나지 않은 생각이나 한 일 묶음과 그 시작 시각. idle은 사람을 기다리기 시작한 시각(0이면 일하는 중). end는 지금 차례가 끝난 시각(0이면 도는 중).
  // live는 끝난 시각 없이 도는 차례를 읽은 뒤(그 차례가 끝나기 전).
  let open: { it: Item; at: number } | null = null, idle = 0, end = 0, seen = 0, live = false;
  // 잘라 보낸 한 일의 원문. 같은 줄인지 원문으로 가린다. 화면으로 가는 Item에는 싣지 않는다.
  const origin = new WeakMap<Part, string>();
  const close = (at: number) => { if (open && at > open.at) { open.it.at = open.at; open.it.ms = at - open.at; } open = null; };
  const settle = () => { if (end) { close(end); idle ||= end; end = 0; } };
  const clock = (r: Row) => {
    seen = Number(r.seen) || 0;
    if (!seen || r.kind === "diff") return;
    const start = r.kind === "turn" || r.message_role === "user";
    // 도는 중에 보탠 글은 기다린 시간을 만들지 않는다.
    if (start && (r.kind === "turn" || seen >= end)) settle();
    if (idle && seen - idle >= QUIET) out.push({ id: `${r.item_id}~`, kind: "gap", text: "", turn: false, gap: { from: idle, to: seen } });
    // 짧게 기다렸어도 그 앞뒤의 일은 따로 묶는다. 한 묶음에 시작과 걸린 시간이 하나뿐이라 앞의 시간이 지워진다.
    if (idle && seen > idle) work = null;
    idle = 0;
    // 차례가 도는 중에 온 글(사람이 보탠 글과 다른 봇의 메일)은 도는 한 일 묶음의 시계를 닫지 않는다. 그 묶음은 다음 일이 시작되거나 차례가 끝날 때 닫는다.
    const during = r.kind === "message" && r.message_role === "user" && open?.it.kind === "work" && (end ? seen < end : live);
    if (!during && (r.kind !== "tool-call" || !work || !open)) close(seen);
    if (r.kind === "turn") { end = Number(r.done) || 0; live = !end && r.lifecycle_state === "running"; }
  };
  const push = (r: Row) => {
    clock(r);
    if (r.kind === "tool-call") {
      const part = workPart(r, cwd, whole ? undefined : 160);
      if (r.lifecycle_state === "failed") part.bad = true;
      // 160자를 넘거나 줄바꿈과 겹친 빈칸을 한 칸으로 합쳤으면 원문이 다르다. 펼치거나 복사할 때 원문을 다시 받는다.
      const raw = whole ? part.text : workPart(r, cwd).text;
      if (!whole && part.text !== raw) { part.cut = String(r.item_id); origin.set(part, raw); }
      work ??= add({ id: String(r.item_id), kind: "work", text: "", parts: [], more: 0 });
      // 질문을 띄운 동안은 도구가 아니라 사람을 기다린 시간이다.
      if (seen && /question/i.test(String(r.name ?? ""))) { close(seen); idle = seen; } else if (seen) open ??= { it: work, at: seen };
      const parts = work.parts!;
      // 접힌 글이 같아도 원문이 다르면 다른 줄이다(하나만 남으면 다른 하나를 펼치거나 복사할 수 없다).
      if (!whole) { const same = parts.findIndex((p) => (origin.get(p) ?? p.text) === raw && p.file === part.file && p.verb === part.verb); if (same >= 0) parts.splice(same, 1); }
      parts.push(part);
      if (!whole && parts.length > 30) { if (parts.shift()!.bad) work.moreBad = true; work.more!++; }
      return;
    }
    if (r.kind !== "message") return;
    if (r.message_role === "user") {
      work = null;
      const { text: raw, shots } = said(r), text = whole ? raw : clip(raw, 300);
      if (text) { turn = false; add({ id: String(r.item_id), kind: "ask", text, ...(raw !== text ? { cut: true } : {}), ...(shots.length && { parts: shots.map((file, i) => ({ text: `[Image #${i + 1}]`, ...(isAbsolute(file) && { file }) })) }) }); } else turn = any;
      return;
    }
    if (r.message_role !== "reasoning") return;
    const blocks = parse(r.blocks);
    const text = (Array.isArray(blocks) ? blocks : []).flatMap((b: any) => (b?.type === "text" && b.text ? [String(b.text)] : [])).join("\n").trim();
    if (!text) return;
    work = null;
    const cut = !whole && text.length > LONG;
    const it = add({ id: String(r.item_id), kind: "thought", text: cut ? first(text, LONG) : text, ...(cut && { cut }) });
    if (seen) open = { it, at: seen };
  };
  /** 다 읽은 뒤: 끝난 차례를 닫고, 지금 하는 일의 시작이나 기다리기 시작한 시각을 준다. */
  const now = (): { since?: number; idle?: number } => { settle(); return idle ? { idle } : open ? { since: open.at } : {}; };
  return { out, push, now };
}
export function toItems(rows: Row[], cwd = ""): Item[] { const b = builder(cwd); rows.forEach(b.push); return b.out; }

/** turn은 가장 최근 차례. 읽은 줄에 그 차례의 시작이 없어도(긴 답변) 상태를 알 수 있게 따로 받는다. */
export function stateOf(rows: Row[], turn = rows.findLast((r) => r.kind === "turn")): State {
  if (!turn || turn.lifecycle_state !== "running") return "done";
  const last = rows.findLast((r) => r.kind !== "turn" && r.message_role !== "user"), at = rows.findIndex((r) => r.item_id === turn.item_id);
  if (!last || rows.lastIndexOf(last) < at) return "thinking";
  if (last.kind === "tool-call" && (last.lifecycle_state === "running" || last.lifecycle_state === "pending")) return "tool";
  return last.message_role === "assistant" && last.lifecycle_state === "running" ? "answering" : "thinking";
}

/** bot.json은 이름 하나와 몇 가지 설정이라 이만하면 넉넉하다. 이보다 크면 읽지 않는다(아주 큰 파일에 워커가 멈추지 않게). */
const BOT_MAX = 64 * 1024;
/** 이만큼 안에 bot.json을 못 읽으면 더 기다리지 않는다(밀리초). */
const BOT_WAIT = 300;
/** 폴더마다 읽는 중인 bot.json과 마지막으로 읽은 이름. late는 이미 한 번 wait를 넘긴 읽기(끝날 때까지 다시 기다리지 않는다). */
const reading = new Map<string, Promise<string>>(), named = new Map<string, string>(), late = new WeakSet<Promise<string>>();
/** 읽은 이름이 앞서 준 이름과 달랐던 횟수. 갱신 번호에 넣어, 늦게 끝난 읽기의 이름이 새 기록 없이도 다음 확인에서 화면에 간다. */
let renamed = 0;
/** bot.json의 이름. 채팅을 오래 막지 않게 wait 안에 못 읽으면 그 폴더에서 마지막으로 읽은 이름을, 없으면 빈 이름(provider 이름으로 보임)을 주고, 읽기는 뒤에서 마저 한다.
 * 앞의 읽기가 안 끝난 폴더는 새로 읽지 않는다(끊긴 네트워크 폴더에 늦은 읽기가 매번 쌓이지 않게).
 * 윈도우의 네트워크 경로는 local()이 건너뛰지만, 맥과 리눅스의 네트워크 폴더(/Volumes의 공유, NFS)는 보통 폴더와 확실히 가를 간단한 방법이 없어 그대로 읽는다. */
export async function botName(dir: unknown, read: (dir: string) => Promise<string | undefined> = readBot, wait = BOT_WAIT): Promise<string> {
  if (!dir) return "";
  const key = String(dir);
  let p = reading.get(key);
  if (!p) {
    // 잠깐 못 읽었으면(undefined나 실패) 앞서 읽은 이름을 지킨다. 이름이 정말 바뀐 때만 renamed가 오른다.
    p = read(key).catch(() => undefined).then((name) => {
      if (name === undefined) return named.get(key) ?? "";
      if (name !== (named.get(key) ?? "")) renamed++;
      named.set(key, name); return name;
    });
    reading.set(key, p);
    void p.finally(() => reading.delete(key));
  }
  // 끊긴 네트워크 폴더처럼 끝나지 않는 읽기가 있으면 화면 갱신마다 wait를 다 쓰지 않고 마지막 이름을 바로 준다. 그 읽기가 끝나면 다음 읽기는 다시 기다린다.
  if (late.has(p)) return named.get(key) ?? "";
  const reader = p;
  let cap: ReturnType<typeof setTimeout> | undefined;
  const over = new Promise<string>((done) => { cap = setTimeout(() => { late.add(reader); done(named.get(key) ?? ""); }, wait); });
  try { return await Promise.race([p, over]); } finally { clearTimeout(cap); }
}
/** 이 컴퓨터의 보통 파일이고 작을 때만 읽는다. 링크는 실제 위치로 보고, 장치나 파이프는 건너뛴다. 일부러 안 읽거나, 폴더는 읽히는데 bot.json이 없거나, name이 없으면 빈 이름.
 * 잠깐 못 읽었으면(ENOENT가 아닌 파일 오류, 반만 적힌 JSON, 저장 중이라 빈 파일, 폴더에도 닿지 않음) undefined: 앞서 읽은 이름을 지킨다. */
async function readBot(dir: string): Promise<string | undefined> {
  const missed = async (e: unknown) => ((e as { code?: unknown } | null)?.code === "ENOENT" && await stat(dir).then((s) => s.isDirectory(), () => false) ? "" : undefined);
  try {
    const p = await real(join(dir, "bot.json"), true);
    if (!p) return "";
    const name = await withFile(p, async (f, size) => {
      if (size > BOT_MAX) return "";
      const { buffer, bytesRead } = await f.read(Buffer.alloc(size), 0, size, 0);
      return String(JSON.parse(buffer.toString("utf8", 0, bytesRead))?.name ?? "");
    }, true);
    // withFile은 빈 파일에 use를 부르지 않는다. 비우고 다시 쓰는 저장 중의 빈 파일은 반만 적힌 JSON처럼 앞서 읽은 이름을 지킨다.
    // 빈 파일로 본 뒤 여기서 다시 볼 때 저장이 끝나 크기가 있어도 같다(새 이름은 다음 읽기에 보인다). 보통 파일이 아니면 빈 이름.
    if (name === null) return await stat(p).then((s) => (s.isFile() ? undefined : ""), missed);
    return name;
  } catch (e) { return missed(e); }
}

/** 바뀌었는지만 싸게 확인. */
export async function revision(id: string): Promise<string> {
  const [r] = await chats("SELECT epoch, last_sequence FROM journal_chat_state WHERE session_id = ?", id);
  return r ? `${r.epoch}:${r.last_sequence}:${renamed}` : "";
}

/** 어디서 읽든 같은 조건: 이 채팅의 지금 기록에서 화면에 보이는 것만. */
const VISIBLE = "session_id = ? AND epoch = ? AND hidden = 0 AND root = 1";
const ORDER = (d: string) => `ORDER BY sequence ${d}, sequence_index ${d}, ordinal ${d}`;
const WORK = `CASE WHEN kind = 'tool-call' THEN json_extract(payload_json, '$.body.name', '$.body.input.description', '$.body.input.query',
  '$.body.input.command', '$.body.input.pattern', '$.body.input.file_path', '$.body.input.path', '$.body.input.url') END AS work`;
const ASK = "CASE WHEN message_role = 'user' THEN json_extract(payload_json, '$.body.blocks[0].text') END AS ask";
const SHOTS = `CASE WHEN message_role = 'user' THEN (SELECT json_group_array(json_extract(value, '$.path')) FROM json_each(payload_json, '$.body.blocks') WHERE json_extract(value, '$.type') = 'image-ref') END AS shots`;
// 도구는 한 줄을 만들 값만, 답변은 상태를 아는 데만 쓴다.
const COLUMNS = `item_id, kind, message_role, lifecycle_state, ${WORK}, ${ASK}, ${SHOTS},
  CASE WHEN message_role = 'user' THEN json_extract(payload_json, '$.body.typedBy') IS NOT NULL AND json_extract(payload_json, '$.body.from') IS NULL
    AND json_extract(payload_json, '$.body.automationRun') IS NULL END AS typed,
  CASE WHEN message_role = 'reasoning' THEN json_extract(payload_json, '$.body.blocks') END AS blocks,
  json_extract(payload_json, '$.observedAt') AS seen, turn_completed_at AS done`;
const KINDS = "(kind IN ('turn', 'tool-call', 'diff') OR (kind = 'message' AND message_role IN ('user', 'assistant', 'reasoning')))";
function unpack(r: Row): Row {
  if (!r.work) return r;
  const [name, description, q, command, pattern, file, path, url] = parse(r.work) ?? [];
  return Object.assign(r, { name, description, query: q, command, pattern, path: file ?? path, url });
}
const STEP = 200;

/** 화면에 한 번에 싣는 양과 그 확인값. Orca의 응답 한도(1MiB)보다 작게 잡는다. */
export const BUDGET = 700_000, LIMIT = 950_000;
const size = (v: unknown) => Buffer.byteLength(JSON.stringify(v));

/** next가 있으면 한 번에 다 못 실은 것. 그대로 from에 넣어 다시 부르면 이어서 준다. of는 그 글의 전체 길이(그사이 글이 바뀌었는지 가린다). */
export type Texts = { texts: Record<string, string>; next?: { item: string; at: number; of: number } };
/** 잘라 보낸 한 일이나 사람이 보낸 글의 전체. 펼치거나 복사할 때만 부른다. 이어 받는 중에 글이 바뀌었으면 null. */
export async function full(id: string, epoch: string, items: string[], from?: Texts["next"], all = false): Promise<Texts | null> {
  const texts: Record<string, string> = {}, start = from ? items.indexOf(from.item) : 0;
  if (start < 0) return null;
  const floor = all ? 0 : await cleared(id, epoch);
  let used = 0, looked = 0;
  // 한 번에 찾는 것은 30개까지. 남은 것은 next로 이어 준다(그 첫 글의 길이를 of에 실어, 이어 받을 때 바뀌었는지 가린다).
  for (const item of items.slice(start)) {
    const [r] = await chats(`SELECT ${COLUMNS} FROM journal_items WHERE ${VISIBLE} AND sequence > ? AND item_id = ? AND (kind = 'tool-call' OR message_role = 'user') LIMIT 1`, id, epoch, floor || -1, item);
    const text = !r ? "" : r.kind === "tool-call" ? workPart(unpack(r)).text : said(r).text, at = item === from?.item ? from.at : 0;
    if (looked++ === 30) return { texts, next: { item, at: 0, of: text.length } };
    if (!r) continue;
    if (item === from?.item && from.of !== text.length) return null;
    let piece = text.slice(at), cost = size(piece);
    if (used + cost > BUDGET) {
      if (used) return { texts, next: { item, at, of: text.length } };
      for (let n = Math.min(piece.length, BUDGET); cost > BUDGET; n >>= 1) { piece = first(piece, n); cost = size(piece); }
      return { texts: { [item]: piece }, next: { item, at: at + piece.length, of: text.length } };
    }
    texts[item] = piece; used += cost;
  }
  return { texts };
}

/** 마지막으로 /clear 한 자리. Orca는 비워도 같은 채팅에 이어 적으므로, 이 뒤의 것만 읽어야 비운 것처럼 보인다. */
async function cleared(id: string, epoch: string): Promise<number> {
  const [r] = await chats("SELECT MAX(sequence) AS at FROM journal_items WHERE session_id = ? AND epoch = ? AND hidden = 0 AND context_clear = 1", id, epoch);
  return Number(r?.at) || 0;
}
type Head = { epoch: string; last: number; bot: string; title: string; cwd: string; local: boolean };
async function head(id: string): Promise<Head | null> {
  const [r] = await chats("SELECT s.epoch, s.last_sequence, r.record_json FROM journal_chat_state s JOIN agent_session_records r USING (session_id) WHERE s.session_id = ?", id);
  if (!r?.epoch) return null;
  const rec = parse(r.record_json) ?? {}, at = rec.location ?? {}, local = at.executionHostId === "local" && !at.wslDistro;
  // 다른 컴퓨터나 WSL에서 도는 채팅의 폴더는 이 컴퓨터의 폴더가 아니어서 bot.json을 읽지 않는다.
  return { epoch: String(r.epoch), last: Number(r.last_sequence), bot: clip((local ? await botName(rec.launchDirectory) : "") || String(rec.provider ?? ""), 60), title: clip(String(rec.conversationName ?? rec.lastTurn?.prompt ?? ""), 60), cwd: String(rec.launchDirectory ?? ""), local };
}

/** all이면 /clear 앞의 것도 읽는다. */
export async function read(id: string, limit: number, all = false): Promise<Chat | null> {
  // bot.json 이름을 받기 전에 잡아 둔다. 그사이 늦은 읽기가 끝나면 다음 확인의 번호가 달라 다시 읽는다.
  const names = renamed;
  const h = await head(id);
  if (!h) return null;
  const floor = all ? 0 : await cleared(id, h.epoch);
  const rows: Row[] = [];
  let used = 0, more = true, capped = false;
  while (more && !capped && rows.length < limit) {
    const n = Math.min(STEP, limit - rows.length);
    const page = await chats(`SELECT ${COLUMNS} FROM journal_items WHERE ${VISIBLE} AND sequence > ? AND sequence <= ? AND ${KINDS} ${ORDER("DESC")} LIMIT ? OFFSET ?`, id, h.epoch, floor || -1, h.last, n, rows.length);
    more = page.length === n;
    for (const r of page) {
      // 실제로 나갈 모양에 가깝게 잰다: 도구와 보낸 글은 짧게, 생각은 LONG까지만 나간다.
      unpack(r);
      const cost = r.blocks ? size(String(r.blocks).slice(0, LONG)) + 100 : r.kind === "tool-call" ? size(workPart(r, h.cwd, 160)) + 60 : r.ask ? size(String(r.ask).slice(0, 300)) + size(r.shots ?? "") + 100 : 0;
      if (rows.length && used + cost > BUDGET) { capped = true; break; }
      used += cost; rows.push(r);
    }
  }
  rows.reverse();
  const [turn] = await chats(`SELECT item_id, kind, lifecycle_state, json_extract(payload_json, '$.observedAt') AS seen, turn_completed_at AS done, sequence FROM journal_items WHERE ${VISIBLE} AND sequence > ? AND kind = 'turn' ${ORDER("DESC")} LIMIT 1`, id, h.epoch, floor || -1);
  const b = builder(h.cwd);
  // 긴 차례는 시작 줄이 읽은 범위 밖이다. 읽은 줄이 그 차례의 것이면(차례가 읽은 끝 안에서 시작했고 읽은 줄에 다른 시작 줄이 없음) 먼저 넣어, 도는지와 끝난 시각을 알게 한다. 화면에 가는 줄은 만들지 않는다.
  if (turn && rows.length && Number(turn.sequence) <= h.last && !rows.some((r) => r.kind === "turn")) b.push(turn);
  rows.forEach(b.push); const items = b.out;
  // 다른 컴퓨터나 WSL에서 도는 채팅의 경로는 이 컴퓨터의 파일이 아니다.
  if (!h.local) for (const it of items) for (const p of it.parts ?? []) delete p.file;
  // 긴 경로가 몰린 채팅처럼 어림이 빗나가도 한도를 넘기지 않는다.
  for (let over = size(items) - LIMIT; over > 0 && items.length > 1;) { over -= size(items.shift()) + 1; capped = true; }
  return { id, epoch: h.epoch, bot: h.bot, title: h.title, rev: `${h.epoch}:${h.last}:${names}`, state: stateOf(rows, turn), more: more && !capped, capped, items, floor, ...b.now() };
}

/** 내보내기: 부른 순간까지의 기록 전체를 줄이지 않고 오래된 것부터 조금씩 준다. */
export async function* history(id: string, epoch: string, all = false): AsyncGenerator<{ head: Head } | { items: Item[] }> {
  const h = await head(id);
  if (!h || h.epoch !== epoch) return;
  yield { head: h };
  const b = builder(h.cwd, true);
  const floor = all ? 0 : await cleared(id, epoch);
  let after: unknown[] = floor ? [floor, Number.MAX_SAFE_INTEGER, 0] : [-1, -1, -1];
  for (;;) {
    const page = await chats(`SELECT sequence, sequence_index, ordinal, ${COLUMNS} FROM journal_items WHERE ${VISIBLE} AND (sequence, sequence_index, ordinal) > (?, ?, ?) AND sequence <= ? AND ${KINDS} ${ORDER("ASC")} LIMIT ${STEP}`, id, epoch, ...after, h.last);
    page.map(unpack).forEach(b.push);
    const end = page.length < STEP, ready = b.out.splice(0, end ? b.out.length : Math.max(0, b.out.length - 1));
    if (ready.length) yield { items: ready };
    if (end) return;
    const z = page[page.length - 1]!; after = [z.sequence, z.sequence_index, z.ordinal];
  }
}
