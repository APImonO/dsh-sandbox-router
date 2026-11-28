/**
 * The single line injected into the model's system prompt.
 *
 * Without it the model cannot tell which world it is in and will guess, which is
 * exactly the failure mode this plugin exists to avoid.
 */

/**
 * @param {object} input
 * @param {'on'|'off'} [input.mode]
 * @param {string} [input.source]
 * @param {string|null} [input.backend]
 * @param {{isolation?:string, filesystem?:string, network?:string}} [input.capabilities]
 * @param {{automount?:boolean, distro?:string}} [input.detail]
 * @returns {string}
 */
export function describeSandbox({ mode = 'off', source = 'default', backend = null, capabilities = {}, detail = {} } = {}) {
  if (mode !== 'on') {
    return 'Sandbox: off — shell commands run on the host. Linux commands need the sandbox enabled (/sandbox on).'
  }
  const isolation = capabilities?.isolation ?? 'unknown'
  const filesystem = capabilities?.filesystem ?? 'unknown'
  const parts = [`isolation=${isolation}`, `filesystem=${filesystem}`]
  if (detail && typeof detail.automount === 'boolean') parts.push(`automount=${detail.automount}`)
  if (detail && detail.distro) parts.push(`distro=${detail.distro}`)
  const head = `Sandbox: on (source=${source}) · backend=${backend ?? 'unknown'} · ${parts.join(', ')}`
  const tail = ' · Windows paths appear inside as /mnt/<drive>/...'
  return head + tail
}
