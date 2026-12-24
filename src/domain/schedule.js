// 生效区间：工作日/周末分别配置，支持多区间与跨午夜。
// 跨午夜区间归属起始日：周五 22:00-02:00 覆盖到周六 02:00；周日 23:00-01:00 在周末关闭时整段不生效。

import { parseHHMM } from './config.js'

const DAY_MS = 24 * 60 * 60 * 1000

function intervalsForDay(schedule, day) {
  const weekend = day === 0 || day === 6
  if (weekend) return schedule.weekendEnabled ? (schedule.weekend ?? []) : []
  return schedule.workday ?? []
}

/**
 * 判断某个本地时刻是否落在生效区间内。
 * @param {object} schedule 规范配置里的 schedule
 * @param {Date} date
 */
export function isInSchedule(schedule, date) {
  if (!schedule) return false
  const now = date.getTime()
  for (const offset of [0, -1]) {
    const base = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
    for (const item of intervalsForDay(schedule, base.getDay())) {
      const startMin = parseHHMM(item.start)
      const endMin = parseHHMM(item.end)
      if (startMin === null || endMin === null || startMin === endMin) continue
      const start = base.getTime() + startMin * 60000
      let end = base.getTime() + endMin * 60000
      if (endMin < startMin) end += DAY_MS
      if (now >= start && now < end) return true
    }
  }
  return false
}

/** 本地次日 00:00 的时间戳，用于“今天不再提醒”。 */
export function nextMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
}

export function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
