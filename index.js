// dsh-pet-reminder 宿主入口：只做 DSH 生命周期挂载，业务在 src/runtime/app.js。
import { createRuntime, ROUTE } from './src/runtime/app.js'

export const name = 'dsh-pet-reminder'
export const inject = ['webServer', 'connection']

export function apply(ctx) {
  const webServer = ctx.webServer ?? ctx.get?.('webServer')
  if (!webServer?.register) {
    const logger = (typeof ctx.logger === 'function' ? ctx.logger('dsh-pet-reminder') : ctx.logger) ?? console
    ;(logger.warn ?? logger.info ?? console.warn)('[桌宠提醒] 当前 DSH 没有 webServer.register，插件无法挂载设置面板和自检接口')
    return
  }
  const runtime = createRuntime({ ctx })
  ctx.effect(() =>
    webServer.register({
      kind: 'prefix',
      path: ROUTE,
      handler: (req, res) => runtime.handleHttp(req, res),
    }),
  )
  ctx.effect(() => () => runtime.dispose())
  runtime.start()
}
