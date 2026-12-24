// 配置默认值与校验。业务只读这里产出的规范配置。

export const DEFAULT_CONFIG = Object.freeze({
  pet: { id: 'main', surface: 'auto' },
  water: { enabled: true, intervalMin: 45, goalCups: 8, stageDelaysMin: [0, 1, 2, 5] },
  sitting: { enabled: true, thresholdMin: 60, stageDelaysMin: [0, 2, 5] },
  schedule: {
    workday: [{ start: '09:00', end: '17:30' }],
    weekendEnabled: false,
    weekend: [{ start: '09:00', end: '17:30' }],
  },
  hideDurationMin: 3,
  idleThresholdMin: 5,
  statsEnabled: true,
})

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

export function parseHHMM(value) {
  if (typeof value !== 'string') return null
  const m = HHMM.exec(value)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

const clone = (v) => structuredClone(v)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v)

function readObject(raw, key, fallback, warnings) {
  if (!isObj(raw)) return clone(fallback)
  if (raw[key] === undefined) return clone(fallback)
  if (!isObj(raw[key])) {
    warnings.push(`${key} 不是对象，已用默认值`)
    return clone(fallback)
  }
  return raw[key]
}

function normalizeDelays(list, fallback, label, warnings) {
  // 设置页只填 T0 之后的逐级延迟；兼容含起始 0 的旧配置，内部统一补上 0。
  const withZero = Array.isArray(list) && list.length === fallback.length && list[0] === 0
  const withoutZero = Array.isArray(list) && list.length === fallback.length - 1
  const steps = withZero ? list.slice(1) : withoutZero ? list : null
  if (!steps || !steps.every(isFiniteNum)) {
    warnings.push(`${label} 必须是 ${fallback.length - 1} 个递增数字，已用默认值`)
    return [...fallback]
  }
  const ok = steps.every((v, i) => v > 0 && (i === 0 || v > steps[i - 1]))
  if (!ok) {
    warnings.push(`${label} 必须是严格递增的正数，已用默认值`)
    return [...fallback]
  }
  return [0, ...steps]
}

function normalizeIntervals(list, fallback, label, warnings) {
  if (!Array.isArray(list)) {
    warnings.push(`${label} 不是数组，已用默认值`)
    return clone(fallback)
  }
  if (list.length === 0) return []
  const out = []
  for (const [i, item] of list.entries()) {
    if (!isObj(item) || parseHHMM(item.start) === null || parseHHMM(item.end) === null || item.start === item.end) {
      warnings.push(`${label}[${i}] 需要 HH:MM 格式且开始不等于结束，已跳过`)
      continue
    }
    out.push({ start: item.start, end: item.end })
  }
  return out
}

/**
 * 把任意输入折成规范配置。非法字段回退默认值并给出警告，不静默吞掉。
 * @returns {{config: object, warnings: string[]}}
 */
export function normalizeConfig(raw) {
  const warnings = []
  const d = DEFAULT_CONFIG
  const out = clone(d)
  if (raw === undefined || raw === null) return { config: out, warnings }
  if (!isObj(raw)) {
    warnings.push('配置根不是对象，已全部用默认值')
    return { config: out, warnings }
  }

  const pet = readObject(raw, 'pet', d.pet, warnings)
  if (pet.id !== undefined) {
    if (typeof pet.id === 'string' && pet.id.trim() !== '') out.pet.id = pet.id.trim()
    else warnings.push('pet.id 必须是非空字符串，已用默认值')
  }
  if (pet.surface !== undefined) {
    if (['auto', 'web', 'desktop'].includes(pet.surface)) out.pet.surface = pet.surface
    else warnings.push('pet.surface 只能是 auto、web 或 desktop，已用默认值')
  }

  const water = readObject(raw, 'water', d.water, warnings)
  if (water.enabled !== undefined) {
    if (typeof water.enabled === 'boolean') out.water.enabled = water.enabled
    else warnings.push('water.enabled 必须是布尔值，已用默认值')
  }
  if (water.intervalMin !== undefined) {
    if (isFiniteNum(water.intervalMin) && water.intervalMin >= 1 && water.intervalMin <= 1440) out.water.intervalMin = water.intervalMin
    else warnings.push('water.intervalMin 需在 1 到 1440 分钟之间，已用默认值')
  }
  if (water.goalCups !== undefined) {
    if (Number.isInteger(water.goalCups) && water.goalCups >= 1 && water.goalCups <= 20) out.water.goalCups = water.goalCups
    else warnings.push('water.goalCups 需为 1 到 20 的整数，已用默认值')
  }
  if (water.stageDelaysMin !== undefined) {
    out.water.stageDelaysMin = normalizeDelays(water.stageDelaysMin, d.water.stageDelaysMin, 'water.stageDelaysMin', warnings)
  }

  const sitting = readObject(raw, 'sitting', d.sitting, warnings)
  if (sitting.enabled !== undefined) {
    if (typeof sitting.enabled === 'boolean') out.sitting.enabled = sitting.enabled
    else warnings.push('sitting.enabled 必须是布尔值，已用默认值')
  }
  if (sitting.thresholdMin !== undefined) {
    if (isFiniteNum(sitting.thresholdMin) && sitting.thresholdMin >= 1 && sitting.thresholdMin <= 1440) out.sitting.thresholdMin = sitting.thresholdMin
    else warnings.push('sitting.thresholdMin 需在 1 到 1440 分钟之间，已用默认值')
  }
  if (sitting.stageDelaysMin !== undefined) {
    out.sitting.stageDelaysMin = normalizeDelays(sitting.stageDelaysMin, d.sitting.stageDelaysMin, 'sitting.stageDelaysMin', warnings)
  }

  const schedule = readObject(raw, 'schedule', d.schedule, warnings)
  if (schedule.workday !== undefined) {
    out.schedule.workday = normalizeIntervals(schedule.workday, d.schedule.workday, 'schedule.workday', warnings)
  }
  if (schedule.weekend !== undefined) {
    out.schedule.weekend = normalizeIntervals(schedule.weekend, d.schedule.weekend, 'schedule.weekend', warnings)
  }
  if (schedule.weekendEnabled !== undefined) {
    if (typeof schedule.weekendEnabled === 'boolean') out.schedule.weekendEnabled = schedule.weekendEnabled
    else warnings.push('schedule.weekendEnabled 必须是布尔值，已用默认值')
  }

  for (const [key, min, max] of [['hideDurationMin', 0.1, 120], ['idleThresholdMin', 1, 240]]) {
    if (raw[key] === undefined) continue
    if (isFiniteNum(raw[key]) && raw[key] >= min && raw[key] <= max) out[key] = raw[key]
    else warnings.push(`${key} 需在 ${min} 到 ${max} 之间，已用默认值`)
  }
  if (raw.statsEnabled !== undefined) {
    if (typeof raw.statsEnabled === 'boolean') out.statsEnabled = raw.statsEnabled
    else warnings.push('statsEnabled 必须是布尔值，已用默认值')
  }
  return { config: out, warnings }
}
