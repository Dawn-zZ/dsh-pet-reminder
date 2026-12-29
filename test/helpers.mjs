export class FakeActor {
  constructor() {
    this.held = false
    this.owner = null
    this.home = { x: 0.18, y: 0.78 }
    this.edge = { x: 0.12, y: 0.5 }
    this.center = { x: 0.5, y: 0.5 }
    this.calls = []
    this.hasHomePose = false
    this.movedAway = false
    this.preemptNext = false
    this.preemptCause = 'preempted'
    this.auto = true
  }

  async acquire(owner) {
    if (this.held && this.owner !== owner) return { ok: false, reason: 'busy' }
    if (this.held) return { ok: true, reused: true }
    this.held = true
    this.owner = owner
    return { ok: true, lockId: 'fake-lock' }
  }

  async release(owner) {
    if (this.owner === owner) {
      this.held = false
      this.owner = null
    }
    return { ok: true }
  }

  async renew(owner) {
    if (this.owner !== owner) return { ok: true, skipped: true }
    return this._maybePreempt() ?? { ok: true }
  }

  async stop(owner) {
    this.calls.push(['stop', owner])
    if (this.owner === owner) {
      this.held = false
      this.owner = null
    }
    return { ok: true }
  }

  _maybePreempt() {
    if (!this.preemptNext) return null
    this.preemptNext = false
    this.held = false
    this.owner = null
    return { ok: false, reason: 'lock-lost', cause: this.preemptCause }
  }

  async say(text) {
    this.calls.push(['say', text])
    return this._maybePreempt() ?? { ok: true }
  }

  async move(pos) {
    this.calls.push(['move', pos])
    const r = this._maybePreempt()
    if (!r && pos === this.home) this.movedAway = false
    else if (!r && (pos === this.center || pos === this.edge)) this.movedAway = true
    return r ?? { ok: true }
  }

  async captureHome() {
    this.calls.push(['captureHome'])
    this.hasHomePose = true
    return this.home
  }

  async returnHome(owner) {
    if (!this.movedAway || !this.hasHomePose) return { ok: true, skipped: true }
    this.calls.push(['returnHome', owner])
    return this.move(this.home)
  }

  async play(actionKey) {
    this.calls.push(['play', actionKey])
    return this._maybePreempt() ?? { ok: true, name: actionKey }
  }

  async clearBubble() {
    this.calls.push(['clear'])
    return this._maybePreempt() ?? { ok: true }
  }
}

export function fakeStats() {
  const data = { water: 0, stand: 0, miss: 0 }
  return {
    data,
    record(kind) {
      data[kind] += 1
    },
    summary() {
      return { ...data }
    },
  }
}

export async function flush(n = 20) {
  for (let i = 0; i < n; i++) await Promise.resolve()
}

export function callsOf(actor, kind) {
  return actor.calls.filter((c) => c[0] === kind).map((c) => c[1])
}

import assert from 'node:assert/strict'
import { BUBBLES } from '../src/domain/actions.js'

export function assertBubble(calls, key) {
  const list = BUBBLES[key] ?? []
  assert.equal(calls.length, 1, `期望 1 条气泡，实际 ${JSON.stringify(calls)}`)
  assert.ok(list.includes(calls[0]), `${key} 台词池里没有：${calls[0]}`)
}
