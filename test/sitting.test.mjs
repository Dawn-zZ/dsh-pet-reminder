import test from 'node:test'
import assert from 'node:assert/strict'
import { SittingMachine } from '../src/domain/sitting.js'
import { DEFAULT_CONFIG } from '../src/domain/config.js'
import { FakeActor, fakeStats, flush, callsOf, assertBubble } from './helpers.mjs'

const MIN = 60_000
const THRESHOLD = DEFAULT_CONFIG.sitting.thresholdMin * MIN

function setup() {
  const clock = { now: 0 }
  const actor = new FakeActor()
  const stats = fakeStats()
  const sitting = new SittingMachine({ actor, stats, getConfig: () => DEFAULT_CONFIG, now: () => clock.now })
  return { clock, actor, stats, sitting }
}

async function driveRound(clock, sitting, actor, start) {
  clock.now = start
  sitting.tick(clock.now, true, false)
  await flush(40)
  assert.equal(sitting.state, 'ROUND')
  assert.equal(sitting.locked, true)

  sitting.tick(clock.now, true, false)
  await flush(40)
  assertBubble(callsOf(actor, 'say'), 'sit0')
  assert.deepEqual(callsOf(actor, 'play'), ['sit.stretch'])

  clock.now = start + 2 * MIN
  sitting.tick(clock.now, true, false)
  await flush(40)
  assert.deepEqual(callsOf(actor, 'play').slice(-1), ['sit.move'])

  clock.now = start + 5 * MIN
  sitting.tick(clock.now, true, false)
  await flush(60)
  assert.equal(sitting.state, 'HIDDEN')
  assert.equal(actor.held, false)
}

test('久坐：坐满阈值触发 T0，活动信号静默重置并记一次起身', async () => {
  const { clock, actor, stats, sitting } = setup()
  clock.now = THRESHOLD - 1
  sitting.tick(clock.now, true, false)
  await flush()
  assert.equal(sitting.state, 'ACCUMULATING')

  clock.now = THRESHOLD
  sitting.tick(clock.now, true, false)
  await flush(40)
  assert.equal(sitting.state, 'ROUND')
  assert.equal(sitting.roundCount, 1)
  assert.equal(sitting.locked, true)
  sitting.tick(clock.now, true, false)
  await flush(40)
  assertBubble(callsOf(actor, 'say'), 'sit0')
  assert.deepEqual(callsOf(actor, 'play'), ['sit.stretch'])

  actor.calls.length = 0
  clock.now = THRESHOLD + 30_000
  sitting.tick(clock.now, true, true)
  await flush(40)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.equal(stats.data.stand, 1)
  assert.equal(sitting.locked, false)
  assert.equal(actor.held, false)
  assert.equal(sitting.sitStartAt, clock.now)
  assert.deepEqual(actor.calls, [['stop', 'sitting']], '只静默收尾，不表扬不弹气泡')

  clock.now += THRESHOLD - 1 * MIN
  sitting.tick(clock.now, true, false)
  await flush()
  assert.equal(sitting.state, 'ACCUMULATING')
  clock.now += 1 * MIN
  sitting.tick(clock.now, true, false)
  await flush(40)
  assert.equal(sitting.state, 'ROUND')
  assert.equal(sitting.roundCount, 1)
})

test('久坐：打字动鼠标不重置计时，轮次中无活动连续 3 轮后降级为每 10 分钟轻量气泡', async () => {
  const { clock, actor, stats, sitting } = setup()
  // 坐着期间持续有活动信号（但不在轮次内），不重置久坐计时。
  for (const m of [10, 20, 30, 40]) {
    clock.now = m * MIN
    sitting.tick(clock.now, true, true)
    await flush()
    assert.equal(sitting.state, 'ACCUMULATING')
  }
  assert.equal(stats.data.stand, 0)

  let roundStart = THRESHOLD
  await driveRound(clock, sitting, actor, roundStart)
  assert.equal(sitting.roundCount, 1)
  let hiddenEnd = roundStart + 5 * MIN + 3 * MIN

  for (let n = 1; n <= 3; n++) {
    if (n > 1) {
      // 上一轮躲开后回来，已经自动进入第 n 轮并持锁。
      clock.now = hiddenEnd
      sitting.tick(clock.now, true, false)
      await flush(60)
      assert.equal(sitting.state, 'ROUND')
      assert.equal(sitting.roundCount, n)
      assert.equal(sitting.locked, true)
      const start = sitting.t0
      actor.calls.length = 0
      clock.now = start
      sitting.tick(clock.now, true, false)
      await flush(40)
      assertBubble(callsOf(actor, 'say'), 'sit0')
      assert.deepEqual(callsOf(actor, 'play'), ['sit.stretch'])
      roundStart = start
    }
    clock.now = roundStart + 2 * MIN
    sitting.tick(clock.now, true, false)
    await flush(40)
    clock.now = roundStart + 5 * MIN
    sitting.tick(clock.now, true, false)
    await flush(60)
    assert.equal(sitting.state, 'HIDDEN')
    assert.equal(stats.data.stand, 0)
    hiddenEnd = roundStart + 5 * MIN + 3 * MIN
  }

  // 第三轮躲开结束，回来动作后进入 LIGHT。
  actor.calls.length = 0
  clock.now = hiddenEnd
  sitting.tick(clock.now, true, false)
  await flush(80)
  assert.equal(sitting.state, 'LIGHT')
  assert.equal(sitting.locked, false)
  assert.equal(actor.held, false)
  assert.equal(sitting.lightNextAt, clock.now + 10 * MIN)
  assert.deepEqual(callsOf(actor, 'play'), ['sit.return'])

  actor.calls.length = 0
  clock.now += 10 * MIN
  sitting.tick(clock.now, true, false)
  await flush(60)
  assertBubble(callsOf(actor, 'say'), 'sitLight')
  assert.deepEqual(callsOf(actor, 'play'), [])
  assert.equal(sitting.state, 'LIGHT')
  assert.equal(actor.held, false)
  assert.equal(sitting.lightNextAt, clock.now + 10 * MIN)

  clock.now += 10 * MIN
  sitting.tick(clock.now, true, true)
  await flush(60)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.equal(stats.data.stand, 1)
  assert.equal(sitting.sitStartAt, clock.now)
})

test('久坐：躲开等待期间活动信号也静默重置；preempted 同样算活动信号', async () => {
  const { clock, actor, stats, sitting } = setup()
  await driveRound(clock, sitting, actor, THRESHOLD)
  clock.now = THRESHOLD + 6 * MIN
  sitting.tick(clock.now, true, true)
  await flush(40)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.equal(stats.data.stand, 1)

  clock.now += THRESHOLD
  sitting.tick(clock.now, true, false)
  await flush(40)
  actor.preemptNext = true
  clock.now += 2 * MIN
  sitting.tick(clock.now, true, false)
  await flush(60)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.equal(stats.data.stand, 2)
  assert.equal(sitting.locked, false)
})

test('久坐：总闸关闭静默重置不记起身；调试模式只跑一轮且不写统计', async () => {
  const { clock, actor, stats, sitting } = setup()
  clock.now = THRESHOLD
  sitting.tick(clock.now, true, false)
  await flush(40)
  assert.equal(sitting.state, 'ROUND')
  clock.now += 30_000
  sitting.tick(clock.now, false, false)
  await flush(40)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.equal(stats.data.stand, 0)
  assert.equal(actor.held, false)
  assert.equal(sitting.sitStartAt, clock.now)

  clock.now += 10_000
  sitting.startDebug(clock.now)
  sitting.tick(clock.now, false, false)
  await flush(40)
  assert.equal(sitting.state, 'ROUND')
  assert.equal(sitting.roundCount, 1)
  sitting.tick(clock.now, false, false)
  await flush(40)
  for (const m of [2, 5]) {
    clock.now += m === 2 ? 2 * MIN : 3 * MIN
    sitting.tick(clock.now, false, false)
    await flush(60)
  }
  assert.equal(sitting.state, 'HIDDEN')
  clock.now += 3 * MIN
  sitting.tick(clock.now, false, false)
  await flush(60)
  assert.equal(sitting.state, 'ACCUMULATING')
  assert.equal(sitting.debug, false)
  assert.equal(stats.data.stand, 0)
  assert.equal(actor.held, false)
})

test('久坐：重启恢复保留已坐时长，提醒中降级为重新累积', () => {
  const { sitting } = setup()
  sitting.sitStartAt = 10 * MIN
  const saved = sitting.persist(25 * MIN)
  assert.equal(saved.state, 'ACCUMULATING')
  assert.equal(saved.sitStartAt, 10 * MIN)

  const restored = setup()
  restored.clock.now = 30 * MIN
  restored.sitting.restore(saved, 30 * MIN)
  assert.equal(restored.sitting.state, 'ACCUMULATING')
  assert.equal(restored.sitting.snapshot(30 * MIN).msToThreshold, THRESHOLD - 20 * MIN)

  sitting.state = 'ROUND'
  sitting.locked = true
  const active = sitting.persist(30 * MIN)
  assert.equal(active.state, 'ACCUMULATING')
  assert.equal(active.sitStartAt, 30 * MIN)
})

test('久坐：临时静默冻结已坐时长，不归零', () => {
  const { clock, sitting } = setup()
  sitting.sitStartAt = 10 * MIN
  clock.now = 25 * MIN
  sitting.tick(clock.now, false, false, { freeze: true })
  assert.equal(sitting.sitStartAt, 10 * MIN)
  assert.equal(sitting.snapshot(clock.now).msToThreshold, THRESHOLD - 15 * MIN)
})
