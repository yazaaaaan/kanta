// Row shapes, mirroring supabase/migrations/0001_init.sql.
// Every row carries id + timestamps; deleted rows keep deleted_at.

export type Role = 'owner' | 'admin' | 'staff'

export interface Base {
  id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
  /** Set by the server on insert; missing on rows this phone has not uploaded yet. */
  created_by?: string | null
}

export interface Profile extends Base {
  display_name: string
  username: string | null
  role: Role
  active: boolean
  business_id?: string | null
  phone?: string | null
}

/** The business a login belongs to (one per owner sign-up). */
export interface Business {
  id: string
  name: string
  kind: string | null
  phone: string | null
  email: string | null
  address: string | null
  city: string | null
  state: string | null
  pincode: string | null
  gstin: string | null
}
export type BusinessDetails = Omit<Business, 'id' | 'email'>
export interface NewBusiness extends BusinessDetails {
  owner_name: string
  owner_phone: string | null
}

export interface Material extends Base {
  name: string
  name_hi: string | null
  low_stock_kg: number
  sort_order: number
  active: boolean
}

export type PartyKind = 'vendor' | 'buyer' | 'both'
export interface Party extends Base {
  kind: PartyKind
  name: string
  phone: string | null
  place: string | null
  notes: string | null
}

export type LoadKind = 'sorted' | 'mixed'
export interface Load extends Base {
  date: string // YYYY-MM-DD
  party_id: string
  vehicle_no: string | null
  gross_kg: number
  tare_kg: number
  kind: LoadKind
  sorted_at: string | null
  loss_kg: number
  notes: string | null
}

export interface LoadLine extends Base {
  load_id: string
  material_id: string
  weight_kg: number
}

export interface Sale extends Base {
  date: string
  party_id: string
  vehicle_no: string | null
  notes: string | null
}

export interface SaleLine extends Base {
  sale_id: string
  material_id: string
  weight_kg: number
}

// ── Money (owner + admin only) ────────────────────────────────────────────
// These use the parent row's id as their own id so the sync code can treat
// every table the same way; `id` mirrors the primary key column.
export interface LoadPrice extends Base {
  load_id: string
  mixed_rate: number | null
  extra_cost: number
}
export interface LoadLinePrice extends Base {
  load_line_id: string
  rate_per_kg: number
}
export interface SaleLinePrice extends Base {
  sale_line_id: string
  rate_per_kg: number
}

export type PaymentDirection = 'paid' | 'received'
export type PaymentMode = 'cash' | 'bank' | 'upi' | 'cheque' | 'other'
export interface Payment extends Base {
  party_id: string
  date: string
  direction: PaymentDirection
  amount: number
  mode: PaymentMode
  note: string | null
}

export interface PartyOpening extends Base {
  party_id: string
  amount: number // + they owe us, − we owe them
}

export interface Rate extends Base {
  material_id: string
  date: string
  buy_rate: number | null
  sell_rate: number | null
}

export interface StockAdjustment extends Base {
  material_id: string
  date: string
  delta_kg: number
  reason: string | null
  /** Added stock only: what it was bought at (₹/kg). */
  rate_per_kg?: number | null
}

/** Table name → row type. The local database and sync use the same names. */
export interface Tables {
  profiles: Profile
  materials: Material
  parties: Party
  loads: Load
  load_lines: LoadLine
  sales: Sale
  sale_lines: SaleLine
  load_prices: LoadPrice
  load_line_prices: LoadLinePrice
  sale_line_prices: SaleLinePrice
  payments: Payment
  party_openings: PartyOpening
  rates: Rate
  stock_adjustments: StockAdjustment
}
export type TableName = keyof Tables

/** Server primary key column, when it is not `id`. */
export const PRIMARY_KEY: Partial<Record<TableName, string>> = {
  load_prices: 'load_id',
  load_line_prices: 'load_line_id',
  sale_line_prices: 'sale_line_id',
  party_openings: 'party_id',
}

export const MONEY_TABLES: TableName[] = ['load_prices', 'load_line_prices', 'sale_line_prices', 'payments', 'party_openings', 'rates', 'stock_adjustments']

export const ALL_TABLES: TableName[] = ['profiles', 'materials', 'parties', 'loads', 'load_lines', 'sales', 'sale_lines', ...MONEY_TABLES]
