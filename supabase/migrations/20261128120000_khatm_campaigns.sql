-- ============================================================================
-- Migration 0048: shared khatms (D89)
-- ----------------------------------------------------------------------------
-- Anyone starts a CAMPAIGN holding one or more KHATMS of 30 juz each. It gets a
-- short code, and anyone holding the link `/k/<code>` can claim a juz.
--
-- THE FIRST THING IN CETELE ANON CAN TOUCH. A funeral link goes round WhatsApp,
-- and a sign-in wall there loses most of the people it reaches. So:
--
--   * the tables grant NOTHING to anon or authenticated. Every read and write
--     goes through a SECURITY DEFINER function below, which is the whole
--     surface (the same RPC-only rule as counting, D35/D42);
--   * a GUEST acts with a nickname and gets back a random token: one per claim,
--     and one for a campaign they start. Only the sha256 is stored. The token is
--     the guest's proof, so a guest can touch only what they made;
--   * a guest START is not open to anon at all. It runs only as service_role,
--     from the app's server action, which passes a hash of the caller's network
--     address so starts can be counted per connection (5 a day) and across the
--     site (100 an hour). Those rows are kept one day, then pruned;
--   * other limits: 30 guest claims per campaign per 10 minutes, 30 unread juz
--     per member per campaign, 10 starts per member per day.
--
-- WHAT THE LINK SHOWS: the title, dedication, the creator's name, and who holds
-- each juz. That is the point of the page: the people reading for the same
-- person can see each other, as on a paper cetele. It shows nothing about
-- anyone's circles or dhikr, and the code is 8 characters from 31 (~8.5e11), so
-- campaigns cannot be walked.
--
-- CLAIMS NEVER EXPIRE. The deadline is shown, not enforced. The creator can free
-- any claim by hand, which covers "they said yes and never read it".
-- ============================================================================

create table public.khatm_campaigns (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[a-z0-9]{8}$'),
  title            text not null check (char_length(btrim(title)) between 1 and 80),
  dedication       text check (dedication is null or char_length(dedication) <= 500),
  deadline         date,
  created_by       uuid references public.profiles (id) on delete cascade,
  creator_name     text check (creator_name is null or char_length(btrim(creator_name)) between 1 and 40),
  owner_token_hash bytea,
  closed_at        timestamptz,
  created_at       timestamptz not null default now(),
  -- Started by a member, or by a guest with a nickname and an owner token.
  check (
    (created_by is not null and creator_name is null and owner_token_hash is null)
    or (created_by is null and creator_name is not null and owner_token_hash is not null)
  )
);

create index khatm_campaigns_created_by_idx on public.khatm_campaigns (created_by, created_at);
create index khatm_campaigns_guest_created_idx on public.khatm_campaigns (created_at) where created_by is null;

create table public.khatms (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.khatm_campaigns (id) on delete cascade,
  number      integer not null check (number between 1 and 100),
  created_at  timestamptz not null default now(),
  unique (campaign_id, number)
);

create table public.khatm_claims (
  id               uuid primary key default gen_random_uuid(),
  khatm_id         uuid not null references public.khatms (id) on delete cascade,
  juz              smallint not null check (juz between 1 and 30),
  user_id          uuid references public.profiles (id) on delete cascade,
  guest_name       text check (guest_name is null or char_length(btrim(guest_name)) between 1 and 40),
  guest_token_hash bytea,
  read_at          timestamptz,
  claimed_at       timestamptz not null default now(),
  unique (khatm_id, juz),
  -- A claim is a member's or a guest's, never both and never neither.
  check (
    (user_id is not null and guest_name is null and guest_token_hash is null)
    or (user_id is null and guest_name is not null and guest_token_hash is not null)
  )
);

create index khatm_claims_user_idx on public.khatm_claims (user_id);
create index khatm_claims_claimed_at_idx on public.khatm_claims (khatm_id, claimed_at);

-- One row per guest start: a hash of the caller's network address, never the
-- address itself, and only for a day.
create table public.khatm_guest_starts (
  key_hash   bytea not null,
  created_at timestamptz not null default now()
);

create index khatm_guest_starts_idx on public.khatm_guest_starts (key_hash, created_at);
create index khatm_guest_starts_at_idx on public.khatm_guest_starts (created_at);

comment on table public.khatm_campaigns is
  'Shared khatms (0048, D89). No client grants: read and written only through the khatm RPCs.';
comment on table public.khatms is
  'One khatm (30 juz) inside a campaign (0048, D89). RPC-only.';
comment on table public.khatm_claims is
  'Who holds which juz (0048, D89). A guest claim stores only the sha256 of its token. RPC-only.';
comment on table public.khatm_guest_starts is
  'Rate-limit ledger for guest starts (0048, D89): hashed network address, pruned after a day.';

alter table public.khatm_campaigns enable row level security;
alter table public.khatms enable row level security;
alter table public.khatm_claims enable row level security;
alter table public.khatm_guest_starts enable row level security;

revoke all on public.khatm_campaigns, public.khatms, public.khatm_claims, public.khatm_guest_starts
  from anon, authenticated;
grant select, insert, update, delete
  on public.khatm_campaigns, public.khatms, public.khatm_claims, public.khatm_guest_starts
  to service_role;

create or replace function private.khatm_token_hash(p_token text) returns bytea
  language sql immutable set search_path = '' as $$
  select case when p_token is null then null
              else sha256(convert_to(p_token, 'UTF8')) end;
$$;

revoke all on function private.khatm_token_hash(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The whole page in one read. `is_owner` and `mine` are answered here for a
-- member. A guest's client knows its own by the tokens it holds.
-- coalesce: for a signed-out viewer the comparisons are NULL, not false, and
-- the page validates them as booleans.
-- ---------------------------------------------------------------------------
create or replace function private.khatm_snapshot(p_campaign uuid) returns jsonb
  language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'campaign', jsonb_build_object(
      'id', c.id,
      'code', c.code,
      'title', c.title,
      'dedication', c.dedication,
      'deadline', c.deadline,
      'closed', c.closed_at is not null,
      'is_owner', coalesce(c.created_by = (select auth.uid()), false),
      'created_by_name', coalesce(p.name, c.creator_name)
    ),
    'signed_in', (select auth.uid()) is not null,
    'khatms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id,
        'number', k.number,
        'claims', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', cl.id,
            'juz', cl.juz,
            'name', coalesce(pr.name, cl.guest_name),
            'read', cl.read_at is not null,
            'mine', coalesce(cl.user_id = (select auth.uid()), false)
          ) order by cl.juz)
          from public.khatm_claims cl
          left join public.profiles pr on pr.id = cl.user_id
          where cl.khatm_id = k.id
        ), '[]'::jsonb)
      ) order by k.number)
      from public.khatms k
      where k.campaign_id = c.id
    ), '[]'::jsonb)
  )
  from public.khatm_campaigns c
  left join public.profiles p on p.id = c.created_by
  where c.id = p_campaign;
$$;

revoke all on function private.khatm_snapshot(uuid) from public, anon, authenticated;

create or replace function public.khatm_campaign(p_code text) returns jsonb
  language sql security definer stable set search_path = '' as $$
  select private.khatm_snapshot(c.id)
  from public.khatm_campaigns c
  where c.code = lower(btrim(p_code));
$$;

revoke all on function public.khatm_campaign(text) from public;
grant execute on function public.khatm_campaign(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Starting a campaign. One insert path for members and guests, so validation
-- and the code draw cannot drift between them.
-- ---------------------------------------------------------------------------
create or replace function private.insert_khatm_campaign(
  p_title text,
  p_dedication text,
  p_deadline date,
  p_khatms integer,
  p_created_by uuid,
  p_creator_name text,
  p_owner_token_hash bytea
) returns text
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  v_code text;
  v_bytes bytea;
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_dedication text := nullif(btrim(coalesce(p_dedication, '')), '');
  i integer;
begin
  if char_length(v_title) not between 1 and 80 then
    raise exception 'give the khatm a title (up to 80 characters)';
  end if;
  if v_dedication is not null and char_length(v_dedication) > 500 then
    raise exception 'keep the dedication under 500 characters';
  end if;
  if p_khatms is null or p_khatms not between 1 and 30 then
    raise exception 'start with between 1 and 30 khatms';
  end if;
  if p_deadline is not null and p_deadline < current_date - 1 then
    raise exception 'the target date has already passed';
  end if;

  loop
    -- 8 characters from the random bytes of a v4 uuid, skipping the version
    -- and variant bytes. No pgcrypto needed (same approach as invite codes).
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
    end loop;
    begin
      insert into public.khatm_campaigns
        (code, title, dedication, deadline, created_by, creator_name, owner_token_hash)
      values
        (v_code, v_title, v_dedication, p_deadline, p_created_by, p_creator_name, p_owner_token_hash)
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- a code collision: draw again
    end;
  end loop;

  insert into public.khatms (campaign_id, number)
  select v_id, n from generate_series(1, p_khatms) n;

  return v_code;
end;
$$;

revoke all on function private.insert_khatm_campaign(text, text, date, integer, uuid, text, bytea)
  from public, anon, authenticated;

create or replace function public.create_khatm_campaign(
  p_title text,
  p_dedication text,
  p_deadline date,
  p_khatms integer
) returns text
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'sign in to start a khatm';
  end if;
  if (select count(*) from public.khatm_campaigns
       where created_by = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you have started a lot of khatms today. Try again tomorrow';
  end if;
  return private.insert_khatm_campaign(p_title, p_dedication, p_deadline, p_khatms, v_uid, null, null);
end;
$$;

revoke all on function public.create_khatm_campaign(text, text, date, integer) from public, anon;
grant execute on function public.create_khatm_campaign(text, text, date, integer) to authenticated;

-- A guest start. service_role ONLY: the app's server action is the one caller,
-- and it supplies `p_client_key` (derived from the network address) which a
-- browser could otherwise simply vary.
create or replace function public.create_guest_khatm_campaign(
  p_title text,
  p_dedication text,
  p_deadline date,
  p_khatms integer,
  p_name text,
  p_client_key text
) returns jsonb
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_key bytea := private.khatm_token_hash(coalesce(p_client_key, ''));
  v_token text := gen_random_uuid()::text;
  v_code text;
begin
  if char_length(v_name) not between 1 and 40 then
    raise exception 'add your name (up to 40 characters)';
  end if;

  delete from public.khatm_guest_starts where created_at < now() - interval '1 day';

  if (select count(*) from public.khatm_guest_starts
       where key_hash = v_key and created_at > now() - interval '1 day') >= 5 then
    raise exception 'you have started a lot of khatms today. Try again tomorrow';
  end if;
  if (select count(*) from public.khatm_guest_starts
       where created_at > now() - interval '1 hour') >= 100 then
    raise exception 'a lot of khatms are being started right now. Try again in a little while';
  end if;

  v_code := private.insert_khatm_campaign(
    p_title, p_dedication, p_deadline, p_khatms, null, v_name, private.khatm_token_hash(v_token));
  insert into public.khatm_guest_starts (key_hash) values (v_key);

  return jsonb_build_object('code', v_code, 'token', v_token);
end;
$$;

revoke all on function public.create_guest_khatm_campaign(text, text, date, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.create_guest_khatm_campaign(text, text, date, integer, text, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Claim a juz. Signed in: claimed as you, the name argument is ignored.
-- Signed out: a name is required and a token comes back, shown only this once.
-- ---------------------------------------------------------------------------
create or replace function public.claim_juz(
  p_khatm uuid,
  p_juz integer,
  p_guest_name text default null
) returns jsonb
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_campaign public.khatm_campaigns%rowtype;
  v_name text := btrim(coalesce(p_guest_name, ''));
  v_token text;
  v_claim uuid;
begin
  if p_juz is null or p_juz not between 1 and 30 then
    raise exception 'there are 30 juz';
  end if;

  select c.* into v_campaign
  from public.khatms k
  join public.khatm_campaigns c on c.id = k.campaign_id
  where k.id = p_khatm;

  if not found then
    raise exception 'khatm not found';
  end if;
  if v_campaign.closed_at is not null then
    raise exception 'this khatm is closed';
  end if;

  if v_uid is not null then
    if (select count(*)
          from public.khatm_claims cl
          join public.khatms k on k.id = cl.khatm_id
         where k.campaign_id = v_campaign.id
           and cl.user_id = v_uid
           and cl.read_at is null) >= 30 then
      raise exception 'you already hold 30 unread juz here. Finish some first';
    end if;

    insert into public.khatm_claims (khatm_id, juz, user_id)
    values (p_khatm, p_juz, v_uid)
    on conflict (khatm_id, juz) do nothing
    returning id into v_claim;
  else
    if char_length(v_name) not between 1 and 40 then
      raise exception 'add your name (up to 40 characters)';
    end if;
    if (select count(*)
          from public.khatm_claims cl
          join public.khatms k on k.id = cl.khatm_id
         where k.campaign_id = v_campaign.id
           and cl.user_id is null
           and cl.claimed_at > now() - interval '10 minutes') >= 30 then
      raise exception 'a lot of juz were just claimed here. Try again in a few minutes';
    end if;

    v_token := gen_random_uuid()::text;
    insert into public.khatm_claims (khatm_id, juz, guest_name, guest_token_hash)
    values (p_khatm, p_juz, v_name, private.khatm_token_hash(v_token))
    on conflict (khatm_id, juz) do nothing
    returning id into v_claim;
  end if;

  if v_claim is null then
    raise exception 'someone has just taken that juz';
  end if;

  return jsonb_build_object('claim_id', v_claim, 'token', v_token);
end;
$$;

revoke all on function public.claim_juz(uuid, integer, text) from public;
grant execute on function public.claim_juz(uuid, integer, text) to anon, authenticated;

-- Is the caller the person who holds this claim? A member by uid, a guest by token.
create or replace function private.holds_khatm_claim(p_claim public.khatm_claims, p_token text)
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(p_claim.user_id = (select auth.uid()), false)
      or coalesce(p_claim.guest_token_hash = private.khatm_token_hash(p_token), false);
$$;

revoke all on function private.holds_khatm_claim(public.khatm_claims, text) from public, anon, authenticated;

-- Does the caller run this campaign? A member by uid, a guest by owner token.
create or replace function private.runs_khatm_campaign(p_campaign public.khatm_campaigns, p_token text)
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(p_campaign.created_by = (select auth.uid()), false)
      or coalesce(p_campaign.owner_token_hash = private.khatm_token_hash(p_token), false);
$$;

revoke all on function private.runs_khatm_campaign(public.khatm_campaigns, text) from public, anon, authenticated;

create or replace function public.set_juz_read(
  p_claim uuid,
  p_read boolean,
  p_token text default null
) returns void
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_claim public.khatm_claims%rowtype;
begin
  select * into v_claim from public.khatm_claims where id = p_claim for update;
  if not found or not private.holds_khatm_claim(v_claim, p_token) then
    raise exception 'claim not found';
  end if;
  update public.khatm_claims
     set read_at = case when p_read then coalesce(read_at, now()) else null end
   where id = p_claim;
end;
$$;

revoke all on function public.set_juz_read(uuid, boolean, text) from public;
grant execute on function public.set_juz_read(uuid, boolean, text) to anon, authenticated;

-- The claimer gives it back, or the creator frees it for someone else. The two
-- proofs are separate arguments: a guest can hold both a claim token and the
-- campaign's owner token.
create or replace function public.release_juz(
  p_claim uuid,
  p_token text default null,
  p_owner_token text default null
) returns void
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_claim public.khatm_claims%rowtype;
  v_campaign public.khatm_campaigns%rowtype;
begin
  select * into v_claim from public.khatm_claims where id = p_claim for update;
  if not found then
    raise exception 'claim not found';
  end if;
  select c.* into v_campaign
  from public.khatms k
  join public.khatm_campaigns c on c.id = k.campaign_id
  where k.id = v_claim.khatm_id;

  if not private.holds_khatm_claim(v_claim, p_token)
     and not private.runs_khatm_campaign(v_campaign, p_owner_token) then
    raise exception 'claim not found';
  end if;
  delete from public.khatm_claims where id = p_claim;
end;
$$;

revoke all on function public.release_juz(uuid, text, text) from public;
grant execute on function public.release_juz(uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Creator controls. A member proves it by uid, a guest by the owner token.
-- ---------------------------------------------------------------------------
create or replace function private.own_khatm_campaign(p_campaign uuid, p_token text)
  returns public.khatm_campaigns
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v public.khatm_campaigns%rowtype;
begin
  select * into v from public.khatm_campaigns where id = p_campaign for update;
  if not found or not private.runs_khatm_campaign(v, p_token) then
    raise exception 'khatm not found';
  end if;
  return v;
end;
$$;

revoke all on function private.own_khatm_campaign(uuid, text) from public, anon, authenticated;

create or replace function public.add_khatm(p_campaign uuid, p_token text default null) returns void
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_next integer;
begin
  perform private.own_khatm_campaign(p_campaign, p_token);
  select coalesce(max(number), 0) + 1 into v_next
    from public.khatms where campaign_id = p_campaign;
  if v_next > 100 then
    raise exception 'a campaign holds up to 100 khatms';
  end if;
  insert into public.khatms (campaign_id, number) values (p_campaign, v_next);
end;
$$;

revoke all on function public.add_khatm(uuid, text) from public;
grant execute on function public.add_khatm(uuid, text) to anon, authenticated;

-- Only a khatm nobody has claimed in can be taken away: removing one would
-- silently drop someone's promise to read.
create or replace function public.remove_khatm(p_khatm uuid, p_token text default null) returns void
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_campaign uuid;
begin
  select campaign_id into v_campaign from public.khatms where id = p_khatm;
  if v_campaign is null then
    raise exception 'khatm not found';
  end if;
  perform private.own_khatm_campaign(v_campaign, p_token);
  if exists (select 1 from public.khatm_claims where khatm_id = p_khatm) then
    raise exception 'someone has claimed a juz in this khatm, so it stays';
  end if;
  if (select count(*) from public.khatms where campaign_id = v_campaign) <= 1 then
    raise exception 'a campaign keeps at least one khatm';
  end if;
  delete from public.khatms where id = p_khatm;
end;
$$;

revoke all on function public.remove_khatm(uuid, text) from public;
grant execute on function public.remove_khatm(uuid, text) to anon, authenticated;

create or replace function public.set_khatm_campaign_closed(
  p_campaign uuid,
  p_closed boolean,
  p_token text default null
) returns void
  language plpgsql security definer volatile set search_path = '' as $$
begin
  perform private.own_khatm_campaign(p_campaign, p_token);
  update public.khatm_campaigns
     set closed_at = case when p_closed then coalesce(closed_at, now()) else null end
   where id = p_campaign;
end;
$$;

revoke all on function public.set_khatm_campaign_closed(uuid, boolean, text) from public;
grant execute on function public.set_khatm_campaign_closed(uuid, boolean, text) to anon, authenticated;

create or replace function public.delete_khatm_campaign(p_campaign uuid, p_token text default null)
  returns void
  language plpgsql security definer volatile set search_path = '' as $$
begin
  perform private.own_khatm_campaign(p_campaign, p_token);
  delete from public.khatm_campaigns where id = p_campaign;
end;
$$;

revoke all on function public.delete_khatm_campaign(uuid, text) from public;
grant execute on function public.delete_khatm_campaign(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- A member's own list: campaigns they started or hold a juz in. A guest's list
-- is kept on their device instead, since there is no account to key it on.
-- ---------------------------------------------------------------------------
create or replace function public.my_khatm_campaigns()
  returns table (
    code text,
    title text,
    closed boolean,
    is_owner boolean,
    khatm_count integer,
    juz_claimed integer,
    juz_read integer,
    my_unread integer,
    created_at timestamptz
  )
  language sql security definer stable set search_path = '' as $$
  select c.code,
         c.title,
         c.closed_at is not null,
         coalesce(c.created_by = (select auth.uid()), false),
         (select count(*)::integer from public.khatms k where k.campaign_id = c.id),
         (select count(*)::integer from public.khatm_claims cl
            join public.khatms k on k.id = cl.khatm_id where k.campaign_id = c.id),
         (select count(*)::integer from public.khatm_claims cl
            join public.khatms k on k.id = cl.khatm_id
           where k.campaign_id = c.id and cl.read_at is not null),
         (select count(*)::integer from public.khatm_claims cl
            join public.khatms k on k.id = cl.khatm_id
           where k.campaign_id = c.id and cl.read_at is null
             and cl.user_id = (select auth.uid())),
         c.created_at
  from public.khatm_campaigns c
  where (select auth.uid()) is not null
    and (
      c.created_by = (select auth.uid())
      or exists (
        select 1 from public.khatm_claims cl
        join public.khatms k on k.id = cl.khatm_id
        where k.campaign_id = c.id and cl.user_id = (select auth.uid())
      )
    )
  order by c.closed_at is not null, c.created_at desc;
$$;

revoke all on function public.my_khatm_campaigns() from public, anon;
grant execute on function public.my_khatm_campaigns() to authenticated;

-- A guest's device list holds codes; this reads their headline figures in one
-- call. Codes are the capability already, so this reveals nothing new. Capped
-- so it cannot be turned into a bulk prober.
create or replace function public.khatm_summaries(p_codes text[])
  returns table (
    code text,
    title text,
    closed boolean,
    khatm_count integer,
    juz_read integer
  )
  language sql security definer stable set search_path = '' as $$
  select c.code,
         c.title,
         c.closed_at is not null,
         (select count(*)::integer from public.khatms k where k.campaign_id = c.id),
         (select count(*)::integer from public.khatm_claims cl
            join public.khatms k on k.id = cl.khatm_id
           where k.campaign_id = c.id and cl.read_at is not null)
  from public.khatm_campaigns c
  where c.code = any (p_codes[1:50])
  order by c.closed_at is not null, c.created_at desc;
$$;

revoke all on function public.khatm_summaries(text[]) from public;
grant execute on function public.khatm_summaries(text[]) to anon, authenticated;
