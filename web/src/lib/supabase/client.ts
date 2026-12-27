import { createBrowserClient } from '@supabase/ssr'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

/**
 * True when real Supabase env vars are present. When they are missing
 * (e.g. a fresh clone or CI without secrets) we fall back to inert
 * placeholder values so pages still prerender/build instead of crashing;
 * auth and data calls then simply fail until real values are configured.
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey)

export function createClient() {
  return createBrowserClient(
    supabaseUrl || 'https://placeholder.supabase.co',
    supabaseKey || 'placeholder-publishable-key'
  )
}
