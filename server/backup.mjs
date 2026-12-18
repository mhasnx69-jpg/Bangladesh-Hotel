import path from 'node:path'
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { mkdir, readFile, writeFile, mkdtemp, rm, rename, stat, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { privileged, privateDir } from './db.mjs'
import { master } from './auth.mjs'
import { permit, insist, hosted, uid } from './validation.mjs'

const signature = Buffer.from('KOLLOL-BACKUP-1\n')
const limit = 256 * 1024 * 1024
async function recoveryKey() {
  const keyFile = path.join(privateDir(), 'recovery.key')
  try {
    await writeFile(keyFile, randomBytes(32), { flag: 'wx', mode: 0o600 })
  }
  catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  const key = await readFile(keyFile)
  insist(key.length === 32, 'Invalid recovery key file', 500)
  return key
}
export async function listBackups(user) {
  permit(user, 'owner')
  if (hosted() || process.env.DATABASE_URL) return []
  try {
    return (await readdir(path.join(privateDir(), 'archives'))).filter(n => n.endsWith('.kbackup')).sort().reverse()
  }
  catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
}
export async function createBackup(user) {
  permit(user, 'owner')
  insist(!hosted() && !process.env.DATABASE_URL, 'This backup tool is for the local embedded database.', 409)
  await privileged(tx => tx.audit('backup.create.' + user.id, 'local'))
  const folder = path.join(privateDir(), 'archives')
  await mkdir(folder, { recursive: true })
  const secret = Buffer.from(await master(), 'utf8')
  const snapshot = await globalThis[Symbol.for('kollol.dumpDatabase')]()
  const blob = Buffer.from(await snapshot.arrayBuffer())
  insist(blob.length < limit, 'Snapshot exceeds the local archive limit.', 413)
  const size = Buffer.alloc(4)
  size.writeUInt32BE(secret.length)
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', await recoveryKey(), iv)
  cipher.setAAD(signature)
  const payload = Buffer.concat([cipher.update(size), cipher.update(secret), cipher.update(blob), cipher.final()])
  const name = new Date().toISOString().replace(/[:.]/g, '-') + '-' + uid().slice(0, 6) + '.kbackup'
  const target = path.join(folder, name)
  await writeFile(target + '.part', Buffer.concat([signature, iv, cipher.getAuthTag(), payload]), { flag: 'wx', mode: 0o600 })
  await rename(target + '.part', target)
  return { name, bytes: payload.length }
}
export async function restoreBackup(filename, keyFile, destination) {
  // Restore exclusively into a new directory. A partial restore never replaces a working hotel.
  insist((await stat(filename)).size < limit + 65536, 'Archive is too large')
  const data = await readFile(filename), key = await readFile(keyFile), offset = signature.length
  insist(key.length === 32 && data.subarray(0, offset).equals(signature), 'Invalid archive or recovery key')
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(offset, offset + 12))
  decipher.setAAD(signature)
  decipher.setAuthTag(data.subarray(offset + 12, offset + 28))
  const clear = Buffer.concat([decipher.update(data.subarray(offset + 28)), decipher.final()])
  const n = clear.readUInt32BE(0)
  insist(n >= 40 && n < 65536 && n + 4 < clear.length, 'Invalid archive contents')
  const target = path.resolve(destination)
  await mkdir(target, { mode: 0o700 })
  let db
  try {
    await writeFile(path.join(target, 'secret'), clear.subarray(4, 4 + n), { flag: 'wx', mode: 0o600 })
    db = await PGlite.create({ dataDir: path.join(target, 'postgres'), loadDataDir: new Blob([clear.subarray(4 + n)]) })
    await db.exec("set search_path to hotel,public; delete from sessions; delete from challenges; update staff set invite_hash=null,invite_expiry=null; update channel_runs set lease=null,until_at=null")
    const counts = (await db.query('select (select count(*)::int from bookings) bookings,(select count(*)::int from payments) payments,(select count(*)::int from staff) staff,(select count(*)::int from rooms) rooms')).rows[0]
    await db.close()
    db = null
    return counts
  } catch (e) {
    if (db) await db.close().catch(() => { })
    // mkdir above was exclusive, so this path belongs solely to the failed restore attempt.
    await rm(target, { recursive: true, force: true })
    throw e
  }
}
export async function verifyBackup(user, name) {
  permit(user, 'owner')
  insist(!hosted() && !process.env.DATABASE_URL && /^[\dTZ-]+-[a-f0-9]{6}\.kbackup$/.test(name), 'Invalid local backup')
  const root = path.resolve(privateDir())
  const stage = await mkdtemp(path.join(root, 'verify-'))
  try {
    const counts = await restoreBackup(path.join(root, 'archives', name), path.join(root, 'recovery.key'), path.join(stage, 'restored'))
    await privileged(tx => tx.audit('backup.verified.' + user.id, name))
    return counts
  } finally {
    if (path.dirname(stage) === root && path.basename(stage).startsWith('verify-'))
      await rm(stage, { recursive: true, force: true })
  }
}

