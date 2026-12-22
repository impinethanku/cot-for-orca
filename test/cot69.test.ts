/** 저장소의 test/cot69.test.ts로 두고 돌린다. 합성 글과 기록만 쓴다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "../src/files.ts";

async function preview(bodies: string[], hidden: boolean) {
  const dir = mkdtempSync(join(tmpdir(), "cot69-"));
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
