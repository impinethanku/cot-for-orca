/** fix_54의 재현 시험. 저장소의 test/cot54.test.ts로 두고 돌린다. 합성 기록만 쓴다. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { botName, read } from "../src/thoughts.ts";

const dir = mkdtempSync(join(tmpdir(), "cot54-")), was = process.env.ORCA_USER_DATA_PATH;
after(() => {
  db?.close();
  if (was === undefined) delete process.env.ORCA_USER_DATA_PATH; else process.env.ORCA_USER_DATA_PATH = was;
  // 기록 파일은 5초 동안 열려 있다(records.ts의 IDLE_MS).
  setTimeout(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }), 5200).ref();
});

test("F1 저장 중이라 bot.json이 잠깐 비어 있으면 앞서 읽은 이름을 지킨다", async () => {
  const d = join(dir, "empty"); mkdirSync(d); writeFileSync(join(d, "bot.json"), '{"name":"봇"}');
  assert.equal(await botName(d), "봇");
  writeFileSync(join(d, "bot.json"), "");
  assert.equal(await botName(d), "봇");
  writeFileSync(join(d, "bot.json"), '{"name":"새 이름"}');
  assert.equal(await botName(d), "새 이름");
});

let db: DatabaseSync | null = null;
