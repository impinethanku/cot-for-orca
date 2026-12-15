import { lead, type Item } from "./parts.ts";
import type { Strings } from "./strings.ts";
import { history } from "./thoughts.ts";

/** 한 번에 보내는 글자 수(한글 3바이트여도 1MiB 안)와 파일 전체의 크기 한도(Orca 저장 한도 64MiB보다 작게). */
export const PART = 200_000, MAX_BYTES = 60 * 1024 * 1024;

const fence = (s: string) => { const f = "`".repeat(Math.max(3, ...(s.match(/`+/g) ?? []).map((m) => m.length + 1))); return `${f}\n${s}\n${f}`; };
/** 줄 하나를 마크다운으로. 한 일은 목록(여러 줄이면 코드 칸), 보낸 글은 인용, 새 차례는 가로선. */
export function toMarkdown(it: Item, t: Strings): string {
  if (it.kind === "gap") return "";
  const rule = it.turn || it.kind === "ask" ? "---\n\n" : "";
  if (it.kind === "thought") return `${rule}${it.text}\n\n`;
  if (it.kind === "ask") return `${rule}${it.text.split(/\r?\n/).map((l) => `> ${l}`).join("\n")}\n\n`;
  return `${rule}${(it.parts ?? []).map((p) => {
    const text = p.text || t.toolUse, bad = p.bad ? ` (${t.failed})` : "", head = `${lead(p, undefined, t)}${bad}`.trim();
    return text.includes("\n") ? `${head && `- ${head}\n\n`}${fence(text)}\n` : `- ${lead(p, undefined, t)}${text}${bad}`;
  }).join("\n")}\n\n`;
}

export type Piece = { text: string; more: boolean; cut?: true };
/** 채팅 하나의 내보내기. next()를 부를 때마다 다음 조각을 준다. 시작할 때의 채팅에 묶여 있어 그사이 다른 채팅을 봐도 섞이지 않는다. */
export function exporter(id: string, epoch: string, when: string, t: Strings, max = MAX_BYTES, keep = false) {
  const from = history(id, epoch, keep);
  let buffer = "", bytes = 0, ended = false, cut = false;
  return {
    close: () => void from.return(undefined),
    async next(): Promise<Piece | null> {
      while (!ended && buffer.length < PART) {
        const step = await from.next();
        if (step.done) { ended = true; break; }
        const v = step.value;
        let text = "head" in v ? `# ${[v.head.bot, v.head.title].filter(Boolean).join(": ") || t.history}\n\n${t.exported}: ${when}\n\n` : v.items.map((it) => toMarkdown(it, t)).join("");
        bytes += Buffer.byteLength(text);
        if (bytes > max) { text = `\n\n${t.cutShort}\n`; ended = cut = true; from.return(undefined).catch(() => {}); }
        buffer += text;
      }
      if (!buffer) return null;
      // 이모지 같은 두 칸 글자의 가운데를 자르지 않는다.
      let at = Math.min(PART, buffer.length);
      if (at < buffer.length && /[\uD800-\uDBFF]/.test(buffer[at - 1]!)) at--;
      const text = buffer.slice(0, at); buffer = buffer.slice(at);
      return { text, more: !ended || buffer.length > 0, ...(cut ? { cut } : {}) };
    },
  };
}
