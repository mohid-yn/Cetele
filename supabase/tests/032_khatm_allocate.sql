-- ============================================================================
-- Logic + grants test suite: 0050 (allocate a juz, mark anyone's read, D93)
-- ----------------------------------------------------------------------------
-- Pins: anyone with the link (anon or member) allocates an open juz to a typed
-- name; the allocation is account-less, never "mine" and never on anyone's
-- list; its token takes it back and nothing else does (bar the creator); anyone
-- marks any juz read or unread, a member's included; a closed khatm takes no
-- allocations; allocations share the guest claim limit.
-- ============================================================================

begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select no_plan();

create function pg_temp.impersonate(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end;
$$;

create table pg_temp.kv (k text primary key, v text);
grant all on pg_temp.kv to public;
create function pg_temp.v(key text) returns text language sql as $$
  select v from pg_temp.kv where k = key;
$$;
grant execute on function pg_temp.v(text) to public;

-- The claim on juz n of the first khatm, as the page shows it.
create function pg_temp.cell(n int) returns jsonb language sql as $$
  select c from jsonb_array_elements(
    public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 -> 'claims') c
  where (c ->> 'juz')::int = n;
$$;
grant execute on function pg_temp.cell(int) to public;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('dd000000-0000-0000-0000-00000000000a', 'a@alloc.test', '{"name":"Aisha"}', 'authenticated', 'authenticated'),
  ('dd000000-0000-0000-0000-00000000000b', 'b@alloc.test', '{"name":"Bilal"}', 'authenticated', 'authenticated');

select is(has_function_privilege('anon', 'public.allocate_juz(uuid, integer, text)', 'execute'), true, 'anon can allocate');
select is(has_function_privilege('authenticated', 'public.allocate_juz(uuid, integer, text)', 'execute'), true, 'members can allocate');

-- ---- a member starts a khatm and claims juz 1 --------------------------------
select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000a');
insert into pg_temp.kv select 'code', public.create_khatm_campaign('For Nana', null, null, 1);
insert into pg_temp.kv select 'k1', public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 ->> 'id';
insert into pg_temp.kv select 'camp', public.khatm_campaign(pg_temp.v('code')) -> 'campaign' ->> 'id';
insert into pg_temp.kv select 'aclaim', public.claim_juz(pg_temp.v('k1')::uuid, 1) ->> 'claim_id';

-- ---- allocating -------------------------------------------------------------
select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000b');

select throws_ok(
  format($$ select public.allocate_juz(%L, 2, '  ') $$, pg_temp.v('k1')),
  'add their name (up to 40 characters)', 'an allocation needs a name');
select throws_ok(
  format($$ select public.allocate_juz(%L, 0, 'Mum') $$, pg_temp.v('k1')),
  'there are 30 juz', 'there is no juz 0');
select throws_ok(
  format($$ select public.allocate_juz(%L, 1, 'Mum') $$, pg_temp.v('k1')),
  'someone has just taken that juz', 'a held juz cannot be allocated');
select throws_ok(
  $$ select public.allocate_juz(gen_random_uuid(), 2, 'Mum') $$,
  'khatm not found', 'an unknown khatm is refused');

insert into pg_temp.kv select 'balloc', public.allocate_juz(pg_temp.v('k1')::uuid, 2, '  Aunty Fatima ')::text;

select isnt(pg_temp.v('balloc')::jsonb ->> 'token', null, 'the allocator gets a token back');
select is(pg_temp.cell(2) ->> 'name', 'Aunty Fatima', 'the juz shows the typed name, trimmed');
select is((pg_temp.cell(2) ->> 'mine')::boolean, false, 'an allocation is not the allocator''s own juz');
select is(
  (select count(*) from public.my_khatm_campaigns()), 0::bigint,
  'nor does it put the khatm on the allocator''s list');

select pg_temp.as_anon();
insert into pg_temp.kv select 'galloc', public.allocate_juz(pg_temp.v('k1')::uuid, 3, 'Grandad') ->> 'token';
select is(pg_temp.cell(3) ->> 'name', 'Grandad', 'a guest can allocate too');

-- ---- marking anyone's juz ---------------------------------------------------
select lives_ok(
  format($$ select public.set_juz_read(%L, true) $$, pg_temp.v('aclaim')),
  'anon marks a member''s juz read');
select is((pg_temp.cell(1) ->> 'read')::boolean, true, 'and it shows as read');
select lives_ok(
  format($$ select public.set_juz_read(%L, false) $$, pg_temp.v('aclaim')),
  'and can mark it unread again');
select is((pg_temp.cell(1) ->> 'read')::boolean, false, 'which also shows');

select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000a');
select lives_ok(
  format($$ select public.set_juz_read(%L, true) $$, pg_temp.v('balloc')::jsonb ->> 'claim_id'),
  'a member marks someone else''s allocation read');
select is((pg_temp.cell(2) ->> 'read')::boolean, true, 'and it shows as read');
select throws_ok(
  $$ select public.set_juz_read(gen_random_uuid(), true) $$,
  'claim not found', 'an unknown claim is still refused');

-- ---- taking an allocation back -----------------------------------------------
select pg_temp.as_anon();
select throws_ok(
  format($$ select public.release_juz(%L) $$, pg_temp.v('balloc')::jsonb ->> 'claim_id'),
  'claim not found', 'without its token nobody else can take an allocation back');
select throws_ok(
  format($$ select public.release_juz(%L, 'wrong') $$, pg_temp.v('balloc')::jsonb ->> 'claim_id'),
  'claim not found', 'nor with a wrong token');

select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000b');
select lives_ok(
  format($$ select public.release_juz(%L, %L) $$,
    pg_temp.v('balloc')::jsonb ->> 'claim_id', pg_temp.v('balloc')::jsonb ->> 'token'),
  'the allocator takes it back with the token');
select is(pg_temp.cell(2), null, 'and juz 2 is open again');

select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000a');
select lives_ok(
  format($$ select public.release_juz((select (c ->> 'id')::uuid from jsonb_array_elements(
      public.khatm_campaign(%L) -> 'khatms' -> 0 -> 'claims') c where (c ->> 'juz')::int = 3)) $$,
    pg_temp.v('code')),
  'the creator can free an allocation');

-- ---- closed, and the shared limit --------------------------------------------
select lives_ok(
  format($$ select public.set_khatm_campaign_closed(%L, true) $$, pg_temp.v('camp')),
  'the creator closes it');
select pg_temp.as_anon();
select throws_ok(
  format($$ select public.allocate_juz(%L, 4, 'Mum') $$, pg_temp.v('k1')),
  'this khatm is closed', 'a closed khatm takes no allocations');

select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000a');
select lives_ok(
  format($$ select public.set_khatm_campaign_closed(%L, false) $$, pg_temp.v('camp')),
  'and reopens it');

-- Juz 2 and 3 were allocated and then removed, so no account-less claim is
-- left to count. Allocations fill the rest of khatm 1 (juz 2-30, 29 of them).
select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000b');
select lives_ok(
  format($$ select public.allocate_juz(%L, n, 'Cousin ' || n) from generate_series(2, 30) n $$,
    pg_temp.v('k1')),
  'twenty-nine allocations from one member go through');

select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000a');
select lives_ok(format($$ select public.add_khatm(%L) $$, pg_temp.v('camp')), 'the creator adds a second khatm');
insert into pg_temp.kv select 'k2', public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 1 ->> 'id';

select pg_temp.as_anon();
select lives_ok(
  format($$ select public.claim_juz(%L, 1, 'Zara') $$, pg_temp.v('k2')),
  'a guest claim is the thirtieth account-less claim');
select pg_temp.impersonate('dd000000-0000-0000-0000-00000000000b');
select throws_ok(
  format($$ select public.allocate_juz(%L, 2, 'One more') $$, pg_temp.v('k2')),
  'a lot of juz were just claimed here. Try again in a few minutes',
  'allocations and guest claims share one limit, members included');

select * from finish();
rollback;
