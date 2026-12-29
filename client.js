// dsh-pet-reminder 客户端壳：只负责 DSH 设置页插槽挂载、表单渲染和页面活动上报。
// 不接触 dsh-pet，不依赖宿主 DOM 结构与 CSS 类名，只调用本插件同源 API。

window.__ModuleLoader__.load({
  id: 'dsh-pet-reminder',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React
    const API = '/dsh-pet-reminder/api'

    const GITHUB_URL = 'https://github.com/Dawn-zZ/dsh-pet-reminder'

    // 只使用 DSH 实际定义在 body 上的 --dsw-alias-* 主题变量，保留明暗两套 color-scheme；
    // 头部图标、悬停提示、页签与表单焦点样式与家族插件保持同一套规则。
    const THEME_CSS = [
      '.dpr-root{color-scheme:light}',
      'body[data-ds-dark-theme] .dpr-root{color-scheme:dark}',
      '.dpr-icon-action{position:relative;display:inline-flex;flex:none}',
      '.dpr-icon-btn{width:32px;height:32px;display:grid;place-items:center;padding:0;border:1px solid var(--dsw-alias-border-l2,#dfe1e5);border-radius:9px;color:var(--dsw-alias-label-secondary,#646a73);background:var(--dsw-alias-bg-layer-1,#fff);text-decoration:none;cursor:pointer;box-sizing:border-box;transition:border-color 140ms ease,color 140ms ease,background-color 140ms ease}',
      '.dpr-icon-btn:hover:not(:disabled){border-color:#aeb3bb;color:var(--dsw-alias-label-primary,#1f2329);background:var(--dsw-alias-interactive-bg-hover,#f7f8fa)}',
      '.dpr-icon-btn:disabled{opacity:.5;cursor:default}',
      '.dpr-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4b7bec);outline-offset:2px}',
      '.dpr-icon-btn svg{display:block}',
      '.dpr-icon-tooltip{position:absolute;top:calc(100% + 8px);right:0;z-index:30;width:max-content;max-width:min(240px,80vw);padding:6px 9px;border:1px solid var(--dsw-alias-border-l2,#dfe1e5);border-radius:7px;color:var(--dsw-alias-label-primary,#1f2329);background:var(--dsw-alias-bg-layer-3,#fff);box-shadow:0 8px 24px rgb(31 35 41 / 14%);font-size:11px;line-height:16px;font-weight:500;white-space:nowrap;opacity:0;visibility:hidden;transform:translateY(-3px);pointer-events:none;transition:opacity 140ms ease,transform 140ms ease,visibility 140ms ease}',
      '.dpr-icon-action:hover .dpr-icon-tooltip,.dpr-icon-action:focus-within .dpr-icon-tooltip{opacity:1;visibility:visible;transform:translateY(0)}',
      '.dpr-tab:hover{background:var(--dsw-alias-interactive-bg-hover,#f7f8fa);color:var(--dsw-alias-label-primary,#1f2329)}',
      '.dpr-root input:not([type="checkbox"]),.dpr-root select,.dpr-root textarea{transition:border-color 140ms ease,box-shadow 140ms ease}',
      '.dpr-root input:not([type="checkbox"]):hover,.dpr-root select:hover,.dpr-root textarea:hover{border-color:#aeb3bb}',
      '.dpr-root input:not([type="checkbox"]):focus,.dpr-root select:focus,.dpr-root textarea:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4b7bec);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary,#4b7bec) 14%,transparent)}',
      '.dpr-root input[type="checkbox"]{accent-color:var(--dsw-alias-state-business-primary,#4b7bec)}',
      '.dpr-btn{transition:filter 140ms ease,opacity 140ms ease}',
      '.dpr-btn:hover:not(:disabled){filter:brightness(1.08)}',
      '.dpr-btn:disabled,.dpr-btn-ghost:disabled{opacity:.5;cursor:default}',
      '.dpr-btn-ghost{transition:border-color 140ms ease,background-color 140ms ease}',
      '.dpr-btn-ghost:hover:not(:disabled){border-color:#aeb3bb;background:var(--dsw-alias-interactive-bg-hover,#f7f8fa)}',
    ].join('\n')
    const textSecondary = 'var(--dsw-alias-label-secondary, #646a73)'
    const textTertiary = 'var(--dsw-alias-label-tertiary, #8f959e)'
    const borderL2 = '1px solid var(--dsw-alias-border-l2, #dfe1e5)'
    const boxBg = 'color-mix(in srgb, currentColor 2%, transparent)'

    /* 家族化设计语言：与大肥鱼人设设置页及主动聊天设置页共用头部、页签、卡片和控件样式。 */
    const css = {
      wrap: {
        display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0, width: '100%', maxWidth: 1080,
        minHeight: 'calc(100vh - 136px)', boxSizing: 'border-box',
        color: 'var(--dsw-alias-label-primary)', fontSize: 13, lineHeight: 1.5,
      },
      heroHeader: {
        display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 18px',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '16px',
        background: 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #4b7bec) 5%, transparent)',
        flexWrap: 'wrap', boxSizing: 'border-box',
      },
      heroBody: { flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' },
      heroTopRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px 12px', flexWrap: 'wrap', minWidth: 0 },
      heroTitleLine: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', minWidth: 0 },
      h1: { margin: 0, fontSize: '20px', fontWeight: 600, lineHeight: 1.4 },
      intro: { margin: 0, fontSize: '13px', lineHeight: 1.6, color: textTertiary },
      heroPill: {
        fontSize: '12px', fontWeight: 600, padding: '4px 12px', borderRadius: '999px',
        border: '1px solid var(--dsw-alias-state-success-primary, #389e0d)',
        color: 'var(--dsw-alias-state-success-primary, #389e0d)', whiteSpace: 'nowrap',
      },
      heroPillOff: {
        fontSize: '12px', fontWeight: 600, padding: '4px 12px', borderRadius: '999px',
        border: '1px solid var(--dsw-alias-state-warning-primary, #d48806)',
        color: 'var(--dsw-alias-state-warning-primary, #d48806)', whiteSpace: 'nowrap',
      },
      familyActions: { display: 'flex', alignItems: 'center', gap: '8px', flex: 'none' },
      sub: { color: textTertiary, fontSize: 12, lineHeight: 1.5, margin: 0 },
      card: {
        display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px 18px',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '14px',
        background: 'color-mix(in srgb, currentColor 2%, transparent)', minWidth: 0, boxSizing: 'border-box',
      },
      cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 12px', minWidth: 0, flexWrap: 'wrap' },
      h2: { fontSize: 15, fontWeight: 600, lineHeight: 1.4, margin: 0 },
      tabs: {
        display: 'flex', alignItems: 'center', gap: '4px',
        borderBottom: '1px solid var(--dsw-alias-border-l2, #dfe1e5)', margin: '2px 0 0',
      },
      tab: {
        padding: '9px 18px', border: 'none', borderBottom: '2px solid transparent', background: 'transparent',
        color: textTertiary, fontSize: '13.5px', fontWeight: 500, cursor: 'pointer', marginBottom: '-1px', borderRadius: '6px 6px 0 0',
      },
      tabActive: {
        color: 'var(--dsw-alias-state-business-primary, #4b7bec)',
        borderBottom: '2px solid var(--dsw-alias-state-business-primary, #4b7bec)', fontWeight: 600,
      },
      tabPane: { display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0, width: '100%' },
      // 两栏在窄容器下自动堆成单列；单列门槛留够宽度，保证右侧的统计三格不被挤扁。
      twoCol: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 384px), 1fr))', gap: 16, alignItems: 'start' },
      statGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))', gap: 8, marginBottom: 0 },
      stat: {
        display: 'flex', flexDirection: 'column', gap: 2, padding: '10px 12px', borderRadius: '10px',
        border: borderL2, background: boxBg, minWidth: 0,
      },
      statNum: { fontSize: 24, fontWeight: 600, lineHeight: 1.3, letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'normal', overflowWrap: 'anywhere' },
      statLabel: { fontSize: 12, color: textTertiary, lineHeight: 1.4 },
      divider: { borderTop: borderL2, marginTop: 0, paddingTop: 12 },
      subhead: { fontSize: 14, fontWeight: 600, lineHeight: 1.4, margin: '0 0 10px' },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px 16px', minWidth: 0 },
      full: { gridColumn: '1 / -1' },
      field: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
      fieldLabel: { fontSize: 12, color: textSecondary, lineHeight: 1.4 },
      checkLabel: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, lineHeight: 1.5, minHeight: 30 },
      hint: { fontSize: 11, color: textTertiary, margin: 0, lineHeight: 1.5 },
      input: {
        boxSizing: 'border-box', width: '100%', maxWidth: '100%', padding: '6px 10px', borderRadius: 8,
        border: borderL2, background: 'transparent', color: 'inherit', fontSize: 13, fontFamily: 'inherit',
      },
      area: {
        display: 'block', boxSizing: 'border-box', width: '100%', maxWidth: '100%', padding: '8px 10px',
        borderRadius: 8, border: borderL2, background: 'transparent', color: 'inherit', fontSize: 13,
        lineHeight: 1.6, minHeight: 88, fontFamily: 'inherit', resize: 'vertical',
      },
      readonly: {
        boxSizing: 'border-box', width: '100%', padding: '6px 10px', borderRadius: 8,
        border: borderL2, background: boxBg, color: 'inherit', fontSize: 13,
      },
      btn: {
        padding: '6px 12px', borderRadius: 8, border: borderL2, background: 'transparent',
        color: 'inherit', cursor: 'pointer', fontSize: 13,
      },
      primary: {
        padding: '7px 20px', borderRadius: 9, border: '1px solid var(--dsw-alias-state-business-primary, #247bbf)',
        background: 'var(--dsw-alias-state-business-primary, #247bbf)', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600,
      },
      ok: { color: 'var(--dsw-alias-state-success-primary, #389e0d)' },
      bad: { color: 'var(--dsw-alias-state-error-primary, #d4380d)' },
      warn: { color: 'var(--dsw-alias-state-warning-primary, #d48806)' },
      mono: { fontFamily: 'ui-monospace, monospace', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 },
      logBox: {
        maxHeight: 260, overflowY: 'auto', border: borderL2, borderRadius: 10, padding: '8px 10px',
        background: boxBg, fontFamily: 'ui-monospace, monospace', fontSize: 12, lineHeight: 1.7,
      },
      logRow: { display: 'flex', gap: 8, borderBottom: borderL2, padding: '3px 0' },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
      td: { padding: '5px 8px', borderBottom: borderL2 },
      th: { padding: '5px 8px', borderBottom: borderL2, textAlign: 'left', color: textSecondary, fontWeight: 600 },
      kv: { display: 'grid', gridTemplateColumns: '86px minmax(0, 1fr)', rowGap: 10, columnGap: 14, alignItems: 'baseline' },
      kvKey: { color: textSecondary, fontSize: 12 },
      reportBox: { marginTop: 0, border: borderL2, borderRadius: 10, padding: '10px 12px', background: boxBg },
      saveBar: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
    }
    const ICON_REFRESH = ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6']
    const ICON_RELOAD = ['M20 11a8 8 0 1 0-2.3 6.1', 'M20 4v7h-7', 'M12 8v5l3 2']
    const ICON_GITHUB = ['M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21']

    function Glyph(paths) {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      }, paths.map((d, i) => h('path', { key: i, d })))
    }

    async function api(path, options) {
      const res = await fetch(API + path, { credentials: 'same-origin', ...options, headers: { 'content-type': 'application/json', ...(options?.headers ?? {}) } })
      const body = await res.json().catch(() => ({ ok: false, reason: 'bad-response' }))
      if (!res.ok || body.ok === false) throw new Error(body.reason || `HTTP ${res.status}`)
      return body
    }

    // 内部配置首项为 T0 的 0，设置页只显示其后的逐级延迟，且各级独立输入。
    const fmtDelays = (list) => (list ?? []).slice(1).map(String)
    const parseIntervals = (text) => String(text).split(/[\n,，;；]+/).map((s) => s.trim()).filter(Boolean).map((line) => {
      const m = /^(\d{1,2}:\d{2})\s*[-~—至]\s*(\d{1,2}:\d{2})$/.exec(line)
      return m ? { start: m[1].padStart(5, '0'), end: m[2].padStart(5, '0') } : { start: line, end: line }
    })
    const fmtIntervals = (list) => (list ?? []).map((i) => `${i.start}-${i.end}`).join('\n')
    const fmtCountdown = (ms) => {
      const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000))
      const hh = Math.floor(total / 3600)
      const m = Math.floor((total % 3600) / 60)
      const s = total % 60
      return hh > 0 ? `${hh}小时${String(m).padStart(2, '0')}分${String(s).padStart(2, '0')}秒` : `${m}分${String(s).padStart(2, '0')}秒`
    }
    const fmtClock = (ts) => {
      const d = new Date(ts)
      return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
    }
    const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/
    const surfaceLabel = { auto: '自动', web: '网页', desktop: '桌面' }
    const waterStateLabel = { IDLE: '等待下次提醒', ACTIVE: '正在提醒你喝水', HIDDEN: '躲开中，稍后回来' }
    const sitStateLabel = { ACCUMULATING: '正常计时中', ROUND: '正在提醒起身', HIDDEN: '躲开中', RETURNING: '正在回到原位', LIGHT: '轻量提醒阶段' }

    function draftFrom(c) {
      return {
        petId: c.pet.id,
        surface: c.pet.surface,
        waterEnabled: c.water.enabled,
        waterInterval: String(c.water.intervalMin),
        waterGoal: String(c.water.goalCups ?? 8),
        waterDelays: fmtDelays(c.water.stageDelaysMin),
        sittingEnabled: c.sitting.enabled,
        sittingThreshold: String(c.sitting.thresholdMin),
        sittingDelays: fmtDelays(c.sitting.stageDelaysMin),
        workday: fmtIntervals(c.schedule.workday),
        weekendEnabled: c.schedule.weekendEnabled,
        weekend: fmtIntervals(c.schedule.weekend),
        hideDuration: String(c.hideDurationMin),
        idleThreshold: String(c.idleThresholdMin),
        statsEnabled: c.statsEnabled,
      }
    }

    function configFrom(d) {
      return {
        pet: { id: d.petId.trim(), surface: d.surface },
        water: { enabled: !!d.waterEnabled, intervalMin: Number(d.waterInterval), goalCups: Number(d.waterGoal), stageDelaysMin: d.waterDelays.map(Number) },
        sitting: { enabled: !!d.sittingEnabled, thresholdMin: Number(d.sittingThreshold), stageDelaysMin: d.sittingDelays.map(Number) },
        schedule: { workday: parseIntervals(d.workday), weekendEnabled: !!d.weekendEnabled, weekend: parseIntervals(d.weekend) },
        hideDurationMin: Number(d.hideDuration),
        idleThresholdMin: Number(d.idleThreshold),
        statsEnabled: !!d.statsEnabled,
      }
    }

    function validateDraft(d) {
      const inRange = (text, min, max, integer, label) => {
        const n = Number(text)
        if (text === '' || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
          return `${label}请填 ${min} 到 ${max} 之间${integer ? '的整数' : ''}`
        }
        return ''
      }
      const checks = [
        !d.petId.trim() || d.petId.trim().length > 32 ? '宠物 ID 不能为空，最多 32 个字符' : '',
        inRange(d.waterInterval, 1, 1440, true, '喝水间隔'),
        inRange(d.waterGoal, 1, 20, true, '每日喝水目标'),
        inRange(d.sittingThreshold, 1, 1440, true, '久坐阈值'),
        inRange(d.hideDuration, 0.1, 120, false, '躲开时长'),
        inRange(d.idleThreshold, 1, 240, true, '空闲挂起阈值'),
      ]
      const checkDelays = (list, label) => {
        if (!Array.isArray(list) || list.length === 0) return `${label}未填写`
        const nums = list.map(Number)
        if (nums.some((n) => !Number.isFinite(n) || n <= 0 || n > 1440) || !nums.every((n, i) => i === 0 || n > nums[i - 1])) {
          return `${label}每项需大于 0 且不超过 1440 分钟，并逐级递增`
        }
        return ''
      }
      checks.push(checkDelays(d.waterDelays, '喝水阶梯延迟'))
      checks.push(checkDelays(d.sittingDelays, '久坐阶梯延迟'))
      const checkIntervals = (text, label, required) => {
        const lines = String(text).split(/[\n,，;；]+/).map((s) => s.trim()).filter(Boolean)
        if (required && lines.length === 0) return `${label}至少填一个生效区间`
        for (const line of lines) {
          const m = /^([01]\d|2[0-3]):([0-5]\d)\s*[-~—至]\s*([01]\d|2[0-3]):([0-5]\d)$/.exec(line)
          if (!m || m[1] + m[2] === m[3] + m[4]) return `${label}格式应为 09:00-18:00，且开始不等于结束`
        }
        return ''
      }
      checks.push(checkIntervals(d.workday, '工作日', false))
      checks.push(checkIntervals(d.weekend, '周末', !!d.weekendEnabled))
      return checks.filter(Boolean).join('；')
    }

    const Check = ({ checked, onChange, children }) =>
      h('label', { style: css.checkLabel }, h('input', { type: 'checkbox', checked: !!checked, onChange: (e) => onChange(e.target.checked) }), h('span', null, children))

    const Num = ({ value, onChange, min, max, step = 1 }) =>
      h('input', { type: 'number', min, max, step, value, style: css.input, onChange: (e) => onChange(e.target.value) })

    const Field = ({ label, hint, children, full }) =>
      h('div', { style: { ...css.field, ...(full ? css.full : {}) } },
        h('div', { style: css.fieldLabel }, label),
        children,
        hint ? h('div', { style: css.hint }, hint) : null,
      )

    const KV = ({ label, children }) =>
      h('div', { style: { display: 'contents' } }, h('div', { style: css.kvKey }, label), h('div', { style: { minWidth: 0, overflowWrap: 'anywhere' } }, children))

    function renderReport(r, rt) {
      const ifaces = Object.entries(r.interfaces ?? {})
      const badIfaces = ifaces.filter(([, v]) => !v.ok)
      const actions = Object.entries(r.actions ?? {})
      const badActions = actions.filter(([, v]) => !v.chosen)
      const sig = r.signalsStatus ?? {}
      const badSignals = Object.entries(sig).filter(([, v]) => v === 'unavailable' || String(v).startsWith('尚未') || String(v).startsWith('未收到'))
      const menuOk = r.menu && Array.isArray(r.menu.registered) && JSON.stringify(r.menu.registered) === JSON.stringify(r.menu.expected)
      const problems = badIfaces.length + badActions.length + badSignals.length + (menuOk ? 0 : 1)
      const reasonLabels = rt.reasonLabels ?? {}
      const impact = rt.impacts ?? {}
      const lines = [
        `桌宠接口：${ifaces.length - badIfaces.length}/${ifaces.length} 正常`,
        `提醒动作：${actions.length - badActions.length}/${actions.length} 可用`,
        `右键菜单：${menuOk ? `已同步（${r.menu.registered.length} 项）` : '未同步，可再试一次'}`,
        `系统信号：${Object.keys(sig).length - badSignals.length}/${Object.keys(sig).length} 正常`,
      ]
      for (const [k, v] of badIfaces) {
        const reason = reasonLabels[v.reason] ?? v.reason ?? '未知'
        lines.push(`接口不可用：${k}（${reason}）${impact[k] ? `，影响：${impact[k]}` : ''}`)
      }
      if (badActions.length) lines.push(`动作不可用：${badActions.map(([k]) => k).join('、')}`)
      for (const [k, v] of badSignals) lines.push(`信号异常：${k}（${v}）`)
      return h('div', { style: css.reportBox },
        h('div', { style: { fontWeight: 600, marginBottom: 4, ...(problems ? css.bad : css.ok) } },
          problems ? `体检发现 ${problems} 项问题` : '体检通过，一切正常'),
        ...lines.map((line, i) => h('div', { key: i, style: css.sub }, line)),
        h('details', { style: { marginTop: 8 } },
          h('summary', { style: { ...css.sub, cursor: 'pointer' } }, '查看技术详情'),
          h('pre', { style: { ...css.mono, marginTop: 6 } }, JSON.stringify(r, null, 2)),
        ),
      )
    }

    function SettingsSection() {
      const [data, setData] = useState(null)
      const [draft, setDraft] = useState(null)
      const [error, setError] = useState('')
      const [msg, setMsg] = useState(null)
      const [busy, setBusy] = useState(false)
      const [report, setReport] = useState(null)
      const [clock, setClock] = useState(() => Date.now())
      const [tab, setTab] = useState('overview')
      const [reloadBusy, setReloadBusy] = useState(false)

      useEffect(() => {
        const timer = setInterval(() => setClock(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [])

      const load = useCallback(async (resetDraft) => {
        try {
          const s = await api('/state')
          setData(s)
          if (resetDraft) setDraft(draftFrom(s.config))
          setError('')
        } catch (e) {
          setError(`读取失败：${e.message}`)
        }
      }, [])

      useEffect(() => {
        load(true)
        const timer = setInterval(() => load(false), 5000)
        return () => clearInterval(timer)
      }, [load])

      const reloadPlugin = useCallback(() => {
        if (reloadBusy) return
        setReloadBusy(true)
        setMsg(null)
        api('/reload', { method: 'POST', body: '{}' })
          .then(() => {
            setMsg({ ok: true, text: '已重载，正在同步设置。' })
            return new Promise((resolve) => setTimeout(resolve, 1200))
          })
          .then(() => load(true))
          .catch((e) => setMsg({ ok: false, text: `重载失败：${e.message}` }))
          .finally(() => setReloadBusy(false))
      }, [reloadBusy, load])

      const set = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }))
      const setDelay = (key, idx) => (value) => setDraft((d) => {
        const next = [...d[key]]
        next[idx] = value
        return { ...d, [key]: next }
      })

      async function save() {
        const invalid = validateDraft(draft)
        if (invalid) {
          setMsg({ ok: false, text: `请检查输入：${invalid}` })
          return
        }
        setBusy(true)
        setMsg(null)
        try {
          const s = await api('/config', { method: 'POST', body: JSON.stringify(configFrom(draft)) })
          setData(s)
          setDraft(draftFrom(s.config))
          setMsg({ ok: true, text: s.warnings?.length ? `已保存，但有警告：${s.warnings.join('；')}` : '已保存，并从现在起重新计时。' })
        } catch (e) {
          setMsg({ ok: false, text: `保存失败：${e.message}` })
        } finally {
          setBusy(false)
        }
      }

      async function clearStats() {
        setBusy(true)
        try {
          setData(await api('/stats/clear', { method: 'POST', body: '{}' }))
          setMsg({ ok: true, text: '今日统计已清空。' })
        } catch (e) {
          setMsg({ ok: false, text: `清空失败：${e.message}` })
        } finally {
          setBusy(false)
        }
      }

      async function selfcheck() {
        setBusy(true)
        setReport(null)
        try {
          const r = await api('/selfcheck', { method: 'POST', body: '{}' })
          setReport(r.report)
          await load(false)
        } catch (e) {
          setMsg({ ok: false, text: `体检失败：${e.message}` })
        } finally {
          setBusy(false)
        }
      }

      if (error && !data) return h('div', { className: 'dpr-root', style: css.wrap }, h('style', null, THEME_CSS), h('div', { style: css.bad }, error))
      if (!data || !draft) return h('div', { className: 'dpr-root', style: css.wrap }, h('style', null, THEME_CSS),
        h('p', { style: { font: 'inherit', fontSize: '12px', lineHeight: 1.6, color: 'var(--dsw-alias-label-tertiary, #8f959e)', margin: 0 } }, '正在读取配置…'))

      const rt = data.runtime
      const cap = rt.capabilities ?? {}
      const gate = rt.gate ?? {}
      const stats = data.stats
      const goal = data.config.water.goalCups ?? 8
      const pauseReasons = [
        !gate.scheduled && '不在生效区间',
        gate.paused && '临时暂停',
        gate.locked && '电脑已锁屏',
        !gate.present && '人不在电脑前',
      ].filter(Boolean)
      const gateText = !rt.petAvailable
        ? '桌宠未就绪，提醒暂停'
        : gate.open
          ? '正常计时'
          : pauseReasons.join('、') || '等待首次采样'
      const labels = rt.capabilityLabels ?? {}
      const descs = rt.capabilityDesc ?? {}
      const reasonLabels = rt.reasonLabels ?? {}
      const reasonText = (r) => reasonLabels[r] ?? (String(r ?? '').startsWith('http-') ? `HTTP ${String(r).slice(5)}` : String(r ?? '未知错误'))
      const capEntries = Object.entries(cap.interfaces ?? {})
      const capBad = capEntries.filter(([, v]) => !v.ok)
      const capRows = capEntries.map(([k, v]) =>
        h('tr', { key: k },
          h('td', { style: css.td }, h('div', null, labels[k] ?? k), h('div', { style: css.hint }, k)),
          h('td', { style: css.td }, descs[k] ?? ''),
          h('td', { style: { ...css.td, ...(v.ok ? css.ok : css.bad) } }, v.ok ? '正常' : `不可用（${reasonText(v.reason)}）`),
          h('td', { style: css.td }, v.ok ? '' : (rt.impacts?.[k] ?? '')),
        ),
      )
      const capHeadline = capBad.length === 0
        ? `全部可用：${capEntries.length}/${capEntries.length} 项接口正常，无缺失能力。`
        : `${capEntries.length - capBad.length}/${capEntries.length} 项接口正常；缺失 ${capBad.length} 项：${capBad.map(([k]) => labels[k] ?? k).join('、')}。`

      const water = rt.water ?? {}
      const sitting = rt.sitting ?? {}
      const waterBase = (data.now ?? clock) + (Number(water.msToNext) || 0)
      const sitBase = (data.now ?? clock) + (Number(sitting.msToThreshold) || 0)
      const waterCountdown = !data.config.water.enabled
        ? '喝水提醒未启用'
        : water.state === 'ACTIVE'
          ? '提醒进行中，本轮已触发；点击宠物判定已喝水'
          : water.state === 'HIDDEN'
            ? `躲开中，${fmtCountdown((water.hiddenUntil ?? 0) - clock)} 后回来并重新计时`
            : !gate.open
              ? '当前总闸关闭，不计时'
              : `还有 ${fmtCountdown(waterBase - clock)}`
      const sitCountdown = !data.config.sitting.enabled
        ? '久坐提醒未启用'
        : sitting.state === 'ROUND'
          ? '久坐提醒进行中，等待下一级或活动信号'
          : sitting.state === 'HIDDEN'
            ? `躲开中，${fmtCountdown((sitting.hiddenUntil ?? 0) - clock)} 后回来`
            : sitting.state === 'RETURNING'
              ? '正在回到原位'
              : sitting.state === 'LIGHT'
                ? '轻量提醒阶段（连着几轮无响应后降级）'
                : !gate.open
                  ? '当前总闸关闭，不计时'
                  : `还有 ${fmtCountdown(sitBase - clock)}`
      const events = rt.events ?? []
      const idleText = gate.idleSec === null || gate.idleSec === undefined
        ? '不可用'
        : `空闲 ${Math.round(gate.idleSec)} 秒（${gate.present ? '人在电脑前' : '判定人不在'}）`

      const tabs = [
        { id: 'overview', label: '概览' },
        { id: 'config', label: '设置' },
        { id: 'diagnostics', label: '诊断' },
      ]
      const delayRow = (key, labels) =>
        h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))`, gap: 10 } },
          ...draft[key].map((v, i) =>
            h(Field, { key: i, label: labels[i] },
              h(Num, { value: v, min: 0.1, max: 1440, step: 0.1, onChange: setDelay(key, i) }),
            ),
          ),
        )
      const statusBanner = msg ? h('div', { style: { ...css.card, ...(msg.ok ? css.ok : css.bad) } }, msg.text) : null

      return h('div', { className: 'dpr-root', style: css.wrap },
        h('style', null, THEME_CSS),
        h('div', { style: css.heroHeader },
          h(SettingsIcon, { size: 42 }),
          h('div', { style: css.heroBody },
            h('div', { style: css.heroTopRow },
              h('div', { style: css.heroTitleLine },
                h('h1', { style: css.h1 }, '桌宠提醒'),
                h('span', { style: rt.petAvailable && gate.open ? css.heroPill : css.heroPillOff }, gateText),
              ),
              h('div', { style: css.familyActions },
                h('span', { className: 'dpr-icon-action' },
                  h('button', {
                    type: 'button', className: 'dpr-icon-btn', disabled: busy, 'aria-label': '重新读取', 'aria-describedby': 'dpr-tip-refresh',
                    onClick: () => load(true),
                  }, Glyph(ICON_REFRESH)),
                  h('span', { id: 'dpr-tip-refresh', role: 'tooltip', className: 'dpr-icon-tooltip' }, '重新读取'),
                ),
                h('span', { className: 'dpr-icon-action' },
                  h('button', {
                    type: 'button', className: 'dpr-icon-btn', disabled: busy || reloadBusy, 'aria-label': '重载插件', 'aria-describedby': 'dpr-tip-reload',
                    onClick: reloadPlugin,
                  }, Glyph(ICON_RELOAD)),
                  h('span', { id: 'dpr-tip-reload', role: 'tooltip', className: 'dpr-icon-tooltip' }, reloadBusy ? '重载中…' : '重载插件'),
                ),
                h('span', { className: 'dpr-icon-action' },
                  h('a', {
                    className: 'dpr-icon-btn', href: GITHUB_URL, target: '_blank', rel: 'noopener noreferrer',
                    'aria-label': '帮助与反馈 · 前往 GitHub', 'aria-describedby': 'dpr-tip-github',
                  }, Glyph(ICON_GITHUB)),
                  h('span', { id: 'dpr-tip-github', role: 'tooltip', className: 'dpr-icon-tooltip' }, '帮助与反馈 · 前往 GitHub'),
                ),
              ),
            ),
            h('p', { style: css.intro }, '喝水提醒与久坐提醒。点击宠物一下或右键「我喝水了（已喝/目标）」等于确认喝水，不是暂停。所有数据只存本地，重启 DSH 不清零。'),
          ),
        ),
        data.warnings?.length ? h('div', { style: { ...css.card, ...css.warn } }, `配置警告：${data.warnings.join('；')}`) : null,
        h('div', { style: css.tabs, role: 'tablist', 'aria-label': '桌宠提醒设置分组' }, tabs.map((t) =>
          h('button', {
            key: t.id, id: 'dpr-tab-' + t.id, type: 'button', role: 'tab', 'aria-selected': tab === t.id,
            'aria-controls': 'dpr-pane-' + t.id, className: 'dpr-tab',
            style: { ...css.tab, ...(tab === t.id ? css.tabActive : {}) }, onClick: () => setTab(t.id),
          }, t.label),
        )),

        tab === 'overview' ? h('div', { style: css.twoCol, role: 'tabpanel', id: 'dpr-pane-overview', 'aria-labelledby': 'dpr-tab-overview' },
          h('div', { style: css.card },
            h('div', { style: css.cardHead },
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
                h('h2', { style: css.h2 }, '今日小结'),
                h('span', { style: css.sub }, stats.date),
              ),
              h('button', { type: 'button', className: 'dpr-btn-ghost', style: css.btn, onClick: clearStats, disabled: busy }, '清空今日统计'),
            ),
            h('div', { style: css.statGrid },
              h('div', { style: css.stat }, h('div', { style: css.statNum }, `${stats.water}/${goal}`), h('div', { style: css.statLabel }, '喝水杯数')),
              h('div', { style: css.stat }, h('div', { style: css.statNum }, String(stats.stand)), h('div', { style: css.statLabel }, '起身次数')),
              h('div', { style: css.stat }, h('div', { style: css.statNum }, String(stats.miss)), h('div', { style: css.statLabel }, '错过次数')),
            ),
            h('div', { style: css.divider },
              h('h3', { style: css.subhead }, '下次提醒'),
              h('div', { style: css.kv },
                h(KV, { label: '喝水' }, h('b', null, waterCountdown)),
                h(KV, { label: '久坐' }, h('b', null, sitCountdown)),
              ),
            ),
          ),
          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '运行状态'), h('button', { type: 'button', className: 'dpr-btn-ghost', style: css.btn, onClick: () => load(true), disabled: busy }, '刷新')),
            h('div', { style: css.kv },
              h(KV, { label: '总闸' }, h('b', { style: rt.petAvailable && gate.open ? css.ok : css.warn }, gateText)),
              rt.paused ? h(KV, { label: '临时暂停' }, `还剩 ${rt.pauseRemaining}`) : null,
              h(KV, { label: '桌宠连接' }, cap.reachable ? `已连接（显示端：${surfaceLabel[rt.surface] ?? rt.surface}，宠物：${data.config.pet.id}）` : '未连接，先检查 dsh-pet'),
              h(KV, { label: '喝水提醒' }, `${waterStateLabel[water.state] ?? water.state}${water.locked ? '（正在占用桌宠）' : ''}`),
              h(KV, { label: '久坐提醒' }, `${sitStateLabel[sitting.state] ?? sitting.state}${sitting.locked ? '（正在占用桌宠）' : ''}`),
              h(KV, { label: '鼠标键盘' }, idleText),
              h(KV, { label: '锁屏状态' }, rt.signals.lock?.includes('已锁屏') ? '已锁屏' : rt.signals.lock?.includes('未锁屏') ? '未锁屏' : '不可用'),
              h(KV, { label: '前台应用' }, rt.signals.front?.includes('lsappinfo') ? '已获取' : '不可用'),
              h(KV, { label: '页面活动' }, rt.signals.page?.includes('已收到') ? '已收到' : '尚未收到'),
            ),
          ),
        ) : null,

        tab === 'config' ? h('div', { style: css.tabPane, role: 'tabpanel', id: 'dpr-pane-config', 'aria-labelledby': 'dpr-tab-config' },
          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '宠物')),
            h('div', { style: css.grid },
              h(Field, { label: '宠物 ID', hint: '留 main 即可，一般不用改' },
                h('input', { style: css.input, maxLength: 32, value: draft.petId, onChange: (e) => set('petId')(e.target.value) })),
              h(Field, { label: '显示端', hint: '自动即可；网页 / 桌面用于指定端' },
                h('select', { style: css.input, value: draft.surface, onChange: (e) => set('surface')(e.target.value) },
                  ['auto', 'web', 'desktop'].map((v) => h('option', { key: v, value: v }, surfaceLabel[v])))),
            ),
          ),

          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '喝水提醒')),
            h('div', { style: css.grid },
              h(Field, { label: '启用开关' }, h(Check, { checked: draft.waterEnabled, onChange: set('waterEnabled') }, '启用喝水提醒')),
              h(Field, { label: '今日已喝次数', hint: '由提醒记录自动更新' },
                h('div', { style: css.readonly }, `${stats.water} 次`)),
              h(Field, { label: '每日喝水提醒次数（杯）', hint: '1–20 杯，目标达到后仍会按间隔继续提醒' },
                h(Num, { value: draft.waterGoal, min: 1, max: 20, step: 1, onChange: set('waterGoal') })),
              h(Field, { label: '喝水间隔（分钟）', hint: '1–1440 分钟' },
                h(Num, { value: draft.waterInterval, min: 1, max: 1440, step: 1, onChange: set('waterInterval') })),
            ),
            h('div', { style: { marginTop: 12 } },
              h('div', { style: { ...css.fieldLabel, marginBottom: 6 } }, '阶梯延迟（分钟）'),
              delayRow('waterDelays', ['第 1 级', '第 2 级', '第 3 级']),
              h('p', { style: { ...css.hint, marginTop: 6 } }, '按 T0 之后的累计分钟数逐级递增；最后一级仍无响应则结束本轮。'),
            ),
          ),

          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '久坐提醒')),
            h('div', { style: css.grid },
              h(Field, { label: '启用开关' }, h(Check, { checked: draft.sittingEnabled, onChange: set('sittingEnabled') }, '启用久坐提醒')),
              h(Field, { label: '久坐阈值（分钟）', hint: '1–1440 分钟' },
                h(Num, { value: draft.sittingThreshold, min: 1, max: 1440, step: 1, onChange: set('sittingThreshold') })),
            ),
            h('div', { style: { marginTop: 12 } },
              h('div', { style: { ...css.fieldLabel, marginBottom: 6 } }, '阶梯延迟（分钟）'),
              delayRow('sittingDelays', ['第 1 级', '第 2 级']),
              h('p', { style: { ...css.hint, marginTop: 6 } }, '按坐满阈值之后的累计分钟数逐级递增；最后一级仍无响应则结束本轮。'),
            ),
          ),

          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '生效区间')),
            h('p', { style: { ...css.hint, margin: '0 0 10px' } }, '每行一个区间，格式 09:30-12:00；支持跨午夜，如 22:00-02:00。'),
            h('div', { style: css.grid },
              h(Field, { label: '工作日', full: true },
                h('textarea', { style: css.area, value: draft.workday, onChange: (e) => set('workday')(e.target.value) })),
              h(Field, { label: '周末' }, h(Check, { checked: draft.weekendEnabled, onChange: set('weekendEnabled') }, '周末也提醒')),
              h(Field, { label: '周末区间' },
                h('textarea', { style: css.area, value: draft.weekend, onChange: (e) => set('weekend')(e.target.value) })),
            ),
          ),

          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '其他')),
            h('div', { style: css.grid },
              h(Field, { label: '躲开时长（分钟）', hint: '0.1–120 分钟' },
                h(Num, { value: draft.hideDuration, min: 0.1, max: 120, step: 0.1, onChange: set('hideDuration') })),
              h(Field, { label: '空闲挂起阈值（分钟）', hint: '1–240 分钟' },
                h(Num, { value: draft.idleThreshold, min: 1, max: 240, step: 1, onChange: set('idleThreshold') })),
              h(Field, { label: '本地统计', full: true }, h(Check, { checked: draft.statsEnabled, onChange: set('statsEnabled') }, '启用本地统计')),
            ),
          ),

          h('div', { style: css.card },
            h('div', { style: css.saveBar },
              h('button', { type: 'button', className: 'dpr-btn', style: css.primary, onClick: save, disabled: busy }, busy ? '保存中…' : '保存设置'),
              h('span', { style: css.hint }, '保存后静默重置当前轮次，从保存时刻重新计时；只改每日目标不会重置倒计时。'),
            ),
            msg ? h('div', { style: { ...(msg.ok ? css.ok : css.bad), marginTop: 10 } }, msg.text) : null,
          ),
        ) : null,

        tab === 'diagnostics' ? h('div', { style: css.tabPane, role: 'tabpanel', id: 'dpr-pane-diagnostics', 'aria-labelledby': 'dpr-tab-diagnostics' },
          statusBanner,
          h('div', { style: css.card },
            h('div', { style: css.cardHead },
              h('h2', { style: css.h2 }, '一键体检'),
              h('button', { type: 'button', className: 'dpr-btn', style: css.primary, onClick: selfcheck, disabled: busy }, busy ? '检查中…' : '开始体检'),
            ),
            h('p', { style: css.sub }, '检查桌宠接口、提醒动作和右键菜单是否正常，会短暂试播动作。'),
            report ? renderReport(report, rt) : null,
          ),

          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '能力与缺失项')),
            h('div', { style: capBad.length ? css.bad : css.ok }, capHeadline),
            h('details', { style: { marginTop: 8 } },
              h('summary', { style: { ...css.sub, cursor: 'pointer' } }, `展开接口明细（${capEntries.length} 项）`),
              h('table', { style: { ...css.table, marginTop: 8 } },
                h('thead', null, h('tr', null,
                  h('th', { style: css.th }, '接口'), h('th', { style: css.th }, '用途'), h('th', { style: css.th }, '状态'), h('th', { style: css.th }, '影响'),
                )),
                h('tbody', null, capRows),
              ),
              h('p', { style: { ...css.sub, marginTop: 8 } }, '启动探测只做无副作用校验；动作可用性在「一键体检」时实际试播。'),
            ),
          ),

          h('div', { style: css.card },
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '事件日志')),
            h('p', { style: { ...css.sub, marginBottom: 8 } }, '最近 80 条，按时间倒序，每 5 秒自动刷新；记录触发、阶梯规则、气泡与动作。'),
            events.length === 0
              ? h('div', { style: css.sub }, '还没有事件。')
              : h('div', { style: css.logBox }, events.map((ev, i) =>
                  h('div', { key: `${ev.at}-${i}`, style: css.logRow },
                    h('span', { style: { color: textSecondary, flexShrink: 0 } }, fmtClock(ev.at)),
                    h('span', { style: ev.kind === 'warn' ? css.warn : css.ok, flexShrink: 0 }, ev.kind === 'warn' ? '警告' : '事件'),
                    h('span', null, ev.text),
                  ),
                )),
          ),
        ) : null,
        tab === 'overview' ? statusBanner : null,
      )
    }

    function SettingsIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 96 96', role: 'img', 'aria-label': '桌宠提醒',
        style: { display: 'block', flexShrink: 0 },
      },
        h('rect', { x: 4, y: 4, width: 88, height: 88, rx: 22, fill: '#2E86E5' }),
        h('path', { d: 'M48 18 C48 18 27 44 27 58 A21 21 0 0 0 69 58 C69 44 48 18 48 18 Z', fill: '#FFFFFF' }),
        h('path', { d: 'M38 58 A10 10 0 0 0 48 68', fill: 'none', stroke: '#B9DFFF', strokeWidth: 4, strokeLinecap: 'round' }),
        h('circle', { cx: 57, cy: 49, r: 3.5, fill: '#D8EEFF' }),
      )
    }

    function apply(ctx) {
      // Host 进程没有浏览器的 DSH 会话 Cookie，无法直接调用受鉴权保护的 dsh-pet 路由。
      // 这里只做通用中继：把 Host 给的请求发到同源地址，再把响应原样交回；不解析 dsh-pet 语义。
      ctx.effect(() => {
        let stopped = false
        let timer = null
        let inFlight = 0
        const schedule = (ms) => {
          if (!stopped) timer = setTimeout(tick, ms)
        }
        const runCmd = async (cmd) => {
          let status = 0
          let text = ''
          let stage = 'fetch'
          const started = performance.now()
          try {
            // 页面在桌面端是 dsh-app://app，而 Host 给的是 http://127.0.0.1:<port>/...；
            // 这里只取路径，仍从当前页面同源发出，并且只允许 dsh-pet 自己的前缀。
            const u = new URL(cmd.url, 'http://relay.invalid')
            if (!u.pathname.startsWith('/dsh-pet-7340/')) throw new Error('relay path refused')
            const init = { method: cmd.method || 'GET', credentials: 'same-origin' }
            if (cmd.body !== undefined && cmd.body !== null) {
              init.headers = { 'content-type': 'application/json' }
              init.body = JSON.stringify(cmd.body)
            }
            init.signal = AbortSignal.timeout(Math.min(30_000, Math.max(3000, Number(cmd.timeoutMs) || 8000)))
            const r = await fetch(u.pathname + u.search, init)
            status = r.status
            stage = 'text'
            text = await r.text()
          } catch (e) {
            status = 0
            text = `${stage}: ${String(e?.message ?? e)}`
          }
          await fetch(API + '/pet-result', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: cmd.id, status, text, ms: Math.round(performance.now() - started) }),
          }).catch(() => {})
        }
        const tick = async () => {
          if (stopped) return
          let delay = 350
          try {
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') delay = 1500
            const res = await fetch(API + '/pet-poll', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: '{}',
            })
            if (res.ok) {
              const body = await res.json().catch(() => null)
              const cmd = body?.cmd
              if (cmd?.id && cmd?.url) {
                // 长轮询 /menu/events 会占用连接 10 秒；必须并发派发，不能卡住后续命令。
                if (inFlight < 12) {
                  inFlight += 1
                  runCmd(cmd).finally(() => { inFlight -= 1 })
                }
                delay = 120
              }
            }
          } catch {
            // 页面刷新或网络瞬断时下一轮再试。
          }
          schedule(delay)
        }
        schedule(0)
        return () => {
          stopped = true
          if (timer) clearTimeout(timer)
        }
      }, 'dsh-pet-reminder: pet relay')
      ctx.effect(() => {
        let lastSent = 0
        const ping = () => {
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
          const now = Date.now()
          if (now - lastSent < 800) return
          lastSent = now
          fetch(API + '/activity', { method: 'POST', credentials: 'same-origin', keepalive: true, body: '{}' }).catch(() => {})
        }
        const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart']
        for (const name of events) window.addEventListener(name, ping, { passive: true, capture: true })
        return () => {
          for (const name of events) window.removeEventListener(name, ping, { capture: true })
        }
      }, 'dsh-pet-reminder: page activity')
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-pet-reminder',
          order: 21,
          label: () => '桌宠提醒',
        }, SettingsSection),
      )
      ctx.slots.inject('settings.section.icon', () =>
        ctx.slots.register({
          name: 'settings.section.icon',
          id: 'dsh-pet-reminder',
        }, SettingsIcon),
      )
    }

    module.exports = { name: 'dsh-pet-reminder', apply, inject: ['slots'], SettingsSection }
    return module.exports
  },
})
