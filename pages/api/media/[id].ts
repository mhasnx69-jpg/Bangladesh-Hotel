import type { NextApiRequest, NextApiResponse } from 'next'
import { withIdentity } from '../../../server/db.mjs'
import { publicUser } from '../../../server/validation.mjs'
import { checkHost, problem } from '../../../server/http.mjs'
export default async function media(req: NextApiRequest, res: NextApiResponse) {
  try {
    checkHost(req)
    if (req.method !== 'GET' || !/^[0-9a-f]{24}$/.test(String(req.query.id)))
      return res.status(404).end()
    const row = await withIdentity(
      publicUser,
      (tx: {
        one: (
          sql: string,
          args: unknown[]
        ) => Promise<{ encoded: string } | undefined>
      }) => tx.one('select encoded from media where id=$1', [req.query.id])
    )
    if (!row) return res.status(404).end()
    res.setHeader('Content-Type', 'image/webp')
    res.setHeader('Cache-Control', 'public,max-age=86400,immutable')
    res.end(Buffer.from(row.encoded, 'base64'))
  } catch (e) {
    problem(res, e)
  }
}
