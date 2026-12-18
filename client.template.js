/**
 * 印社（inkhouse）—— 三合一：平滑光标 + Riso 主题 + 鲸鱼娘（费用/吐槽/设置）。
 *
 * 鲸鱼娘：角色设定参考 dsh-whale-widget 的 assets/DSniang1.png（该包的 PROVENANCE 说明
 *   assets 按 as-is 提供，不在 MIT 覆盖范围）；typing / thinking / resting / done 四张场景
 *   立绘由本机 Qwen-Image 2.1 以该图为参考生成、BiRefNet 抠底，源图与提示词见
 *   docs/whale-sources/，运行时文件 assets/whale/*.webp 由 build.mjs 内联。
 * 气泡按印社主题 token 上色；费用数据由 Host 路由提供。
 * 设计切换：window.__inkhouse.design.list()/choose(id)；默认读 Host 下发的 design。
 * 设置面板：注册进插件页声明的 plugins.bundle.config（按包名 keyed），渲染在
 *          「左侧栏 → 插件 → 印社」的描述与组件行之间。
 */
window.__ModuleLoader__.load({
  id: 'dsh-inkhouse',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const SIZE = 84
    const RIGHT = 10
    const BOTTOM = 4
    const SLOT = 'conversation.input.overlay'
    const ORDER = 2
    const TALK_SLOT = 'conversation.input.dock'
    const WHALE_IMGS = {
      typing: '__WHALE_TYPING__',
      thinking: '__WHALE_THINKING__',
      resting: '__WHALE_RESTING__',
      done: '__WHALE_DONE__',
    }
    const IDLE_MS = 40000
    const QUIP_MS = 8000
    const CHECK_MS = 3000
    const INK = 'var(--dsw-alias-label-primary, #17140F)'
    const MUTED = 'var(--dsw-alias-label-secondary, #6B6252)'
    const BUILD_TAG = 'overlay-1'

    // 目录规格里的侧栏宽度（286–292px，取 288）。DSH 的宽度偏好存在 localStorage，
    // 首启用一次；之后用户拖宽/拖窄都不再动它。
    const WIDTHS_KEY = 'dsh.layout.widths'
    const WIDTHS_SEEDED_KEY = 'dsh.inkhouse.widthSeeded'
    function seedLayoutWidths() {
      try {
        if (localStorage.getItem(WIDTHS_SEEDED_KEY) === '1') return
        let saved = {}
        try { saved = JSON.parse(localStorage.getItem(WIDTHS_KEY) || '{}') || {} } catch (e) { saved = {} }
        const sidebar = Number(saved.sidebar)
        // 已经比目录区间更宽 = 用户自己拖过，尊重它；只把过窄的侧栏一次性地撑到 288。
        if (sidebar >= 286) { localStorage.setItem(WIDTHS_SEEDED_KEY, '1'); return }
        localStorage.setItem(WIDTHS_KEY, JSON.stringify({ ...saved, sidebar: 288 }))
        localStorage.setItem(WIDTHS_SEEDED_KEY, '1')
      } catch (e) { /* ignore */ }
    }

    // 选择器体检：升级 DSH 后调用 window.__inkhouse.audit() 看哪些模块没命中。
    function auditSelectors() {
      const missing = []
      for (const [name, prefix] of Object.entries(H)) {
        try {
          if (!document.querySelector('[class*="' + prefix + '"]')) missing.push(name + ':' + prefix)
        } catch (e) { missing.push(name + ':ERR') }
      }
      const report = { total: Object.keys(H).length, missing }
      if (missing.length) console.info('[inkhouse] 覆盖层选择器未命中：' + missing.join(', '))
      return report
    }

    const QUIPS = [
      { text: '盯——你不动，我也不动。', weight: 3 },
      { text: '写了删、删了写，是在练拼音吗？', weight: 3 },
      { text: '这行代码看了三遍，还是没敢改吧？', weight: 3 },
      { text: '咖啡凉了，bug 还热着。', weight: 3 },
      { text: '我不催你，我只是在旁边看着。', weight: 3 },
      { text: '要不先摸会儿鱼？反正也不差这会儿。', weight: 3 },
      { text: '你离开的这段时间，我把光标擦了三遍。', weight: 3 },
      { text: '再发呆下去，我就要开始背圆周率了。', weight: 3 },
      { text: '刚才那个报错，其实是在提醒你该休息了。', weight: 3 },
      { text: '现在改还来得及，真的。', weight: 3 },
      { text: '你别看我，我也不知道你想干嘛。', weight: 3 },
      { text: '需要我帮你把「马上就好」翻译成「还要很久」吗？', weight: 2 },
      { text: '沉默是金，但你这可是太富了。', weight: 3 },
      { text: '我只是个挂件，可我也能看出你在偷懒。', weight: 3 },
      { text: '啊，又卡住了？要不重启试试？', weight: 3 },
      { text: '你的光标在闪，你的眼神在飘。', weight: 3 },
      { text: '这个需求，昨天也说“很简单”。', weight: 3 },
      { text: '别急，反正我也不会走。', weight: 3 },
      { text: '想清楚了吗？没有的话我再等等。', weight: 3 },
      { text: '要不要先 commit 一下，给自己留条后路？', weight: 2 },
      { text: '写完了记得说一声，我很好哄。', weight: 3 },
      { text: '你摸鱼的样子，挺有诚意的。', weight: 3 },
      { text: '再拖一会儿，这 bug 就要自己修好了。', weight: 3 },
      { text: '（稀有）其实我早就算出你要卡在哪里了。', weight: 1 },
      { text: '（稀有）我梦见你把这段删了重写。', weight: 1 },
      { text: '（稀有）别看了，这次真没人替你背锅。', weight: 1 },
    ]

    // ================= 平滑光标 =================
    const CARET_CSS = `
      .ccfx-caret {
        position: absolute; left: 0; top: 0; width: 2px; border-radius: 1px;
        background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
        pointer-events: none; z-index: 2147483000; opacity: 0;
        transform: translate3d(0, 0, 0); will-change: transform;
        transition: transform 100ms cubic-bezier(.22, .61, .36, 1), opacity 170ms ease;
      }
      .ccfx-caret[data-on="true"] { opacity: 1; }
      .ccfx-caret[data-on="true"][data-typing="true"] { animation: none; }
      .ccfx-caret[data-on="true"]:not([data-typing="true"]) { animation: ccfx-blink 1.2s ease-in-out infinite; }
      @keyframes ccfx-blink { 0%, 36% { opacity: 1; } 64%, 100% { opacity: 0.12; } }
      [data-composer-input][data-ccfx-hide-caret] { caret-color: transparent !important; }
    `

    function editorFromRange(range) {
      const node = range.startContainer
      const element = node.nodeType === 1 ? node : node.parentElement
      return element && element.closest ? element.closest('[data-composer-input]') : null
    }

    function rectOfCaret(range, el) {
      let rect
      try { rect = range.getBoundingClientRect() } catch (e) { return null }
      if (rect && rect.height > 0) return { left: rect.left, top: rect.top, height: rect.height }
      const node = range.startContainer
      if (node.nodeType !== 3) {
        if (!rect) return null
        return { left: rect.left, top: rect.top, height: parseFloat((el && getComputedStyle(el).lineHeight) || '20') || 20 }
      }
      const off = range.startOffset
      const probe = document.createRange()
      let after = false
      try {
        if (off < node.length) { probe.setStart(node, off); probe.setEnd(node, off + 1); after = true }
        else if (off > 0) { probe.setStart(node, off - 1); probe.setEnd(node, off) }
        else return null
      } catch (e) { return null }
      const pr = probe.getBoundingClientRect()
      if (!pr || pr.height === 0) return null
      return { left: after ? pr.left : pr.right, top: pr.top, height: pr.height }
    }

    function CaretFx() {
      const ref = React.useRef(null)
      React.useEffect(() => {
        const caret = ref.current
        if (!caret) return
        const style = document.createElement('style')
        style.textContent = CARET_CSS
        document.head.appendChild(style)
        let hidingEl = null
        let blinkTimer = 0
        let raf = 0
        const clearHide = () => { if (hidingEl) { hidingEl.removeAttribute('data-ccfx-hide-caret'); hidingEl = null } }
        const hide = () => { caret.setAttribute('data-on', 'false'); clearHide() }
        const update = () => {
          const sel = window.getSelection()
          if (!sel || sel.rangeCount === 0) { hide(); return }
          const range = sel.getRangeAt(0)
          if (!range.collapsed) { hide(); return }
          const el = editorFromRange(range)
          if (!el) { hide(); return }
          const r = rectOfCaret(range, el)
          if (!r) { hide(); return }
          if (r.left <= 0 && r.top <= 0) { hide(); return }
          const parent = caret.offsetParent
          const pr = parent ? parent.getBoundingClientRect() : { left: 0, top: 0 }
          caret.style.height = (r.height || 20) + 'px'
          caret.style.transform = 'translate3d(' + (r.left - pr.left) + 'px,' + (r.top - pr.top) + 'px,0)'
          caret.setAttribute('data-on', 'true')
          if (hidingEl !== el) { clearHide(); el.setAttribute('data-ccfx-hide-caret', ''); hidingEl = el }
        }
        const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update) }
        const onInput = () => {
          caret.setAttribute('data-typing', 'true')
          clearTimeout(blinkTimer)
          blinkTimer = setTimeout(() => caret.removeAttribute('data-typing'), 650)
          schedule()
        }
        document.addEventListener('selectionchange', schedule)
        document.addEventListener('input', onInput, true)
        document.addEventListener('keyup', schedule, true)
        document.addEventListener('keydown', schedule, true)
        document.addEventListener('mouseup', schedule, true)
        document.addEventListener('focusin', schedule, true)
        document.addEventListener('focusout', schedule, true)
        window.addEventListener('scroll', schedule, true)
        window.addEventListener('resize', schedule)
        update()
        const late = setTimeout(update, 120)
        return () => {
          cancelAnimationFrame(raf)
          clearTimeout(blinkTimer)
          clearTimeout(late)
          document.removeEventListener('selectionchange', schedule)
          document.removeEventListener('input', onInput, true)
          document.removeEventListener('keyup', schedule, true)
          document.removeEventListener('keydown', schedule, true)
          document.removeEventListener('mouseup', schedule, true)
          document.removeEventListener('focusin', schedule, true)
          document.removeEventListener('focusout', schedule, true)
          window.removeEventListener('scroll', schedule, true)
          window.removeEventListener('resize', schedule)
          style.remove()
          clearHide()
        }
      }, [])
      return h('div', { ref, className: 'ccfx-caret', 'data-on': 'false', 'aria-hidden': 'true' })
    }

    // ================= Riso 主题（设计注册表） =================
    const RISO_L = { paper: '#F4EFE4', surface: '#FBF7EE', raised: '#EFE8DA', overlay: '#FFFDF8', ink: '#17140F', ink2: '#6B6252', line1: '#D8CFBB', line2: '#B5AA92', accent: '#E63A22', hover: '#B82E1C', error: '#D92B1C', warn: '#B26B00', success: '#1F7A4D', idle: '#9A917F' }
    const RISO_D = { paper: '#0D0C0A', surface: '#151310', raised: '#1D1A15', overlay: '#191612', ink: '#F3ECDD', ink2: '#A79E8C', line1: '#2A2620', line2: '#3C362C', accent: '#FF6A4D', hover: '#FF8A73', error: '#FF6259', warn: '#F2A900', success: '#3FBF8F', idle: '#5A5548' }

    function makePairs(L, D) {
      const P = (k) => ({ light: L[k], dark: D[k] })
      return {
        '--dsw-alias-bg-base': P('paper'),
        '--dsw-alias-bg-layer-1': P('surface'),
        '--dsw-alias-bg-layer-2': P('raised'),
        '--dsw-alias-bg-overlay': P('overlay'),
        '--dsw-alias-border-l1': P('line1'),
        '--dsw-alias-border-l2': P('line2'),
        '--dsw-alias-brand-primary': P('accent'),
        '--dsw-alias-label-primary': P('ink'),
        '--dsw-alias-label-secondary': P('ink2'),
        '--dsw-alias-state-error-primary': P('error'),
        '--dsw-alias-state-warn-primary': P('warn'),
        '--dsw-alias-state-success-primary': P('success'),
        '--dsw-alias-state-idle-primary': P('idle'),
        '--dsw-specific-sidebar-fill': { light: L.raised, dark: D.paper },
        '--dsw-alias-button-info-fill': P('accent'),
        '--dsw-alias-button-info-hover': P('hover'),
        '--dsw-alias-state-business-primary': P('accent'),
        '--dsw-specific-bubble': { light: L.overlay, dark: D.overlay },
        '--dsw-specific-bubble-highlight': { light: L.raised, dark: D.raised },
      }
    }

    // 夜印（深色）：DSH 深色基础调色板的 token（从 @deepseek-ai/dsh-client-ui-theme 的 styles/*.css
    // 里 body[data-ds-dark-theme] 规则整理），深浅两个槽位填同一个深色值 —— 选「夜印」时无论系统
    // 外观是浅色还是深色，界面都按深色渲染；印社自己的调色板（makePairs(RISO_D, RISO_D)）叠在最上面。
    const NIGHT_BASE = {
      "--dsw-alias-appearance-selected-border": "var(--dsw-static-neutral-bluish-500)",
      "--dsw-alias-appearance-selected-fill": "var(--dsw-alias-button-ghost-active-fill)",
      "--dsw-alias-bg-base": "var(--dsw-static-neutral-bluish-950)",
      "--dsw-alias-bg-document-preview": "var(--dsw-static-neutral-bluish-950)",
      "--dsw-alias-bg-document-selection": "color-mix(in srgb, var(--dsw-static-blue-500) 40%, transparent)",
      "--dsw-alias-bg-layer-1": "var(--dsw-static-neutral-bluish-875)",
      "--dsw-alias-bg-layer-2": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-bg-layer-3": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-bg-mask-1": "rgba(0, 0, 0, 0.5)",
      "--dsw-alias-bg-mask-2": "rgba(0, 0, 0, 0.2)",
      "--dsw-alias-bg-mask-3": "rgba(0, 0, 0, 0.48)",
      "--dsw-alias-bg-mask-drop": "rgba(39, 39, 48, 0.7)",
      "--dsw-alias-bg-mask-photo": "rgba(0, 0, 0, 0.88)",
      "--dsw-alias-bg-module-platform": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-bg-multi-select": "var(--dsw-static-neutral-850)",
      "--dsw-alias-bg-overlay": "var(--dsw-static-neutral-bluish-700)",
      "--dsw-alias-bg-presentation-stage": "var(--dsw-static-neutral-1000)",
      "--dsw-alias-bg-skeleton": "rgba(255, 255, 255, 0.08)",
      "--dsw-alias-border-inverted": "rgba(255, 255, 255, 0.06)",
      "--dsw-alias-border-inverted2": "rgba(255, 255, 255, 0.08)",
      "--dsw-alias-border-l1": "rgba(255, 255, 255, 0.06)",
      "--dsw-alias-border-l2": "rgba(255, 255, 255, 0.12)",
      "--dsw-alias-border-l2-darkmode-thin": "rgba(255, 255, 255, 0.06)",
      "--dsw-alias-border-l3": "rgba(255, 255, 255, 0.16)",
      "--dsw-alias-border-l4": "rgba(255, 255, 255, 0.2)",
      "--dsw-alias-border-selected": "var(--dsw-static-neutral-bluish-400)",
      "--dsw-alias-brand-primary": "var(--dsw-static-neutral-bluish-50)",
      "--dsw-alias-brand-primary-invert": "var(--dsw-static-neutral-bluish-50)",
      "--dsw-alias-brand-primary-new-colorprimary-new-color": "var(--dsw-static-deepseek-450)",
      "--dsw-alias-brand-text": "var(--dsw-static-neutral-bluish-50)",
      "--dsw-alias-button-contrast-fill": "var(--dsw-static-neutral-bluish-50)",
      "--dsw-alias-button-elevated-fill": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-button-floating-fill": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-button-floating-hover": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-button-ghost-active-border": "var(--dsw-static-neutral-bluish-600)",
      "--dsw-alias-button-ghost-active-fill": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-button-ghost-active-hover": "var(--dsw-static-neutral-bluish-700)",
      "--dsw-alias-button-info-fill": "var(--dsw-static-deepseek-400)",
      "--dsw-alias-button-info-hover": "var(--dsw-static-deepseek-500)",
      "--dsw-alias-button-primary-dimmed": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-button-primary-fill": "var(--dsw-alias-brand-primary)",
      "--dsw-alias-button-primary-hover": "var(--dsw-static-neutral-bluish-100)",
      "--dsw-alias-button-tool-bar-fill": "rgba(84, 85, 87, 0.5)",
      "--dsw-alias-button-tool-bar-fill-invisible": "rgba(31, 31, 31, 0.36)",
      "--dsw-alias-button-tool-bar-hover": "rgba(84, 85, 87, 0.6)",
      "--dsw-alias-card-fill": "var(--dsw-static-neutral-850)",
      "--dsw-alias-card-fill-hover": "var(--dsw-static-neutral-800)",
      "--dsw-alias-card-tile-fill": "color-mix(in srgb, var(--dsw-static-neutral-00) 5%, transparent)",
      "--dsw-alias-chart-messages": "var(--dsw-static-blue-450)",
      "--dsw-alias-chart-system": "var(--dsw-static-neutral-bluish-400)",
      "--dsw-alias-chart-tools": "var(--dsw-static-violet-400)",
      "--dsw-alias-code-diff-added": "var(--dsw-static-green-500-a12)",
      "--dsw-alias-code-diff-deleted": "var(--dsw-static-red-400-a12)",
      "--dsw-alias-file-diff-added-bg": "rgb(31, 49, 36)",
      "--dsw-alias-file-diff-added-gutter": "rgb(19, 32, 22)",
      "--dsw-alias-file-diff-added-marker": "rgb(65, 201, 119)",
      "--dsw-alias-file-diff-deleted-bg": "rgb(60, 31, 27)",
      "--dsw-alias-file-diff-deleted-gutter": "rgb(40, 19, 14)",
      "--dsw-alias-file-diff-deleted-marker": "rgb(250, 66, 62)",
      "--dsw-alias-hovercard-bg": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-hovercard-label-primary": "var(--dsw-static-neutral-bluish-00)",
      "--dsw-alias-hovercard-label-secondary": "var(--dsw-static-neutral-bluish-300)",
      "--dsw-alias-hovercard-label-tertiary": "var(--dsw-static-neutral-bluish-400)",
      "--dsw-alias-hovercard-state-done": "var(--dsw-static-violet-400)",
      "--dsw-alias-hovercard-state-error": "var(--dsw-static-red-400)",
      "--dsw-alias-illustration-background": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-illustration-backing": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-illustration-detail": "var(--dsw-static-neutral-bluish-600)",
      "--dsw-alias-illustration-inset": "var(--dsw-alias-illustration-backing)",
      "--dsw-alias-illustration-shadow": "var(--dsw-alias-illustration-backing)",
      "--dsw-alias-illustration-surface": "var(--dsw-static-neutral-bluish-700)",
      "--dsw-alias-interactive-bg-active": "rgba(255, 255, 255, 0.14)",
      "--dsw-alias-interactive-bg-hover": "rgba(255, 255, 255, 0.08)",
      "--dsw-alias-interactive-bg-hover-accent": "rgba(255, 255, 255, 0.24)",
      "--dsw-alias-interactive-bg-hover-danger": "rgba(242, 90, 90, 0.15)",
      "--dsw-alias-interactive-bg-hover-solid": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-json-tree-hover": "rgb(232 234 237 / 5%)",
      "--dsw-alias-json-tree-icon": "#9aa0a6",
      "--dsw-alias-json-tree-keyword": "#99c8ff",
      "--dsw-alias-json-tree-number": "#99c8ff",
      "--dsw-alias-json-tree-property": "#5db0d7",
      "--dsw-alias-json-tree-punctuation": "#e8eaed",
      "--dsw-alias-json-tree-string": "#f28b82",
      "--dsw-alias-label-caption": "var(--dsw-static-neutral-bluish-600)",
      "--dsw-alias-label-deep-diving": "color-mix(in srgb, var(--dsw-static-deepseek-450) 55%, var(--dsw-static-neutral-bluish-400))",
      "--dsw-alias-label-deep-diving-shimmer": "color-mix(in srgb, var(--dsw-static-blue-300) 65%, var(--dsw-static-deepseek-400))",
      "--dsw-alias-label-dimmed": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-label-document-preview": "var(--dsw-static-neutral-bluish-300)",
      "--dsw-alias-label-on-color": "var(--dsw-static-neutral-bluish-00)",
      "--dsw-alias-label-primary": "var(--dsw-static-neutral-bluish-50)",
      "--dsw-alias-label-primary-bluish": "var(--dsw-static-neutral-bluish-50)",
      "--dsw-alias-label-primary-dimmed": "var(--dsw-static-neutral-bluish-100)",
      "--dsw-alias-label-primary-foreground": "var(--dsw-static-neutral-bluish-1000)",
      "--dsw-alias-label-primary-inverted": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-label-secondary": "var(--dsw-static-neutral-bluish-300)",
      "--dsw-alias-label-shimmer": "color-mix(in srgb, var(--dsw-static-neutral-00) 45%, transparent)",
      "--dsw-alias-label-tertiary": "var(--dsw-static-neutral-bluish-400)",
      "--dsw-alias-link": "var(--dsw-static-deepseek-400)",
      "--dsw-alias-markdown-citation": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-markdown-code-block": "var(--dsw-static-neutral-bluish-900)",
      "--dsw-alias-markdown-code-block-banner": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-markdown-code-segment-selected": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-alias-markdown-code-segment-unselected": "var(--dsw-static-neutral-bluish-900)",
      "--dsw-alias-markdown-inline-code": "var(--dsw-static-neutral-800)",
      "--dsw-alias-markdown-placeholder": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-markdown-tag": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-alias-menu-group-header-fill": "rgba(48, 49, 54, 0.94)",
      "--dsw-alias-menu-icon": "var(--dsw-alias-label-primary-dimmed)",
      "--dsw-alias-onboarding-card-fill": "color-mix(in srgb, var(--dsw-static-neutral-bluish-850) 80%, transparent)",
      "--dsw-alias-onboarding-checkbox-border": "var(--dsw-alias-border-l2)",
      "--dsw-alias-onboarding-secondary-fill": "rgb(72, 73, 76)",
      "--dsw-alias-scrollbar-bg-l1": "var(--dsw-static-neutral-700)",
      "--dsw-alias-scrollbar-bg-l2": "var(--dsw-static-neutral-600)",
      "--dsw-alias-scrollbar-hover-l1": "var(--dsw-static-neutral-600)",
      "--dsw-alias-scrollbar-hover-l2": "var(--dsw-static-neutral-550)",
      "--dsw-alias-state-business-primary": "var(--dsw-static-deepseek-400)",
      "--dsw-alias-state-business-tertiary": "var(--dsw-static-deepseek-800)",
      "--dsw-alias-state-done-primary": "var(--dsw-static-violet-400)",
      "--dsw-alias-state-error-primary": "var(--dsw-static-red-400)",
      "--dsw-alias-state-error-secondary": "var(--dsw-static-red-400)",
      "--dsw-alias-state-idle-primary": "var(--dsw-static-neutral-600)",
      "--dsw-alias-state-success-primary": "var(--dsw-static-green-500)",
      "--dsw-alias-state-success-secondary": "var(--dsw-static-green-400)",
      "--dsw-alias-state-success-tertiary": "var(--dsw-static-green-900)",
      "--dsw-alias-state-warn-label": "var(--dsw-static-amber-600)",
      "--dsw-alias-state-warn-primary": "var(--dsw-static-amber-500)",
      "--dsw-alias-state-warn-secondary": "var(--dsw-static-amber-400)",
      "--dsw-alias-state-warn-tertiary": "var(--dsw-static-amber-900)",
      "--dsw-alias-switch-thumb": "var(--dsw-static-neutral-bluish-400)",
      "--dsw-alias-toast-action": "var(--dsw-static-deepseek-400)",
      "--dsw-alias-toast-bg": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-toast-label": "var(--dsw-static-neutral-bluish-00)",
      "--dsw-alias-tooltip-bg": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-alias-tooltip-key-bg": "color-mix(in srgb, var(--dsw-alias-tooltip-bg), white 18%)",
      "--dsw-alias-tooltip-label": "var(--dsw-static-neutral-bluish-00)",
      "--dsw-alias-trajectory-accent": "var(--dsw-static-blue-500)",
      "--dsw-alias-turn-trigger-bg": "var(--dsw-alias-interactive-bg-hover)",
      "--dsw-alias-turn-trigger-bg-hover": "var(--dsw-alias-interactive-bg-active)",
      "--dsw-linear-gradient-think": "linear-gradient(180deg, #151517 20.19%, rgba(21, 21, 23, 0) 100%)",
      "--dsw-linear-think-select": "linear-gradient(180deg, #232325 20.19%, rgba(35, 35, 37, 0) 100%)",
      "--dsw-menu-surface-fill": "rgba(48, 49, 54, 0.64)",
      "--dsw-specific-bubble": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-specific-bubble-highlight": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-specific-file-upload-track": "rgba(0, 0, 0, 0.08)",
      "--dsw-specific-guide-hero": "var(--dsw-static-neutral-700)",
      "--dsw-specific-input-major": "var(--dsw-static-neutral-bluish-850)",
      "--dsw-specific-login-input": "var(--dsw-static-neutral-bluish-900)",
      "--dsw-specific-menu": "var(--dsw-menu-surface-fill)",
      "--dsw-specific-selector": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-specific-sidebar-fill": "var(--dsw-static-neutral-bluish-900)",
      "--dsw-specific-sidebar-nav-item-active": "var(--dsw-static-neutral-bluish-750)",
      "--dsw-specific-sidebar-nav-item-active-accent": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-specific-sidebar-right-flash": "var(--dsw-static-neutral-00)",
      "--dsw-specific-tip": "var(--dsw-static-neutral-bluish-800)",
      "--dsw-static-neutral-bluish-60": "rgb(249, 250, 251)",
      "--shiki-token-comment": "#adb5bd",
      "--shiki-token-constant": "#4dabf7",
      "--shiki-token-function": "#b197fc",
      "--shiki-token-keyword": "#faa2c1",
      "--shiki-token-link": "#74c0fc",
      "--shiki-token-parameter": "#ffa94d",
      "--shiki-token-punctuation": "#ced4da",
      "--shiki-token-string": "#69db7c",
      "--shiki-token-string-expression": "#8ce99a",
    }
    const NIGHT_PAIRS = (() => {
      const pairs = {}
      for (const [k, v] of Object.entries(NIGHT_BASE)) pairs[k] = { light: v, dark: v }
      return Object.assign(pairs, makePairs(RISO_D, RISO_D))
    })()

    const DESIGNS = [
      { id: 'riso', name: '孔版', pairs: makePairs(RISO_L, RISO_D) },
      { id: 'night', name: '夜印', pairs: NIGHT_PAIRS },
    ]

    // ================= 选择器表（DSH CSS Modules 哈希前缀） =================
    // DSH 的 class 是 `<模块哈希>_<局部名>`。下面这张表是全界面覆盖层唯一的
    // 选择器入口：DSH 升级后重跑一次提取（见 docs/DETAIL.md），只改这里。
    const H = {
      frame: 'mP3x-q_', sidebar: 'wtg9ga_', wsbrowser: 'GAkraW_', row: 'wnFoaW_',
      account: '_5Qcc8a_', statedot: '_2Bcuda_', hovercard: 'KGxpjW_',
      conversation: 'an3WzG_', chat: 'V4vHZW_', message: 'LOmM4q_', bubble: '_0b_jRq_',
      actions: '_1KfHza_', tail: 'cVfUIq_', markdown: 'xMeOpW_', mdtext: 'GRA1Wq_',
      codeblock: 'AhNOcG_', toolrow: 'hKdVjq_', calltree: 'pDft-q_', reasoning: 'VJlF5q_',
      groupseat: 'BE0jCW_', process: 'hE4tRW_', disclosure: 'WnIAvG_', shimmer: '_0KdI3W_',
      inputbar: 'GRgSLq_', ctxmeter: 'A6Bq1a_', attach: 'yTDIAG_', rail: 'Onur9G_',
      model: '_9r0rkG_', perm: '_86kJGG_', plan: 'C7Zcma_', preset: '_0knVEq_', queue: 'F07MqG_',
      refchip: '_6XhDDa_', filecard: 'EEnIVa_', hero: 'WOwLGG_',
      panel: '_2ImnHa_', panelToggle: 'bHt3XG_', activity: 'wOKBaG_', projectRow: 'BVkemW_',
      details: 'JhVmlq_',
      menu: 'i9XceG_', menuSurface: '_4xPJAW_', menuGroup: 'NnxF4a_', modal: 'YND1Ca_',
      toast: 'IeL-4W_', tag: 'FywRda_', pill: 'a1E3zG_', button: 'O0EOaW_',
      segcontrol: 'VgtyVW_', segtabs: '_095geW_', codecard: 'twcAya_', tooltip: 'eHXGia_',
      checkbox: 'xfoxfW_', switch: 'PoE2lq_', search: 'DONvYq_', popup: 'j99sVW_',
      menuView: 'pc3rQa_', approval: 'Zf6DNq_', feedback: 'cS6V_W_',
      settings: 'AnXs9G_', general: 'RmVo8q_', acctSection: '_6qcDqa_', models: 'jrmgQW_',
      docAction: 'yHUiNq_', subagentCard: 'GZFzRG_', webSearch: '_6S0qQW_',
      rightbar: 'acoR2W_', guide: 'p2k40q_', dockkit: 'qBtc6G_', rightbarExpand: 'RwosdG_',
      themeAppearance: 'Iwzhua_', themeFont: '_7qxJPq_',
      agentPreset: 'Wsg8iW_',
    }

    // ================= 全界面覆盖层（印刷目录语言） =================
    const OVERLAY_CSS = `
      /* ── 00 · 变量与全局 ─────────────────────────────────────────── */
      body[data-inkhouse-design] {
        --sd-ink: var(--dsw-alias-label-primary);
        --sd-muted: var(--dsw-alias-label-secondary);
        --sd-faint: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
        --sd-paper: var(--dsw-alias-bg-base);
        --sd-surface: var(--dsw-alias-bg-layer-1);
        --sd-raised: var(--dsw-alias-bg-layer-2);
        --sd-overlay: var(--dsw-alias-bg-overlay);
        --sd-line: var(--dsw-alias-border-l1);
        --sd-line2: var(--dsw-alias-border-l2);
        --sd-accent: var(--dsw-alias-brand-primary);
        --sd-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace);
        --sd-hard: 2px 2px 0 var(--dsw-alias-label-primary);
        --dsw-radius-sm: 3px;
        --dsw-radius-md: 6px;
        --dsw-radius-panel: 6px;
        --dsw-elevation-soft: 2px 2px 0 var(--dsw-alias-label-primary);
        /* 所有“浮起来的”面（菜单 / 弹层 / 悬浮卡）统一成 1px 墨线 + 硬偏移阴影 */
        --dsw-elevation-prominent: inset 0 0 0 1px var(--dsw-alias-label-primary), 3px 3px 0 var(--dsw-alias-label-primary);
        --dsw-elevation-panel: inset 0 0 0 1px var(--dsw-alias-label-primary), 2px 2px 0 var(--dsw-alias-label-primary);
        --dsw-elevation-stroke-color: var(--dsw-alias-label-primary);
        /* 零毛玻璃：这两颗是 DSH 全部浮层的模糊开关 */
        --dsw-menu-backdrop-filter: none;
        --dsw-mask-blur: none;
        counter-reset: sd-agent;
      }
      body[data-inkhouse-design] ::selection { background: var(--sd-ink); color: var(--sd-paper); }
      body[data-inkhouse-design] :focus-visible { outline: 2px solid var(--sd-accent) !important; outline-offset: 2px !important; }
      body[data-inkhouse-design] h1, body[data-inkhouse-design] h2, body[data-inkhouse-design] h3 { text-transform: uppercase; letter-spacing: .04em; }
      body[data-inkhouse-design] code, body[data-inkhouse-design] pre,
      body[data-inkhouse-design] kbd, body[data-inkhouse-design] time { font-variant-numeric: tabular-nums; }

      /* ── 01 · 外壳 ───────────────────────────────────────────────── */
      body[data-inkhouse-design] [class~="${H.frame}frame"] { background: var(--sd-paper); }
      body[data-inkhouse-design] [class~="${H.frame}sidebarCol"] { border-right: 1px solid var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.frame}centerCol"] { background: var(--sd-paper); border-left: 1px solid var(--sd-line); }

      /* 主区顶栏：题名 + 选项卡（2px 下划线，不做背景块） */
      body[data-inkhouse-design] [class~="${H.conversation}header"]:not([class~="${H.conversation}headerBlank"]) {
        background: var(--sd-paper); border-bottom: 1px solid var(--sd-line);
      }
      body[data-inkhouse-design] [class~="${H.conversation}crumbs"] { font-family: var(--sd-mono); font-size: 12px; letter-spacing: .02em; }
      body[data-inkhouse-design] [class~="${H.conversation}crumb"] { border-radius: 2px; color: var(--sd-muted); }
      body[data-inkhouse-design] [class~="${H.conversation}crumb"]:hover { color: var(--sd-ink); background: var(--sd-raised); }
      body[data-inkhouse-design] [class~="${H.conversation}crumbCurrent"] { color: var(--sd-ink); font-weight: 700; letter-spacing: .03em; }
      body[data-inkhouse-design] [class~="${H.conversation}crumbSep"] { color: var(--sd-faint); }
      body[data-inkhouse-design] [data-conversation-tabs][role="tablist"] { gap: 24px; }
      body[data-inkhouse-design] [data-conversation-tabs] > [role="tab"] {
        background: transparent; border-radius: 0; padding-inline: 0;
        font-family: var(--sd-mono); font-size: 11.5px; letter-spacing: .1em; text-transform: uppercase;
        color: var(--sd-muted);
      }
      body[data-inkhouse-design] [data-conversation-tabs] > [role="tab"]:hover { color: var(--sd-ink); }
      body[data-inkhouse-design] [data-conversation-tabs] > [role="tab"]::after {
        height: 2px; border-radius: 0; background: transparent; transition: none;
      }
      body[data-inkhouse-design] [data-conversation-tabs] > [role="tab"][aria-selected="true"] {
        color: var(--sd-ink); font-weight: 700; background: transparent;
      }
      body[data-inkhouse-design] [data-conversation-tabs] > [role="tab"][aria-selected="true"]::after { background: var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.conversation}viewsMore"] {
        border-radius: 2px; box-shadow: inset 0 0 0 1px var(--sd-line2); color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.conversation}viewsMore"]:hover,
      body[data-inkhouse-design] [class~="${H.conversation}viewsMoreActive"] { color: var(--sd-ink); box-shadow: inset 0 -2px 0 var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.conversation}headerUtilities"] { gap: 6px; }
      body[data-inkhouse-design] [class~="${H.conversation}headerUtilities"] :where(button),
      body[data-inkhouse-design] [class~="${H.conversation}headerCorner"] :where(button) {
        border-radius: 2px; background: transparent; color: var(--sd-muted);
        box-shadow: inset 0 0 0 1px var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.conversation}headerUtilities"] :where(button:hover),
      body[data-inkhouse-design] [class~="${H.conversation}headerUtilities"] :where(button[aria-expanded="true"]) {
        background: var(--sd-raised); color: var(--sd-ink); box-shadow: inset 0 0 0 1px var(--sd-ink);
      }
      body[data-inkhouse-design] [data-session-panel-toggle] { border-radius: 2px; }
      body[data-inkhouse-design] [data-session-panel-toggle] [class~="${H.panelToggle}count"] {
        font-family: var(--sd-mono); font-size: 10px; font-variant-numeric: tabular-nums;
      }

      /* ── 02 · 侧栏 ───────────────────────────────────────────────── */
      body[data-inkhouse-design] [class~="${H.sidebar}root"] { font-size: 13px; }
      body[data-inkhouse-design] [class~="${H.sidebar}scrollFade"] { display: none; }
      body[data-inkhouse-design] [class~="${H.sidebar}logoRow"] { position: relative; height: 44px; padding: 5px 0 5px 6px; }
      body[data-inkhouse-design] [class~="${H.sidebar}brandName"] {
        font-family: var(--sd-mono); font-size: 14px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}buildVersion"] { border-radius: 0; letter-spacing: .06em; }
      /* 装饰：右上「RISO 印」斜章（仅此一处，pointer-events:none） */
      body[data-inkhouse-design] [class~="${H.sidebar}logoRow"]::after {
        content: 'RISO'; position: absolute; right: 34px; top: 3px; z-index: 2;
        padding: 1px 3px; border: 1px solid var(--sd-accent); color: var(--sd-accent);
        font: 700 7px/1.1 var(--sd-mono); letter-spacing: .14em;
        transform: rotate(-6deg); opacity: .8; pointer-events: none;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}logoRow"]::before {
        content: none;
      }
      /* 新会话：墨块 + 硬阴影，按下位移 1px */
      body[data-inkhouse-design] [class~="${H.sidebar}newSessionRow"] { margin: 2px 2px 8px; }
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.sidebar}newSession"] {
        height: 32px; border: 1px solid var(--sd-ink); border-radius: 3px;
        background: var(--sd-ink); color: var(--sd-paper);
        box-shadow: 2px 2px 0 var(--sd-accent);
        font-family: var(--sd-mono); font-size: 11px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase;
        transition: none;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.sidebar}newSession"]:hover {
        background: var(--sd-ink); color: var(--sd-paper); box-shadow: 3px 3px 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.sidebar}newSession"]:active {
        transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.sidebar}newSession"] svg { color: var(--sd-accent); }
      /* 导航 = 01 区 */
      body[data-inkhouse-design] [class~="${H.sidebar}panelList"] { gap: 1px; margin-bottom: 6px; }
      body[data-inkhouse-design] [class~="${H.sidebar}panelList"]::before {
        content: '01 / NAV'; display: block; padding: 2px 8px 4px;
        color: var(--sd-accent); font: 700 9px/1.2 var(--sd-mono); letter-spacing: .18em;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}panelRow"] { min-height: 30px; padding-block: 4px; gap: 8px; border-radius: 3px; }
      body[data-inkhouse-design] [class~="${H.sidebar}panelEntry"] { border-radius: 3px; }
      body[data-inkhouse-design] [class~="${H.sidebar}panelTitle"] { font-size: 13px; letter-spacing: .01em; }
      body[data-inkhouse-design] [class~="${H.sidebar}panelTrailing"] {
        font-family: var(--sd-mono); font-size: 10px; font-variant-numeric: tabular-nums; color: var(--sd-faint);
      }
      body[data-inkhouse-design] [class~="${H.sidebar}panelEntry"]:hover:not([class~="${H.sidebar}panelEntryActive"]) {
        background-color: var(--sd-raised); border-inline-start-color: var(--sd-accent) !important;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}panelEntryActive"] {
        background-color: var(--sd-overlay); border-inline-color: var(--sd-accent) !important;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}panelEntryActive"] [class~="${H.sidebar}panelTitle"] { font-weight: 700; }
      /* 撕票口：工作区分区上方 */
      body[data-inkhouse-design] [class~="${H.sidebar}regionArea"] { position: relative; border-top: 1px dashed var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.sidebar}regionArea"]::before,
      body[data-inkhouse-design] [class~="${H.sidebar}regionArea"]::after {
        content: ''; position: absolute; top: -3px; width: 6px; height: 6px; border-radius: 50%;
        background: var(--dsw-specific-sidebar-fill); pointer-events: none;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}regionArea"]::before { left: -3px; }
      body[data-inkhouse-design] [class~="${H.sidebar}regionArea"]::after { right: -3px; }
      /* 工作区 = 02 区 */
      body[data-inkhouse-design] [class~="${H.wsbrowser}sectionHeader"] { height: 30px; padding-inline: 10px; }
      body[data-inkhouse-design] [class~="${H.wsbrowser}sectionLabel"] {
        color: var(--sd-muted); font: 700 9px/14px var(--sd-mono); letter-spacing: .18em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.wsbrowser}sectionLabel"]::before { content: '02 / '; color: var(--sd-accent); letter-spacing: .1em; }
      body[data-inkhouse-design] [class~="${H.wsbrowser}searchExpanded"] {
        height: 26px; border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper);
      }
      body[data-inkhouse-design] [class~="${H.wsbrowser}searchInput"] { font-family: var(--sd-mono); font-size: 11px; letter-spacing: .04em; }
      body[data-inkhouse-design] [class~="${H.wsbrowser}sessionOverflowButton"] {
        height: 24px; font-family: var(--sd-mono); font-size: 10px; letter-spacing: .08em; text-transform: uppercase;
      }
      /* 工作区分组：目录式编号（01、02…）+ 组间细虚线，只做克制的区分 */
      body[data-inkhouse-design] [class~="${H.wsbrowser}list"] { counter-reset: sd-ws; }
      body[data-inkhouse-design] [class~="${H.wsbrowser}groupSection"] { counter-increment: sd-ws; }
      body[data-inkhouse-design] [class~="${H.row}projectRow"] [class~="${H.row}title"]::before {
        content: counter(sd-ws, decimal-leading-zero);
        margin-right: 7px; font-family: var(--sd-mono); font-size: 9px; font-weight: 700;
        line-height: 1; letter-spacing: .06em; color: var(--sd-faint); vertical-align: 1px;
      }
      body[data-inkhouse-design] [class~="${H.row}projectRow"]:has([class~="${H.row}folderActive"]) [class~="${H.row}title"]::before {
        color: var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.wsbrowser}groupSection"] + [class~="${H.wsbrowser}groupSection"] {
        margin-top: 4px; padding-top: 4px; border-top: 1px dashed var(--sd-line);
      }
      /* 行：30px，3px paint-inset 直接当橙色条用 */
      body[data-inkhouse-design] [class~="${H.row}projectRow"],
      body[data-inkhouse-design] [class~="${H.row}sessionRow"] {
        height: 30px; border-inline: 3px solid transparent; background-clip: padding-box; border-radius: 3px;
      }
      body[data-inkhouse-design] [class~="${H.row}sessionRow"] {
        padding-inline-start: calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset) + 12px + var(--dsh-workspace-indent, 0px));
      }
      body[data-inkhouse-design] [class~="${H.row}projectRow"]:hover,
      body[data-inkhouse-design] [class~="${H.row}sessionRow"]:hover:not([aria-selected="true"]) {
        background-color: var(--sd-raised); border-inline-start-color: var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.row}sessionRow"][aria-selected="true"],
      body[data-inkhouse-design] [class~="${H.row}projectRow"]:has([class~="${H.row}folderActive"]) {
        background-color: var(--sd-overlay); border-inline-color: var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.row}sessionRow"][aria-selected="true"] [class~="${H.row}title"],
      body[data-inkhouse-design] [class~="${H.row}projectRow"]:has([class~="${H.row}folderActive"]) [class~="${H.row}title"] { font-weight: 700; }
      body[data-inkhouse-design] [class~="${H.row}title"] { font-size: 13px; line-height: 18px; }
      body[data-inkhouse-design] [class~="${H.row}projectRow"] [class~="${H.row}title"] {
        font-size: 11.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.row}time"],
      body[data-inkhouse-design] [class~="${H.row}timestamp"] {
        font-family: var(--sd-mono); font-size: 10px; font-variant-numeric: tabular-nums;
        letter-spacing: .02em; color: var(--sd-faint);
      }
      body[data-inkhouse-design] [class~="${H.row}pinIndicator"] { color: var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.row}sessionRow"] [class~="${H.statedot}dot"]::after { border-radius: 0; }
      /* 底栏：撕票口 + 等宽大写 */
      body[data-inkhouse-design] [class~="${H.sidebar}footArea"] {
        position: relative; margin-top: 4px; padding-top: 6px; border-top: 1px dashed var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.sidebar}footArea"]::before,
      body[data-inkhouse-design] [class~="${H.sidebar}footArea"]::after {
        content: ''; position: absolute; top: -3px; width: 6px; height: 6px; border-radius: 50%;
        background: var(--dsw-specific-sidebar-fill); pointer-events: none;
      }
      body[data-inkhouse-design] [class~="${H.sidebar}footArea"]::before { left: -3px; }
      body[data-inkhouse-design] [class~="${H.sidebar}footArea"]::after { right: -3px; }
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.sidebar}footerActions"] button,
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.account}trigger"] {
        height: 30px; border-radius: 3px;
        font-family: var(--sd-mono); font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase;
        color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.account}trigger"]:hover,
      body[data-inkhouse-design] [class~="${H.sidebar}root"]:not([class~="${H.sidebar}collapsed"]) [class~="${H.sidebar}footerActions"] button:hover {
        background-color: var(--sd-raised); color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.account}avatar"] { border-radius: 2px; box-shadow: inset 0 0 0 1px var(--sd-line2); }

      /* ── 03 · 会话正文 ───────────────────────────────────────────── */
      body[data-inkhouse-design] [class~="${H.chat}frame"] { background: var(--sd-paper); }
      /* 助手：去气泡，左侧 2px 墨线 + AGENT · NN（data-chat-turn） */
      body[data-inkhouse-design] :is([class~="${H.chat}column"], [data-slot="conversation.chat.flow"])
        > [class~="${H.chat}flowItem"][data-chat-flow-kind="assistant-step"]:not([hidden]) {
        counter-increment: sd-agent; border-left: 2px solid var(--sd-ink); padding-left: 14px;
      }
      body[data-inkhouse-design] :is([class~="${H.chat}column"], [data-slot="conversation.chat.flow"])
        > [class~="${H.chat}flowItem"][data-chat-flow-kind="assistant-step"]:not([hidden])::before {
        content: 'AGENT · ' counter(sd-agent, decimal-leading-zero); display: block; margin-bottom: 5px;
        font: 500 9.5px/1.5 var(--sd-mono); letter-spacing: .16em;
        font-variant-numeric: tabular-nums; color: var(--sd-faint); pointer-events: none;
      }
      body[data-inkhouse-design] [class~="${H.markdown}root"] {
        font-size: calc(var(--dsh-content-font-size, 14px) - .5px);
        line-height: 1.72;
      }
      /* 用户：纸白气泡 + 1.5px 墨框 + 荧光橙硬影 + 右上 YOU */
      body[data-inkhouse-design] [data-message-bubble] {
        position: relative; margin: 0 3px 3px 0; padding: 12px 14px 10px;
        border: 1.5px solid var(--sd-ink); border-radius: 4px;
        background: var(--sd-paper); box-shadow: 3px 3px 0 var(--sd-accent);
        font-size: calc(var(--dsh-content-font-size, 14px) - .5px); line-height: 1.62;
      }
      body[data-inkhouse-design] [data-message-bubble]::after {
        content: 'YOU'; position: absolute; top: -7px; right: 9px; padding: 0 4px;
        background: var(--sd-paper); color: var(--sd-faint);
        font: 500 8.5px/1.6 var(--sd-mono); letter-spacing: .18em; pointer-events: none;
      }
      /* 时间与页脚元信息 */
      body[data-inkhouse-design] :is([class~="${H.actions}timeStart"], [class~="${H.actions}timeEnd"]) {
        font: 400 10px/1.7 var(--sd-mono); letter-spacing: .06em;
        font-variant-numeric: tabular-nums; color: var(--sd-faint);
      }
      body[data-inkhouse-design] [class~="${H.actions}action"] { border-radius: 3px; color: var(--sd-faint); }
      body[data-inkhouse-design] [class~="${H.actions}action"]:hover { background: var(--sd-raised); color: var(--sd-ink); }
      body[data-inkhouse-design] [class~="${H.tail}root"] { padding-left: 16px; }
      /* 代码块：surface + 1px line-2 + 2px 硬影（墨 14%） */
      body[data-inkhouse-design] .md-code-block {
        --dsl-code-block-border-radius: 4px;
        --dsl-code-block-background: var(--sd-surface);
        --dsl-code-block-banner-background-color: var(--sd-surface);
        margin: 12px 0; border: 1px solid var(--sd-line2); border-radius: 4px;
        box-shadow: 2px 2px 0 color-mix(in srgb, var(--sd-ink) 14%, transparent);
      }
      body[data-inkhouse-design] .md-code-block [data-code-block-banner] {
        padding: 4px 10px; border-bottom: 1px solid var(--sd-line2);
        font: 500 9.5px/1.7 var(--sd-mono); letter-spacing: .14em; text-transform: uppercase;
        color: var(--sd-muted);
      }
      body[data-inkhouse-design] .md-code-block [data-code-block-banner] button {
        font: 500 9.5px/1.7 var(--sd-mono); letter-spacing: .1em; color: var(--sd-faint);
      }
      body[data-inkhouse-design] .md-code-block :where(pre) { border-radius: 0 0 3px 3px; }
      /* 工具行：等宽 11.5 + 方形状态框 */
      body[data-inkhouse-design] :is([class~="${H.toolrow}root"], [class~="${H.toolrow}title"], [class~="${H.toolrow}summary"]) {
        font-family: var(--sd-mono); font-size: 11.5px; line-height: 1.6; letter-spacing: .01em;
      }
      body[data-inkhouse-design] [class~="${H.toolrow}row"] { color: var(--sd-muted); }
      body[data-inkhouse-design] [class~="${H.toolrow}leading"] {
        box-sizing: border-box; width: 12px; height: 12px; margin-right: 8px;
        border: 1.5px solid var(--sd-ink); border-radius: 2px; background: transparent;
      }
      body[data-inkhouse-design] [class~="${H.toolrow}leading"] svg { display: none; }
      body[data-inkhouse-design] [class~="${H.toolrow}root"][data-state="ok"] [class~="${H.toolrow}leading"] { background: var(--sd-ink); }
      body[data-inkhouse-design] [class~="${H.toolrow}root"][data-state="ok"] [class~="${H.toolrow}leading"]::after {
        content: ''; position: absolute; inset: 0; margin: auto; width: 5px; height: 2.5px;
        border-left: 1.5px solid var(--sd-paper); border-bottom: 1.5px solid var(--sd-paper);
        transform: translateY(-1px) rotate(-45deg);
      }
      body[data-inkhouse-design] [class~="${H.toolrow}root"]:is([data-state="running"], [data-state="preparing"]) [class~="${H.toolrow}leading"]::after {
        content: ''; position: absolute; inset: 0; margin: auto; width: 4px; height: 4px; background: var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.toolrow}root"]:is([data-state="error"], [data-state="stopped"]) [class~="${H.toolrow}leading"] { background: var(--sd-ink); }
      body[data-inkhouse-design] [class~="${H.toolrow}root"]:is([data-state="error"], [data-state="stopped"]) [class~="${H.toolrow}leading"]::after {
        content: ''; position: absolute; inset: 0; margin: auto; width: 5px; height: 1.5px; background: var(--sd-paper);
      }
      body[data-inkhouse-design] [class~="${H.toolrow}leading"] { position: relative; }
      /* 其余工具行变体（ProgramCallRow / 推理行）也统一成同一个方框 */
      body[data-inkhouse-design] [data-chat-flow-kind="tool-call"] [data-disclosure-row] > :is(button, span)[class~="${H.disclosure}leading"] {
        position: relative; box-sizing: border-box; width: 12px; height: 12px; margin-right: 8px;
        border: 1.5px solid var(--sd-ink); border-radius: 2px; background: transparent;
      }
      body[data-inkhouse-design] [data-chat-flow-kind="tool-call"] [data-disclosure-row] > :is(button, span)[class~="${H.disclosure}leading"] svg { display: none; }
      /* 过程行：等宽；文字扫光改成静态弱化色 */
      body[data-inkhouse-design] :is([class~="${H.reasoning}root"], [class~="${H.groupseat}title"], [class~="${H.chat}running"]) {
        font-family: var(--sd-mono); font-size: 11.5px; letter-spacing: .02em;
      }
      /* 运行状态行「深度求索中…」：不用蓝色 token，改成弱化墨色 + 橙鲸鱼 + 虚线 */
      body[data-inkhouse-design] [class~="${H.chat}running"] {
        color: var(--sd-muted);
        --dsw-alias-label-shimmer: var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.chat}runningIcon"] { color: var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.chat}runningDivider"] {
        height: 0; background: none; border-top: 1px dashed var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.chat}runningText"] { font-variant-numeric: tabular-nums; }
      body[data-inkhouse-design] [class~="${H.shimmer}decoration"] { display: none; }
      body[data-inkhouse-design] :is([class~="${H.chat}runningText"], [class~="${H.process}durationNumber"]) { font-variant-numeric: tabular-nums; }

      /* ── 04 · 输入框 ─────────────────────────────────────────────── */
      body[data-inkhouse-design] [data-composer-card] {
        border: 2px solid var(--sd-ink); border-radius: 6px;
        background: var(--sd-surface); box-shadow: 3px 3px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [data-composer-card]:focus-within { box-shadow: 3px 3px 0 var(--sd-accent); }
      body[data-inkhouse-design] [data-composer-card]::before {
        content: ''; position: absolute; z-index: 2; top: 0; left: 16px;
        width: 26px; height: 3px; background: var(--sd-accent); pointer-events: none;
      }
      body[data-inkhouse-design] [data-composer-input] { color: var(--sd-ink); }
      body[data-inkhouse-design] [data-composer-placeholder] { color: var(--sd-muted); }
      body[data-inkhouse-design] [class~="${H.inputbar}inputDisabled"] { color: var(--sd-muted); }
      body[data-inkhouse-design] [class~="${H.inputbar}row"] { border-top: 1px dashed var(--sd-line2); padding-top: 6px; column-gap: 10px; }
      /* 底部工具行统一 chip 形状 */
      body[data-inkhouse-design] :is([class~="${H.perm}trigger"], [class~="${H.plan}chip"], [class~="${H.preset}seat"], [class~="${H.model}trigger"]) {
        height: 26px; padding-block: 0; border: 1px solid var(--sd-line2); border-radius: 3px;
        background: var(--sd-paper); color: var(--sd-ink);
      }
      body[data-inkhouse-design] :is([class~="${H.perm}trigger"], [class~="${H.preset}seat"], [class~="${H.model}trigger"]):hover,
      body[data-inkhouse-design] :is([class~="${H.perm}trigger"], [class~="${H.preset}seat"], [class~="${H.model}trigger"])[aria-expanded="true"] {
        background: var(--sd-raised); border-color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.plan}chip"] { border-color: var(--sd-accent); color: var(--sd-accent); background: transparent; }
      body[data-inkhouse-design] [class~="${H.model}triggerEffort"] {
        font-family: var(--sd-mono); font-size: 10px; letter-spacing: .06em;
        font-variant-numeric: tabular-nums; text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.inputbar}add"] {
        box-sizing: border-box; width: 28px; height: 28px;
        border: 1px solid var(--sd-ink); border-radius: 2px; background: transparent; color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.inputbar}add"]:hover:not(:disabled) { background: var(--sd-raised); }
      /* 发送键：荧光橙方块 + 2px 墨硬影 */
      body[data-inkhouse-design] [class~="${H.inputbar}primary"] {
        box-sizing: border-box; width: 30px; height: 30px; padding: 0;
        border: 2px solid var(--sd-ink); border-radius: 2px;
        background: var(--sd-accent); color: var(--sd-paper);
        box-shadow: var(--sd-hard); transition: none;
      }
      body[data-inkhouse-design] [class~="${H.inputbar}primary"]:hover:not(:disabled) { background: var(--dsw-alias-button-info-hover, var(--sd-accent)); }
      body[data-inkhouse-design] [class~="${H.inputbar}primary"]:active:not(:disabled) {
        transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.inputbar}primary"]:disabled {
        opacity: 1; background: var(--sd-raised); color: var(--sd-muted);
        border-color: var(--sd-line2); box-shadow: none;
      }
      body[data-inkhouse-design] [class~="${H.inputbar}primary"][data-sending]:disabled {
        background: var(--sd-accent); color: var(--sd-paper); border-color: var(--sd-ink); box-shadow: none; cursor: progress;
      }
      /* 附件 / 队列 / 上下文表 */
      body[data-inkhouse-design] [class~="${H.attach}thumbnail"] {
        border: 1px solid var(--sd-ink); border-radius: 3px; background: var(--sd-paper);
      }
      body[data-inkhouse-design] [class~="${H.attach}remove"] {
        width: 16px; height: 16px; border-radius: 2px; opacity: 1;
        background: var(--sd-ink); color: var(--sd-paper);
      }
      body[data-inkhouse-design] [class~="${H.attach}progressTrack"] { height: 3px; border-radius: 0; background: var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.attach}progressBar"] { border-radius: 0; background: var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.filecard}card"] {
        border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper);
      }
      body[data-inkhouse-design] [class~="${H.queue}panel"] { border-radius: 3px 3px 0 0; }
      body[data-inkhouse-design] [class~="${H.queue}count"] {
        font-family: var(--sd-mono); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase;
        font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="${H.queue}file"] {
        border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper);
      }
      body[data-inkhouse-design] [class~="${H.queue}fileSize"] { font-family: var(--sd-mono); font-variant-numeric: tabular-nums; }
      body[data-inkhouse-design] [class~="${H.ctxmeter}trigger"] {
        font-family: var(--sd-mono); font-size: 10.5px; letter-spacing: .06em;
        font-variant-numeric: tabular-nums; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.ctxmeter}track"] { stroke: var(--sd-line2); stroke-width: 1.5; }
      body[data-inkhouse-design] [class~="${H.ctxmeter}fill"] { stroke: var(--sd-accent); stroke-width: 2; stroke-linecap: butt; }
      body[data-inkhouse-design] [class~="${H.ctxmeter}panel"] {
        border: 1px solid var(--sd-ink); border-radius: 6px; background: var(--sd-overlay);
        box-shadow: 3px 3px 0 var(--sd-ink); font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="${H.ctxmeter}bar"] {
        height: 6px; border-radius: 0; border: 1px solid var(--sd-ink); background: var(--sd-paper); gap: 2px;
      }
      body[data-inkhouse-design] [class~="${H.ctxmeter}segment"] { border-radius: 0; }
      body[data-inkhouse-design] [class~="${H.ctxmeter}swatch"] { border-radius: 0; box-shadow: 0 0 0 1px var(--sd-ink); }
      body[data-inkhouse-design] :is([class~="${H.ctxmeter}percent"], [class~="${H.ctxmeter}figures"]) {
        font-family: var(--sd-mono); font-variant-numeric: tabular-nums;
      }

      /* 输入框上方的任务条（TodoPanel）：细票根 —— 默认一行，展开限高，不抢输入框的戏 */
      body[data-inkhouse-design] [class~="DXuOLW_root"] {
        border: 0; border-top: 1px dashed var(--sd-line2); border-bottom: 1px dashed var(--sd-line2);
        border-radius: 0; background: transparent; box-shadow: none;
        backdrop-filter: none; -webkit-backdrop-filter: none;
        margin-bottom: 6px;
      }
      body[data-inkhouse-design] [class~="DXuOLW_body"] { padding: 0 6px; gap: 0; }
      body[data-inkhouse-design] [class~="DXuOLW_header"] { gap: 8px; min-height: 26px; }
      body[data-inkhouse-design] [class~="DXuOLW_lead"] { width: 14px; height: 14px; color: var(--sd-accent); }
      body[data-inkhouse-design] [class~="DXuOLW_title"] {
        font-family: var(--sd-mono); font-size: 9.5px; line-height: 1.4; font-weight: 700;
        letter-spacing: .18em; text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="DXuOLW_progress"] {
        font-family: var(--sd-mono); font-size: 10px; line-height: 1.4; letter-spacing: .02em;
        font-variant-numeric: tabular-nums; color: var(--sd-faint);
      }
      body[data-inkhouse-design] [class~="DXuOLW_chevron"] { color: var(--sd-faint); }
      body[data-inkhouse-design] [class~="DXuOLW_list"] {
        gap: 0; max-height: 84px; padding: 2px 0 6px; border-top: 1px dashed var(--sd-line);
      }
      body[data-inkhouse-design] [class~="DXuOLW_item"] {
        gap: 8px; min-height: 18px; font-size: 11px; line-height: 18px; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="DXuOLW_glyph"] { width: 12px; height: 12px; }
      body[data-inkhouse-design] [class~="DXuOLW_item"][data-status="completed"] [class~="DXuOLW_content"] {
        color: var(--sd-faint); text-decoration: line-through; text-decoration-thickness: 1px;
      }
      body[data-inkhouse-design] [class~="DXuOLW_item"][data-status="in_progress"] [class~="DXuOLW_content"] {
        color: var(--sd-ink); font-weight: 600;
      }
      body[data-inkhouse-design] [class~="DXuOLW_item"][data-status="pending"] [class~="DXuOLW_content"] { color: var(--sd-muted); }
      /* 状态点：方框语言 —— 完成=墨块、进行中=橙环、待办=灰框 */
      body[data-inkhouse-design] [class~="DXuOLW_item"] [class~="_2Bcuda_dot"] { color: var(--sd-line2); }
      body[data-inkhouse-design] [class~="DXuOLW_item"] [class~="_2Bcuda_dot"]::after { border-radius: 0; }
      body[data-inkhouse-design] [class~="DXuOLW_item"][data-status="completed"] [class~="_2Bcuda_dot"] { color: var(--sd-ink); }
      body[data-inkhouse-design] [class~="DXuOLW_item"][data-status="in_progress"] [class~="_2Bcuda_spinner"] { color: var(--sd-accent); }
      /* 目标条（GoalBar）：方形纸片 + 等宽标签 */
      body[data-inkhouse-design] [class~="Gc24Bq_bar"],
      body[data-inkhouse-design] [class~="Gc24Bq_dock"] {
        border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-surface);
      }
      body[data-inkhouse-design] [class~="Gc24Bq_label"] {
        font-family: var(--sd-mono); font-size: 10.5px; letter-spacing: .06em; font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="Gc24Bq_objective"] { font-family: var(--sd-mono); font-size: 11px; }
      body[data-inkhouse-design] :is([class~="hNGZaa_pill"], [class~="BI5uFG_trigger"]) {
        font-family: var(--sd-mono); font-size: 10.5px; font-variant-numeric: tabular-nums; border-radius: 2px;
      }
      /* 统计柱状图（dsh-context 插件）：只收方角，保留它的分色语义 */
      body[data-inkhouse-design] .lc-bar-dna,
      body[data-inkhouse-design] .lc-bar-stack > div,
      body[data-inkhouse-design] .lc-bar-stack > div:first-child,
      body[data-inkhouse-design] .lc-bar-stack > div:last-child { border-radius: 0; }

      /* ── 05 · 右侧信息栏 ─────────────────────────────────────────── */
      body[data-inkhouse-design] :is([data-conversation-content], aside[data-session-panel], [data-session-panel-probe]) {
        --panel-min-width: 244px;
      }
      body[data-inkhouse-design] aside[data-session-panel] {
        /* 固定 244px：默认宽度会随会话的 gutter（内容宽度/滚动条）变化，切换会话时面板会左右漂移 */
        width: min(244px, calc(100% - 2 * var(--panel-edge, 8px)));
        background: var(--sd-paper); border-radius: 3px;
        box-shadow: 0 0 0 1px var(--sd-line), 2px 2px 0 var(--sd-line2);
        counter-reset: sd-rail;
      }
      body[data-inkhouse-design] aside[data-session-panel] > [data-session-panel-section] { counter-increment: sd-rail; padding: 6px 0; }
      body[data-inkhouse-design] aside[data-session-panel] [class~="${H.panel}titleHeading"]::before {
        content: counter(sd-rail, decimal-leading-zero); margin-right: 7px;
        font-family: var(--sd-mono); font-size: 9.5px; font-weight: 800; line-height: 1;
        letter-spacing: .06em; color: var(--sd-accent);
      }
      body[data-inkhouse-design] aside[data-session-panel] [class~="${H.panel}title"] {
        font-family: var(--sd-mono); font-size: 9.5px; font-weight: 700;
        letter-spacing: .16em; text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] aside[data-session-panel] [class~="${H.panel}head"] { padding: 0 4px; gap: 6px; }
      /* 撕票口：分区间 1px 虚线 + 两端半圆缺口 */
      body[data-inkhouse-design] aside[data-session-panel] > [data-session-panel-section] + [data-session-panel-section] {
        margin-top: 6px; padding-top: 10px; border-top: 1px dashed var(--sd-line2);
      }
      body[data-inkhouse-design] aside[data-session-panel] > [data-session-panel-section] + [data-session-panel-section]::before {
        content: ''; position: absolute; top: -5px; left: -6px; width: 8px; height: 8px; box-sizing: border-box;
        border: 1px dashed var(--sd-line2); border-radius: 50%; background: var(--sd-paper); pointer-events: none;
      }
      body[data-inkhouse-design] aside[data-session-panel] > [data-session-panel-section] + [data-session-panel-section]:not([data-drop-target])::after {
        content: ''; position: absolute; top: -5px; right: -6px; width: 8px; height: 8px; box-sizing: border-box;
        border: 1px dashed var(--sd-line2); border-radius: 50%; background: var(--sd-paper); pointer-events: none;
      }
      body[data-inkhouse-design] aside[data-session-panel] [data-session-panel-row] { border-radius: 2px; }
      @media (hover: hover) {
        body[data-inkhouse-design] aside[data-session-panel] [data-session-panel-row]:hover,
        body[data-inkhouse-design] aside[data-session-panel] [class~="${H.activity}rowInteractive"]:hover {
          background: var(--sd-raised); box-shadow: inset 2px 0 0 var(--sd-accent);
        }
      }
      body[data-inkhouse-design] aside[data-session-panel] :is([class~="${H.activity}time"], [class~="${H.projectRow}parent"]) {
        font-family: var(--sd-mono); font-size: 10px; font-variant-numeric: tabular-nums;
        letter-spacing: .02em; color: var(--sd-faint);
      }
      body[data-inkhouse-design] aside[data-session-panel] [class~="${H.projectRow}name"] { font-weight: 600; color: var(--sd-ink); }
      body[data-inkhouse-design] aside[data-session-panel] [class~="${H.panel}badge"] {
        min-width: 16px; height: 15px; padding: 0 4px; border: 1px solid var(--sd-line2); border-radius: 2px;
        background: transparent; color: var(--sd-muted);
        font-family: var(--sd-mono); font-size: 10px; line-height: 13px; font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] aside[data-session-panel] :is([class~="${H.activity}foldButton"], [class~="${H.panel}fold"]) {
        font-family: var(--sd-mono); font-size: 10px; letter-spacing: .1em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.details}statusTime"],
      body[data-inkhouse-design] [class~="${H.details}facts"] {
        font-family: var(--sd-mono); font-variant-numeric: tabular-nums;
      }
      /* 进度条（当前构建无节点，留给已注册分区） */
      body[data-inkhouse-design] aside[data-session-panel] [role="progressbar"] {
        height: 6px; border: 1px solid var(--sd-line2); border-radius: 0; background: var(--sd-raised); overflow: hidden;
      }
      body[data-inkhouse-design] aside[data-session-panel] [role="progressbar"] > * { height: 100%; background: var(--sd-accent); }
      body[data-inkhouse-design] aside[data-session-panel] progress {
        appearance: none; width: 100%; height: 6px;
        border: 1px solid var(--sd-line2); border-radius: 0; background: var(--sd-raised);
      }
      body[data-inkhouse-design] aside[data-session-panel] progress::-webkit-progress-value { background: var(--sd-accent); }

      /* ── 06 · 共享浮层（菜单 / 弹窗 / 标签 / 按钮） ──────────────── */
      body[data-inkhouse-design] :is([data-menu-material], [class~="${H.menu}submenu"]) {
        border-radius: 6px; background: var(--sd-overlay);
        box-shadow: inset 0 0 0 1px var(--sd-ink), 4px 4px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [data-menu-material] > [class~="${H.menuSurface}material"] { border-radius: inherit; background: transparent; }
      body[data-inkhouse-design] [class~="${H.menu}item"] { border-radius: 3px; font-size: 12.5px; }
      body[data-inkhouse-design] [class~="${H.menu}item"]:hover:not(:disabled):not([aria-disabled="true"]),
      body[data-inkhouse-design] [class~="${H.menu}item"]:focus-visible {
        background: var(--sd-raised); box-shadow: inset 3px 0 0 var(--sd-accent); outline: none;
      }
      body[data-inkhouse-design] [class~="${H.menu}selectedFill"] {
        background: var(--sd-surface); font-weight: 500; box-shadow: inset 3px 0 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.menu}shortcut"] * { font-family: var(--sd-mono); font-variant-numeric: tabular-nums; }
      body[data-inkhouse-design] [class~="${H.menuGroup}heading"] {
        text-transform: uppercase; letter-spacing: .12em; font-size: 9.5px; font-weight: 600;
        color: var(--sd-muted); box-shadow: inset 0 -1px 0 var(--sd-line);
      }
      body[data-inkhouse-design] [class~="${H.menuGroup}heading"][data-stuck] { background: var(--sd-raised); color: var(--sd-ink); }
      body[data-inkhouse-design] [class~="${H.menu}separator"] { height: 0; background: none; border-top: 1px dashed var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.modal}dialog"] {
        border-radius: 6px; border: 1px solid var(--sd-ink); background: var(--sd-overlay);
        box-shadow: 4px 4px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.modal}mask"] { backdrop-filter: none; -webkit-backdrop-filter: none; }
      body[data-inkhouse-design] [class~="${H.modal}mask"]::after {
        background: color-mix(in srgb, var(--sd-ink) 28%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.modal}header"] { letter-spacing: .06em; }
      body[data-inkhouse-design] [class~="${H.modal}close"] { border-radius: 3px; box-shadow: inset 0 0 0 1px var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.toast}toast"] {
        border-radius: 3px; background: var(--sd-overlay); color: var(--sd-ink); font-size: 12.5px;
        box-shadow: inset 0 0 0 1px var(--sd-ink), var(--sd-hard);
      }
      body[data-inkhouse-design] [class~="${H.toast}action"] {
        color: var(--sd-accent); font-size: 10.5px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.tag}tag"] {
        border-radius: 2px; font-size: 9.5px; line-height: 15px; letter-spacing: .1em;
        text-transform: uppercase; font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="${H.pill}pill"] {
        border-radius: 3px; background: var(--sd-surface); box-shadow: inset 0 0 0 1px var(--sd-line);
        font-size: 11px; font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="${H.pill}active"] {
        background: var(--sd-overlay); color: var(--sd-ink); font-weight: 500;
        box-shadow: inset 0 0 0 1px var(--sd-ink), inset 3px 0 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.button}button"] {
        border-radius: 3px; text-transform: uppercase; letter-spacing: .08em; font-size: 11.5px; font-weight: 600;
      }
      body[data-inkhouse-design] [class~="${H.button}primary"] {
        background: var(--sd-ink); color: var(--sd-paper); box-shadow: 2px 2px 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.button}primary"]:hover:not(:disabled) { box-shadow: 2px 2px 0 var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.button}button"]:active:not(:disabled) {
        transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.button}outline"] { background: var(--sd-overlay); box-shadow: inset 0 0 0 1px var(--sd-ink); }
      body[data-inkhouse-design] [class~="${H.button}ghost"]:hover:not(:disabled) { background: var(--sd-raised); }
      body[data-inkhouse-design] [class~="${H.segcontrol}control"] {
        border-radius: 6px; background: var(--sd-surface); box-shadow: inset 0 0 0 1px var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.segcontrol}indicator"] { border-radius: 3px; background: var(--sd-ink); box-shadow: none; }
      body[data-inkhouse-design] [class~="${H.segcontrol}tab"] {
        border-radius: 3px; font-size: 10.5px; font-weight: 600; letter-spacing: .08em;
        text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.segcontrol}tab"][aria-selected="true"] { color: var(--sd-paper); }
      body[data-inkhouse-design] [class~="${H.segtabs}tabs"] { background: transparent; border-radius: 3px; box-shadow: none; }
      body[data-inkhouse-design] [class~="${H.segtabs}indicator"] { background: transparent; border-color: transparent; }
      body[data-inkhouse-design] [class~="${H.segtabs}tab"] {
        border-radius: 0; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.segtabs}tab"][aria-selected="true"] {
        color: var(--sd-ink); font-weight: 600; box-shadow: inset 0 -2px 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.codecard}card"] {
        border-radius: 4px; background: var(--sd-surface);
        box-shadow: inset 0 0 0 1px var(--sd-line2), 2px 2px 0 color-mix(in srgb, var(--sd-ink) 14%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.codecard}header"] {
        border-bottom: 1px dashed var(--sd-line2); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.tooltip}bubble"] {
        border-radius: 2px; background: var(--sd-ink); color: var(--sd-paper); font-size: 10.5px;
        letter-spacing: .03em; font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="${H.checkbox}checkbox"] input {
        border: 1px solid var(--sd-muted); border-radius: 2px; background: var(--sd-overlay);
      }
      body[data-inkhouse-design] [class~="${H.checkbox}checkbox"] input:checked,
      body[data-inkhouse-design] [class~="${H.checkbox}checkbox"] input:indeterminate {
        background: var(--sd-ink); border-color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.switch}switch"] {
        border-radius: 2px; background: var(--sd-raised); box-shadow: inset 0 0 0 1px var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.switch}switch"][aria-checked="true"] {
        background: var(--sd-ink); box-shadow: inset 0 0 0 1px var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.switch}thumb"] { border-radius: 1px; }
      body[data-inkhouse-design] [class~="${H.search}field"] { border-block-end: 1px dashed var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.hovercard}card"],
      body[data-inkhouse-design] [class~="${H.hovercard}preview"] {
        border-radius: 6px; background: var(--sd-overlay);
        box-shadow: inset 0 0 0 1px var(--sd-ink), var(--sd-hard);
      }
      body[data-inkhouse-design] [class~="${H.popup}card"] {
        border-radius: 6px; background: var(--sd-overlay);
        box-shadow: inset 0 0 0 1px var(--sd-ink), 4px 4px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.popup}rowActive"] {
        background: var(--sd-raised); box-shadow: inset 3px 0 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.menuView}menu"] {
        border-radius: 6px; background: var(--sd-overlay);
        box-shadow: inset 0 0 0 1px var(--sd-ink), 4px 4px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.menuView}active"] {
        background: var(--sd-raised); box-shadow: inset 3px 0 0 var(--sd-accent);
      }
      /* 模型选择弹层（ModelSelect 自己的面板，不走共享 Menu） */
      body[data-inkhouse-design] [class~="${H.model}menu"] {
        border-radius: 6px; background: var(--sd-overlay);
      }
      body[data-inkhouse-design] [class~="${H.model}option"] { border-radius: 3px; font-size: 12.5px; }
      body[data-inkhouse-design] [class~="${H.model}optionActive"] {
        background: var(--sd-raised); box-shadow: inset 3px 0 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.model}cell"] { border-radius: 3px; }
      body[data-inkhouse-design] [class~="${H.model}cellLabel"],
      body[data-inkhouse-design] [class~="${H.perm}optionLabel"] {
        font-family: var(--sd-mono); font-size: 10px; letter-spacing: .12em;
        text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.model}cellValue"],
      body[data-inkhouse-design] [class~="${H.model}modelName"] {
        font-family: var(--sd-mono); font-size: 11.5px; font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] :is([class~="${H.menuView}sectionTitle"], [class~="${H.menuView}groupTitle"]) {
        text-transform: uppercase; letter-spacing: .12em; font-size: 9.5px; font-weight: 600; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.approval}card"] {
        border-radius: 6px; border-color: var(--sd-ink); background: var(--sd-overlay);
        box-shadow: inset 3px 0 0 var(--dsw-alias-state-warn-primary), var(--sd-hard);
      }
      body[data-inkhouse-design] [class~="${H.feedback}chip"] {
        border: 1px solid var(--sd-line2); border-radius: 2px;
        font-size: 9.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
      }
      body[data-inkhouse-design] [class~="${H.feedback}chipActive"] {
        background: var(--sd-ink); border-color: var(--sd-ink); color: var(--sd-paper);
      }

      /* ── 07 · 设置页 ─────────────────────────────────────────────── */
      body[data-inkhouse-design] [class~="${H.settings}mask"] {
        background: color-mix(in srgb, var(--sd-ink) 26%, transparent);
        backdrop-filter: none; -webkit-backdrop-filter: none;
      }
      body[data-inkhouse-design] [class~="${H.settings}panel"] {
        background: var(--sd-paper); border: 1px solid var(--sd-ink); border-radius: 6px;
        box-shadow: 5px 5px 0 var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.settings}nav"] {
        padding: 8px 8px 0; border-right: 1px dashed var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.settings}navTitle"] {
        padding: 14px 8px 8px; font-family: var(--sd-mono); font-size: 12px; line-height: 1.4;
        font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.settings}navList"] { gap: 2px; }
      body[data-inkhouse-design] [class~="${H.settings}navCell"] {
        height: 32px; padding: 0 10px; border-radius: 3px; gap: 8px;
        font-size: 12.5px; font-weight: 500; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.settings}navCell"]:hover {
        background: var(--sd-raised); color: var(--sd-ink); box-shadow: inset 2px 0 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.settings}navCell"][class~="${H.settings}active"] {
        background: var(--sd-overlay); color: var(--sd-ink); font-weight: 700;
        box-shadow: inset 3px 0 0 var(--sd-accent), inset 0 0 0 1px var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.settings}active"] [class~="${H.settings}navIcon"] { color: var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.settings}header"] {
        height: 46px; padding: 14px 12px 6px; border-bottom: 1px dashed var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.settings}close"] {
        width: 26px; height: 26px; border-radius: 2px; color: var(--sd-muted);
        box-shadow: inset 0 0 0 1px var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.settings}close"]:hover {
        background: var(--sd-raised); color: var(--sd-ink); box-shadow: inset 0 0 0 1px var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.settings}options"] { padding: 4px 24px 24px; }
      /* 页标题 / 分组标题 */
      body[data-inkhouse-design] [class~="${H.general}title"],
      body[data-inkhouse-design] [class~="${H.models}title"] {
        padding-bottom: 10px; border-bottom: 1px dashed var(--sd-line2);
        font-family: var(--sd-mono); font-size: 15px; line-height: 1.4; font-weight: 700;
        letter-spacing: .08em; color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.general}groupTitle"],
      body[data-inkhouse-design] [class~="${H.subagentCard}heading"],
      body[data-inkhouse-design] [class~="${H.webSearch}sectionTitle"] {
        font-family: var(--sd-mono); font-size: 10px; line-height: 1.6; font-weight: 700;
        letter-spacing: .16em; text-transform: uppercase; color: var(--sd-muted);
      }
      /* 卡片：纸面 + 1px 线 + 2px 淡硬影 */
      body[data-inkhouse-design] :is([class~="${H.general}card"], [class~="${H.models}rowCard"],
        [class~="${H.acctSection}card"], [class~="${H.acctSection}balanceCard"], [class~="${H.webSearch}panel"]) {
        border: 1px solid var(--sd-line2); border-radius: 4px; background: var(--sd-surface);
        box-shadow: 2px 2px 0 color-mix(in srgb, var(--sd-ink) 10%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.models}rowCardOpen"] {
        border-color: var(--sd-ink); background: var(--sd-surface);
        box-shadow: inset 3px 0 0 var(--sd-accent), 2px 2px 0 color-mix(in srgb, var(--sd-ink) 14%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.models}editor"] {
        border: 1px dashed var(--sd-line2); border-radius: 4px; background: var(--sd-paper);
      }
      /* 账号与余额 */
      body[data-inkhouse-design] [class~="${H.acctSection}avatar"] {
        border-radius: 2px; background: var(--sd-raised); box-shadow: inset 0 0 0 1px var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.acctSection}name"] { font-weight: 700; letter-spacing: .02em; }
      body[data-inkhouse-design] [class~="${H.acctSection}divider"] { border-top: 1px dashed var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.acctSection}amount"] {
        font-family: var(--sd-mono); font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums;
      }
      /* 表单控件 */
      body[data-inkhouse-design] :is([class~="${H.models}input"], [class~="${H.models}selectInput"]) {
        height: 30px; border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper);
        font-family: var(--sd-mono); font-size: 11.5px; color: var(--sd-ink);
      }
      body[data-inkhouse-design] :is([class~="${H.models}input"], [class~="${H.models}selectInput"]):focus {
        border-color: var(--sd-ink); box-shadow: inset 0 -2px 0 var(--sd-accent); outline: none;
      }
      body[data-inkhouse-design] [class~="${H.models}fieldLabel"] {
        font-family: var(--sd-mono); font-size: 10px; line-height: 1.6; font-weight: 600;
        letter-spacing: .1em; text-transform: uppercase; color: var(--sd-muted);
      }
      /* 按钮：主 = 墨块 + 橙硬影；次 = 纸面 + 墨线 */
      body[data-inkhouse-design] :is([class~="${H.acctSection}linkButton"], [class~="${H.models}secondaryButton"],
        [class~="${H.models}addButton"], [class~="${H.models}dangerButton"]) {
        height: 30px; padding: 0 12px; border: 1px solid var(--sd-line2); border-radius: 3px;
        background: var(--sd-paper); color: var(--sd-ink);
        font-family: var(--sd-mono); font-size: 10.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
      }
      body[data-inkhouse-design] :is([class~="${H.acctSection}linkButton"], [class~="${H.models}secondaryButton"],
        [class~="${H.models}addButton"], [class~="${H.models}dangerButton"]):hover:not(:disabled) {
        background: var(--sd-raised); border-color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.models}dangerButton"] {
        color: var(--dsw-alias-state-error-primary);
        border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 55%, transparent);
      }
      body[data-inkhouse-design] :is([class~="${H.acctSection}primary"], [class~="${H.acctSection}signInButton"],
        [class~="${H.models}primaryButton"]) {
        border: 1px solid var(--sd-ink); border-radius: 3px; background: var(--sd-ink); color: var(--sd-paper);
        box-shadow: 2px 2px 0 var(--sd-accent);
        font-family: var(--sd-mono); font-size: 10.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
      }
      body[data-inkhouse-design] :is([class~="${H.acctSection}primary"], [class~="${H.acctSection}signInButton"],
        [class~="${H.models}primaryButton"]):hover:not(:disabled) {
        background: var(--sd-ink); color: var(--sd-paper); box-shadow: 3px 3px 0 var(--sd-accent);
      }
      /* 设置内：分隔线统一虚线、标题加粗、原生控件票根化 */
      body[data-inkhouse-design] :is([class~="${H.themeAppearance}group"], [class~="${H.themeFont}row"]) {
        border-bottom: 1px dashed var(--sd-line2);
      }
      body[data-inkhouse-design] :is([class~="${H.themeAppearance}title"], [class~="${H.themeFont}title"]) {
        font-weight: 600; letter-spacing: .02em;
      }
      body[data-inkhouse-design] [class~="${H.themeAppearance}themeCube"] {
        padding: 14px 10px; border: 1px solid var(--sd-line2); border-radius: 4px;
        background: var(--sd-surface); font-size: 12.5px; color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.themeAppearance}themeCube"]:hover:not([class~="${H.themeAppearance}selected"]) {
        background: var(--sd-raised); border-color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.themeAppearance}selected"] {
        background: var(--sd-overlay); border-color: var(--sd-ink); font-weight: 700;
        box-shadow: inset 0 -2px 0 var(--sd-accent), 2px 2px 0 color-mix(in srgb, var(--sd-ink) 12%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.themeFont}stepper"] {
        border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper);
      }
      body[data-inkhouse-design] :is([class~="${H.themeFont}value"], [class~="${H.themeFont}unit"]) {
        font-family: var(--sd-mono); font-variant-numeric: tabular-nums;
      }
      body[data-inkhouse-design] [class~="${H.settings}options"] :is(select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"])) {
        height: 30px; box-sizing: border-box; padding: 0 8px;
        border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper); color: var(--sd-ink);
        font-family: var(--sd-mono); font-size: 11.5px;
      }
      body[data-inkhouse-design] [class~="${H.settings}options"] :is(select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"])):focus {
        outline: none; border-color: var(--sd-ink); box-shadow: inset 0 -2px 0 var(--sd-accent);
      }
      /* 设置里的「选择器」按钮（语言 / 权限 / 步骤展示…）：统一的票根下拉 */
      body[data-inkhouse-design] [class~="${H.settings}options"] :is(button[aria-haspopup="menu"], button[aria-haspopup="listbox"]) {
        height: 30px; padding: 0 10px; border: 1px solid var(--sd-line2); border-radius: 3px;
        background: var(--sd-paper); color: var(--sd-ink);
        font-family: var(--sd-mono); font-size: 11.5px; letter-spacing: .02em;
      }
      body[data-inkhouse-design] [class~="${H.settings}options"] :is(button[aria-haspopup="menu"], button[aria-haspopup="listbox"]):hover,
      body[data-inkhouse-design] [class~="${H.settings}options"] :is(button[aria-haspopup="menu"], button[aria-haspopup="listbox"])[aria-expanded="true"] {
        background: var(--sd-raised); border-color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.themeFont}expander"] {
        height: 30px; border: 1px solid var(--sd-line2); border-radius: 3px; background: var(--sd-paper);
      }
      /* Agent 预设：卡片方角 + 墨线；选中 = 橙条 + 墨框 */
      body[data-inkhouse-design] [class~="${H.agentPreset}title"] {
        padding-bottom: 10px; border-bottom: 1px dashed var(--sd-line2);
        font-family: var(--sd-mono); font-size: 15px; line-height: 1.4; font-weight: 700;
        letter-spacing: .08em; color: var(--sd-ink);
      }
      body[data-inkhouse-design] :is([class~="${H.agentPreset}intro"], [class~="${H.agentPreset}cardDesc"]) { color: var(--sd-muted); }
      body[data-inkhouse-design] :is([class~="${H.agentPreset}groupHead"], [class~="${H.agentPreset}sectionHeader"]) {
        font-family: var(--sd-mono); font-size: 10px; line-height: 1.6; font-weight: 700;
        letter-spacing: .16em; text-transform: uppercase; color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.agentPreset}cards"] { gap: 10px; }
      body[data-inkhouse-design] [class~="${H.agentPreset}card"] {
        border: 1px solid var(--sd-line2); border-radius: 4px; background: var(--sd-surface);
        box-shadow: 2px 2px 0 color-mix(in srgb, var(--sd-ink) 10%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.agentPreset}cardActive"] {
        border-color: var(--sd-ink); background: var(--sd-overlay);
        box-shadow: inset 3px 0 0 var(--sd-accent), 2px 2px 0 color-mix(in srgb, var(--sd-ink) 14%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.agentPreset}cardName"] { font-weight: 700; letter-spacing: .02em; }
      body[data-inkhouse-design] [class~="${H.agentPreset}cardId"] {
        font-family: var(--sd-mono); font-size: 10px; letter-spacing: .04em; color: var(--sd-faint);
      }
      body[data-inkhouse-design] [class~="${H.agentPreset}cardFoot"] { border-top: 1px dashed var(--sd-line2); }
      body[data-inkhouse-design] [class~="${H.agentPreset}cardHelp"] { border-radius: 2px; }
      body[data-inkhouse-design] [class~="${H.agentPreset}cardBroken"] { border-color: var(--dsw-alias-state-error-primary); }
      /* 浏览器插件设置（dsh-builtin-browser 用内联样式，需 !important） */
      body[data-inkhouse-design] .dsh-bb-settings { font-size: 12.5px; color: var(--sd-ink); }
      body[data-inkhouse-design] .dsh-bb-row {
        border-bottom: 1px dashed var(--sd-line2) !important; padding: 10px 0 !important; align-items: center !important;
      }
      body[data-inkhouse-design] .dsh-bb-row button {
        min-height: 28px !important; padding: 4px 10px !important;
        border: 1px solid var(--sd-line2) !important; border-radius: 3px !important;
        background: var(--sd-paper) !important; color: var(--sd-ink) !important;
        font-family: var(--sd-mono) !important; font-size: 10.5px !important; letter-spacing: .08em !important;
      }
      body[data-inkhouse-design] .dsh-bb-row button:hover:not(:disabled) {
        background: var(--sd-raised) !important; border-color: var(--sd-ink) !important;
      }
      body[data-inkhouse-design] .dsh-bb-switch {
        appearance: none; -webkit-appearance: none; flex: none; position: relative; margin: 0;
        width: 34px; height: 18px; border: 1.5px solid var(--sd-ink); border-radius: 2px;
        background: var(--sd-paper); cursor: pointer;
      }
      body[data-inkhouse-design] .dsh-bb-switch::after {
        content: ''; position: absolute; top: 1px; left: 1px; width: 12px; height: 12px;
        background: var(--sd-muted); transition: none;
      }
      body[data-inkhouse-design] .dsh-bb-switch:checked { background: var(--sd-ink); }
      body[data-inkhouse-design] .dsh-bb-switch:checked::after { left: auto; right: 1px; background: var(--sd-accent); }
      body[data-inkhouse-design] :is(.dsh-bb-dd-btn, .dsh-bb-input) {
        height: 30px !important; border: 1px solid var(--sd-line2) !important; border-radius: 3px !important;
        background: var(--sd-paper) !important; color: var(--sd-ink) !important;
        font-family: var(--sd-mono) !important; font-size: 11px !important;
      }
      body[data-inkhouse-design] .dsh-bb-dd-list {
        border: 1px solid var(--sd-ink) !important; border-radius: 4px !important; background: var(--sd-overlay) !important;
        box-shadow: 3px 3px 0 var(--sd-ink) !important;
      }
      body[data-inkhouse-design] .dsh-bb-dd-opt { border-radius: 2px !important; }

      /* ── 08 · 右侧栏（开始 / 工具面板） ─────────────────────────── */
      /* 只在展开时上色：收起时面板仍占住窗口右侧 300px（内容被移走），
         给它不透明底色会盖住顶栏右端的「展开右侧栏」按钮和工具按钮 */
      body[data-inkhouse-design] [class~="${H.rightbar}panel"][data-sidebar-right-open] {
        background: var(--sd-paper); border-left: 1px solid var(--sd-line2);
      }
      body[data-inkhouse-design] [class~="${H.rightbar}tabBody"],
      body[data-inkhouse-design] [class~="${H.dockkit}tabHost"] { background: var(--sd-paper); }
      body[data-inkhouse-design] [class~="${H.dockkit}tabCell"][data-dockkit-host="dock"][data-dockkit-column="0"]
        > [class~="${H.dockkit}tabHost"] { border-left: 1px solid var(--sd-line); }
      body[data-inkhouse-design] [class~="${H.dockkit}tab"] {
        min-width: 0; height: 26px; padding: 0 8px; border-radius: 0;
        font-family: var(--sd-mono); font-size: 10px; letter-spacing: .14em; text-transform: uppercase;
        color: var(--sd-muted);
      }
      body[data-inkhouse-design] [class~="${H.dockkit}tab"][class~="${H.dockkit}tabActive"] {
        color: var(--sd-ink); font-weight: 700; box-shadow: inset 0 -2px 0 var(--sd-accent);
      }
      body[data-inkhouse-design] [class~="${H.dockkit}iconButton"] { border-radius: 2px; color: var(--sd-muted); }
      body[data-inkhouse-design] [class~="${H.dockkit}iconButton"]:hover { background: var(--sd-raised); color: var(--sd-ink); }
      body[data-inkhouse-design] [class~="${H.rightbarExpand}button"] {
        border-radius: 2px; box-shadow: inset 0 0 0 1px var(--sd-line2);
      }
      /* 开始页：工具胶囊改成票根卡片 */
      body[data-inkhouse-design] [class~="${H.guide}guide"] { --dsl-guide-entry-radius: 4px; gap: 8px; padding: 12px 16px; }
      body[data-inkhouse-design] [class~="${H.guide}hero"] {
        margin-bottom: 6px; color: color-mix(in srgb, var(--sd-ink) 16%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.guide}entry"],
      body[data-inkhouse-design] [class~="${H.guide}entryCell"],
      body[data-inkhouse-design] [class~="${H.guide}moreAnchor"] { width: 100%; max-width: 100%; }
      body[data-inkhouse-design] [class~="${H.guide}entry"] {
        min-height: 44px; padding: 8px 12px; gap: 10px;
        border: 1px solid var(--sd-line2); border-radius: 4px; background: var(--sd-surface);
        box-shadow: 2px 2px 0 color-mix(in srgb, var(--sd-ink) 10%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.guide}entry"]:hover {
        background: var(--sd-raised); border-color: var(--sd-ink);
        box-shadow: inset 2px 0 0 var(--sd-accent), 2px 2px 0 color-mix(in srgb, var(--sd-ink) 14%, transparent);
      }
      body[data-inkhouse-design] [class~="${H.guide}entryIcon"] { width: 22px; height: 22px; color: var(--sd-accent); }
      body[data-inkhouse-design] [class~="${H.guide}entryTitle"] {
        font-family: var(--sd-mono); font-size: 12.5px; line-height: 1.5; font-weight: 600;
        letter-spacing: .02em; color: var(--sd-ink);
      }
      body[data-inkhouse-design] [class~="${H.guide}entryDescription"] {
        font-family: var(--sd-mono); font-size: 10px; line-height: 1.5; letter-spacing: .02em; color: var(--sd-faint);
      }

    `

    // Windows 标题栏的「应用 / 编辑」两个按钮由 Electron preload 画在 open shadow root 里，
    // 页面 CSS 选不到。这里把同样的印刷目录语言注入它自己的 shadow root；颜色/字体走
    // 从 body 继承进去的 --sd-* 变量，所以孔版与夜印都会自动跟随。
    const WINDOWS_MENU_CSS = `
      :host { font-family: var(--sd-mono, ui-monospace, SFMono-Regular, Consolas, monospace); }
      [role="menubar"] { gap: 2px; align-items: center; height: 28px; }
      button {
        height: 22px; padding: 0 8px;
        border: 1px solid transparent; border-radius: 2px;
        background: transparent; color: var(--sd-muted, #6B6252);
        font-family: var(--sd-mono, ui-monospace, SFMono-Regular, Consolas, monospace);
        font-size: 11.5px; font-weight: 600; line-height: 1;
        letter-spacing: .06em; text-transform: uppercase;
        box-shadow: none;
      }
      button:hover {
        background: var(--sd-raised); color: var(--sd-ink);
        border-color: var(--sd-line2); box-shadow: 1px 1px 0 var(--sd-ink);
      }
      button[aria-expanded="true"] {
        background: var(--sd-raised); color: var(--sd-ink);
        border-color: var(--sd-accent); box-shadow: 1px 1px 0 var(--sd-ink);
      }
      button:focus-visible { outline: 2px solid var(--sd-accent); outline-offset: -2px; }
      :host-context(html[data-input-modality="pointer"]) button:focus-visible { outline-color: transparent; }
    `

    // ================= 鲸鱼娘 =================
    const WHALE_CSS = `
      .sw-pet { position: absolute; right: ${RIGHT}px; bottom: ${BOTTOM}px;
        display: flex; flex-direction: column; align-items: flex-end;
        pointer-events: none; z-index: 30; }
      .sw-pet-btn { pointer-events: auto; cursor: pointer; border: none; background: transparent;
        padding: 0; line-height: 0; display: block; }
      .sw-pet-btn img { display: block; user-select: none; -webkit-user-drag: none; }
      .sw-pet[data-state="resting"] img { animation: sw-rest 4s ease-in-out infinite; }
      .sw-pet[data-state="typing"] img { animation: sw-type .45s ease-in-out infinite; }
      .sw-pet[data-state="thinking"] img { animation: sw-think 1.5s ease-in-out infinite; }
      .sw-pet[data-state="done"] img { animation: sw-done .9s ease-in-out; }
      .sw-pet[data-bounce="true"] img { animation: sw-bounce .45s ease-out !important; }
      @keyframes sw-rest { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
      @keyframes sw-type { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
      @keyframes sw-think { 0%,100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-2px) rotate(2deg); } }
      @keyframes sw-done { 0% { transform: translateY(0) scale(1); } 30% { transform: translateY(-12px) scale(1.06); } 60% { transform: translateY(0) scale(1); } 80% { transform: translateY(-4px); } 100% { transform: translateY(0); } }
      @keyframes sw-bounce { 0% { transform: translateY(0); } 40% { transform: translateY(-11px); } 70% { transform: translateY(2px); } 100% { transform: translateY(0); } }
      .sw-badge { position: absolute; right: 2px; top: -12px; font-size: 12px; font-weight: 700;
        color: var(--dsw-alias-label-primary, #17140F); background: var(--dsw-alias-bg-overlay, #fff);
        border: 1px solid var(--dsw-alias-label-primary, #17140F); border-radius: 9px; padding: 0 6px; line-height: 17px; }

      .sw-talk-row { display: flex; justify-content: flex-end; align-items: flex-end;
        box-sizing: border-box;
        width: min(calc(100% - 2 * var(--dsh-composer-side-clearance, 16px)), var(--dsh-composer-card-max-width, 760px));
        margin: 0 auto; padding-right: 120px; pointer-events: none; }
      .sw-bubble { pointer-events: auto; position: relative;
        width: 188px; box-sizing: border-box; padding: 11px 14px 12px; border-radius: 20px;
        background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F);
        box-shadow: 0 12px 28px rgba(0,0,0,.18); color: var(--dsw-alias-label-primary, #17140F); font-size: 12px;
        animation: sw-bubble-in .18s ease-out; }
      .sw-bubble::before { content: ''; position: absolute; right: -11px; bottom: 23px; width: 13px; height: 13px;
        border-radius: 50%; background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F); }
      .sw-bubble::after { content: ''; position: absolute; right: -24px; bottom: 16px; width: 8px; height: 8px;
        border-radius: 50%; background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F); }
      @keyframes sw-bubble-in { from { opacity: 0; transform: translateY(5px) scale(.96); } to { opacity: 1; transform: none; } }
      .sw-bub-title { font-size: 12px; color: var(--dsw-alias-label-secondary, #6B6252); font-weight: 600; text-align: center; }
      .sw-bub-balance { font-size: 23px; font-weight: 700; text-align: center; line-height: 1.35;
        font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #17140F); }
      .sw-bub-line { display: flex; align-items: baseline; justify-content: space-between; margin-top: 3px; }
      .sw-bub-line span { color: var(--dsw-alias-label-secondary, #6B6252); }
      .sw-bub-line b { font-weight: 600; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #17140F); }
      .sw-bub-tier { display: flex; align-items: center; justify-content: space-between; margin-top: 7px;
        padding-top: 7px; border-top: 1px dashed rgba(128,128,128,.35); }
      .sw-tier-tag { font-size: 11px; font-weight: 700; padding: 0 7px; border-radius: 8px; line-height: 17px; }
      .sw-tier-tag.peak { color: #b91c1c; background: rgba(239,68,68,.12); }
      .sw-tier-tag.valley { color: #15803d; background: rgba(34,197,94,.14); }
      .sw-bub-time { font-weight: 700; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #17140F); font-size: 13px; }
      .sw-quip { pointer-events: none; position: relative;
        max-width: 186px; box-sizing: border-box; padding: 9px 12px; border-radius: 16px;
        background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F);
        color: var(--dsw-alias-label-primary, #17140F); font-size: 12px; line-height: 1.55;
        box-shadow: 0 10px 24px rgba(0,0,0,.16); animation: sw-bubble-in .18s ease-out; }
      .sw-quip::before { content: ''; position: absolute; right: -11px; bottom: 20px; width: 11px; height: 11px;
        border-radius: 50%; background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F); }
      .sw-quip::after { content: ''; position: absolute; right: -23px; bottom: 14px; width: 7px; height: 7px;
        border-radius: 50%; background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F); }
    `

    function WhaleGirl({ state }) {
      return h('img', { src: WHALE_IMGS[state] || WHALE_IMGS.resting, width: SIZE, height: SIZE, alt: '', draggable: false })
    }

    function fmtMoney(v) {
      if (v == null || !isFinite(Number(v))) return '—'
      return '¥' + Number(v).toFixed(2)
    }

    function fmtClock(sec) {
      if (sec == null || !isFinite(sec) || sec < 0) return '--'
      const s = Math.floor(sec)
      const pad = (n) => String(n).padStart(2, '0')
      return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60)
    }

    function pickQuip(list) {
      if (!list.length) return ''
      const total = list.reduce((s, q) => s + (Number(q.weight) || 1), 0)
      let r = Math.random() * total
      for (const q of list) { r -= (Number(q.weight) || 1); if (r <= 0) return q.text }
      return list[list.length - 1].text
    }

    // 鲸鱼娘的气泡/吐槽由输入框上方的 dock 负责排版；Persona 只发布这小块状态。
    const petTalk = { value: { sid: null, quip: null, bubble: false, data: null, tick: 0 } }
    const petTalkListeners = new Set()
    function subscribePetTalk(fn) {
      petTalkListeners.add(fn)
      return () => { petTalkListeners.delete(fn) }
    }
    function getPetTalk() { return petTalk.value }
    function usePetTalk() { return React.useSyncExternalStore(subscribePetTalk, getPetTalk) }
    function publishPetTalk(patch) {
      const cur = petTalk.value
      const next = { ...cur, ...patch }
      if (next.sid === cur.sid && next.quip === cur.quip && next.bubble === cur.bubble && next.data === cur.data && next.tick === cur.tick) return
      petTalk.value = next
      for (const fn of [...petTalkListeners]) fn()
    }
    function releasePetTalk(sid) {
      if (petTalk.value.sid !== sid) return
      petTalk.value = { sid: null, quip: null, bubble: false, data: null, tick: 0 }
      for (const fn of [...petTalkListeners]) fn()
    }

    function Persona(props) {
      const { useInput, useSession } = props
      const input = typeof useInput === 'function' ? useInput(s => s) : undefined
      const running = typeof useSession === 'function' ? (useSession(s => s && s.running) || false) : false
      const draft = (input && input.draft) || ''
      const sid = props.sessionId || null

      const [typing, setTyping] = React.useState(false)
      const [done, setDone] = React.useState(false)
      const [bounce, setBounce] = React.useState(false)
      const [bubble, setBubble] = React.useState(false)
      const [quip, setQuip] = React.useState(null)
      const [data, setData] = React.useState(null)
      const [settings, setSettings] = React.useState(false)
      const [draftQuip, setDraftQuip] = React.useState('')
      const [saveMsg, setSaveMsg] = React.useState('')
      const [tick, setTick] = React.useState(0)

      const prevDraft = React.useRef(draft)
      const prevRunning = React.useRef(running)
      const lastActivity = React.useRef(Date.now())
      const quipIdx = React.useRef(0)
      const quipTimer = React.useRef(0)

      const load = React.useCallback((refresh) => {
        fetch('/inkhouse/billing.json' + (refresh ? '?refresh=1' : ''))
          .then(r => r.json()).then(d => setData(d)).catch(() => {})
      }, [])
      React.useEffect(() => {
        load(false)
        const id = setInterval(() => load(false), 60000)
        const t = setInterval(() => setTick(x => x + 1), 30000)
        return () => { clearInterval(id); clearInterval(t) }
      }, [load])

      React.useEffect(() => {
        publishPetTalk({ sid, quip, bubble, data, tick })
      }, [sid, quip, bubble, data, tick])
      React.useEffect(() => () => releasePetTalk(sid), [sid])

      React.useEffect(() => { lastActivity.current = Date.now(); setQuip(null) }, [draft, running])

      React.useEffect(() => {
        if (draft === prevDraft.current) return
        prevDraft.current = draft
        setTyping(true)
        const t = setTimeout(() => setTyping(false), 700)
        return () => clearTimeout(t)
      }, [draft])

      React.useEffect(() => {
        if (running === prevRunning.current) return
        const was = prevRunning.current
        prevRunning.current = running
        if (was && !running) {
          setDone(true)
          const t = setTimeout(() => setDone(false), 4000)
          return () => clearTimeout(t)
        }
      }, [running])

      const pool = React.useMemo(
        () => QUIPS.concat((data && Array.isArray(data.quips) ? data.quips : []).map(text => ({ text, weight: 2 }))),
        [data],
      )

      React.useEffect(() => {
        const id = setInterval(() => {
          if (bubble || quip) return
          if (Date.now() - lastActivity.current < IDLE_MS) return
          const line = pickQuip(pool)
          quipIdx.current += 1
          lastActivity.current = Date.now()
          setQuip(line)
          clearTimeout(quipTimer.current)
          quipTimer.current = setTimeout(() => setQuip(null), QUIP_MS)
        }, CHECK_MS)
        return () => { clearInterval(id); clearTimeout(quipTimer.current) }
      }, [bubble, quip, pool])

      const onClick = () => {
        lastActivity.current = Date.now()
        setQuip(null)
        setSettings(false)
        setBounce(true)
        if (!bubble) load(true)
        setBubble(b => !b)
        setTimeout(() => setBounce(false), 460)
      }

      const addQuip = () => {
        const text = draftQuip.trim()
        if (!text) return
        fetch('/inkhouse/quips', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        }).then(r => r.json()).then(res => {
          if (res && res.ok) {
            setDraftQuip('')
            setSaveMsg('已加入')
            load(true)
          } else setSaveMsg('失败：' + ((res && res.error) || '未知'))
        }).catch(() => setSaveMsg('失败：网络'))
      }

      const state = done ? 'done' : running ? 'thinking' : typing ? 'typing' : 'resting'

      return h('div', { className: 'sw-pet', 'data-state': state, 'data-bounce': bounce ? 'true' : 'false' },
        h('style', null, WHALE_CSS),
        h('button', { type: 'button', className: 'sw-pet-btn', onClick, 'aria-label': '伙伴' },
          h(WhaleGirl, { state }),
          null,
          state === 'done' ? h('span', { className: 'sw-badge' }, '✓') : null,
        ),
      )
    }

    // 输入框上方的 dock：用普通文档流占位，对话正文不必再被浮层压住。
    function PetTalkDock(props) {
      const talk = usePetTalk()
      const sid = (props && props.sessionId) || null
      if (talk.sid !== sid) return null
      if (talk.bubble) {
        const data = talk.data
        const ok = !!(data && data.ok)
        const balance = ok ? data.totalBalance : null
        const tier = data ? data.tier : null
        const countdown = data && data.nextChangeAt ? fmtClock(data.nextChangeAt - Date.now() / 1000) : null
        const turnUsed = data && data.lastTurn && data.lastTurn.cost != null ? data.lastTurn.cost : null
        const todayUsed = data && data.todayUsage != null ? data.todayUsage : null
        return h('div', { className: 'sw-talk-row' },
          h('div', { className: 'sw-bubble' },
            h('div', { className: 'sw-bub-title' }, 'DeepSeek 余额'),
            h('div', { className: 'sw-bub-balance' }, ok ? fmtMoney(balance) : (data && data.error ? '—' : '…')),
            h('div', { className: 'sw-bub-line' }, h('span', null, '今日已用'), h('b', null, fmtMoney(todayUsed))),
            h('div', { className: 'sw-bub-line' }, h('span', null, '本轮'), h('b', null, fmtMoney(turnUsed))),
            h('div', { className: 'sw-bub-tier' },
              h('span', { className: 'sw-tier-tag ' + (tier || 'valley') }, tier === 'peak' ? '峰' : '谷'),
              h('span', { className: 'sw-bub-time' }, countdown || '--'),
            ),
          ),
        )
      }
      if (talk.quip) return h('div', { className: 'sw-talk-row' }, h('div', { className: 'sw-quip' }, talk.quip))
      return null
    }

    const SETTINGS_CSS = `
      .sw-gearbtn { position: absolute; right: -30px; bottom: 46px; pointer-events: auto; z-index: 31;
        width: 26px; height: 26px; border-radius: 50%; border: 1px solid var(--dsw-alias-label-secondary, #6B6252);
        background: var(--dsw-alias-bg-overlay, #fff); color: var(--dsw-alias-label-primary, #17140F);
        cursor: pointer; font-size: 12px; display: flex; align-items: center; justify-content: center; opacity: .7; }
      .sw-gearbtn:hover { opacity: 1; border-color: var(--dsw-alias-label-primary, #17140F); }
      .sw-settings { pointer-events: auto; position: absolute; bottom: 100%; right: -2px; margin-bottom: 14px;
        width: 212px; box-sizing: border-box; padding: 11px 13px 12px; border-radius: 16px;
        background: var(--dsw-alias-bg-overlay, #fff); border: 2px solid var(--dsw-alias-label-primary, #17140F);
        box-shadow: 0 12px 28px rgba(0,0,0,.18); color: var(--dsw-alias-label-primary, #17140F);
        font-size: 12px; z-index: 32; }
      .sw-settings-title { font-size: 10.5px; color: var(--dsw-alias-label-secondary, #6B6252); font-weight: 600;
        letter-spacing: .04em; margin: 8px 0 5px; text-transform: uppercase; }
      .sw-settings-title:first-child { margin-top: 0; }
      .sw-theme-row { display: flex; gap: 6px; }
      .sw-theme-btn { flex: 1; border: 1px solid var(--dsw-alias-label-secondary, #6B6252);
        background: var(--dsw-alias-bg-overlay, #fff); color: var(--dsw-alias-label-primary, #17140F);
        font-size: 11px; font-weight: 600; border-radius: 7px; padding: 4px 0; cursor: pointer; }
      .sw-theme-btn:hover { border-color: var(--dsw-alias-label-primary, #17140F); }
      .sw-quip-input { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, #B4B4AA);
        border-radius: 8px; padding: 6px 8px; font-size: 12px; color: var(--dsw-alias-label-primary, #17140F);
        background: var(--dsw-alias-bg-overlay, #fff); outline: none; }
      .sw-quip-add { margin-top: 6px; width: 100%; border: none; border-radius: 8px; padding: 6px;
        background: var(--dsw-alias-label-primary, #17140F); color: var(--dsw-alias-bg-overlay, #fff);
        font-size: 12px; cursor: pointer; }
      .sw-quip-hint { margin-top: 4px; font-size: 10px; color: var(--dsw-alias-label-secondary, #6B6252); text-align: center; }
    `

    // ================= 插件页里的设置面板（plugins.bundle.config） =================
    const PAGE_CSS = `
      .su-root { display: flex; flex-direction: column; gap: 12px;
        color: var(--dsw-alias-label-primary, #17140F); font-size: 13px; }
      .su-block { display: flex; flex-direction: column; gap: 10px; box-sizing: border-box;
        padding: 14px 16px 15px; background: var(--dsw-alias-bg-base, #F4EFE4);
        border: 1.5px solid var(--dsw-alias-border-l2, #B5AA92);
        border-radius: var(--dsw-radius-panel, 10px); }
      .su-block-head { display: flex; align-items: baseline; justify-content: space-between;
        gap: 12px; flex-wrap: wrap; }
      .su-label { font-size: 11px; font-weight: 700; letter-spacing: .08em;
        text-transform: uppercase; color: var(--dsw-alias-label-secondary, #6B6252); }
      .su-note { font-size: 11px; color: var(--dsw-alias-label-secondary, #6B6252); }
      .su-note-accent { color: var(--dsw-alias-brand-primary, #E63A22); }
      .su-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .su-chip { border: 1.5px solid var(--dsw-alias-border-l2, #B5AA92);
        background: var(--dsw-alias-bg-overlay, #FFFDF8); color: inherit; border-radius: 6px;
        padding: 5px 14px; font-size: 12px; font-weight: 600; cursor: pointer;
        transition: border-color 120ms ease, box-shadow 120ms ease, color 120ms ease; }
      .su-chip:hover { border-color: var(--dsw-alias-label-primary, #17140F); }
      .su-chip[data-on="true"] { border-color: var(--dsw-alias-brand-primary, #E63A22);
        color: var(--dsw-alias-brand-primary, #E63A22);
        box-shadow: 2px 2px 0 var(--dsw-alias-brand-primary, #E63A22); }
      .su-quips { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column;
        gap: 6px; max-height: 264px; overflow-y: auto; }
      .su-quip { display: flex; align-items: center; gap: 8px; padding: 6px 10px; font-size: 12px;
        line-height: 1.55; border: 1px solid var(--dsw-alias-border-l1, #D8CFBB); border-radius: 6px;
        background: var(--dsw-alias-bg-overlay, #FFFDF8); }
      .su-quip-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .su-del { flex: none; border: none; background: transparent; color: var(--dsw-alias-label-secondary, #6B6252);
        font-size: 15px; line-height: 1; padding: 2px 4px; border-radius: 4px; cursor: pointer; }
      .su-del:hover { color: var(--dsw-alias-state-error-primary, #D92B1C); }
      .su-empty { font-size: 12px; color: var(--dsw-alias-label-secondary, #6B6252);
        padding: 8px 10px; border: 1px dashed var(--dsw-alias-border-l2, #B5AA92); border-radius: 6px; }
      .su-input { flex: 1; min-width: 180px; box-sizing: border-box; padding: 6px 10px; font-size: 12px;
        color: inherit; background: var(--dsw-alias-bg-overlay, #FFFDF8);
        border: 1.5px solid var(--dsw-alias-border-l2, #B5AA92); border-radius: 6px; outline: none; }
      .su-input:focus { border-color: var(--dsw-alias-brand-primary, #E63A22); }
      .su-add { flex: none; border: none; border-radius: 6px; padding: 7px 16px; font-size: 12px;
        font-weight: 600; cursor: pointer; background: var(--dsw-alias-label-primary, #17140F);
        color: var(--dsw-alias-bg-base, #F4EFE4); }
      .su-add:disabled { opacity: .55; cursor: default; }
    `

    function InkhouseSettings() {
      const [design, setDesign] = React.useState(null)
      const [quips, setQuips] = React.useState(null)
      const [draft, setDraft] = React.useState('')
      const [designMsg, setDesignMsg] = React.useState('')
      const [quipMsg, setQuipMsg] = React.useState('')
      const [pending, setPending] = React.useState(false)

      const designApi = () => (globalThis.__inkhouse && globalThis.__inkhouse.design) || null

      const load = React.useCallback(() => {
        fetch('/inkhouse/billing.json', { cache: 'no-store' }).then(r => r.json()).then((d) => {
          setDesign(d && typeof d.design === 'string' ? d.design : 'riso')
          setQuips(d && Array.isArray(d.quips) ? d.quips : [])
        }).catch(() => { setDesign('riso'); setQuips([]) })
      }, [])
      React.useEffect(() => { load() }, [load])

      const choose = (id, name) => {
        const api = designApi()
        if (!api) { setDesignMsg('主题服务未就绪，暂时无法切换'); return }
        if (id === 'default') api.disable()
        else api.choose(id)
        setDesign(id)
        setDesignMsg(id === 'default' ? '已切回默认外观' : '已切换为「' + name + '」，并记住这个选择')
      }

      const post = (payload) => fetch('/inkhouse/quips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then(r => r.json())

      const addQuip = () => {
        const text = draft.trim()
        if (!text || pending) return
        setPending(true)
        post({ text }).then((res) => {
          if (res && res.ok) {
            setDraft('')
            setQuips(Array.isArray(res.quips) ? res.quips : [])
            setQuipMsg('已加入吐槽库')
          } else setQuipMsg('失败：' + ((res && res.error) || '未知错误'))
        }).catch(() => setQuipMsg('失败：网络')).then(() => { setPending(false) })
      }

      const removeQuip = (text) => {
        if (pending) return
        setPending(true)
        post({ remove: text }).then((res) => {
          if (res && res.ok) {
            setQuips(Array.isArray(res.quips) ? res.quips : [])
            setQuipMsg('已删除')
          } else setQuipMsg('失败：' + ((res && res.error) || '未知错误'))
        }).catch(() => setQuipMsg('失败：网络')).then(() => { setPending(false) })
      }

      const api = designApi()
      const designs = api ? api.list() : DESIGNS.map(d => ({ id: d.id, name: d.name }))
      const list = quips || []

      return h('div', { className: 'su-root' },
        h('style', null, PAGE_CSS),
        h('div', { className: 'su-block' },
          h('div', { className: 'su-block-head' },
            h('span', { className: 'su-label' }, '界面设计'),
            h('span', { className: 'su-note' }, api ? '点一下立刻生效，并记在本机配置里' : '主题服务未就绪，暂时只能看不能切'),
          ),
          h('div', { className: 'su-row' },
            designs.map(d => h('button', {
              key: d.id, type: 'button', className: 'su-chip',
              'data-on': design === d.id ? 'true' : 'false',
              onClick: () => choose(d.id, d.name),
            }, d.name)),
            h('button', {
              type: 'button', className: 'su-chip',
              'data-on': design === 'default' ? 'true' : 'false',
              onClick: () => choose('default', '默认'),
            }, '默认'),
          ),
          designMsg ? h('div', { className: 'su-note su-note-accent' }, designMsg) : null,
        ),
        h('div', { className: 'su-block' },
          h('div', { className: 'su-block-head' },
            h('span', { className: 'su-label' }, '吐槽库'),
            h('span', { className: 'su-note' }, '自定义 ' + list.length + ' 条 · 内置 ' + QUIPS.length + ' 条'),
          ),
          list.length
            ? h('ul', { className: 'su-quips' }, list.map((q, i) => h('li', { key: q + '#' + i, className: 'su-quip' },
                h('span', { className: 'su-quip-text' }, q),
                h('button', {
                  type: 'button', className: 'su-del', title: '删除这条吐槽', 'aria-label': '删除：' + q,
                  onClick: () => removeQuip(q),
                }, '×'),
              )))
            : h('div', { className: 'su-empty' }, '还没有自定义吐槽，写一句加进去。'),
          h('div', { className: 'su-row' },
            h('input', {
              className: 'su-input',
              value: draft,
              maxLength: 200,
              placeholder: '加一句吐槽…（回车也能提交）',
              onChange: e => setDraft(e.target.value),
              onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); addQuip() } },
            }),
            h('button', { type: 'button', className: 'su-add', disabled: pending, onClick: addQuip }, pending ? '处理中…' : '加入'),
          ),
          quipMsg ? h('div', { className: 'su-note' }, quipMsg) : null,
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // 1) 平滑光标
        ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: 'inkhouse-caret', order: 0 }, CaretFx))
        // 2) 鲸鱼娘
        ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: 'inkhouse-persona', order: ORDER }, Persona))
        // 气泡放进输入框上方的 dock，用正常布局占位，不再浮在会话正文上
        ctx.slots.inject(TALK_SLOT, () => ctx.slots.register({
          name: TALK_SLOT,
          id: 'inkhouse-pet-talk',
          order: 110,
        }, PetTalkDock))
        // 3) 主题
        ctx.inject(['theme'], (scope) => {
          let off = null
          let current = null
          let windowsMenuStyle = null
          let windowsMenuHost = null
          const mountWindowsMenu = () => {
            try {
              if (current === null) return
              const host = document.querySelector('[data-windows-menu]')
              if (!host || !host.shadowRoot) return
              if (windowsMenuStyle && windowsMenuHost === host && windowsMenuStyle.isConnected) return
              if (windowsMenuStyle && windowsMenuStyle.parentNode) windowsMenuStyle.remove()
              windowsMenuStyle = null
              windowsMenuHost = null
              const style = document.createElement('style')
              style.id = 'inkhouse-windows-menu'
              style.textContent = WINDOWS_MENU_CSS
              host.shadowRoot.appendChild(style)
              windowsMenuStyle = style
              windowsMenuHost = host
            } catch (e) { /* ignore */ }
          }
          const windowsMenuObserver = new MutationObserver(() => { if (current !== null) mountWindowsMenu() })
          try { windowsMenuObserver.observe(document.body, { childList: true }) } catch (e) { /* ignore */ }
          const clear = () => {
            if (off) { try { off() } catch (e) { /* ignore */ } off = null }
            current = null
            document.body.removeAttribute('data-inkhouse-design')
            if (windowsMenuStyle) { try { windowsMenuStyle.remove() } catch (e) { /* ignore */ } windowsMenuStyle = null; windowsMenuHost = null }
          }
          const set = (id) => {
            const d = DESIGNS.find(x => x.id === id)
            if (!d) { clear(); return }
            clear()
            try { off = scope.theme.overrideTokens('inkhouse', d.pairs) } catch (e) { off = null }
            current = d.id
            document.body.setAttribute('data-inkhouse-design', d.id)
            mountWindowsMenu()
          }
          const persist = (id) => {
            try {
              fetch('/inkhouse/design', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ design: id }),
              }).catch(() => {})
            } catch (e) { /* ignore */ }
          }
          const choose = (id) => {
            if (id === 'default') { clear(); persist('default'); return }
            set(id)
            persist(id)
          }
          const shape = document.createElement('style')
          shape.id = 'inkhouse-overlay'
          shape.textContent = OVERLAY_CSS
          document.head.appendChild(shape)
          const settingsStyle = document.createElement('style')
          settingsStyle.id = 'inkhouse-settings'
          settingsStyle.textContent = SETTINGS_CSS
          document.head.appendChild(settingsStyle)

          set(DESIGNS[0].id)
          document.body.setAttribute('data-inkhouse-build', BUILD_TAG)
          seedLayoutWidths()

          // 窄屏（<768px）时 DSH 会把右侧栏整屏盖在主页面上；这里改为越过断点时收起右侧栏，保住主页面。
          // 用户自己在窄屏点「展开右侧栏」仍可打开（fullscreen），1.2 秒内不抢着关。
          const RIGHTBAR_NARROW = 768
          let lastRightbarUserToggle = 0
          const onRightbarClick = (event) => {
            try {
              const target = event.target
              if (target && target.closest && target.closest('[data-sidebar-right-expand], [data-sidebar-right-toggle]')) {
                lastRightbarUserToggle = Date.now()
              }
            } catch (e) { /* ignore */ }
          }
          document.addEventListener('click', onRightbarClick, true)
          const rightbarPanelSelector = '[class~="' + H.rightbar + 'panel"][data-sidebar-right-open]'
          const collapseNarrowRightbar = () => {
            try {
              if (!document.body.hasAttribute('data-inkhouse-design')) return
              if (window.innerWidth >= RIGHTBAR_NARROW) return
              if (Date.now() - lastRightbarUserToggle < 1200) return
              const panel = document.querySelector(rightbarPanelSelector)
              if (!panel) return
              const toggle = panel.querySelector('[data-sidebar-right-toggle]')
              if (toggle) toggle.click()
            } catch (e) { /* ignore */ }
          }
          let narrowTimer = 0
          const scheduleNarrowCollapse = () => { clearTimeout(narrowTimer); narrowTimer = setTimeout(collapseNarrowRightbar, 120) }
          const narrowQuery = window.matchMedia('(max-width: ' + (RIGHTBAR_NARROW - 1) + 'px)')
          const onNarrowChange = () => { if (narrowQuery.matches) scheduleNarrowCollapse() }
          if (typeof narrowQuery.addEventListener === 'function') narrowQuery.addEventListener('change', onNarrowChange)
          else if (typeof narrowQuery.addListener === 'function') narrowQuery.addListener(onNarrowChange)
          const narrowObserver = new MutationObserver((records) => {
            for (const record of records) {
              if (record.type === 'attributes') { scheduleNarrowCollapse(); return }
              for (const node of record.addedNodes || []) {
                if (node && node.nodeType === 1 && (node.matches?.('[class~="' + H.rightbar + 'panel"]') || node.querySelector?.('[class~="' + H.rightbar + 'panel"]'))) {
                  scheduleNarrowCollapse()
                  return
                }
              }
            }
          })
          narrowObserver.observe(document.body, { attributes: true, attributeFilter: ['data-sidebar-right-open'], subtree: true, childList: true })
          const narrowBootTimer = setTimeout(scheduleNarrowCollapse, 1500)
          try {
            fetch('/inkhouse/billing.json').then(r => r.json()).then((d) => {
              const id = d && d.design
              if (id === 'default') clear()
              else if (DESIGNS.some(x => x.id === id)) set(id)
            }).catch(() => {})
          } catch (e) { /* ignore */ }

          globalThis.__inkhouse = {
            design: {
              list: () => DESIGNS.map(d => ({ id: d.id, name: d.name })),
              get: () => current,
              set,
              choose,
              disable: () => { clear(); persist('default') },
            },
            audit: auditSelectors,
          }

          scope.effect(() => () => {
            clear()
            shape.remove()
            settingsStyle.remove()
            windowsMenuObserver.disconnect()
            if (windowsMenuStyle) { try { windowsMenuStyle.remove() } catch (e) { /* ignore */ } windowsMenuStyle = null }
            document.removeEventListener('click', onRightbarClick, true)
            if (typeof narrowQuery.removeEventListener === 'function') narrowQuery.removeEventListener('change', onNarrowChange)
            else if (typeof narrowQuery.removeListener === 'function') narrowQuery.removeListener(onNarrowChange)
            narrowObserver.disconnect()
            clearTimeout(narrowTimer)
            clearTimeout(narrowBootTimer)
            document.body.removeAttribute('data-inkhouse-build')
            if (globalThis.__inkhouse && globalThis.__inkhouse.design && globalThis.__inkhouse.design.set === set) delete globalThis.__inkhouse
          })
        })

        // 4) 插件页（左侧栏 → 插件 → 印社）里的设置面板：
        //    插件页为自己声明了 plugins.bundle.config（以包名为 key），注册进去即渲染在
        //    「描述」与「组件行」之间；不在 DOM 里猜容器。未打开插件页时注册只是挂起等待。
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-inkhouse',
        }, InkhouseSettings))
      },
    }
  },
})
