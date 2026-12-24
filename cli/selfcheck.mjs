#!/usr/bin/env node
// 启动自检命令：通过数据目录里的本地请求/响应文件，让运行中的 Host 执行完整自检。
// 不走 HTTP：DSH webServer 的会话鉴权先于插件路由，命令行进程没有会话凭据。
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomBytes } from 'node:crypto'

const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
const dir = process.env.DSH_PET_REMINDER_HOME || join(dshHome, 'plugins-data', 'dsh-pet-reminder')
const runtimeFile = join(dir, 'runtime.json')
const requestFile = join(dir, 'selfcheck.request.json')
const resultFile = join(dir, 'selfcheck.result.json')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let runtime
try {
  runtime = JSON.parse(readFileSync(runtimeFile, 'utf8'))
} catch {
  console.error(`找不到运行时信息：${runtimeFile}`)
  console.error('先确认 DSH 已启动且 dsh-pet-reminder 插件已启用；启动探测结果在 selfcheck.json。')
  process.exit(1)
}

if (!Number.isInteger(runtime.pid) || !runtime.probeKey) {
  console.error('运行时信息不完整，请重启 DSH 后重试。')
  process.exit(1)
}
try {
  process.kill(runtime.pid, 0)
} catch {
  console.error(`记录里的 Host 进程 ${runtime.pid} 已不在，请确认 DSH 正在运行。`)
  process.exit(1)
}

const id = randomBytes(8).toString('hex')
let exitCode = 0
try {
  writeFileSync(requestFile, JSON.stringify({ id, key: runtime.probeKey, at: Date.now() }), { encoding: 'utf8', mode: 0o600 })

  const deadline = Date.now() + 120_000
  let body = null
  while (Date.now() < deadline) {
    await sleep(250)
    let parsed
    try {
      parsed = JSON.parse(readFileSync(resultFile, 'utf8'))
    } catch {
      continue
    }
    if (parsed?.id === id) {
      body = parsed
      break
    }
  }
  if (!body) {
    console.error('自检超时：Host 没有在 120 秒内返回结果，请确认 DSH 正在运行且插件已加载。')
    exitCode = 1
  } else if (!body.ok) {
    console.error(`自检失败：${body.reason ?? '未知原因'}`)
    exitCode = 1
  } else {
    const r = body.report
    console.log(`dsh-pet-reminder 自检  ${r.generatedAt}`)
    console.log(`dsh-pet 可达：${r.reachable ? '是' : '否'}（宠物 ${r.pet.id}，surface ${r.pet.surface}）`)
    console.log('\n接口探测：')
    for (const [k, v] of Object.entries(r.interfaces ?? {})) {
      console.log(`  ${v.ok ? 'OK  ' : 'MISS'} ${k}${v.ok ? '' : `（${v.reason}）`}`)
    }
    if (r.missing?.length) {
      console.log('\n缺失能力与影响：')
      for (const line of r.missingImpacts ?? []) console.log(`  - ${line}`)
    }
    console.log('\n动作可用性（试播结果）：')
    if (r.actions && r.actions.error) console.log(`  ${r.actions.error}`)
    else if (r.actions) {
      for (const [k, v] of Object.entries(r.actions)) {
        const tried = (v.tried ?? []).map((t) => `${t.name}${t.ok ? '' : '✗'}`).join(' → ')
        console.log(`  ${k}：${v.chosen ?? '无可用动作（只留气泡）'}  [${tried}]`)
      }
    } else console.log('  （启动探测不播动作）')
    console.log('\n活动信号与空闲时间来源：')
    for (const [k, v] of Object.entries(r.signals ?? {})) console.log(`  ${k}：${v}`)
    console.log('\n本机探针状态：')
    for (const [k, v] of Object.entries(r.signalsStatus ?? {})) console.log(`  ${k}：${v}`)
    console.log(`\n结果：${r.ok ? '核心能力可用' : '核心能力不完整，已按缺失项降级'}`)
  }
} catch (err) {
  console.error(`自检失败：${err?.message ?? err}`)
  exitCode = 1
} finally {
  for (const file of [requestFile, resultFile]) {
    try {
      unlinkSync(file)
    } catch {
      // 文件可能已被 Host 清理。
    }
  }
}
process.exit(exitCode)
