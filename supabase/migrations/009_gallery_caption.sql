-- Nullable and no backfill: existing charm visibility and shared links stay unchanged.
alter table public.charms
  add column caption text,
  add constraint charms_caption_length_check
    check (caption is null or char_length(caption) between 1 and 280);

-- Existing RLS continues to limit reads to the owner or explicitly public rows.
-- Browser clients still cannot create or update caption directly (migration 007).
