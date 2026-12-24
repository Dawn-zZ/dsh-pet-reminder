// 唯一接触 DSH 宿主服务与 dsh-pet HTTP 接口的 Host 适配层。
// 业务逻辑只依赖这个门面；dsh-pet 改接口时只改这里。
//
// dsh-pet 接口契约见 https://github.com/PC2005-cloud/dsh-pet/blob/main/openapi.yaml
// 已按 0.4.14 的安装源码逐项核对；失败可能是 HTTP 200 + {ok:false,reason}，也可能是非 JSON 的 404。

const PREFIX = '/dsh-pet-7340'
const LOCK_TTL_MS = 60_000

const ROUTE_PROBES = [
  ['state', 'GET', '/state', {}, undefined],
  ['pose', 'GET', '/pose', { pet: '__probe__' }, undefined],
  ['lock', 'POST', '/lock', {}, {}],
  ['release', 'POST', '/lock/release', {}, {}],
  ['anim', 'POST', '/anim', {}, {}],
  ['playback', 'GET', '/playback/__probe__', {}, undefined],
  ['broadcast', 'POST', '/broadcast', {}, {}],
  ['bubbleClear', 'POST', '/bubble/clear', {}, {}],
  ['position', 'POST', '/position', {}, {}],
  ['menuSet', 'POST', '/menu/item', {}, {}],
  ['menuEvents', 'GET', '/menu/events', {}, undefined],
  ['menuClear', 'DELETE', '/menu/item', {}, undefined],
]

export const CAPABILITY_IMPACT = Object.freeze({
  state: '读不到桌宠状态；不影响提醒',
  pose: '拿不到桌面端原位；回来时只能回到屏幕中间',
  lock: '拿不到占用锁；喝水与久坐动作全部不可用',
  release: '释放不了占用锁；可能挡住宠物自己的交互',
  anim: '动作不可用；降级为只显示气泡',
  playback: '拿不到播完回执；当前实现不强依赖',
  broadcast: '气泡不可用；提醒无法显示和朗读',
  bubbleClear: '撤销不了气泡；可能留下上一条提醒',
  position: '不能移动宠物；跳过走位只留气泡和动作',
  menuSet: '右键菜单注册不了；临时暂停只能去设置面板或改配置',
  menuEvents: '收不到右键菜单点击；暂停与「我喝水了」菜单不可用',
  menuClear: '停用时清不掉自己的菜单项',
})

export const CAPABILITY_LABEL = Object.freeze({
  state: '读取桌宠状态',
  pose: '读取桌宠坐标',
  lock: '占用动作锁',
  release: '释放动作锁',
  anim: '播放桌宠动作',
  playback: '动作播完回执',
  broadcast: '弹出提醒气泡',
  bubbleClear: '清除提醒气泡',
  position: '移动桌宠位置',
  menuSet: '注册右键菜单',
  menuEvents: '接收菜单点击',
  menuClear: '清理右键菜单',
})

export const CAPABILITY_DESC = Object.freeze({
  state: '读取桌宠当前状态和在线实例，用于自检确认宠物在线。',
  pose: '读取桌宠在屏幕上的实时坐标，提醒结束后可回到原位。',
  lock: '提醒时独占桌宠动作权，防止多个插件同时抢同一只宠物。',
  release: '动作结束后归还占用锁，让桌宠恢复自己的行为。',
  anim: '播放递水、示范喝水、敲屏幕、扔水壶等动作。',
  playback: '查询动画是否播完，用来确认动作确实播过。',
  broadcast: '在桌宠旁弹气泡并可选朗读，是提醒文字的显示通道。',
  bubbleClear: '清掉上一条气泡，避免连续提醒时文字叠在一起。',
  position: '把桌宠移动到屏幕中间或屏幕边上，配合升级动作。',
  menuSet: '向桌宠右键菜单写入暂停和「我喝水了」入口。',
  menuEvents: '接收右键菜单的点击通知，暂停和「我喝水了」靠它触发。',
  menuClear: '插件停用时删掉自己注册过的菜单项，不留残留。',
})

export const REASON_LABEL = Object.freeze({
  ok: '正常',
  unknown: '未返回有效响应',
  'relay-offline': '设置页面未连接',
  'relay-timeout': '请求超时',
  'relay-error': '中继异常',
  network: '网络异常',
  'http-401': '未登录（401）',
  'http-403': '无权限（403）',
  'http-404': '接口不存在（404）',
  'no-origin': '宿主地址不可用',
  'no-surface': '无可用显示端',
})

export class PetBridge {
  constructor({ getOrigin, getPetId = () => 'main', getSurfacePref = () => 'auto', fetchImpl = globalThis.fetch, relay = null }) {
    this.getOrigin = getOrigin
    this.getPetId = getPetId
    this.getSurfacePref = getSurfacePref
    this.fetchImpl = fetchImpl
    this.relay = relay
    this.relayOnly = false
    this.surface = getSurfacePref() === 'desktop' ? 'desktop' : 'web'
    this.capabilities = null
  }

  get petId() {
    return this.getPetId()
  }

  async raw(method, path, query = {}, body, timeoutMs = 8000) {
    let url
    try {
      url = new URL(PREFIX + path, this.getOrigin())
    } catch (err) {
      return { ok: false, reason: 'no-origin', message: err?.message ?? String(err) }
    }
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
    }
    // DSH 的 webServer 路由默认要求会话 Cookie；Host 进程没有 Cookie，直接 fetch 会得到 401。
    // 此时改走同源页面里的 client.js 中继：页面持有会话，且中继只转发本适配层给出的 URL。
    if (this.relayOnly && this.relay) return this.viaRelay(method, url.href, body, timeoutMs)
    let res
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      if (this.relay) return this.viaRelay(method, url.href, body, timeoutMs)
      return { ok: false, reason: 'network', message: err?.message ?? String(err) }
    }
    let text = ''
    try {
      text = await res.text()
    } catch (err) {
      return { ok: false, reason: 'network', message: err?.message ?? String(err) }
    }
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { ok: false, reason: `http-${res.status}`, message: text.slice(0, 200) }
    }
    if ((res.status === 401 || res.status === 403) && this.relay) {
      this.relayOnly = true
      return this.viaRelay(method, url.href, body, timeoutMs)
    }
    if (parsed && typeof parsed === 'object') parsed.__httpStatus = res.status
    return parsed
  }

  async viaRelay(method, url, body, timeoutMs) {
    let out
    try {
      out = await this.relay(method, url, body, timeoutMs)
    } catch (err) {
      return { ok: false, reason: 'relay-error', message: err?.message ?? String(err) }
    }
    if (!out || out.offline) return { ok: false, reason: 'relay-offline' }
    const status = Number(out.status) || 0
    if (status === 0) return { ok: false, reason: 'relay-timeout', message: String(out.text ?? '').slice(0, 200) }
    try {
      const parsed = JSON.parse(out.text)
      if (parsed && typeof parsed === 'object') parsed.__httpStatus = status
      return parsed
    } catch {
      return { ok: false, reason: `http-${status}`, message: String(out.text ?? '').slice(0, 200) }
    }
  }

  /** 带 surface 的调用：auto 模式下遇到 pet-not-displayed 自动换另一端重试一次。 */
  async petCall(method, path, query = {}, body, timeoutMs = 8000) {
    const pref = this.getSurfacePref()
    if (pref !== 'auto') this.surface = pref
    else if (this.surface !== 'web' && this.surface !== 'desktop') this.surface = 'web'
    const first = this.surface
    const surfaces = pref === 'auto' ? [first, first === 'web' ? 'desktop' : 'web'] : [first]
    let last = { ok: false, reason: 'no-surface' }
    for (const surface of surfaces) {
      const r = await this.raw(method, path, { ...query, surface }, body, timeoutMs)
      last = r
      if (r?.ok === false && r.reason === 'pet-not-displayed') continue
      if (surface !== this.surface && r?.ok !== false) this.surface = surface
      return r
    }
    return last
  }

  /** 启动/恢复时的无害能力探测：用缺参数的校验请求确认路由存在，不真正锁宠、不弹气泡。 */
  async probe() {
    const interfaces = {}
    let reachable = false
    for (const [name, method, path, query, body] of ROUTE_PROBES) {
      const r = await this.raw(method, path, query, body, 3500)
      // dsh-pet 的 /state 直接返回状态快照（没有 ok 字段），但 HTTP 200 的 JSON 已证明路由存在。
      const exists = r?.__httpStatus === 200 || (typeof r?.ok === 'boolean' && !/^(http-|relay-|client-)/.test(String(r.reason ?? '')))
      if (exists) reachable = true
      interfaces[name] = { ok: exists, reason: exists ? 'ok' : r?.reason ?? 'unknown' }
    }
    const missing = Object.entries(interfaces).filter(([, v]) => !v.ok).map(([k]) => k)
    this.capabilities = { reachable, interfaces, missing, probedAt: Date.now() }
    return this.capabilities
  }

  async getPose() {
    return this.raw('GET', '/pose', { pet: this.petId }, undefined, 3000)
  }

  async lock(lockId) {
    // dsh-pet 0.4.14 契约：POST /lock 不带 lockId 才是新建占用，带 lockId 是续期。
    // 锁编号由宿主生成并在响应里返回，下游 /anim、/broadcast 等都得带这个编号。
    const body = lockId ? { lockId } : { ttl: LOCK_TTL_MS }
    const r = await this.petCall('POST', '/lock', { pet: this.petId }, body)
    return r
  }

  async release(lockId) {
    return this.raw('POST', '/lock/release', { pet: this.petId }, { lockId })
  }

  async anim(name, lockId) {
    return this.petCall('POST', '/anim', { pet: this.petId, lock: lockId }, { name })
  }

  async broadcast(text, { lockId, durationMs = 10_000 } = {}) {
    const query = { pet: this.petId }
    if (lockId) query.lock = lockId
    return this.petCall('POST', '/broadcast', query, { text, duration: durationMs, anim: false, speak: true })
  }

  async clearBubble(lockId) {
    const query = { pet: this.petId }
    if (lockId) query.lock = lockId
    return this.petCall('POST', '/bubble/clear', query)
  }

  async position({ x, y, mode = 'spring', duration = 900 }, lockId) {
    return this.petCall('POST', '/position', { pet: this.petId, lock: lockId }, { x, y, mode, duration })
  }

  async menuSet(owner, labels) {
    return this.raw('POST', '/menu/item', {}, { owner, labels })
  }

  async menuEvents(owner, wait = 10_000) {
    return this.raw('GET', '/menu/events', { owner, wait }, undefined, wait + 5000)
  }

  async menuClear(owner) {
    return this.raw('DELETE', '/menu/item', { owner })
  }
}
