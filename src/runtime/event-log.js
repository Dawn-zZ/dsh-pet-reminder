// 本地事件流水：记录提醒触发、阶梯规则、桌宠动作与菜单操作，供设置面板展示。
// 只保留最近 limit 条，写入失败不影响提醒主流程。

import { readJson, writeJsonAtomic } from './store.js'

export class EventLog {
  constructor(file, { limit = 200 } = {}) {
    this.file = file
    this.limit = limit
    const stored = readJson(file, [])
    this.items = Array.isArray(stored) ? stored.slice(-limit) : []
  }

  add(kind, text, at = Date.now()) {
    const item = { at, kind: String(kind ?? 'info'), text: String(text ?? '').slice(0, 300) }
    this.items.push(item)
    if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit)
    try {
      writeJsonAtomic(this.file, this.items)
    } catch {
      // 事件日志写不下来时保留内存中的记录。
    }
    return item
  }

  list(limit = 100) {
    return this.items.slice(-limit).reverse()
  }
}
