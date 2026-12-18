import { restoreBackup } from '../server/backup.mjs'
const [archive, key, newDir] = process.argv.slice(2)
if (!archive || !key || !newDir)
  throw Error('Usage: npm run restore -- <archive.kbackup> <recovery.key> <new-data-directory>')
console.log('Recovered into the new directory:', await restoreBackup(archive, key, newDir))

