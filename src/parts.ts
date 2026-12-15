import type { Strings } from "./strings.ts";

export type Verb = "read" | "edit" | "search" | "find" | "open";
/** 한 일 하나. verb는 앞말(모르는 도구면 name), file은 파일 하나를 다뤘을 때 그 경로, bad는 실패, cut은 글이 잘렸을 때 전체를 다시 찾을 기록 id. 문구는 화면에서 언어에 맞춰 붙인다. */
export type Part = { text: string; verb?: Verb; name?: string; file?: string; bad?: boolean; cut?: string };
/**
 * thought: 생각(cut이면 너무 길어 뒷부분이 빠짐). ask: 사람이 보낸 글(한 줄, parts는 같이 보낸 사진, cut이면 줄바꿈이나 뒷부분이 빠짐). work: 생각 사이에 한 일. parts는 연달아 한 일(오래된 것부터, 끝의 30개), more는 그보다 앞의 개수.
 * gap: 답이 끝나거나 질문을 띄운 뒤 다음 차례까지 기다린 시간(1분 이상). 몇 분부터 보일지는 화면이 정한다. ms: 생각이나 한 일 묶음에 걸린 시간(다음 것이 올라올 때까지). 아직 하는 중이면 없음. at: 시작한 시각.
 * turn은 다른 에이전트나 자동 작업이 시킨 새 차례의 첫 줄(위에 긴 선).
 */
export type Gap = { from: number; to: number };
export type Item = { id: string; kind: "thought" | "work" | "ask" | "gap"; gap?: Gap; at?: number; ms?: number; text: string; turn: boolean; parts?: Part[]; more?: number; moreBad?: boolean; cut?: boolean };
export type State = "thinking" | "tool" | "answering" | "done";
/** epoch은 Orca가 기록을 새로 시작할 때마다 바뀐다. 화면의 요청은 id와 epoch이 지금 것과 같을 때만 받는다. capped: 양이 많아 더 앞은 화면에 안 싣는다. since: 지금 하는 생각이나 한 일 묶음이 시작된 시각(ms). idle: 사람을 기다리기 시작한 시각(ms). floor: 여기서 감춘 /clear 앞부분의 끝 번호(없으면 0). */
export type Chat = { id: string; epoch: string; bot: string; title: string; rev: string; state: State; more: boolean; capped: boolean; items: Item[]; since?: number; idle?: number; floor?: number };
/** 채팅을 못 보여 주는 까닭. */
export type Why = "none" | "empty" | "loading" | "remote" | "format";

/** 앞과 같은 일이면 "읽음: a.md · b.md"처럼 앞말을 한 번만 쓴다. */
export function lead(p: Part, prev: Part | undefined, t: Strings): string {
  const of = (x?: Part) => (x?.verb ? `${t[x.verb]}: ` : x?.name ? `${x.name}: ` : "");
  return of(p) && of(p) === of(prev) ? "" : of(p);
}
export const joinParts = (parts: Part[], more: number, t: Strings) =>
  parts.map((p, i) => lead(p, parts[i - 1], t) + (p.text || t.toolUse)).join(" · ") + (more ? ` ${t.more(more)}` : "");
