import { ageing, anew, clockReserve, clockWide, dwell, evict, fitCount, flowAt, keep, outdated, pull, refill, reflow, retip, sameChat, sentences, settle, share, sink, spare, stick, strayed, whole1 } from "../src/lines.ts";
import { strings } from "../src/strings.ts";
import { joinParts, lead, type Chat, type Gap, type Item, type Part, type Why } from "../src/parts.ts";
import { kind } from "../src/safe.ts";
import { noticeFor } from "../src/notice.ts";
import type { Update } from "../src/update.ts";
import type { Texts } from "../src/thoughts.ts";
import type { Found, Hit } from "../src/find.ts";

type Line = { key: string; kind: Item["kind"]; text: string; first: boolean; turn: boolean; lead: boolean; parts: Part[]; more: number; moreBad: boolean; cut?: boolean; gap?: Gap; at?: number; ms?: number };
const t = strings(orca.locale);
/** 버그를 알릴 때 붙일 최근 오류의 종류와 개수. 오류 글은 남기지 않는다. 이 패널이 열려 있는 동안만 기억하고 어디에도 보내거나 저장하지 않는다. */
const errors: string[] = [];
function report(e: unknown) {
  if (typeof e !== "string") console.error(e);
  const text = `${new Date().toTimeString().slice(0, 8)} ${typeof e === "string" ? "Error" : kind(e)}`;
  if (errors[errors.length - 1]?.slice(9) !== text.slice(9)) errors.push(text);
  if (errors.length > 20) errors.shift();
}
addEventListener("error", (e) => report(e.error ?? "Error")); addEventListener("unhandledrejection", (e) => report(e.reason));
const $ = (id: string) => document.getElementById(id)!;
const view = $("view"), list = $("list"), now = $("now") as HTMLButtonElement;
const SHOW = 50_000, HUGE = 8_000_000; // 펼쳐서 보여 주는 글자 수, 받아 두는 글자 수
const CHUNK = 40;
const PAGE = 300, MAX = 4000, KEEP = 200; // 따라가는 동안 화면에 두는 줄 수
document.documentElement.lang = t === strings("ko") ? "ko" : "en";
document.querySelectorAll<HTMLElement>("[data-t]").forEach((e) => { e.textContent = String(t[e.dataset.t as "now"]); });
document.querySelectorAll<HTMLElement>("[data-l]").forEach((e) => { e.ariaLabel = String(t[e.dataset.l as "now"]); if (e.tagName === "BUTTON") e.title = e.ariaLabel; });

let chat: Chat | null = null, limit = PAGE, follow = true, busy = false, loadingOlder = false;
let why: Why = "loading", failed = false, gen = 0; // gen: 보던 채팅이 바뀔 때마다 오른다. 늦게 온 옛 답은 버린다.
const of = () => ({ id: chat!.id, epoch: chat!.epoch });
let lines: Line[] = [], drawn = 0, timer: ReturnType<typeof setTimeout> | undefined;

// 설정은 이 PC의 플러그인 저장소에만 남는다.
const saved = (() => { try { return JSON.parse(localStorage.getItem("set") ?? "{}"); } catch { return {}; } })();
const pad = (v: unknown) => (typeof v === "number" ? Math.min(100, Math.max(0, v)) : 18);
/** 빈 시간을 몇 분부터 선으로 보일지. 0은 끔. */
const STEPS = [0, 1, 3, 5, 10, 30, 60], mins = (v: unknown, or: number) => (STEPS.includes(v as number) ? (v as number) : or);
/** 글씨 크기(%)와 줄 간격(열 배)의 1~10단계. 5가 기본이다. */
const SIZES = [80, 85, 90, 95, 100, 110, 120, 130, 145, 160], LINES = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const near = (all: number[], v: number) => all.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)), next = (all: number[], v: number, by: number) => all[all.indexOf(v) + by] ?? v;
/** 저장된 값을 읽는다. 없거나 이상하면 기본값. 빈 값을 넣으면 전부 기본값이다(설정 초기화). */
const settings = (from: any) => ({ size: near(SIZES, Number(from.size) || 100), copy: from.copy !== false, align: ["center", "right"].includes(from.align) ? String(from.align) : "left", left: pad(from.left), right: pad(from.right), link: from.link !== false, brief: from.brief !== false, line: near(LINES, Number(from.line) || 17), quiet: mins(from.quiet, 10), clock: from.clock === true, keep: from.keep === true, tools: from.tools !== false, notice: from.notice !== false, spot: typeof from.spot === "number" ? Math.min(95, Math.max(20, from.spot)) : 76, h24: typeof from.h24 === "boolean" ? from.h24 : !new Intl.DateTimeFormat(orca.locale, { hour: "numeric" }).resolvedOptions().hour12 });
const set = settings(saved ?? {});

/** "3시간 12분 대기". */
function idleText(ms: number) { const m = Math.floor(ms / 60_000); return t.idle(Math.floor(m / 1440), Math.floor(m / 60) % 24, m % 60); }
/** 설정한 시간보다 짧게 기다린 줄은 숨긴다. 줄은 늘 만들어 두므로 설정을 바꿔도 목록을 다시 그리지 않는다. */
function rule(p: HTMLElement) { p.hidden = !set.quiet || Number(p.dataset.ms) < set.quiet * 60_000; }
function waited(p: HTMLElement, from: number, to: number) {
  const text = idleText(to - from);
  p.dataset.ms = String(to - from); rule(p);
  const s = (p.firstElementChild ?? p.appendChild(document.createElement("span"))) as HTMLElement, end = p === waiting ? 0 : to, redo = anew(s.textContent, s.dataset, text, from, end);
  if (redo.text) p.ariaLabel = s.textContent = text;
  if (redo.at) when(s, from, end);
}
/** 시간에 마우스를 올리면 띄울 시작과 끝 시각. 아직 안 끝났으면 to는 0. 그 시간에 말풍선이 떠 있으면 새 시각으로 다시 띄우고, 칸이 안 보이게 됐으면 닫는다. */
function when(e: HTMLElement, from: number, to: number) {
  const again = retip(e === over, e.dataset, from, to);
  e.dataset.from = String(from); e.dataset.to = String(to);
  if (again) { if (e.getClientRects().length) tip(e); else hidePeek(); }
}
/** "5:25 PM"이나 "오후 5:25". 24시간이면 "17:25". */
const bare = (ms: number) => { const d = new Date(ms), h = d.getHours(); return `${set.h24 ? String(h).padStart(2, "0") : h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`; }, pm = (ms: number) => new Date(ms).getHours() >= 12;
function hm(ms: number) { return set.h24 ? bare(ms) : t.ap(bare(ms), pm(ms)); }
const day = (ms: number) => new Date(ms).toDateString(), date = (ms: number) => new Date(ms).toLocaleDateString(orca.locale, { month: "short", day: "numeric" });
/** "5:25–5:31 PM". 같은 분이면 하나만, 오전에서 오후로 넘어가면 양쪽에 다 쓴다. */
function range(from: number, to: number) {
  const a = hm(from), b = hm(to), same = day(from) === day(to);
  return a === b && same ? a : !set.h24 && same && pm(from) === pm(to) ? t.apSpan(bare(from), bare(to), pm(to)) : `${a}–${b}`;
}
/** 시간에 마우스를 올렸을 때: 걸린 시간을 보이고 있으면 시각, 시각을 보이고 있으면 걸린 시간. 오늘이 아니면 날짜도 쓴다. */
function clock(e: HTMLElement) {
  const from = Number(e.dataset.from), to = Number(e.dataset.to), on = day(from) === day(Date.now()) ? "" : `${date(from)} `;
  if (set.clock && e.tagName === "TIME") return on + spent((to || Date.now()) - from);
  return !to ? t.sinceAt(on + hm(from)) : on + (day(from) === day(to) ? range(from, to) : `${hm(from)} – ${date(to)} ${hm(to)}`);
}
/** 줄 끝에 적는 시간. 설정에 따라 걸린 시간이나 시각. to가 없으면 아직 하는 중. */
function timeText(from: number, ms: number, live = false) { const s = spent(ms); return !s || !set.clock ? s : live ? hm(from) : range(from, from + ms); }
/** 걸린 시간. 5초가 안 되면 빈 글. */
function spent(ms = 0) { const s = Math.floor(ms / 1000); return s >= 5 ? t.span(Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60) : ""; }
/** 끝난 생각이나 한 일 뒤에 걸린 시간을 적는다. */
function stamp(p: HTMLElement, l: Line) {
  const text = timeText(l.at ?? 0, l.ms ?? 0), had = p.querySelector<HTMLElement>(":scope > time:not(.flow)");
  // 시간이 확정되면 흐르던 시간은 같은 순간에 뺀다. 한 줄에 시간은 하나다.
  const done = () => { if (l.ms !== undefined && flow.parentElement === p) unflow(); };
  if (!text) { had?.remove(); return done(); }
  if (had) { had.textContent = text; when(had, l.at!, l.at! + l.ms!); return done(); }
  const e = document.createElement("time"); e.textContent = text; when(e, l.at!, l.at! + l.ms!);
  const before = p.querySelector(":scope > .copy, :scope > small, :scope > .dots"); if (before) before.before(e); else p.append(e);
  done();
}
const toLines = (items: Item[]): Line[] =>
  items.flatMap((it): Line[] =>
    it.gap ? [{ key: it.id, kind: "gap", text: idleText(it.gap.to - it.gap.from), first: false, turn: false, lead: true, parts: [], more: 0, moreBad: false, gap: it.gap }] :
    it.kind !== "thought" ? [{ key: it.id, kind: it.kind, text: it.kind === "work" ? joinParts(it.parts ?? [], it.more ?? 0, t) : it.text, first: false, turn: it.turn, lead: true, parts: it.parts ?? [], more: it.more ?? 0, moreBad: !!it.moreBad, cut: !!it.cut, at: it.at, ms: it.ms }]
    : sentences(it.text).map((s, i, all) => ({ key: `${it.id}#${i}`, kind: "thought", text: s.text, first: i === 0, turn: i === 0 && it.turn, lead: s.lead, parts: [], more: 0, moreBad: false, cut: !!it.cut && i === all.length - 1, ...(i === all.length - 1 && { at: it.at, ms: it.ms }) })));

/** 한 줄에 들어가는 만큼 최근 것부터 보여 주고, 못 들어간 개수만 "외 N개"로 적는다. */
const ink = document.createElement("canvas").getContext("2d")!;
/** 시간 글은 화면에서 숫자 폭을 모두 같게(tabular-nums) 그리는데 캔버스에는 그 설정이 없다. 그래서 시간의 폭은 화면처럼 그려 잰다. */
const ruler = document.createElement("time"), measured = new Map<string, number>();
ruler.style.cssText = "position: absolute; visibility: hidden; white-space: nowrap; font-weight: 400; font-variant-numeric: tabular-nums";
const timeWide = (text: string) => clockWide(text, measured, (s) => { ruler.textContent = s; document.body.append(ruler); const w = ruler.getBoundingClientRect().width; ruler.remove(); return w; });
/** 점 셋과 그 옆 시간(text)의 폭. 점은 글자가 아니라 그려 넣은 것이라 화면의 점 셋을 그대로 복제해 잰다. */
const dotsWide = (text: string) => clockWide(`${text}.....`, measured, () => {
  const box = dots.cloneNode(true) as HTMLElement; box.querySelector(".copy")?.remove(); box.querySelector("time")!.textContent = text;
  box.style.cssText = `position: absolute; visibility: hidden; font-size: ${ruler.style.fontSize}; --size: ${set.size / 100}`;
  document.body.append(box); const w = box.getBoundingClientRect().width; box.remove(); return w;
});
let room = 0;
function measure() {
  const css = getComputedStyle(list);
  ink.font = `${12 * set.size / 100}px ${getComputedStyle(document.body).fontFamily}`;
  ruler.style.fontSize = `${12 * set.size / 100}px`; measured.clear();
  room = list.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 32;
}
/** 펼쳐 둔 한 일 줄. */
const opened = new Set<string>(), whole = new Map<string, string>();
/** 받는 중인 원문(그 채팅의 gen에서만 같이 기다린다)과, 지금 load가 받거나 쓰는 중인 키의 수. */
let coming = new Map<string, Promise<boolean>>(), comingAt = gen;
/** 워커에 보내고 아직 답이 없는 요청. pull()이 기다리다 포기해도 워커는 계속 읽으므로, 같은 채팅에서 똑같이 다시 물으면 새로 보내지 않고 그 답을 같이 기다린다. */
const asking = new Map<string, Promise<Texts | null>>();
const inUse = new Map<string, number>();
/** 펼쳐 둔 줄의 원문 키. 지우지 않고 남긴다(poll의 미리 받기와 줄마다의 load가 서로 지우고 다시 받기를 되풀이하지 않게). */
const openKeys = () => new Set(lines.flatMap((l) => (!opened.has(l.key) ? [] : l.kind === "ask" ? [l.key] : l.parts.flatMap((x) => x.cut ?? []))));
/** 잘린 글의 전체를 받아 둔다. 그사이 채팅이 바뀌었거나 못 받은 것이 있으면 false. 받는 중인 것은 다시 부르지 않고 같이 기다린다.
 * 같이 기다리는 요청이 모두 끝난 뒤에 본다. 필요한 키를 다 받았으면 다른 키의 요청이 거절됐어도 성공이고, 못 받은 키가 있으면 거절된 까닭을 던진다. */
async function load(keys: string[]): Promise<boolean> {
  const at = gen;
  if (keys.every((k) => whole.has(k))) return true;
  if (!chat) return false;
  if (comingAt !== gen) { coming = new Map(); comingAt = gen; }
  for (const k of keys) inUse.set(k, (inUse.get(k) ?? 0) + 1);
  try {
    const refused = await settle(share(coming, keys.filter((k) => !whole.has(k)), receive));
    if (at !== gen) return false;
    const ok = keys.every((k) => whole.has(k));
    for (const k of evict(whole, new Set(inUse.keys()), openKeys(), 60, HUGE)) whole.delete(k);
    if (!ok && refused.length) throw refused[0];
    return ok;
  } finally { for (const k of keys) { const n = inUse.get(k)! - 1; if (n) inUse.set(k, n); else inUse.delete(k); } }
}
async function receive(need: string[]): Promise<boolean> {
  const at = gen, ask = { ...of(), items: need };
  const full = (more: object) => { const input = { ...ask, ...more }; return share(asking, [`${at} ${JSON.stringify(input)}`], () => orca.plugin.request("full", input) as Promise<Texts | null>)[0]!; };
  // HUGE 글자를 넘겨 끊겨도 끝까지 받은 키는 남긴다(다음에 처음부터 다시 받지 않게).
  // 빈 목록을 물으면 워커는 그 채팅이 지금 채팅일 때만 null이 아닌 답을 준다. 옮겨서 거절된 null이면 받던 글은 쓰지 않는다.
  const same = async () => !!(await full({ items: [] }).catch(() => null));
  return pull((from) => full(from ? { from } : {}), (k, v) => { whole.set(k, v); }, () => at !== gen, same, HUGE);
}
/** 펼쳐 보여 줄 만큼만. 아주 긴 글을 다 그리면 화면이 멈춘다. 복사는 전체 글을 쓴다. */
const brief = (s: string) => (s.length > SHOW ? `${s.slice(0, SHOW)}…\n(${t.tooLong})` : s);
function nameOf(part: Part) { const a = document.createElement("button"); a.className = "file"; a.textContent = part.text; a.title = a.dataset.path = part.file!; return a; }
function piece(part: Part, prev?: Part, all = false): HTMLElement {
  const b = document.createElement("b"); if (part.bad) b.className = "bad";
  b.append(lead(part, prev, t));
  if (part.file) b.append(nameOf(part));
  else b.append(brief((all && part.cut && whole.get(part.cut)) || part.text || t.toolUse));
  return b;
}
function fit(p: HTMLElement, l: Line) {
  const open = opened.has(l.key), tri = p.querySelector<HTMLButtonElement>(".tri")!, only = (on: boolean) => { p.classList.toggle("one", on); tri.disabled = on; };
  p.classList.toggle("open", open); only(false); tri.setAttribute("aria-expanded", String(open));
  if (!open) p.style.minHeight = "";
  // 복사 단추가 새로 그릴 글이나 "외 N개" 안에 있었으면 지우지 않고 다시 그린 줄의 제자리로 옮긴다.
  const had = !!p.querySelector("span")?.contains(copy) || !!p.querySelector("em")?.contains(copy), keepCopy = () => { if (had) { spot(p).append(copy); dock(p); } };
  if (open) {
    p.querySelector("em")?.remove(); const span = p.querySelector("span")!; span.title = "";
    span.replaceChildren(...l.parts.map((x) => piece(x, undefined, true)));
    const need = l.parts.flatMap((x) => (x.cut && !whole.has(x.cut) ? [x.cut] : []));
    // minHeight는 take()가 늦는 원문을 기다리며 앞 높이를 잡아 둔 것. 원문이 오거나 못 받으면 푼다.
    // 따라가던 중이면 맨 아래로 간다. 잡아 둔 높이가 없는 redraw()의 줄도 같다. 사람이 눌러 펼친 그 요소(data-hand)는 읽으려고 펼친 것이라 움직이지 않는다.
    // 다시 그리면 element()가 새 요소를 만들어 data-hand가 없으므로, 펼치기를 누른 경우와 다시 그린 경우가 갈린다.
    if (need.length) load(need).catch((e) => { report(e); return false; }).then((ok) => {
      if (!opened.has(l.key) || !p.isConnected) return;
      const top = view.scrollTop, held = p.style.minHeight; p.style.minHeight = "";
      // 요청이 거절됐어도 이 줄의 원문을 다 받았으면 원문으로 그린다.
      if (ok || need.every((k) => whole.has(k))) fit(p, l);
      view.scrollTop = top; if (sink(follow, !!held, p.dataset.hand !== undefined)) toBottom(false);
    });
    else p.style.minHeight = "";
    if (l.more) { const b = document.createElement("b"); b.textContent = t.more(l.more); span.prepend(b); }
    keepCopy();
    return;
  }
  // 지금 하는 줄은 점 셋과 늘어나는 시간이 들어갈 자리를 미리 비운다. 도는 중에 사람이 보낸 글이 뒤에 와서 시간만 이 줄에 남는 동안은 그 시간이 지금 차지하는 폭만 비운다(reserve).
  // 그 시간이 도는 동안 길어지면 tick()이 이 줄을 다시 맞춘다(data-flow는 여기서 뺀 폭).
  const how = clockReserve(l, lines, drawn, set.tools, !!chat?.since, chat?.state === "done"), running = set.clock ? hm(chat?.since ?? Date.now()) : t.span(0, 59, 59);
  const wide = how === "time" ? timeWide(timeText(l.at ?? 0, l.ms ?? 0)) : how === "dots" ? dotsWide(running) : 0;
  const flowText = how === "flow" ? timeText(chat!.since!, Date.now() - chat!.since!, true) : "", now = timeWide(flowText);
  if (how === "flow") p.dataset.flow = String(now); else delete p.dataset.flow;
  const n = fitCount(l.parts.length, (k) => ink.measureText(joinParts(l.parts.slice(-k), l.more + l.parts.length - k, t)).width, spare(room, how, wide, now));
  // 한 가지 일이 한 줄에 다 들어가면 펼칠 것이 없다(시간 옆에서 말줄임으로 잘리면 펼칠 수 있게 시간 자리는 뺀다).
  only(l.parts.length === 1 && !l.more && !l.parts[0]!.cut && whole1(ink.measureText(joinParts(l.parts, 0, t)).width, room, how, wide, now));
  const shown = l.parts.slice(-n), rest = l.more + l.parts.length - n, span = p.querySelector("span")!;
  span.replaceChildren(); span.title = l.text;
  shown.forEach((part, i) => {
    if (i) span.append(" · ");
    span.append(piece(part, shown[i - 1]));
  });
  p.querySelector("em")?.remove();
  if (rest) { const em = document.createElement("em"); em.textContent = t.more(rest); em.title = l.text; if (l.moreBad || l.parts.slice(0, -n).some((x) => x.bad)) em.className = "bad"; span.after(em); }
  keepCopy();
}
/** 내가 보낸 글: 누르면 줄바꿈까지 전체를 펼치고 다시 누르면 한 줄로 접는다. */
function bubble(p: HTMLElement, l: Line) {
  const s = p.querySelector("span")!, open = opened.has(l.key);
  p.classList.toggle("open", open); s.setAttribute("aria-expanded", String(open));
  // 같이 보낸 사진은 파일 이름처럼 올리면 미리 보고 누르면 연다.
  s.replaceChildren(...brief((open && whole.get(l.key)) || l.text).split(/(\[Image #\d+\])/).map((x) => { const part = l.parts.find((q) => q.text === x && q.file); return part ? nameOf(part) : x; }));
  s.title = open ? "" : l.text;
}
/** 말풍선이 세 줄에서 잘렸는지. */
const folded = (s: HTMLElement) => s.scrollHeight > s.clientHeight + 1;
function flip(p: HTMLElement, l: Line) {
  const s = p.querySelector("span")!;
  if (!opened.has(l.key) && !l.cut && !folded(s)) return;
  if (!opened.delete(l.key)) opened.add(l.key);
  const draw = () => { const top = view.scrollTop; bubble(p, l); view.scrollTop = top; if (view.scrollHeight - view.clientHeight - top > 24) { follow = false; now.hidden = false; } };
  draw();
  if (l.cut && opened.has(l.key)) void load([l.key]).then((ok) => { if (ok && opened.has(l.key) && p.isConnected) draw(); }, report);
}
function refit() {
  const was = room; measure();
  if (was === room) return;
  // 화면 밖의 묶음은 보일 때 맞춘다.
  for (const e of list.children) if (!e.classList.contains("chunk")) refitIn(e); else if (shownChunks.has(e)) refitIn(e);
}
const shownChunks = new WeakSet<Element>(), fitted = new WeakMap<Element, number>();
function refitIn(box: Element) {
  fitted.set(box, room);
  const works = box.matches(".work") ? [box as HTMLElement] : [...box.querySelectorAll<HTMLElement>(".work")];
  if (!works.length) return;
  for (const p of works) { const l = lines.find((x) => x.key === p.dataset.key); if (l) fit(p, l); }
}

/** 쏟아진 글을 줄인 묶음. shown은 남긴 줄, last 뒤에 "외 N문장"을 붙인다. */
type Fold = { shown: Set<string>; last: string; count: number; long?: boolean };
const folds = new Map<string, Fold>();
/** 이 채팅에서 접힌 글을 한 번이라도 펼쳤는지. 펼쳤으면 그 뒤로 들어오는 글은 접지 않는다. */
let unfolded = false;
function unfolder(f: Fold): HTMLElement {
  const b = document.createElement("button"); b.className = "unfold"; b.textContent = f.count ? t.unfold(f.count) : t.unfoldLong;
  b.addEventListener("click", () => {
    const at = b.getBoundingClientRect().top;
    unfolded = true;
    for (const [k, v] of folds) if (v === f) folds.delete(k);
    list.querySelectorAll<HTMLElement>(".skip, .clip").forEach((e) => { if (!folds.has(e.dataset.key!)) e.classList.remove("skip", "clip"); });
    // 펼치면 읽기 시작할 첫 줄이 보이게 하고 따라가기를 멈춘다.
    pin(); follow = false; now.hidden = false; view.scrollTop += Math.min(0, at - b.getBoundingClientRect().top) ; b.remove();
  });
  return b;
}
/** 반 페이지에 들어가는 글자 수와 한 줄 글자 수. 글자 폭은 언어마다 달라 실제 글로 잰다. */
function half(sample: string) {
  const px = 15.5 * set.size / 100, perLine = Math.max(12, Math.floor((room + 32) * 0.88 / (ink.measureText(sample).width / Math.max(1, sample.length) * 15.5 / 12 || px * 0.55)));
  return { perLine, chars: Math.floor(view.clientHeight * Math.min(0.5, set.spot / 100 - 0.1) / (px * set.line / 10 + set.line - 7)) * perLine };
}

/** 찾아간 줄. 잠깐 칠해 두는 동안 목록을 다시 그려도 그대로 남는다. */
let lit = "", dim: ReturnType<typeof setTimeout> | undefined;
function element(l: Line, animate: boolean): HTMLElement {
  const p = document.createElement("p");
  const fold = l.kind === "thought" ? folds.get(l.key) : undefined;
  p.className = l.kind + (fold ? (fold.shown.has(l.key) ? " clip" : " skip") : "") + (l.first ? " first" : "") + (l.turn ? " turn" : "") + (fresh.has(l.key) ? " fresh" : "") + (l.key === lit ? " found" : "") + (animate ? " in" : "");
  p.dataset.key = l.key;
  if (l.kind === "work") {
    const tri = document.createElement("button"); tri.className = "tri"; tri.ariaLabel = tri.title = t.expand; tri.innerHTML = '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>';
    p.append(tri, document.createElement("span")); fit(p, l); stamp(p, l); return p; }
  if (l.gap) { p.setAttribute("role", "separator"); waited(p, l.gap.from, l.gap.to); return p; }
  if (l.kind === "ask") { const s = document.createElement("span"); s.tabIndex = 0; s.setAttribute("role", "button"); p.append(s); bubble(p, l); return p; }
  l.text.split(/`([^`]+)`/).forEach((t, i) => { if (i % 2) { const c = document.createElement("code"); c.textContent = t; p.append(c); } else if (t) p.append(t); });
  if (l.cut) { const s = document.createElement("small"); s.textContent = t.tooLong; p.append(s); }
  stamp(p, l);
  return p;
}

// 글을 끌어 고르는 동안과 고른 글이 남아 있는 동안에는 새 줄을 붙이지 않고 화면도 움직이지 않는다. 다른 곳을 눌러 고르기가 풀리면 밀린 줄을 잇는다.
let pressing = false;
const holding = () => { if (pressing) return true; const s = getSelection(); return !!s && !s.isCollapsed && s.rangeCount > 0 && s.getRangeAt(0).intersectsNode(list); };
const toBottom = (smooth: boolean) => holding() || view.scrollTo({ top: view.scrollHeight, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });

/** 지금 생각만 또렷하게. 답변이 끝나면 전부 흐려지고 `_`가 깜빡인다. */
function mark() {
  const caughtUp = drawn >= lines.length, done = chat?.state === "done" && caughtUp;
  const all = list.querySelectorAll<HTMLElement>(".thought:not(.skip), .ask, .gap:not([hidden])"), tail = all[all.length - 1], last = tail?.classList.contains("thought") ? tail : undefined;
  list.querySelectorAll(".now").forEach((e) => { if (e !== last || done) e.classList.remove("now"); });
  if (last && !done) last.classList.add("now");
  const cur = list.querySelector(".cursor");
  if (done && all.length && !cur) { const p = document.createElement("p"); p.className = "cursor"; p.setAttribute("aria-label", t.doneAria); p.innerHTML = "<i>_</i>"; list.append(p); }
  else if (!done) cur?.remove();
  // 일하는 동안은 마지막 문장 뒤에서 점 셋이 차례로 깜빡인다.
  const about = !chat || done ? "" : t[chat.state === "done" ? "thinking" : chat.state];
  // 한 일이 마지막이면 그 줄 끝에, 방금 질문을 보내 아직 생각이 없으면 그 아래 새 줄에 둔다.
  const rows = list.querySelectorAll<HTMLElement>(`p[data-key]:not(.skip, [hidden]${set.tools ? "" : ", .work"})`), end = rows[rows.length - 1];
  const home = end?.classList.contains("work") ? end : last ?? (tail ? list : undefined);
  if (home && about) {
    dots.title = about;
    if (dots.parentElement !== home || (home === list && !chat?.idle && list.lastElementChild !== dots)) {
      // 점 셋 위에 복사 단추가 있었으면 unflow()처럼 지우지 않고 원래 줄의 제자리로 옮긴다.
      const row = dots.parentElement, had = dots.contains(copy), key = (home === list ? end : home)?.dataset.key;
      if (strayed(!!over && over === dots.querySelector("time"), dotsAt, key)) hidePeek();
      dotsAt = key;
      home.append(dots);
      if (had && row?.isConnected && row !== list) { spot(row).append(copy); dock(row); } else if (had) copy.remove();
    }
  } else dots.remove();
  pin(); tick();
  status("", done ? t.doneAria : about);
}

const dots = document.createElement("span");
dots.className = "dots"; dots.setAttribute("aria-hidden", "true"); dots.innerHTML = "<i></i><i></i><i></i><time></time>";
/** 점 셋이 붙은 줄의 키. 목록 바로 아래에 있으면 그 위 마지막 줄의 것이라, 새 글 밑으로 밀리면 바뀌고 목록을 다시 그려도 제자리면 그대로다. */
let dotsAt: string | undefined;
/** 도는 중에 사람이 보낸 글이 와도 도구 묶음 줄에서 흐르는 시간. 그 줄의 시간이 확정되면 stamp()가 따로 적고 이것은 뺀다. 복사 단추가 안에 붙을 수 있어 글은 첫 글자 마디만 바꾼다. 기록을 못 읽는 동안에는 점 셋의 시간처럼 숨긴다(.stale .flow). */
const flow = document.createElement("time"); flow.className = "flow"; flow.append("");
/** 흐르는 시간을 뺀다. 복사 단추가 그 안에 있었으면 지우지 않고 같은 줄의 제자리로 옮긴다(마우스가 단추 위에 있어도 그대로 눌린다).
 * 그 시간 몫으로 비워 둔 폭은 줄을 다시 맞춰 돌려준다. 시간이 확정돼 이미 다시 맞춘 줄, 없어진 줄, 펼친 줄은 두지 않는다(reflow).
 * 다시 맞추면 글이 새로 그려지므로 복사 단추는 그 뒤에 제자리로 옮긴다. to는 곧 옮겨 갈 줄의 키. */
function unflow(to?: string) {
  const row = flow.parentElement, had = flow.contains(copy);
  if (strayed(over === flow, row?.dataset.key, to)) hidePeek();
  flow.remove();
  if (row && reflow(row.isConnected, opened.has(row.dataset.key ?? ""), Number(row.dataset.flow))) { const l = lines.find((x) => x.key === row.dataset.key); if (l) fit(row, l); }
  if (row?.isConnected && had) { spot(row).append(copy); dock(row); }
}
/** 흐르는 시간들을 적고, 떠 있는 시간 말풍선을 거기에 맞춘다. */
function tick() {
  times();
  const a = over as HTMLElement | null;
  if (!a?.dataset.from) return;
  const text = clock(a), next = ageing(a.getClientRects().length > 0, a.textContent, peek.textContent, text);
  if (next === "close") hidePeek(); else if (next) tip(a);
}
/** 마지막 생각이 얼마나 이어지고 있는지. 금방 지나가는 생각에는 안 띄운다. */
function times() {
  const at = flowAt(lines, drawn, set.tools, !!chat?.since);
  const el = dots.querySelector<HTMLElement>("time")!, s = dots.isConnected && at === "dots" ? Date.now() - chat!.since! : 0, text = timeText(chat?.since ?? 0, s, true);
  const row = typeof at === "number" ? list.querySelector<HTMLElement>(`p.work[data-key="${CSS.escape(lines[at]!.key)}"]`) : null, ft = row ? timeText(chat!.since!, Date.now() - chat!.since!, true) : "";
  wait4();
  const since = chat?.since ?? 0, old = outdated(el.textContent, el.dataset.from, text, since), oldFlow = () => outdated(flow.firstChild!.textContent, flow.dataset.from, ft, since);
  if (!old && (row && ft ? flow.parentElement === row && !oldFlow() : !flow.isConnected)) return;
  const tall = list.scrollHeight;
  if (!row || !ft) unflow();
  else {
    const came = flow.parentElement !== row, changed = flow.firstChild!.textContent !== ft;
    if (came) { unflow(row.dataset.key); const before = row.querySelector(":scope > .copy, :scope > small, :scope > .dots"); if (before) before.before(flow); else row.append(flow); }
    if (changed) flow.firstChild!.textContent = ft;
    // 시간이 이 줄로 옮겨 왔거나, 길어지거나 짧아져 폭이 바뀌면 보이는 일의 수와 펼치기 단추를 다시 맞춘다.
    const l = lines[at as number]!;
    if (refill(opened.has(l.key), came, changed, row.dataset.flow, timeWide(ft))) fit(row, l);
    if (oldFlow()) when(flow, since, 0); // 떠 있는 말풍선이 새 자리에 뜨게 글과 줄을 맞춘 뒤에 적는다.
  }
  if (old) { if (el.textContent !== text) el.textContent = text; if (text) when(el, since, 0); }
  if (follow && list.scrollHeight !== tall) toBottom(false);
}
/** 지금 사람을 기다리는 중이면 맨 아래에 기다린 시간을 센다. 답을 보내면 기록에서 온 같은 줄로 바뀐다. */
const waiting = document.createElement("p"); waiting.className = "gap"; waiting.setAttribute("role", "separator");
function wait4() {
  const from = chat?.idle, tall = list.scrollHeight;
  if (!from || !lines.length || drawn < lines.length) { waiting.remove(); return; }
  waited(waiting, from, Math.max(from, Date.now()));
  if (waiting.hidden) { waiting.remove(); return; }
  const cur = list.querySelector(".cursor");
  if (cur ? cur.previousElementSibling !== waiting : list.lastElementChild !== waiting) { if (cur) cur.before(waiting); else list.append(waiting); }
  if (follow && list.scrollHeight !== tall) toBottom(false);
}
/** 무엇을 하는 중인지(about)는 화면 읽기에만 알린다. */
function status(text: string, about = "") {
  if (failed) { text = chat ? t.stale : t.readFailed; about = ""; }
  const s = $("state"); s.title = failed ? t.readFailed : "";
  if (s.dataset.text === text + about) return;
  s.dataset.text = text + about; s.textContent = text;
  if (about) { const sr = document.createElement("span"); sr.className = "sr"; sr.textContent = about; s.append(sr); }
}

function redraw() {
  clearTimeout(timer); timer = undefined;
  // 그리기 전에 다 그린 것으로 둔다: fit()이 점 셋이 붙을 마지막 줄을 drawn으로 안다.
  drawn = lines.length;
  const all = lines.flatMap((l) => { const f = folds.get(l.key); return f?.last === l.key && (f.count || f.long) ? [element(l, false), unfolder(f)] : [element(l, false)]; });
  // 끝의 줄은 자주 바뀌므로 그대로 두고, 그 앞은 CHUNK개씩 묶는다.
  const packs: HTMLElement[] = [];
  if (all.length > 600) while (all.length > 200) { const d = document.createElement("div"); d.className = "chunk"; d.append(...all.splice(0, CHUNK)); fitted.set(d, room); packs.push(d);
    d.addEventListener("contentvisibilityautostatechange", (e) => { if ((e as ContentVisibilityAutoStateChangeEvent).skipped) { shownChunks.delete(d); return; } shownChunks.add(d); if (fitted.get(d) !== room) refitIn(d); }); }
  list.replaceChildren(...packs, ...all);
  if (!lines.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = chat?.floor ? t.cleared : chat || why === "empty" ? t.noThoughts : why === "none" ? t.noChat : t[why]; list.replaceChildren(p); }
  else if (chat?.capped && !follow) { const p = document.createElement("p"); p.className = "empty"; p.textContent = t.capped; list.prepend(p); }
  mark();
}

/** 한꺼번에 쏟아진 새 글. 어디서부터 새 글인지 첫 줄에 점을, 끝까지 옆줄을 긋는다. 다 읽었을 만큼 지난 뒤 다음 글이 오면 지운다. */
const fresh = new Set<string>(), SAME_BURST = 4000;
let freshAt = 0, readBy = 0;
const rail = $("rail");
/** 표시를 서서히 지운다. */
function unmark() { fresh.clear(); list.querySelectorAll(".fresh").forEach((e) => e.classList.remove("fresh")); pin(); }
function burst(wait: Line[]) {
  const t = performance.now();
  if (t - freshAt > SAME_BURST) { unmark(); readBy = 0; }
  freshAt = t; readBy = Math.max(readBy, t) + Math.max(SAME_BURST, wait.reduce((n, l) => n + (l.kind === "thought" ? l.text.length : 0), 0) * 70);
  wait.forEach((l) => fresh.add(l.key));
}
/** 새 글 가운데 화면에 나와 있는 첫 줄의 점부터 마지막 줄까지 선 하나를 놓는다. 줄마다 긋지 않으므로 사이에 무엇이 와도 끊기지 않는다. */
function pin() {
  const on = list.querySelectorAll<HTMLElement>(`.fresh:not(.skip, [hidden]${set.tools ? "" : ", .work"})`), a = on[0], z = on[on.length - 1];
  rail.classList.toggle("on", !!a); rail.dataset.from = a?.dataset.key ?? "";
  if (!a) return;
  // 첫 줄 글자의 가운데 높이에서 시작한다.
  const css = getComputedStyle(a), line = a.classList.contains("thought") ? parseFloat(css.paddingTop) + parseFloat(css.lineHeight) / 2 : 9 * set.size / 100 + (a.classList.contains("ask") ? 6 : 0);
  const top = a.getBoundingClientRect().top + line, box = getComputedStyle(list), right = set.align === "right", gap = parseFloat(right ? box.paddingRight : box.paddingLeft), x = `${gap - Math.min(12, gap - 2)}px`;
  rail.style.top = `${top - list.getBoundingClientRect().top}px`; rail.style.height = `${Math.max(0, z!.getBoundingClientRect().bottom - top)}px`;
  rail.style.left = right ? "auto" : x; rail.style.right = right ? x : "auto";
}
/** 새 줄들을 움직이지 않고 한 번에 서서히 띄운다. 화면에 보이는 줄만. */
function appear(added: HTMLElement[]) {
  const box = view.getBoundingClientRect();
  for (const e of added) { const r = e.getBoundingClientRect(); if (r.height && r.bottom > box.top && r.top < box.bottom) e.animate({ opacity: [0, 1] }, { duration: 300, easing: "ease-out" }); }
}

/** 새 줄을 하나씩 올린다. */
function play() {
  timer = undefined;
  // 복사 아이콘을 누르려는 동안에는 줄이 밀리지 않게 잠깐 기다린다.
  if (holding() || list.querySelector(".copy:hover, .file:hover, .folder:hover")) { timer = setTimeout(play, 300); return; }
  if (drawn >= lines.length) return mark();
  list.querySelector(".cursor")?.remove(); waiting.remove(); list.querySelector(".empty")?.remove();
  // 한꺼번에 많이 밀리면 마지막 세 줄만 남기고 나머지는 움직임 없이 한 번에 붙인다.
  const wait = lines.slice(drawn), { chars, perLine } = half(wait.filter((l) => l.kind === "thought").map((l) => l.text).join(" ").slice(0, 400));
  const flood = set.brief && !unfolded && follow &&wait.reduce((n, l) => n + (l.kind === "thought" ? l.text.length : 0), 0) > chars;
  if (flood) {
    const kept = keep(wait, chars, perLine), count = wait.length - kept.size;
    const f: Fold = { shown: new Set([...kept].map((i) => wait[i]!.key)), last: wait[wait.length - 1]!.key, count };
    wait.forEach((l) => { if (l.kind === "thought" || l.key === f.last) folds.set(l.key, f); });
    burst(wait); drawn = lines.length; const added = wait.map((l) => element(l, false));
    list.append(...added);
    // 잘린 줄이 없고 빠진 문장도 없으면 펼칠 것이 없다.
    f.long = [...list.querySelectorAll<HTMLElement>(".clip")].some((e) => f.shown.has(e.dataset.key!) && e.scrollHeight > e.clientHeight + 2);
    if (count || f.long) { const b = unfolder(f); list.append(b); added.push(b); }
    mark(); toBottom(false); appear(added);
    timer = setTimeout(play, dwell("", 0, false)); return;
  }
  const rush = wait.length > 5;
  if (rush) { burst(wait); const added = wait.slice(0, -3).map((x) => element(x, false)); list.append(...added); drawn = lines.length - 3; if (follow) toBottom(false); appear(added); }
  else if (fresh.size && !fresh.has(lines[drawn]!.key)) { const at = performance.now(); if (at - freshAt <= SAME_BURST) fresh.add(lines[drawn]!.key); else if (at > readBy) unmark(); }
  const l = lines[drawn++]!;
  list.append(element(l, !rush)); mark();
  if (follow) toBottom(!rush);
  timer = setTimeout(play, l.kind !== "thought" ? 120 : dwell(l.text, lines.length - drawn, chat?.state === "done"));
}

function take(next: Chat | null) {
  const same = sameChat(chat, next), old = lines;
  // 고르는 중이면 같은 채팅의 새 기록은 손대지 않는다. chat.rev가 그대로라 다음 확인에서 다시 받는다.
  if (same && holding()) return;
  chat = next; lines = next ? toLines(next.items) : [];
  if (!same || (follow && limit === PAGE)) lines = lines.slice(-KEEP);
  $("bot").textContent = next?.bot ?? ""; $("title").textContent = next?.title ?? "";
  if (!same) { getSelection()?.removeAllRanges(); pressing = false; home = null; follow = true; now.hidden = true; limit = PAGE; loadingOlder = false; gen++; unmark(); folds.clear(); unfolded = false; whole.clear(); opened.clear(); shots.clear(); hidePeek(); copy.remove(); folder.remove(); forget(); shut(); redraw(); return toBottom(false); }
  if (next?.rev.endsWith(`:${limit}`)) loadingOlder = false;
  // 앞쪽에 지난 생각이 더 붙었으면 읽던 자리를 그대로 둔다.
  if (old.length && lines.findIndex((l) => l.key === old[0]!.key) > 0) { const gap = view.scrollHeight - view.scrollTop; redraw(); view.scrollTop = view.scrollHeight - gap; return; }
  // 이미 그린 줄이 그대로면 뒤만 잇고, 앞이 잘려 나갔거나 달라졌으면 그 자리만 고친다.
  const start = lines.length && old.length ? old.findIndex((l) => l.key === lines[0]!.key) : -1;
  if (start < 0) { redraw(); if (follow) toBottom(false); return; }
  if (start > drawn) { redraw(); if (follow) toBottom(false); return; }
  const kept = old.slice(start, drawn), els = [...list.querySelectorAll<HTMLElement>("p[data-key]")];
  // 따라가는 중이면 밀려난 앞줄을 화면에서도 빼서 오래 켜 두어도 무거워지지 않게 한다.
  if (start > 0 && follow) { els.splice(0, start).forEach((e) => { folds.delete(e.dataset.key!); e.remove(); }); while (list.firstElementChild?.matches(".unfold")) list.firstElementChild.remove(); drawn -= start; toBottom(false); }
  else if (start > 0) lines = [...old.slice(0, start), ...lines];
  const from = follow ? 0 : start;
  // 바꿔 넣은 뒤 맨 아래로 갈지는 따라가는 중인지로 정한다. follow는 scroll 이벤트와 누르기 처리에서만 바뀌고 이 안에서는 그대로다.
  const was = follow;
  let replaced = false;
  for (let i = 0; i < kept.length; i++) {
    const at = from + i, a = old[start + i]!, b = lines[at];
    if (!b || b.key !== a.key) { redraw(); if (follow) toBottom(false); return; }
    if (b.text !== a.text || b.parts.some((x, n) => x.file !== a.parts[n]?.file || x.bad !== a.parts[n]?.bad || x.cut !== a.parts[n]?.cut)) { const e = element(b, false); if (opened.has(b.key) && b.parts.some((x) => x.cut && !whole.has(x.cut))) e.style.minHeight = `${els[at]?.offsetHeight ?? 0}px`; if (els[at]?.classList.contains("now")) e.classList.add("now"); replaced ||= !!els[at]; els[at]?.replaceWith(e); }
    else if (b.ms !== a.ms && els[at]) { if (b.kind === "work") fit(els[at]!, b); stamp(els[at]!, b); }
  }
  if (timer === undefined) play(); else mark();
  // 원문이 이미 있으면 fit()은 내려가지 않고, 새 줄이 없으면 play()도 내려가지 않는다.
  if (stick(was, replaced)) toBottom(false);
}

/** 지금 보는 채팅을 확인하지 못하는 동안: 남은 글은 흐리게 두고 누르기, 복사, 파일, 새 내보내기를 막는다. 받던 글은 버린다. */
function fail(on: boolean) {
  if (on && !failed) { gen++; hidePeek(); copy.remove(); folder.remove(); }
  failed = on; list.inert = hits.inert = on; list.classList.toggle("stale", on); hits.classList.toggle("stale", on); label();
  if (on) return;
  if (!bar.hidden && (!hits.hidden || query.value.trim() !== found)) void search();
  // 펼치다 만 줄은 다시 받는다.
  list.querySelectorAll<HTMLElement>("p.open").forEach((p) => {
    const l = lines.find((x) => x.key === p.dataset.key); if (!l) return;
    if (l.kind === "work") fit(p, l); else if (l.cut) void load([l.key]).then((ok) => { if (ok && p.isConnected && opened.has(l.key)) bubble(p, l); }, report);
  });
}

// 한 번 확인하는 데 걸린 시간의 15배는 쉰다. 긴 기록을 펼쳤거나 느린 컴퓨터에서도 전체 시간의 6% 남짓만 쓴다.
// 확인하는 사이에 채팅을 옮겼으면(again) 쉬지 않고 바로 한 번 더 본다.
// 옮겼다는 알림이 Orca의 지금 작업 공간 값보다 먼저 올 수 있어, 옮긴 뒤 3초(eager)는 쉬지 않는다.
let rest = 0, again = false, eager = 0;
async function poll(calm = false) {
  if (busy) { again ||= !calm; return; }
  if (document.hidden || (calm && (performance.now() < rest || holding()))) return;
  let start = performance.now();
  busy = true;
  try {
    const r = (await orca.plugin.request("read", (chat ? { id: chat.id, rev: chat.rev, limit, keep: set.keep } : { limit, keep: set.keep }) as never)) as { same?: true; why?: Why; chat?: Chat };
    // 펼쳐 둔 줄의 원문은 다시 그리기 전에 받는다. 그린 뒤에 받으면 그사이 줄이 한 줄로 줄어 화면이 튄다.
    // 0.5초 안에 안 오면 새로 고침을 미루지 않는다. 늦은 원문은 그 줄을 그릴 때의 load가 채운다. 기다린 시간은 쉬는 시간 계산에서 뺀다.
    // take()가 처음부터 다시 그릴 기록이면(sameChat) 곧 지워질 줄이라 기다리지 않는다.
    if (r.chat && sameChat(chat, r.chat)) {
      const originals = load(r.chat.items.flatMap((i) => (opened.has(i.id) ? (i.parts ?? []).flatMap((x) => x.cut ?? []) : []))).catch(report), from = performance.now();
      let cap: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([originals, new Promise((done) => { cap = setTimeout(done, 500); })]);
      clearTimeout(cap); start += performance.now() - from;
    }
    if (r.chat) take(r.chat);
    else if (r.why && (chat || r.why !== why)) { if (r.why === "format") report("format"); why = r.why; if (chat) take(null); else redraw(); }
    if (failed) { fail(false); mark(); }
  } catch (e) {
    // 다음 확인에서 다시 읽는다. 이전 글을 더 부르던 중이면 다시 부를 수 있게 푼다.
    if (!failed) report(e);
    loadingOlder = false; fail(true); status("");
  } finally { busy = false; const now = performance.now(); rest = now < eager ? 0 : now + Math.min(5000, (now - start) * 15); if (again) { again = false; void poll(); } }
}

// 사람이 직접 올렸을 때만 따라가기를 멈춘다(자동 스크롤과 구분). 부드러운 스크롤은 늦게 움직이므로 실제로 움직인 방향을 본다.
let lastTop = 0, handUntil = 0;
const hand = (ms = 800) => { handUntil = performance.now() + ms; if (view.scrollTop < 40) older(); };
view.addEventListener("scroll", () => {
  const top = view.scrollTop, gap = view.scrollHeight - view.clientHeight - top;
  if (top < lastTop && gap > 24 && performance.now() < handUntil) { follow = false; now.hidden = false; }
  else if (top >= lastTop && gap < 24) { follow = true; now.hidden = true; }
  lastTop = top;
  older();
});
function older() {
  if (view.scrollTop < 40 && !follow && chat?.more && !loadingOlder && limit < MAX) { limit = Math.min(MAX, limit * 2); loadingOlder = true; void poll(); }
}
view.addEventListener("wheel", (e) => { if (e.deltaY < 0 && !e.ctrlKey && !e.metaKey) hand(); }, { passive: true });
// Ctrl(맥은 Cmd)+휠로 글씨 크기. 터치패드는 조금씩 여러 번 오므로 휠 한 칸만큼 모아서 한 단계 바꾼다.
let turned = 0;
document.addEventListener("wheel", (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  turned = Math.sign(turned) === Math.sign(e.deltaY) ? turned + e.deltaY : e.deltaY;
  if (Math.abs(turned) < (e.deltaMode ? 1 : 50)) return;
  const size = next(SIZES, set.size, -Math.sign(turned)); turned = 0;
  if (size !== set.size) { set.size = size; apply(); }
}, { passive: false });
view.addEventListener("pointerdown", () => { hand(Infinity); addEventListener("pointerup", () => hand(), { once: true }); });
list.addEventListener("pointerdown", (e) => { if (e.button === 0) pressing = true; });
for (const e of ["pointerup", "pointercancel", "blur"]) addEventListener(e, () => { pressing = false; });
// 패널 밖(채팅 쪽)을 누르면 웹뷰 선택이 남아 새 글이 계속 멈추므로, 패널이 포커스를 잃을 때 이 목록 안 선택을 푼다(README "아무 곳이나 누르면 이어짐").
addEventListener("blur", () => { const s = getSelection(); if (s && s.rangeCount > 0 && s.getRangeAt(0).intersectsNode(list)) s.removeAllRanges(); });
addEventListener("pointermove", (e) => { if (!e.buttons) pressing = false; }); // 창 밖에서 뗐을 때
view.addEventListener("touchmove", () => hand(), { passive: true });
view.addEventListener("keydown", (e) => { if (["ArrowUp", "PageUp", "Home"].includes(e.key)) hand(); });
now.addEventListener("click", () => { getSelection()?.removeAllRanges(); home = null; halt(); if (limit !== PAGE) { limit = PAGE; void poll(); } follow = true; now.hidden = true; toBottom(true); });
new ResizeObserver(() => { refit(); if (follow) toBottom(false); }).observe(view);
new ResizeObserver(() => { if (fresh.size) pin(); }).observe(list); // 펼치고 접거나 글씨를 바꿔 높이가 달라질 때
document.addEventListener("visibilitychange", () => void poll());

const padL = $("padL") as HTMLInputElement, padR = $("padR") as HTMLInputElement, spotAt = $("spotAt") as HTMLInputElement, link = $("link") as HTMLInputElement, briefOn = $("briefOn") as HTMLInputElement, keepOn = $("keepOn") as HTMLInputElement, toolsOn = $("toolsOn") as HTMLInputElement, noticeOn = $("noticeOn") as HTMLInputElement;
const box = $("copyOn") as HTMLInputElement, smaller = $("smaller") as HTMLButtonElement, larger = $("larger") as HTMLButtonElement, tighter = $("tighter") as HTMLButtonElement, looser = $("looser") as HTMLButtonElement, sooner = $("sooner") as HTMLButtonElement, later = $("later") as HTMLButtonElement;
function apply() {
  // 위쪽을 읽는 중이면 글씨가 커져도 읽던 줄이 그 자리에 있게 한다.
  const top = view.getBoundingClientRect().top;
  const below = (e: Element) => !e.classList.contains("work") && e.getBoundingClientRect().bottom > top, holder = follow ? undefined : [...list.children].find(below);
  const at = holder?.classList.contains("chunk") ? [...holder.children].find(below) : holder;
  const was = at?.getBoundingClientRect().top ?? 0;
  list.style.setProperty("--size", String(set.size / 100));
  list.style.setProperty("--line", String(set.line / 10));
  list.style.setProperty("--left", `${set.left}px`); list.style.setProperty("--right", `${set.right}px`); list.dataset.align = set.align;
  document.querySelectorAll<HTMLElement>("#align button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.align === set.align)));
  padL.value = String(set.left); padR.value = String(set.right); for (const r of [padL, padR]) r.style.setProperty("--v", r.value); list.style.setProperty("--spot", String(set.spot)); spotAt.value = String(set.spot); spotAt.style.setProperty("--v", String((set.spot - 20) / 0.75)); link.checked = set.link; briefOn.checked = set.brief; keepOn.checked = set.keep; noticeOn.checked = set.notice; toolsOn.checked = set.tools; list.classList.toggle("quiet", !set.tools);
  list.querySelectorAll<HTMLElement>(".gap").forEach(rule);
  for (const [id, v] of [["timeAs", set.clock ? "clock" : "span"], ["hours", set.h24 ? "24" : "12"]] as const) document.querySelectorAll<HTMLElement>(`#${id} button`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
  $("quietAt").textContent = set.quiet ? t.mins(set.quiet) : t.off; sooner.disabled = !set.quiet; later.disabled = set.quiet === STEPS[STEPS.length - 1];
  room = -1; refit();
  if (at) view.scrollTop += at.getBoundingClientRect().top - was; else if (follow) toBottom(false);
  if (fresh.size) pin();
  $("linked").title = t.link;
  $("size").textContent = String(SIZES.indexOf(set.size) + 1); smaller.disabled = set.size === SIZES[0]; larger.disabled = set.size === SIZES[9];
  $("spacing").textContent = String(LINES.indexOf(set.line) + 1); tighter.disabled = set.line === LINES[0]; looser.disabled = set.line === LINES[9];
  box.checked = set.copy; if (!set.copy) copy.remove();
  localStorage.setItem("set", JSON.stringify(set));
}
smaller.addEventListener("click", () => { set.size = next(SIZES, set.size, -1); apply(); });
larger.addEventListener("click", () => { set.size = next(SIZES, set.size, 1); apply(); });
tighter.addEventListener("click", () => { set.line = next(LINES, set.line, -1); apply(); });
looser.addEventListener("click", () => { set.line = next(LINES, set.line, 1); apply(); });
$("align").addEventListener("click", (e) => { const a = (e.target as Element).closest<HTMLElement>("[data-align]")?.dataset.align; if (a) { set.align = a; apply(); } });
/** 시간 표시를 바꾸면 이미 적힌 시간도 모두 고친다. */
function retime() { const at = new Map(lines.map((l) => [l.key, l])); list.querySelectorAll<HTMLElement>("p[data-key]:not(.gap, .ask)").forEach((p) => { const l = at.get(p.dataset.key!); if (l) stamp(p, l); }); apply(); tick(); }
for (const [id, pick] of [["timeAs", (v: string) => { set.clock = v === "clock"; }], ["hours", (v: string) => { set.h24 = v === "24"; }]] as const)
  $(id).addEventListener("click", (e) => { const v = (e.target as Element).closest<HTMLElement>("[data-v]")?.dataset.v; if (v) { pick(v); retime(); } });
// 설정 초기화: 묻지 않고 바로 하고, 설정 창을 닫을 때까지 같은 버튼으로 되돌릴 수 있다.
const reset = $("reset"), debug = $("debug"); let before: typeof set | null = null;
function swap(to: typeof set) { const tools = set.tools; Object.assign(set, to); copy.remove(); folder.remove(); retime(); mark(); void poll(); void notice(); if (tools !== set.tools && !bar.hidden) reopen(); }
reset.addEventListener("click", () => { const back = before; before = back ? null : { ...set }; swap(back ?? settings({})); reset.textContent = back ? t.reset : t.undo; reset.classList.toggle("undo", !back); if (!exporting && !ready) tell(back ? "" : t.resetDone); });
// 오류 정보: 버전, 설정, 개수, 최근 오류만. 글이나 이름은 넣지 않는다.
debug.title = t.debugTip;
debug.addEventListener("click", async () => {
  const about = (await orca.plugin.request("about", {}).catch((e) => { report(e); return null; })) as Record<string, string> | null, count = (k: Item["kind"]) => chat?.items.filter((x) => x.kind === k).length ?? 0;
  const rows = { ...about, app: (navigator.userAgent.match(/(?:orca|electron|chrome)\/[\d.]+/gi) ?? []).join(" "), api: `${orca.api.major}.${orca.api.minor}`, locale: orca.locale, view: `${innerWidth}x${innerHeight} @${devicePixelRatio}`,
    chat: chat ? `${chat.state}, thoughts ${count("thought")}, tools ${count("work")}, messages ${count("ask")}, idle ${count("gap")}, limit ${limit}${chat.more ? ", more" : ""}${chat.capped ? ", capped" : ""}${chat.floor ? ", cleared" : ""}` : why, stale: String(failed), settings: JSON.stringify(set) };
  const done = clip(`${Object.entries(rows).map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n- errors: ${errors.length ? `\n${errors.map((x) => `  - ${x}`).join("\n")}` : "none"}\n`);
  debug.textContent = done ? t.copied : t.copyFailed; setTimeout(() => { debug.textContent = t.debug; }, 1500);
});
const REPO = "https://github.com/impinethanku/cot-for-orca", repo = $("repo");
repo.title = REPO; repo.hidden = !orca.shell; repo.addEventListener("click", () => { orca.shell?.openExternal(REPO).catch(report); });
padL.addEventListener("input", () => { set.left = +padL.value; if (set.link) set.right = set.left; apply(); });
padR.addEventListener("input", () => { set.right = +padR.value; if (set.link) set.left = set.right; apply(); });
spotAt.addEventListener("input", () => { set.spot = +spotAt.value; apply(); }); $("spotName").title = spotAt.title = t.spotTip;
link.addEventListener("change", () => { set.link = link.checked; if (set.link) set.right = set.left; apply(); });
$("quietName").title = t.quietTip; $("toolsName").title = toolsOn.title = t.toolsTip;
for (const [b, by] of [[sooner, -1], [later, 1]] as const) b.addEventListener("click", () => { set.quiet = STEPS[STEPS.indexOf(set.quiet) + by] ?? set.quiet; apply(); mark(); });
toolsOn.addEventListener("change", () => { set.tools = toolsOn.checked; copy.remove(); folder.remove(); apply(); mark(); if (!bar.hidden) reopen(); });
keepOn.addEventListener("change", () => { set.keep = keepOn.checked; apply(); void poll(); });
briefOn.addEventListener("change", () => { set.brief = briefOn.checked; apply(); });
noticeOn.addEventListener("change", () => { set.notice = noticeOn.checked; apply(); void notice(); });
$("noticeName").title = noticeOn.title = t.noticeTip;
box.addEventListener("change", () => { set.copy = box.checked; apply(); });

// 찾기: 이 채팅의 기록 전체에서 찾고, 누르면 그 자리로 간다.
const bar = $("find"), query = $("query") as HTMLInputElement, hits = $("hits"), seek = $("seek");
query.placeholder = t.findHint;
let asked = 0, found = "", typing: ReturnType<typeof setTimeout> | undefined; // found: 지금 목록이 찾은 말
/** 결과는 글 위에 덮는다. 닫으면 읽던 자리가 그대로다. */
function cover(on: boolean) { hits.hidden = !on; view.inert = on; if (on) hits.style.top = `${bar.getBoundingClientRect().bottom}px`; }
/** 찾은 줄로 가려고 앞쪽을 불러오는 동안의 원래 상태. 그 사이 닫거나 다시 찾거나 다른 결과를 누르면 되돌리고 그만 간다. */
let home: { follow: boolean; limit: number } | null = null;
function halt() { asked++; if (home) ({ follow, limit } = home); home = null; }
/** 지금 목록(최근 것부터)과 그중 마지막으로 찾아간 줄. 위 버튼은 더 오래된 쪽, 아래 버튼은 더 최근 쪽으로 간다. */
let result: Found = { hits: [], total: 0 }, pick = "";
const up = $("up") as HTMLButtonElement, down = $("down") as HTMLButtonElement;
function step(by: number) {
  const n = result.hits.length, i = result.hits.findIndex((h) => h.key === pick);
  if (n && !failed) void jump(result.hits[i < 0 ? 0 : (i + by + n) % n]!, by > 0 ? up : down);
}
up.addEventListener("click", () => step(1)); down.addEventListener("click", () => step(-1));
function took(r: Found) { result = r; up.disabled = down.disabled = !r.hits.length; }
function wipe() { found = pick = ""; took({ hits: [], total: 0 }); $("count").textContent = ""; hits.replaceChildren(); cover(false); }
function shut() { clearTimeout(typing); halt(); query.value = ""; wipe(); bar.hidden = true; seek.setAttribute("aria-expanded", "false"); }
function openFind() { bar.hidden = false; seek.setAttribute("aria-expanded", "true"); reopen(); query.focus(); query.select(); }
/** 목록으로 돌아온다. 그 사이 올라온 글도 나오게 다시 찾고, 보던 자리는 그대로 둔다. */
function reopen() { if (!query.value.trim()) return; halt(); if (hits.childElementCount) cover(true); void search(); }
async function search() {
  const q = query.value.trim(), mine = ++asked;
  if (!q) return wipe();
  if (!chat || failed) return;
  const r = (await orca.plugin.request("find", { ...of(), query: q, locale: orca.locale, keep: set.keep, tools: set.tools }).catch((e) => { report(e); return null; })) as Found | null;
  if (mine !== asked) return;
  // 못 읽었으면 다른 말로 찾은 옛 목록을 남기지 않는다.
  if (!r) { if (q !== found) wipe(); $("count").textContent = t.readFailed; return; }
  const same = q === found, top = hits.scrollTop;
  if (same && hits.contains(document.activeElement)) return; // 화살표로 고르는 중
  if (!same) pick = "";
  found = q; took(r);
  $("count").textContent = t.hits(r.total, r.hits.length);
  const n = q.replace(/\s+/g, " ").length;
  hits.replaceChildren(...r.hits.map((h) => {
    const b = document.createElement("button"), m = document.createElement("mark");
    b.className = h.kind; if (h.key === pick) b.ariaCurrent = "true"; m.textContent = h.text.slice(h.at, h.at + n); b.append(h.text.slice(0, h.at), m, h.text.slice(h.at + n));
    b.addEventListener("click", () => void jump(h, b)); return b;
  }));
  if (!r.hits.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = t.noHits; hits.append(p); }
  cover(true); hits.scrollTop = same ? top : 0;
}
/** 찾은 줄로 간다. 아직 안 불러온 앞쪽이면 더 불러오고, 그래도 없으면 열 수 없다고 알린다. */
async function jump(h: Hit, from: HTMLElement) {
  clearTimeout(typing); halt(); pick = h.key;
  const where = () => { $("count").textContent = `${result.hits.indexOf(h) + 1} / ${result.total}`; };
  if (hits.hidden) where();
  const at = gen, mine = asked, off = () => at !== gen || mine !== asked, has = () => lines.some((l) => l.key === h.key);
  if (!has() && chat) {
    home = { follow, limit }; follow = false; limit = MAX;
    while (busy) { await new Promise((go) => setTimeout(go, 20)); if (off()) return; }
    await poll();
    if (off()) return;
  }
  if (!has()) { halt(); return say(from, t.far); }
  home = null;
  const listed = hits.contains(document.activeElement);
  where();
  follow = false; now.hidden = false; cover(false); folds.delete(h.key); lit = h.key; clearTimeout(dim); redraw();
  const p = [...list.querySelectorAll<HTMLElement>("p[data-key]")].find((e) => e.dataset.key === h.key)!;
  dim = setTimeout(() => { lit = ""; list.querySelectorAll(".found").forEach((e) => e.classList.remove("found")); }, 2500);
  view.scrollTop += p.getBoundingClientRect().top - view.getBoundingClientRect().top - view.clientHeight / 3;
  if (listed) view.focus({ preventScroll: true }); // 버튼이나 F3으로 옮길 때는 거듭 누를 수 있게 그대로 둔다
}
seek.addEventListener("click", () => { if (bar.hidden) openFind(); else { shut(); seek.focus(); } });
$("shut").addEventListener("click", () => { shut(); seek.focus(); });
query.addEventListener("input", () => { clearTimeout(typing); halt(); typing = setTimeout(() => void search(), 180); });
for (const e of ["pointerdown", "focus"]) query.addEventListener(e, () => { if (hits.hidden) reopen(); }); // 마우스로도 Tab으로도 목록으로 돌아온다
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyF") { e.preventDefault(); openFind(); return; }
  if (bar.hidden || e.isComposing || $("set").matches(":popover-open")) return;
  if (e.code === "F3" || ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyG")) { e.preventDefault(); step(e.shiftKey ? 1 : -1); return; }
  if (e.key === "Escape") { e.preventDefault(); shut(); seek.focus(); return; }
  const all = [...hits.querySelectorAll("button")], i = all.indexOf(document.activeElement as HTMLButtonElement);
  if (hits.hidden || !all.length || (i < 0 && document.activeElement !== query)) return;
  if (e.key === "ArrowDown" || (e.key === "Enter" && i < 0)) { e.preventDefault(); (all[i + 1] ?? all[i])!.focus(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); (i > 0 ? all[i - 1]! : query).focus(); }
});

// 복사 아이콘은 하나만 만들어 마우스가 있는 줄로 옮긴다.
const svg = (d: string) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const COPY = svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>'), CHECK = svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>');
const copy = document.createElement("button");
let back: ReturnType<typeof setTimeout> | undefined;
function face(done: boolean) { clearTimeout(back); copy.innerHTML = done ? CHECK : COPY; copy.title = copy.ariaLabel = done ? t.copied : t.copy; if (done) back = setTimeout(() => face(false), 1200); }
copy.className = "copy"; face(false);
/** 줄에서 복사 단추를 붙이는 자리. */
const spot = (p: HTMLElement) => p.querySelector<HTMLElement>(".work:not(.open) > .dots") ?? p.querySelector<HTMLElement>(".work:not(.open) > time") ?? p.querySelector<HTMLElement>("em") ?? p.querySelector<HTMLElement>(".open span b:last-child") ?? p.querySelector<HTMLElement>("span") ?? p;
list.addEventListener("pointerover", (e) => {
  if (failed) return;
  const p = (e.target as Element).closest<HTMLElement>("p[data-key]:not(.gap)");
  const mine = p?.classList.contains("ask") ? lines.find((l) => l.key === p.dataset.key) : undefined;
  if (p && mine) {
    const s = p.querySelector("span")!;
    p.classList.toggle("can", opened.has(mine.key) || !!mine.cut || folded(s));
    if (mine.cut) void load([mine.key]).catch(report);
    if (set.copy && !p.contains(copy)) { face(false); p.prepend(copy); }
    copy.style.translate = folder.style.translate = "";
    const shot = (e.target as Element).closest(".file");
    if (shot) { if (shot.nextElementSibling !== folder) shot.after(folder); const out = folder.getBoundingClientRect().right - view.getBoundingClientRect().left - view.clientWidth + 2; if (out > 0) folder.style.translate = `${-out}px`; }
    else if (!folder.contains(e.target as Node)) folder.remove();
    return;
  }
  if (set.copy && p && !p.contains(copy)) { face(false); spot(p).append(copy); }
  // 폴더 아이콘은 마우스가 있는 파일 이름 바로 뒤에 겹쳐 띄운다.
  const name = (e.target as Element).closest(".file");
  if (name) { if (name.nextElementSibling !== folder) name.after(folder); }
  else if (!folder.contains(e.target as Node)) folder.remove();
  if (p) dock(p);
});
/** 아이콘은 글 끝과 파일 이름 뒤에 겹쳐 뜬다. 서로 겹치거나 화면 밖으로 나가면 왼쪽으로 당긴다. */
function dock(p: HTMLElement) {
  copy.style.translate = folder.style.translate = ""; p.style.removeProperty("--push");
  const end = view.getBoundingClientRect().left + view.clientWidth - 2;
  const f = p.contains(folder) ? folder.getBoundingClientRect() : null, c0 = p.contains(copy);
  let stop = end;
  // 파일 이름 뒤에 개수, 시간, 점 셋이 있으면 폴더 아이콘만큼 옆으로 비켜 준다. 자리가 모자라면 아이콘이 이름 끝에 겹친다.
  const tail = [...p.querySelectorAll(".work > span ~ em, .work > span ~ time, .work > span ~ .dots")], head = tail[0]?.getBoundingClientRect();
  if (f && head && head.top < f.bottom && head.bottom > f.top && head.left < f.right + 4) {
    const free = end - tail[tail.length - 1]!.getBoundingClientRect().right - (set.copy ? 28 : 0), push = Math.max(0, Math.min(f.right + 4 - head.left, 28, free));
    p.style.setProperty("--push", `${push}px`); stop = head.left + push - 2;
  }
  const c = c0 ? copy.getBoundingClientRect() : null, under = p.getBoundingClientRect().bottom;
  // 두 줄에서 잘린 문장은 글 끝이 안 보이므로 보이는 마지막 줄 오른쪽에 둔다.
  if (c && c.top > under - 6) { copy.style.translate = `${Math.min(p.getBoundingClientRect().right, end) - c.right}px ${under - c.bottom}px`; return; }
  // 펼친 줄에서 글 끝이 시간 옆까지 오면 시간 뒤에 둔다.
  if (c && head && p.classList.contains("open") && head.top < c.bottom && head.bottom > c.top && c.right > head.left) { copy.style.translate = `${Math.min(tail[tail.length - 1]!.getBoundingClientRect().right + 2, end - c.width) - c.left}px`; }
  else if (c) {
    const behind = f && c.left < f.right && c.right > f.left ? f.right + 2 : c.left, left = Math.min(behind, end - c.width);
    copy.style.translate = `${left - c.left}px`;
    if (f && f.right > left - 2 && f.left < left + c.width) stop = Math.min(stop, left - 2);
  }
  if (f && f.right > stop) folder.style.translate = `${stop - f.right}px`;
}
list.addEventListener("pointerleave", () => { copy.remove(); folder.remove(); });
function clip(text: string) {
  const area = document.createElement("textarea"); area.value = text;
  area.style.cssText = "position:fixed;top:0;opacity:0"; ($("set").matches(":popover-open") ? $("set") : document.body).append(area);
  area.select(); const done = document.execCommand("copy"); area.remove(); return done;
}
copy.addEventListener("click", async () => {
  const l = lines.find((x) => x.key === copy.closest<HTMLElement>("p")?.dataset.key), at = gen;
  if (!l || failed) return;
  if (l.kind === "thought" && l.cut) return say(copy, t.tooLong);
  // 화면에서 잘린 글은 전체를 받은 뒤에 복사한다. 못 받으면 잘린 글을 복사하지 않고 실패로 알린다.
  const cut = l.kind === "ask" ? (l.cut ? [l.key] : []) : l.parts.flatMap((x) => x.cut ?? []);
  const ok = !cut.length || (await load(cut).catch(() => false));
  if (at !== gen) return;
  const done = ok && clip(l.kind === "ask" ? (l.cut && whole.get(l.key)) || l.text : l.kind === "work" ? l.parts.map((x) => lead(x, undefined, t) + ((x.cut && whole.get(x.cut)) || x.text || t.toolUse)).join("\n") : l.text);
  if (done) face(true); else say(copy, t.copyFailed);
});

// 파일 이름: 올리면 그림 미리보기, 누르면 기본 앱, 옆 아이콘은 폴더.
const folder = document.createElement("button");
folder.className = "folder"; folder.title = folder.ariaLabel = t.folder;
folder.innerHTML = svg('<path d="M3 18V6a1 1 0 0 1 1-1h5l2 2.5h9a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>');
const fileOf = (e: Element | null) => ((e === folder ? folder.previousElementSibling : e) as HTMLElement | null)?.dataset.path;
list.addEventListener("keydown", (e) => {
  const p = (e.target as Element).matches(".ask span") ? (e.target as Element).closest<HTMLElement>(".ask") : null, l = p && lines.find((x) => x.key === p.dataset.key);
  if (p && l && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); flip(p, l); }
});
// 펼치는 줄을 잇달아 누르면 브라우저가 두 번 누르기로 보고 낱말을 고른다. 그걸 막고, 실제로 끌었을 때만 글 고르기로 본다.
let downX = 0, downY = 0;
list.addEventListener("mousedown", (e) => {
  downX = e.clientX; downY = e.clientY;
  if (e.detail > 1 && (e.target as Element).closest(".work:not(.one), .ask.can span, .ask.open span")) e.preventDefault();
});
const dragged = (e: MouseEvent) => e.detail > 0 && Math.hypot(e.clientX - downX, e.clientY - downY) > 4 && !!getSelection()?.toString();
list.addEventListener("click", async (e) => {
  const said = (e.target as Element).closest(".file, .folder") ? null : (e.target as Element).closest(".ask span")?.closest<HTMLElement>(".ask"), mine = said && !dragged(e) ? lines.find((l) => l.key === said.dataset.key) : undefined;
  if (said && mine) { flip(said, mine); return; }
  // 한 일 줄은 채팅처럼 눌러서 펼치고 접는다(파일 이름과 아이콘은 제 할 일을 한다).
  const row = (e.target as Element).closest<HTMLElement>(".work"), item = row && !(e.target as Element).closest(".file, .folder, .copy") && !dragged(e) ? lines.find((l) => l.key === row.dataset.key) : undefined;
  if (row && item) {
    if (row.classList.contains("one")) return;
    if (!opened.delete(item.key)) opened.add(item.key);
    if (opened.has(item.key)) row.dataset.hand = ""; else delete row.dataset.hand;
    const top = view.scrollTop; copy.remove(); folder.remove(); fit(row, item); view.scrollTop = top;
    if (view.scrollHeight - view.clientHeight - view.scrollTop > 24) { follow = false; now.hidden = false; }
    return;
  }
  const cut = (e.target as Element).closest<HTMLElement>(".clip");
  if (cut && !(e.target as Element).closest("button") && cut.scrollHeight > cut.clientHeight + 2) { cut.classList.remove("clip"); folds.delete(cut.dataset.key!); unfolded = true; if (copy.parentElement === cut) dock(cut); return; }
  const b = (e.target as Element).closest<HTMLElement>(".file, .folder"), path = fileOf(b);
  if (!b || !path) return;
  const r = await orca.plugin.request("open", { ...of(), path, folder: b === folder }).catch((x) => { report(x); return "refused"; });
  if (r !== "ok") say(b, r === "gone" ? t.gone : r === "failed" ? t.openFailed : t.refused);
});

const peek = $("peek"), shots = new Map<string, { stamp: string; canvas: HTMLCanvasElement }>();
let over: Element | null = null, wait: ReturnType<typeof setTimeout> | undefined;
function place(at: Element, what: Node) {
  peek.replaceChildren(what); peek.hidden = false;
  const r = at.getBoundingClientRect(), h = peek.offsetHeight, w = peek.offsetWidth;
  peek.style.top = `${r.top - h - 6 > 44 ? r.top - h - 6 : r.bottom + 6}px`;
  peek.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
}
function say(at: Element, text: string) { over = at; const p = document.createElement("p"); p.textContent = text; place(at, p); clearTimeout(wait); wait = setTimeout(hidePeek, 2000); }
function hidePeek() { clearTimeout(wait); over = null; peek.hidden = true; }
/** 원본을 나눠 받아 작게 줄인 것만 남긴다. 마우스가 떠나면 받다가 멈춘다. */
async function shot(path: string, at: Element): Promise<HTMLCanvasElement | null | undefined> {
  const had = shots.get(path), bytes: Uint8Array<ArrayBuffer>[] = [];
  let stamp = had?.stamp;
  for (let part = 0, more = true; more && part < 40; part++) {
    const r = (await orca.plugin.request("image", { ...of(), path, part, ...(stamp && { stamp }) } as never)) as { data: string; more: boolean; stamp: string } | { same: true } | null;
    if (over !== at) return undefined;
    if (!r) return null;
    if ("same" in r) return had!.canvas;
    stamp = r.stamp;
    bytes.push(Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))); more = r.more;
  }
  const img = await createImageBitmap(new Blob(bytes)), k = Math.min(1, 220 / img.width, 160 / img.height), dpr = devicePixelRatio;
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k * dpr)); c.height = Math.max(1, Math.round(img.height * k * dpr));
  c.style.width = `${c.width / dpr}px`;
  const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height); img.close();
  shots.set(path, { stamp: stamp!, canvas: c }); if (shots.size > 30) shots.delete(shots.keys().next().value!);
  return c;
}
/** 시간 위에 말풍선을 띄운다. */
function tip(a: HTMLElement) { const p = document.createElement("p"); p.textContent = clock(a); place(a, p); }
function peekAt(e: Event) {
  const a = (e.target as Element).closest?.<HTMLElement>(".file, [data-from]") ?? null, path = fileOf(a);
  if (a === over) return;
  hidePeek();
  if (a?.dataset.from) { over = a; tip(a); return; }
  if (!a || !path) return;
  over = a;
  if (!/\.(png|jpe?g|webp|gif|bmp)$/i.test(path)) {
    wait = setTimeout(async () => {
      const s = (await orca.plugin.request("text", { ...of(), path }).catch(() => null)) as string | null;
      if (!s || over !== a || !a.isConnected) return;
      const pre = document.createElement("pre"); pre.textContent = s; place(a, pre);
    }, 300);
    return;
  }
  wait = setTimeout(async () => { const c = await shot(path, a).catch(() => null); if (c && over === a && a.isConnected) place(a, c); }, 120);
}
list.addEventListener("pointerover", peekAt); list.addEventListener("focusin", peekAt);
list.addEventListener("pointerleave", hidePeek); list.addEventListener("focusout", hidePeek);
view.addEventListener("scroll", hidePeek);

const save = $("export") as HTMLButtonElement, note = $("note");
type File = { name: string; data: string; cut: boolean; gen: number };
let exporting = false, ready: File | null = null;
function label() { save.textContent = exporting ? t.saving : ready ? t.saveNow : t.export; save.disabled = !orca.files || exporting || ((!chat || failed) && !ready); save.title = orca.files ? "" : t.noSave; }
function tell(text: string) { note.textContent = text; note.hidden = !text; }
/** 채팅이 바뀌면 저장하지 않고 남겨 둔 파일을 버린다. */
function forget() { if (ready) { ready = null; tell(""); } label(); }
/** 내보내기를 시작한 채팅. 채팅을 옮기거나 비우거나 기록을 못 읽게 되면 gen이 바뀐다. */
const still = (at: number) => at === gen && !failed;
async function write(f: File) {
  const { status } = await orca.files!.saveAs({ suggestedName: `${f.name}.md`, mimeType: "text/markdown", data: f.data });
  ready = null; tell(status === "saved" ? (f.cut ? t.savedCut : t.saved) : "");
}
async function collect(): Promise<File> {
  const at = gen;
  const d = new Date(), two = (n: number) => String(n).padStart(2, "0");
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const name = `${t.history}_${chat!.bot}_${day}_${time}`.replace(/[\\/:*?"<>|\s]+/g, "-"), pieces: string[] = [];
  let token = "", cut = false;
  for (let part = 0, more = true; more; part++) {
    const r = (await orca.plugin.request("export", (token ? { token, part } : { ...of(), when: `${day} ${time}`, locale: orca.locale, keep: set.keep }) as never)) as { text: string; more: boolean; cut?: true; token: string } | null;
    // 중간에 끊기면 일부만 든 파일을 만들지 않는다.
    if (!r) throw new Error("export stopped");
    token = r.token; pieces.push(r.text); more = r.more; cut ||= !!r.cut;
    if (part > 10) await new Promise((go) => setTimeout(go, 125)); // Orca의 요청 한도(10초에 120번)
  }
  return { name, data: pieces.join(""), cut, gen: at };
}
save.addEventListener("click", async () => {
  if (exporting || ((!chat || failed) && !ready)) return;
  const start = performance.now();
  let file = ready;
  exporting = true; tell(""); label();
  try {
    file ??= await collect();
    // 시작한 뒤 채팅이 바뀌었으면 앞 채팅의 파일을 저장하지 않는다.
    if (!still(file.gen)) { ready = null; tell(t.saveMoved); }
    // 저장 창은 누른 뒤 5초 안에만 열 수 있다. 준비가 오래 걸렸으면 한 번 더 누르게 한다.
    else if (!ready && performance.now() - start > 3500) { ready = file; tell(t.saveReady); } else await write(file);
  } catch (e) { tell(t.saveFailed); report(e); }
  exporting = false; label();
});
// 2px 선은 화면 배율이 125%, 175%면 모니터 점으로 나누어떨어지지 않아, 놓인 자리에 따라 굵기가 달라진다. 점 개수를 정수로 맞춘 굵기를 쓴다.
function hair() { $("set").style.setProperty("--hair", `${Math.max(1, Math.round(2 * devicePixelRatio)) / devicePixelRatio}px`); }
hair(); addEventListener("resize", hair);
$("set").addEventListener("toggle", () => { hair(); before = null; reset.textContent = t.reset; reset.classList.remove("undo"); if (!ready && !exporting) tell(""); label(); showUpdate(); });
// 새 버전 알림. 설정 창 맨 위에 두고, 거기서 아직 안 본 버전만 설정 버튼에 점을 찍는다.
let newest: Update | null = null;
// 저장소에 못 쓰면 본 버전에 점이 다시 찍히므로 여기에도 둔다.
let seenVersion = localStorage.getItem("seen");
function showUpdate() {
  const shown = set.notice ? newest : null;
  $("update").hidden = !shown;
  if (shown) $("updateName").textContent = t.newVersion(shown.version);
  if (shown && shown.version !== seenVersion && $("set").matches(":popover-open") && !document.hidden) {
    seenVersion = shown.version;
    try { localStorage.setItem("seen", seenVersion); } catch { /* 저장소가 차 있어도 점과 툴팁은 이번에 바로 맞춘다. */ }
  }
  const dot = !!shown && shown.version !== seenVersion, gear = $("gear");
  gear.classList.toggle("has-update", dot);
  gear.title = gear.ariaLabel = dot ? t.settingsUpdate(shown!.version) : t.settings;
}
async function notice() {
  showUpdate();
  if (document.hidden) return;
  newest = noticeFor(await orca.plugin.request("update", { on: set.notice }).catch(() => null));
  showUpdate();
}
$("whatsNew").hidden = $("openPage").hidden = !orca.shell;
$("openPage").addEventListener("click", () => { if (newest) orca.shell?.openExternal(newest.page).catch(report); });
$("whatsNew").addEventListener("click", () => { if (newest) orca.shell?.openExternal(newest.url).catch(report); });
void notice(); setInterval(() => void notice(), 60_000);
document.addEventListener("visibilitychange", () => void notice());
apply(); label(); redraw();
orca.on("workspace.changed", () => { eager = performance.now() + 3000; void poll(); });
void poll(); setInterval(() => { if (document.hidden) return; tick(); void poll(true); }, 500);
