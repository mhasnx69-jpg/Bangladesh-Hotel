import type { NextApiRequest, NextApiResponse } from 'next'
import { checkHost, limitCaller, problem } from '../../server/http.mjs'
import { callback } from '../../server/gateway.mjs'
export const config = { api: { bodyParser: { sizeLimit: '32kb' } } }
export default async function gateway(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    checkHost(req)
    if (req.method !== 'POST') return res.status(405).end()
    await limitCaller(req, 'gateway', 300)
    // Failure/cancel redirects only change the view. A verified IPN is authoritative.
    if (['fail', 'cancel'].includes(String(req.query.event)))
      return res.redirect(303, '/account')
    await callback(req.body)
    if (req.query.event === 'ipn') return res.status(200).send('OK')
    res.redirect(303, '/account')
  } catch (e) {
    problem(res, e)
  }
}
