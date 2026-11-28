/**
 * WSL2 helpers: path mapping, argv assembly and distro discovery.
 *
 * Everything here is pure except `listDistros`, which takes an injected spawn
 * function so the module can be tested without WSL installed.
 */

/**
 * Map an absolute Windows path to its WSL view.
 *
 * `D:\dsh\work\x` -> `/mnt/d/dsh/work/x`
 *
 * UNC paths are rejected: they cannot be mapped deterministically.
 *
 * @param {string} winPath
 * @returns {string}
 */
export function toWslPath(winPath) {
  if (typeof winPath !== 'string' || !winPath.trim()) {
    throw new Error('path required')
  }
  const raw = winPath.trim()
  if (/^(\\\\|\/\/)/.test(raw)) {
    throw new Error(`UNC path is not supported: ${raw}`)
  }
  const match = /^([A-Za-z]):[\\/]?(.*)$/.exec(raw)
  if (!match) {
    throw new Error(`not an absolute Windows path: ${raw}`)
  }
  const drive = match[1].toLowerCase()
  const rest = match[2].replace(/\\/g, '/')
  return rest ? `/mnt/${drive}/${rest}` : `/mnt/${drive}`
}

/**
 * Build the argv for one confined command.
 *
 * The command is passed as a single argv element, so no shell quoting is
 * involved on the Windows side.
 *
 * @param {{distro:string, command:string, cwd?:string}} input
 * @returns {string[]}
 */
export function buildArgv({ distro, command, cwd } = {}) {
  if (!distro) throw new Error('distro required')
  if (typeof command !== 'string' || command.length === 0) throw new Error('command required')
  const argv = ['-d', distro]
  if (cwd) argv.push('--cd', toWslPath(cwd))
  argv.push('--', 'bash', '-lc', command)
  return argv
}

/**
 * Parse `wsl.exe --list --quiet` output (UTF-16 on some Windows builds, BOM-prefixed).
 *
 * @param {string} stdout
 * @returns {string[]}
 */
export function parseDistroList(stdout) {
  return String(stdout ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/\u0000/g, '').trim())
    .filter((line) => line.length > 0)
}

/**
 * Pick the distro to use.
 *
 * @param {string|null} preferred configured distro (null = auto)
 * @param {string[]} available installed distros
 * @returns {string}
 */
export function pickDistro(preferred, available) {
  const list = Array.isArray(available) ? available : []
  if (list.length === 0) {
    const error = new Error('no WSL distro installed')
    error.code = 'WSL_NO_DISTRO'
    throw error
  }
  if (preferred) {
    if (list.includes(preferred)) return preferred
    const error = new Error(`distro not found: ${preferred} (available: ${list.join(', ')})`)
    error.code = 'WSL_DISTRO_NOT_FOUND'
    throw error
  }
  if (list.length === 1) return list[0]
  const error = new Error(`multiple distros installed, pick one via config.distro: ${list.join(', ')}`)
  error.code = 'WSL_DISTRO_AMBIGUOUS'
  throw error
}
