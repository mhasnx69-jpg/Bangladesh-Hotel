import type { NextApiRequest, NextApiResponse } from 'next'
import { authorizeBridge, importStay, syncStock } from '../../server/channels.mjs'
import { checkHost, limitCaller, problem } from '../../server/http.mjs'
import { insist } from '../../server/validation.mjs'

export const config = { api: { bodyParser: { sizeLimit: '16kb' } } }
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control','no-store')
  try {
    checkHost(req)
    await limitCaller(req, 'channel', 600)
    insist(req.method === 'POST' && req.headers['content-type']?.split(';')[0] === 'application/json','Use a JSON POST.',405)
    const {provider, action} = req.body
    insist(provider==='booking' || provider==='agoda','Unsupported provider')
    if(action==='reservation'){
      authorizeBridge(req.headers.authorization,process.env[provider.toUpperCase()+'_INBOUND_KEY'])
      return res.json(await importStay(provider,req.body))
    }
    insist(action==='sync','Unknown integration action')
    authorizeBridge(req.headers.authorization,process.env.CHANNEL_WORKER_KEY)
    res.json(await syncStock(provider,req.body.from,req.body.days))
  }catch(e){problem(res,e)}
}

