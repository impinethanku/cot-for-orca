import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import fsp from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dwell, keep, sentences } from "../src/lines.ts";
import { command, image, local, pixels, run, screen, show, text } from "../src/files.ts";
import { joinParts, type Item } from "../src/parts.ts";
import { strings } from "../src/strings.ts";
import { kind } from "../src/safe.ts";
import { toMarkdown } from "../src/export.ts";
import { botName, builder, stateOf, toItems, workPart } from "../src/thoughts.ts";

const ko = strings("ko-KR"), txt = (i: Item) => i.parts ? joinParts(i.parts, i.more ?? 0, ko) : i.text;
const msg = (id: string, role: string, text: string, state = "completed") => ({ item_id: id, kind: "message", message_role: role, lifecycle_state: state, blocks: JSON.stringify([{ type: "text", text }]) });
const tool = (id: string, name: string, state = "completed") => ({ item_id: id, kind: "tool-call", name, lifecycle_state: state });
const turn = (state: string) => ({ item_id: "t", kind: "turn", lifecycle_state: state });

test("문장으로 나누고 파일 이름의 점에서는 안 자름", () => {
  assert.deepEqual(sentences("먼저 본다. `a.ts`를 고친다!\n- **다음** 줄"), [{ text: "먼저 본다. `a.ts`를 고친다!", lead: true }, { text: "다음 줄", lead: true }]);
  assert.equal(sentences("이 문장은 충분히 길어서 혼자 한 줄을 차지해야 합니다. 이 문장도 마찬가지로 충분히 길어서 따로 나와야 합니다.").length, 2);
  assert.deepEqual(sentences("  \n"), []);
});
test("생각과 그 사이에 한 일 한 줄만 남김", () => {
  const items = toItems([msg("0", "user", "질문"), msg("1", "reasoning", "A."), { ...tool("2", "Read"), path: "C:\\a\\b.md" }, { ...tool("3", "Bash"), command: "ls", description: "List files" }, msg("4", "assistant", "답"), msg("5", "user", "또"), { ...tool("6", "Bash"), command: "git status" }, msg("7", "reasoning", "B.")]);
  assert.deepEqual(items.map((i) => [i.kind, txt(i), i.turn]), [["thought", "A.", false], ["work", "읽음: b.md · List files", false], ["work", "git status", true], ["thought", "B.", false]]);
});
test("한 일 한 줄", () => {
  const l = (o: object) => joinParts([workPart({ name: "shell", ...o }, "", 160)], 0, ko);
  assert.equal(l({ command: '"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -NoProfile -Command \'orca bot list\'' }), "orca bot list");
  assert.equal(l({ command: 'cd "C:/a b"; python x.py\necho 1' }), "python x.py echo 1");
  assert.equal(l({ command: "/bin/bash -lc 'npm test'" }), "npm test"); assert.equal(l({ command: "pwsh -Command ls" }), "ls");
  for (const command of ["git push -c user.name=x", "cargo publish -c foo"]) assert.equal(l({ command }), command);
  assert.equal(l({ name: "web_search", description: "search", query: "qwen" }), "검색: qwen");
  assert.equal(l({ name: "edit", path: "C:/a/b.ts" }), "고침: b.ts");
  assert.equal(l({ name: "read", path: "/a/c.md" }), "읽음: c.md");
  assert.equal(l({ name: "" }), "도구 사용");
});
test("턴 상태", () => {
  assert.equal(stateOf([]), "done");
  assert.equal(stateOf([turn("running")]), "thinking");
  assert.equal(stateOf([turn("running"), tool("2", "Bash", "running")]), "tool");
  assert.equal(stateOf([turn("running"), msg("3", "assistant", "x", "running")]), "answering");
  assert.equal(stateOf([msg("1", "reasoning", "x"), turn("completed")]), "done");
});
test("밀리면 빨라짐", () => {
  const l = "가".repeat(60);
  assert.ok(dwell(l, 0, false) > dwell(l, 3, false) && dwell(l, 3, false) > dwell(l, 6, false) && dwell(l, 6, false) > dwell(l, 20, false));
});
test("내보내기 글", () => {
  const md = (i: Partial<Item>) => toMarkdown({ id: "1", kind: "thought", text: "", turn: false, ...i }, ko);
  assert.equal(md({ text: "A." }), "A.\n\n"); assert.equal(md({ kind: "ask", text: "hi\n둘" }), "---\n\n> hi\n> 둘\n\n");
  assert.equal(md({ kind: "work", turn: true, parts: [{ text: "a.md", verb: "read" }, { text: "ls", bad: true }] }), "---\n\n- 읽음: a.md\n- ls (실패)\n\n");
  assert.equal(md({ kind: "work", parts: [{ text: "a\n```\nb" }] }), "````\na\n```\nb\n````\n\n\n");
});
test("그림 크기를 머리말에서 읽음", () => {
  const png = Buffer.alloc(30); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(60000, 16); png.writeUInt32BE(50000, 20); assert.deepEqual(pixels(png), [60000, 50000]);
  const jpg = Buffer.alloc(60); Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]).copy(jpg); Buffer.from([0xff, 0xc2, 0, 17, 8, 0, 20, 0, 30]).copy(jpg, 20); assert.deepEqual(pixels(jpg), [30, 20]);
  assert.equal(pixels(Buffer.alloc(40)), null);
});
test("리눅스에서 같은 부모가 띄운 프로세스의 화면 정보만 가져옴", { skip: process.platform !== "linux" }, async () => {
  const child = spawn("sleep", ["20"], { env: { PATH: process.env.PATH, DISPLAY: ":77", XAUTHORITY: "/x=1", SECRET: "no", XDG_CONFIG_HOME: "/no", KDE_TOKEN: "no" } });
  await new Promise((r) => child.once("spawn", r));
  try { assert.deepEqual(await screen(process.pid), { DISPLAY: ":77", XAUTHORITY: "/x=1" }); assert.deepEqual(await screen(-1), {}); } finally { child.kill(); }
});
test("실행할 프로그램이 없으면 실패로 알림", async () => { assert.equal(await run(["no-such-program-cot", []]), "failed"); });
const win = process.platform === "win32";
test("띄우기 바로 전에 채팅을 옮겼으면 안 띄움", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), f = join(dir, "a.md"); writeFileSync(f, "x"); let asked = 0; const no = async () => { asked++; return false; };
  try { assert.deepEqual([await show(f, false, no), await show(f, true, no), await show(join(dir, "gone.md"), true, no), asked], ["refused", "refused", "refused", 3]); } finally { rmSync(dir, { recursive: true }); }
});
test("파일 줄에만 경로가 붙음", () => {
  const [cwd, abs] = win ? ["C:\\w", "C:\\a\\b.png"] : ["/w", "/a/b.png"];
  const items = toItems([{ ...tool("1", "Read"), path: abs }, msg("2", "reasoning", "A."), { ...tool("3", "read"), path: "x/c.md" }, { ...tool("4", "Bash"), command: "ls" }, msg("5", "reasoning", "B."), { ...tool("6", "Bash"), command: "ls" }, { ...tool("7", "read"), path: "x/c.md" }], cwd);
  assert.deepEqual(items.filter((i) => i.kind === "work").map((i) => [txt(i), i.parts!.map((p) => p.file ?? "")]), [["읽음: b.png", [abs]], ["읽음: c.md · ls", [join(cwd, "x", "c.md"), ""]], ["ls · 읽음: c.md", ["", join(cwd, "x", "c.md")]]]);
});
test("글 파일은 앞 열 줄만", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), put = (n: string, b: string | Buffer) => { const p = join(dir, n); writeFileSync(p, b); return p; };
  try {
    assert.equal(await text(put("a.md", Array.from({ length: 30 }, (_, i) => `${i}줄`).join("\r\n"))), Array.from({ length: 10 }, (_, i) => `${i}줄`).join("\n"));
    assert.ok((await text(put("long.txt", "가".repeat(5000))))!.length === 160);
    for (const [n, b] of [["b.bin", Buffer.from([65, 0, 66])], ["config.json", "{}"], ["cp949.txt", Buffer.from([0xb0, 0xa1, 0xb3, 0xaa])], ["empty.txt", ""], [".env", "A=1"], ["id.pem", "x"], ["my_token.txt", "x"]] as const) assert.equal(await text(put(n, b)), null, n);
    assert.equal(await text(join(dir, "none.txt")), null); assert.equal(await text(dir), null);
    for (const b of ['AWS_SECRET_ACCESS_KEY = "FIXTURE0000000"', "MY_API_KEY=FIXTURE0000000", 'const clientSecret: string = "FIXTURE0000000";', 'let apiKey: string | undefined = "FIXTURE0000000"', "const secret: Readonly<Record<string, string>>['a'] = 'FIXTURE0000000'", '"dbPassword": "FIXTURE0000000"', "x = { accessToken: 'FIXTURE0000000' }", 'const clientSecret:\n  string = "FIXTURE0000000";', 'let token:\n  | string\n  | undefined\n  = "FIXTURE0000000"', 'const secret: () => string = "FIXTURE0000000"', 'class A { secret?: string = "FIXTURE0000000" }', 'const clientSecret:\n { value: string; other: boolean }["value"]\n = "FIXTURE0000000"']) assert.equal(await text(put("s.ts", b)), null, b);
    for (const b of ["const maxTokens = 100000000;", "const name = \"a long ordinary value\";", "import { tokenizer } from \"./tokenizer.ts\";", "const apiKey = \"\";", "const read = (token: Token) => x;", 'let clientSecret: string; const label = "ExampleTextOnly1234";', 'type User = { secret?: string; }; const title = "ExampleTextOnly1234";']) assert.equal(await text(put("n.ts", b)), b);
  } finally { rmSync(dir, { recursive: true }); }
});
test("Authorization: Bearer 토큰이 있는 글은 안 띄움", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), put = (n: string, b: string) => { const p = join(dir, n); writeFileSync(p, b); return p; };
  try {
    for (const [n, b] of [["a.sh", 'curl -H "Authorization: Bearer FIXTURE0000000000000000" https://example.invalid/x'], ["b.md", "curl -H 'authorization: bearer FIXTURE.0000-0000_0000~00/0+0=' x"], ["c.ts", 'fetch(u, { headers: { "Authorization": "Bearer FIXTURE0000000000000000" } });'], ["d.py", "headers = {'Authorization': 'Bearer FIXTURE0000000000000000'}"]] as const) assert.equal(await text(put(n, b)), null, b);
    for (const [n, b] of [["e.md", "## Bearer auth\nSend a bearer token in the Authorization header."], ["f.ts", "headers: { Authorization: `Bearer ${token}` },"], ["g.sh", 'curl -H "Authorization: Bearer $TOKEN" https://example.invalid/x'], ["h.ts", "function bearer(value: string) { return value; }"], ["i.md", "Authorization: Bearer tokens expire."]] as const) assert.equal(await text(put(n, b)), b, b);
    // 4KB만 읽지만, 긴 글에서도 정규식이 느려지지 않는지 본다.
    const start = performance.now();
    for (const b of ["Authorization: Bearer ".repeat(180), `authorization:${" ".repeat(4000)}bearer`, `Authorization: Bearer ${"a".repeat(4000)}`.slice(0, 4000)]) await text(put("long.md", b));
    assert.ok(performance.now() - start < 1000);
  } finally { rmSync(dir, { recursive: true }); }
});
test("대괄호와 따옴표가 있는 이름에 Authorization을 대입해도 안 띄움", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), put = (n: string, b: string) => { const p = join(dir, n); writeFileSync(p, b); return p; };
  try {
    for (const [n, b] of [["a.ts", 'headers["Authorization"] = "Bearer FIXTURE0000000000000000";'], ["b.py", "headers['Authorization'] = 'Bearer FIXTURE0000000000000000'"], ["c.js", "req.headers.authorization = `Bearer FIXTURE0000000000000000`;"], ["d.ts", 'const h = { ["Authorization"]: "Bearer FIXTURE0000000000000000" };'], ["e.sh", "AUTHORIZATION=Bearer FIXTURE0000000000000000"]] as const) assert.equal(await text(put(n, b)), null, b);
    for (const [n, b] of [["f.ts", 'headers["Authorization"] = `Bearer ${token}`;'], ["g.ts", 'headers["Authorization"] = "Bearer " + token;'], ["h.ts", 'if (headers["Authorization"] === "Bearer") return;'], ["i.py", "headers['Authorization'] = get_bearer(token)"], ["j.md", "Set Authorization = Bearer tokens."], ["k.ts", 'const ok = headers["Authorization"]?.startsWith("Bearer ");']] as const) assert.equal(await text(put(n, b)), b, b);
    // 4KB만 읽지만, 긴 글에서도 정규식이 느려지지 않는지 본다.
    const start = performance.now();
    for (const b of ['headers["Authorization"] = "Bearer '.repeat(110), `authorization"]${" ".repeat(2000)}=${" ".repeat(2000)}bearer`, `Authorization"] = Bearer ${"a".repeat(4000)}`.slice(0, 4000), '["Authorization"]='.repeat(220)]) await text(put("long.md", b));
    assert.ok(performance.now() - start < 1000);
  } finally { rmSync(dir, { recursive: true }); }
});
test("Authorization을 함수 인자나 =>로 넘긴 Bearer 토큰도 안 띄움", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), put = (n: string, b: string) => { const p = join(dir, n); writeFileSync(p, b); return p; };
  try {
    for (const [n, b] of [["a.js", 'req.setRequestHeader("Authorization", "Bearer FIXTURE0000000000000000");'], ["b.ts", "headers.set('Authorization', 'Bearer FIXTURE0000000000000000');"], ["c.go", 'req.Header.Set("Authorization", "Bearer FIXTURE0000000000000000")'], ["d.php", "$h = ['Authorization' => 'Bearer FIXTURE0000000000000000'];"], ["e.rb", 'h = { "authorization" => "bearer FIXTURE.0000-0000_0000~00/0+0=" }']] as const) assert.equal(await text(put(n, b)), null, b);
    for (const [n, b] of [["f.sh", "req.Header.Set(\"Authorization\", \"Bearer $TOKEN\")"], ["g.ts", "headers.set('Authorization', `Bearer ${token}`);"], ["h.md", 'req.setRequestHeader("Authorization", "Bearer <YOUR_TOKEN>");'], ["i.php", "$h = ['Authorization' => 'Bearer {{token}}'];"], ["j.ts", 'headers.set("Authorization", "Bearer " + token);'], ["k.md", "Set Authorization, Bearer tokens and cookies in the request."]] as const) assert.equal(await text(put(n, b)), b, b);
    // 4KB만 읽지만, 긴 글에서도 정규식이 느려지지 않는지 본다.
    const start = performance.now();
    for (const b of ['set("Authorization", "Bearer '.repeat(140), `"authorization"${" ".repeat(4000)},`, `'Authorization'${" ".repeat(2000)}=>${" ".repeat(2000)}'bearer`, `"Authorization", "Bearer ${"a".repeat(4000)}`.slice(0, 4000), "'Authorization' => ".repeat(220)]) await text(put("long.md", b));
    assert.ok(performance.now() - start < 1000);
  } finally { rmSync(dir, { recursive: true }); }
});
test("이름 없는 Bearer, 백틱 이름, Basic과 Token, 다른 비밀 이름의 대괄호 대입도 안 띄움", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), put = (n: string, b: string) => { const p = join(dir, n); writeFileSync(p, b); return p; };
  try {
    const hidden = [
      'const auth = "Bearer FIXTURE0000000000000000"', "headers.set(`Authorization`, `Bearer FIXTURE0000000000000000`)", "const auth = 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.FIXTURE0'",
      "Authorization: Basic dXNlcjpwYXNzd29yZA==", 'headers["Authorization"] = "Basic dXNlcjpwYXNzd29yZA=="', 'setRequestHeader("Authorization", "Basic dXNlcjpwYXNzd29yZA==")', "Authorization: Token FIXTURE0000000000000000", "headers.set(`Authorization`, `Token FIXTURE0000000000000000`)",
      'config["apiKey"] = "FIXTURE0000000000000000"', 'process.env["CLIENT_SECRET"] = "FIXTURE0000000000000000"', 'h["x-api-key"] = "FIXTURE0000000000000000"', 'user["password"] = "hunter2hunter2"', "config['apiKey'] = 'FIXTURE0000000000000000'",
      // 지금처럼 숨긴다.
      "Authorization: Bearer YOUR_ACCESS_TOKEN", 'curl -H "Authorization: Bearer YOUR_ACCESS_TOKEN"',
    ];
    for (const b of hidden) assert.equal(await text(put("s.ts", b)), null, b);
    const shown = [
      'const h = "Bearer YOUR_ACCESS_TOKEN"', "Send a Bearer token in the Authorization header.", "Bearer authentication is described in RFC 6750.", "Authorization: Basic authentication is supported.", 'const label = "Bearer token"',
      'config["apiKey"] = process.env.API_KEY', 'config["apiKey"] = "<your key>"', 'obj["token"] = token', 'obj["secretName"] = getSecretName()', 'The `config["apiKey"]` = your key.',
      ...["Bearer", "Basic", "Token"].flatMap((s) => ["$TOKEN", "${token}", "<YOUR_TOKEN>", "{{token}}"].flatMap((v) => [`Authorization: ${s} ${v}`, `headers.set(\`Authorization\`, \`${s} ${v}\`);`, `const auth = "${s} ${v}";`])),
      // 평범한 글, 사용 설명, 타입 선언, 변수만 쓰는 코드.
      'headers.set(`Authorization`, `Basic ${btoa(user + ":" + pass)}`);', "const auth = `Bearer ${accessToken}`;", 'type Scheme = "Bearer" | "Basic" | "Token";', 'const prefix = "Bearer ";',
      'throw new Error("Bearer token missing from Authorization header");', "Use `Authorization: Token <api-token>` for legacy clients.", "Authorization: Basic <base64(user:pass)>", "Pass the token with `Authorization: Bearer`.",
      'config["apiKey"] = config["apiKey"] ?? "";', "settings[\"password\"] = input.value;", 'secrets["apiKey"] = "${API_KEY}"', 'secrets["apiKey"] = "{{api_key}}"', 'env["TOKEN"] = "$TOKEN"', 'if (config["apiKey"] === "") throw new Error("missing");',
      "interface Options { headers: Record<string, string>; token?: string }", 'const ok = h["Authorization"]?.startsWith("Basic ");',
    ];
    for (const b of shown) assert.equal(await text(put("n.ts", b)), b, b);
    // 4KB만 읽지만, 새 갈래마다 긴 글에서도 정규식이 느려지지 않는지 본다.
    const start = performance.now();
    for (const b of ['"Bearer '.repeat(600), `"Bearer ${"a".repeat(4000)}`, `"Bearer${" ".repeat(4000)}`, `"Bearer ${"a".repeat(3980)}1`, '"Bearer aaaaaaaaaaaaaaaaaaaaaaaa '.repeat(200),
      "`Authorization`, `Bearer ".repeat(200), `\`authorization\`${" ".repeat(2000)},${" ".repeat(1990)}\`basic`, `Authorization: Basic ${"a".repeat(4000)}`, "Authorization: Token ".repeat(200), `"Authorization", "Token ${"a".repeat(4000)}`,
      'config["apiKey"] = "'.repeat(200), `x["token"]${" ".repeat(2000)}=${" ".repeat(1990)}"`, `x["password"] = "${"a".repeat(4000)}`, '["secret"]'.repeat(400)]) await text(put("long.md", b.slice(0, 4000)));
    assert.ok(performance.now() - start < 1000);
  } finally { rmSync(dir, { recursive: true }); }
});
test("열 수 있는 파일만", async () => {
  if (win) { assert.equal(local("C:/a/b.png"), "C:\\a\\b.png"); assert.equal(local("/c/a/b.png"), "c:\\a\\b.png");
    for (const p of ["\\\\server\\a.png", "C:\\Users\\x\\CrossDevice\\p\\a.png", 'C:\\a" /x.png', "b.png", null]) assert.equal(local(p), null); }
  else { assert.equal(local("/a/../b.png"), "/b.png"); for (const p of ["b.png", "C:\\a.png", "/a\nb.png", null]) assert.equal(local(p), null); }
  assert.deepEqual(command("C:\\a b\\c.png", false, "win32"), ["explorer.exe", ['"C:\\a b\\c.png"']]);
  assert.deepEqual(command("C:\\a\\c.png", true, "win32"), ["explorer.exe", ['/select,"C:\\a\\c.png"']]);
  for (const p of ["C:\\a\\c.py", "C:\\a\\c.exe", "C:\\a\\c.lnk", "C:\\a\\c.html", "C:\\a\\c"]) assert.match(command(p, false, "win32")[1][0]!, /^\/select,/);
  assert.deepEqual(command("/a b/c.png", false, "darwin"), ["/usr/bin/open", ["/a b/c.png"]]);
  assert.deepEqual(command("/a b/c.sh", false, "darwin"), ["/usr/bin/open", ["-R", "/a b/c.sh"]]);
  assert.deepEqual(command("/tmp/c.py", false, "linux"), ["xdg-open", ["/tmp"]]);
  const gone = win ? "C:\\없는폴더\\a.png" : "/없는폴더/a.png";
  assert.equal(await show(gone, true), "gone"); assert.equal(await show(win ? "//s/a.png" : "a.png", false), "refused");
  assert.equal(await image(win ? "C:\\Windows\\win.ini" : "/etc/hosts", 0), null);
});
test("연달아 한 일", () => {
  const rd = (i: number, p: string) => ({ ...tool(String(i), "Read"), path: `C:\\a\\${p}` });
  const [it] = toItems([rd(1, "x.md"), rd(2, "y.md"), rd(3, "x.md")]);
  assert.equal(txt(it!), "읽음: y.md · x.md");
  const [many] = toItems(Array.from({ length: 33 }, (_, i) => rd(i, `${i}.md`)));
  assert.equal(many!.parts!.length, 30); assert.equal(many!.more, 3); assert.ok(txt(many!).endsWith("32.md (외 3개)"));
});
test("실패, 보낸 글, 영어", () => {
  const items = toItems([{ ...msg("0", "user", ""), ask: "fix  it", typed: 1 }, { ...tool("1", "Bash", "failed"), command: "ls" }, { ...tool("2", "Read"), path: "C:\\a\\b.md" }, msg("3", "reasoning", "A."), { ...msg("4", "user", ""), ask: "worker report", typed: 0 }, msg("5", "reasoning", "B.")]);
  assert.deepEqual(items.map((i) => [i.kind, i.turn]), [["ask", false], ["work", false], ["thought", false], ["thought", true]]);
  assert.equal(items[0]!.text, "fix it"); assert.deepEqual(items[1]!.parts!.map((p) => !!p.bad), [true, false]);
  assert.equal(joinParts(items[1]!.parts!, 2, strings("fr")), "ls · Read: b.md (+2)");
});
test("쏟아진 글에서 남길 줄", () => {
  const l = (text: string, lead = true, kind = "thought") => ({ kind, text, lead }), s = "x".repeat(40);
  assert.deepEqual([...keep([l(s), l(s, false), l("ls", true, "work"), l(s), l(s, false)], 120, 40)].sort(), [0, 2, 3, 4]);
  assert.deepEqual([...keep([l(s), l(s, false), l(s, false), l(s, false)], 120, 40)].sort(), [0, 2, 3]);
  assert.deepEqual([...keep([l(s), l(s), l(s), l(s)], 80, 40)].sort(), [2, 3]);
  assert.deepEqual([...keep([l("x".repeat(9000))], 80, 40)], [0]);
});
test("긴 명령은 잘라 보내고 표시를 남김", () => {
  const row = { ...tool("9", "Bash"), command: "echo " + "a".repeat(500) }, [it] = toItems([row]);
  assert.equal(it!.parts![0]!.text.length, 161); assert.equal(it!.parts![0]!.cut, "9"); assert.equal(workPart(row, "", 20_000).text.length, 505);
  assert.equal(toItems([{ ...row, command: "ls" }])[0]!.parts![0]!.cut, undefined);
});
test("짧아도 여러 줄인 명령은 접힌 줄만 한 줄이고 원문을 다시 받을 표시를 남김", () => {
  const row = { ...tool("8", "Bash"), command: "python x.py # note\nrm -rf build" }, [it] = toItems([row]);
  assert.equal(it!.parts![0]!.text, "python x.py # note rm -rf build"); assert.equal(it!.parts![0]!.cut, "8");
  assert.equal(workPart(row).text, "python x.py # note\nrm -rf build");
  assert.equal(toItems([{ ...row, command: "a  b" }])[0]!.parts![0]!.cut, "8");
  for (const command of ["ls -la", "  git status  "]) assert.equal(toItems([{ ...row, command }])[0]!.parts![0]!.cut, undefined, command);
  assert.equal(toItems([{ ...tool("9", "Read"), path: "/a/b.md" }])[0]!.parts![0]!.cut, undefined);
});
test("접힌 글이 같아도 원문이 다른 명령은 둘 다 남고, 원문까지 같으면 하나만 남음", () => {
  const sh = (id: string, command: string, state = "completed") => ({ ...tool(id, "Bash", state), command }), long = (tail: string) => `echo ${"a".repeat(200)} ${tail}`;
  const cuts = (rows: object[]) => { const [it] = toItems(rows as any); return it!.parts!.map((p) => p.cut ?? p.text); };
  assert.deepEqual(cuts([sh("1", "echo a\nrm b"), sh("2", "echo a rm b")]), ["1", "echo a rm b"]);
  assert.deepEqual(cuts([sh("1", "echo a rm b"), sh("2", "echo a\nrm b")]), ["echo a rm b", "2"]);
  assert.deepEqual(cuts([sh("1", long("x")), sh("2", long("y"))]), ["1", "2"]);
  // 원문까지 같으면 지금처럼 앞의 것을 지우고 뒤의 것이 끝에 남는다(실패 표시도 뒤의 것).
  const [same] = toItems([sh("1", "echo a\nrm b", "failed"), sh("2", "ls"), sh("3", "echo a\nrm b")] as any);
  assert.deepEqual(same!.parts!.map((p) => [p.text, p.cut, !!p.bad]), [["ls", undefined, false], ["echo a rm b", "3", false]]);
  assert.deepEqual(cuts([sh("1", long("x")), sh("2", long("y")), sh("3", long("x"))]), ["2", "3"]);
  // 나눠 읽어도 같고, 30개 한도와 앞의 개수도 맞는다. 화면으로 가는 줄에는 원문을 싣지 않는다.
  const b = builder(); for (let i = 0; i < 33; i++) b.push(sh(`c${i}`, long(String(i))) as any); b.push(sh("again", long("32")) as any);
  const [it] = b.out; assert.deepEqual([it!.parts!.length, it!.more, it!.parts!.at(-1)!.cut, it!.parts![0]!.cut], [30, 3, "again", "c3"]);
  assert.ok(it!.parts!.every((p) => p.text.length <= 161)); assert.ok(!JSON.stringify(b.out).includes(" 32"));
});
test("걸린 시간과 기다린 시간", () => {
  const M = 60_000, T = 1e12, at = (r: object, m: number, done?: number) => ({ ...r, seen: T + m * M, ...(done !== undefined && { done: T + done * M }) }) as any;
  const u = (id: string) => ({ ...msg(id, "user", ""), ask: id, typed: 1 }), run = (rows: any[]) => { const b = builder(); rows.forEach(b.push); const now = b.now(); return [b.out.map((i) => [i.kind, i.gap ? (i.gap.to - i.gap.from) / M : i.ms === undefined ? null : i.ms / M]), now]; };
  const rows = [at(u("a"), 0), at({ ...turn("completed"), item_id: "t1" }, 0, 10), at(msg("1", "reasoning", "A."), 1), at({ ...tool("2", "Bash"), command: "ls" }, 5), at({ item_id: "d", kind: "diff" }, 6), at({ ...tool("3", "Bash"), command: "pwd" }, 7), at(msg("4", "reasoning", "B."), 9), at(msg("5", "assistant", "답"), 9.5)];
  const first = [["ask", null], ["thought", 4], ["work", 4], ["thought", 0.5]];
  assert.deepEqual(run(rows), [first, { idle: T + 10 * M }]);
  // 30분 뒤 새 글, 지금은 도구가 도는 중
  assert.deepEqual(run([...rows, at(u("b"), 40), at({ ...turn("running"), item_id: "t2" }, 40), at(msg("6", "reasoning", "C."), 41), at(tool("7", "Bash", "running"), 42)]), [[...first, ["gap", 30], ["ask", null], ["thought", 1], ["work", null]], { since: T + 42 * M }]);
  // 답 없이 멈춤을 누른 차례: 생각은 끝날 때까지
  assert.deepEqual(run([at(turn("interrupted"), 0, 7), at(msg("1", "reasoning", "A."), 1), at(u("b"), 7.2)]), [[["thought", 6], ["ask", null]], {}]);
  // 도는 중에 보탠 글 앞은 기다린 시간이 아니다
  assert.deepEqual(run([at(turn("completed"), 0, 20), at(msg("1", "reasoning", "A."), 1), at(u("b"), 8)])[0], [["thought", 7], ["ask", null]]);
  // 질문을 띄운 동안은 기다린 시간이고 도구 시간이 아니다
  const q = [at(turn("running"), 0), at(tool("1", "Bash"), 1), at(tool("2", "AskUserQuestion"), 2)];
  assert.deepEqual(run(q), [[["work", 1]], { idle: T + 2 * M }]);
  assert.deepEqual(run([...q, at(msg("3", "reasoning", "A."), 17)]), [[["work", 1], ["gap", 15], ["thought", null]], { since: T + 17 * M }]);
  // 곧바로 답해도 질문 앞뒤의 일은 걸린 시간을 따로 잰다
  assert.deepEqual(run([...q, at(tool("3", "Bash"), 2.5), at(msg("4", "reasoning", "A."), 4.5)]), [[["work", 1], ["work", 2], ["thought", null]], { since: T + 4.5 * M }]);
  // 시각이 없으면 아무것도 안 적는다
  assert.deepEqual(run([msg("1", "reasoning", "A."), tool("2", "Bash"), msg("3", "reasoning", "B.")]), [[["thought", null], ["work", null], ["thought", null]], {}]);
  assert.equal(toMarkdown({ id: "g", kind: "gap", text: "", turn: false, gap: { from: 0, to: M } }, ko), "");
  assert.deepEqual([ko.idle(0, 3, 12), strings("en").idle(0, 0, 12), strings("en").idle(2, 4, 9)], ["3시간 12분 대기", "Idle for 12m", "Idle for 2d 4h"]);
});
test("오류 정보에는 정해 둔 종류 이름만", () => {
  const leak = ["secret-report.md", "my-private-chat-text", "accountToken_123secret", "C:\\Users\\kim", "비밀 계획", "plan v2 final"];
  const errs = [new Error("Failed to parse secret-report.md"), new SyntaxError("Unexpected token my-private-chat-text in JSON"), new ReferenceError("accountToken_123secret is not defined"), Object.assign(new Error("open C:\\Users\\kim\\비밀 계획.md"), { name: "plan v2 final" }), Object.assign(new Error("x"), { code: "rate_limited" }), Object.assign(new Error("x"), { code: "accountToken_123secret" }), "비밀 계획", null, { name: { toString: () => "secret-report.md" } }];
  const out = errs.map(kind); assert.deepEqual(out, ["Error", "SyntaxError", "ReferenceError", "Error", "Error (rate_limited)", "Error", "Error", "Error", "Error"]);
  for (const w of leak) assert.ok(!out.join(" ").includes(w), w);
});
test("bot.json을 빨리 못 읽으면 기다리지 않고, 늦은 읽기는 폴더마다 하나만", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-"));
  try {
    writeFileSync(join(dir, "bot.json"), JSON.stringify({ name: "봇" }));
    assert.equal(await botName(dir), "봇");
    assert.equal(await botName(join(dir, "none")), ""); assert.equal(await botName(""), "");
  } finally { rmSync(dir, { recursive: true }); }
  // 느린 네트워크 폴더 대신 늦게 끝나는 읽기를 넣는다.
  let calls = 0, finish!: (name: string) => void;
  const slow = () => { calls++; return new Promise<string>((done) => { finish = done; }); };
  const start = performance.now();
  assert.equal(await botName("/slow/a", slow, 50), "");
  assert.equal(await botName("/slow/a", slow, 50), "");
  assert.ok(performance.now() - start < 1000);
  // 앞의 읽기가 안 끝났으면 새로 읽지 않는다.
  assert.equal(calls, 1);
  finish("늦은 봇"); await new Promise((r) => setTimeout(r));
  // 끝난 뒤에는 다시 읽고, 또 늦으면 마지막으로 읽은 이름을 쓴다(이름이 provider와 번갈아 바뀌지 않게).
  assert.equal(await botName("/slow/a", slow, 50), "늦은 봇"); assert.equal(calls, 2);
  finish("새 이름"); await new Promise((r) => setTimeout(r));
  assert.equal(await botName("/slow/a", async () => "빠른 봇", 50), "빠른 봇");
});
test("빈 bot.json을 읽은 직후에 저장이 끝나도 앞서 읽은 이름을 지키고, 다음 읽기에 새 이름이 보임", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cot-")), file = join(dir, "bot.json"), open = fsp.open;
  try {
    writeFileSync(file, '{"name":"봇"}');
    assert.equal(await botName(dir), "봇");
    writeFileSync(file, "");
    // 빈 파일을 열었다 닫는 순간 저장이 끝난다.
    fsp.open = (async (...a: Parameters<typeof open>) => {
      const h = await open(...a), close = h.close.bind(h);
      h.close = async () => { await close(); writeFileSync(file, '{"name":"새 이름"}'); };
      return h;
    }) as typeof open;
    syncBuiltinESMExports();
    assert.equal(await botName(dir), "봇");
    fsp.open = open; syncBuiltinESMExports();
    assert.equal(await botName(dir), "새 이름");
  } finally { fsp.open = open; syncBuiltinESMExports(); rmSync(dir, { recursive: true, force: true }); }
});
