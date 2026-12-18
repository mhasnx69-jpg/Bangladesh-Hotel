import type { NextApiRequest, NextApiResponse } from 'next'
import { guard, problem } from '../../server/http.mjs'
import { run } from '../../server/service.mjs'
export const config = { api: { bodyParser: { sizeLimit: '2200kb' } } }
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const op = req.body?.op
    if (typeof op !== 'string' || !/^[a-zA-Z]{2,20}$/.test(op))
      return res.status(400).json({ error: 'Unknown action' })
    if (op !== 'photo' && Buffer.byteLength(JSON.stringify(req.body)) > (op === 'admin' ? 512 * 1024 : 32 * 1024))
      return res.status(413).json({ error: 'Request too large' })
    await guard(req, op)
    res.json(await run(op, req.body, req, res))
  } catch (error) {
    problem(res, error)
  }
}
