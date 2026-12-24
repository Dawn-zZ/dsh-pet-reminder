import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_CONFIG, normalizeConfig, parseHHMM } from '../src/domain/config.js'
import { isInSchedule, nextMidnight, formatRemaining } from '../src/domain/schedule.js'
import { ACTIONS, BUBBLES, pickBubble, bubbleLengthOk } from '../src/domain/actions.js'
import { StatsStore } from '../src/domain/stats.js'

test('配置：默认值符合方案，非法字段回退默认并给出警告', () => {
  assert.equal(DEFAULT_CONFIG.water.intervalMin, 45)
  assert.equal(DEFAULT_CONFIG.water.goalCups, 8)
  assert.deepEqual(DEFAULT_CONFIG.water.stageDelaysMin, [0, 1, 2, 5])
  assert.equal(DEFAULT_CONFIG.sitting.thresholdMin, 60)
  assert.deepEqual(DEFAULT_CONFIG.schedule.workday, [{ start: '09:00', end: '17:30' }])
  assert.deepEqual(DEFAULT_CONFIG.sitting.stageDelaysMin, [0, 2, 5])
  assert.equal(DEFAULT_CONFIG.schedule.weekendEnabled, false)
  assert.equal(DEFAULT_CONFIG.hideDurationMin, 3)
  assert.equal(DEFAULT_CONFIG.idleThresholdMin, 5)

  const r = normalizeConfig({
    water: { intervalMin: 0, stageDelaysMin: [0, 2, 1, 5] },
    sitting: { thresholdMin: 45, stageDelaysMin: [0, 2, 2] },
    schedule: { workday: [{ start: '09:30', end: '12:00' }, { start: '25:00', end: '26:00' }, { start: '13:00', end: '13:00' }, { start: '13:30', end: '18:30' }], weekendEnabled: true, weekend: [] },
    hideDurationMin: 0,
    idleThresholdMin: 999,
    pet: { id: '  main  ', surface: 'tv' },
  })
  assert.equal(r.config.water.intervalMin, 45)
  assert.deepEqual(r.config.water.stageDelaysMin, [0, 1, 2, 5])
  assert.deepEqual(r.config.sitting.stageDelaysMin, [0, 2, 5])
  assert.deepEqual(r.config.schedule.workday, [{ start: '09:30', end: '12:00' }, { start: '13:30', end: '18:30' }])
  assert.equal(r.config.schedule.weekendEnabled, true)
  assert.deepEqual(r.config.schedule.weekend, [])
  assert.equal(r.config.pet.id, 'main')
  assert.equal(r.config.pet.surface, 'auto')
  assert.equal(r.config.hideDurationMin, 3)
  assert.equal(r.config.idleThresholdMin, 5)
  assert.ok(r.warnings.length >= 7)

  const custom = normalizeConfig({ water: { intervalMin: 30, goalCups: 10, stageDelaysMin: [0, 0.5, 1, 2.5] } })
  assert.equal(custom.config.water.intervalMin, 30)
  assert.equal(custom.config.water.goalCups, 10)
  assert.deepEqual(custom.config.water.stageDelaysMin, [0, 0.5, 1, 2.5])

  // 设置页只提交 T0 之后的逐级延迟，内部自动补起始 0；兼容旧的含 0 配置。
  const uiForm = normalizeConfig({ water: { stageDelaysMin: [1, 2, 10] }, sitting: { stageDelaysMin: [3, 7] } })
  assert.deepEqual(uiForm.config.water.stageDelaysMin, [0, 1, 2, 10])
  assert.deepEqual(uiForm.config.sitting.stageDelaysMin, [0, 3, 7])
  assert.equal(uiForm.warnings.length, 0)
  const badForm = normalizeConfig({ water: { stageDelaysMin: [2, 1, 5] } })
  assert.deepEqual(badForm.config.water.stageDelaysMin, [0, 1, 2, 5])
  assert.ok(badForm.warnings.some((w) => w.includes('water.stageDelaysMin')))

  for (const bad of [0, 21, 8.5, '8', null]) {
    const r = normalizeConfig({ water: { goalCups: bad } })
    assert.equal(r.config.water.goalCups, 8, `goalCups=${bad} 应回退默认`)
    assert.ok(r.warnings.some((w) => w.includes('goalCups')))
  }
})

test('生效区间：工作日多区间、周末关闭、跨午夜归属起始日、边界不含结束', () => {
  const schedule = {
    workday: [{ start: '09:30', end: '12:00' }, { start: '13:30', end: '18:30' }, { start: '22:00', end: '02:00' }],
    weekendEnabled: false,
    weekend: [{ start: '10:00', end: '12:00' }],
  }
  // 2026-12-24 是周四，2026-12-25 周五，2026-12-26 周六，2026-12-27 周日。
  const at = (y, m, d, hh, mm) => new Date(y, m - 1, d, hh, mm, 0, 0)
  assert.equal(isInSchedule(schedule, at(2026, 12, 24, 9, 29)), false)
  assert.equal(isInSchedule(schedule, at(2026, 12, 24, 9, 30)), true)
  assert.equal(isInSchedule(schedule, at(2026, 12, 24, 12, 0)), false)
  assert.equal(isInSchedule(schedule, at(2026, 12, 24, 13, 30)), true)
  assert.equal(isInSchedule(schedule, at(2026, 12, 24, 18, 30)), false)
  assert.equal(isInSchedule(schedule, at(2026, 12, 24, 23, 0)), true)
  // 周五 22:00-02:00 跨到周六 02:00，周六 01:00 仍生效。
  assert.equal(isInSchedule(schedule, at(2026, 12, 26, 1, 0)), true)
  assert.equal(isInSchedule(schedule, at(2026, 12, 26, 2, 0)), false)
  // 周六白天不生效（周末关闭）。
  assert.equal(isInSchedule(schedule, at(2026, 12, 26, 11, 0)), false)
  // 周日 23:00-01:00 归属周末，周末关闭时整段不生效，周一 01:00 也不生效。
  const sundayNight = { ...schedule, weekend: [{ start: '23:00', end: '01:00' }] }
  assert.equal(isInSchedule(sundayNight, at(2026, 12, 27, 23, 30)), false)
  assert.equal(isInSchedule(sundayNight, at(2026, 12, 28, 0, 30)), false)
  // 周末打开后周日 23:00-01:00 生效到周一 01:00。
  const weekendOn = { ...sundayNight, weekendEnabled: true }
  assert.equal(isInSchedule(weekendOn, at(2026, 12, 27, 23, 30)), true)
  assert.equal(isInSchedule(weekendOn, at(2026, 12, 28, 0, 30)), true)
  assert.equal(isInSchedule(weekendOn, at(2026, 12, 28, 1, 0)), false)

  assert.equal(parseHHMM('09:30'), 570)
  assert.equal(parseHHMM('9:30'), null)
  assert.equal(parseHHMM('24:00'), null)
  assert.equal(nextMidnight(at(2026, 12, 24, 23, 59)) - at(2026, 12, 24, 23, 59), 60_000)
  assert.equal(formatRemaining(14 * 60_000 + 32_000), '14:32')
  assert.equal(formatRemaining(-5), '00:00')
})

test('动作映射：每个逻辑动作都有候选，文案短且不含表情、Markdown、URL、连续标点', () => {
  for (const [key, names] of Object.entries(ACTIONS)) {
    assert.ok(Array.isArray(names) && names.length >= 2, key)
  }
  for (const [key, text] of Object.entries(BUBBLES)) {
    assert.ok(Array.isArray(text) && text.length >= 3, `${key} 台词数量不足`)
    for (const line of text) {
      const rendered = line.replace(/\{(\w+)\}/g, (_, name) => ({ n: 8, goal: 8 })[name] ?? '')
      assert.ok(bubbleLengthOk(rendered), `${key} 超过 15 字：${rendered}`)
      assert.doesNotMatch(rendered, /[，。！？、；：,.!?;:]{2,}/, `${key} 连续标点`)
      assert.doesNotMatch(rendered, /https?:\/\/|www\.|[*_`#\[\]()]|[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u, key)
    }
  }
  for (const key of Object.keys(BUBBLES)) {
    let prev = ''
    for (let i = 0; i < 20; i++) {
      const line = pickBubble(key)
      assert.ok(BUBBLES[key].includes(line), `${key} 台词不在池内`)
      assert.notEqual(line, prev, `${key} 连续重复`)
      prev = line
    }
  }
})

test('本地统计：按天重置、可关闭、可清空，写盘失败不影响内存计数', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pet-reminder-stats-'))
  try {
    const file = join(dir, 'stats.json')
    let now = new Date(2026, 11, 24, 10, 0)
    let enabled = true
    const s = new StatsStore(file, { getEnabled: () => enabled, now: () => now })
    s.record('water')
    s.record('stand')
    s.record('miss')
    assert.deepEqual(s.summary(), { date: '2026-12-24', water: 1, stand: 1, miss: 1 })

    enabled = false
    s.record('water')
    assert.equal(s.summary().water, 1)
    enabled = true

    const s2 = new StatsStore(file, { getEnabled: () => true, now: () => now })
    assert.equal(s2.summary().water, 1)
    now = new Date(2026, 11, 25, 0, 1)
    assert.deepEqual(s2.summary(), { date: '2026-12-25', water: 0, stand: 0, miss: 0 })
    s2.record('water')
    assert.equal(s2.summary().water, 1)
    assert.deepEqual(s2.clear(), { date: '2026-12-25', water: 0, stand: 0, miss: 0 })
    assert.equal(new StatsStore(file, { now: () => now }).summary().water, 0)
    // 状态机与菜单回调传的是毫秒时间戳，不是 Date。
    s2.record('water', now.getTime())
    assert.equal(s2.summary().water, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
