import { randomBytes, createHash } from 'node:crypto'
import { email } from '../server/validation.mjs'

// Requires an administrator transaction. Never reset an enrolled owner or change their address.
export async function inviteFirstOwner(client, input) {
  const address = email(input)
  await client.query('lock table hotel.staff in share row exclusive mode')
  const { rows } = await client.query("select id,email,active,hash,factor from hotel.staff where role='owner'")
  const token = randomBytes(32).toString('hex')
  const digest = createHash('sha256').update(token).digest('hex')
  if (!rows.length) {
    await client.query(`insert into hotel.staff(id,email,role,invite_hash,invite_expiry)
      values('hosted-owner',$1,'owner',$2,now()+interval '15 minutes')`, [address, digest])
  } else {
    const [owner] = rows
    if (rows.length !== 1 || owner.id !== 'hosted-owner' || owner.email !== address ||
        !owner.active || owner.hash || owner.factor)
      throw Error('An owner already exists. No changes made.')
    await client.query(`update hotel.staff set invite_hash=$1,invite_expiry=now()+interval '15 minutes'
      where id='hosted-owner'`, [digest])
  }
  await client.query("insert into hotel.audit(actor_id,action,target) values ('setup','owner.invited','hosted-owner')")
  return token
}
