import { readFile } from 'node:fs/promises'
import { seed } from '../server/seed.mjs'

// Run inside a single administrator transaction. Only a new dedicated database is supported.
export async function initializeHotel(client) {
  const exists = await client.query("select to_regnamespace('hotel') as name")
  if (exists.rows[0].name)
    throw Error('A hotel schema already exists; initialization stopped.')
  await client.query(
    await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8')
  )
  await client.query(
    await readFile(
      new URL('../server/migrations/002-commerce.sql', import.meta.url),
      'utf8'
    )
  )
  await seed({ q: (s, p) => client.query(s, p) })
  await client.query(await readFile(new URL('../server/migrations/003-room-desk.sql', import.meta.url), 'utf8'))
  await client.query(await readFile(new URL('../server/migrations/004-integrations.sql', import.meta.url), 'utf8'))
  await client.query(await readFile(new URL('../server/migrations/005-security.sql', import.meta.url), 'utf8'))
  // Pre-create the restricted login in the Supabase dashboard. No password enters this script.
  await client.query('grant hotel_runtime to hotel_app')
  await client.query(`update hotel.settings set data=data || '{"online":false,"desk":false,"dining":false}'::jsonb where id='sales'`)
  await client.query("update hotel.offers set data=data || '{\"active\":false}'::jsonb")
}
