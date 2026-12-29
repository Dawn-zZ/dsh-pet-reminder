// 喝水状态机：IDLE → ACTIVE（持锁，阶梯 T0/T+1/T+2/T+5）→ DRINK 或 MISSED/HIDDEN → IDLE。
// 点击宠物 = 占用锁被 preempted = 已喝水；不是暂停。
// 业务只依赖注入的 actor 门面与 stats，不直接接触 dsh-pet。

import { pickBubble } from './actions.js'

const RENEW_INTERVAL_MS = 3000

export class WaterMachine {
  constructor({ actor, stats, getConfig, now = () => Date.now(), log = () => {} }) {
    this.actor = actor
    this.stats = stats
    this.getConfig = getConfig
    this.now = now
    this.log = log
    this.state = 'IDLE'
    this.nextWaterAt = 0
    this.t0 = 0
    this.stageIndex = 0
    this.roundSeq = 0
    this.hiddenUntil = 0
    this.debug = false
    this.locked = false
    this.stageBusy = false
    this.lastRenewAt = 0
  }

  _intervalMs() {
    return this.getConfig().water.intervalMin * 60_000
  }

  _stale(seq) {
    return seq !== this.roundSeq || this.state !== 'ACTIVE'
  }

  startDebug(now) {
    if (this.state !== 'IDLE' || this.locked) this.resetSilently(now)
    this.debug = true
    this.nextWaterAt = now
  }

  tick(now, gateOpen, opts = {}) {
    const cfg = this.getConfig().water
    const gate = (gateOpen && cfg.enabled) || this.debug
    if (!gate) {
      if (opts.freeze) this.suspend(now)
      else this.resetSilently(now)
      return
    }
    if (this.state === 'IDLE') {
      if (this.nextWaterAt <= now) this._startRound(now)
      return
    }
    if (this.state === 'ACTIVE') {
      if (!this.locked || this.stageBusy) return
      // 持锁期间定期续期，顺带在几秒内发现用户点击/拖拽造成的抢占；
      // 否则要等下一级阶段（T+1 分钟）调用才会拿到 lock-lost。
      if (now - this.lastRenewAt >= RENEW_INTERVAL_MS) {
        this.lastRenewAt = now
        this._renew()
      }
      const delays = cfg.stageDelaysMin
      if (this.stageIndex < delays.length && now >= this.t0 + delays[this.stageIndex] * 60_000) {
        const idx = this.stageIndex++
        this.stageBusy = true
        this._runStage(idx)
          .catch((err) => this.log(`喝水阶段出错：${err?.message ?? err}`))
          .finally(() => {
            this.stageBusy = false
          })
      }
      return
    }
    if (this.state === 'HIDDEN' && now >= this.hiddenUntil) {
      this._finishHidden(now)
    }
  }

  _renew() {
    const seq = this.roundSeq
    this.actor
      .renew('water')
      .then((r) => {
        if (this._stale(seq)) return
        if (r?.reason === 'lock-lost') this._handleLockLost(r, this.now())
      })
      .catch((err) => this.log(`喝水续期出错：${err?.message ?? err}`))
  }

  _startRound(now) {
    const seq = ++this.roundSeq
    this.state = 'ACTIVE'
    this.t0 = now
    this.stageIndex = 0
    this.locked = false
    this.stageBusy = false
    this.lastRenewAt = 0
    this.actor
      .acquire('water')
      .then((res) => {
        if (seq !== this.roundSeq || this.state !== 'ACTIVE') {
          if (res?.ok) this.actor.release('water')
          return
        }
        if (res?.ok) {
          this.locked = true
          this.t0 = this.now()
          this.log('触发喝水提醒：拿到桌宠占用锁')
          return
        }
        // 拿不到锁：本轮不演，过一会儿重试；不记错过。
        this.state = 'IDLE'
        this.locked = false
        this.roundSeq++
        this.nextWaterAt = this.now() + (res?.reason === 'busy' || res?.reason === 'locked' ? 1000 : 5000)
      })
      .catch((err) => {
        this.log(`喝水拿锁出错：${err?.message ?? err}`)
        if (seq === this.roundSeq) {
          this.state = 'IDLE'
          this.locked = false
          this.roundSeq++
          this.nextWaterAt = this.now() + 5000
        }
      })
  }

  async _runStage(idx) {
    const seq = this.roundSeq
    const text = pickBubble(`water${idx}`)
    const action = ['water.offer', 'water.demo', 'water.knock', 'water.throw'][idx]
    const stageName = ['第 1 级·递水壶催喝', '第 2 级·示范喝水', '第 3 级·走到屏幕中间敲屏幕', '第 4 级·扔大水壶后躲开'][idx]
    this.log(`喝水${stageName}`)
    const handle = (r) => {
      if (r?.reason === 'lock-lost') {
        this._handleLockLost(r, this.now())
        return true
      }
      return false
    }

    let r = await this.actor.say(text, { durationMs: 12_000 })
    if (this._stale(seq) || handle(r)) return

    if (idx === 2) {
      await this.actor.captureHome()
      r = await this.actor.move(this.actor.center, { durationMs: 900 })
      if (this._stale(seq) || handle(r)) return
    }

    r = await this.actor.play(action)
    if (this._stale(seq) || handle(r)) return

    if (idx === 3) {
      r = await this.actor.move(this.actor.edge, { durationMs: 1200 })
      if (this._stale(seq) || handle(r)) return
      r = await this.actor.say(pickBubble('waterLeave'), { durationMs: 6000 })
      if (this._stale(seq) || handle(r)) return
      r = await this.actor.play('water.hide')
      if (this._stale(seq) || handle(r)) return
      this._completeMiss(this.now())
    }
  }

  _handleLockLost(r, now) {
    if (this.state !== 'ACTIVE') return
    if (r?.cause === 'preempted') {
      this._handlePreempted(now)
      return
    }
    this.resetSilently(now)
  }

  _handlePreempted(now) {
    if (this.state !== 'ACTIVE') return
    const wasDebug = this.debug
    this.roundSeq++
    this.state = 'IDLE'
    this.locked = false
    this.debug = false
    this.stageBusy = false
    this.nextWaterAt = now + this._intervalMs()
    if (!wasDebug) this.stats.record('water', now)
    this.log(wasDebug ? '调试喝水：被点击，判定完成' : '喝水：被点击，判定完成')
    this.actor.stop('water')
    this._cheer()
  }

  /** 右键「我喝水了」：主动记一次喝水并从现在重新计时；若提醒进行中则按完成收尾。 */
  recordDrink(now = this.now()) {
    if (this.state === 'ACTIVE') {
      this._handlePreempted(now)
      return
    }
    this.roundSeq++
    this.state = 'IDLE'
    this.locked = false
    this.debug = false
    this.stageBusy = false
    this.nextWaterAt = now + this._intervalMs()
    this.actor.stop('water')
    this.stats.record('water', now)
    this.log('主动记录喝水：已记一次，从现在重新计时')
    this._cheer()
  }

  _cheer() {
    this.actor
      .returnHome('water')
      .then(async (res) => {
        if (!res?.ok) return
        const held = await this.actor.acquire('water')
        if (!held?.ok) return
        try {
          await this.actor.say(pickBubble('waterDone', {
            n: this.stats.summary().water,
            goal: this.getConfig().water.goalCups,
          }), { durationMs: 6000 })
        } finally {
          await this.actor.release('water')
        }
      })
      .catch(() => {})
  }

  _completeMiss(now) {
    if (this.state !== 'ACTIVE') return
    const wasDebug = this.debug
    this.roundSeq++
    this.state = 'HIDDEN'
    this.locked = false
    this.stageBusy = false
    this.hiddenUntil = now + this.getConfig().hideDurationMin * 60_000
    if (!wasDebug) this.stats.record('miss', now)
    this.log(wasDebug ? '调试喝水：本轮无响应，已收尾' : '喝水：本轮无响应，记一次错过')
    this.actor.release('water')
  }

  _finishHidden(now) {
    this.debug = false
    this.state = 'IDLE'
    this.nextWaterAt = now + this._intervalMs()
    const seq = ++this.roundSeq
    this.actor
      .acquire('water')
      .then(async (res) => {
        if (seq !== this.roundSeq) {
          if (res?.ok) this.actor.release('water')
          return
        }
        if (!res?.ok) return
        try {
          await this.actor.move(this.actor.home, { durationMs: 1200 })
          if (seq !== this.roundSeq) return
          await this.actor.play('water.return')
        } finally {
          await this.actor.release('water')
        }
      })
      .catch((err) => this.log(`喝水回来出错：${err?.message ?? err}`))
  }

  /** 总闸关闭/睡眠/区间外：静默停止，清气泡、释放锁、不记错过，重新计时。 */
  resetSilently(now) {
    const had = this.state !== 'IDLE' || this.locked || this.debug
    this.roundSeq++
    this.state = 'IDLE'
    this.locked = false
    this.debug = false
    this.stageBusy = false
    this.nextWaterAt = now + this._intervalMs()
    if (had) {
      this.actor.stop('water')
      this.actor.returnHome('water').catch(() => {})
    }
  }

  /** 总闸临时关闭时冻结倒计时，不把剩余时间重置成一整段；进行中的轮次仍静默收尾。 */
  suspend(now) {
    const had = this.state !== 'IDLE' || this.locked || this.debug
    this.roundSeq++
    this.state = 'IDLE'
    this.locked = false
    this.debug = false
    this.stageBusy = false
    this.hiddenUntil = 0
    this.nextWaterAt = Math.max(this.nextWaterAt, now)
    if (had) {
      this.actor.stop('water')
      this.actor.returnHome('water').catch(() => {})
    }
  }

  dispose(now = this.now()) {
    this.resetSilently(now)
  }

  /** 落盘用：重启后只恢复等待/躲开态；提醒进行中的轮次无法续演，按整段间隔重新排。 */
  persist(now = this.now()) {
    const active = this.state === 'ACTIVE'
    return {
      state: active ? 'IDLE' : this.state,
      nextWaterAt: active ? now + this._intervalMs() : this.nextWaterAt,
      hiddenUntil: this.state === 'HIDDEN' ? this.hiddenUntil : 0,
    }
  }

  restore(saved, now = this.now()) {
    if (!saved || typeof saved !== 'object') return
    this.roundSeq++
    this.locked = false
    this.debug = false
    this.stageBusy = false
    if (saved.state === 'HIDDEN' && Number.isFinite(saved.hiddenUntil) && saved.hiddenUntil > now) {
      this.state = 'HIDDEN'
      this.hiddenUntil = saved.hiddenUntil
      this.nextWaterAt = 0
      return
    }
    this.state = 'IDLE'
    this.hiddenUntil = 0
    this.nextWaterAt = Number.isFinite(saved.nextWaterAt) ? Math.max(saved.nextWaterAt, now) : now + this._intervalMs()
  }

  snapshot(now = this.now()) {
    return {
      state: this.state,
      locked: this.locked,
      debug: this.debug,
      nextWaterAt: this.nextWaterAt,
      hiddenUntil: this.state === 'HIDDEN' ? this.hiddenUntil : 0,
      msToNext: Math.max(0, this.nextWaterAt - now),
    }
  }
}
