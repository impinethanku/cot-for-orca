/** 짧은 Authorization 값을 가리는 미리보기와, 도는 중에 글이 왔을 때 흐르는 시간의 자리를 본다. 합성 글과 기록만 쓴다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "../src/files.ts";
import { clockAt } from "../src/lines.ts";
import { builder } from "../src/thoughts.ts";

async function preview(bodies: string[], hidden: boolean) {
  const dir = mkdtempSync(join(tmpdir(), "cot-"));
  try {
    const wrong: string[] = [];
    for (const b of bodies) {
      const p = join(dir, "s.md");
      writeFileSync(p, b);
      if (((await text(p)) === null) !== hidden) wrong.push(b);
    }
    assert.deepEqual(wrong, []);
  } finally { rmSync(dir, { recursive: true }); }
}

test("#1 16자보다 짧은 Authorization 값도 안 띄움", () => preview([
  "Authorization: Basic YWRtaW46YWRtaW4=",
  "Authorization: Basic dXNlcjpwYXNz",
  'headers["Authorization"] = "Token abc123def456"',
  "Authorization: Bearer abc123def456ghi",
  'headers.set("Authorization", "Token abc123def456");',
  "curl -H 'Authorization: Basic YWRtaW46YWRtaW4=' https://example.invalid/x",
], true));

test("#1 자리 표시와 평범한 설명 글은 그대로 띄움", () => preview([
  ...["Bearer", "Basic", "Token"].flatMap((s) => ["$TOKEN", "${token}", "<token>", "{{token}}"].map((v) => `Authorization: ${s} ${v}`)),
  "Authorization: Bearer token",
  "Send the header Authorization: Bearer token.",
  'headers.set("Authorization", "Bearer token");',
  "Authorization: Basic auth",
  "Authorization: Basic authentication is supported.",
  "Authorization: Bearer tokens expire.",
  "Authorization: Bearer credentials",
  "Set Authorization = Bearer tokens.",
], false));

test("예시에 쓰는 낱말을 이어 쓴 자리 표시는 띄움", () => preview([
  "Authorization: Bearer accessToken",
  "Authorization: Bearer yourApiKey",
  "Authorization: Token YourToken",
  'headers.set("Authorization", "Bearer accessToken");',
], false));

test("낱말을 이어 쓴 것처럼 보여도 숫자가 있거나 낱말이 아닌 값은 계속 안 띄움", () => preview([
  "Authorization: Basic dXNlcjpwYXNz",
  "Authorization: Bearer accessToken123",
  "Authorization: Bearer qLmZrTkPwVbN",
], true));

test("낱말을 이어 쓴 짧은 비밀값은 안 띄우고, 자리 표시에 쓰는 낱말만 이어 쓴 값은 띄움", async () => {
  await preview([
    "Authorization: Token OpenSesame",
    "Authorization: Bearer OpenSesame",
    ...["SummerTime", "CorrectHorse", "AdminPass", "hunterPass", "PassWord", "iloveYou", "ProdSecret", "HelloWorld"].map((v) => `Authorization: Bearer ${v}`),
    'headers.set("Authorization", "Token SummerTime");',
  ], true);
  await preview(["accessToken", "yourApiKey", "YourToken", "clientSecret", "clientId", "myRefreshToken"].map((v) => `Authorization: Bearer ${v}`), false);
});

test("숫자도 대문자도 없이 끝의 =만 있는 짧은 값도 안 띄움", () => preview([
  "Authorization: Basic abcdefgh=",
  "Authorization: Bearer abcdefghij==",
], true));

// 흐르는 시간을 둘 곳: 줄 번호(그 도구 묶음 줄), "dots"(점 셋 옆), null(어디에도 안 띄움).
const at = (l: { kind: string; ms?: number }[], tools: boolean) => clockAt(l, tools);
const work = { kind: "work" }, ask = { kind: "ask" }, thought = { kind: "thought" }, ended = { kind: "work", ms: 1000 };

test("#2 도는 중에 사람 글이 오면 시간은 도구 묶음 줄에 남는다", () => {
  assert.equal(at([thought, work, ask], true), 1);
  assert.equal(at([work, ask, ask], true), 0);
  assert.equal(at([work, ask], false), null);
});

test("#2 사람 글이 없거나 생각 중이면 지금과 같다", () => {
  assert.equal(at([thought, work], true), "dots");
  assert.equal(at([thought, work], false), null);
  assert.equal(at([ask, work, thought], true), "dots");
  assert.equal(at([ask, work, thought], false), "dots");
});

test("builder는 도는 중에 사람 글이 와도 묶음이 시작한 때를 넘기고, 차례가 끝나면 그 줄의 걸린 시간을 정한다", () => {
  const b = builder("");
  const turn = (done: number) => ({ item_id: "t", kind: "turn", lifecycle_state: done ? "completed" : "running", seen: 1000, done });
  b.push(turn(0));
  b.push({ item_id: "1", kind: "tool-call", name: "Bash", lifecycle_state: "running", seen: 2000 });
  b.push({ item_id: "m", kind: "message", message_role: "user", typed: 1, lifecycle_state: "completed", seen: 3000, blocks: JSON.stringify([{ type: "text", text: "잠깐" }]) });
  assert.deepEqual(b.now(), { since: 2000 });
  const c = builder("");
  c.push(turn(9000));
  c.push({ item_id: "1", kind: "tool-call", name: "Bash", lifecycle_state: "completed", seen: 2000 });
  c.push({ item_id: "m", kind: "message", message_role: "user", typed: 1, lifecycle_state: "completed", seen: 3000, blocks: JSON.stringify([{ type: "text", text: "잠깐" }]) });
  assert.deepEqual(c.now(), { idle: 9000 });
  assert.equal(c.out[0]!.ms, 7000);
});

test("마지막이 사람 글뿐이거나 끝난 묶음 뒤의 사람 글이면 점 셋 옆, 끝난 묶음 뒤에 도는 묶음이면 그 줄", () => {
  assert.equal(at([], true), "dots");
  assert.equal(at([ask], true), "dots");
  assert.equal(at([ended, ask], true), "dots");
  assert.equal(at([ended, work, ask], true), 1);
});
