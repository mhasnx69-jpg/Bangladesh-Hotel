// Run beside the web process. Only the web process opens the embedded database.
import { setTimeout as delay } from 'node:timers/promises'
const base = new URL(process.env.CHANNEL_APP_ORIGIN || 'http://127.0.0.1:3000')
if (base.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
  throw Error('Remote integration needs HTTPS.')
if (!process.env.CHANNEL_WORKER_KEY || process.env.CHANNEL_WORKER_KEY.length < 32)
  throw Error('Configure CHANNEL_WORKER_KEY on both processes.')
const horizon = Number(process.env.CHANNEL_HORIZON_DAYS || 30)
if (!Number.isInteger(horizon) || horizon < 1 || horizon > 365)
  throw Error('Choose a horizon of 1–365 days.')
do {
  for (const provider of ['booking', 'agoda']) {
    try {
      const start = Date.now() + 6 * 3600000
      for (let offset = 0; offset < horizon; offset += 30) {
        const from = new Date(start + offset * 86400000).toISOString().slice(0, 10)
        const res = await fetch(new URL('/api/channel', base), {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.CHANNEL_WORKER_KEY },
          body: JSON.stringify({ action: 'sync', provider, from, days: Math.min(30, horizon - offset) }),
          signal: AbortSignal.timeout(60000)
        })
        if (!res.ok) throw Error('HTTP ' + res.status)
        const result = await res.json()
        console.log(provider, from, result.mode, result.sent)
      }
    } catch (e) {
      console.error(provider, 'sync incomplete:', e.message)
      if (process.argv.includes('--once')) process.exitCode = 1
    }
  }
  if (process.argv.includes('--once')) break
  await delay(60000)
} while (true)

