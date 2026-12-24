import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventLog } from '../src/runtime/event-log.js'
import { Actor } from '../src/domain/actor.js'
import { WaterMachine } from '../src/domain/water.js'
import { DEFAULT_CONFIG } from '../src/domain/config.js'
import { fakeStats, flush } from './helpers.mjs'

test('事件日志：喝水阶梯、气泡与动作落盘，重载后倒序可读', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-pet-reminder-'))
  try {
    const file = join(dir, 'events.json')
    const events = new EventLog(file)
    const log = (line) => events.add('info', line)
    const bridge = {
      broadcast: async () => ({ ok: true }),
      position: async () => ({ ok: true }),
      anim: async (name) => ({ ok: true, name }),
      lock: async () => ({ ok: true, lockId: 'lk-test' }),
      release: async () => ({ ok: true }),
    }
    const actor = new Actor(bridge, { log })
    const clock = { now: 0 }
    const water = new WaterMachine({
      actor,
      stats: fakeStats(),
      getConfig: () => DEFAULT_CONFIG,
      now: () => clock.now,
      log,
    })

    water.tick(0, true)
    await flush()
    for (const min of [1, 2, 5, 5]) {
      clock.now = min * 60_000
      water.tick(clock.now, true)
      await flush(60)
    }

    const texts = new EventLog(file).list().map((e) => e.text)
    assert.ok(texts.includes('触发喝水提醒：拿到桌宠占用锁'))
    assert.ok(texts.includes('喝水第 1 级·递水壶催喝'))
    assert.ok(texts.includes('喝水第 4 级·扔大水壶后躲开'))
    assert.ok(texts.some((t) => t.startsWith('气泡：')))
    assert.ok(texts.some((t) => t.startsWith('动作：')))
    assert.ok(texts.some((t) => t.startsWith('走位：')))
    assert.equal(events.list().length, texts.length)
    assert.ok(events.list()[0].at >= events.list().at(-1).at)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
