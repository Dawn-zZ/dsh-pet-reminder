// 今日统计：喝水次数、起身次数、错过次数。只存本地。

import { readJson, writeJsonAtomic } from '../runtime/store.js'

export function dateKey(date) {
  // 调用方既可能传 Date（默认时钟），也可能传毫秒时间戳（状态机 tick / 菜单回调）。
  const d = date instanceof Date ? date : new Date(typeof date === 'number' ? date : Date.now())
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const empty = (key) => ({ date: key, water: 0, stand: 0, miss: 0 })

export class StatsStore {
  constructor(file, { getEnabled = () => true, now = () => new Date() } = {}) {
    this.file = file
    this.getEnabled = getEnabled
    this.now = now
    this.data = this.load()
  }

  load() {
    const key = dateKey(this.now())
    const raw = readJson(this.file, null)
    if (!raw || raw.date !== key) return empty(key)
    return {
      date: key,
      water: Number.isFinite(raw.water) ? raw.water : 0,
      stand: Number.isFinite(raw.stand) ? raw.stand : 0,
      miss: Number.isFinite(raw.miss) ? raw.miss : 0,
    }
  }

  roll() {
    const key = dateKey(this.now())
    if (this.data.date !== key) {
      this.data = empty(key)
      this.save()
    }
    return this.data
  }

  save() {
    try {
      writeJsonAtomic(this.file, this.data)
    } catch {
      // 统计写盘失败不影响提醒主流程。
    }
  }

  record(kind, when = this.now()) {
    if (!this.getEnabled()) return
    const key = dateKey(when)
    if (this.data.date !== key) this.data = empty(key)
    if (kind === 'water' || kind === 'stand' || kind === 'miss') {
      this.data[kind] += 1
      this.save()
    }
  }

  summary(when = this.now()) {
    const key = dateKey(when)
    if (this.data.date !== key) return { date: key, water: 0, stand: 0, miss: 0 }
    return { ...this.data }
  }

  clear(when = this.now()) {
    this.data = empty(dateKey(when))
    this.save()
    return { ...this.data }
  }
}
