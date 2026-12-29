// 久坐状态机：ACCUMULATING → ROUND(n)（持锁，T0/T+2/T+5）→ HIDDEN → RETURNING → 下一轮或 LIGHT。
// 口径 S1：坐着期间打字、动鼠标、滚动、切前台不重置久坐计时，只证明人还在；
// 只有在提醒轮次（含躲开、回来、轻量气泡）中检测到活动信号，才静默重置并记一次起身。

import { pickBubble } from './actions.js'

const LIGHT_INTERVAL_MS = 10 * 60_000
const RENEW_INTERVAL_MS = 3000

export class SittingMachine {
  constructor({ actor, stats, getConfig, now = () => Date.now(), log = () => {} }) {
    this.actor = actor
    this.stats = stats
    this.getConfig = getConfig
    this.now = now
    this.log = log
    this.state = 'ACCUMULATING'
    this.sitStartAt = 0
    this.roundCount = 0
    this.t0 = 0
    this.stageIndex = 0
    this.roundSeq = 0
    this.hiddenUntil = 0
    this.lightNextAt = 0
    this.locked = false
    this.acquiring = false
    this.stageBusy = false
    this.lightBusy = false
    this.debug = false
    this.lastRenewAt = 0
  }

  _stale(seq) {
    return seq !== this.roundSeq || this.state !== 'ROUND'
  }

  startDebug(now) {
    if (this.state !== 'ACCUMULATING' || this.locked) this.resetSilently(now)
    this.debug = true
    this.roundCount = 0
    this.sitStartAt = now - this.getConfig().sitting.thresholdMin * 60_000
  }

  tick(now, gateOpen, activitySignal = false, opts = {}) {
    const cfg = this.getConfig().sitting
    const gate = (gateOpen && cfg.enabled) || this.debug
    if (!gate) {
      if (opts.freeze) this.suspend(now)
      else this.resetSilently(now)
      return
    }
    if (activitySignal && ['ROUND', 'HIDDEN', 'RETURNING', 'LIGHT'].includes(this.state)) {
      this._finishByActivity(now)
      return
    }
    if (this.state === 'ACCUMULATING') {
      if (now - this.sitStartAt >= cfg.thresholdMin * 60_000) {
        this.roundCount = 1
        this._beginRound(now)
      }
      return
    }
    if (this.state === 'ROUND') {
      if (!this.locked) {
        if (!this.acquiring) this._tryAcquireRound(now)
        return
      }
      if (this.stageBusy) return
      // 同喝水：持锁期间定期续期，顺带在几秒内发现用户点击/拖拽造成的抢占。
      if (now - this.lastRenewAt >= RENEW_INTERVAL_MS) {
        this.lastRenewAt = now
        this._renew()
      }
      const delays = cfg.stageDelaysMin
      if (this.stageIndex < delays.length && now >= this.t0 + delays[this.stageIndex] * 60_000) {
        const idx = this.stageIndex++
        this.stageBusy = true
        this._runStage(idx)
          .catch((err) => this.log(`久坐阶段出错：${err?.message ?? err}`))
          .finally(() => {
            this.stageBusy = false
          })
      }
      return
    }
    if (this.state === 'HIDDEN') {
      if (now >= this.hiddenUntil) this._finishHidden(now)
      return
    }
    if (this.state === 'LIGHT') {
      if (!this.lightBusy && now >= this.lightNextAt) this._runLight(now)
    }
  }

  _beginRound(now, alreadyLocked = false) {
    const seq = ++this.roundSeq
    this.state = 'ROUND'
    this.t0 = now
    this.stageIndex = 0
    this.stageBusy = false
    this.locked = alreadyLocked
    this.acquiring = false
    if (alreadyLocked) return
    this._tryAcquireRound(now, seq)
  }

  _tryAcquireRound(now, seq = this.roundSeq) {
    if (this.state !== 'ROUND' || this.locked || this.acquiring) return
    this.acquiring = true
    this.actor
      .acquire('sitting')
      .then((res) => {
        this.acquiring = false
        if (seq !== this.roundSeq || this.state !== 'ROUND') {
          if (res?.ok) this.actor.release('sitting')
          return
        }
        if (res?.ok) {
          this.locked = true
          this.t0 = this.now()
          this.lastRenewAt = 0
          this.log('触发久坐提醒：拿到桌宠占用锁')
        }
        // 拿不到锁：保持 ROUND 等下一 tick 重试，不推进阶段。
      })
      .catch((err) => {
        this.acquiring = false
        this.log(`久坐拿锁出错：${err?.message ?? err}`)
      })
  }

  _renew() {
    const seq = this.roundSeq
    this.actor
      .renew('sitting')
      .then((r) => {
        if (this._stale(seq)) return
        if (r?.reason === 'lock-lost') {
          if (r.cause === 'preempted') this._finishByActivity(this.now())
          else this.resetSilently(this.now())
        }
      })
      .catch((err) => this.log(`久坐续期出错：${err?.message ?? err}`))
  }

  async _runStage(idx) {
    const seq = this.roundSeq
    const text = pickBubble(`sit${idx}`)
    const action = ['sit.stretch', 'sit.move', 'sit.protest'][idx]
    const stageName = ['第 1 级·伸懒腰', '第 2 级·走到屏幕中间活动', '第 3 级·抗议后躲开'][idx]
    this.log(`久坐${stageName}`)
    const handle = (r) => {
      if (r?.reason === 'lock-lost') {
        if (r.cause === 'preempted') this._finishByActivity(this.now())
        else this.resetSilently(this.now())
        return true
      }
      return false
    }

    let r = await this.actor.say(text, { durationMs: 12_000 })
    if (this._stale(seq) || handle(r)) return

    if (idx >= 1) {
      await this.actor.captureHome()
      r = await this.actor.move(this.actor.center, { durationMs: 900 })
      if (this._stale(seq) || handle(r)) return
    }

    r = await this.actor.play(action)
    if (this._stale(seq) || handle(r)) return

    if (idx === 2) {
      r = await this.actor.say(pickBubble('sitLeave'), { durationMs: 6000 })
      if (this._stale(seq) || handle(r)) return
      r = await this.actor.move(this.actor.edge, { durationMs: 1200 })
      if (this._stale(seq) || handle(r)) return
      r = await this.actor.play('sit.hide')
      if (this._stale(seq) || handle(r)) return
      this._completeRound(seq)
    }
  }

  _completeRound(seq) {
    if (seq !== this.roundSeq || this.state !== 'ROUND') return
    this.roundSeq++
    this.state = 'HIDDEN'
    this.locked = false
    this.stageBusy = false
    this.hiddenUntil = this.now() + this.getConfig().hideDurationMin * 60_000
    this.log(`久坐：第 ${this.roundCount} 轮无响应，躲开 ${this.getConfig().hideDurationMin} 分钟`)
    this.actor.release('sitting')
  }

  _finishHidden(now) {
    if (this.debug && this.roundCount === 1) {
      this.debug = false
      this.state = 'ACCUMULATING'
      this.sitStartAt = now
      this.roundCount = 0
      this.roundSeq++
      this.log('调试久坐：一轮结束，回到静默计时')
      return
    }
    this.state = 'RETURNING'
    const seq = ++this.roundSeq
    this.actor
      .acquire('sitting')
      .then(async (res) => {
        if (seq !== this.roundSeq || this.state !== 'RETURNING') {
          if (res?.ok) this.actor.release('sitting')
          return
        }
        if (!res?.ok) {
          this._afterReturn(this.now(), false)
          return
        }
        try {
          await this.actor.move(this.actor.home, { durationMs: 1200 })
          if (seq !== this.roundSeq || this.state !== 'RETURNING') return
          await this.actor.play('sit.return')
          if (seq !== this.roundSeq || this.state !== 'RETURNING') return
          this._afterReturn(this.now(), true)
        } catch (err) {
          this.log(`久坐回来出错：${err?.message ?? err}`)
          if (seq === this.roundSeq && this.state === 'RETURNING') this._afterReturn(this.now(), true)
        } finally {
          // 如果 _afterReturn 没接手这把锁，这里负责释放。
          if (this.actor.owner === 'sitting' && this.actor.held && (this.state === 'LIGHT' || this.state === 'ACCUMULATING')) {
            await this.actor.release('sitting')
          }
        }
      })
      .catch((err) => {
        this.log(`久坐回来拿锁出错：${err?.message ?? err}`)
        if (seq === this.roundSeq && this.state === 'RETURNING') this._afterReturn(this.now(), false)
      })
  }

  _afterReturn(now, alreadyLocked) {
    if (this.roundCount < 3) {
      this.roundCount++
      this._beginRound(now, alreadyLocked)
      return
    }
    this.roundSeq++
    this.state = 'LIGHT'
    this.locked = false
    this.lightNextAt = now + LIGHT_INTERVAL_MS
    this.log('久坐：连续 3 轮无活动响应，降级为轻量气泡')
    if (alreadyLocked) this.actor.release('sitting')
  }

  _finishByActivity(now) {
    const wasDebug = this.debug
    this.roundSeq++
    this.state = 'ACCUMULATING'
    this.sitStartAt = now
    this.roundCount = 0
    this.locked = false
    this.debug = false
    this.stageBusy = false
    this.lightBusy = false
    this.actor.stop('sitting')
    this.actor.returnHome('sitting').catch(() => {})
    if (!wasDebug) this.stats.record('stand', now)
    this.log(wasDebug ? '调试久坐：检测到活动信号，静默收尾' : '久坐：检测到活动信号，静默重置')
  }

  _runLight(now) {
    this.lightBusy = true
    const seq = this.roundSeq
    this.actor
      .acquire('sitting')
      .then(async (res) => {
        if (seq !== this.roundSeq || this.state !== 'LIGHT') {
          if (res?.ok) this.actor.release('sitting')
          this.lightBusy = false
          return
        }
        if (!res?.ok) {
          this.lightBusy = false
          return
        }
        try {
          await this.actor.say(pickBubble('sitLight'), { durationMs: 8000 })
        } finally {
          await this.actor.release('sitting')
          this.lightBusy = false
        }
        if (seq === this.roundSeq && this.state === 'LIGHT') this.lightNextAt = this.now() + LIGHT_INTERVAL_MS
      })
      .catch((err) => {
        this.lightBusy = false
        this.log(`久坐轻量气泡出错：${err?.message ?? err}`)
      })
  }

  /** 总闸关闭/睡眠/区间外：静默停止，清气泡、释放锁、不记起身，重新开始计时。 */
  resetSilently(now) {
    const had = this.state !== 'ACCUMULATING' || this.locked || this.debug
    this.roundSeq++
    this.state = 'ACCUMULATING'
    this.sitStartAt = now
    this.roundCount = 0
    this.locked = false
    this.acquiring = false
    this.debug = false
    this.stageBusy = false
    this.lightBusy = false
    if (had) this.actor.stop('sitting')
  }

  /** 总闸临时关闭时冻结已坐时长；进行中的轮次仍静默收尾。 */
  suspend(now) {
    const had = this.state !== 'ACCUMULATING' || this.locked || this.debug
    this.roundSeq++
    this.state = 'ACCUMULATING'
    this.sitStartAt = Math.min(this.sitStartAt, now)
    this.roundCount = 0
    this.locked = false
    this.acquiring = false
    this.debug = false
    this.stageBusy = false
    this.lightBusy = false
    this.hiddenUntil = 0
    if (had) this.actor.stop('sitting')
  }

  dispose(now = this.now()) {
    this.resetSilently(now)
  }

  /** 落盘用：重启后只恢复计时中与躲开态；提醒轮次无法续演，按新轮次重新累积。 */
  persist(now = this.now()) {
    const resumable = this.state === 'ACCUMULATING' || this.state === 'HIDDEN'
    return {
      state: resumable ? this.state : 'ACCUMULATING',
      sitStartAt: resumable ? this.sitStartAt : now,
      hiddenUntil: this.state === 'HIDDEN' ? this.hiddenUntil : 0,
    }
  }

  restore(saved, now = this.now()) {
    if (!saved || typeof saved !== 'object') return
    this.roundSeq++
    this.locked = false
    this.acquiring = false
    this.debug = false
    this.stageBusy = false
    this.lightBusy = false
    this.roundCount = 0
    if (saved.state === 'HIDDEN' && Number.isFinite(saved.hiddenUntil) && saved.hiddenUntil > now) {
      this.state = 'HIDDEN'
      this.hiddenUntil = saved.hiddenUntil
      return
    }
    this.state = 'ACCUMULATING'
    this.hiddenUntil = 0
    this.sitStartAt = Number.isFinite(saved.sitStartAt) ? saved.sitStartAt : now
  }

  snapshot(now = this.now()) {
    const thresholdMs = this.getConfig().sitting.thresholdMin * 60_000
    return {
      state: this.state,
      locked: this.locked,
      debug: this.debug,
      roundCount: this.roundCount,
      msToThreshold: this.state === 'ACCUMULATING' ? Math.max(0, this.sitStartAt + thresholdMs - now) : 0,
      hiddenUntil: this.state === 'HIDDEN' ? this.hiddenUntil : 0,
      lightNextAt: this.state === 'LIGHT' ? this.lightNextAt : 0,
    }
  }
}
