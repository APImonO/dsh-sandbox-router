/**
 * 纯函数：把宿主返回的命令文本变成界面状态。
 *
 * 单独成文件是为了能在 Node 里直接单测——组件本身依赖 React，测不了。
 */

/** 从 `/sandbox` 的输出里读出模式与后端。 */
export function parseStatus(text) {
  const raw = String(text ?? '')
  const mode = /Sandbox:\s*(on|off)/i.exec(raw)?.[1]?.toLowerCase() ?? 'off'
  const backend = /backend:\s*([\w.@/-]+)/i.exec(raw)?.[1] ?? 'auto'
  const session = /session override:\s*([\w.@/-]+)/i.exec(raw)?.[1] ?? null
  return { mode, backend, session }
}

/**
 * 从 `/sandbox backends` 的输出里读出可选后端。
 * 输出形如：`Backends: • wsl   docker   ssh`
 */
export function parseBackends(text) {
  const raw = String(text ?? '').replace(/^Backends:\s*/i, '').trim()
  if (!raw) return []
  return raw
    .split(/\s{2,}|\s(?=[•])/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => ({
      id: chunk.replace(/^•\s*/, '').trim(),
      active: chunk.startsWith('•'),
    }))
    .filter((entry) => entry.id.length > 0)
}

/** 胶囊上的一行字。 */
export function labelFor(state) {
  if (!state || state.mode !== 'on') return '沙箱 · 关'
  return `沙箱 · ${state.backend ?? 'auto'}`
}

/** 点击主按钮时该执行的命令。 */
export function toggleCommand(state) {
  return state?.mode === 'on' ? '/sandbox off' : '/sandbox on'
}

/** 菜单项里“当前后端”的显示名。 */
export function backendLabel(entry, state) {
  const suffix = state?.session === entry.id ? '（本会话）' : entry.active ? '（默认）' : ''
  return `${entry.id}${suffix}`
}
