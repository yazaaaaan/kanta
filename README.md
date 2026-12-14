# Kanta

Stock, rates and dues for a scrap godown. Installs on a phone from the browser and keeps working with no signal.

- **Inward**: kanta slip (gross, empty vehicle, net), vendor, vehicle number. Loads come in already sorted or mixed.
- **Sorting**: a mixed load is weighed out into materials; whatever is left is dust. The load's cost is shared across the materials by selling value (or per kg until selling rates are set).
- **Outward**: sales to buyers, with a warning when a sale is more than the stock.
- **Stock**: what is in the godown now, per material, with average cost and value.
- **Parties**: vendors and buyers, payments both ways, and who owes whom.
- **Rates**: today's buying and selling rate per material.
- English and Hindi.

## Who sees what

| Role | Can do |
| --- | --- |
| Owner | Everything, including adding and removing team members |
| Admin | Everything except managing the team |
| Staff | Materials and weights only. No rates, money, profit or dues |

Staff never receive money data at all: it lives in separate tables that the database only serves to the owner and admins (row-level security, tested in `tests/db.test.ts`).

## Run it

```bash
npm install
npm run dev
```

Without Supabase settings the app runs in **this phone only** mode: everything works and is saved on the device.

## Connect the cloud (team + backup)

1. Create a Supabase project.
2. Run `supabase/migrations/0001_init.sql` in its SQL editor.
3. Copy `.env.example` to `.env` and fill in the project URL and anon key.
4. On Netlify, set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The service key is used only by `netlify/functions/members.ts` and must never be put in a `VITE_` variable.
5. Open the app, create the owner account with your email, and you become the owner. Add staff and admins from **More → Team**; they sign in with a username and a 6-digit PIN.

## Checks

```bash
npm run typecheck
npm test        # stock, cost and dues maths + database permissions
npm run build
```
