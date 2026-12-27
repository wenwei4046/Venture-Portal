// node --require guard.cjs — this process may reach nothing but this computer (and, with GUARD_ALSO, the hosts named there):
// the app that is measured never speaks to production, whatever it was built with.
const net = require('node:net')
const also = (process.env.GUARD_ALSO || '').split(',').filter(Boolean)
const mine = h => !h || /^(localhost|127\.|::1$|0\.0\.0\.0|\[::1\])/.test(h) || also.some(a => h === a || h.endsWith('.' + a))
const was = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  let o = args[0]
  if (Array.isArray(o)) o = o[0]
  const host = typeof o === 'object' && o ? o.host ?? o.servername : typeof args[1] === 'string' ? args[1] : undefined
  if (o && typeof o === 'object' && o.path && !o.port) return was.apply(this, args) // a pipe
  if (!mine(host)) {
    process.stderr.write(`GUARD refused ${host}\n`)
    const e = Object.assign(new Error(`refused here: ${host}`), { code: 'EGUARD' })
    process.nextTick(() => this.destroy(e))
    return this
  }
  return was.apply(this, args)
}
