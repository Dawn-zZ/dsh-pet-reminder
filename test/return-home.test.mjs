import test from 'node:test'
import assert from 'node:assert/strict'
import { Actor } from '../src/domain/actor.js'
import { WaterMachine } from '../src/domain/water.js'
import { SittingMachine } from '../src/domain/sitting.js'
import { DEFAULT_CONFIG } from '../src/domain/config.js'
import { FakeActor, fakeStats, flush, callsOf } from './helpers.mjs'

const MIN = 60_000

test('Actor：走位前读取 /pose 原位，提前收尾重新拿锁送回原位并释放', async () => {
  const events = []
  let pose = { ok: true, petId: 'main', x: 0.23, y: 0.81, facing: 'right', updatedAt: 1 }
  const bridge = {
    getPose: async () => pose,
    lock: async () => ({ ok: true, lockId: 'lk' }),
    release: async () => { events.push(['release']); return { ok: true } },
    position: async (p) => { events.push(['position', p.x, p.y]); return { ok: true } },
    broadcast: async () => ({ ok: true }),
    clearBubble: async () => ({ ok: true }),
    anim: async (name) => ({ ok: true, name }),
  }
  const actor = new Actor(bridge, { log: () => {} })
  const home = await actor.captureHome()
  assert.deepEqual(home, { x: 0.23, y: 0.81 })
  assert.equal(actor.hasHomePose, true)
  assert.equal(await actor.acquire('water').then((r) => r.ok), true)
  await actor.move(actor.center)
  assert.equal(actor.movedAway, true)
  await actor.stop('water')
  const r = await actor.returnHome('water')
  assert.equal(r.ok, true)
  assert.deepEqual(events.filter((e) => e[0] === 'position'), [['position', 0.5, 0.5], ['position', 0.23, 0.81]])
  assert.equal(actor.movedAway, false)
  assert.ok(!actor.held, '归位后释放锁，干杯气泡可以再拿锁')

  pose = { ok: false, reason: 'pose-unavailable' }
  assert.equal(await actor.returnHome('water').then((r) => r.skipped), true)
})

test('喝水：第 3 级后点击判定完成，先归位再弹干杯', async () => {
  const clock = { now: 0 }
  const actor = new FakeActor()
  const water = new WaterMachine({ actor, stats: fakeStats(), getConfig: () => DEFAULT_CONFIG, now: () => clock.now })
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  clock.now = 1 * MIN
  water.tick(clock.now, true)
  await flush(40)
  clock.now = 2 * MIN
  water.tick(clock.now, true)
  await flush(40)
  assert.deepEqual(callsOf(actor, 'move'), [actor.center])
  assert.equal(actor.movedAway, true)
  actor.calls.length = 0

  actor.preemptNext = true
  water.tick(2 * MIN + 3000, true)
  await flush(60)
  assert.equal(water.state, 'IDLE')
  assert.deepEqual(callsOf(actor, 'returnHome'), ['water'])
  const moves = callsOf(actor, 'move')
  assert.deepEqual(moves, [actor.home])
  assert.ok(actor.calls.findIndex(([k]) => k === 'move') < actor.calls.findIndex(([k]) => k === 'say'))
  assert.equal(actor.movedAway, false)
})

test('喝水：第 3 级后右键「我喝水了」，同样先归位再弹干杯', async () => {
  const clock = { now: 0 }
  const actor = new FakeActor()
  const water = new WaterMachine({ actor, stats: fakeStats(), getConfig: () => DEFAULT_CONFIG, now: () => clock.now })
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  clock.now = 1 * MIN
  water.tick(clock.now, true)
  await flush(40)
  clock.now = 2 * MIN
  water.tick(clock.now, true)
  await flush(40)
  actor.calls.length = 0

  water.recordDrink(clock.now)
  await flush(60)
  assert.deepEqual(callsOf(actor, 'returnHome'), ['water'])
  assert.deepEqual(callsOf(actor, 'move'), [actor.home])
  assert.equal(actor.movedAway, false)
})

test('久坐：走到屏幕中间后检测到活动信号，静默归位', async () => {
  const clock = { now: 0 }
  const actor = new FakeActor()
  const sitting = new SittingMachine({ actor, stats: fakeStats(), getConfig: () => DEFAULT_CONFIG, now: () => clock.now })
  const start = DEFAULT_CONFIG.sitting.thresholdMin * MIN
  clock.now = start
  sitting.tick(clock.now, true, false)
  await flush()
  sitting.tick(clock.now, true, false)
  await flush()
  clock.now = start + 2 * MIN
  sitting.tick(clock.now, true, false)
  await flush(40)
  assert.equal(actor.movedAway, true)
  actor.calls.length = 0

  sitting.tick(clock.now + 4000, true, true)
  await flush(60)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.deepEqual(callsOf(actor, 'returnHome'), ['sitting'])
  assert.deepEqual(callsOf(actor, 'move'), [actor.home])
  assert.equal(actor.movedAway, false)
})
