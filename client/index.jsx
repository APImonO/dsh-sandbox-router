/**
 * 浏览器半边：输入框左侧的「沙箱」胶囊。
 *
 * 交互：
 *   点胶囊主体 —— 开 / 关
 *   点右侧箭头 —— 展开菜单，可选「本会话使用哪个后端」
 *
 * 状态不自己存：每次展开或切换后都通过宿主命令 `/sandbox`、`/sandbox backends`
 * 各读一次，所以界面永远和会话里的真实状态一致。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { backendLabel, labelFor, parseBackends, parseStatus, toggleCommand } from './format.js'

export const inject = ['sessions', 'slots']

function useSandbox(sessionId, sessions) {
  const [state, setState] = useState({ mode: 'off', backend: 'auto', session: null, ready: false })
  const [backends, setBackends] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const run = useCallback(
    async (line) => {
      const handle = sessions?.binding?.(sessionId)?.session ?? null
      if (!handle) throw new Error('session not ready')
      const result = await handle.command(line)
      if (!result?.ok) throw new Error(result?.error?.message ?? 'command failed')
      return result
    },
    [sessionId, sessions],
  )

  const refresh = useCallback(async () => {
    try {
      const status = await run('/sandbox')
      setState({ ...parseStatus(status?.value?.text), ready: true })
      setError(null)
      const list = await run('/sandbox backends')
      setBackends(parseBackends(list?.value?.text))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }, [run])

  const act = useCallback(
    async (line) => {
      if (busy) return
      setBusy(true)
      try {
        await run(line)
        await refresh()
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause))
      } finally {
        setBusy(false)
      }
    },
    [busy, refresh, run],
  )

  return { state, backends, error, busy, refresh, act }
}

export function SandboxPill({ sessionId, sessions }) {
  const { state, backends, error, busy, refresh, act } = useSandbox(sessionId, sessions)
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)

  useEffect(() => {
    refresh().catch(() => {})
  }, [refresh])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const on = state.mode === 'on'
  const dotColor = error ? '#F5A623' : on ? '#FF6A4D' : 'currentColor'

  return React.createElement(
    'span',
    { ref: rootRef, style: { position: 'relative', display: 'inline-flex', alignItems: 'center' } },
    React.createElement(
      'button',
      {
        type: 'button',
        onClick: () => act(toggleCommand(state)),
        disabled: busy || !state.ready,
        title: error ? `沙箱不可用：${error}` : on ? `沙箱开启中（${state.backend}）— 点击关闭` : '沙箱关闭中 — 点击开启',
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          height: 28,
          padding: '0 8px 0 10px',
          borderRadius: '14px 0 0 14px',
          border: `1px solid ${on ? 'rgba(255,106,77,0.55)' : 'rgba(255,255,255,0.16)'}`,
          borderRight: 'none',
          background: on ? 'rgba(255,106,77,0.14)' : 'transparent',
          color: on ? '#FFB4A2' : 'inherit',
          font: 'inherit',
          fontSize: 12,
          cursor: busy ? 'progress' : 'pointer',
          opacity: state.ready ? 1 : 0.6,
        },
      },
      React.createElement('span', {
        style: { width: 7, height: 7, borderRadius: '50%', background: dotColor, opacity: on || error ? 1 : 0.45 },
      }),
      labelFor(state),
    ),
    React.createElement(
      'button',
      {
        type: 'button',
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-label': '选择沙箱后端',
        onClick: () => setOpen((value) => !value),
        style: {
          height: 28,
          width: 22,
          borderRadius: '0 14px 14px 0',
          border: `1px solid ${on ? 'rgba(255,106,77,0.55)' : 'rgba(255,255,255,0.16)'}`,
          background: on ? 'rgba(255,106,77,0.14)' : 'transparent',
          color: on ? '#FFB4A2' : 'inherit',
          fontSize: 10,
          lineHeight: 1,
          cursor: 'pointer',
        },
      },
      '▾',
    ),
    open
      ? React.createElement(
          'div',
          {
            role: 'menu',
            style: {
              position: 'absolute',
              bottom: 'calc(100% + 6px)',
              left: 0,
              minWidth: 180,
              padding: 6,
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'var(--dsh-surface, #1b1b1b)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
              zIndex: 30,
              fontSize: 12,
            },
          },
          React.createElement(MenuItem, {
            label: on ? '关闭沙箱' : '开启沙箱',
            hint: on ? 'off' : 'on',
            onPick: () => {
              setOpen(false)
              return act(toggleCommand(state))
            },
          }),
          backends.length
            ? React.createElement(
                'div',
                { style: { margin: '6px 6px 2px', opacity: 0.5, fontSize: 11 } },
                '本会话使用',
              )
            : null,
          ...backends.map((entry) =>
            React.createElement(MenuItem, {
              key: entry.id,
              label: backendLabel(entry, state),
              hint: entry.id === state.backend ? '●' : '',
              onPick: () => {
                setOpen(false)
                return act(`/sandbox use ${entry.id}`)
              },
            }),
          ),
          React.createElement(MenuItem, {
            label: '跟随配置顺序',
            hint: '',
            onPick: () => {
              setOpen(false)
              return act('/sandbox use auto')
            },
          }),
          error
            ? React.createElement('div', { style: { margin: '6px', color: '#F5A623', fontSize: 11, lineHeight: 1.4 } }, error)
            : null,
        )
      : null,
  )
}

function MenuItem({ label, hint, onPick }) {
  return React.createElement(
    'button',
    {
      type: 'button',
      role: 'menuitem',
      onClick: onPick,
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        width: '100%',
        padding: '6px 8px',
        border: 'none',
        borderRadius: 6,
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        fontSize: 12,
        textAlign: 'left',
        cursor: 'pointer',
      },
      onMouseEnter: (event) => {
        event.currentTarget.style.background = 'rgba(255,255,255,0.08)'
      },
      onMouseLeave: (event) => {
        event.currentTarget.style.background = 'transparent'
      },
    },
    React.createElement('span', null, label),
    hint ? React.createElement('span', { style: { opacity: 0.45 } }, hint) : null,
  )
}

export function apply(ctx) {
  const sessions = ctx.sessions
  ctx.slots.inject('conversation.input.left', () =>
    ctx.slots.register(
      {
        name: 'conversation.input.left',
        id: 'sandbox-router',
        order: 15,
        inject: (sessionId) => ({ sessionId, sessions }),
      },
      SandboxPill,
    ),
  )
}
