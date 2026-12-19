# Claude Code usage panel

A Claude Code mod that keeps a side panel next to the chat with the session's tasks, the quota left in each AI tool, and what they have used today. It runs as a plain script and never calls a model, so keeping it open costs no tokens.

> A personal, unofficial project, not affiliated with or endorsed by Anthropic, OpenAI, Google, Amazon or OpenCode. Tested only on Windows 11.

| Light | Dark |
|---|---|
| ![Panel in the light theme](docs/panel-light.png) | ![Panel in the dark theme](docs/panel-dark.png) |

The images are rendered from the panel's own components with made-up data. Fonts and spacing vary a little in the app.

## What it shows

| Section | Source | Refresh |
|---|---|---|
| Tasks | the task list Claude keeps while it works | on every change |
| Quota left: Claude | Claude Code's own session figures | after each turn |
| Quota left: Codex | session files in `~/.codex/sessions` | every minute |
| Quota left: agy | `agy usage --json` | every 5 minutes |
| Tokens today | Claude transcripts, Codex session files and `opencode stats` | every 1 to 2 minutes |
| Estimated spend | Claude Code and `opencode stats` | after each turn, every 2 minutes |
| Ergo per day, token split | the same readings, drawn as charts | with their source |

Colors mark what is left: green from 35%, yellow below 35%, red below 15%.

## Requirements

- Claude Code with mod support (built on 2.1.345)
- Node.js on the `PATH`
- Codex, agy (Antigravity CLI) and OpenCode for their rows. A tool that is missing shows `--` and is marked `(!)`.

## Install

At the prompt of a terminal session:

```
/plugin install painel-tasks --marketplace felipe-sre/claude-code-usage-panel
```

From a shell:

```
claude plugin install painel-tasks --marketplace felipe-sre/claude-code-usage-panel
```

The panel opens by itself in new sessions. In a terminal narrower than 144 columns, open it with `/panel` (or `/painel`).

## Options

| Option | Default | Meaning |
|---|---|---|
| `language` | `en` | `en` or `pt` |
| `monthlyAlertUsd` | `35` | monthly Ergo spend the panel measures against |

```
claude plugin install painel-tasks@mods-pessoais --config language=pt
```

## Good to know

- Spend figures are local estimates, not a bill.
- The mod runs `node`, `agy` and `opencode` on your machine and reads Codex's local session files. It sends nothing anywhere itself; `agy usage` asks your own account for its quota.
- Codex, agy and OpenCode may change their file or output formats, which would stop their rows until the mod is updated.
- The Codex quota is the one from its last use, so it stays still while Codex is idle.
- agy reports quota only, not token counts.
- Open sessions share each reading through small files in the system's temporary folder.
- Nothing is read until the panel is on screen, so unattended runs such as `claude -p` are unaffected.
- The terminal draws no images: the line chart becomes a sparkline and the donut a list of percentages.

## Development

```
claude plugin validate .
claude plugin test .
```

| Path | Contents |
|---|---|
| `hooks/register.tsx` | hooks and the panel's layout |
| `hooks/tasks.ts` | task list updates |
| `hooks/charts.ts` | line chart, donut and sparkline |
| `hooks/text.ts` | words and number formats per language |
| `scripts/collect.mjs` | Codex, agy and OpenCode readings |
| `tests/panel.test.tsx` | tests |

## License

[MIT](LICENSE)
