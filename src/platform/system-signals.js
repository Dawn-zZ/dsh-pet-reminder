// macOS 系统探针：系统空闲时间、锁屏状态、前台应用切换。
// 只用系统自带命令行，不调用摄像头、硬件传感器，也不需要辅助功能权限。
// 非 macOS 或命令不可用时返回 null，由上层显式降级。

import { execFile } from 'node:child_process'

const run = (cmd, args, timeout = 800) =>
  new Promise((resolve) => {
    if (process.platform !== 'darwin') return resolve(null)
    execFile(cmd, args, { timeout, encoding: 'utf8' }, (err, stdout) => resolve(err ? null : String(stdout)))
  })

export function createSystemSignals() {
  return {
    platform: process.platform,

    /** 系统 HID 空闲秒数；ioreg 的 HIDIdleTime 单位是纳秒。无需辅助功能权限。 */
    async idleSeconds() {
      const out = await run('ioreg', ['-c', 'IOHIDSystem', '-d', '4', '-S'])
      if (out === null) return null
      const m = /"HIDIdleTime"\s*=\s*(\d+)/.exec(out)
      if (!m) return null
      const ns = Number(m[1])
      return Number.isFinite(ns) ? ns / 1e9 : null
    },

    /** 锁屏状态：CGSSessionScreenIsLocked 存在且为 true 才算锁屏。拿不到返回 null。 */
    async screenLocked() {
      const out = await run('ioreg', ['-n', 'Root', '-d1', '-a'])
      if (out === null) return null
      return /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(out)
    },

    /** 前台应用的 ASN；ASN 变化即认为发生了前台应用切换。拿不到返回 null。 */
    async frontApp() {
      const out = await run('lsappinfo', ['front'])
      if (out === null) return null
      const line = out.trim()
      return line === '' ? null : line
    },
  }
}
