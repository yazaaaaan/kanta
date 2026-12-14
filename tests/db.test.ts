// Runs the real migration in an in-memory Postgres (PGlite) with a stand-in for
// Supabase's auth schema, then checks who can see and change what.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const OWNER = '00000000-0000-0000-0000-00000000000a'
const ADMIN = '00000000-0000-0000-0000-00000000000b'
const STAFF = '00000000-0000-0000-0000-00000000000c'
const OUTSIDER = '00000000-0000-0000-0000-00000000000d'
const COOWNER = '00000000-0000-0000-0000-00000000000e'
/** Owner of a second, unrelated business (signs up after 0007). */
const RIVAL = '00000000-0000-0000-0000-00000000000f'
/** Signs up after 0008 and has to be approved. */
const NEWBIE = '00000000-0000-0000-0000-000000000010'
const NOSY = '00000000-0000-0000-0000-000000000011'
const INVITED = '00000000-0000-0000-0000-000000000012'
const UNCONFIRMED = '00000000-0000-0000-0000-000000000013'

let db: PGlite

/** The server function: service role, no signed-in user, row-level security bypassed. */
async function server(sql: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
  return (await db.query(sql)).rows
}

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`)
  await db.exec('set role authenticated')
  try {
    return (await db.query<T>(sql, params)).rows
  } finally {
    await db.exec('reset role')
  }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `)
  await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/0002_grants.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/0003_owners.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/0004_staff_add_material.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/0005_push.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/0006_invites.sql', 'utf8'))
  await db.exec(`
    insert into auth.users (id) values ('${OWNER}'), ('${ADMIN}'), ('${STAFF}'), ('${OUTSIDER}'), ('${COOWNER}'), ('${RIVAL}');
    insert into auth.users (id, email) values ('${NEWBIE}', 'new@example.com'), ('${NOSY}', 'nosy@example.com'), ('${INVITED}', 'Invited@Example.com');
    insert into auth.users (id, email, email_confirmed_at) values ('${UNCONFIRMED}', 'sneaky@example.com', null);
  `)
  // First sign-in claims ownership; a second claim does not.
  expect((await as<{ claim_ownership: string }>(OWNER, `select claim_ownership('Yazan')`))[0]!.claim_ownership).toBe('owner')
  expect((await as<{ claim_ownership: string }>(OUTSIDER, `select claim_ownership('Intruder')`))[0]!.claim_ownership).toBe('none')
  // Team members are added by the server function (service role), not from a phone.
  await server(
    `insert into profiles (id, display_name, username, role) values
    ('${ADMIN}', 'Manager', 'manager', 'admin'), ('${STAFF}', 'Munshi', 'munshi', 'staff'), ('${COOWNER}', 'Partner', 'partner', 'owner')`,
  )
  await as(OWNER, `insert into materials (id, name) values ('10000000-0000-0000-0000-000000000001', 'Iron')`)
  await as(STAFF, `insert into parties (id, kind, name) values ('20000000-0000-0000-0000-000000000001', 'vendor', 'Ramesh')`)
  await as(
    STAFF,
    `insert into loads (id, date, party_id, gross_kg, tare_kg, kind)
    values ('30000000-0000-0000-0000-000000000001', '2026-12-01', '20000000-0000-0000-0000-000000000001', 5000, 1000, 'sorted')`,
  )
  await as(
    STAFF,
    `insert into load_lines (id, load_id, material_id, weight_kg)
    values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 4000)`,
  )
  await as(ADMIN, `insert into load_line_prices (load_line_id, rate_per_kg) values ('40000000-0000-0000-0000-000000000001', 32)`)
  await as(OWNER, `insert into payments (party_id, date, direction, amount) values ('20000000-0000-0000-0000-000000000001', '2026-12-02', 'paid', 50000)`)

  // Many businesses: the books above move into one business, then a second owner signs up.
  await db.exec(readFileSync('supabase/migrations/0007_businesses.sql', 'utf8'))
  await as(RIVAL, `select create_business('Gupta Metals', 'Scrap dealer', null, null, 'Pune', 'MH', null, null, 'Ravi Gupta', null)`)
  await as(RIVAL, `insert into materials (id, name) values ('10000000-0000-0000-0000-000000000099', 'Copper')`)
  await as(RIVAL, `insert into parties (id, kind, name) values ('20000000-0000-0000-0000-000000000099', 'vendor', 'Rival vendor')`)

  // New businesses need approval from here on.
  await db.exec(readFileSync('supabase/migrations/0008_business_approval.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/0009_add_stock.sql', 'utf8'))
})

describe('business approval', () => {
  const req = (name: string) => `select request_business('${name}', 'Scrap', null, null, 'Delhi', 'DL', null, null, 'Amit', null) as id`

  it('stops anyone creating a business without approval', async () => {
    await expect(as(NEWBIE, `select create_business('Sneaky', null, null, null, null, null, null, null, 'Amit', null)`)).rejects.toThrow(/permission denied/)
  })

  it('turns sign-up into a pending request the applicant can see, and no one else', async () => {
    await as(NEWBIE, req('Amit Metals'))
    expect(await as<{ status: string; email: string }>(NEWBIE, 'select status, email from business_requests')).toEqual([{ status: 'pending', email: 'new@example.com' }])
    expect(await as(NOSY, 'select id from business_requests')).toHaveLength(0)
    expect(await as(OWNER, 'select id from business_requests')).toHaveLength(0)
    expect(await as(NEWBIE, 'select id from businesses')).toHaveLength(0)
  })

  it('lets only the server approve', async () => {
    const [{ id }] = (await as<{ id: string }>(NEWBIE, 'select id from business_requests')) as [{ id: string }]
    await expect(as(NEWBIE, `select approve_business_request('${id}')`)).rejects.toThrow(/permission denied/)
    await expect(as(OWNER, `select approve_business_request('${id}')`)).rejects.toThrow(/permission denied/)
    await server(`select approve_business_request('${id}')`)
    await server(`select approve_business_request('${id}')`) // twice is harmless
    expect(await as<{ name: string }>(NEWBIE, 'select name from businesses')).toEqual([{ name: 'Amit Metals' }])
    expect(await as<{ role: string }>(NEWBIE, 'select role from profiles where id = auth.uid()')).toEqual([{ role: 'owner' }])
    expect(await as<{ status: string }>(NEWBIE, 'select status from business_requests')).toEqual([{ status: 'approved' }])
    // An approved owner can't ask for a second business.
    await expect(as(NEWBIE, req('Second'))).rejects.toThrow(/already belongs/)
  })

  it('sets up an invited email straight away, once, and only when the email is confirmed', async () => {
    await server(`insert into business_preapprovals (email) values ('invited@example.com'), ('sneaky@example.com')`)
    await as(INVITED, req('Invited Traders'))
    expect(await as<{ name: string }>(INVITED, 'select name from businesses')).toEqual([{ name: 'Invited Traders' }])
    expect(await server(`select used_by from business_preapprovals where email = 'invited@example.com'`)).toEqual([{ used_by: INVITED }])
    // Someone who signed up with that address but never confirmed it waits like everyone else.
    await as(UNCONFIRMED, req('Not yet'))
    expect(await as<{ status: string }>(UNCONFIRMED, 'select status from business_requests')).toEqual([{ status: 'pending' }])
  })

  it('never lets a phone read or add invited emails', async () => {
    await expect(as(OWNER, 'select * from business_preapprovals')).rejects.toThrow(/permission denied/)
    await expect(as(NEWBIE, `insert into business_preapprovals (email) values ('me@x.com')`)).rejects.toThrow(/permission denied/)
  })

  it('lets a rejected applicant fix the details and ask again', async () => {
    await as(NOSY, req('First try'))
    await server(`update business_requests set status = 'rejected', decided_at = now() where user_id = '${NOSY}'`)
    await as(NOSY, req('Second try'))
    expect(await as<{ status: string; business_name: string }>(NOSY, 'select status, business_name from business_requests')).toEqual([
      { status: 'pending', business_name: 'Second try' },
    ])
  })
})

describe('many businesses', () => {
  it('moved the existing books into one business', async () => {
    const [b] = await as<{ name: string }>(OWNER, 'select name from businesses')
    expect(b!.name).toBe('My business')
    expect(await as(STAFF, 'select id from loads')).toHaveLength(1)
  })

  it('never shows one business the other business\'s data', async () => {
    expect(await as(RIVAL, 'select id from loads')).toHaveLength(0)
    expect(await as(RIVAL, 'select name from materials')).toEqual([{ name: 'Copper' }])
    expect(await as(OWNER, 'select name from materials')).toEqual([{ name: 'Iron' }])
    expect(await as(RIVAL, 'select id from payments')).toHaveLength(0)
    expect((await as(RIVAL, 'select id from profiles')).map((r) => r.id)).toEqual([RIVAL])
    expect(await as<{ name: string }>(RIVAL, 'select name from businesses')).toEqual([{ name: 'Gupta Metals' }])
  })

  it('cannot write into or change another business', async () => {
    expect(await as(RIVAL, `update materials set name = 'X' where name = 'Iron' returning id`)).toHaveLength(0)
    await expect(
      as(RIVAL, `insert into loads (business_id, date, party_id, gross_kg, tare_kg, kind) select business_id, '2026-12-03', id, 10, 1, 'sorted' from parties limit 1`),
    ).resolves.toBeDefined() // own vendor, own business: fine
    const ownerBiz = (await as<{ id: string }>(OWNER, 'select id from businesses'))[0]!.id
    await expect(as(RIVAL, `insert into materials (business_id, name) values ('${ownerBiz}', 'Planted')`)).rejects.toThrow(/row-level security/)
  })

  it('lets only owners edit business details, and only their own', async () => {
    expect(await as(STAFF, `update businesses set city = 'X' returning id`)).toHaveLength(0)
    expect(await as(OWNER, `update businesses set city = 'Mumbai' returning id`)).toHaveLength(1)
    expect(await as<{ city: string }>(RIVAL, 'select city from businesses')).toEqual([{ city: 'Pune' }])
  })

  it('stops a login that already has a business from creating another', async () => {
    await expect(as(OWNER, `select create_business('Second', null, null, null, null, null, null, null, 'Yazan', null)`)).rejects.toThrow(/already belongs|permission denied/)
  })
})

describe('roles', () => {
  it('lets staff record and read weights', async () => {
    expect(await as(STAFF, 'select weight_kg from load_lines')).toHaveLength(1)
    expect(await as(STAFF, 'select id from loads')).toHaveLength(1)
  })

  it('hides every money table from staff', async () => {
    for (const t of ['load_prices', 'load_line_prices', 'sale_line_prices', 'payments', 'party_openings', 'rates', 'stock_adjustments']) {
      expect(await as(STAFF, `select * from ${t}`), t).toHaveLength(0)
    }
  })

  it('stops staff from writing rates', async () => {
    await expect(
      as(STAFF, `insert into rates (material_id, date, buy_rate) values ('10000000-0000-0000-0000-000000000001', '2026-12-01', 30)`),
    ).rejects.toThrow(/row-level security/)
  })

  it('lets administrators see money but not change the team', async () => {
    expect(await as(ADMIN, 'select * from payments')).toHaveLength(1)
    expect(await as(ADMIN, 'select * from load_line_prices')).toHaveLength(1)
    await expect(as(ADMIN, `insert into profiles (id, display_name, role) values ('${OUTSIDER}', 'New', 'staff')`)).rejects.toThrow(/row-level security/)
    const changed = await as(ADMIN, `update profiles set role = 'owner' where id = '${ADMIN}' returning id`)
    expect(changed).toHaveLength(0)
  })

  it('lets only managers edit materials', async () => {
    expect(await as(STAFF, `update materials set name = 'X' returning id`)).toHaveLength(0)
    expect(await as(ADMIN, `update materials set low_stock_kg = 500 returning id`)).toHaveLength(1)
  })

  it("keeps each person's notification devices private", async () => {
    await as(STAFF, `insert into push_subscriptions (endpoint, p256dh, auth, device) values ('https://push.example/staff', 'k', 'a', 'Android')`)
    await as(OWNER, `insert into push_subscriptions (endpoint, p256dh, auth, device) values ('https://push.example/owner', 'k', 'a', 'iPhone')`)
    expect(await as(STAFF, 'select endpoint from push_subscriptions')).toEqual([{ endpoint: 'https://push.example/staff' }])
    expect(await as(STAFF, `delete from push_subscriptions where endpoint = 'https://push.example/owner' returning endpoint`)).toHaveLength(0)
    await expect(
      as(STAFF, `insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://push.example/fake', '${OWNER}', 'k', 'a')`),
    ).rejects.toThrow(/row-level security/)
    await expect(as(OUTSIDER, `insert into push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/x', 'k', 'a')`)).rejects.toThrow(
      /row-level security/,
    )
  })

  it('hides invite links from every phone, owners included', async () => {
    await server(`insert into invites (token_hash, role, created_by) values ('abc', 'admin', '${OWNER}')`)
    await expect(as(OWNER, 'select * from invites')).rejects.toThrow(/permission denied/)
    await expect(as(STAFF, `insert into invites (token_hash, role, created_by) values ('x', 'owner', '${STAFF}')`)).rejects.toThrow(/permission denied/)
  })

  it('lets staff add a new material at the gate', async () => {
    const added = await as(STAFF, `insert into materials (name) values ('Brass scrap') returning id`)
    expect(added).toHaveLength(1)
    await expect(as(OUTSIDER, `insert into materials (name) values ('Tin')`)).rejects.toThrow(/row-level security/)
    expect(await as(STAFF, `update materials set name = 'Brass' where name = 'Brass scrap' returning id`)).toHaveLength(0)
  })

  it('shows nothing to someone who is not a member', async () => {
    expect(await as(OUTSIDER, 'select * from loads')).toHaveLength(0)
    expect(await as(OUTSIDER, 'select * from profiles')).toHaveLength(0)
  })

  it('stamps updated_at on the server for sync', async () => {
    const [before] = await as<{ updated_at: string }>(STAFF, `select updated_at from loads`)
    await new Promise((r) => setTimeout(r, 10))
    const [after] = await as<{ updated_at: string }>(STAFF, `update loads set vehicle_no = 'MH12AB1234' returning updated_at`)
    expect(new Date(after!.updated_at).getTime()).toBeGreaterThan(new Date(before!.updated_at).getTime())
  })

  it('rejects impossible weights', async () => {
    await expect(
      as(
        STAFF,
        `insert into loads (date, party_id, gross_kg, tare_kg, kind) values ('2026-12-01', '20000000-0000-0000-0000-000000000001', 100, 500, 'sorted')`,
      ),
    ).rejects.toThrow(/check constraint/)
  })

  it('never hard-deletes: even the owner cannot DELETE rows', async () => {
    await expect(as(OWNER, `delete from loads`)).rejects.toThrow(/permission denied/)
  })

  describe('several owners', () => {
    it('a co-owner has full access, like the founder', async () => {
      expect(await as(COOWNER, 'select * from payments')).toHaveLength(1)
    })

    it('nobody edits team records straight from a phone, not even an owner', async () => {
      const changed = await as(OWNER, `update profiles set role = 'staff' where id = '${COOWNER}' returning id`)
      expect(changed).toHaveLength(0)
      await expect(as(OWNER, `insert into profiles (id, display_name, role) values ('${OUTSIDER}', 'X', 'owner')`)).rejects.toThrow(/row-level security/)
    })

    it('the server can promote and demote a co-owner', async () => {
      await server(`update profiles set role = 'admin' where id = '${COOWNER}'`)
      await server(`update profiles set role = 'owner' where id = '${COOWNER}'`)
      const [p] = await server(`select role from profiles where id = '${COOWNER}'`)
      expect(p).toEqual({ role: 'owner' })
    })

    it('the founding owner can never be demoted, switched off or removed', async () => {
      await expect(server(`update profiles set role = 'admin' where id = '${OWNER}'`)).rejects.toThrow(/founding owner/)
      await expect(server(`update profiles set active = false where id = '${OWNER}'`)).rejects.toThrow(/founding owner/)
      await expect(server(`delete from profiles where id = '${OWNER}'`)).rejects.toThrow(/founding owner/)
      await server(`update profiles set display_name = 'Yazan Khan' where id = '${OWNER}'`)
    })
  })
})
