/** Orca가 알려 준 작업 공간에서 앞에 있는 채팅을 찾는다. 작업 공간은 Orca의 말만 믿고, 기록에서는 그 안의 앞 탭만 본다. */
import { chats, layout } from "./records.ts";

/** chat: 앞에 있는 채팅. empty: 새 채팅이라 기록이 아직 없음. other: 터미널이나 브라우저 탭. loading: 파일에 아직 안 적힘. remote: 다른 컴퓨터의 작업 공간. */
export type Front = { state: "chat"; id: string; workspace: string } | { state: "empty" | "other" | "loading" | "remote"; workspace?: string };

type Group = { id: string; activeTabId?: string | null };
type Layout = { host?: unknown; open?: unknown; groups?: Group[]; group?: unknown; tab?: string | null };

/** 화면 배치에서 이 작업 공간에 관한 값을 한 번에 읽는다. */
async function layoutOf(workspace: string | null): Promise<Layout> {
  const want: [keyof Layout, string[]][] = [["host", ["activeWorkspaceExecutionHostId"]], ["open", ["activeWorkspaceKey"]]];
  if (workspace) want.push(["groups", ["tabGroups", workspace]], ["group", ["activeGroupIdByWorktree", workspace]], ["tab", ["activeTabIdByWorktree", workspace]]);
  const names = new Map(want.map(([name, key]) => [JSON.stringify(key), name]));
  const found = await layout(`SELECT part_key, payload FROM profile_state_document_parts WHERE domain = 'workspaceSession' AND part_key IN (${[...names].map(() => "?").join()})`, ...names.keys());
  return Object.fromEntries(found.map((r) => [names.get(String(r.part_key))!, JSON.parse(String(r.payload))]));
}

/** "identity:wt3:local:..." 같은 이름이 기록에서는 어느 작업 공간인지. 하나로 정해지지 않으면 null. */
async function aliasOf(identity: string): Promise<string | null> {
  const found = await layout("SELECT part_key FROM profile_state_document_parts WHERE domain = 'worktreeIdentityAliases' AND payload = ?", JSON.stringify([identity]));
  if (found.length !== 1) return null;
  const [name] = JSON.parse(String(found[0]!.part_key)) as string[];
  return name!.replace(/^local\|/, "");
}

/** 탭이 보여 주는 채팅. 새 탭은 이름에 채팅 번호가 있고, 옛 탭은 표에 따로 적혀 있다. */
async function chatOf(tab: string): Promise<string | null> {
  const named = /^structured-agent-session-(.+)$/.exec(tab);
  if (named) return named[1]!;
  const [row] = await chats("SELECT session_id FROM agent_session_tabs WHERE tab_id = ?", tab);
  return row?.session_id ? String(row.session_id) : null;
}

export async function front(id: string): Promise<Front> {
  const identity = id.startsWith("identity:") ? id.slice(9) : null;
  if (identity !== null && !/^wt\d+:local:/.test(identity)) return { state: "remote" };
  const workspace = identity === null ? id : await aliasOf(identity);
  const at = await layoutOf(workspace), here = workspace ? { workspace } : {};
  if (!workspace || !at.groups) {
    // 이 컴퓨터의 기록에 없다. 앞에 열린 게 다른 컴퓨터의 것이면 기다려도 안 나온다. 저장소 워크트리의 키에는 worktree:가 붙어 있다.
    const elsewhere = typeof at.host === "string" && at.host !== "local" && (identity !== null || at.open === id || at.open === `worktree:${id}`);
    return elsewhere ? { state: "remote" } : { state: "loading", ...here };
  }
  // 앞에 있는 칸을 모르면 아무 칸이나 고르지 않는다. 탭 이름이라도 있으면 그 탭, 그것도 없으면 적힐 때까지 기다린다.
  const group = at.groups.find((g) => g.id === at.group) ?? (at.groups.length === 1 && !at.group ? at.groups[0] : undefined);
  if (!group && !at.tab && at.groups.length) return { state: "loading", workspace };
  const tab = group?.activeTabId ?? at.tab, chat = tab ? await chatOf(tab) : null;
  if (!chat) return { state: "other", workspace };
  const [record] = await chats("SELECT workspace_id, epoch FROM journal_chat_state WHERE session_id = ?", chat);
  if (!record?.epoch) return { state: "empty", workspace };
  // 탭과 채팅 기록이 같은 작업 공간을 가리킬 때만 그 채팅으로 본다.
  return record.workspace_id === workspace ? { state: "chat", id: chat, workspace } : { state: "loading", workspace };
}
