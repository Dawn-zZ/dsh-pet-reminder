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

    // 只使用 DSH 实际定义在 body 上的 --dsw-alias-* 主题变量；ok/warn 因原生绿色/琥珀色
    // 在浅底上偏浅，用 .dpr-root 局部变量区分明暗两套色值，并同步原生表单控件的 color-scheme。
    const THEME_CSS = '.dpr-root{--dpr-ok:#15803d;--dpr-warn:#a16207;color-scheme:light}'
      + 'body[data-ds-dark-theme] .dpr-root{--dpr-ok:#4ade80;--dpr-warn:#fbbf24;color-scheme:dark}'
    const textSecondary = 'var(--dsw-alias-label-secondary, #6b7280)'
    const borderL2 = '1px solid var(--dsw-alias-border-l2, #e5e7eb)'
    const boxBg = 'var(--dsw-alias-bg-base, rgba(127,127,127,0.04))'
    const css = {
      wrap: { padding: '26px 30px 40px', maxWidth: 980, color: 'var(--dsw-alias-label-primary, #1f2328)', fontSize: 13.5, lineHeight: 1.65 },
      h1: { fontSize: 22, fontWeight: 600, margin: '0 0 6px', letterSpacing: '-0.01em' },
      sub: { color: textSecondary, fontSize: 12.5, margin: 0, lineHeight: 1.65 },
      card: { border: borderL2, borderRadius: 14, padding: '20px 22px', marginBottom: 16, background: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1, transparent))' },
      cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 },
      h2: { fontSize: 15, fontWeight: 600, margin: 0 },
      tabs: { display: 'flex', gap: 4, borderBottom: borderL2, margin: '20px 0 22px' },
      tab: { padding: '9px 18px', border: 'none', borderBottom: '2px solid transparent', background: 'transparent', color: textSecondary, fontSize: 13.5, cursor: 'pointer', marginBottom: -1 },
      tabActive: { color: 'var(--dsw-alias-link, #2563eb)', borderBottomColor: 'var(--dsw-alias-link, #2563eb)', fontWeight: 600 },
      pill: { display: 'inline-flex', alignItems: 'center', padding: '5px 13px', borderRadius: 999, fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap', flexShrink: 0, border: borderL2, background: boxBg },
      // 两栏在窄容器下自动堆成单列；单列门槛留够宽度，保证右侧的统计三格不被挤扁。
      twoCol: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 384px), 1fr))', gap: 16, alignItems: 'start' },
      statGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 12, marginBottom: 0 },
      stat: { border: borderL2, borderRadius: 11, padding: '15px 14px', background: boxBg, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
      statNum: { fontSize: 25, fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'normal', overflowWrap: 'anywhere' },
      statLabel: { fontSize: 12.5, color: textSecondary, lineHeight: 1.4 },
      divider: { borderTop: borderL2, marginTop: 16, paddingTop: 14 },
      subhead: { fontSize: 13, fontWeight: 600, margin: '0 0 10px' },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px 16px' },
      full: { gridColumn: '1 / -1' },
      field: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 },
      fieldLabel: { fontSize: 12, color: textSecondary },
      hint: { fontSize: 11, color: textSecondary, margin: 0 },
      input: { boxSizing: 'border-box', width: '100%', padding: '6px 9px', borderRadius: 7, border: '1px solid var(--dsw-alias-border-l2, #d1d5db)', background: 'var(--dsw-alias-bg-base, #fff)', color: 'var(--dsw-alias-label-primary, inherit)', fontSize: 13, fontFamily: 'inherit' },
      area: { boxSizing: 'border-box', width: '100%', padding: '6px 9px', borderRadius: 7, border: '1px solid var(--dsw-alias-border-l2, #d1d5db)', background: 'var(--dsw-alias-bg-base, #fff)', color: 'var(--dsw-alias-label-primary, inherit)', fontSize: 13, minHeight: 62, fontFamily: 'ui-monospace, monospace', resize: 'vertical' },
      readonly: { boxSizing: 'border-box', width: '100%', padding: '6px 9px', borderRadius: 7, border: '1px dashed var(--dsw-alias-border-l2, #d1d5db)', background: boxBg, color: 'var(--dsw-alias-label-primary, #1f2328)', fontSize: 13 },
      btn: { padding: '6px 12px', borderRadius: 7, border: '1px solid var(--dsw-alias-border-l2, #d1d5db)', background: 'var(--dsw-alias-bg-base, #fff)', color: 'var(--dsw-alias-label-primary, inherit)', cursor: 'pointer', fontSize: 12 },
      primary: { padding: '7px 16px', borderRadius: 7, border: '1px solid var(--dsw-alias-button-primary-fill, #2563eb)', background: 'var(--dsw-alias-button-primary-fill, #2563eb)', color: 'var(--dsw-alias-label-primary-foreground, #fff)', cursor: 'pointer', fontSize: 13, fontWeight: 500 },
      ok: { color: 'var(--dpr-ok, #15803d)' },
      bad: { color: 'var(--dsw-alias-state-error-primary, #b91c1c)' },
      warn: { color: 'var(--dpr-warn, #a16207)' },
      mono: { fontFamily: 'ui-monospace, monospace', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 },
      logBox: { maxHeight: 260, overflowY: 'auto', border: borderL2, borderRadius: 7, padding: '6px 8px', fontFamily: 'ui-monospace, monospace', fontSize: 12, lineHeight: 1.7 },
      logRow: { display: 'flex', gap: 8, borderBottom: borderL2 },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
      td: { padding: '4px 6px', borderBottom: borderL2 },
      th: { padding: '4px 6px', borderBottom: borderL2, textAlign: 'left', color: textSecondary, fontWeight: 600 },
      kv: { display: 'grid', gridTemplateColumns: '86px minmax(0, 1fr)', rowGap: 12, columnGap: 14, alignItems: 'baseline' },
      kvKey: { color: textSecondary, fontSize: 12 },
      row: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
      reportBox: { marginTop: 12, border: borderL2, borderRadius: 8, padding: '10px 12px', background: boxBg },
      saveBar: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderTop: borderL2, paddingTop: 14, marginTop: 4 },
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
      h('label', { style: { ...css.row, cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: !!checked, onChange: (e) => onChange(e.target.checked) }), h('span', null, children))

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
      if (!data || !draft) return h('div', { className: 'dpr-root', style: css.wrap }, h('style', null, THEME_CSS), '正在读取桌宠提醒状态…')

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
        h('div', { style: css.cardHead },
          h('div', null,
            h('h1', { style: css.h1 }, '桌宠提醒'),
            h('p', { style: css.sub }, '喝水提醒与久坐提醒。点击宠物一下或右键「我喝水了（已喝/目标）」等于确认喝水，不是暂停。所有数据只存本地，重启 DSH 不清零。'),
          ),
          h('span', { style: { ...css.pill, ...(rt.petAvailable && gate.open ? css.ok : css.warn) } }, gateText),
        ),
        data.warnings?.length ? h('div', { style: { ...css.card, ...css.warn } }, `配置警告：${data.warnings.join('；')}`) : null,
        h('div', { style: css.tabs }, tabs.map((t) =>
          h('button', { key: t.id, style: { ...css.tab, ...(tab === t.id ? css.tabActive : {}) }, onClick: () => setTab(t.id) }, t.label),
        )),

        tab === 'overview' ? h('div', { style: css.twoCol },
          h('div', { style: css.card },
            h('div', { style: css.cardHead },
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
                h('h2', { style: css.h2 }, '今日小结'),
                h('span', { style: css.sub }, stats.date),
              ),
              h('button', { style: css.btn, onClick: clearStats, disabled: busy }, '清空今日统计'),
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
            h('div', { style: css.cardHead }, h('h2', { style: css.h2 }, '运行状态'), h('button', { style: css.btn, onClick: () => load(true), disabled: busy }, '刷新')),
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

        tab === 'config' ? h('div', null,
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
              h('button', { style: css.primary, onClick: save, disabled: busy }, busy ? '保存中…' : '保存设置'),
              h('span', { style: css.hint }, '保存后静默重置当前轮次，从保存时刻重新计时；只改每日目标不会重置倒计时。'),
            ),
            msg ? h('div', { style: { ...(msg.ok ? css.ok : css.bad), marginTop: 10 } }, msg.text) : null,
          ),
        ) : null,

        tab === 'diagnostics' ? h('div', null,
          statusBanner,
          h('div', { style: css.card },
            h('div', { style: css.cardHead },
              h('h2', { style: css.h2 }, '一键体检'),
              h('button', { style: css.primary, onClick: selfcheck, disabled: busy }, busy ? '检查中…' : '开始体检'),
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
