// Bootstrap credentials are unique to this machine. The database stores no shared default login.
import { randomBytes, createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
const dir = path.resolve(process.env.HOTEL_DATA_DIR || '.hotel'),
  token = randomBytes(32).toString('hex')
await mkdir(dir, { recursive: true })
await writeFile(
  path.join(dir, 'owner-invite.json'),
  JSON.stringify({
    hash: createHash('sha256').update(token).digest('hex'),
    until: Date.now() + 15 * 60000,
  }),
  { mode: 0o600 }
)
console.log(
  'Open /admin, choose Set up staff access, and paste this invitation within 15 minutes.\n\n' +
    token +
    '\n\nKeep this terminal private. This works only before the first owner is created.'
)
