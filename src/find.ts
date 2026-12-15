import { sentences } from "./lines.ts";
import { lead } from "./parts.ts";
import type { Strings } from "./strings.ts";
import { history } from "./thoughts.ts";

/** 찾은 줄 하나. key는 화면의 줄 이름과 같다. at은 text 안에서 찾은 말이 시작하는 곳. */
export type Hit = { key: string; kind: "thought" | "work" | "ask"; text: string; at: number };
/** 최근 것부터 HITS개까지. total은 찾은 줄 전체의 수. */
export type Found = { hits: Hit[]; total: number };
export const HITS = 200;

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
/** 찾은 말 둘레만. */
function around(key: string, kind: Hit["kind"], line: string, q: string): Hit | null {
  const text = flat(line), i = text.toLowerCase().indexOf(q);
  if (i < 0) return null;
  const from = text.length > 240 && i > 60 ? i - 50 : 0;
  return { key, kind, text: `${from ? "…" : ""}${text.slice(from, from + 240)}${from + 240 < text.length ? "…" : ""}`, at: i - from + (from ? 1 : 0) };
}

/** 그 채팅의 기록 전체에서 찾는다. 줄이지 않은 원문에서 찾는다. stop이 참이 되면(새로 찾기 시작) 그만둔다. */
export async function find(id: string, epoch: string, query: string, t: Strings, stop = () => false, keep = false, tools = true): Promise<Found | null> {
  const q = flat(query).toLowerCase(), all: Hit[] = [];
  let total = 0;
  if (!q) return { hits: [], total };
  const add = (h: Hit | null) => { if (!h) return; total++; all.push(h); if (all.length >= HITS * 2) all.splice(0, HITS); };
  for await (const step of history(id, epoch, keep)) {
    if (stop()) return null;
    if ("head" in step) continue;
    for (const it of step.items) {
      if (it.kind === "thought") { if (flat(it.text.replace(/\*\*/g, "")).toLowerCase().includes(q)) sentences(it.text).forEach((s, i) => add(around(`${it.id}#${i}`, "thought", s.text, q))); }
      else if (it.kind === "ask") add(around(it.id, "ask", it.text, q));
      else if (tools) for (const p of it.parts ?? []) { const h = around(it.id, "work", lead(p, undefined, t) + (p.text || t.toolUse), q); if (h) { add(h); break; } }
    }
    await new Promise((go) => setImmediate(go)); // 긴 채팅을 찾는 동안에도 화면 확인이 끼어들 수 있게 한다
  }
  return { hits: all.slice(-HITS).reverse(), total };
}
