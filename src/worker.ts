import type { OrcaWorkerApi } from "orca/worker";
import { release } from "node:os";
import { front } from "./front.ts";
import { changed, missing } from "./records.ts";
import { exporter, type Piece } from "./export.ts";
import { find } from "./find.ts";
import { image, show, text } from "./files.ts";
import type { Chat, Why } from "./parts.ts";
import { strings } from "./strings.ts";
import { full, read, revision, type Texts } from "./thoughts.ts";
import { openPanel } from "./openpanel.ts";
import { join } from "node:path";
import { orcaDir } from "./records.ts";
import { keepChecking, updates } from "./update.ts";

/** orca-plugin.json의 version과 같게 둔다(시험이 확인). */
const VERSION = "1.1.1";
let stopChecking = () => {};
export const deactivate = () => stopChecking();
/** keep: /clear 앞의 생각도 보인다(설정). */
type Ask = { id?: string; rev?: string; limit?: number; keep?: boolean };
/** 패널에 마지막으로 보낸 채팅. 펼치기, 복사, 미리보기, 열기는 여기 있는 채팅과 파일만 받는다. */
type Sent = { id: string; epoch: string; keep: boolean; files: Set<string> };
/** 기록 파일이 이만큼 계속 없으면 기다리지 않고 형식이 바뀐 것으로 본다. */
const GONE_MS = 30_000;
type Saving = { panel: string; next(): Promise<Piece | null>; close(): void; part: number; busy: boolean };

export default function activate(orca: OrcaWorkerApi) {
  // 하단 표시줄의 CoT 칸을 누르면 패널을 연다. 표시줄 칸이 있으면 Orca가 워커를 계속 띄워 둔다.
  orca.commands.register("cot.openPanel", () => {
    openPanel().catch((error) => orca.log(`CoT: could not open the panel: ${(error as Error).message}`));
  });
  // 새 버전 알림: GitHub에는 하루에 한 번만 묻고, 패널에는 알아 둔 것만 알려 준다.
  const update = updates({ installed: VERSION, file: join(orcaDir(), "cot-panel", "update.json") });
  stopChecking = keepChecking(update.check);
  orca.panels.handle("update", async (input) => {
    const { on } = (input ?? {}) as { on?: boolean };
    if (typeof on === "boolean" && (await update.setOn(on)) && on) await update.check();
    return update.current();
  });
  const sent = new Map<string, Sent>(), saving = new Map<string, Saving>();
  // 채팅이 아닌 탭으로 옮겼을 때 그대로 둘 채팅. 같은 작업 공간 안에서만 쓴다.
  let last: { workspace: string; id: string } | null = null, serial = 0, gone = 0;
  const put = <T>(m: Map<string, T>, k: string, v: T) => { m.delete(k); m.set(k, v); if (m.size > 8) m.delete(m.keys().next().value!); };
  const mine = (panel: string, input: unknown): Sent | null => {
    const s = sent.get(panel), a = (input ?? {}) as { id?: string; epoch?: string };
    return s && s.id === a.id && s.epoch === a.epoch ? s : null;
  };
  /** 지금 앞에 있는 채팅, 없으면 그 까닭. */
  const here = async (): Promise<{ id: string } | { why: Why }> => {
    const now = await orca.host.call("workspace.readContext", undefined);
    if (!now) return { why: "none" };
    if (!now.workspaceId) return { why: "remote" };
    const at = await front(now.workspaceId);
    if (at.state === "chat") { last = { workspace: at.workspace, id: at.id }; return { id: at.id }; }
    if (at.state !== "other") return { why: at.state };
    return last && last.workspace === at.workspace ? { id: last.id } : { why: "none" };
  };
  /** 채팅을 옮긴 뒤 다음 read가 오기 전에도 앞 채팅의 것을 내주지 않게, 줄 때마다 지금 채팅인지 다시 본다. */
  const still = async (panel: string, input: unknown): Promise<Sent | null> => {
    if (!mine(panel, input)) return null;
    const at = await here().catch(() => null);
    return at && "id" in at && at.id === mine(panel, input)?.id ? mine(panel, input) : null;
  };
  const file = async (panel: string, input: unknown) => { const { path } = input as { path: string }; return (await still(panel, input))?.files.has(path) ? path : null; };
  /** 읽는 사이에 옮겼으면 버린다. */
  const kept = async <T>(panel: string, input: unknown, value: T | null) => (value !== null && (await still(panel, input)) ? value : null);

  // 패널이 보일 때만 패널이 물어본다. 바뀐 게 없으면 { same: true }만 돌려준다.
  orca.panels.handle("read", async (input, { panel }): Promise<{ same: true } | { chat: Chat } | { why: Why }> => {
    const none = (why: Why) => { sent.delete(panel.id); return { why }; };
    try {
      const ask = (input ?? {}) as Ask, limit = Math.min(4000, Math.max(50, Math.floor(Number(ask.limit)) || 300)), keep = ask.keep === true, tail = `:${keep ? 1 : 0}:${limit}`;
      const at = await here(); gone = 0;
      if ("why" in at) return none(at.why);
      const { id } = at;
      if (sent.get(panel.id)?.id === id && ask.id === id && ask.rev && ask.rev === (await revision(id)) + tail) return { same: true };
      const chat = await read(id, limit, keep);
      if (!chat) return none("empty");
      // 긴 기록을 읽는 사이에 옮겼으면 앞 채팅을 보내지 않는다. 패널이 곧바로 다시 묻는다.
      const after = await here();
      if (!("id" in after) || after.id !== id) return none("loading");
      put(sent, panel.id, { id, epoch: chat.epoch, keep, files: new Set(chat.items.flatMap((i) => (i.parts ?? []).flatMap((p) => p.file ?? []))) });
      return { chat: { ...chat, rev: chat.rev + tail } };
    } catch (error) {
      // 지금 무엇을 보는지 모르면 앞서 보낸 채팅도 더 내주지 않는다. 다음 확인이 되면 처음부터 다시 보낸다.
      if (missing(error)) { gone ||= Date.now(); return none(Date.now() - gone < GONE_MS ? "loading" : "format"); }
      const why = none("format");
      if (changed(error)) return why;
      throw error;
    }
  });
  orca.panels.handle("full", async (input, { panel }) => { const s = await still(panel.id, input), a = input as { items: string[]; from?: Texts["next"] }; return kept(panel.id, input, s && await full(s.id, s.epoch, a.items.map(String), a.from, s.keep)); });
  // 찾기: 새로 찾기 시작하면 앞의 찾기는 그만둔다.
  const finding = new Map<string, number>();
  orca.panels.handle("find", async (input, { panel }) => {
    const a = (input ?? {}) as { query?: string; locale?: string; keep?: boolean; tools?: boolean }, turn = (finding.get(panel.id) ?? 0) + 1;
    put(finding, panel.id, turn);
    const s = await still(panel.id, input), r = s && await find(s.id, s.epoch, String(a.query ?? "").slice(0, 200), strings(a.locale), () => finding.get(panel.id) !== turn, a.keep === true, a.tools !== false);
    return kept(panel.id, input, r);
  });
  // 버그를 알릴 때 붙일 버전. 채팅 내용은 없다.
  orca.panels.handle("about", () => {
    return { plugin: VERSION, os: `${process.platform} ${release()} ${process.arch}`, node: process.versions.node };
  });
  orca.panels.handle("image", async (input, { panel }) => { const p = await file(panel.id, input), { part, stamp } = input as { part: number; stamp?: string }; return kept(panel.id, input, p && await image(p, part, stamp)); });
  orca.panels.handle("text", async (input, { panel }) => { const p = await file(panel.id, input); return kept(panel.id, input, p && await text(p)); });
  orca.panels.handle("open", async (input, { panel }) => { const p = await file(panel.id, input); return p ? show(p, (input as { folder?: boolean }).folder === true, async () => !!(await still(panel.id, input))) : "refused"; });

  // 내보내기는 화면에 불러온 만큼이 아니라 그 채팅의 기록 전체. 시작할 때 받은 표(token)로 이어 받아, 여러 패널이 같이 저장해도 섞이지 않는다.
  const drop = (token: string) => { saving.get(token)?.close(); saving.delete(token); };
  orca.panels.handle("export", async (input, { panel }): Promise<(Piece & { token: string }) | null> => {
    const a = (input ?? {}) as { token?: string; part?: number; when?: string; locale?: string; stop?: true; keep?: boolean };
    let token = a.token ?? "", s = saving.get(token);
    if (!token) {
      const m = await still(panel.id, input);
      if (!m) return null;
      for (const [k, v] of saving) if (v.panel === panel.id) drop(k);
      for (const k of saving.keys()) if (saving.size > 3) drop(k);
      token = String(++serial); s = { panel: panel.id, ...exporter(m.id, m.epoch, String(a.when ?? ""), strings(a.locale), undefined, a.keep === true), part: 0, busy: false };
      saving.set(token, s);
    }
    if (!s || s.panel !== panel.id) return null;
    if (a.stop) { drop(token); return null; }
    if (s.busy || (a.part ?? 0) !== s.part) { drop(token); return null; }
    s.busy = true;
    try {
      const piece = await s.next(); s.part++;
      if (!piece?.more) drop(token);
      return piece && { ...piece, token };
    } catch (error) { drop(token); throw error; } finally { s.busy = false; }
  });
}
