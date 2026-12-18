// Never let URL options override the app's certificate verification or client settings.
export function connectionOptions(connectionString, admin = false) {
  let url
  try { url = new URL(connectionString) } catch { throw Error('Invalid PostgreSQL URL.') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
      !url.password || !url.username || url.hash ||
      [...url.searchParams].some(([k, v]) => k !== 'sslmode' || !['require', 'verify-full'].includes(v)))
    throw Error('Use a PostgreSQL URL with encoded credentials and no extra options. Verified TLS is required.')
  if (!admin && /^(postgres|supabase_admin|authenticator|service_role)(\.|$)/i.test(decodeURIComponent(url.username)))
    throw Error('Use a dedicated, unprivileged hotel database login.')
  url.search = ''
  const ca = process.env.DATABASE_CA_CERT?.replaceAll('\\n', '\n')
  return {
    connectionString: url.href,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    connectionTimeoutMillis: 8000,
  }
}

export async function enterRuntime(client) {
  const { rows } = await client.query(`
    select rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication,
      exists(select 1 from pg_namespace where nspname='hotel' and nspowner=r.oid) as owns_schema
    from pg_roles r where rolname in (session_user,'hotel_runtime')`)
  if (rows.length !== 2 || rows.some(r => r.rolsuper || r.rolbypassrls || r.rolcreaterole ||
      r.rolcreatedb || r.rolreplication || r.owns_schema || (r.rolname === 'hotel_runtime' && r.rolcanlogin)))
    throw Error('The hotel requires a restricted database login and runtime role.')
  await client.query('set local role hotel_runtime')
}
