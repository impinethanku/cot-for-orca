/** Orca가 이 컴퓨터에 남기는 기록 파일 두 개를 읽는다. 쓰지 않는다. */
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Row = Record<string, unknown>;

/** 이만큼 안 읽으면 파일을 닫는다. */
const IDLE_MS = 5000;

/** Orca 설정 폴더. 워커에는 Orca가 ORCA_USER_DATA_PATH로 알려 준다. */
export function orcaDir(): string {
  const told = process.env.ORCA_USER_DATA_PATH, home = homedir();
  if (told) return told;
  switch (process.platform) {
    case "win32": return join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), "orca");
    case "darwin": return join(home, "Library", "Application Support", "orca");
    default: return join(home, ".config", "orca");
  }
}

/** 기록 파일 하나. 매번 새로 열면 Orca가 쓰는 순간과 겹쳐 1초 넘게 걸릴 때가 있어(2026-12-13 측정), 쓰는 동안은 열어 둔다. */
class RecordFile {
  private db: DatabaseSync | null = null;
  private path = "";
  private inode = 0;
  private used = 0;
  private watch: ReturnType<typeof setTimeout> | null = null;
  private where: () => string;
  constructor(where: () => string) { this.where = where; }

  rows(sql: string, params: unknown[]): Row[] {
    this.used = Date.now();
    try {
      return this.ready().prepare(sql).all(...(params as string[])) as Row[];
    } catch (error) {
      this.close();
      throw error;
    }
  }

  /** 프로필을 바꾸거나 Orca가 파일을 새로 만들면 새것을 연다. */
  private ready(): DatabaseSync {
    const path = this.where();
    if (!existsSync(path)) throw Object.assign(new Error(`${path} is missing`), { code: "ENOENT" });
    const inode = statSync(path).ino;
    if (this.db && this.path === path && this.inode === inode) return this.db;
    this.close();
    this.db = new DatabaseSync(path, { readOnly: true, timeout: 250 });
    this.path = path; this.inode = inode;
    this.closeAfter(IDLE_MS);
    return this.db;
  }

  private closeAfter(ms: number) {
    this.watch = setTimeout(() => {
      const left = this.used + IDLE_MS - Date.now();
      if (left > 0) this.closeAfter(left); else this.close();
    }, ms);
    this.watch.unref();
  }

  private close() {
    if (this.watch) clearTimeout(this.watch);
    this.watch = null;
    try { this.db?.close(); } finally { this.db = null; }
  }
}

/** 채팅 내용과 상태. */
const chatFile = new RecordFile(() => join(orcaDir(), "agent-session-domain.db"));
/** 지금 프로필의 화면 배치(어느 탭이 앞에 있는지). */
const layoutFile = new RecordFile(() => {
  const list = join(orcaDir(), "orca-profile-index.json");
  const profile = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")).activeProfileId : null;
  return join(orcaDir(), "profiles", profile || "local-default", "profile-state.db");
});

export const chats = async (sql: string, ...params: unknown[]) => chatFile.rows(sql, params);
export const layout = async (sql: string, ...params: unknown[]) => layoutFile.rows(sql, params);

/** 기록 파일이 아직 없을 때(새 프로필) 참. */
export const missing = (error: unknown) => (error as { code?: string })?.code === "ENOENT";
/** Orca가 기록 형식을 바꿔 읽을 수 없을 때 참. 잠깐 바쁜 것과는 구분한다. */
export const changed = (error: unknown) => /no such (table|column)|malformed|not a database/i.test(String((error as Error)?.message ?? error));
