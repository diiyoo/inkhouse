# Inkhouse

[简体中文](README.zh.md) | English

![Inkhouse — a Riso print-studio UI for DeepSeek Harness](docs/images/hero.en.png)

**Inkhouse (印社)** dresses DeepSeek Harness (DSH) as a Riso print studio: warm paper, ink rules, one fluorescent orange, and a little whale-girl sticker sitting on the composer. It is a single theme bundle with a custom composer caret, three design modes, and a four-state mascot.

## What it does

- **Three designs** — 孔版 *Riso* (light), 夜印 *Night* (always dark, independent of the system appearance), and 默认 *Default* (turns the overlay off). Switch from the Inkhouse plugin page or from the mascot's settings.
- **Print-studio interface** — DSH's colour tokens plus an overlay CSS layer: numbered sections, ticket notches, ink blocks with orange emphasis, hard offset shadows, tabular numbers, monospaced labels. It restyles the sidebar, messages, composer, right panel, settings, task strip, and the Windows title-bar App/Edit buttons (the dropdown items stay native). No gradients, no blurred glass.
- **Whale-girl mascot** — an 84px sticker at the composer's top-right corner follows the session state:
  | state | when | picture |
  |---|---|---|
  | `resting` | idle | a sleepy yawn |
  | `typing` | 0.7s after the draft changes | keyboard frenzy, smoke and orange sparks |
  | `thinking` | a session is running | pencil, chin in hand, orange gear |
  | `done` | 4s after a run ends | a happy wave and confetti |
  Click her for the DeepSeek balance bubble, usage and settings; when idle she may pop a quip.
- **Quip pool** — built-in lines plus your own; add or remove them on the plugin page.
- **Narrow windows** — below 768px the right panel closes instead of covering the main view; you can still open it deliberately.
- **No extra accounts, no telemetry** — Inkhouse reads `DEEPSEEK_API_KEY` from DSH credentials and calls `https://api.deepseek.com/user/balance`; balance, tier countdown, per-turn usage, the design choice and your quips are kept in local files under `$DSH_HOME`. See [Privacy](#privacy).

## Install

The regular path is the DSH community plugin market: search for **Inkhouse** and choose Install. You can also install this repository directly through DSH's plugin manager using the package spec `github:diiyoo/inkhouse`; from a terminal the equivalent is:

```sh
dsh plugin --profile <profile> add github:diiyoo/inkhouse
```

Then open **Plugins** in the sidebar; enable **印社 / Inkhouse** if it is not already enabled. The plugin adds its settings under **Plugins → 印社**.

## Use

- **Plugins → 印社** — pick 孔版, 夜印 or 默认; add or delete custom quips.
- **Whale-girl** — click her for the balance bubble; the gear inside opens the same settings. Design selection is also available there.
- **Default design** — removes the overlay and theme tokens; your saved design, quips and usage ledger stay in `$DSH_HOME`. Turning the plugin off unloads its UI and local routes.
- **Windows title bar** — the App/Edit buttons are themed; the dropdown menu itself remains the native Windows menu.

## Privacy

- The only external request made by Inkhouse is `GET https://api.deepseek.com/user/balance`, authenticated with the `DEEPSEEK_API_KEY` that DSH already stores. The key is never sent anywhere else or written by the plugin.
- Usage is reconstructed from `session/event` `assistant/message` usage data and settled on `turn/end`; the ledger is local.
- Local files: `$DSH_HOME/.inkhouse-design.json`, `.inkhouse-quips.json`, `.inkhouse-usage.json`.
- Local endpoints provided by the host plugin: `/inkhouse/billing.json`, `/inkhouse/quips`, `/inkhouse/design`. No DOM/page-data upload endpoint is included.

## Requirements and compatibility

- DeepSeek Harness **`^0.3.0-rc.2`** (tested against `0.3.0-rc.2`). No runtime npm dependencies.
- The overlay targets DSH's CSS modules by their current hashed names. A DSH upgrade can change those names; run `window.__inkhouse.audit()` in the renderer developer tools to see which modules no longer match, then update the selector table (see [docs/REFERENCE.md](docs/REFERENCE.md)).
- The balance display depends on the DSH credential `DEEPSEEK_API_KEY` and on DeepSeek's official balance endpoint. Without the credential the theme still works; the bubble shows that the key is missing.

## Development

```sh
node build.mjs      # inline assets/whale/*.webp into client.js from client.template.js
node --check client.js
```

No npm dependencies are needed. `client.js` in the repo is already built. Key files:

- `index.js` — host half: balance fetch, usage ledger, quips/design storage, local routes.
- `client.template.js` — theme CSS, composer caret, whale mascot and settings; source of `client.js`.
- `assets/whale/*.webp` — four whale scenes; source PNGs and prompts in [docs/whale-sources/](docs/whale-sources/).
- `docs/REFERENCE.md` — implementation and maintenance notes (Chinese).
- `docs/tools/` — helpers for reading DSH's `app.asar` CSS-module map after an update.

## Credits

- Whale-girl character design reference: `dsh-whale-widget` (`assets/DSniang1.png`). That package's PROVENANCE provides its art assets as-is, not under MIT; its original image is not shipped here. The four new scene illustrations were generated for this project with Qwen-Image 2.1 in ComfyUI and matted with BiRefNet; prompts and seeds are in [docs/whale-sources/](docs/whale-sources/).
- The 印 seal and all theme artwork are original SVG/CSS for this project.
- DeepSeek Harness is a product of DeepSeek.

## License

[MIT](LICENSE) © 2026 diiyoo
