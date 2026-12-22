import { test } from "node:test";
import assert from "node:assert/strict";
import { sink, stick } from "../src/lines.ts";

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
