import test from 'node:test'
import assert from 'node:assert/strict'
import { WaterMachine } from '../src/domain/water.js'
import { DEFAULT_CONFIG } from '../src/domain/config.js'
import { BUBBLES } from '../src/domain/actions.js'
import { FakeActor, fakeStats, flush, callsOf, assertBubble } from './helpers.mjs'

const MIN = 60_000
const INTERVAL = DEFAULT_CONFIG.water.intervalMin * MIN

function assertDone(said) {
  assert.ok(said.length >= 1)
  const text = said[said.length - 1]
  assert.ok(BUBBLES.waterDone.some((line) => {
    const re = new RegExp('^' + line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\w+)\\\}/g, '\\d+') + '$')
    return re.test(text)
  }), `干杯气泡不在台词池：${text}`)
}

function setup() {
  const clock = { now: 0 }
  const actor = new FakeActor()
  const stats = fakeStats()
  const water = new WaterMachine({ actor, stats, getConfig: () => DEFAULT_CONFIG, now: () => clock.now })
  return { clock, actor, stats, water }
}

test('喝水：T0 持锁并递水壶，总闸关闭时静默重置不记错过', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  assert.equal(water.state, 'ACTIVE')
  assert.equal(water.locked, true)
  assert.equal(actor.held, true)
  water.tick(0, true)
  await flush()
  assertBubble(callsOf(actor, 'say'), 'water0')
  assert.deepEqual(callsOf(actor, 'play'), ['water.offer'])

  clock.now = 30_000
  water.tick(clock.now, false)
  await flush()
  assert.equal(water.state, 'IDLE')
  assert.equal(water.locked, false)
  assert.equal(actor.held, false)
  assert.equal(stats.data.miss, 0)
  assert.equal(water.nextWaterAt, clock.now + INTERVAL)
})

test('喝水：T0/T+1/T+2/T+5 阶梯按累计偏移执行', async () => {
  const { clock, actor, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  actor.calls.length = 0

  clock.now = 1 * MIN
  water.tick(clock.now, true)
  await flush()
  assertBubble(callsOf(actor, 'say'), 'water1')
  assert.deepEqual(callsOf(actor, 'play'), ['water.demo'])

  actor.calls.length = 0
  clock.now = 2 * MIN
  water.tick(clock.now, true)
  await flush()
  assertBubble(callsOf(actor, 'say'), 'water2')
  assert.deepEqual(callsOf(actor, 'move'), [actor.center])
  assert.deepEqual(callsOf(actor, 'play'), ['water.knock'])
  assert.equal(water.state, 'ACTIVE')
})

test('喝水：5 分钟无响应演完扔水躲开，记一次错过，3 分钟后回来并重置一个间隔', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  for (const m of [1, 2]) {
    clock.now = m * MIN
    water.tick(clock.now, true)
    await flush()
  }
  actor.calls.length = 0

  clock.now = 5 * MIN
  water.tick(clock.now, true)
  await flush(40)
  assert.equal(water.state, 'HIDDEN')
  assert.equal(water.locked, false)
  assert.equal(actor.held, false)
  assert.equal(stats.data.miss, 1)
  assert.equal(stats.data.water, 0)
  assert.deepEqual(callsOf(actor, 'play'), ['water.throw', 'water.hide'])
  assert.equal(callsOf(actor, 'say').length, 2)
  assert.ok(BUBBLES.water3.includes(callsOf(actor, 'say')[0]))
  assert.ok(BUBBLES.waterLeave.includes(callsOf(actor, 'say')[1]))
  assert.equal(water.hiddenUntil, 5 * MIN + 3 * MIN)
  assert.equal(water.nextWaterAt, 0, '躲开期间不开始下一轮')

  actor.calls.length = 0
  clock.now = 8 * MIN
  water.tick(clock.now, true)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(water.nextWaterAt, 8 * MIN + INTERVAL)
  assert.deepEqual(callsOf(actor, 'play'), ['water.return'])
  assert.deepEqual(callsOf(actor, 'move'), [actor.home])
  assert.equal(actor.held, false)
  assert.equal(stats.data.miss, 1)
})

test('喝水：点击宠物（preempted）判完成，干杯、计数并重置计时', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  actor.calls.length = 0

  clock.now = 1 * MIN
  actor.preemptNext = true
  water.tick(clock.now, true)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(water.locked, false)
  assert.equal(stats.data.water, 1)
  assert.equal(stats.data.miss, 0)
  assert.equal(water.nextWaterAt, 1 * MIN + INTERVAL)
  assertDone(callsOf(actor, 'say'))
  assert.equal(actor.held, false, '干杯气泡说完后释放锁')
})

test('喝水：提醒进行中点击宠物，3 秒续期探测即完成，不等下一级阶梯', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  actor.calls.length = 0

  actor.preemptNext = true
  clock.now = 3000
  water.tick(clock.now, true)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(stats.data.water, 1)
  assert.equal(stats.data.miss, 0)
  assert.equal(water.nextWaterAt, 3000 + INTERVAL)
  assertDone(callsOf(actor, 'say'))
  assert.equal(callsOf(actor, 'play').length, 0, '不再演下一级动作')
})

test('喝水：非 preempted 的锁丢失按静默收尾，不算喝水也不记错过', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  actor.preemptCause = 'hidden'
  actor.preemptNext = true
  clock.now = 1 * MIN
  water.tick(clock.now, true)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(stats.data.water, 0)
  assert.equal(stats.data.miss, 0)
  assert.equal(water.nextWaterAt, clock.now + INTERVAL)
})

test('喝水：拿不到锁不演不记错过，1 秒后重试', async () => {
  const { clock, actor, stats, water } = setup()
  actor.held = true
  actor.owner = 'sitting'
  water.tick(0, true)
  await flush()
  assert.equal(water.state, 'IDLE')
  assert.equal(water.nextWaterAt, 1000)
  assert.equal(stats.data.miss, 0)
  assert.equal(actor.calls.length, 0)
})

test('喝水：右键「我喝水了」在轮次进行中按完成收尾', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  actor.calls.length = 0

  clock.now = 2 * MIN
  water.recordDrink(clock.now)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(water.locked, false)
  assert.equal(stats.data.water, 1)
  assert.equal(stats.data.miss, 0)
  assert.equal(water.nextWaterAt, clock.now + INTERVAL)
  assertDone(callsOf(actor, 'say'))
  assert.equal(actor.held, false)
})

test('喝水：右键「我喝水了」在未提醒时主动记录并从当下重新计时', async () => {
  const { clock, actor, stats, water } = setup()
  water.tick(0, true)
  await flush()
  water.tick(0, true)
  await flush()
  actor.preemptNext = true
  clock.now = 1 * MIN
  water.tick(clock.now, true)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(stats.data.water, 1)
  actor.calls.length = 0

  clock.now = 17 * MIN
  water.recordDrink(clock.now)
  await flush(40)
  assert.equal(water.state, 'IDLE')
  assert.equal(stats.data.water, 2)
  assert.equal(stats.data.miss, 0)
  assert.equal(water.nextWaterAt, clock.now + INTERVAL)
  assertDone(callsOf(actor, 'say'))
  assert.equal(actor.held, false)
})

test('喝水：重启恢复保留剩余倒计时，提醒中降级为整段间隔', async () => {
  const { clock, actor, stats, water } = setup()
  water.nextWaterAt = 40 * MIN
  const saved = water.persist(10 * MIN)
  assert.equal(saved.state, 'IDLE')
  assert.equal(saved.nextWaterAt, 40 * MIN)

  clock.now = 15 * MIN
  const restored = setup()
  restored.water.restore(saved, 15 * MIN)
  assert.equal(restored.water.state, 'IDLE')
  assert.equal(restored.water.nextWaterAt, 40 * MIN)
  assert.equal(restored.water.snapshot(15 * MIN).msToNext, 25 * MIN)

  clock.now = 0
  water.nextWaterAt = 0
  water.tick(0, true)
  await flush()
  assert.equal(water.state, 'ACTIVE')
  const active = water.persist(1 * MIN)
  assert.equal(active.state, 'IDLE')
  assert.equal(active.nextWaterAt, 1 * MIN + INTERVAL)
  assert.equal(stats.data.water, 0)
  assert.equal(actor.held, true)
})

test('喝水：临时静默冻结剩余倒计时，不重置为一整段', () => {
  const { clock, water } = setup()
  water.nextWaterAt = 40 * MIN
  clock.now = 15 * MIN
  water.tick(clock.now, false, { freeze: true })
  assert.equal(water.nextWaterAt, 40 * MIN)
  assert.equal(water.snapshot(clock.now).msToNext, 25 * MIN)

  clock.now = 50 * MIN
  water.tick(clock.now, false, { freeze: true })
  assert.equal(water.nextWaterAt, 50 * MIN)
  assert.equal(water.snapshot(clock.now).msToNext, 0)
})
