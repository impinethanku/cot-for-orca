import { test } from "node:test";
import assert from "node:assert/strict";
import { evict, pull, reserve, settle, share, sink, stick } from "../src/lines.ts";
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
test("흐르는 시간만 남은 도구 줄은 일의 수를 셀 때 시간 자리를 비우지 않음", () => {
  // 도는 중에 사람이 보낸 글이 뒤에 와서 시간이 도구 줄에 남는 동안: 점 셋은 그 줄에 없고, 시간이 없던 때보다 일이 덜 보이면 안 된다.
  assert.equal(reserve(true, true), "none");
  // 사람 글이 없는 지금 도는 줄(점 셋이 그 줄에 있음)과 끝난 줄은 지금과 같다.
  assert.equal(reserve(true, false), "dots");
  assert.equal(reserve(false, false), "time");
  assert.equal(reserve(false, true), "time");
});
test("받는 중에 채팅을 옮겨 null이 오면 받던 글을 버리고, 채팅이 그대로면 다 받은 글은 남김", async () => {
  const ask = async (from?: Texts["next"]): Promise<Texts | null> => (from ? null : { texts: { k1: "ONE", k2: "tw" }, next: { item: "k2", at: 2, of: 3 } });
  const run = async (same: boolean) => { const kept = new Map<string, string>(); assert.equal(await pull(ask, (k, v) => { kept.set(k, v); }, () => false, async () => same, 100), false); return [...kept]; };
  assert.deepEqual(await run(false), []);
  assert.deepEqual(await run(true), [["k1", "ONE"]]);
  // 요청이 거절된 것이면 지금처럼 다 받은 글은 남긴다.
  const kept = new Map<string, string>();
  await assert.rejects(pull(async (from) => { if (from) throw new Error("busy"); return { texts: { k1: "ONE" }, next: { item: "k2", at: 0, of: 3 } }; }, (k, v) => { kept.set(k, v); }, () => false, async () => false, 100));
  assert.deepEqual([...kept], [["k1", "ONE"]]);
  // 처음 요청부터 null이면 물을 것도 없다.
  let asked = 0;
  assert.equal(await pull(async () => null, () => {}, () => false, async () => { asked++; return true; }, 100), false);
  assert.equal(asked, 0);
});
