# Pixel Charm Studio — Concept, System Architecture & Secure Supabase Integration Guide

---

## Table of Contents

1. [Product Concept & Design Philosophy](#1-product-concept--design-philosophy)
2. [Current System Architecture (Client-Side Engine)](#2-current-system-architecture-client-side-engine)
   - [High-Level Architecture Diagram](#high-level-architecture-diagram)
   - [Codebase Module Breakdown](#codebase-module-breakdown)
   - [End-to-End Data & Pixel Pipeline](#end-to-end-data--pixel-pipeline)
   - [URL Hash Codec (Serverless State Sharing)](#url-hash-codec-serverless-state-sharing)
   - [Simulated Hardware & Animation Loop](#simulated-hardware--animation-loop)
   - [Shareable PNG Card Renderer](#shareable-png-card-renderer)
3. [Connecting a Supabase Database (Target Full-Stack Architecture)](#3-connecting-a-supabase-database-target-full-stack-architecture)
   - [Why Connect Supabase?](#why-connect-supabase)
   - [Target Architecture Diagram](#target-architecture-diagram)
   - [Step 1: Project Setup & Environment Variables](#step-1-project-setup--environment-variables)
   - [Step 2: Database Schema Design (PostgreSQL)](#step-2-database-schema-design-postgresql)
   - [Step 3: Supabase Storage for PNG Previews](#step-3-supabase-storage-for-png-previews)
   - [Step 4: Frontend Client Integration Patterns](#step-4-frontend-client-integration-patterns)
4. [Active Security Architecture & Hardening](#4-active-security-architecture--hardening)
   - [1. Row Level Security (RLS) on All Tables](#1-row-level-security-rls-on-all-tables)
   - [2. Database-Level Constraints & Anti-Abuse Validation](#2-database-level-constraints--anti-abuse-validation)
   - [3. Storage Bucket Security Policies](#3-storage-bucket-security-policies)
   - [4. Authentication Hardening & Token Safety](#4-authentication-hardening--token-safety)
   - [5. Edge Function / Server-Side Guardrails & Rate Limiting](#5-edge-function--server-side-guardrails--rate-limiting)
   - [6. XSS, MIME-Sniffing & Secret Hygiene](#6-xss-mime-sniffing--secret-hygiene)
5. [Security & Database Monitoring Playbook](#5-security--database-monitoring-playbook)
   - [1. Supabase Security & Performance Advisors](#1-supabase-security--performance-advisors)
   - [2. Logs Explorer (Auth, PostgREST API, Postgres, Storage)](#2-logs-explorer-auth-postgrest-api-postgres-storage)
   - [3. PostgreSQL Audit Logging (`pgaudit`) & Query Telemetry (`pg_stat_statements`)](#3-postgresql-audit-logging-pgaudit--query-telemetry-pg_stat_statements)
   - [4. Real-Time Security Audit Table & Trigger](#4-real-time-security-audit-table--trigger)
   - [5. Alerts, Quotas & Incident Response Checklist](#5-alerts-quotas--incident-response-checklist)

---

## 1. Product Concept & Design Philosophy

**Pixel Charm Studio** is an interactive hardware-prototyping sandbox and visual demo for **miniature 128 × 64 monochrome OLED keychains** (modeled after classic 0.96-inch SSD1306-based pocket charms).

### Core Idea
Hardware makers, pixel artists, and gift creators often want to test how a photo, mascot, logo, or icon will actually look on a tiny 1-bit monochrome OLED screen *before* flashing firmware or ordering custom enclosures. Instead of requiring Arduino toolchains, C++ bitmap arrays, or physical soldering just to preview an idea, Pixel Charm Studio turns the browser into a tactile test bench.

### Intentional Constraints
To keep the experience immediate and uncluttered, the studio adheres to two strict product boundaries:
1. **One Display Shape**: A single **128 × 64 px (2:1)** rectangular monochrome OLED module encased in a simulated anodized-aluminum keychain with a brushed steel split-ring, smoked glass lens, corner micro-screws, and an orange side push-button.
2. **One Export Image Format**: A standardized **1200 × 900 PNG** framed studio preview card (paired with a compact shareable link).

### Core User Loop
1. **Upload or Pick a Preset**: Drop in any PNG, JPG, WebP, or SVG image—or click one of the 4 built-in starter charms (`Cat Loaf`, `Pocket Bot`, `Morning Cup`, `Saturn Orbit`).
2. **Convert to 1-Bit OLED Pixels**: Adjust framing (`Fit` vs `Fill`), conversion algorithm (`Floyd-Steinberg Dither` vs crisp binary `Threshold`), luminance bias/cutoff (`32–224`), and pixel inversion (`OFF`/`ON`).
3. **Tap to Switch Animations**: Tap anywhere on the simulated keychain body, OLED screen, or orange side button to alternate between two pixel-snapped animations (**01. Drift & Sparkle** and **02. Bounce & Wave**), complete with tactile depress feedback and an authentic 3×5 pixel-font On-Screen Display (OSD) indicator.
4. **Save & Share**: Generate a high-resolution PNG preview card for download, copy a lossless URL hash link that encodes the entire charm, and store recent snapshots in a local shelf.

---

## 2. Current System Architecture (Client-Side Engine)

Currently, Pixel Charm Studio runs **100% client-side** inside the browser using React 19, TypeScript, Tailwind CSS v4, and HTML5 2D Canvas APIs. There is no server-side image processing latency—every slider drag or file drop updates the 8,192-pixel OLED buffer in sub-millisecond time.

### High-Level Architecture Diagram

```text
+-------------------------------------------------------------------------+
|                           USER INTERACTIONS                             |
|  Image Upload (File/Drop)  |  Starter Charms  |  Tap Keychain / Button  |
+--------------+---------------------+-------------------+----------------+
               |                     |                   |
               v                     v                   v
+-------------------------------------------------------------------------+
|                        STATE ORCHESTRATOR (App.tsx)                     |
|  - sourceMediaRef (HTMLImageElement | HTMLCanvasElement | null)         |
|  - options: { conversion, threshold, fit, invert }                      |
|  - buffer: Uint8Array(8192)   // 128 x 64 1-bit pixel matrix            |
|  - animation: 'drift' | 'bounce'                                        |
|  - savedCharms: SavedCharm[]  <---> localStorage ('pixel-charm-...')    |
|  - URL Hash Codec             <---> window.location.hash (#charm=...)   |
+--------------+-----------------------------------------+----------------+
               |                                         |
               v                                         v
+----------------------------------+   +----------------------------------+
|   OLED PIXEL ENGINE              |   |  KEYCHAIN SIMULATOR STAGE        |
|   (src/utils/oledProcessor.ts)   |   |  (OledKeychainStage.tsx)         |
|                                  |   |                                  |
|  1. Offscreen 128x64 Canvas      |   |  - 60fps requestAnimationFrame   |
|  2. Fit/Fill Crop + Luminance    |   |  - Pixel-snapped motion math     |
|  3. Floyd-Steinberg Dither OR    |   |  - Phosphor bloom + matrix grid  |
|     Binary Threshold + Invert    |   |  - 3x5 Bitmap Hardware OSD       |
|  4. PackBits RLE <-> Base64URL   |   |  - Tactile depress & Reduced     |
|  5. 1200x900 PNG Card Renderer   |   |    Motion compliance             |
+----------------------------------+   +----------------------------------+
```

### Codebase Module Breakdown

| File | Responsibility |
| :--- | :--- |
| `src/types/charm.ts` | Shared TypeScript interfaces (`AnimationMode`, `ConversionMode`, `FitMode`, `ProcessingOptions`, `StarterCharm`, `SavedCharm`). |
| `src/utils/oledProcessor.ts` | Core image-to-1-bit conversion (`imageToOledBuffer`), bit-packing + PackBits RLE URL codec (`encodeCharmPayload`, `decodeCharmPayload`), and `1200 × 900` PNG generator (`renderShareablePng`). |
| `src/utils/starterCharms.ts` | Procedural vector/pixel canvas generators for the 4 built-in presets (`cat-loaf`, `pocket-bot`, `espresso-cup`, `saturn-orbit`). |
| `src/components/OledKeychainStage.tsx` | Simulated physical keychain enclosure, 60fps OLED `<canvas>` renderer, animation physics, and 3×5 bitmap OSD overlay. |
| `src/components/PreviewExportModal.tsx` | Modal dialog displaying the rendered PNG card, download trigger, and clipboard share-link action. |
| `src/App.tsx` | Main workspace layout, drag-and-drop image ingestion, live control deck, URL hash hydration, and `localStorage` saved shelf (max 8 entries). |

### End-to-End Data & Pixel Pipeline

1. **Image Ingestion**:
   - Uploaded files (`PNG`, `JPG`, `WebP`, `SVG`) are validated for `image/*` MIME type and loaded into memory via `URL.createObjectURL(file)` into an `HTMLImageElement`. Once decoded, the object URL is immediately revoked to prevent memory leaks.
   - Starter presets draw directly onto an `HTMLCanvasElement` (`160 × 80`) via `renderStarterCharmCanvas`.
2. **Downsampling & Luminance Extraction (`imageToOledBuffer`)**:
   - An offscreen `128 × 64` canvas is filled with pure `#000000` black so transparent PNG regions stay dark.
   - `contain` (`Fit`) reserves a subtle margin (`116 × 56` target box) so animations have visual travel room without clipping edges; `cover` (`Fill`) scales to cover the entire `128 × 64` grid.
   - RGBA pixels are converted to weighted perceptual luminance:
     $$\text{Luminance} = (0.299 R + 0.587 G + 0.114 B) \times \frac{A}{255}$$
3. **1-Bit Quantization**:
   - **Threshold Mode**: Directly cuts each pixel (`lum >= threshold ? 1 : 0`). Ideal for logos, line art, and crisp icons.
   - **Floyd-Steinberg Dither Mode**: Applies a bias offset (`128 - threshold`) and diffuses quantization error across neighboring unvisited pixels (`7/16` right, `3/16` bottom-left, `5/16` bottom, `1/16` bottom-right). Ideal for photographs and shaded gradients.
   - **Invert**: Flips the resulting `0`/`1` buffer cleanly.
4. **Output Buffer**:
   - Produces a flat `Uint8Array(8192)` where each byte is `0` (OLED pixel off) or `1` (OLED pixel lit).

### URL Hash Codec (Serverless State Sharing)

To allow sharing any custom charm via a URL without a backend, `encodeCharmPayload` compresses the 8,192-pixel buffer:
1. **Bit-Packing**: Packs 8 pixels per byte (MSB-first) into a `Uint8Array(1024)`.
2. **PackBits-Style RLE Compression**:
   - Repeated byte runs (`2..127` identical bytes) become `[count, byteValue]`.
   - Non-repeating runs (`1..127` distinct bytes) become `[128 + count, ...literalBytes]`.
3. **URL-Safe Base64 Serialization**: Encodes the RLE stream with `-` and `_` substitutions and prepends the animation ID and URL-encoded charm label:
   `#charm=<1|2>.<encodedLabel>.<base64urlRleData>`
4. **Hydration**: On mount (`App.tsx`), if `window.location.hash` starts with `#charm=`, `decodeCharmPayload` unpacks the exact `Uint8Array(8192)`, label, and animation state straight onto the simulated keychain.

### Simulated Hardware & Animation Loop

Inside `OledKeychainStage.tsx`:
- **Logical Resolution**: The `<canvas>` operates at `512 × 256` (`4×` scale of `128 × 64`), scaled fluidly with `aspect-[2/1]`.
- **Sub-Pixel OLED Matrix**: Every inactive cell draws a subtle `rgba(255,255,255,0.022)` backplane dot; every active cell draws a `#9FF3FF` phosphor square inset by `0.45px` per side with `shadowBlur = 7` (`rgba(103, 232, 249, 0.58)`), reproducing the distinct pixel-pitch grid of a real OLED module.
- **Animation 01 (`drift` — Drift & Sparkle)**:
  - Integer pixel offsets `dy = round(sin(t * 2.4) * 3)` and `dx = round(cos(t * 1.2) * 1)` ensure pixels always snap cleanly to the physical 128×64 grid (no blurry sub-pixel anti-aliasing).
  - Five outer-margin twinkle points periodically expand into 1-pixel `+` stars only in unlit cells.
- **Animation 02 (`bounce` — Bounce & Wave)**:
  - Integer hop offsets `dx = round(sin(t * 3.2) * 7)` and `dy = round((0.5 - |sin(t * 5.0)|) * 6)` paired with a traveling horizontal scan-band distortion (`±1px` row shift) and 2-pixel ground impact sparks when `|sin(t * 5.0)| < 0.14`.
- **Tap & Accessibility**:
  - Tapping the keychain chassis or side push-button flips `animation`, triggers a `150ms` mechanical depress transform, and displays a `3×5` bitmap OSD tag (`01 DRIFT` or `02 BOUNCE`) for `950ms`.
  - Honors `prefers-reduced-motion: reduce` by freezing continuous frame oscillation while preserving mode switching and static rendering.

### Shareable PNG Card Renderer

`renderShareablePng` draws a `1200 × 900` studio presentation card offscreen:
- Studio dot-mat background (`#F4F4F5` with `#D4D4D8` 24px grid dots)
- Soft radial contact shadow beneath the device
- Brushed steel split-ring, wire seam, and swivel clasp
- CNC-chamfered dark aluminum chassis (`#27272A` → `#09090B`), corner screws, and orange side switch
- Smoked glass bezel with diagonal specular reflection and `4×` glowing 128×64 pixel matrix
- Editorial footer with Charm Label, `128 × 64 Monochrome OLED · Animation 01/02`, and `Pixel Charm Studio` mark.

---

## 3. Connecting a Supabase Database (Target Full-Stack Architecture)

### Why Connect Supabase?
Right now, saved charms live only in the user's browser `localStorage` (`pixel-charm-studio-saved-v1`), and sharing relies on long URL hashes. Connecting **Supabase** (PostgreSQL + Auth + Storage + Edge Functions) upgrades Pixel Charm Studio with:
- **Persistent User Accounts & Cloud Library**: Sync saved OLED charms across desktop and mobile devices.
- **Short Shareable Slugs**: Replace long `#charm=...` hashes with clean URLs like `/c/x9k2m8` backed by PostgreSQL.
- **Public Community Gallery (Optional)**: Let users explicitly publish charms while keeping drafts private by default.
- **Cloud PNG Hosting**: Store exported `1200 × 900` PNG preview cards in Supabase Storage for social OpenGraph (`og:image`) previews.

### Target Architecture Diagram

```text
+-------------------------------------------------------------------------+
|                   BROWSER CLIENT (React + Vite SPA)                     |
|  - @supabase/supabase-js (Uses PUBLIC Anon Key ONLY; enforces RLS)      |
|  - Supabase Auth session (JWT stored securely by SDK)                   |
|  - Client 128x64 OLED Canvas Engine (unchanged, zero-latency preview)   |
+-------------------+-------------------------------+---------------------+
                    | HTTPS + Bearer JWT            | HTTPS (Signed/Public)
                    v                               v
+-----------------------------------+   +---------------------------------+
|      SUPABASE API GATEWAY         |   |      SUPABASE STORAGE           |
|  - PostgREST (auto REST API)      |   |  Bucket: `charm-previews`       |
|  - Auth (GoTrue JWT issuance)     |   |  - Path: `{user_id}/{id}.png`   |
|  - Edge Functions (Rate limit,    |   |  - Strict MIME + 2MB size cap   |
|    PNG/bitmap validation, slugs)  |   |  - Storage RLS Policies         |
+-------------------+---------------+   +---------------------------------+
                    |
                    v
+-----------------------------------+
|   POSTGRESQL DATABASE (RLS ON)    |
|  - public.profiles                |
|  - public.charms (1024-byte bit   |
|    payload, anim_mode, is_public) |
|  - public.security_audit_logs     |
|  - pgaudit + pg_stat_statements   |
+-----------------------------------+
```

### Step 1: Project Setup & Environment Variables

1. Install the official Supabase client in your applet:
   ```bash
   npm install @supabase/supabase-js
   ```
2. Add **only** the public browser variables to `.env` (and document placeholders in `.env.example`):
   ```env
   VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
   ```
   > **CRITICAL SECURITY RULE**: Never put `SUPABASE_SERVICE_ROLE_KEY` or your Postgres connection string in any `VITE_*` variable or client file. The `service_role` key bypasses Row Level Security and belongs strictly inside server-side Edge Functions or a dedicated backend (`server.ts`).

3. Create a singleton client in `src/lib/supabase.ts`:
   ```typescript
   import { createClient } from '@supabase/supabase-js';

   const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
   const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

   if (!supabaseUrl || !supabaseAnonKey) {
     throw new Error('Missing Supabase environment variables.');
   }

   export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
     auth: {
       persistSession: true,
       autoRefreshToken: true,
       detectSessionInUrl: true,
     },
   });
   ```

### Step 2: Database Schema Design (PostgreSQL)

Run the following SQL in the **Supabase SQL Editor** (or via Supabase CLI migrations). Notice that every table immediately enables Row Level Security and enforces strict domain constraints so malformed bitmaps or oversized strings are rejected at the database layer.

```sql
-- 1. Required extensions
create extension if not exists pgcrypto;

-- 2. User profiles (synced from auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Maker' check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

-- Automatically create a profile when a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'full_name'), 40), ''), 'Maker')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Saved OLED Charms table
create table public.charms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  slug text not null unique default encode(gen_random_bytes(5), 'hex'),
  label text not null check (char_length(trim(label)) between 1 and 28),
  animation text not null check (animation in ('drift', 'bounce')),
  conversion_mode text not null default 'dither' check (conversion_mode in ('dither', 'threshold')),
  threshold integer not null default 128 check (threshold between 32 and 224),
  inverted boolean not null default false,
  -- Exact 128x64 1-bit bitmap packed into 1024 raw bytes (or compact RLE payload <= 2048 chars)
  bitmap_rle text not null check (char_length(bitmap_rle) between 4 and 2048),
  preview_image_path text check (preview_image_path is null or char_length(preview_image_path) <= 255),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for fast owner queries and public slug lookups
create index idx_charms_user_created on public.charms (user_id, created_at desc);
create index idx_charms_public_created on public.charms (created_at desc) where is_public = true;

-- Auto-update updated_at timestamp
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger charms_set_updated_at
  before update on public.charms
  for each row execute function public.set_updated_at();
```

### Step 3: Supabase Storage for PNG Previews

Create a dedicated bucket named `charm-previews` in SQL so every rule is version-controlled:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'charm-previews',
  'charm-previews',
  false, -- Private by default! Only accessed via Signed URLs or explicit public policy
  2097152, -- 2 MB hard limit per PNG preview
  array['image/png']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
```

> **Why `public = false`?** Making the bucket private prevents unauthenticated scraping or enumeration of user uploads. When a user saves a charm, the app requests a short-lived signed URL (`createSignedUrl`) for private charms—or, if you want public OpenGraph sharing links, serve public previews through a validating Edge Function or a separate `public-charm-previews` bucket with strict prefix ownership.

### Step 4: Frontend Client Integration Patterns

#### Saving a Charm to Supabase (Replacing `localStorage`)
```typescript
import { supabase } from '../lib/supabase';
import { encodeCharmPayload, renderShareablePng } from '../utils/oledProcessor';
import { AnimationMode } from '../types/charm';

export async function saveCharmToCloud(
  buffer: Uint8Array,
  animation: AnimationMode,
  label: string,
  conversionMode: 'dither' | 'threshold',
  threshold: number,
  inverted: boolean,
  isPublic = false
) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error('Please sign in to save charms to your cloud library.');
  }

  // 1. Encode 128x64 bitmap payload
  const bitmapRle = encodeCharmPayload(buffer, animation, label);

  // 2. Render 1200x900 PNG preview and convert DataURL -> Blob
  const dataUrl = renderShareablePng(buffer, animation, label);
  const res = await fetch(dataUrl);
  const pngBlob = await res.blob();

  const charmId = crypto.randomUUID();
  const storagePath = `${user.id}/${charmId}.png`;

  // 3. Upload PNG into user's scoped folder
  const { error: uploadError } = await supabase.storage
    .from('charm-previews')
    .upload(storagePath, pngBlob, {
      contentType: 'image/png',
      upsert: false,
    });

  if (uploadError) throw uploadError;

  // 4. Insert metadata row (user_id defaults to auth.uid() & verified by RLS)
  const { data, error: dbError } = await supabase
    .from('charms')
    .insert({
      id: charmId,
      label: label.trim().slice(0, 28) || 'Pixel Charm',
      animation,
      conversion_mode: conversionMode,
      threshold,
      inverted,
      bitmap_rle: bitmapRle,
      preview_image_path: storagePath,
      is_public: isPublic,
    })
    .select()
    .single();

  if (dbError) {
    // Roll back orphan storage file if DB insert fails
    await supabase.storage.from('charm-previews').remove([storagePath]);
    throw dbError;
  }

  return data;
}
```

#### Loading User's Charms + Signed Preview URLs
```typescript
export async function fetchMyCharms() {
  const { data, error } = await supabase
    .from('charms')
    .select('id, slug, label, animation, bitmap_rle, preview_image_path, is_public, created_at')
    .order('created_at', { ascending: false })
    .limit(24);

  if (error) throw error;

  // Generate 1-hour signed URLs for private PNG previews
  const paths = data.map((c) => c.preview_image_path).filter(Boolean) as string[];
  const signedMap = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from('charm-previews')
      .createSignedUrls(paths, 3600);

    signedList?.forEach((entry) => {
      if (entry.path && entry.signedUrl) {
        signedMap.set(entry.path, entry.signedUrl);
      }
    });
  }

  return data.map((charm) => ({
    ...charm,
    signedPreviewUrl: charm.preview_image_path
      ? signedMap.get(charm.preview_image_path) ?? null
      : null,
  }));
}
```

---

## 4. Active Security Architecture & Hardening

Leaving a database open with default settings is the #1 vulnerability in web apps. Below are **all active security layers** you should enable before going live.

### 1. Row Level Security (RLS) on All Tables

Enable RLS on every table in `public` so no query can read or mutate rows without passing explicit policy checks:

```sql
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.charms enable row level security;
alter table public.charms force row level security;

-- PROFILES POLICIES
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- CHARMS POLICIES
-- 1. Read: Owners can read all their charms; anyone can read explicitly public charms
create policy "Read own charms or public charms"
  on public.charms for select
  to anon, authenticated
  using (
    is_public = true
    or (select auth.uid()) = user_id
  );

-- 2. Insert: Only authenticated users, and user_id MUST match their JWT sub
create policy "Insert own charms only"
  on public.charms for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
  );

-- 3. Update: Only owner, and cannot reassign user_id to someone else
create policy "Update own charms only"
  on public.charms for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Delete: Only owner
create policy "Delete own charms only"
  on public.charms for delete
  to authenticated
  using ((select auth.uid()) = user_id);
```

> **Performance + Security Best Practice**: Wrapping `auth.uid()` inside `(select auth.uid())` forces PostgreSQL to evaluate the JWT user ID once per statement instead of per row, protecting against slow RLS queries under load.

### 2. Database-Level Constraints & Anti-Abuse Validation

In addition to the `CHECK` constraints in `public.charms`, add:
- **Per-User Storage Quota Trigger** (prevents a single malicious user from flooding your database with millions of rows):
  ```sql
  create or replace function public.enforce_user_charm_quota()
  returns trigger
  language plpgsql
  security definer
  set search_path = public
  as $$
  declare
    current_count integer;
  begin
    select count(*) into current_count
    from public.charms
    where user_id = new.user_id;

    if current_count >= 50 then
      raise exception 'Quota exceeded: maximum 50 saved charms per account.'
        using errcode = 'P0001';
    end if;

    return new;
  end;
  $$;

  create trigger check_charm_quota_before_insert
    before insert on public.charms
    for each row execute function public.enforce_user_charm_quota();
  ```
- **Immutable Columns Protection**: Prevent clients from modifying `id`, `user_id`, or `created_at` during `UPDATE`:
  ```sql
  create or replace function public.protect_immutable_charm_columns()
  returns trigger
  language plpgsql
  set search_path = public
  as $$
  begin
    if new.id <> old.id or new.user_id <> old.user_id or new.created_at <> old.created_at then
      raise exception 'Cannot modify immutable columns (id, user_id, created_at).';
    end if;
    return new;
  end;
  $$;

  create trigger lock_immutable_charm_columns
    before update on public.charms
    for each row execute function public.protect_immutable_charm_columns();
  ```

### 3. Storage Bucket Security Policies

Enforce folder-level ownership on `storage.objects` so users can only upload, read, and delete files inside `charm-previews/<their_own_auth_uid>/`:

```sql
-- Allow authenticated users to upload PNGs ONLY into their own UID folder
create policy "Upload PNG into own user folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'charm-previews'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) = 'png'
  );

-- Allow owners to read their own previews, or anyone to read previews tied to a public charm
create policy "Read own preview or public charm preview"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'charm-previews'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.charms c
        where c.preview_image_path = storage.objects.name
          and c.is_public = true
      )
    )
  );

-- Allow owners to delete only their own preview PNGs
create policy "Delete own preview PNGs"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'charm-previews'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
```

### 4. Authentication Hardening & Token Safety

In the **Supabase Dashboard → Authentication**:
1. **Enable Email Confirmation**: Under *Auth → Providers → Email*, enable **Confirm email** so bots cannot instantly create verified accounts.
2. **Enable CAPTCHA / Bot Protection**: Under *Auth → Attack Protection*, enable **Cloudflare Turnstile** or **hCaptcha** on sign-up, login, and password reset endpoints.
3. **Restrict Redirect URLs**: Under *Auth → URL Configuration*, set **Site URL** to your exact production domain (`https://your-domain.com`) and avoid wildcard `**` redirect patterns in production.
4. **Password Policy & Breached Password Check**: Require minimum 10-character passwords and enable **Leaked Password Protection** (HaveIBeenPwned integration in Supabase Auth).
5. **JWT Expiry**: Keep access token lifetime short (default `3600s` / 1 hour) and enable **Refresh Token Rotation** with reuse detection.

### 5. Edge Function / Server-Side Guardrails & Rate Limiting

For high-assurance deployments—or if you want **anonymous public slug sharing** with strict rate limiting—route creation through a **Supabase Edge Function** (`supabase/functions/save-charm/index.ts`):
- **JWT Verification**: Edge Functions enforce `Authorization: Bearer <jwt>` verification by default (`verify_jwt = true`).
- **Payload Verification**: Decode `bitmap_rle` server-side and verify it unpacks to **exactly 1,024 bytes** (`128 × 64` bits) before writing to Postgres.
- **PNG Magic-Byte Check**: Verify uploaded binary starts with the 8-byte PNG signature (`89 50 4E 47 0D 0A 1A 0A`) rather than trusting the `Content-Type` header alone.
- **Rate Limiting**: Use Upstash Redis (or a Postgres sliding-window counter table) to cap writes to e.g. `10 saves / minute / user` and `60 slug reads / minute / IP`.

### 6. XSS, MIME-Sniffing & Secret Hygiene

1. **No Raw HTML Injection**: Keep rendering `charmLabel` via React text interpolation (`{charm.label}`) and Canvas `fillText`—never pass user labels into `dangerouslySetInnerHTML`.
2. **Strict `bitmap_rle` Format**: When decoding shared URLs (`decodeCharmPayload`), treat decoded data strictly as binary `0`/`1` pixel flags inside a fixed `Uint8Array(8192)`. Never evaluate or render strings as SVG/HTML.
3. **HTTP Security Headers** (configure on your reverse proxy / hosting platform / `server.ts`):
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Content-Security-Policy`: Allow `'self'` for scripts, `https://*.supabase.co` for `connect-src` and `img-src`, and `blob:`/`data:` for local Canvas PNG previews.
4. **Key Isolation**: Keep `SUPABASE_SERVICE_ROLE_KEY` exclusively in server/Edge Function secrets (`supabase secrets set`). Never expose it to Vite's client bundle.

---

## 5. Security & Database Monitoring Playbook

Having security controls enabled is only half the job—you must actively monitor whether they are working and spot suspicious activity early.

### 1. Supabase Security & Performance Advisors

Navigate to **Supabase Dashboard → Reports / Advisors → Security Advisor**:
- Automatically scans your live PostgreSQL schema and warns you immediately if:
  - Any table in `public` has **RLS disabled** (Critical error).
  - A `SECURITY DEFINER` function is missing `set search_path = public` (Privilege escalation risk).
  - An extension is installed in `public` instead of `extensions`.
  - Storage buckets are accidentally set to public without policies.
  - Leaked password protection or MFA is disabled.
- **Cadence**: Check the Security Advisor after *every* schema migration, and enable **Email Digests** in Project Settings so new findings alert you automatically.

### 2. Logs Explorer (Auth, PostgREST API, Postgres, Storage)

Navigate to **Supabase Dashboard → Logs** and inspect these four core log streams:

| Log Stream | What to Monitor | Red Flag / Actionable Signal |
| :--- | :--- | :--- |
| **API Gateway (`edge_logs`)** | Status codes (`401`, `403`, `429`, `500`), request paths, client IPs, user agents. | Spike in `401/403` from one IP → credential stuffing or RLS probing. Spike in `429` → rate-limit trigger firing. |
| **Auth (`auth_logs`)** | `user_signedup`, `login`, `token_refreshed`, `user_repeated_signup`, failed logins. | High volume of failed logins or `invalid_credentials` → brute-force attack; verify CAPTCHA & rate limits are active. |
| **Postgres (`postgres_logs`)** | `ERROR` / `FATAL` messages, RLS violation notices, quota exceptions (`P0001`). | Frequent `new row violates row-level security policy` → someone attempting to tamper with another `user_id` or forge `is_public`. |
| **Storage (`storage_logs`)** | `ObjectCreated`, `ObjectRemoved`, `413 Payload Too Large`, `415 Unsupported Media Type`. | Repeated `415` or `403` on `charm-previews` → attempt to upload non-PNG files or write to another user's UID folder. |

#### Useful Logs Explorer SQL Queries
Run these directly in **Logs → Logs Explorer**:

```sql
-- Top IPs generating 401/403 Forbidden or Unauthorized API responses (last 24h)
select
  cast(timestamp as datetime) as ts,
  metadata.request.method as method,
  metadata.request.path as path,
  metadata.response.status_code as status,
  metadata.request.headers.cf_connecting_ip as client_ip
from edge_logs
where metadata.response.status_code in (401, 403, 429)
order by timestamp desc
limit 100;
```

```sql
-- Postgres constraint, quota, and RLS errors (last 24h)
select
  cast(timestamp as datetime) as ts,
  parsed.error_severity as severity,
  event_message
from postgres_logs
where parsed.error_severity in ('ERROR', 'FATAL', 'PANIC')
order by timestamp desc
limit 100;
```

### 3. PostgreSQL Audit Logging (`pgaudit`) & Query Telemetry (`pg_stat_statements`)

1. **Query Performance & Anomaly Detection (`pg_stat_statements`)**:
   Enable in *Database → Extensions* (`pg_stat_statements`), then run in SQL Editor to spot expensive or abusive queries (e.g., scraping `public.charms` without pagination):
   ```sql
   select
     calls,
     round(total_exec_time::numeric, 2) as total_ms,
     round(mean_exec_time::numeric, 2) as avg_ms,
     rows,
     left(query, 120) as query_snippet
   from pg_stat_statements
   order by total_exec_time desc
   limit 20;
   ```
2. **Data-Access Audit Trail (`pgaudit`)**:
   Enable the `pgaudit` extension on Pro/enterprise tiers or configure statement auditing to record all DDL (`CREATE`, `ALTER`, `DROP`) and role changes into `postgres_logs`:
   ```sql
   -- Audit DDL and role modifications across the database
   alter database postgres set pgaudit.log = 'ddl, role';
   ```

### 4. Real-Time Security Audit Table & Trigger

Even on the **Supabase Free Tier**, you can build an immutable in-database security audit trail for critical actions (`INSERT`, `DELETE`, or `is_public` visibility flips on `public.charms`):

```sql
create table public.security_audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  action text not null,
  target_charm_id uuid,
  details jsonb not null default '{}'::jsonb
);

-- Lock down the audit log: NO direct client reads, inserts, updates, or deletes!
alter table public.security_audit_logs enable row level security;
alter table public.security_audit_logs force row level security;

-- Only service_role / DB triggers can write; admins inspect via SQL Editor
revoke all on public.security_audit_logs from anon, authenticated;

create or replace function public.log_charm_security_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    insert into public.security_audit_logs (actor_user_id, action, target_charm_id, details)
    values (new.user_id, 'CHARM_CREATED', new.id, jsonb_build_object('is_public', new.is_public));
    return new;
  elsif (tg_op = 'UPDATE') and (old.is_public is distinct from new.is_public) then
    insert into public.security_audit_logs (actor_user_id, action, target_charm_id, details)
    values (
      new.user_id,
      'VISIBILITY_CHANGED',
      new.id,
      jsonb_build_object('from', old.is_public, 'to', new.is_public)
    );
    return new;
  elsif (tg_op = 'DELETE') then
    insert into public.security_audit_logs (actor_user_id, action, target_charm_id, details)
    values (old.user_id, 'CHARM_DELETED', old.id, jsonb_build_object('was_public', old.is_public));
    return old;
  end if;
  return null;
end;
$$;

create trigger audit_charms_changes
  after insert or update or delete on public.charms
  for each row execute function public.log_charm_security_event();
```

You can query your audit trail anytime from the Supabase SQL Editor:
```sql
select occurred_at, actor_user_id, action, target_charm_id, details
from public.security_audit_logs
order by occurred_at desc
limit 50;
```

### 5. Alerts, Quotas & Incident Response Checklist

1. **Database Webhooks for Instant Alerts**:
   - In *Database → Webhooks*, attach a webhook to `public.security_audit_logs` on `INSERT` (or filter for `VISIBILITY_CHANGED` / bursts) to push alerts into Slack, Discord, or PagerDuty.
2. **Spend & Usage Caps**:
   - In *Organization → Billing / Usage*, enable **Spend Cap** (or set billing alerts at 50% / 80% / 100%) so unexpected Storage egress or Auth spikes never cause runaway bills.
3. **Verify RLS Before Every Deploy (Automated Smoke Test)**:
   Run a quick verification check in SQL Editor simulating an unauthenticated (`anon`) and cross-user (`authenticated`) request:
   ```sql
   -- Test that anon CANNOT see private charms
   begin;
     set local role anon;
     select count(*) from public.charms where is_public = false; -- Must return 0
   rollback;
   ```
4. **Incident Response Steps if Abuse is Detected**:
   - **Revoke / Ban User**: In *Authentication → Users*, ban or delete the offending `user_id` (cascade deletes their `charms` rows; also purge their Storage prefix `${user_id}/`).
   - **Rotate Keys**: If an API secret or `service_role` key is ever suspected exposed, immediately rotate JWT/API keys under *Project Settings → API* and update Edge Function secrets.
   - **Tighten Rate Limits**: Temporarily lower Auth/API rate limits or flip `is_public` policy off while investigating.
