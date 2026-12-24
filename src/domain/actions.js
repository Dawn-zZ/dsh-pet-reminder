// 逻辑动作到 dsh-pet 内置动作候选名的映射。业务只说“递水壶”，不直接写死单个内置名。

export const ACTIONS = Object.freeze({
  'water.offer': ['吃饭·碗饭', '期待开饭', '是啊，吃什么'],
  'water.demo': ['吃西瓜', '吃白饭', '吃汤圆'],
  'water.knock': ['原地敲击桌面互动', '工作状态-忙碌点按'],
  'water.throw': ['点击回应-傲娇生气', '玩游戏气急败坏'],
  'water.hide': ['侧身急躁跑', '螃蟹走路'],
  'water.return': ['点击回应-傲娇生气', '女仆屈膝礼仪'],
  'sit.stretch': ['超大伸懒腰', '哈欠连天'],
  'sit.move': ['原地重力下蹲压缩', '原地漂浮踏步', '原地敲击桌面互动'],
  'sit.protest': ['点击回应-傲娇生气', '工作状态-垂头叹气冒汗'],
  'sit.hide': ['侧身急躁跑', '螃蟹走路'],
  'sit.return': ['点击回应-傲娇生气', '女仆屈膝礼仪'],
})

// 每类气泡给多条台词，按类不连续重复，免得用久了全是同一句。
export const BUBBLES = Object.freeze({
  water0: Object.freeze([
    '该喝水啦，先喝几口。',
    '喝口水吧，一口就行。',
    '该补水了，别光顾着忙。',
    '大肥鱼提醒，喝口水。',
    '水杯在等你，喝一口。',
  ]),
  water1: Object.freeze([
    '看我，咕咚咕咚喝下去。',
    '示范一遍，拿起杯子喝。',
    '你不动，我先喝一口啦。',
    '咕嘟咕嘟，像这样喝。',
  ]),
  water2: Object.freeze([
    '还不动呀，我敲屏幕啦。',
    '咚咚咚，有人吗，喝水。',
    '再不喝，我可要敲桌了。',
    '敲一敲，把水杯想起来。',
  ]),
  water3: Object.freeze([
    '最后通牒，接好大水壶。',
    '大水理论，严肃执行。',
    '这壶水你接好了。',
    '不喝是吧，放大水了。',
  ]),
  waterLeave: Object.freeze([
    '哼，不理你我躲起来。',
    '我记下了，先躲一会儿。',
    '喝完再叫我回来呀。',
    '我去边上待着，别忘喝水。',
  ]),
  waterDone: Object.freeze([
    '干杯，真乖。',
    '喝啦，记你一杯。',
    '今天第 {n}/{goal} 杯，好耶。',
    '咕嘟，这杯算数。',
    '这才对嘛，接着忙吧。',
    '{n}/{goal} 杯达成，继续。',
  ]),
  sit0: Object.freeze([
    '坐好久啦，伸个懒腰。',
    '起身晃一晃吧。',
    '腰还行吗，动一动。',
    '坐太久了，站起来。',
  ]),
  sit1: Object.freeze([
    '起来动一动，就两分钟。',
    '走两步，回来再忙。',
    '肩膀僵了吧，甩一甩。',
    '站起来转一圈呗。',
  ]),
  sit2: Object.freeze([
    '再不动，我可要抗议啦。',
    '真不动啊，我闹了。',
    '再坐着，我可要生气了。',
    '最后一遍，起来活动下。',
  ]),
  sitLeave: Object.freeze([
    '哼，我不管你了。',
    '行吧，随你坐。',
    '我躲会儿，你自己记着。',
  ]),
  sitLight: Object.freeze([
    '起来动一动吧。',
    '还坐着呐，松松肩。',
    '偶尔站一下也好。',
    '动一动，不亏。',
  ]),
})

const lastPicked = new Map()

/** 按类挑一句不重复的气泡；{n}/{goal} 用 params 填。 */
export function pickBubble(key, params = {}) {
  const pool = BUBBLES[key]
  if (!Array.isArray(pool) || pool.length === 0) return ''
  const prev = lastPicked.get(key)
  let idx = Math.floor(Math.random() * pool.length)
  if (pool.length > 1 && pool[idx] === prev) {
    idx = (idx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length
  }
  const text = pool[idx]
  lastPicked.set(key, text)
  return Object.keys(params).length
    ? text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''))
    : text
}

// 每条文案都按会被念出来的标准写：短句、口语、无表情、无 Markdown、无 URL、无连续标点。
export function bubbleLengthOk(text) {
  return typeof text === 'string' && text.length > 0 && text.length <= 15
}
