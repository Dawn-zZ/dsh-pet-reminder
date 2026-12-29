// 单宠演员：同一时刻只做一件事、只持一把 dsh-pet 占用锁。
// 喝水优先于久坐；拿不到锁就返回 busy，由状态机下个 tick 重试，不补演积压。

import { ACTIONS } from './actions.js'

export class Actor {
  constructor(bridge, { log = () => {} } = {}) {
    this.bridge = bridge
    this.log = log
    this.owner = null
    this.held = null
    this.chain = Promise.resolve()
    this.home = { x: 0.5, y: 0.5 }
    this.edge = { x: 0.12, y: 0.5 }
    this.center = { x: 0.5, y: 0.5 }
    this.hasHomePose = false
    this.movedAway = false
  }

  setHome(pose) {
    if (pose && Number.isFinite(pose.x) && Number.isFinite(pose.y)) {
      this.home = { x: pose.x, y: pose.y }
      this.hasHomePose = true
    }
  }

  /** 走位前读取桌面端实况，记住用户放宠物的真实原位；读不到就保持默认，不硬猜。 */
  async captureHome() {
    const r = await this.bridge.getPose?.()
    if (r?.ok && Number.isFinite(r.x) && Number.isFinite(r.y)) {
      this.setHome(r)
      return this.home
    }
    this.log(`读取原位失败（${r?.reason ?? 'pose-unavailable'}）：沿用上次实况或默认坐标`)
    return null
  }

  /** 点击完成/主动记录等提前收尾时，把宠物送回原位；没离开过或拿不到锁就静默跳过。 */
  async returnHome(owner, { durationMs = 900 } = {}) {
    if (!this.movedAway || !this.hasHomePose) return { ok: true, skipped: true }
    const res = await this.acquire(owner)
    if (!res?.ok) return res
    try {
      return await this.move(this.home, { durationMs })
    } finally {
      await this.release(owner)
    }
  }

  _enqueue(fn) {
    const p = this.chain.then(fn, fn)
    this.chain = p.catch(() => {})
    return p
  }

  async acquire(owner) {
    return this._enqueue(async () => {
      if (this.held) {
        return this.owner === owner ? { ok: true, reused: true } : { ok: false, reason: 'busy' }
      }
      const r = await this.bridge.lock()
      if (r?.ok) {
        this.held = r.lockId
        this.owner = owner
        return { ok: true, lockId: r.lockId }
      }
      return { ok: false, reason: r?.reason ?? 'unknown', cause: r?.cause }
    })
  }

  _withLock(fn) {
    return this._enqueue(async () => {
      if (!this.held) return { ok: false, reason: 'no-lock' }
      const lockId = this.held
      const r = await fn(lockId)
      if (r?.ok === false && r.reason === 'lock-lost') {
        const cause = r.cause ?? 'unknown'
        this.held = null
        this.owner = null
        return { ok: false, reason: 'lock-lost', cause }
      }
      return r
    })
  }

  async say(text, { durationMs = 10_000 } = {}) {
    const r = await this._withLock((lockId) => this.bridge.broadcast(text, { lockId, durationMs }))
    this.log(r?.ok ? `气泡：${text}` : `气泡未显示（${r?.reason ?? 'unknown'}）：${text}`)
    return r
  }

  async clearBubble() {
    return this._withLock((lockId) => this.bridge.clearBubble(lockId))
  }

  async move(pos, { mode = 'spring', durationMs = 900 } = {}) {
    const where = pos === this.center ? '屏幕中间' : pos === this.edge ? '屏幕边上' : pos === this.home ? '原位' : `(${pos.x}, ${pos.y})`
    const r = await this._withLock((lockId) => this.bridge.position({ x: pos.x, y: pos.y, mode, duration: durationMs }, lockId))
    if (r?.ok) {
      if (pos === this.home) this.movedAway = false
      else if (pos === this.center || pos === this.edge) this.movedAway = true
      this.log(`走位：${where}`)
    } else {
      this.log(`走位失败（${r?.reason ?? 'unknown'}）：${where}`)
    }
    return r
  }

  async play(actionKey) {
    const names = ACTIONS[actionKey] ?? []
    return this._withLock(async (lockId) => {
      let last = { ok: false, reason: 'no-animation' }
      for (const name of names) {
        const r = await this.bridge.anim(name, lockId)
        if (r?.ok) {
          this.log(`动作：${name}`)
          return { ok: true, name }
        }
        last = r ?? last
        if (r?.reason === 'lock-lost' || r?.reason === 'network' || r?.reason === 'no-origin') break
      }
      this.log(`动作播放失败（${last.reason ?? 'no-animation'}）：${actionKey}`)
      return { ok: false, reason: last.reason ?? 'no-animation', name: names[0] }
    })
  }

  async release(owner) {
    return this._enqueue(async () => {
      if (!this.held || this.owner !== owner) return { ok: true, skipped: true }
      const lockId = this.held
      this.held = null
      this.owner = null
      return this.bridge.release(lockId)
    })
  }

  /** 续期并顺带探测占用是否已被用户抢占（点击/拖拽/隐藏/关闭）。 */
  async renew(owner) {
    return this._enqueue(async () => {
      if (!this.held || this.owner !== owner) return { ok: true, skipped: true }
      const r = await this.bridge.lock(this.held)
      if (r?.ok === false && r.reason === 'lock-lost') {
        this.held = null
        this.owner = null
        return { ok: false, reason: 'lock-lost', cause: r.cause }
      }
      return r
    })
  }

  /** 收尾：先清掉自己的气泡再释放锁。 */
  async stop(owner) {
    return this._enqueue(async () => {
      if (!this.held || this.owner !== owner) return { ok: true, skipped: true }
      const lockId = this.held
      try {
        await this.bridge.clearBubble(lockId)
      } catch {
        // 清不掉也继续释放锁。
      }
      this.held = null
      this.owner = null
      return this.bridge.release(lockId)
    })
  }
}
