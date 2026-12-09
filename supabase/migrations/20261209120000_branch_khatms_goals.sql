-- ============================================================================
-- Migration 0049: khatms and dhikr goals on a BRANCH (D91)
-- ----------------------------------------------------------------------------
-- The owner's call (2026-12-09): a branch can host a shared khatm and a group
-- dhikr goal ("a million salawat"), and everyone in a circle at or under that
-- branch can take part. The share link keeps working for anyone, as khatms do.
--
-- KHATMS: a nullable `branch_id` on `khatm_campaigns` (0048). A branch khatm is
-- an ordinary campaign: same page (/k/<code>), same claims. What changes:
--   * it is started by an admin of the branch (organisers count), and
--   * ANY admin of the branch runs it, not only whoever started it.
--
-- GOALS: new. A target count, an optional deadline, its own counter. Each
-- person's taps are one row (`branch_goal_tallies`), so the total is a sum and
-- "your part" is one read. A goal closes itself when the total reaches the
-- target. Adding needs an account (a signed-out viewer of the link sees the
-- progress only): an anonymous counter would let anyone type a million in.
--
-- Both are RPC-only, like 0048: no client grants on any table here.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Khatms on a branch
-- ---------------------------------------------------------------------------

alter table public.khatm_campaigns
  add column branch_id uuid references public.branches (id) on delete set null;

create index khatm_campaigns_branch_idx on public.khatm_campaigns (branch_id)
  where branch_id is not null;

comment on column public.khatm_campaigns.branch_id is
  'The branch this khatm is posted to (0049, D91). Its admins run it, and every '
  'circle at or under it sees it on Today. Null for a personal or guest khatm.';

-- A branch khatm is run by every admin of the branch, so a steward who leaves
-- does not strand it. Replaces 0048's: the first two clauses are unchanged.
create or replace function private.runs_khatm_campaign(p_campaign public.khatm_campaigns, p_token text)
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(p_campaign.created_by = (select auth.uid()), false)
      or coalesce(p_campaign.owner_token_hash = private.khatm_token_hash(p_token), false)
      or (p_campaign.branch_id is not null
          and (select auth.uid()) is not null
          and private.is_steward_of(p_campaign.branch_id));
$$;

revoke all on function private.runs_khatm_campaign(public.khatm_campaigns, text) from public, anon, authenticated;

-- The page's one read, now saying which branch it belongs to and letting the
-- branch's admins manage it. Otherwise as 0048.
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
      'is_owner', coalesce(c.created_by = (select auth.uid()), false)
                  or (c.branch_id is not null
                      and (select auth.uid()) is not null
                      and private.is_steward_of(c.branch_id)),
      'created_by_name', coalesce(b.name, p.name, c.creator_name),
      'branch_name', b.name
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
  left join public.branches b on b.id = c.branch_id
  where c.id = p_campaign;
$$;

revoke all on function private.khatm_snapshot(uuid) from public, anon, authenticated;

create or replace function public.create_branch_khatm_campaign(
  p_branch uuid,
  p_title text,
  p_dedication text,
  p_deadline date,
  p_khatms integer
) returns text
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text;
begin
  if v_uid is null then
    raise exception 'sign in to start a khatm';
  end if;
  if not private.is_steward_of(p_branch) then
    raise exception 'only an admin of this branch can post to it';
  end if;
  if not private.branch_live(p_branch) then
    raise exception 'this branch is archived';
  end if;
  v_code := private.insert_khatm_campaign(p_title, p_dedication, p_deadline, p_khatms, v_uid, null, null);
  update public.khatm_campaigns set branch_id = p_branch where code = v_code;
  return v_code;
end;
$$;

revoke all on function public.create_branch_khatm_campaign(uuid, text, text, date, integer) from public, anon;
grant execute on function public.create_branch_khatm_campaign(uuid, text, text, date, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Dhikr goals on a branch
-- ---------------------------------------------------------------------------

create table public.branch_goals (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[a-z0-9]{8}$'),
  branch_id  uuid not null references public.branches (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  details    text check (details is null or char_length(details) <= 500),
  target     bigint not null check (target between 1 and 100000000),
  deadline   date,
  created_by uuid references public.profiles (id) on delete set null,
  closed_at  timestamptz,
  created_at timestamptz not null default now()
);
create index branch_goals_branch_idx on public.branch_goals (branch_id);

create table public.branch_goal_tallies (
  goal_id    uuid not null references public.branch_goals (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  count      bigint not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (goal_id, user_id)
);
create index branch_goal_tallies_user_idx on public.branch_goal_tallies (user_id);

comment on table public.branch_goals is
  'A group dhikr goal posted to a branch (0049, D91), e.g. 1,000,000 salawat. RPC-only.';
comment on table public.branch_goal_tallies is
  'One row per person per goal: how many they have added (0049, D91). RPC-only.';

alter table public.branch_goals enable row level security;
alter table public.branch_goal_tallies enable row level security;
revoke all on public.branch_goals, public.branch_goal_tallies from public, anon, authenticated;
grant select, insert, update, delete on public.branch_goals, public.branch_goal_tallies to service_role;

-- 8 characters from a v4 uuid's random bytes, as 0048 draws khatm codes.
create or replace function private.share_code8() returns text
  language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  v_bytes bytea := uuid_send(gen_random_uuid());
  v_code text := '';
  i integer;
begin
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return v_code;
end;
$$;

revoke all on function private.share_code8() from public, anon, authenticated;

create or replace function public.create_branch_goal(
  p_branch uuid,
  p_title text,
  p_details text,
  p_target bigint,
  p_deadline date
) returns text
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(coalesce(p_title, ''));
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_code text;
begin
  if v_uid is null then
    raise exception 'sign in to post a goal';
  end if;
  if not private.is_steward_of(p_branch) then
    raise exception 'only an admin of this branch can post to it';
  end if;
  if not private.branch_live(p_branch) then
    raise exception 'this branch is archived';
  end if;
  if char_length(v_title) not between 1 and 80 then
    raise exception 'say what to recite (up to 80 characters)';
  end if;
  if v_details is not null and char_length(v_details) > 500 then
    raise exception 'keep the note under 500 characters';
  end if;
  if p_target is null or p_target not between 1 and 100000000 then
    raise exception 'set a target between 1 and 100,000,000';
  end if;
  if p_deadline is not null and p_deadline < current_date then
    raise exception 'the target date has already passed';
  end if;
  loop
    v_code := private.share_code8();
    begin
      insert into public.branch_goals (code, branch_id, title, details, target, deadline, created_by)
      values (v_code, p_branch, v_title, v_details, p_target, p_deadline, v_uid);
      exit;
    exception when unique_violation then
      -- a code collision: draw again
    end;
  end loop;
  return v_code;
end;
$$;

revoke all on function public.create_branch_goal(uuid, text, text, bigint, date) from public, anon;
grant execute on function public.create_branch_goal(uuid, text, text, bigint, date) to authenticated;

create or replace function private.goal_total(p_goal uuid) returns bigint
  language sql stable security definer set search_path = '' as $$
  select coalesce(sum(t.count), 0)::bigint from public.branch_goal_tallies t where t.goal_id = p_goal;
$$;

revoke all on function private.goal_total(uuid) from public, anon, authenticated;

-- The goal's page in one read. The code is the capability, like a khatm's.
create or replace function public.branch_goal(p_code text) returns jsonb
  language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'id', g.id,
    'code', g.code,
    'title', g.title,
    'details', g.details,
    'target', g.target,
    'deadline', g.deadline,
    'closed', g.closed_at is not null,
    'total', private.goal_total(g.id),
    'people', (select count(*) from public.branch_goal_tallies t
                where t.goal_id = g.id and t.count > 0),
    'mine', coalesce((select t.count from public.branch_goal_tallies t
                       where t.goal_id = g.id and t.user_id = (select auth.uid())), 0),
    'branch_name', b.name,
    'signed_in', (select auth.uid()) is not null,
    'can_manage', (select auth.uid()) is not null and private.is_steward_of(g.branch_id)
  )
  from public.branch_goals g
  join public.branches b on b.id = g.branch_id
  where g.code = lower(btrim(p_code));
$$;

revoke all on function public.branch_goal(text) from public;
grant execute on function public.branch_goal(text) to anon, authenticated;

-- Add taps. The client batches, so one call carries up to 1000. Reaching the
-- target closes the goal; the batch that crosses it still counts in full.
create or replace function public.add_to_branch_goal(p_goal uuid, p_count integer)
  returns jsonb
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  g public.branch_goals%rowtype;
  v_total bigint;
  v_mine bigint;
begin
  if v_uid is null then
    raise exception 'sign in to add to this goal';
  end if;
  if p_count is null or p_count not between 1 and 1000 then
    raise exception 'add between 1 and 1000 at a time';
  end if;
  select * into g from public.branch_goals where id = p_goal for update;
  if not found then
    raise exception 'goal not found';
  end if;
  if g.closed_at is not null then
    raise exception 'this goal is closed';
  end if;

  insert into public.branch_goal_tallies as t (goal_id, user_id, count)
  values (p_goal, v_uid, p_count)
  on conflict (goal_id, user_id)
  do update set count = t.count + excluded.count, updated_at = now()
  returning t.count into v_mine;

  v_total := private.goal_total(p_goal);
  if v_total >= g.target then
    update public.branch_goals set closed_at = now() where id = p_goal;
  end if;

  return jsonb_build_object('total', v_total, 'mine', v_mine, 'closed', v_total >= g.target);
end;
$$;

revoke all on function public.add_to_branch_goal(uuid, integer) from public, anon;
grant execute on function public.add_to_branch_goal(uuid, integer) to authenticated;

create or replace function private.manage_branch_goal(p_goal uuid) returns public.branch_goals
  language plpgsql security definer volatile set search_path = '' as $$
declare
  g public.branch_goals%rowtype;
begin
  select * into g from public.branch_goals where id = p_goal for update;
  if not found or (select auth.uid()) is null or not private.is_steward_of(g.branch_id) then
    raise exception 'goal not found';
  end if;
  return g;
end;
$$;

revoke all on function private.manage_branch_goal(uuid) from public, anon, authenticated;

create or replace function public.set_branch_goal_closed(p_goal uuid, p_closed boolean) returns void
  language plpgsql security definer volatile set search_path = '' as $$
begin
  perform private.manage_branch_goal(p_goal);
  update public.branch_goals
     set closed_at = case when p_closed then coalesce(closed_at, now()) else null end
   where id = p_goal;
end;
$$;

revoke all on function public.set_branch_goal_closed(uuid, boolean) from public, anon;
grant execute on function public.set_branch_goal_closed(uuid, boolean) to authenticated;

create or replace function public.delete_branch_goal(p_goal uuid) returns void
  language plpgsql security definer volatile set search_path = '' as $$
begin
  perform private.manage_branch_goal(p_goal);
  delete from public.branch_goals where id = p_goal;
end;
$$;

revoke all on function public.delete_branch_goal(uuid) from public, anon;
grant execute on function public.delete_branch_goal(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Readers
-- ---------------------------------------------------------------------------

-- Everything a member can join from the branches above their circles: open
-- goals and khatms. For Today. `done`/`total` are taps/target or juz read/juz.
create or replace function public.branch_items_for_me()
  returns table (
    kind text,
    code text,
    title text,
    branch_name text,
    done bigint,
    total bigint,
    mine bigint,
    deadline date,
    created_at timestamptz
  )
  language sql security definer stable set search_path = '' as $$
  with reach as (select private.my_reach() as id)
  select 'goal', g.code, g.title, b.name,
         private.goal_total(g.id), g.target,
         coalesce((select t.count from public.branch_goal_tallies t
                    where t.goal_id = g.id and t.user_id = (select auth.uid())), 0),
         g.deadline, g.created_at
    from public.branch_goals g
    join public.branches b on b.id = g.branch_id
   where g.branch_id in (select id from reach) and g.closed_at is null
  union all
  select 'khatm', c.code, c.title, b.name,
         (select count(*) from public.khatm_claims cl
            join public.khatms k on k.id = cl.khatm_id
           where k.campaign_id = c.id and cl.read_at is not null),
         (select count(*) * 30 from public.khatms k where k.campaign_id = c.id),
         (select count(*) from public.khatm_claims cl
            join public.khatms k on k.id = cl.khatm_id
           where k.campaign_id = c.id and cl.user_id = (select auth.uid())),
         c.deadline, c.created_at
    from public.khatm_campaigns c
    join public.branches b on b.id = c.branch_id
   where c.branch_id in (select id from reach) and c.closed_at is null
   order by created_at desc;
$$;

revoke all on function public.branch_items_for_me() from public, anon;
grant execute on function public.branch_items_for_me() to authenticated;

-- What is posted on ONE branch, for its page. Its admins only.
create or replace function public.branch_shared_items(p_branch uuid)
  returns table (
    kind text,
    code text,
    title text,
    done bigint,
    total bigint,
    closed boolean,
    created_at timestamptz
  )
  language plpgsql security definer stable set search_path = '' as $$
begin
  if not private.is_steward_of(p_branch) then
    raise exception 'branch not found';
  end if;
  return query
    select 'goal'::text, g.code, g.title, private.goal_total(g.id), g.target,
           g.closed_at is not null, g.created_at
      from public.branch_goals g
     where g.branch_id = p_branch
    union all
    select 'khatm'::text, c.code, c.title,
           (select count(*) from public.khatm_claims cl
              join public.khatms k on k.id = cl.khatm_id
             where k.campaign_id = c.id and cl.read_at is not null),
           (select count(*) * 30 from public.khatms k where k.campaign_id = c.id),
           c.closed_at is not null, c.created_at
      from public.khatm_campaigns c
     where c.branch_id = p_branch
     order by 6, 7 desc;
end;
$$;

revoke all on function public.branch_shared_items(uuid) from public, anon;
grant execute on function public.branch_shared_items(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Placing circles that are in no branch (D92). Until now a circle reached a
-- branch only by its admin asking and a branch admin approving, which left 18
-- of production's 20 circles outside every branch, out of reach of camps,
-- halaqahs, branch khatms and goals. An organiser can now place one directly.
-- Organisers only: they already run every branch. A steward never sees
-- circles outside what they run.
-- ---------------------------------------------------------------------------

-- Circles in no branch: name, size and any open request (where it asked to go).
create or replace function public.unplaced_circles()
  returns table (
    group_id uuid,
    name text,
    members integer,
    requested_branch_id uuid,
    requested_branch_name text,
    created_at timestamptz
  )
  language plpgsql security definer stable set search_path = '' as $$
begin
  if not private.is_super_admin() then
    raise exception 'only organisers can see circles outside every branch';
  end if;
  return query
    select g.id, g.name,
           (select count(*)::integer from public.memberships m where m.group_id = g.id),
           r.branch_id, b.name, g.created_at
      from public.groups g
      left join public.branch_requests r on r.group_id = g.id
      left join public.branches b on b.id = r.branch_id
     where g.branch_id is null
     order by 3 desc, g.name;
end;
$$;

revoke all on function public.unplaced_circles() from public, anon;
grant execute on function public.unplaced_circles() to authenticated;

create or replace function public.place_circle(p_group uuid, p_branch uuid)
  returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller_profile();
begin
  if not private.is_super_admin() then
    raise exception 'only organisers can place a circle';
  end if;
  if not exists (select 1 from public.groups where id = p_group) then
    raise exception 'circle not found';
  end if;
  if exists (select 1 from public.groups where id = p_group and branch_id is not null) then
    raise exception 'that circle is already in a branch; move it from there';
  end if;
  if not exists (select 1 from public.branches where id = p_branch) then
    raise exception 'branch not found';
  end if;
  if not private.branch_live(p_branch) then
    raise exception 'that branch is archived';
  end if;

  -- The trigger from 0044 syncs its roadmaps. Any open request is answered.
  update public.groups set branch_id = p_branch where id = p_group;
  delete from public.branch_requests where group_id = p_group;

  insert into public.audit_log (actor_id, action, group_id, detail)
  values (v_uid, 'place_circle', p_group, jsonb_build_object('to', p_branch));
end;
$$;

revoke all on function public.place_circle(uuid, uuid) from public, anon;
grant execute on function public.place_circle(uuid, uuid) to authenticated;
