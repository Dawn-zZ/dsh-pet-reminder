// 本地文件读写：数据目录、JSON 原子写、运行时信息。

import { mkdirSync, readFileSync, writeFileSync, renameSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'

export function dataDir(env = process.env) {
  if (env.DSH_PET_REMINDER_HOME) return env.DSH_PET_REMINDER_HOME
  const dshHome = env.DSH_HOME || join(homedir(), '.dsh')
  return join(dshHome, 'plugins-data', 'dsh-pet-reminder')
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

export function writeJsonAtomic(file, value, mode) {
  ensureDir(dirname(file))
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: mode ?? 0o600 })
  renameSync(tmp, file)
  if (mode !== undefined) {
    try {
      chmodSync(file, mode)
    } catch {
      // 某些文件系统不支持 chmod，不影响内容。
    }
  }
}

export function newProbeKey() {
  return randomBytes(24).toString('base64url')
}

export const files = (dir) => ({
  config: join(dir, 'config.json'),
  stats: join(dir, 'stats.json'),
  selfcheck: join(dir, 'selfcheck.json'),
  runtime: join(dir, 'runtime.json'),
  timers: join(dir, 'timers.json'),
  events: join(dir, 'events.json'),
})
