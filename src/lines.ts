import type { Texts } from "./thoughts.ts";

/** 생각 덩어리를 가사처럼 한 줄씩 보여 줄 문장으로 나눈다. lead는 문단의 첫 문장(쏟아진 글을 줄일 때 남긴다). */
export function sentences(text: string): { text: string; lead: boolean }[] {
  return text.split(/\n+/).flatMap((l) =>
    join(l.replace(/^\s*(#{1,6}|[-*•])\s+/, "").replace(/\*\*/g, "").split(/(?<=[.!?。…][)"'”’`]?)\s+(?=\S)/).map((s) => s.trim()).filter(Boolean)).map((s, i) => ({ text: s, lead: i === 0 })));
}

/** 쏟아진 줄 가운데 남길 줄의 번호. 문단 첫 문장만 두되, 뒤에서부터 정해진 글자 수까지만. 한 일과 보낸 글은 늘 남긴다. */
export function keep(lines: { kind: string; text: string; lead: boolean }[], chars: number, perLine: number): Set<number> {
  const out = new Set<number>();
  let used = 0, last = true;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l.kind !== "thought") { out.add(i); continue; }
    // 맨 마지막 문장은 지금 생각이므로 문단 첫 문장이 아니어도 남긴다.
    if (!last && !l.lead) continue;
    const cost = Math.min(2, Math.ceil(l.text.length / perLine)) * perLine;
    if (!last && used + cost > chars) continue;
    used += cost; last = false; out.add(i);
  }
  // 문단이 적어 자리가 남으면 최근 문장부터 채운다.
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!, cost = Math.min(2, Math.ceil(l.text.length / perLine)) * perLine;
    if (out.has(i) || used + cost > chars) continue;
    used += cost; out.add(i);
  }
  return out;
}

/** "Good." 같은 짧은 말은 앞 문장에 붙여 한 줄을 통째로 쓰지 않게 한다. */
const join = (parts: string[]) =>
  parts.reduce<string[]>((out, s) => {
    const prev = out[out.length - 1];
    if (prev !== undefined && (s.length < 24 || prev.length < 24) && prev.length + s.length < 160) out[out.length - 1] = `${prev} ${s}`;
    else out.push(s);
    return out;
  }, []);

/** 한 줄을 띄워 둘 시간. 밀린 줄이 많으면 짧아져 따라잡는다. */
export function dwell(line: string, waiting: number, finished: boolean): number {
  if (finished) return 120;
  const ms = Math.min(4200, Math.max(900, line.length * 38));
  return waiting > 12 ? 150 : waiting > 5 ? ms * 0.35 : waiting > 2 ? ms * 0.6 : ms;
}

/** 흐르는 시간(since)을 둘 곳. 도구 묶음이 도는 중에 사람이 보낸 글이 뒤에 오면 그 묶음 줄의 번호(도구 줄을 숨겼으면 null).
 * 그 밖에는 지금처럼 점 셋 옆("dots")이고, 도구 줄을 숨겼는데 마지막 줄이 한 일이면 null. since가 있을 때만 부른다. */
export function clockAt(lines: { kind: string; ms?: number }[], tools: boolean): number | "dots" | null {
  let i = lines.length - 1;
  while (i >= 0 && lines[i]!.kind === "ask") i--;
  const l = lines[i];
  if (l?.kind !== "work") return "dots";
  if (i < lines.length - 1 && l.ms !== undefined) return "dots";
  return !tools ? null : i < lines.length - 1 ? i : "dots";
}

/** 흐르는 시간을 지금 둘 곳(clockAt). 밀린 줄이 남은 동안(play()가 그리는 중이거나 글을 고르는 중)은 사람이 보낸 글이 아직 안 그려져 점 셋이 그 도구 줄에 있으므로 null이다.
 * fit()과 tick()이 같이 쓴다. since가 없어도 null. */
export const flowAt = (lines: { kind: string; ms?: number }[], drawn: number, tools: boolean, since: boolean) => (since && drawn >= lines.length ? clockAt(lines, tools) : null);
/** 도구 줄 l에서 비워 둘 시간 자리(reserve). 지금 도는 줄은 마지막 줄이거나, 흐르는 시간만 남은 줄(flowAt)이거나, 흐르는 시간이 갈 줄인데 뒤의 사람 글이 아직 안 그려져 점 셋이 붙어 있는 줄이다. done은 답변이 끝난 것. */
export function clockReserve<L extends { kind: string; ms?: number }>(l: L, lines: L[], drawn: number, tools: boolean, since: boolean, done: boolean): Reserve {
  const at = flowAt(lines, drawn, tools, since), flowing = typeof at === "number" && lines[at] === l;
  const due = since && drawn < lines.length ? clockAt(lines, tools) : null, dots = typeof due === "number" && lines[due] === l && lines[drawn - 1] === l;
  return reserve(l.ms === undefined && !done && (lines[lines.length - 1] === l || flowing || dots), flowing);
}
/** 도구 줄에서 보이는 일의 수를 셀 때 비워 둘 시간 자리. 끝난 줄은 적힌 시간("time"), 지금 도는 마지막 줄은 점 셋과 늘어나는 시간("dots").
 * 도는 중에 사람이 보낸 글이 뒤에 와서 흐르는 시간만 그 줄에 남은 동안(flow)은 그 시간이 지금 차지하는 폭만 비운다("flow"). 점 셋은 그 줄에 없으니 그 몫은 비우지 않는다. */
export const reserve = (live: boolean, flow: boolean): Reserve => (!live ? "time" : flow ? "flow" : "dots");
export type Reserve = "time" | "dots" | "flow";
/** 일의 수를 셀 때 쓸 폭. room은 줄의 글 자리, guess는 끝난 줄의 시간 폭, 또는 점 셋과 늘어나는 시간의 폭, now는 흐르는 시간이 지금 차지하는 폭. */
export const spare = (room: number, how: Reserve, guess: number, now: number) => room - (how === "flow" ? now : guess);
/** 끝에서부터 보일 일의 수. width(n)은 끝의 n개를 이은 글(남은 수 "외 N개" 포함)의 폭. 다 안 들어가면 오래된 일부터 넘기고, 가장 최근 일 하나는 늘 남긴다. */
export function fitCount(parts: number, width: (n: number) => number, space: number): number {
  let n = 1;
  while (n < parts && width(n + 1) <= space) n++;
  return n;
}
/** 한 가지 일(글 폭 width)이 시간 옆에 다 보여 펼칠 것이 없는지. 시간과 점 셋의 폭은 화면에서 잰 것이라 넘치면 글 끝이 잘린 것이고, 그러면 펼칠 수 있게 둔다. */
export const whole1 = (width: number, room: number, how: Reserve, guess: number, now: number) => width <= spare(room, how, guess, now);
/** 시간 글(끝난 시간, 흐르는 시간, 점 셋 자리)이 줄에서 차지하는 폭: 글 폭과 앞 간격 8px. 빈 글은 0.
 * 화면은 시간의 숫자 폭을 모두 같게(tabular-nums) 그려 숫자만 다른 글은 폭이 같다. 그래서 숫자를 0으로 바꾼 꼴마다 measure(화면처럼 그려 재기)로 한 번만 재고, 같은 자릿수에서는 매초 같은 폭을 준다. */
export function clockWide(text: string, measured: Map<string, number>, measure: (text: string) => number): number {
  if (!text) return 0;
  const shape = text.replace(/[0-9]/g, "0");
  let w = measured.get(shape);
  if (w === undefined) { w = measure(text); measured.set(shape, w); }
  return w + 8;
}

/** 흐르던 시간이 빠진 줄을 다시 맞출지. flowed는 그 줄을 맞출 때 흐르는 시간 몫으로 뺀 폭(data-flow, 없으면 NaN).
 * 이미 없어진 줄(다시 그려졌거나 지워짐), 펼친 줄, 흐르는 시간 없이 이미 다시 맞춘 줄(뺀 폭이 없음)은 다시 맞추지 않는다. */
export const reflow = (connected: boolean, open: boolean, flowed: number) => connected && !open && flowed > 0;

/** 흐르는 시간이 있는 줄을 다시 맞출지. 시간이 이 줄로 옮겨 왔거나(came) 글이 바뀌었고(changed), 줄을 맞출 때 뺀 폭(flowed, data-flow)이 그 시간의 폭(wide)과 다를 때만이다.
 * 옮겨 온 줄은 글이 같아도 점 셋 자리를 비운 채일 수 있다. 같은 자릿수면 폭이 같아 매초 맞추지 않고, 펼친 줄은 건드리지 않는다. */
export const refill = (open: boolean, came: boolean, changed: boolean, flowed: string | undefined, wide: number) => !open && (came || changed) && flowed !== String(wide);

/** 흐르는 시간 칸(글 shown, 시작 시각 data-from)을 다시 적을지. 글이 같아도 시작 시각이 다르면 다시 적는다(같은 분에 시작한 다른 묶음). 빈 칸의 시작 시각은 보지 않는다. */
export const outdated = (shown: string | null, from: string | undefined, text: string, since: number) => shown !== text || (!!text && from !== String(since));
/** 시간 칸에 적힌 시작과 끝 시각(data-from, data-to)이 새 시각과 다른지. */
export const moved = (was: { from?: string; to?: string }, from: number, to: number) => was.from !== String(from) || was.to !== String(to);
/** 떠 있는 말풍선의 시각을 다시 적을지. 마우스가 그 시간 위에 있고(over) 시각이 바뀐 때만이라 매초 하는 일은 늘지 않는다. */
export const retip = (over: boolean, was: { from?: string; to?: string }, from: number, to: number) => over && moved(was, from, to);
/** 말풍선이 뜬 시간(over)이 다른 줄로 옮겨 가거나 빠지는지(to가 없음). 마우스는 옛 줄에 남으므로 말풍선을 닫는다. 같은 줄이 다시 그려진 것은 아니다. 앞뒤 모두 줄을 모르면 같은 자리로 보지 않는다. */
export const strayed = (over: boolean, from: string | undefined, to: string | undefined) => over && (from === undefined || from !== to);
/** 떠 있는 시간 말풍선을 매초 어떻게 할지. 그 시간이 화면에 없거나(seen) 비었으면(time) 닫고, 하는 중이라 걸린 시간이 늘었으면 글만 다시 적는다. */
export const ageing = (seen: boolean, time: string | null, shown: string | null, text: string): "close" | "write" | "" => (!seen || !time ? "close" : shown !== text ? "write" : "");
/** 기다린 시간 줄에서 다시 적을 것. 글이 같으면 글은 두지만, 시작과 끝 시각은 글과 따로 본다(다른 채팅의 줄이거나 하루가 넘어 글에 분이 없으면 글이 같아도 시각이 다르다). */
export const anew = (shown: string | null, was: { from?: string; to?: string }, text: string, from: number, to: number) => ({ text: shown !== text, at: moved(was, from, to) });

/** 보던 채팅에 이어 붙일 새 기록인지. epoch이나 감춘 /clear 앞부분(floor)이 바뀌면 처음부터 다시 그린다. take()와 poll()이 같이 쓴다. */
export const sameChat = (a: Seen, b: Seen) => a?.id === b?.id && a?.epoch === b?.epoch && a?.floor === b?.floor;
type Seen = { id: string; epoch: string; floor?: number } | null;

/** take()가 같은 자리의 줄을 바꿔 넣은 뒤 맨 아래로 갈지. 따라가던 중(follow)은 줄이 길어지기 전에 잰 값을 받는다. 위로 올려 읽는 중이면 그대로 둔다. */
export const stick = (follow: boolean, replaced: boolean) => follow && replaced;

/** 펼친 줄의 원문이 늦게 와서 줄이 길어진 뒤 맨 아래로 갈지. held는 take()가 높이를 잡아 둔 줄, byHand는 사람이 방금 눌러 펼친 줄. 다시 그려진 줄(redraw)도 따라가던 중이면 내려간다. */
export const sink = (follow: boolean, held: boolean, byHand: boolean) => follow && (held || !byHand);

/** 받아 둔 원문 가운데 지울 키(오래된 것부터). busy는 지금 받거나 쓰는 중, open은 펼쳐 둔 줄의 것. 둘 다 아닌 것을 count개와 chars글자 아래가 될 때까지 지운다.
 * 펼쳐 둔 줄의 것은 개수로는 지우지 않지만(서로 지우고 다시 받기를 되풀이하지 않게), 다 합쳐 chars를 넘으면 busy가 아닌 것부터 지운다(메모리가 끝없이 늘지 않게). */
export function evict(kept: Map<string, string>, busy: Set<string>, open: Set<string>, count: number, chars: number): string[] {
  const out: string[] = [];
  let n = kept.size, sum = 0;
  for (const v of kept.values()) sum += v.length;
  for (const [k, v] of kept) { if (n <= count && sum <= chars) break; if (!busy.has(k) && !open.has(k)) { out.push(k); n--; sum -= v.length; } }
  for (const [k, v] of kept) { if (sum <= chars) break; if (!busy.has(k) && open.has(k)) { out.push(k); sum -= v.length; } }
  return out;
}

/** 받는 중인 원문은 다시 부르지 않는다. 아직 아무도 받지 않는 키만 start로 한 번에 받고, 받는 중인 키는 그 요청을 같이 기다린다. 끝나면(실패해도) coming에서 뺀다. */
export function share<T>(coming: Map<string, Promise<T>>, keys: string[], start: (keys: string[]) => Promise<T>): Promise<T>[] {
  const all = new Set<Promise<T>>(), fresh = [...new Set(keys)].filter((k) => { const p = coming.get(k); if (p) all.add(p); return !p; });
  if (fresh.length) {
    const p = start(fresh), done = () => { for (const k of fresh) if (coming.get(k) === p) coming.delete(k); };
    for (const k of fresh) coming.set(k, p);
    p.then(done, done); all.add(p);
  }
  return [...all];
}

/** 같이 기다리는 요청이 모두 끝날 때까지 기다린다(하나가 먼저 거절돼도 나머지를 기다린다). 거절된 까닭들을 돌려준다. */
export async function settle(all: Promise<unknown>[]): Promise<unknown[]> {
  return (await Promise.allSettled(all)).flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
}

/** pull()이 same()의 답을 기다리는 한도(밀리초). 워커는 기록 파일이 바쁘면 여는 데만 1초 넘게 걸릴 때가 있어 그보다 길게, 복사는 누른 뒤 5초 안에만 되므로 그보다 짧게 잡는다. */
const SAME_WAIT = 3000;
/** pull()이 ask()의 답 하나를 기다리는 한도(밀리초). Orca는 답이 없는 요청을 30초에 끊는데, 복사를 누른 사람에게는 길다. 조각마다 따로 재므로 조각이 많은 긴 글은 끊기지 않고, 뒤이은 same()의 한도를 더해도 30초보다 짧다. */
const ASK_WAIT = 15_000;
/** ask의 답을 wait까지만 기다린다. 늦으면 false, late가 있으면 그것을 던진다. 늦게 온 답은 거절이어도 버리고, 먼저 끝나면 타이머도 남기지 않는다. */
export async function within<T>(ask: Promise<T>, wait: number, late?: Error): Promise<T | false> {
  let cap: ReturnType<typeof setTimeout> | undefined;
  const over = new Promise<false>((done, fail) => { cap = setTimeout(() => (late ? fail(late) : done(false)), wait); });
  try { return await Promise.race([ask, over]); } finally { clearTimeout(cap); }
}

/** 잘린 글의 전체를 나눠 받는다. ask(from)가 다음 조각을 주고, put에는 끝까지 받은 키만 넣는다. stale()이면 그사이 채팅이 바뀐 것이라 아무것도 넣지 않는다.
 * 다 받았으면 true. 도중에 끊기면(뒤 쪽이 null이거나 요청이 거절되거나 max 글자를 넘음) 끝까지 받은 키만 두고, 이어 받던 키(from.item)는 반만 왔을 수 있어 쓰지 않는다.
 * 워커는 채팅을 옮겼을 때도 null을 주고, 요청이 거절되는 사이에 옮겼을 수도 있다. 그래서 둘 다 same()으로 채팅이 그대로인지 물어, 그대로일 때만 받은 것을 둔다. wait 안에 답이 없으면 그대로인지 모르는 것으로 보고 두지 않는다. 거절된 까닭은 그대로 던진다. ask의 답이 slow 안에 안 와도 거절된 것으로 본다. */
export async function pull(ask: (from?: Texts["next"]) => Promise<Texts | null>, put: (key: string, text: string) => void, stale: () => boolean, same: () => Promise<boolean>, max: number, wait = SAME_WAIT, slow = ASK_WAIT): Promise<boolean> {
  const got = new Map<string, string>();
  let from: Texts["next"], sum = 0;
  const some = () => { if (!stale()) for (const [k, v] of got) if (v && k !== from?.item) put(k, v); };
  do {
    const r = await within(ask(from), slow, new Error("late")).catch(async (e) => { if (got.size && !stale() && await within(same(), wait).catch(() => false)) some(); throw e; });
    if (stale()) return false;
    if (!r) { if (got.size && await within(same(), wait)) some(); return false; }
    for (const [k, v] of Object.entries(r.texts)) { got.set(k, (got.get(k) ?? "") + v); sum += v.length; }
    from = r.next;
  } while (from && sum < max);
  some();
  return !from;
}
