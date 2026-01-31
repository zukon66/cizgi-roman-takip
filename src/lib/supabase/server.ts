import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

if (!supabaseUrl || !serviceRoleKey) {
  console.warn(
    "Supabase service role key missing. Use SUPABASE_SERVICE_ROLE_KEY on server."
  );
}

export const supabaseServer = createClient(supabaseUrl, serviceRoleKey);
