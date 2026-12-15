import { createClient } from '@supabase/supabase-js'

const DEFAULT_URL = 'https://pvamvqzpyeimrypwiepn.supabase.co'
const DEFAULT_KEY = 'sb_publishable_dTe9IXfud8n_um0KrMHgjA_Ni-rnkKd'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || DEFAULT_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null
