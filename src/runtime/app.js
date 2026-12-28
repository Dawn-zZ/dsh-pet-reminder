// 组装与运行：tick、总闸、右键菜单、设置面板 API、自检。
// 业务状态机只依赖 Actor；只有本文件与 pet-bridge 接触 DSH 宿主服务。

import { timingSafeEqual } from 'node:crypto'
import { PetBridge, CAPABILITY_IMPACT, CAPABILITY_LABEL, CAPABILITY_DESC, REASON_LABEL } from '../bridge/pet-bridge.js'
import { Actor } from '../domain/actor.js'
import { WaterMachine } from '../domain/water.js'
import { SittingMachine } from '../domain/sitting.js'
import { StatsStore, dateKey } from '../domain/stats.js'
import { normalizeConfig, DEFAULT_CONFIG } from '../domain/config.js'
import { isInSchedule, nextMidnight, formatRemaining } from '../domain/schedule.js'
import { ACTIONS } from '../domain/actions.js'
import { createSystemSignals } from '../platform/system-signals.js'
import { dataDir, ensureDir, readJson, writeJsonAtomic, newProbeKey, files } from './store.js'
import { EventLog } from './event-log.js'
import { unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const ROUTE = '/dsh-pet-reminder'
export const API = `${ROUTE}/api`
export const MENU_OWNER = '桌宠提醒'
const PLUGIN_NAME = 'dsh-pet-reminder'
const CORE_INTERFACES = ['lock', 'release', 'broadcast', 'bubbleClear', 'menuSet', 'menuEvents']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* 重载入口只允许本机同源页面调用；判定方式与主动聊天插件一致。 */
export function isLoopbackRequest(request) {
  const address = request?.socket?.remoteAddress
  const okAddress = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1' || address === undefined
  if (!okAddress) return false
  const host = request?.headers?.host
  if (typeof host !== 'string') return true
  try {
    const hostname = new URL(`http://${host}`).hostname
    return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]' || hostname === '::1'
  } catch {
    return false
  }
}

export function isSameOriginRequest(request) {
  if (request?.headers?.['sec-fetch-site'] === 'cross-site') return false
  const origin = request?.headers?.origin
  if (typeof origin !== 'string' || origin.length === 0) return true
  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  const okHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]' || parsed.hostname === '::1'
  if (!okHost) return false
  const host = request?.headers?.host
  if (typeof host === 'string' && host.length > 0) {
    try {
      if (new URL(`http://${host}`).port !== parsed.port) return false
    } catch {
      return false
    }
  }
  return true
}

export function createRuntime({ ctx, logger = console } = {}) {
  const webServer = ctx?.webServer ?? ctx?.get?.('webServer')
  const loggerObj = (typeof ctx?.logger === 'function' ? ctx.logger('dsh-pet-reminder') : ctx?.logger) ?? logger
  const eventDir = dataDir()
  ensureDir(eventDir)
  const events = new EventLog(files(eventDir).events)
  const log = (line) => {
    events.add('info', line)
    ;(loggerObj.info ?? loggerObj.log ?? console.log)(`[桌宠提醒] ${line}`)
  }
  const warn = (line) => {
    events.add('warn', line)
    ;(loggerObj.warn ?? loggerObj.info ?? console.warn)(`[桌宠提醒] ${line}`)
  }

  const getOrigin = () => webServer.getOrigin()
  const dir = dataDir()
  ensureDir(dir)
  const f = files(dir)

  let raw = readJson(f.config, null)
  if (raw === null) {
    raw = structuredClone(DEFAULT_CONFIG)
    try {
      writeJsonAtomic(f.config, raw)
    } catch (err) {
      warn(`初始配置写不下来：${err.message}`)
    }
  }
  let normalized = normalizeConfig(raw)
  let config = normalized.config
  let warnings = normalized.warnings
  if (warnings.length) warn(`配置有警告：${warnings.join('；')}`)

  const stats = new StatsStore(f.stats, { getEnabled: () => config.statsEnabled })
  // dsh-pet 的 HTTP 路由受 DSH webServer 会话鉴权保护；Host 进程没有浏览器 Cookie，
  // 因此由同源页面里的 client.js 做通用请求中继。适配层只给出 URL，页面不解析 dsh-pet 语义。
  const relayQueue = []
  const pendingRelay = new Map()
  let relaySeq = 0
  let lastClientPollAt = 0
  function relayRequest(method, url, body, timeoutMs = 5000) {
    return new Promise((resolve) => {
      if (Date.now() - lastClientPollAt > 3000) {
        resolve({ offline: true })
        return
      }
      const id = `relay-${++relaySeq}`
      const timer = setTimeout(() => {
        pendingRelay.delete(id)
        const idx = relayQueue.findIndex((c) => c.id === id)
        if (idx >= 0) relayQueue.splice(idx, 1)
        resolve({ status: 0, text: 'relay-timeout' })
      }, Math.max(500, timeoutMs))
      pendingRelay.set(id, { resolve, timer, method, url })
      relayQueue.push({ id, url, method, body, timeoutMs })
    })
  }
  const bridge = new PetBridge({
    getOrigin,
    getPetId: () => config.pet.id,
    getSurfacePref: () => config.pet.surface,
    relay: relayRequest,
  })
  const actor = new Actor(bridge, { log })
  const signals = createSystemSignals()
  const water = new WaterMachine({ actor, stats, getConfig: () => config, log })
  const sitting = new SittingMachine({ actor, stats, getConfig: () => config, log })

  const probeKey = newProbeKey()
  const startedAt = Date.now()
  let disposed = false
  let tickBusy = false
  let lastTickAt = 0
  let lastIdleSec = null
  let lastFrontApp = null
  let pageActivityAt = 0
  let pauseUntil = 0
  let lastMenuKey = ''
  let lastGate = { open: false, scheduled: false, paused: false, locked: false, present: true, idleSec: null, activitySignal: false }
  let signalsStatus = { idle: 'unknown', lock: 'unknown', front: 'unknown', page: 'client /api/activity' }
  let capabilities = { reachable: false, interfaces: {}, missing: Object.keys(CAPABILITY_IMPACT), probedAt: 0 }
  let petAvailable = false

  function applyCapabilities(cap) {
    capabilities = cap
    const missing = new Set(cap.missing ?? [])
    petAvailable = !!cap.reachable && CORE_INTERFACES.every((k) => !missing.has(k))
    if (cap.reachable && !petAvailable) {
      const lost = CORE_INTERFACES.filter((k) => missing.has(k))
      warn(`dsh-pet 缺少关键接口：${lost.join('、')}；提醒暂停`)
    }
  }

  function signalSources() {
    return {
      idle: process.platform === 'darwin' ? 'macOS ioreg IOHIDSystem HIDIdleTime（无需辅助功能权限）' : '不可用（非 macOS）',
      screenLock: process.platform === 'darwin' ? 'macOS ioreg CGSSessionScreenIsLocked' : '不可用（非 macOS）',
      frontApp: process.platform === 'darwin' ? 'macOS lsappinfo front（ASN 变化）' : '不可用（非 macOS）',
      pageActivity: '本插件 client.js 上报指针、键盘、滚动（仅页面可见时）',
      activityUnion: '系统输入空闲回落 ∪ 页面活动 ∪ 前台应用切换',
    }
  }

  function writeSelfcheck(report) {
    try {
      writeJsonAtomic(f.selfcheck, report)
    } catch (err) {
      warn(`自检结果写不下来：${err.message}`)
    }
  }

  function writeRuntime() {
    try {
      writeJsonAtomic(f.runtime, { origin: getOrigin(), probeKey, pid: process.pid, startedAt, dataDir: dir }, 0o600)
    } catch {
      // Web 服务还没开始监听时 getOrigin 会抛错，下次再写。
    }
  }

  let lastTimersJson = ''
  function persistTimers(now = Date.now()) {
    const snap = JSON.stringify({
      savedAt: now,
      pauseUntil,
      water: water.persist(now),
      sitting: sitting.persist(now),
    })
    if (snap === lastTimersJson) return
    lastTimersJson = snap
    try {
      writeJsonAtomic(f.timers, JSON.parse(snap))
    } catch (err) {
      warn(`提醒计时状态保存失败：${err.message}`)
    }
  }

  function hydrateTimers() {
    const saved = readJson(f.timers, null)
    if (!saved || typeof saved !== 'object') return
    const now = Date.now()
    if (dateKey(new Date(saved.savedAt ?? 0)) !== dateKey(new Date(now))) {
      log('上次计时状态不是今天，已按今天重新开始')
      return
    }
    if (Number.isFinite(saved.pauseUntil) && saved.pauseUntil > now) pauseUntil = saved.pauseUntil
    water.restore(saved.water, now)
    sitting.restore(saved.sitting, now)
    lastTimersJson = JSON.stringify({
      savedAt: saved.savedAt,
      pauseUntil,
      water: water.persist(now),
      sitting: sitting.persist(now),
    })
    log(`已恢复上次提醒计时（保存于 ${new Date(saved.savedAt).toLocaleTimeString('zh-CN')}）`)
  }

  async function refreshCapabilities({ startupReport = false } = {}) {
    let cap
    try {
      cap = await bridge.probe()
    } catch (err) {
      cap = { reachable: false, interfaces: {}, missing: Object.keys(CAPABILITY_IMPACT), probedAt: Date.now(), error: err?.message ?? String(err) }
    }
    applyCapabilities(cap)
    if (startupReport) {
      writeSelfcheck({
        generatedAt: new Date().toISOString(),
        mode: 'startup',
        pet: { id: config.pet.id, surface: bridge.surface },
        reachable: cap.reachable,
        interfaces: cap.interfaces,
        missing: cap.missing,
        missingImpacts: cap.missing.map((k) => `${k}：${CAPABILITY_IMPACT[k] ?? '未知影响'}`),
        actions: null,
        actionsNote: '启动探测不播动作；运行 npm run selfcheck 或面板里的运行自检做动作试播',
        signals: signalSources(),
      })
    }
    return cap
  }

  async function runSelfcheck() {
    const cap = await refreshCapabilities()
    const report = {
      generatedAt: new Date().toISOString(),
      mode: 'full',
      pet: { id: config.pet.id, surface: bridge.surface },
      reachable: cap.reachable,
      interfaces: cap.interfaces,
      missing: cap.missing,
      missingImpacts: cap.missing.map((k) => `${k}：${CAPABILITY_IMPACT[k] ?? '未知影响'}`),
      actions: {},
      signals: signalSources(),
    }
    if (cap.reachable && cap.interfaces?.lock?.ok) {
      const acq = await actor.acquire('selfcheck')
      if (acq.ok) {
        try {
          for (const [key, candidates] of Object.entries(ACTIONS)) {
            const tried = []
            let chosen = null
            for (const name of candidates) {
              const r = await bridge.anim(name, actor.held)
              tried.push({ name, ok: !!r?.ok, reason: r?.ok ? 'ok' : r?.reason ?? 'unknown' })
              if (r?.ok) {
                chosen = name
                break
              }
              if (r?.reason === 'lock-lost' || r?.reason === 'network' || r?.reason === 'no-origin') break
            }
            report.actions[key] = { chosen, tried, fallbackOnly: !chosen }
          }
        } finally {
          await actor.release('selfcheck')
        }
      } else {
        report.actions = { error: `拿不到占用锁：${acq.reason}` }
      }
    }
    const idle = await signals.idleSeconds()
    const locked = await signals.screenLocked()
    const front = await signals.frontApp()
    report.signalsStatus = {
      idle: idle !== null ? `ok（当前 ${idle.toFixed(1)} 秒）` : 'unavailable',
      screenLock: locked !== null ? `ok（${locked ? '已锁屏' : '未锁屏'}）` : 'unavailable',
      frontApp: front !== null ? 'ok' : 'unavailable',
      pageActivity: pageActivityAt > 0 ? 'ok（已收到页面活动）' : '尚未收到页面活动',
    }
    try {
      const st = await bridge.raw('GET', '/state')
      const items = st?.sections?.menu?.data?.items
      report.menu = {
        expected: menuLabels(Date.now()),
        registered: Array.isArray(items) ? items.filter((it) => it.owner === MENU_OWNER).map((it) => it.label) : null,
      }
    } catch {
      report.menu = { expected: menuLabels(Date.now()), registered: null }
    }
    report.ok = petAvailable
    writeSelfcheck(report)
    return report
  }

  function menuLabels(now) {
    const labels = []
    if (pauseUntil > now) labels.push(`已暂停 剩 ${formatRemaining(pauseUntil - now)}`, '继续提醒')
    else labels.push('暂停 15 分钟', '暂停 1 小时', '今天不再提醒')
    const cups = stats.summary(new Date(now)).water
    labels.push(`我喝水了（${cups}/${config.water.goalCups}）`)
    return labels
  }

  async function maybeRefreshMenu(now) {
    if (!petAvailable || disposed) return
    const labels = menuLabels(now)
    const key = JSON.stringify(labels)
    if (key === lastMenuKey) return
    const r = await bridge.menuSet(MENU_OWNER, labels)
    if (r?.ok) lastMenuKey = key
    else lastMenuKey = ''
  }

  function handleMenu(label) {
    const now = Date.now()
    if (label === '暂停 15 分钟') pauseUntil = now + 15 * 60_000
    else if (label === '暂停 1 小时') pauseUntil = now + 60 * 60_000
    else if (label === '今天不再提醒') pauseUntil = nextMidnight(new Date(now))
    else if (label === '继续提醒') pauseUntil = 0
    else if (label.startsWith('我喝水了')) water.recordDrink(now)
    else return
    log(`菜单：${label}`)
    lastMenuKey = ''
    persistTimers(now)
    maybeRefreshMenu(now).catch(() => {})
  }

  async function menuLoop() {
    let lastFailLog = 0
    while (!disposed) {
      if (!petAvailable) {
        await sleep(2000)
        continue
      }
      try {
        const r = await bridge.menuEvents(MENU_OWNER, 5_000)
        if (disposed) break
        if (!r?.ok) {
          if (Date.now() - lastFailLog > 5000) {
            lastFailLog = Date.now()
            warn(`菜单轮询异常：${r?.reason ?? 'unknown'}${r?.message ? `（${String(r.message).slice(0, 120)}）` : ''}`)
          }
          lastMenuKey = ''
          if (r?.reason === 'network' || r?.reason === 'http-404') await refreshCapabilities().catch(() => {})
          await sleep(1500)
          continue
        }
        for (const [label, pet] of Object.entries(r.events ?? {})) {
          if (!pet) continue
          try {
            handleMenu(label)
          } catch (err) {
            warn(`菜单处理失败（${label}）：${err?.message ?? String(err)}`)
          }
        }
      } catch {
        await sleep(1500)
      }
    }
  }

  async function hardReset(now) {
    water.resetSilently(now)
    sitting.resetSilently(now)
    lastIdleSec = null
    lastFrontApp = null
    lastGate = { open: false, scheduled: false, paused: false, locked: false, present: true, idleSec: null, activitySignal: false }
    log('检测到睡眠或进程挂起，已按实际经过时间静默重置')
    persistTimers(now)
    await maybeRefreshMenu(now).catch(() => {})
  }

  async function tick() {
    if (tickBusy || disposed) return
    tickBusy = true
    try {
      const now = Date.now()
      if (!lastTickAt) lastTickAt = now
      const drift = now - lastTickAt > 5000
      lastTickAt = now
      if (drift) {
        await hardReset(now)
        return
      }
      if (!petAvailable) {
        water.tick(now, false, { freeze: true })
        sitting.tick(now, false, false, { freeze: true })
        lastGate = { open: false, scheduled: false, paused: pauseUntil > now, locked: false, present: false, idleSec: null, activitySignal: false }
        persistTimers(now)
        return
      }
      const [idleSec, locked, front] = await Promise.all([signals.idleSeconds(), signals.screenLocked(), signals.frontApp()])
      const scheduled = isInSchedule(config.schedule, new Date(now))
      const paused = pauseUntil > now
      const present =
        idleSec !== null
          ? idleSec <= config.idleThresholdMin * 60
          : pageActivityAt > 0
            ? now - pageActivityAt <= config.idleThresholdMin * 60_000
            : true
      const gateOpen = scheduled && !paused && locked !== true && present

      const sysActive = idleSec !== null && lastIdleSec !== null && idleSec < lastIdleSec - 0.05
      const pageActive = pageActivityAt > 0 && now - pageActivityAt < 1500
      const frontChanged = front !== null && lastFrontApp !== null && front !== lastFrontApp
      const activitySignal = sysActive || pageActive || frontChanged
      lastIdleSec = idleSec
      lastFrontApp = front
      lastGate = { open: gateOpen, scheduled, paused, locked: locked === true, present, idleSec, activitySignal }
      signalsStatus = {
        idle: idleSec !== null ? `ioreg HIDIdleTime（${idleSec.toFixed(1)} 秒）` : '不可用',
        lock: locked !== null ? `ioreg CGSSessionScreenIsLocked（${locked ? '已锁屏' : '未锁屏'}）` : '不可用',
        front: front !== null ? 'lsappinfo front' : '不可用',
        page: pageActivityAt > 0 ? 'client /api/activity（已收到）' : 'client /api/activity（尚未收到）',
      }

      // 生效区间外按“区间开始重新计时”；区间内因暂停/锁屏/人不在临时静默时，保留剩余倒计时。
      const freeze = scheduled && !paused
      water.tick(now, gateOpen, { freeze })
      sitting.tick(now, gateOpen, activitySignal, { freeze })
      persistTimers(now)
      await maybeRefreshMenu(now)
    } catch (err) {
      warn(`tick 出错：${err?.stack ?? err}`)
    } finally {
      tickBusy = false
    }
  }

  function getState() {
    const now = Date.now()
    const scheduled = isInSchedule(config.schedule, new Date(now))
    return {
      ok: true,
      now,
      config,
      warnings,
      stats: stats.summary(new Date(now)),
      runtime: {
        pauseUntil,
        paused: pauseUntil > now,
        pauseRemaining: pauseUntil > now ? formatRemaining(pauseUntil - now) : '',
        gate: lastGate,
        signals: signalsStatus,
        capabilities,
        petAvailable,
        surface: bridge.surface,
        water: water.snapshot(now),
        sitting: sitting.snapshot(now),
        dataDir: dir,
        platform: process.platform,
        scheduleActive: scheduled,
        coreInterfaces: CORE_INTERFACES,
        impacts: CAPABILITY_IMPACT,
        capabilityLabels: CAPABILITY_LABEL,
        capabilityDesc: CAPABILITY_DESC,
        reasonLabels: REASON_LABEL,
        events: events.list(80),
      },
    }
  }

  async function saveConfig(rawConfig) {
    const n = normalizeConfig(rawConfig)
    const now = Date.now()
    // 只改每日目标不影响倒计时，不必把当前轮次清零。
    const onlyGoalChanged =
      JSON.stringify({ ...config, water: { ...config.water, goalCups: n.config.water.goalCups } }) === JSON.stringify(n.config)
    config = n.config
    warnings = n.warnings
    writeJsonAtomic(f.config, config)
    if (!onlyGoalChanged) {
      water.resetSilently(now)
      sitting.resetSilently(now)
    }
    lastMenuKey = ''
    persistTimers(now)
    await maybeRefreshMenu(now).catch(() => {})
    await refreshCapabilities().catch(() => {})
    return getState()
  }

  function clearStats() {
    stats.clear(new Date())
    lastMenuKey = ''
    persistTimers()
    maybeRefreshMenu(Date.now()).catch(() => {})
    return getState()
  }

  function recordActivity() {
    pageActivityAt = Date.now()
    return { ok: true }
  }

  let startTimer = null
  let tickTimer = null
  let menuTimer = null
  let probeTimer = null
  let runtimeTimer = null
  let cliTimer = null
  let lastCliReqId = ''
  const cliRequestFile = join(dir, 'selfcheck.request.json')
  const cliResultFile = join(dir, 'selfcheck.result.json')

  async function start() {
    hydrateTimers()
    log(`插件启动（pid ${process.pid}），开始探测桌宠能力`)
    startTimer = setTimeout(async () => {
      if (disposed) return
      writeRuntime()
      await refreshCapabilities({ startupReport: true }).catch((err) => warn(`启动探测失败：${err.message}`))
      writeRuntime()
      lastTickAt = Date.now()
      await tick()
      menuLoop().catch((err) => warn(`菜单轮询退出：${err.message}`))
    }, 1000)
    tickTimer = setInterval(() => {
      tick().catch(() => {})
    }, 1000)
    probeTimer = setInterval(() => {
      if (disposed || petAvailable) return
      refreshCapabilities().then(() => {
        writeRuntime()
        if (petAvailable) {
          lastMenuKey = ''
          maybeRefreshMenu(Date.now()).catch(() => {})
        }
      }).catch(() => {})
    }, 5000)
    runtimeTimer = setInterval(() => {
      if (!disposed) writeRuntime()
    }, 15_000)
    cliTimer = setInterval(() => {
      handleCliSelfcheck().catch((err) => warn(`自检命令处理失败：${err.message}`))
    }, 400)
  }

  function dispose() {
    disposed = true
    clearTimeout(startTimer)
    clearInterval(tickTimer)
    clearInterval(menuTimer)
    clearInterval(probeTimer)
    clearInterval(runtimeTimer)
    clearInterval(cliTimer)
    relayQueue.length = 0
    for (const { timer, resolve } of pendingRelay.values()) {
      clearTimeout(timer)
      resolve({ status: 0, text: 'disposed' })
    }
    pendingRelay.clear()
    const now = Date.now()
    persistTimers(now)
    water.dispose(now)
    sitting.dispose(now)
    actor.stop('water').catch(() => {})
    actor.stop('sitting').catch(() => {})
    bridge.menuClear(MENU_OWNER).catch(() => {})
    try {
      unlinkSync(f.runtime)
    } catch {
      // 文件可能不存在。
    }
  }

  function keyMatches(given) {
    if (typeof given !== 'string') return false
    const a = Buffer.from(given)
    const b = Buffer.from(probeKey)
    return a.length === b.length && timingSafeEqual(a, b)
  }

  // 自检命令与 Host 之间走本地文件通道：DSH 的 webServer 鉴权会先于插件路由，
  // 命令行进程拿不到会话凭据，因此不依赖 HTTP，只校验 runtime.json 里的 probeKey。
  async function handleCliSelfcheck() {
    if (disposed) return
    const req = readJson(cliRequestFile, null)
    if (!req || typeof req.id !== 'string' || !req.id || req.id === lastCliReqId) return
    lastCliReqId = req.id
    try {
      unlinkSync(cliRequestFile)
    } catch {
      // 另一个进程可能已经清理。
    }
    if (!keyMatches(req.key) || !Number.isFinite(req.at) || Math.abs(Date.now() - req.at) > 120_000) {
      writeJsonAtomic(cliResultFile, { id: req.id, ok: false, reason: 'forbidden-or-expired', at: Date.now() }, 0o600)
      return
    }
    try {
      const report = await runSelfcheck()
      writeJsonAtomic(cliResultFile, { id: req.id, ok: true, report, at: Date.now() }, 0o600)
    } catch (err) {
      writeJsonAtomic(cliResultFile, { id: req.id, ok: false, reason: err?.message ?? String(err), at: Date.now() }, 0o600)
    }
  }

  function json(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let data = ''
      req.on('data', (chunk) => {
        data += chunk
        if (data.length > 262_144) {
          reject(new Error('too-large'))
          req.destroy()
        }
      })
      req.on('end', () => resolve(data))
      req.on('error', reject)
    })
  }

  async function handleHttp(req, res) {
    try {
      const url = new URL(req.url, 'http://x')
      if (!url.pathname.startsWith(API)) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('not found')
        return
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204)
        res.end()
        return
      }
      const sub = url.pathname.slice(API.length)
      if (req.method === 'GET' && sub === '/health') return json(res, 200, { ok: true, pid: process.pid })
      if (req.method === 'GET' && sub === '/state') return json(res, 200, getState())
      if (req.method === 'POST' && sub === '/reload') {
        if (!isLoopbackRequest(req)) return json(res, 403, { ok: false, reason: '仅允许本机请求' })
        if (!isSameOriginRequest(req)) return json(res, 403, { ok: false, reason: '不允许跨源请求' })
        const hmr = ctx?.get?.('hmr')
        if (!hmr || typeof hmr.reconcileProfile !== 'function') {
          return json(res, 501, { ok: false, reason: '当前宿主不支持热重载，请重启 DSH' })
        }
        try {
          const run = typeof hmr.runExclusive === 'function'
            ? hmr.runExclusive(() => hmr.reconcileProfile([PLUGIN_NAME]))
            : hmr.reconcileProfile([PLUGIN_NAME])
          const report = await run
          return json(res, 200, {
            ok: true,
            result: {
              warnings: Array.isArray(report?.warnings) ? report.warnings : [],
              pending: Array.isArray(report?.pending) ? report.pending : [],
              restartReason: report?.restartReason || '',
            },
          })
        } catch (err) {
          warn(`重载失败：${err?.message ?? err}`)
          return json(res, 500, { ok: false, reason: String(err?.message ?? err) })
        }
      }
      if (req.method === 'POST' && sub === '/config') {
        const text = await readBody(req)
        let parsed
        try {
          parsed = JSON.parse(text || 'null')
        } catch {
          return json(res, 400, { ok: false, reason: 'bad-json' })
        }
        const state = await saveConfig(parsed)
        return json(res, 200, state)
      }
      if (req.method === 'POST' && sub === '/stats/clear') return json(res, 200, clearStats())
      if (req.method === 'POST' && sub === '/selfcheck') {
        const report = await runSelfcheck()
        return json(res, 200, { ok: true, report })
      }
      if (req.method === 'POST' && sub === '/activity') return json(res, 200, recordActivity())
      if (req.method === 'POST' && sub === '/pet-poll') {
        lastClientPollAt = Date.now()
        return json(res, 200, { ok: true, cmd: relayQueue.shift() ?? null })
      }
      if (req.method === 'POST' && sub === '/pet-result') {
        const text = await readBody(req)
        let parsed
        try {
          parsed = JSON.parse(text || 'null')
        } catch {
          return json(res, 400, { ok: false, reason: 'bad-json' })
        }
        const pending = pendingRelay.get(parsed?.id)
        if (pending) {
          clearTimeout(pending.timer)
          pendingRelay.delete(parsed.id)
          pending.resolve({ status: Number(parsed.status) || 0, text: String(parsed.text ?? '') })
        }
        return json(res, 200, { ok: true })
      }
      return json(res, 404, { ok: false, reason: 'not-found' })
    } catch (err) {
      warn(`HTTP 处理出错：${err?.stack ?? err}`)
      try {
        writeFileSync(join(dir, 'http-error.log'), `[${new Date().toISOString()}] ${req.method} ${req.url}\n${err?.stack ?? err}\n\n`, { flag: 'a' })
      } catch {
        // 诊断写入失败时不影响响应。
      }
      try {
        json(res, 500, { ok: false, reason: 'internal-error' })
      } catch {
        // 响应可能已经发出。
      }
    }
  }

  return {
    start,
    dispose,
    handleHttp,
    tick,
    getState,
    saveConfig,
    clearStats,
    recordActivity,
    runSelfcheck,
    refreshCapabilities,
    _internals: { bridge, actor, water, sitting, stats, signals, getConfig: () => config },
  }
}
