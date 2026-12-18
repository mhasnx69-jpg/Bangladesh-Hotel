import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)

export default async function startBrowserFixture() {
  const tempRoot = path.resolve(tmpdir())
  const supplied = process.env.HOTEL_E2E_DIR
  const dir = supplied || await mkdtemp(path.join(tempRoot, 'kollol-browser-'))
  process.env.HOTEL_E2E_DIR = dir

  // Start Next directly. On Windows a shell wrapper can leave a grandchild listening after Playwright exits.
  const server = spawn(process.execPath, [
    require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3168'
  ], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      HOTEL_DATA_DIR: dir,
      HOTEL_MODE: 'local',
      DATABASE_URL: '',
      SSLC_STORE_ID: '',
      SSLC_STORE_PASSWORD: '',
      RESEND_API_KEY: '',
      VERCEL: ''
    }
  })
  const stopped = once(server, 'close').catch(() => { })
  async function cleanup() {
    if (server.exitCode === null && !server.killed) server.kill()
    await stopped
    // Only a directory created by this fixture is disposable. Explicit test data survives teardown.
    if (!supplied && path.dirname(dir) === tempRoot && path.basename(dir).startsWith('kollol-browser-')) {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Test server startup timed out.')), 120000)
      const finished = (fn, value) => {
        clearTimeout(timeout)
        fn(value)
      }
      let output = ''
      server.stdout.on('data', chunk => {
        output = (output + chunk.toString()).slice(-2000)
        if (/Ready in/i.test(output)) finished(resolve)
      })
      server.stderr.on('data', chunk => process.stderr.write(chunk))
      server.once('error', error => finished(reject, error))
      server.once('exit', code => finished(reject, Error('Test server exited with code ' + code)))
    })
    return cleanup
  } catch (error) {
    await cleanup()
    throw error
  }
}

