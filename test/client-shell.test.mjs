import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

test('设置页采用家族化头部、图标动作、页签与主题变量', () => {
  const source = read('client.js')
  for (const marker of [
    'heroHeader', 'heroTitleLine', 'familyActions', 'dpr-icon-action', 'dpr-icon-btn', 'dpr-icon-tooltip',
    'dpr-tab', "id: 'dpr-pane-overview'", "id: 'dpr-pane-config'", "id: 'dpr-pane-diagnostics'",
    'role: \'tablist\'', 'ICON_REFRESH', 'ICON_RELOAD', 'ICON_GITHUB',
    'GITHUB_URL = \'https://github.com/Dawn-zZ/dsh-pet-reminder\'',
    '--dsw-alias-state-business-primary', 'body[data-ds-dark-theme]',
  ]) assert.ok(source.includes(marker), `缺少家族化界面标记：${marker}`)
  const used = [...new Set([...source.matchAll(/\bcss\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))]
  const block = source.match(/const css = \{([\s\S]*?)\n    \}/)[1]
  const defined = [...block.matchAll(/^      ([A-Za-z0-9_]+):/gm)].map((m) => m[1])
  assert.deepEqual(used.filter((key) => !defined.includes(key)), [], '存在未定义的样式键')
})

test('设置页重载动作调用同源 Host 接口，客户端只发 POST', () => {
  const source = read('client.js')
  assert.match(source, /api\('\/reload',\s*\{\s*method:\s*'POST'/)
  assert.match(source, /disabled:\s*busy \|\| reloadBusy/)
  const host = read('src/runtime/app.js')
  assert.match(host, /req\.method === 'POST' && sub === '\/reload'/)
  assert.match(host, /isLoopbackRequest\(req\)/)
  assert.match(host, /isSameOriginRequest\(req\)/)
  assert.match(host, /hmr\.reconcileProfile\(\[PLUGIN_NAME\]\)/)
  assert.match(host, /当前宿主不支持热重载/)
})

test('README 不写插件自身版本号，包版本已更新', () => {
  const pkg = JSON.parse(read('package.json'))
  const readme = read('README.md')
  assert.equal(pkg.version, '0.3.1')
  assert.equal(readme.includes(`\`${pkg.version}\``), false)
  assert.equal(readme.includes('本插件版本'), false)
  assert.match(readme, /重新读取、重载插件和帮助与反馈/)
})

test('插件详情标题与摘要同源，设置页中文名一致且 README 不写版本', () => {
  const pkg = JSON.parse(read('package.json'))
  const zh = JSON.parse(read('locale/zh.json'))
  const en = JSON.parse(read('locale/en.json'))
  const readme = read('README.md')
  const client = read('client.js')
  assert.equal(zh.meta.title, '桌宠提醒')
  assert.ok(client.includes(`'${zh.meta.title}'`), '设置页标题应与 locale meta.title 一致')
  assert.ok(zh.meta.description.length > 30)
  assert.ok(en.meta.title && en.meta.description.length > 30)
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.ok(pkg.description.includes('桌宠') && pkg.description.includes('原位'))
  assert.match(readme, /^# 桌宠提醒/)
  assert.equal(/\bv?\d+\.\d+\.\d+\b/.test(readme), false, 'README 不应含插件版本号')
})
