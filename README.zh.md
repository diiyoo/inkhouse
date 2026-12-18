# 印社 · Inkhouse

简体中文 | [English](README.md)

![印社 — 给 DeepSeek Harness 的 Riso 印刷工坊风界面主题](docs/images/hero.png)

**印社（Inkhouse）**是给 DeepSeek Harness（DSH）换上一套 Riso 印刷工坊皮肤的界面插件：纸色底、墨线、唯一一支荧光橙，以及趴在输入框右上角的小鲸鱼娘。它把印刷工坊光标、三档设计和四种状态的鲸鱼娘装进一个主题包里。

## 它做什么

- **三档设计**——孔版（浅色 Riso）、夜印（强制深色，不受系统外观影响）、默认（关掉覆盖层）。可在印社插件页切换。
- **印刷工坊界面**——在 DSH 的颜色 token 上叠加一层 CSS：编号分区、票根撕口、墨块配荧光橙、硬偏移投影、等宽数字和标签；重绘侧栏、消息、输入框、右侧栏、设置、任务条，以及 Windows 标题栏的「应用 / 编辑」菜单按钮（下拉菜单本身仍是系统原生）。零渐变、零毛玻璃。
- **鲸鱼娘**——输入框右上角 84px 的贴纸，随会话状态切换：

  | 状态 | 何时出现 | 画面 |
  |---|---|---|
  | `resting` | 空闲 | 困困地打个哈欠 |
  | `typing` | 输入框草稿变化后 0.7 秒 | 疯狂敲键盘，电脑冒灰烟和橙色火花 |
  | `thinking` | 会话运行中 | 托腮、铅笔、橙色小齿轮 |
  | `done` | 运行结束后 4 秒 | 开心挥手和小彩纸 |

  点击她可以看 DeepSeek 余额气泡和用量；闲置时她还会冒一句吐槽。吐槽/余额气泡在输入框上方单独占一行、排在鲸鱼娘左侧，不会盖住对话正文。
- **吐槽库**——内置吐槽，也可以自己加、自己删，入口在插件页。
- **窄屏右侧栏**——窗口宽度小于 768px 时右侧栏自动收起，不再盖住主页面；需要时仍可手动展开。
- **安全边界**——不创建额外账号，不发遥测。费用气泡只向 `https://api.deepseek.com/user/balance` 请求余额，使用 DSH 凭据里的 `DEEPSEEK_API_KEY`；账本、设计选择和吐槽都存在本机 `$DSH_HOME` 下的文件里，详见[隐私](#隐私)。

## 安装

常规方式是在 DSH 社区插件市场搜索 **Inkhouse**（印社）后点安装。也可以直接通过 DSH 的插件管理器安装这个仓库，包标识为 `github:diiyoo/inkhouse`；命令行等价写法：

```sh
dsh plugin --profile <profile> add github:diiyoo/inkhouse
```

安装后打开左侧栏的 **插件**，如果 **印社 / Inkhouse** 还没启用就把它启用。设置面板在 **插件 → 印社**。

## 使用

- **插件 → 印社**——选择孔版、夜印或默认；添加、删除自定义吐槽。
- **鲸鱼娘**——点一下打开或关闭费用气泡。
- **默认**——会移掉覆盖层和主题 token；已保存的设计、吐槽、用量账本仍留在 `$DSH_HOME`。关闭插件会卸载它的界面和本地路由。
- **Windows 标题栏**——「应用 / 编辑」按钮跟随主题，下拉菜单本身仍是 Windows 原生菜单。

## 隐私

- 印社唯一的外部请求是 `GET https://api.deepseek.com/user/balance`，用 DSH 里已有的 `DEEPSEEK_API_KEY` 认证。密钥不会发往别处，插件也不会把它写入自己的文件。
- 用量来自 `session/event` 的 `assistant/message` usage，在 `turn/end` 结算；账本只存在本机。
- 本机文件：`$DSH_HOME/.inkhouse-design.json`、`.inkhouse-quips.json`、`.inkhouse-usage.json`。
- Host 侧本地端点：`/inkhouse/billing.json`、`/inkhouse/quips`、`/inkhouse/design`。不包含上传 DOM 或页面内容的路由。

## 环境与兼容性

- DeepSeek Harness **`^0.3.0-rc.2`**（在 `0.3.0-rc.2` 上测试）。没有运行时 npm 依赖。
- 覆盖层按当前 DSH 的 CSS Modules 哈希选择器编写。DSH 升级后哈希可能改变；在渲染进程开发者工具里运行 `window.__inkhouse.audit()` 查看哪些模块没命中，然后改选择器表（说明见 [docs/REFERENCE.md](docs/REFERENCE.md)）。
- 余额气泡依赖 DSH 凭据 `DEEPSEEK_API_KEY` 和 DeepSeek 官方余额接口；缺少凭据时主题仍可用，气泡会提示缺少密钥。

## 开发

```sh
node build.mjs      # 由 client.template.js 生成 client.js，并把 assets/whale/*.webp 内联进去
node --check client.js
```

不需要 npm 依赖；仓库里的 `client.js` 已经构建好。主要文件：

- `index.js`——Host 半：余额、用量账本、吐槽/设计存储和本地路由。
- `client.template.js`——主题 CSS、输入框光标、鲸鱼娘与设置面板；它是 `client.js` 的源文件。
- `assets/whale/*.webp`——四张鲸鱼娘状态图；源 PNG 与提示词在 [docs/whale-sources/](docs/whale-sources/)。
- `docs/REFERENCE.md`——实现与维护说明。
- `docs/tools/`——DSH 升级后重新提取 `app.asar` CSS 类名映射的脚本。

## 素材与致谢

- 鲸鱼娘角色设定参考 `dsh-whale-widget` 的 `assets/DSniang1.png`。该包的 PROVENANCE 把美术素材按 as-is 提供，不适用 MIT；本仓库不包含它的原始图片。四张新场景图由本项目用 ComfyUI + Qwen-Image 2.1 生成、BiRefNet 抠底；提示词和种子在 [docs/whale-sources/](docs/whale-sources/)。
- 「印」图标与主题美术为本项目原创 SVG / CSS。
- DeepSeek Harness 是 DeepSeek 的产品。

## 许可

[MIT](LICENSE) © 2026 diiyoo
