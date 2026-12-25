# CoT: See your agent's thoughts

[한국어](README.ko.md)

<p align="center"><a href="https://github.com/impinethanku/cot-for-orca/releases"><img src="media/badges/release.svg" alt="release" height="28"></a> <a href="LICENSE"><img src="media/badges/license.svg" alt="license" height="28"></a> <a href="https://orca.dev/download"><img src="media/badges/orca.svg" alt="Orca version" height="28"></a> <a href="#install"><img src="media/badges/platforms.svg" alt="platforms" height="28"></a></p>

**TL;DR:** CoT keeps your agent's thoughts open beside the chat so you can step in before it goes the wrong way. It shows the reasoning Orca folds away once the answer arrives. Works on Windows, Mac and Linux.

**Some models don't share their thoughts**, such as GPT models and Claude run through OpenCode. For those, the panel shows only what the agent did, such as files and commands. See [Agents and models](#agents-and-models).

<img src="media/cover.png" alt="CoT: while the agent thinks about redesigning the whole page, you step in with: Wait, just the button!">

https://github.com/user-attachments/assets/46c4a86b-df6f-4ce4-8e40-97336bc08051

I often watch an agent work and realize I left out something important. Other times I can see it heading the wrong way.

Orca folds the thinking away once the answer arrives, so I made CoT. It keeps the reasoning your agent shares open next to the chat, so you can catch those moments while they happen. It runs on Windows, Mac and Linux.

The panel shows what the model shares: some models share their reasoning, some share a summary, and some share nothing. Thoughts appear in the language the model uses, so they may be in English. Menus and labels are in Korean when Orca is set to Korean, and in English otherwise.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/demo-dark.gif">
  <img src="media/demo-light.gif" alt="Thoughts appear one sentence at a time, with the files and commands between them. A burst of new text is marked with a line.">
</picture>

## Agents and models

Checked against Orca's chat records.

### Shown

| Agent | Models |
|---|---|
| claude | Claude Opus 5.5, Claude Sonnet 5.5, Claude Fable 5.2, Claude Haiku 5.5 |
| opencode | DeepSeek V4.1 Flash, DeepSeek V4 Pro, Local Qwen (LM Studio) |
| pi | Local Qwen4 |
| gemini | Gemini 3.5 Flash Lite |

### Not shown

| Agent | Models |
|---|---|
| codex | GPT-6.2 Sol, GPT-6.2 Astra, GPT-6 Luna |
| opencode | Claude (Sonnet 5.5, Opus 5.5), GPT-6 Luna |

Not checked yet: grok, opencode2, omp, copilot, cursor, kimi, kiro, antigravity, hermes, goose, aug, kilo, mimo-code, droid, qwen-code, cline, devin, codebuddy, dsh, qoder-cn.
If you use one of these, please tell us in an [issue](https://github.com/impinethanku/cot-for-orca/issues) whether its thoughts show.

## Follow along

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/guide-dark.png">
  <img src="media/guide-light.png" alt="The panel with nine numbered parts: your chat, search and settings, what it did, a thought, its time, copy, the idle line, your message, and right now">
</picture>

- Three dots mean the agent is still going. A blinking `_` means the answer is finished.
- Time is counted from 5 seconds up. Time spent waiting for you to answer a question counts as waiting, not thinking.
- `(+3)` means three more things were done than fit on the line.
- Your messages show up to three lines. Click a longer one to read all of it.
- Images you attached can be previewed from your message.
- A long line separates work started by another agent or an automation.
- Lines hold still while your mouse is on an icon, so you don't click the wrong one.

## Keep up when a lot arrives

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/new-text-dark.png">
  <img src="media/new-text-light.png" alt="The panel with four numbered parts: the dot where new text starts, the line beside new text, folded sentences, and Jump to latest">
</picture>

- The line uses your Orca theme's highlight color.
- New text fades in without pushing what you're reading around.
- Once you open folded text, new text in that chat stays open too.
- While you select text to copy, new text waits so the panel stays still. Click anywhere to let it continue.

## Check the files

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/files-dark.png">
  <img src="media/files-light.png" alt="The panel with two parts explained: a file preview and the arrow for details">
</picture>

| | Hover | Click |
| --- | --- | --- |
| Images | Preview, up to 16 MB or 40 megapixels | Opens |
| Text and source code | First ten lines | Text opens. Code is shown in its folder, so nothing runs by accident. |
| Web pages (`.html`) | First ten lines of the source | Shown in their folder |
| Scripts such as `.ps1`, `.bat` and `.sh` | First ten lines | Shown in their folder |
| Programs | | Shown in their folder |
| `.json` and `.yaml` | No preview, because settings often hold keys | Opens |
| `.env` and other settings files | No preview | Shown in their folder |

- Files that look like they hold keys or passwords aren't previewed.
- If a file was moved or deleted, CoT tells you.
- On Windows, CoT skips UNC network paths and connected-phone folders exposed through CrossDevice.

## Find something

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/search-dark.png">
  <img src="media/search-light.png" alt="The search list with three numbered parts: the search box, the number of matches, and the results">
</picture>

- It searches the whole chat, including lines too old to be on screen, and lists the latest 200 matches.
- The one you jump to is marked.
- Close it and you're back where you were reading.

## Make it yours

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/settings-dark.png">
  <img src="media/settings-light.png" alt="The settings with an explanation of each one, from text size to copy debug info">
</picture>

The same chat with the default settings and with four of them changed:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/before-after-dark.png">
  <img src="media/before-after-light.png" alt="Default settings next to larger text, wider line spacing, clock times and tool activity off">
</picture>

- **Keep after /clear:** when you clear a chat, the panel starts empty too. Turn this on to keep the earlier thoughts.
- **Export:** saves the whole chat's thoughts as one Markdown file, along with your messages and what was done in between.
- The line you're reading stays in place while you change the size.
- **Reset settings** can be undone until you close the settings.
- Hiding tool activity also hides it in search. Export still includes it.
- The panel is in Korean when Orca is, and in English for every other language.
- It works in a narrow sidebar, with the keyboard alone, and with reduced motion turned on.

CoT follows Orca's light or dark theme.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/themes-dark.png">
  <img src="media/themes-light.png" alt="The same chat in the light theme and the dark theme, side by side">
</picture>

## Open it from the status bar

Click **CoT** on the left of Orca's status bar to open the panel, from any workspace.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/status-bar-dark.png">
  <img src="media/status-bar-light.png" alt="Orca's status bar with the CoT item, which opens the panel">
</picture>

## Shortcuts

| Press | What it does |
| --- | --- |
| `Ctrl+F` | Opens search |
| `F3` or `Ctrl+G` | Next match down |
| `Shift+F3` or `Ctrl+Shift+G` | Next match up |
| `↑` `↓` `Enter` | Moves through the results and opens one |
| `Esc` | Closes search |
| `Ctrl`+scroll | Changes the text size |

On a Mac, use `Cmd` instead of `Ctrl`.

## Before you install

- **It runs with full access.** Orca has no public way to read an agent's thinking, so CoT reads Orca's own chat database on your computer. That needs trusted-worker access, which also lets it open the files you click and follow the chat you're looking at.
- **Your chats never leave your computer.** It never writes to Orca's database and makes no AI calls and no tracking. Its one network request asks GitHub once a day whether a newer version is out, sends nothing about you or your chats (you can turn it off in the panel's settings), and keeps the answer in a `cot-panel` folder inside Orca's data folder. It only checks for new thoughts while the panel is visible.
- **An Orca update can change the database.** If that happens, CoT tells you and may need an update.
- **Chats on this computer only.** Chats over SSH or on a paired Orca server aren't supported.

## Install

You need Orca 1.4.300 or newer. Tested on Windows 11, macOS 15 and Ubuntu 26.04.

1. Turn on plugins in Orca Settings → Plugins.
2. Open a terminal (PowerShell on Windows, Terminal on macOS or Linux). If the `orca` command isn't found, turn on Orca's CLI in Settings → General → Orca CLI. Run the command below. Orca lists what the plugin can access and shows the command to approve it.

   ```sh
   orca plugin install impinethanku/cot-for-orca
   ```

   On Linux, type `orca-ide` instead of `orca`. There, `orca` is the GNOME screen reader.

3. Click **CoT** in the status bar at the bottom, or the lightbulb in the right sidebar. The panel is called **CoT**.

**Nothing showing?** Send a message that needs some thinking. If it stays empty, the model may not share any.

## Good to know

- After you switch chats in the same workspace, the panel can take 1 to 5 seconds to follow.
- With two chats side by side, CoT shows the one Orca last marked as active. If it can't tell which chat you're in, it dims the old one and pauses copying, files and new exports.
- Very long chats show the most recent part. Search and Export cover the rest, up to 60 MB per export.
- A single thought over 100,000 characters is cut on screen. Export has all of it.

## Update or remove

```sh
orca plugin list
orca plugin update <key>
orca plugin uninstall <key>
```

Replace `<key>` with the plugin key shown by `orca plugin list`. For CoT, the key is `impinethanku.cot-panel`.

Removing the plugin leaves the `cot-panel` folder inside Orca's data folder, so delete it yourself.

Found a bug? Open an issue and paste **Copy debug info** from settings. It leaves out chat text, file names and error messages.

## More for Orca

- [Ask Me](https://github.com/impinethanku/ask-me-for-orca): answer your agents' questions from a small window
- [Speak to Me](https://github.com/impinethanku/speak-to-me-for-orca): hear new replies read aloud

## Feedback

If you find a bug or have a suggestion, please leave an [issue](https://github.com/impinethanku/cot-for-orca/issues).

## License

MIT. © 2026 impinethanku.
