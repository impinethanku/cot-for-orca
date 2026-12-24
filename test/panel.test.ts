import { test } from "node:test";
import assert from "node:assert/strict";
import { ageing, anew, clockReserve, clockWide, evict, fitCount, flowAt, outdated, pull, refill, reflow, reserve, retip, sameChat, settle, share, sink, spare, stick, strayed, whole1, within } from "../src/lines.ts";
import type { Texts } from "../src/thoughts.ts";

test("줄을 바꿔 넣은 뒤에는 따라가던 중일 때만 맨 아래로", () => {
  // 펼친 줄의 원문이 와서 줄이 길어져도 새 줄이 없으면 play()가 내려가지 않는다.
  assert.equal(stick(true, true), true);
  // 위로 올려 읽는 중이면 그대로 둔다.
  assert.equal(stick(false, true), false);
  // 바꿔 넣은 줄이 없으면 할 일이 없다.
  assert.equal(stick(true, false), false);
  assert.equal(stick(false, false), false);
});
test("펼친 줄의 원문이 늦게 와 길어지면 따라가던 중이고 사람이 방금 펼친 줄이 아닐 때 맨 아래로", () => {
  // take()가 높이를 잡아 둔 줄.
  assert.equal(sink(true, true, false), true);
  // redraw()로 다시 그려진 펼친 줄: 잡아 둔 높이가 없어도 내려간다.
  assert.equal(sink(true, false, false), true);
  // 사람이 방금 펼친 줄은 그대로 둔다.
  assert.equal(sink(true, false, true), false);
  // 위로 올려 읽는 중이면 어느 쪽이든 그대로 둔다.
  assert.equal(sink(false, true, false), false);
  assert.equal(sink(false, false, false), false);
  assert.equal(sink(false, false, true), false);
});
test("받아 둔 원문은 펼쳐 둔 줄과 받는 중인 것을 남기고 오래된 것부터 지움", () => {
  const texts = (keys: string[], n = 1) => new Map(keys.map((k) => [k, "x".repeat(n)]));
  const keys = (n: number, p = "k") => Array.from({ length: n }, (_, i) => `${p}${i}`);
  // 펼친 줄의 잘린 글이 60개를 넘어도, 줄 하나의 load(그 줄의 키만 받는 중)가 다른 펼친 줄의 원문을 지우지 않는다.
  assert.deepEqual(evict(texts(keys(70)), new Set(["k0", "k1"]), new Set(keys(70)), 60, 1000), []);
  // 펼치지 않은 것은 오래된 것부터 60개까지 지운다.
  assert.deepEqual(evict(texts([...keys(10, "old"), ...keys(55)]), new Set(), new Set(keys(55)), 60, 1000), keys(5, "old"));
  // 펼친 줄이라도 다 합쳐 글자 수 한도를 넘으면 받는 중이 아닌 것부터 지운다(메모리가 끝없이 늘지 않음).
  assert.deepEqual(evict(texts(["a", "b", "c", "d"], 40), new Set(["a"]), new Set(["a", "b", "c", "d"]), 60, 100), ["b", "c"]);
  assert.deepEqual(evict(texts(["a"], 400), new Set(["a"]), new Set(), 60, 100), []);
});
test("받는 중인 원문은 다시 부르지 않음", async () => {
  const coming = new Map<string, Promise<boolean>>(), asked: string[][] = [];
  let go!: (v: boolean) => void;
  const start = (keys: string[]) => { asked.push(keys); return new Promise<boolean>((done) => { go = done; }); };
  const a = share(coming, ["x", "y"], start), b = share(coming, ["y", "x"], start), c = share(coming, ["y", "z", "z"], async (keys) => { asked.push(keys); return true; });
  assert.deepEqual(asked, [["x", "y"], ["z"]]);
  assert.equal(a.length, 1); assert.equal(b[0], a[0]); assert.equal(c.length, 2);
  go(true); assert.deepEqual(await Promise.all([...a, ...b, ...c]), [true, true, true, true]);
  // 끝나면 다음에는 다시 부를 수 있다. 실패해도 같다.
  assert.equal(coming.size, 0);
  const bad = share(coming, ["x"], async () => { throw new Error("x"); });
  await assert.rejects(bad[0]!); await new Promise((r) => setTimeout(r)); assert.equal(coming.size, 0);
});
test("같이 기다리는 요청은 하나가 먼저 거절돼도 모두 끝난 뒤에 판단함", async () => {
  // 먼저 거절된 요청 때문에 같이 기다리던 요청이 끝나기 전에 판단하면, 늦게 온 원문을 보지 못한다.
  const got = new Set<string>(), late = new Promise<boolean>((done) => setTimeout(() => { got.add("k2"); done(true); }, 30));
  const refused = await settle([Promise.reject(new Error("busy")), late]);
  assert.ok(got.has("k2"));
  assert.deepEqual(refused.map((e) => (e as Error).message), ["busy"]);
  assert.deepEqual(await settle([Promise.resolve(true)]), []);
});
test("크기 한도에 걸려 끊겨도 끝까지 받은 원문은 남기고 반만 온 것은 버림", async () => {
  const kept = new Map<string, string>(), asked: unknown[] = [];
  const ask = async (from?: Texts["next"]): Promise<Texts | null> => { asked.push(from); return from ? { texts: { k3: "c" } } : { texts: { k1: "aaaa", k2: "bb" }, next: { item: "k2", at: 2, of: 4 } }; };
  assert.equal(await pull(ask, (k, v) => { kept.set(k, v); }, () => false, async () => true, 5), false);
  assert.deepEqual([...kept], [["k1", "aaaa"]]);
  assert.equal(asked.length, 1);
  // 한도 안이면 다 받는다.
  kept.clear();
  assert.equal(await pull(ask, (k, v) => { kept.set(k, v); }, () => false, async () => true, 100), true);
  assert.deepEqual([...kept], [["k1", "aaaa"], ["k2", "bb"], ["k3", "c"]]);
});
test("흐르는 시간만 남은 도구 줄은 일의 수를 셀 때 그 시간 자리만 비움", () => {
  // 도는 중에 사람이 보낸 글이 뒤에 와서 시간이 도구 줄에 남는 동안: 점 셋은 그 줄에 없으니 그 몫은 비우지 않고, 흐르는 시간이 지금 차지하는 폭만 비운다.
  assert.equal(reserve(true, true), "flow");
  // 사람 글이 없는 지금 도는 줄(점 셋이 그 줄에 있음)과 끝난 줄은 지금과 같다.
  assert.equal(reserve(true, false), "dots");
  assert.equal(reserve(false, false), "time");
  assert.equal(reserve(false, true), "time");
});
test("흐르는 시간 옆에서는 가장 최근 일이 잘리지 않게 오래된 일부터 넘김", () => {
  // 폭 228px 자리에 짧은 명령 넷이 꽉 차고(넷을 이으면 220px), 흐르는 시간 "12m 30s"가 60px을 차지한다. 어림한 시간 폭(guess)은 이 줄에 쓰지 않는다.
  const widths = [0, 50, 110, 165, 220], width = (n: number) => widths[n]!;
  const space = spare(228, reserve(true, true), 90, 60);
  assert.equal(space, 168);
  assert.equal(fitCount(4, width, space), 3); // 가장 오래된 하나가 "외 1개"로 가고, 보이는 셋은 시간 옆에 다 들어간다.
  assert.ok(width(fitCount(4, width, space)) <= space);
  // 시간이 짧으면 넷이 다 보이고, 길어지면(59초에서 10분 넘게) 그 폭만큼 덜 보인다.
  assert.equal(fitCount(4, width, spare(228, "flow", 90, 8)), 4);
  assert.equal(fitCount(4, width, spare(228, "flow", 90, 70)), 2);
  // 하나도 안 들어가도 가장 최근 일 하나는 남는다(말줄임).
  assert.equal(fitCount(4, width, 10), 1);
  // 끝난 줄과 점 셋 줄은 지금처럼 어림한 폭을 뺀다.
  assert.equal(spare(228, "time", 90, 60), 138);
  assert.equal(spare(228, "dots", 90, 60), 138);
});
test("흐르는 시간 옆에서 한 가지 일의 글이 잘리면 펼칠 수 있게 둠", () => {
  // 12시간 시각 모드: 어림한 "오전 9:00"(60px)보다 실제 "오후 12:40"(72px)이 넓어 글 끝이 잘린다.
  assert.equal(whole1(150, 220, "flow", 60, 72), false);
  assert.equal(whole1(148, 220, "flow", 60, 72), true); // 다 보이면 지금처럼 꺼 둔다.
  // 시간이 도는 동안 길어져 잘리게 된 때도 같다.
  assert.equal(whole1(150, 220, "flow", 60, 64), true);
  assert.equal(whole1(150, 220, "flow", 60, 80), false);
  // 끝난 시간과 점 셋 옆도 1px이라도 넘치면 잘린 것이다.
  assert.equal(whole1(160, 220, "time", 60, 0), true);
  assert.equal(whole1(161, 220, "time", 60, 0), false);
  assert.equal(whole1(161, 220, "dots", 60, 0), false);
});
test("일의 수를 셀 때와 시간을 붙일 때 흐르는 시간의 자리를 같은 조건으로 봄", () => {
  const thought = { kind: "thought", ms: 1000 }, work: { kind: string; ms?: number } = { kind: "work" }, ask = { kind: "ask" }, lines = [thought, work, ask];
  // 사람이 보낸 글까지 다 그렸으면 흐르는 시간만 그 도구 줄에 남는다.
  assert.equal(flowAt(lines, 3, true, true), 1);
  assert.equal(clockReserve(work, lines, 3, true, true, false), "flow");
  // 밀린 줄을 그리는 중이거나 글을 고르는 동안은 사람 글이 아직 안 그려져 점 셋이 그 도구 줄에 있다: 흐르는 시간 자리가 아니라 점 셋 자리를 비운다.
  assert.equal(flowAt(lines, 2, true, true), null);
  assert.equal(clockReserve(work, lines, 2, true, true, false), "dots");
  // 그 밖에는 지금과 같다.
  assert.equal(clockReserve(work, lines, 3, true, false, false), "time");
  assert.equal(clockReserve(work, lines, 3, true, true, true), "time");
  assert.equal(clockReserve(work, [thought, work], 2, true, true, false), "dots");
  assert.equal(clockReserve(work, [thought, work, thought], 2, true, true, false), "time");
});
test("흐르던 시간이 줄에서 빠지면 비워 둔 폭을 돌려받게 그 줄을 다시 맞춤", () => {
  // since가 없어지거나, 사람 글 뒤에 생각이 와서 점 셋 옆으로 가거나, 5초가 안 돼 글이 비면 흐르는 시간만 빠진다.
  assert.equal(reflow(true, false, 62.38), true);
  // 시간이 확정돼 이미 흐르는 시간 없이 다시 맞춘 줄(data-flow 없음)이나 비운 폭이 없던 줄은 두 번 맞추지 않는다.
  assert.equal(reflow(true, false, Number(undefined)), false);
  assert.equal(reflow(true, false, 0), false);
  // 다시 그려졌거나 지워진 줄, 펼친 줄은 맞추지 않는다.
  assert.equal(reflow(false, false, 62.38), false);
  assert.equal(reflow(true, true, 62.38), false);
});
test("흐르는 시간은 글이 같아도 시작 시각이 바뀌면 다시 적음", () => {
  // 시각 보기에서 같은 분에 시작한 다른 도구 묶음: 글은 같지만 마우스를 올리면 걸린 시간이 다르다.
  assert.equal(outdated("오전 9:00", "1000", "오전 9:00", 31000), true);
  // 글과 시작 시각이 다 그대로면 매초 다시 적지 않는다.
  assert.equal(outdated("오전 9:00", "1000", "오전 9:00", 1000), false);
  assert.equal(outdated("5초", "1000", "6초", 1000), true);
  // 아직 적은 적이 없는 칸, 지워야 할 칸, 비어 있는 칸.
  assert.equal(outdated("", undefined, "5초", 1000), true);
  assert.equal(outdated("5초", "1000", "", 0), true);
  assert.equal(outdated("", "1000", "", 31000), false);
});
test("기다린 시간은 글이 같아도 시작과 끝 시각을 새로 적음", () => {
  // 다른 채팅으로 옮겼거나 하루가 넘어 글에 분이 없으면, 글은 "1일 2시간 대기"로 같은데 시작 시각은 다르다.
  assert.deepEqual(anew("1일 2시간 대기", { from: "1000", to: "0" }, "1일 2시간 대기", 3_541_000, 0), { text: false, at: true });
  assert.deepEqual(anew("5분 대기", { from: "1000", to: "301000" }, "5분 대기", 1000, 302_000), { text: false, at: true });
  // 다 그대로면 아무것도 다시 적지 않고, 시간만 흘렀으면 글만 바꾼다.
  assert.deepEqual(anew("5분 대기", { from: "1000", to: "0" }, "5분 대기", 1000, 0), { text: false, at: false });
  assert.deepEqual(anew("5분 대기", { from: "1000", to: "0" }, "6분 대기", 1000, 0), { text: true, at: false });
  // 새로 만든 빈 줄은 둘 다 적는다.
  assert.deepEqual(anew("", {}, "5분 대기", 1000, 301_000), { text: true, at: true });
});
test("흐르는 시간이 옮겨 간 줄은 글이 같아도 다시 맞춤", () => {
  // 시각 보기에서 같은 분에 시작한 두 도구 묶음: 글은 같지만 새 줄은 점 셋 자리를 비운 채(data-flow 없음)라 일이 덜 보인다.
  assert.equal(refill(false, true, false, undefined, 62.38), true);
  // 옮겨 간 줄이 이미 그 폭으로 맞춰져 있으면 그대로 둔다.
  assert.equal(refill(false, true, false, "62.38", 62.38), false);
  // 같은 줄에서 시간만 흐르면 폭이 달라질 때만 맞춘다(매초 맞추지 않는다).
  assert.equal(refill(false, false, true, "62.38", 62.38), false);
  assert.equal(refill(false, false, true, "62.38", 70.5), true);
  // 옮기지도 바뀌지도 않았으면 맞추지 않는다.
  assert.equal(refill(false, false, false, undefined, 62.38), false);
  // 펼친 줄은 건드리지 않는다.
  assert.equal(refill(true, true, true, undefined, 62.38), false);
});
test("마우스를 올려 둔 시간의 시각이 바뀔 때만 말풍선을 다시 띄움", () => {
  assert.equal(retip(true, { from: "1000", to: "0" }, 31_000, 0), true);
  assert.equal(retip(true, { from: "1000", to: "0" }, 1000, 61_000), true);
  // 시각이 그대로면 매초 다시 띄우지 않는다.
  assert.equal(retip(true, { from: "1000", to: "0" }, 1000, 0), false);
  // 마우스가 다른 곳에 있으면 띄우지 않는다.
  assert.equal(retip(false, { from: "1000", to: "0" }, 31_000, 0), false);
});
test("말풍선이 뜬 시간이 다른 줄로 옮겨 가거나 빠지면 말풍선을 닫음", () => {
  // 다른 도구 줄로 옮겨 감, 도구가 끝나 빠짐, 줄에서 점 셋만 있는 새 줄로 옮겨 감.
  assert.equal(strayed(true, "w1", "w2"), true);
  assert.equal(strayed(true, "w1", undefined), true);
  assert.equal(strayed(true, undefined, "w1"), true);
  // 앞뒤 모두 어느 줄인지 모르면 같은 자리로 보지 않는다.
  assert.equal(strayed(true, undefined, undefined), true);
  assert.equal(strayed(false, undefined, undefined), false);
  // 같은 줄이 다시 그려진 것이면 마우스도 그 자리에 있다.
  assert.equal(strayed(true, "w1", "w1"), false);
  assert.equal(strayed(false, "w1", "w2"), false);
});
test("시간이 사라지거나 비면 말풍선을 닫고, 떠 있는 동안 걸린 시간은 늘어남", () => {
  assert.equal(ageing(false, "10초", "오후 5:25부터", "오후 5:25부터"), "close");
  assert.equal(ageing(true, "", "오후 5:25부터", "오후 5:25부터"), "close");
  assert.equal(ageing(true, "오후 5:25", "10초", "11초"), "write");
  // 글이 그대로면 매초 아무것도 하지 않는다.
  assert.equal(ageing(true, "10초", "오후 5:25부터", "오후 5:25부터"), "");
});
test("시간 글의 폭은 화면처럼 숫자 폭을 같게 재고, 숫자만 바뀐 글은 다시 재지 않음", () => {
  // 화면(tabular-nums)에 그려 잰 폭. Mac에서 캔버스는 "11분 11초"를 46.40px, "18분 38초"를 52.55px로 재지만 화면은 둘 다 54.38px이다.
  const screen: Record<string, number> = { "11분 11초": 54.38, "18분 38초": 54.38, "11m 11s": 50.34 }, asked: string[] = [], measured = new Map<string, number>();
  const draw = (s: string) => { asked.push(s); return screen[s]!; };
  assert.equal(clockWide("11분 11초", measured, draw), 62.38);
  // 같은 자릿수의 다음 초는 같은 폭이라 줄을 매초 다시 맞추지 않는다.
  assert.equal(clockWide("18분 38초", measured, draw), 62.38);
  assert.deepEqual(asked, ["11분 11초"]);
  assert.equal(clockWide("11m 11s", measured, draw), 58.34);
  assert.equal(clockWide("", measured, draw), 0);
  assert.deepEqual(asked, ["11분 11초", "11m 11s"]);
  // 캔버스로 잰 폭(46.40px)으로는 다 보인다고 봤을 일이, 화면의 폭으로는 잘려 펼칠 수 있게 남는다.
  assert.equal(whole1(140, 200, "flow", 0, 46.40 + 10), true);
  assert.equal(whole1(140, 200, "flow", 0, clockWide("11분 11초", measured, draw)), false);
});
test("받는 중에 채팅을 옮겨 null이 오면 받던 글을 버리고, 채팅이 그대로면 다 받은 글은 남김", async () => {
  const ask = async (from?: Texts["next"]): Promise<Texts | null> => (from ? null : { texts: { k1: "ONE", k2: "tw" }, next: { item: "k2", at: 2, of: 3 } });
  const run = async (same: boolean) => { const kept = new Map<string, string>(); assert.equal(await pull(ask, (k, v) => { kept.set(k, v); }, () => false, async () => same, 100), false); return [...kept]; };
  assert.deepEqual(await run(false), []);
  assert.deepEqual(await run(true), [["k1", "ONE"]]);
  // 처음 요청부터 null이면 물을 것도 없다.
  let asked = 0;
  assert.equal(await pull(async () => null, () => {}, () => false, async () => { asked++; return true; }, 100), false);
  assert.equal(asked, 0);
});
test("받는 중에 요청이 거절되면 채팅이 그대로일 때만 다 받은 글을 남기고, 거절된 까닭을 그대로 던짐", async () => {
  const busy = new Error("busy");
  const run = async (same: () => Promise<boolean>, stale = () => false) => {
    const kept = new Map<string, string>();
    const ask = async (from?: Texts["next"]): Promise<Texts | null> => { if (from) throw busy; return { texts: { k1: "ONE", k2: "tw" }, next: { item: "k2", at: 2, of: 3 } }; };
    await assert.rejects(pull(ask, (k, v) => { kept.set(k, v); }, stale, same, 100), (e) => e === busy);
    return [...kept];
  };
  // 채팅이 그대로면 다 받은 글은 남고, 반만 온 글은 버린다.
  assert.deepEqual(await run(async () => true), [["k1", "ONE"]]);
  // 그 사이 채팅을 옮겼으면 옛 채팅의 글을 두지 않는다.
  assert.deepEqual(await run(async () => false), []);
  // 물어보는 것도 거절되면 그대로인지 모르므로 두지 않는다. 던지는 것은 처음 거절된 까닭이다.
  assert.deepEqual(await run(async () => { throw new Error("gone"); }), []);
  // 물어보는 사이에 패널이 다른 채팅으로 바뀌어도 두지 않는다.
  let moved = false;
  assert.deepEqual(await run(async () => { moved = true; return true; }, () => moved), []);
  // 받은 것이 없으면 묻지 않는다.
  let asked = 0;
  await assert.rejects(pull(async () => { throw busy; }, () => {}, () => false, async () => { asked++; return true; }, 100), (e) => e === busy);
  assert.equal(asked, 0);
});
test("채팅이 그대로인지 묻는 답이 안 와도 한도가 지나면 받은 글을 버리고 끝남", async () => {
  const busy = new Error("busy"), wait = 20;
  // 끝나지 않으면 시험이 멈추지 않고 "stuck"이 된다.
  const ends = async (p: Promise<unknown>) => { let cap: ReturnType<typeof setTimeout> | undefined; try { return await Promise.race([p.then((v) => v, (e) => e), new Promise((done) => { cap = setTimeout(done, 1000, "stuck"); })]); } finally { clearTimeout(cap); } };
  for (const refuse of [true, false]) for (const late of ["yes", "no answer", "refused"]) {
    const kept = new Map<string, string>();
    let answer = () => {};
    const same = () => new Promise<boolean>((done, fail) => { answer = () => { if (late === "yes") done(true); else if (late === "refused") fail(new Error("late")); }; });
    const ask = async (from?: Texts["next"]): Promise<Texts | null> => { if (!from) return { texts: { k1: "ONE", k2: "tw" }, next: { item: "k2", at: 2, of: 3 } }; if (refuse) throw busy; return null; };
    // 거절된 길은 처음 거절된 까닭을, null 답의 길은 false를 준다.
    assert.equal(await ends(pull(ask, (k, v) => { kept.set(k, v); }, () => false, same, 100, wait)), refuse ? busy : false);
    assert.deepEqual([...kept], []);
    // 늦게 온 답은 아무 일도 하지 않는다(받지 않은 거절도 남기지 않는다).
    answer(); await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual([...kept], []);
  }
});
test("원문의 답이 안 와도 한도가 지나면 실패로 끝나고, 늦게 온 답은 버림", async () => {
  const slow = 20, coming = new Map<string, Promise<boolean>>();
  // 끝나지 않으면 시험이 멈추지 않고 "stuck"이 된다.
  const ends = async (p: Promise<unknown>) => { let cap: ReturnType<typeof setTimeout> | undefined; try { return await Promise.race([p.then((v) => v, () => "failed"), new Promise((done) => { cap = setTimeout(done, 1000, "stuck"); })]); } finally { clearTimeout(cap); } };
  // 첫 조각부터 답이 없거나, 한 키를 다 받은 뒤의 조각에 답이 없다. 다 받은 키는 채팅이 그대로일 때만 남는다.
  for (const first of [true, false]) for (const same of [true, false]) {
    const kept = new Map<string, string>();
    let answer = (_: Texts | null) => {};
    const never = () => new Promise<Texts | null>((done) => { answer = done; });
    const ask = (from?: Texts["next"]) => (first || from ? never() : Promise.resolve<Texts | null>({ texts: { k1: "ONE", k2: "tw" }, next: { item: "k2", at: 2, of: 3 } }));
    const start = () => share(coming, ["k1", "k2"], () => pull(ask, (k, v) => { kept.set(k, v); }, () => false, async () => same, 100, 1000, slow))[0]!;
    assert.equal(await ends(start()), "failed");
    const left = !first && same ? [["k1", "ONE"]] : [];
    assert.deepEqual([...kept], left);
    answer({ texts: { k1: "LATE", k2: "LATE" } }); await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual([...kept], left);
    // 같은 키를 바로 다시 물을 수 있다.
    assert.equal(coming.size, 0);
  }
  // 한도 안의 느린 답은 버리지 않는다. 한도는 조각마다 따로 잰다.
  const parts: Texts[] = [1, 2, 3, 4].map((n) => ({ texts: { k: String(n) }, ...(n < 4 && { next: { item: "k", at: n, of: 4 } }) }));
  const kept = new Map<string, string>();
  assert.equal(await pull(async () => { await new Promise((r) => setTimeout(r, 60)); return parts.shift()!; }, (k, v) => { kept.set(k, v); }, () => false, async () => true, 100, 1000, 200), true);
  assert.equal(kept.get("k"), "1234");
});
test("한도 안에 온 답은 그대로 쓰고 타이머를 남기지 않음", async () => {
  const timers = () => process.getActiveResourcesInfo().filter((x) => x === "Timeout").length, had = timers();
  assert.equal(await within(Promise.resolve(true), 60_000), true);
  assert.equal(await within(Promise.resolve(false), 60_000), false);
  await assert.rejects(within(Promise.reject(new Error("gone")), 60_000), /gone/);
  assert.equal(timers(), had);
});
test("감춘 /clear 앞부분이 바뀌면 이어 붙일 기록이 아님", () => {
  const seen = { id: "a", epoch: "e", floor: 0 };
  assert.equal(sameChat(seen, { ...seen }), true);
  // "/clear 뒤에도 남기기"를 끄면 floor만 바뀐다: 곧 지워질 줄의 원문을 기다리지 않는다.
  assert.equal(sameChat(seen, { ...seen, floor: 7 }), false);
  assert.equal(sameChat({ ...seen, floor: 7 }, seen), false);
  assert.equal(sameChat(seen, { ...seen, id: "b" }), false);
  assert.equal(sameChat(seen, { ...seen, epoch: "f" }), false);
  // 채팅이 없다가 생기거나 없어지면 다르고, 계속 없으면 같다.
  assert.equal(sameChat(null, seen), false);
  assert.equal(sameChat(seen, null), false);
  assert.equal(sameChat(null, null), true);
});
