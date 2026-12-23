/** 한 일 줄에 적힌 파일을 미리 보거나 연다. 파일은 읽기만 한다. 경로는 워커가 지금 채팅의 기록에서 찾은 것만 들어온다. */
import { spawn } from "node:child_process";
import { open as openFile, readdir, readFile, realpath, stat, type FileHandle } from "node:fs/promises";
import { dirname, extname, normalize } from "node:path";

const WIN = process.platform === "win32", MAC = process.platform === "darwin";

const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;
/** 글 미리보기는 문서와 소스 코드만. 설정 파일(json, yaml, env, ini 등)은 비밀 값이 들어 있을 수 있어 뺀다. */
const TEXT = /\.(md|mdx|markdown|txt|rst|adoc|[cm]?[jt]sx?|vue|svelte|astro|css|scss|less|html?|py|rb|rs|go|java|kt|kts|swift|dart|c|h|cc|cpp|hpp|cs|php|lua|sql|r|jl|ex|exs|hs|ml|scala|sh|ps1|bat)$/i;
const SECRET_NAME = /token|secret|credential|password|passwd|[\\/]\.(ssh|aws|gnupg|kube|docker)[\\/]/i;
// 이름은 MY_API_KEY, clientSecret처럼 앞에 다른 말이 붙어도, 타입이 여러 줄에 걸쳐도 잡는다. "Authorization: Bearer <토큰>"과 headers["Authorization"] = "Bearer <토큰>"은 Bearer(Basic, Token도) 뒤의 토큰을 본다($TOKEN, ${token} 같은 변수는 뺀다).
// set("Authorization", "Bearer <토큰>")처럼 인자로 넘기거나 'Authorization' => 'Bearer <토큰>'으로 적은 것도 본다. 글 속의 "Authorization, Bearer ..."와 헷갈리지 않게 양쪽 다 따옴표(백틱 포함) 안일 때만.
// 이름 없이 따옴표 안에 "Bearer <토큰>"만 있으면 토큰에 숫자가 있을 때만 본다("Bearer YOUR_ACCESS_TOKEN" 같은 자리 표시와 가르려고). config["apiKey"] = "<값>"처럼 대괄호로 대입한 것은 값이 따옴표 안일 때만 보고, <...>, ${...}, {{...}} 같은 자리 표시는 뺀다.
const SECRET_TEXT = /-----BEGIN [A-Z ]*PRIVATE KEY|authorization["'`]?\]?\s*[:=]\s*["'`]?(?:bearer|basic|token)\s+[-A-Za-z0-9._~+/]{16,}|authorization["'`]\s*(?:,|=>)\s*["'`](?:bearer|basic|token)\s+[-A-Za-z0-9._~+/]{16,}|["'`]bearer\s+(?=[-A-Za-z0-9._~+/]*\d)[-A-Za-z0-9._~+/]{16,}=*["'`]|(?:api[_-]?key|(?:access|private|secret)[_-]?key|secret|token|passw(?:or)?d)["'`]\]\s*=\s*["'`][^\s"'`<>{}$]{8,}["'`]|(api[_-]?key|(access|private|secret)[_-]?key|secret|token|passw(or)?d|authorization|bearer)["'?]?\s*(:(?:[^=;{}]|=>|\{[^{}]{0,200}\}){1,160}=(?!>)|[:=])\s*["'`]?[^\s"'`]{8,}|\b(sk|ghp|gho|xox[bp]|AKIA)[-_A-Za-z0-9]{16,}/i;
// Authorization 뒤의 16자보다 짧은 값(위 SECRET_TEXT는 16자부터 본다). 8자부터, 숫자나 끝의 =이 있거나 소문자 뒤에 대문자가 오면 값으로 본다("Bearer token", "Basic authentication" 같은 글과 가르려고).
// 대소문자를 가려야 해서 값은 따로 본다(SECRET_TEXT는 대소문자를 가리지 않는다).
const SHORT_AUTH = /authorization["'`]?\]?\s*[:=]\s*["'`]?(?:bearer|basic|token)\s+([-A-Za-z0-9._~+/]{8,}=*)|authorization["'`]\s*(?:,|=>)\s*["'`](?:bearer|basic|token)\s+([-A-Za-z0-9._~+/]{8,}=*)/gi;
const SHORT_VALUE = /\d|[a-z][A-Z]|=$/;
// 다만 예시에 쓰는 낱말을 이어 쓴 자리 표시(accessToken, yourApiKey, YourToken, clientSecret)는 띄운다. 숫자도 =도 없이 글자만이고, 대문자로 나눈 조각이 모두 아래 낱말일 때만.
// 모양으로는 가르지 않는다(OpenSesame, SummerTime, AdminPass 같은 짧은 비밀값도 낙타 표기다). 애매하면 가리는 쪽이라 낱말은 꼭 필요한 것만 둔다.
const WORDS = new Set("your my the access api auth bearer client id jwt key refresh secret session token user value here".split(" "));
const words = (v: string) => /^[A-Za-z]+$/.test(v) && v.split(/(?=[A-Z])/).every((w) => WORDS.has(w.toLowerCase()));
const secret = (all: string) => SECRET_TEXT.test(all) || [...all.matchAll(SHORT_AUTH)].some((m) => { const v = m[1] ?? m[2] ?? ""; return SHORT_VALUE.test(v) && !words(v); });
// 여는 것만으로 실행되지 않는 종류만 기본 앱으로 연다. 스크립트 같은 나머지는 폴더에서 보여 준다.
const SAFE = new Set(".png .jpg .jpeg .webp .gif .bmp .avif .pdf .md .txt .log .json .jsonl .csv .tsv .yaml .yml .docx .xlsx .pptx .mp4 .mov .webm .mp3 .wav .glb .blend".split(" "));
const CHUNK = 540_000, MAX = 16 * 1024 * 1024, PIXELS = 40_000_000;

/** 이 컴퓨터의 절대 경로만. 윈도우의 네트워크 경로와 연결된 폰·태블릿 폴더(읽으면 내려받음)는 다루지 않는다. */
export function local(path: unknown): string | null {
  if (!WIN) { const p = normalize(String(path ?? "")); return p.startsWith("/") && !/[\u0000-\u001f]/.test(p) ? p : null; }
  const p = normalize(String(path ?? "").replace(/^\/([a-z])\//i, "$1:/"));
  return /^[a-z]:\\/i.test(p) && !/["<>|?*\u0000-\u001f]/.test(p) && !/:/.test(p.slice(2)) && !/\\CrossDevice\\/i.test(p) ? p : null;
}
/** 링크, 정션, 네트워크 드라이브를 따라간 실제 위치. 그곳이 이 컴퓨터가 아니면 null. strict면 못 따라간 오류를 null로 삼키지 않고 던진다(잠깐 못 읽은 것과 없는 것을 가르려고). */
export async function real(path: unknown, strict = false): Promise<string | null> {
  const p = local(path);
  return p ? local(await realpath(p).catch((e) => { if (strict) throw e; return ""; })) : null;
}
/** 연 뒤에 그 파일 자체를 확인한다(확인과 열기 사이에 바뀌는 일을 막음). strict면 읽기 오류를 null로 삼키지 않고 던진다. */
export async function withFile<T>(p: string, use: (f: FileHandle, size: number, stamp: string) => Promise<T | null>, strict = false): Promise<T | null> {
  const no = (e: unknown) => { if (strict) throw e; return null; };
  if (!(await stat(p).then((s) => s.isFile(), (e) => no(e) ?? false))) return null;
  const f = await openFile(p, "r").catch(no);
  if (!f) return null;
  try { const s = await f.stat(); return s.isFile() && s.size ? await use(f, s.size, `${s.ino}:${s.size}:${s.mtimeMs}`) : null; } catch (e) { return no(e); } finally { await f.close(); }
}

/** 그림 머리말에 적힌 가로 × 세로. 모르는 형식이면 null이고, 그러면 펼치지 않는다. */
export function pixels(b: Buffer): [number, number] | null {
  if (b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString("latin1", 0, 3) === "GIF") return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.toString("latin1", 0, 2) === "BM") return [Math.abs(b.readInt32LE(18)), Math.abs(b.readInt32LE(22))];
  if (b.toString("latin1", 8, 12) === "WEBP") {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1]; }
    return kind === "VP8 " ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : null;
  }
  if (b.readUInt16BE(0) === 0xffd8) for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

export type Shot = { data: string; more: boolean; stamp: string } | { same: true };
/** 그림을 나눠 준다. stamp는 받는 도중이나 다시 볼 때 파일이 바뀌었는지 가린다. */
export async function image(path: unknown, part: unknown, stamp?: unknown): Promise<Shot | null> {
  const p = await real(path);
  if (!p || !IMAGE.test(p) || !Number.isInteger(part) || (part as number) < 0) return null;
  return withFile<Shot>(p, async (f, size, now) => {
    const at = (part as number) * CHUNK;
    if (size > MAX || at >= size) return null;
    if (!part && stamp === now) return { same: true };
    if (part && stamp !== now) return null;
    const { buffer, bytesRead } = await f.read(Buffer.alloc(Math.min(CHUNK, size - at)), 0, undefined, at);
    if (!part) { const d = pixels(buffer.subarray(0, bytesRead)); if (!d || !d[0] || !d[1] || d[0] * d[1] > PIXELS) return null; }
    return { data: buffer.toString("base64", 0, bytesRead), more: at + bytesRead < size, stamp: now };
  });
}

/** 문서나 소스 코드의 앞 열 줄. 앞 4KB만 읽고, 비밀 값처럼 보이는 글이 있으면 통째로 안 띄운다. */
export async function text(path: unknown): Promise<string | null> {
  const p = await real(path);
  if (!p || !TEXT.test(p) || SECRET_NAME.test(p)) return null;
  return withFile(p, async (f) => {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(4096), 0, 4096, 0);
    if (buffer.subarray(0, bytesRead).includes(0)) return null;
    // stream: 4KB 끝에서 잘린 글자는 버리고, UTF-8이 아니면 깨진 글 대신 안 띄운다.
    const all = new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytesRead), { stream: true });
    return secret(all) ? null : all.split(/\r?\n/).slice(0, 10).map((l) => l.slice(0, 160)).join("\n").trimEnd() || null;
  });
}

/** 파일을 열거나 폴더에서 보여 줄 명령. 셸을 거치지 않는다. */
export function command(path: string, folder: boolean, platform = process.platform): [string, string[]] {
  const reveal = folder || !SAFE.has(extname(path).toLowerCase());
  if (platform === "win32") return ["explorer.exe", [reveal ? `/select,"${path}"` : `"${path}"`]];
  if (platform === "darwin") return ["/usr/bin/open", reveal ? ["-R", path] : [path]];
  return ["xdg-open", [reveal ? dirname(path) : path]];
}
const opener = (dir: string): [string, string[]] => (WIN ? ["explorer.exe", [`"${dir}"`]] : [MAC ? "/usr/bin/open" : "xdg-open", [dir]]);

export type Opened = "ok" | "gone" | "refused" | "failed";
/** still: 준비하는 동안 채팅을 옮겼는지 띄우기 바로 전에 묻는다. */
export async function show(path: unknown, folder: boolean, still?: () => Promise<boolean>): Promise<Opened> {
  const p = local(path);
  if (!p) return "refused";
  // 파일이 지워졌으면 폴더라도 열어 준다.
  if (!(await stat(p).catch(() => null))) { const d = await real(dirname(p)); return folder && d ? run(opener(d), still) : "gone"; }
  // 확장자는 링크가 아니라 실제 파일 이름으로 본다.
  const at = await real(p), info = at ? await stat(at).catch(() => null) : null;
  if (!at || !info) return "refused";
  // 맥의 .app처럼 실행되는 폴더가 있어, 이름에 확장자가 있는 폴더는 열지 않고 보여만 준다.
  return run(info.isDirectory() && !extname(at) ? opener(at) : command(at, folder || info.isDirectory()), still);
}
const SCREEN = /^(DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|DESKTOP_SESSION|KDE_FULL_SESSION|KDE_SESSION_VERSION|XDG_(RUNTIME_DIR|CURRENT_DESKTOP|SESSION_TYPE|SESSION_DESKTOP|DATA_DIRS|CONFIG_DIRS))=/;
/** Orca는 워커에 화면 정보(DISPLAY 등)를 넘기지 않아 리눅스에서 xdg-open이 앱을 못 띄운다. 같은 Orca가 띄운 다른 프로세스에서 화면 정보만 읽는다. */
export async function screen(orca = process.ppid): Promise<Record<string, string>> {
  for (const id of (await readdir("/proc").catch(() => [])).filter((n) => /^\d+$/.test(n))) {
    // 이름에 괄호나 공백이 있어도 되게 마지막 ")" 뒤를 본다: 상태, 부모 번호.
    const line = await readFile(`/proc/${id}/stat`, "utf8").catch(() => "");
    if (Number(line.slice(line.lastIndexOf(")") + 2).split(" ")[1]) !== orca) continue;
    const all = (await readFile(`/proc/${id}/environ`, "utf8").catch(() => "")).split("\0").filter((v) => SCREEN.test(v));
    if (all.some((v) => /^(WAYLAND_)?DISPLAY=./.test(v))) return Object.fromEntries(all.map((v) => [v.slice(0, v.indexOf("=")), v.slice(v.indexOf("=") + 1)]));
  }
  return {};
}
/** 프로그램이 실제로 시작됐을 때만 ok. 탐색기는 잘 열려도 1로 끝나므로 윈도우에서는 종료 값을 보지 않는다. */
export async function run([file, args]: [string, string[]], still?: () => Promise<boolean>): Promise<Opened> {
  const env = WIN || MAC || process.env.DISPLAY || process.env.WAYLAND_DISPLAY ? process.env : { ...process.env, ...(await screen()) };
  if (still && !(await still())) return "refused";
  return new Promise((done) => {
    const child = spawn(file, args, { env, windowsVerbatimArguments: WIN, detached: true, stdio: "ignore" });
    child.on("error", () => done("failed"));
    child.on("spawn", () => { if (WIN) done("ok"); else setTimeout(() => done("ok"), 1500).unref(); });
    if (!WIN) child.on("exit", (code) => done(code ? "failed" : "ok"));
    child.unref();
  });
}
