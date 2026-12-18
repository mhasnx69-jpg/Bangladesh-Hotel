import { privileged } from './db.mjs'
import { gatewayReady, refundGateway } from './gateway.mjs'
import { hosted, insist, permit, text, uid } from './validation.mjs'

const environment = () => process.env.SSLC_ENV === 'live' ? 'live' : 'sandbox'
const referenceOK = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(value)

export async function refund(user, requestId) {
  permit(user, 'owner', 'accounts')
  const id = text(requestId)
  const job = await privileged(async tx => {
    const r = await tx.one("select * from requests where id=$1 and kind='refund' for update", [id])
    insist(r && ['open', 'second_approval'].includes(r.status), 'Refund already resolved or being reconciled')
    const receipts = await tx.q("select * from payments where booking=$1 and status in ('received','verified','simulated','refunded') order by id for update", [r.booking])
    const gateway = receipts.find(p => p.method === 'sslcommerz' && p.status === 'verified')
    insist(!receipts.some(p => p.status === 'received'), 'Counter receipts require desk reconciliation.')
    insist(receipts.reduce((sum, p) => sum + p.amount, 0) >= r.charge && r.charge > 0, 'Refund exceeds payment balance')
    if (gateway) {
      insist(gatewayReady() && receipts.length === 1 && gateway.amount === r.charge && referenceOK(gateway.data.bank) &&
        gateway.data.environment === environment(), 'Check the original merchant, environment and payment in reconciliation.', 409)
    }
    const settings = (await tx.one("select data from settings where id='property'")).data
    if (r.charge > settings.refundThreshold && r.status === 'open') {
      await tx.q("update requests set status='second_approval',reply=$2 where id=$1", [id, user.id])
      await tx.audit('refund.first_approval.' + user.id, id)
      return null
    }
    if (r.status === 'second_approval')
      insist(r.reply !== user.id, 'A different authorized staff member must approve', 403)
    if (!gateway) {
      insist(!hosted(), 'Reconcile this refund with the payment provider.', 409)
      await tx.q("insert into payments(id,booking,amount,method,status,ref) values($1,$2,$3,'demo-refund','refunded',$4)", [uid(), r.booking, -r.charge, id])
      await tx.q("update requests set status='done',reply='Test refund recorded' where id=$1", [id])
      await tx.audit('refund.test_completed.' + user.id, id)
      return null
    }
    // Commit a unique intent before contacting the merchant. A timeout can mean the merchant accepted it.
    await tx.q("insert into gateway_refunds(id,payment,amount,bank,environment,state) values($1,$2,$3,$4,$5,'submitting')",
      [id, gateway.id, r.charge, gateway.data.bank, environment()])
    await tx.q("update requests set status='reconciliation',reply='Awaiting merchant confirmation' where id=$1", [id])
    await tx.audit('refund.submitted.' + user.id, id)
    return { bank: gateway.data.bank, payment: gateway.id, amount: r.charge }
  })
  if (!job) return { ok: true }
  let reply
  try {
    reply = await refundGateway({
      bank_tran_id: job.bank,
      refund_amount: String(job.amount),
      refund_remarks: 'Cancelled reservation',
      refe_id: id
    })
    insist(reply.APIConnect === 'DONE' && reply.status === 'success' && reply.bank_tran_id === job.bank &&
      (reply.trans_id || reply.tran_id) === job.payment && referenceOK(reply.refund_ref_id), 'Submission needs reconciliation')
  } catch {
    await privileged(tx => tx.q("update gateway_refunds set state='unknown',updated=now() where id=$1 and state='submitting'", [id]))
    insist(false, 'Submission outcome is unknown. Find the merchant refund reference and check its status.', 409)
  }
  await privileged(tx => tx.q("update gateway_refunds set state='pending',reference=$2,updated=now() where id=$1 and state='submitting'", [id, reply.refund_ref_id]))
  return { ok: true }
}

export async function checkRefund(user, id, manualReference, confirmedAmount) {
  permit(user, 'owner', 'accounts')
  const job = await privileged(tx => tx.one('select * from gateway_refunds where id=$1', [text(id)]))
  insist(job && job.environment === environment(), 'Refund unavailable in this environment', 409)
  if (job.state === 'refunded') return { ok: true }
  const ref = job.reference || manualReference
  insist(referenceOK(ref), 'Enter the refund reference from the merchant dashboard.')
  const reply = await refundGateway({ refund_ref_id: ref })
  insist(reply.APIConnect === 'DONE' && reply.bank_tran_id === job.bank && (reply.trans_id || reply.tran_id) === job.payment &&
    reply.refund_ref_id === ref && ['processing', 'refunded', 'cancelled'].includes(reply.status) &&
    (reply.refund_amount == null || Number(reply.refund_amount) === job.amount), 'Merchant status or payment reference did not match', 409)
  // Manual reconciliation additionally needs proof of the exact amount for a reference supplied by staff.
  if (!job.reference)
    insist(Number(reply.refund_amount ?? confirmedAmount) === job.amount, 'Confirm the exact amount shown against this reference on the merchant dashboard.', 409)
  return privileged(async tx => {
    const current = await tx.one('select * from gateway_refunds where id=$1 for update', [id])
    if (current.state === 'refunded') return { ok: true }
    insist(!current.reference || current.reference === ref, 'Refund reference changed', 409)
    if (!current.reference)
      await tx.audit('refund.reference_checked.' + user.id, id + ' ' + ref + ' BDT ' + job.amount)
    await tx.q('update gateway_refunds set state=$2,reference=$3,updated=now() where id=$1', [id, reply.status, ref])
    if (reply.status === 'refunded') {
      const p = await tx.one('select booking from payments where id=$1', [job.payment])
      await tx.q("insert into payments(id,booking,amount,method,status,ref) values($1,$2,$3,'sslcommerz-refund','refunded',$4)", [uid(), p.booking, -job.amount, id])
      await tx.q("update requests set status='done',reply='Merchant confirmed refund' where id=$1", [id])
    }
    await tx.audit('refund.check.' + user.id, id + ' ' + reply.status)
    return { ok: true, status: reply.status }
  })
}

