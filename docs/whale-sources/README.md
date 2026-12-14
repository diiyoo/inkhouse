# 鲸鱼娘状态立绘源图

这四张 768×768 透明底 PNG 是 `assets/whale/*.webp` 的源图（512px、WebP 质量 88 由它们缩放而来）。

- 角色设定参考：`dsh-whale-widget` 的 `assets/DSniang1.png`（该包将 assets 按 as-is 提供，不在 MIT 覆盖范围；本仓库不包含原始文件）。
- 生成：ComfyUI + Qwen-Image 2.1（`qwen_image_2.1_int8_convrot` / `qwen3vl_8b_int8_convrot` / `qwen_image_2.1_vae_bf16`），768px，25 步，cfg 1，euler + simple，固定种子。
- 抠底：BiRefNet（`birefnet.safetensors`）。
- 提示词与种子：见 [`prompts.json`](prompts.json)。

| 状态 | 种子 | 画面 |
|---|---|---|
| typing | 20261214 | 趴在小电脑前疯狂打字，电脑冒灰烟和橙色火花 |
| thinking | 20261215 | 托腮握铅笔，头顶飘着橙色齿轮 |
| resting | 20261216 | 手捂嘴打哈欠，眼角带困倦泪珠 |
| done | 20261217 | 开心挥手，周围有小星星和彩纸 |

重建运行时图片：把同名 WebP 放进 `assets/whale/`，然后从仓库根目录运行 `node build.mjs`。
