import { test } from "node:test";
import assert from "node:assert/strict";
import { stick } from "../src/lines.ts";

test("줄을 바꿔 넣은 뒤에는 따라가던 중일 때만 맨 아래로", () => {
  // 펼친 줄의 원문이 와서 줄이 길어져도 새 줄이 없으면 play()가 내려가지 않는다.
  assert.equal(stick(true, true), true);
  // 위로 올려 읽는 중이면 그대로 둔다.
  assert.equal(stick(false, true), false);
  // 바꿔 넣은 줄이 없으면 할 일이 없다.
  assert.equal(stick(true, false), false);
  assert.equal(stick(false, false), false);
});
