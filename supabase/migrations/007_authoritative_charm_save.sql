-- Apply after save-charm is deployed and verified. Browser clients may still
-- list/delete their own charms and explicitly change visibility, not create or
-- rewrite record payloads outside the single validated Edge save path.
drop policy if exists "Insert own charms only" on public.charms;
drop policy if exists "Upload PNG into own user folder" on storage.objects;
revoke insert, update on public.charms from anon, authenticated;
grant update (is_public) on public.charms to authenticated;
