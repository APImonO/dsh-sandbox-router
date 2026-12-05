/**
 * 浏览器半边：在输入框左侧挂一个「沙箱」胶囊。
 *
 * 状态不自己存——每次展开都通过宿主命令 `/sandbox` 读一次，点击则提交
 * `/sandbox on|off`。这样客户端永远和会话里的真实状态一致，也不需要在
 * 插件里再造一套 RPC。
 */
import React, { useCallback, useEffect, useState } from 'react'

export const inject = ['sessions', 'slots']

const IDLE = { mode: 'off', backend: 'auto', ready: false }

/** 从 `/sandbox` 的返回文本里读出模式与后端。 */
function parseStatus(text) {
  const mode = /Sandbox:\s*(on|off)/i.exec(text)?.[1]?.toLowerCase() ?? 'off'
  const backend = /backend:\s*([\w.@/-]+)/i.exec(text)?.[1] ?? 'auto'
  return { mode, backend }
}

function SandboxPill({ read, submit }) {
  const [state, setState] = useState(IDLE)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const result = await read()
      if (result?.ok && result.value) {
        setState({ ...parseStatus(String(result.value.text ?? '')), ready: true })
      }
    } catch {
      /* 会话还没落地时静默失败，下一次点击再试 */
    }
  }, [read])

  useEffect(() => {
    let alive = true
    refresh().catch(() => {})
    return () => {
      alive = false
    }
  }, [refresh])

  const onClick = async () => {
    if (busy) return
    setBusy(true)
    try {
      await submit(state.mode === 'on' ? '/sandbox off' : '/sandbox on')
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const on = state.mode === 'on'
  return React.createElement(
    'button',
    {
      type: 'button',
      onClick,
      title: on ? `沙箱：开（${state.backend}）—— 点击关闭` : '沙箱：关 —— 点击开启',
      style: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 28,
        padding: '0 10px',
        borderRadius: 14,
        border: `1px solid ${on ? 'rgba(255,106,77,0.55)' : 'rgba(255,255,255,0.16)'}`,
        background: on ? 'rgba(255,106,77,0.14)' : 'transparent',
        color: on ? '#FFB4A2' : 'inherit',
        font: 'inherit',
        fontSize: 12,
        cursor: busy ? 'progress' : 'pointer',
        opacity: state.ready ? 1 : 0.6,
      },
    },
    React.createElement('span', {
      style: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        background: on ? '#FF6A4D' : 'currentColor',
        opacity: on ? 1 : 0.45,
      },
    }),
    on ? `沙箱 · ${state.backend}` : '沙箱 · 关',
  )
}

export function apply(ctx) {
  const sessions = ctx.sessions

  const live = (sessionId) => {
    const handle = sessions?.binding?.(sessionId)?.session
    if (!handle) throw new Error('this session is not materialized yet')
    return handle
  }

  const submit = async (sessionId, line) => {
    const result = await live(sessionId).command(line)
    if (!result?.ok) throw new Error(result?.error?.message ?? 'command failed')
    return result
  }

  ctx.slots.inject('conversation.input.left', () =>
    ctx.slots.register(
      {
        name: 'conversation.input.left',
        id: 'sandbox-router',
        order: 15,
        inject: (sessionId) => ({
          read: () => submit(sessionId, '/sandbox'),
          submit: (line) => submit(sessionId, line),
        }),
      },
      SandboxPill,
    ),
  )
}
