/**
 * Shows the CoT panel. The plugin API has no call for that, so this runs Orca's own CLI,
 * the same way Speak to Me opens a chat.
 */
import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** Where Orca keeps its CLI next to the app; on Linux `orca` is the screen reader, so Orca's is `orca-ide`. */
export function bundledClis(exe = process.execPath, platform = process.platform): string[] {
  if (platform === "win32") return ["orca.exe", "orca.cmd"].map((name) => join(dirname(exe), "resources", "bin", name));
  if (platform !== "darwin") return [join(dirname(exe), "resources", "bin", "orca-ide")];
  const found: string[] = []; // .../Orca.app/Contents/MacOS/Orca, or a helper app further in
  for (let up = dirname(exe); up !== dirname(up); up = dirname(up)) if (basename(up) === "Contents") found.push(join(up, "Resources", "bin", "orca"));
  return found;
}

/** A path the shell would read as more than a path (quote, $, backtick, %) is never used. */
const PLAIN = (path: string) => !/["$`%]/.test(path);

async function cli(): Promise<string> {
  const env = process.env.ORCA_CLI_COMMAND;
  if (env && PLAIN(env)) return `"${env}"`;
  for (const path of bundledClis()) if (PLAIN(path) && (await access(path).then(() => true, () => false))) return `"${path}"`;
  // Unquoted when found on PATH: a quoted bare name gives .cmd files a wrong %~dp0.
  return process.platform === "linux" ? "orca-ide" : "orca";
}

/** Only keys and ids Orca itself printed go into the command line; anything else is refused. */
const SAFE = /^[\p{L}\p{N}._:@-]+$/u;

async function orca(args: string[]): Promise<Record<string, unknown>> {
  for (const arg of args) if (!SAFE.test(arg)) throw new Error(`unexpected characters in ${JSON.stringify(arg)}`);
  const line = `${await cli()} ${args.join(" ")} --json`;
  const stdout = await new Promise<string>((resolve, reject) =>
    execFile(line, { shell: true, windowsHide: true, timeout: 15_000, cwd: homedir() }, (error, out) => (error && !out ? reject(error) : resolve(String(out)))),
  );
  let reply: { ok?: boolean; result?: Record<string, unknown>; error?: { message?: string } } = {};
  try {
    reply = JSON.parse(stdout);
  } catch {
    throw new Error(`orca ${args[0]} printed no JSON`);
  }
  if (reply.ok === false) throw new Error(reply.error?.message ?? `orca ${args[0]} failed`);
  return reply.result ?? {};
}

type Listed = { pluginKey?: string; status?: string; isDev?: boolean; panels?: { id?: string }[] };

/** This copy's folder (src/openpanel.ts sits one level down). */
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * The key of the copy whose button was clicked, never another copy's.
 * Orca installs a marketplace copy in a folder named after its key ("<publisher>.cot-panel");
 * any other folder is a development copy ("local.cot-panel"). Two development copies at once are refused.
 */
export function ownKey(plugins: Listed[], root = ROOT, id = "cot-panel", panel = "thoughts"): string | null {
  const mine = plugins.filter((p) => p.pluginKey?.endsWith(`.${id}`) && (p.panels ?? []).some((x) => x.id === panel));
  const on = (p: Listed) => p.status === "running" || p.status === "idle";
  const parts = root.split(/[\\/]/);
  const installed = mine.find((p) => !p.isDev && parts.includes(p.pluginKey!));
  if (installed) return on(installed) ? installed.pluginKey! : null;
  const dev = mine.filter((p) => p.isDev && on(p));
  return dev.length === 1 ? dev[0].pluginKey! : null;
}

let known: string | null = null;

async function lookUp(): Promise<string> {
  const list = (await orca(["plugin", "list"])).plugins as Listed[] | undefined;
  const key = ownKey(list ?? []);
  if (!key) throw new Error(`Orca does not list this copy of CoT (${ROOT.split(sep).slice(-2).join(sep)}) as enabled, or lists more than one development copy.`);
  return key;
}

/** Shows the CoT panel in the right sidebar, opening the sidebar if it is closed. */
export async function openPanel(): Promise<void> {
  const cached = known;
  known = cached ?? (await lookUp());
  try {
    await orca(["plugin", "open", known, "--panel", "thoughts"]);
  } catch (error) {
    known = null;
    if (!cached) throw error;
    // The remembered key can go stale (the other copy was turned on or off); look it up once more now.
    known = await lookUp();
    await orca(["plugin", "open", known, "--panel", "thoughts"]);
  }
}
