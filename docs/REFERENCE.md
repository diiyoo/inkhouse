# 印社 · 配置说明

三合一插件：**印社（Inkhouse）**——印刷工坊风格界面：平滑光标 + Riso 孔版主题（含夜印深色）+ 输入框右上角的鲸鱼娘（四状态场景立绘）。

设计有三档：`孔版`（浅色 Riso）、`夜印`（强制深色，不受「外观」设置影响）、`默认`（关掉覆盖层）。原来的「墨白」已由「夜印」取代：选过 `mono` 的老配置会自动当作 `night`。
主题分两层：**颜色层**（`theme.overrideTokens` 换掉 DSH 的 design token）+
**形状/布局层**（`OVERLAY_CSS` 全界面 CSS 覆盖层，只在 `body[data-inkhouse-design]` 下生效）。

Windows 标题栏左上角的「应用 / 编辑」两个菜单按钮由 Electron preload 画在一个 open shadow root 里（`div[data-windows-menu]`），页面 CSS 选不到。主题激活时会往这个 shadow root 追加 `WINDOWS_MENU_CSS`，让它和页面同语言（等宽字重、票根式 hover），颜色走继承的 `--sd-*` 变量，所以孔版与夜印自动跟随。**下拉菜单项是 Electron 原生 `Menu.popup`**（`dsh-desktop:windows-menu`），仍是系统外观。

## 图标

`icon.svg`（36×36、透明底）是一枚 Riso 双色印章：墨版圆角方章 + 纸色「印」字（已转曲成路径，不依赖字体），后面压一层旋转 6° 的橙版（`#FF5A3C`），像两版套印略微错位。没有渐变、阴影和 `<text>`；旧版鲸鱼图标已替换。

## 鲸鱼娘立绘

输入框右上角的 84px 鲸鱼娘会按会话状态切换四张贴纸插画（512×512 透明底 WebP）：

| 状态 | 触发 | 画面 |
|---|---|---|
| `resting` | 空闲 | 手捂嘴打哈欠，眼角带困倦泪珠 |
| `typing` | 输入框里有草稿变动（显示 0.7 秒） | 趴在小电脑前疯狂打字，电脑冒灰烟和橙色火花 |
| `thinking` | 会话运行中 | 托腮握铅笔，头顶飘着橙色小齿轮 |
| `done` | 运行结束后 4 秒 | 开心挥手，周围飞着橙色小星星和蓝/橙彩纸 |

优先级 `done > thinking > typing > resting`。图片由 `build.mjs` 以 data URL 内联进 `client.js`（`assets/whale/*.webp`）；状态 CSS 动画（轻微浮动、思考摇摆、完成弹跳）保持不变。

角色设定参考 `dsh-whale-widget` 的 `assets/DSniang1.png`（该包的 PROVENANCE 声明 assets 按 as-is 提供，不在 MIT 覆盖范围；本仓库不包含它的原始图片文件）。四张场景图由本项目用 ComfyUI + Qwen-Image 2.1（`qwen_image_2.1_int8_convrot` / `qwen3vl_8b_int8_convrot` / `qwen_image_2.1_vae_bf16`，768px、25 步、cfg 1、euler+simple，以 DSniang1 为参考图）生成，BiRefNet 抠底；源图与提示词见 `docs/whale-sources/`。更换立绘只需替换 `assets/whale/` 里的同名 WebP 后重新 `node build.mjs`。

吐槽/余额气泡不再绝对定位在鲸鱼娘上方：它们注册到 `conversation.input.dock`，在输入框上方用普通文档流占位，排在鲸鱼娘左侧（鲸鱼娘本身仍在 `conversation.input.overlay` 里绝对定位）。气泡出现时会撑开这块空白，不会盖住对话正文。

## 全界面覆盖层（OVERLAY_CSS）

实现入口在 `client.template.js`：

| 位置 | 内容 |
|---|---|
| `const H = {…}` | **选择器表**：DSH 每个 CSS Module 的哈希前缀（`mP3x-q_` = AppFrame、`wtg9ga_` = SidebarRoot…）。CSS 里所有选择器都从这里插值 |
| `const OVERLAY_CSS` | 00 变量与全局 / 01 外壳与顶栏 / 02 侧栏 / 03 会话正文 / 04 输入框 / 05 右侧信息栏 / 06 共享浮层 |
| `const WINDOWS_MENU_CSS` | 注入 Windows 标题栏「应用 / 编辑」菜单的 shadow root（preload 自带的菜单按钮） |
| `auditSelectors()` | 体检：`window.__inkhouse.audit()` 返回没命中的模块（DSH 升级后先跑这个） |
| `seedLayoutWidths()` | 侧栏宽度一次性对齐目录规格（只在侧栏比 286px 窄时补到 288；用户已经拖宽则不动） |

### DSH 升级后怎么修选择器

1. 从 `app.asar` 提取 CSS Modules 与哈希表（脚本在 `docs/tools/`；若 DSH 不在 `D:\DSH\resources\app.asar`，先把环境变量 `DSH_ASAR` 指向实际的 `app.asar`）：
   ```powershell
   # 列出 asar 里的文件（第一个参数是正则过滤）
   node docs/tools/asar-ls.mjs "dsh-client-ui-[a-z-]+/src/client/.*\.module\.css$"
   # 按正则把文件解出来：第 2 个参数是匹配，第 3 个是输出目录
   node docs/tools/asar-extract.mjs "dsh-client-ui-[a-z-]+/lib/client\.js$" .tmp/pkg
   # 生成哈希表：localName → `<hash>_<local>`（当前构建的已存档在 docs/tools/classmap.json）
   node docs/tools/classmap.mjs .tmp/pkg
   ```
2. 打开界面控制台跑 `__inkhouse.audit()`，把返回里没命中的模块前缀换进 `H`。
3. 重跑 `node build.mjs`，刷新界面（Ctrl+R）。

## 设置（推荐）

打开 **左侧栏 → 插件 → 印社**，描述文字下面就是设置面板：

- **界面设计**：`孔版` / `夜印` / `默认`，点一下立即生效，并记在本机配置里；
- **吐槽库**：列出自定义吐槽，逐条删除，或在输入框里写一句加入（回车也能提交）。

同样的设计切换和「加一句吐槽」也在输入框右上角鲸鱼娘的 ⚙ 面板里。

## 文件式兜底（不常用）

若设置页不可用，也可直接改文件（`$DSH_HOME`）：

- `.inkhouse-design.json` → `{ "design": "riso" }`
- `.inkhouse-quips.json` → `["一句吐槽", "另一句"]`
- `.inkhouse-usage.json` → 用量账本（今日已用 / 逐轮计费，自动维护）

## 可调参数

`client.template.js` 顶部：

| 常量 | 默认 | 含义 |
|---|---|---|
| `IDLE_MS` | `40000` | 闲置多久冒吐槽（毫秒） |
| `QUIP_MS` | `8000` | 吐槽泡泡显示时长 |
| `CHECK_MS` | `3000` | 巡检间隔 |
| `RIGHT` / `BOTTOM` | `10` / `4` | 鲸鱼娘在输入框右上角的偏移 |
| `SIZE` | `84` | 立绘尺寸 |

改完重跑 `node build.mjs`（用 DSH 自带 Node）生成 `client.js`。

## 费用

Host 侧读 `DEEPSEEK_API_KEY` 调 `api.deepseek.com/user/balance`；`session/event` 的 `assistant/message` usage 逐轮计费，`turn/end` 结算；今日已用按「当日首次余额 − 当前余额」与事件累计取大值。全部本地账本，不依赖其他插件。

## 数据与隐私

- 唯一的外部请求是 `GET https://api.deepseek.com/user/balance`（用 DSH 凭据里的 `DEEPSEEK_API_KEY` 做 Bearer 认证）。
- 设计与自定义吐槽存在 `$DSH_HOME/.inkhouse-design.json`、`.inkhouse-quips.json`；用量账本在 `.inkhouse-usage.json`。这些文件只在本机。
- 插件不发送遥测，不对本机以外提供端点；`/inkhouse/billing.json`、`/inkhouse/quips`、`/inkhouse/design` 由 DSH 的本地 Web 服务承载。
