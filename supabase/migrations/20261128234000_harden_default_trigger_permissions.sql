-- Supabase's default event-trigger helper is not an application RPC.
-- Revocation does not prevent PostgreSQL from executing the event trigger.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
