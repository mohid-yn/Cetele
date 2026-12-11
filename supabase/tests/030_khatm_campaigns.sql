-- ============================================================================
-- Logic + grants test suite: 0048 (shared khatms, D89)
-- ----------------------------------------------------------------------------
-- The first surface anon can reach. Pins: no client can read or write the tables
-- directly; anon reads a campaign by code and claims with a name, but cannot
-- START one (only service_role can, for the server action); a guest's tokens
-- are the only thing that lets them give back their claim or run their campaign; the
-- creator, and nobody else, runs it; the rate limits hold.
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
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
end;
$$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', null, true);
end;
$$;

-- Scratch space every role can write, for carrying codes and tokens between steps.
create table pg_temp.kv (k text primary key, v text);
grant all on pg_temp.kv to public;
create function pg_temp.v(key text) returns text language sql as $$
  select v from pg_temp.kv where k = key;
$$;
grant execute on function pg_temp.v(text) to public;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('cc000000-0000-0000-0000-00000000000a', 'a@khatm.test', '{"name":"Aisha"}', 'authenticated', 'authenticated'),
  ('cc000000-0000-0000-0000-00000000000b', 'b@khatm.test', '{"name":"Bilal"}', 'authenticated', 'authenticated'),
  ('cc000000-0000-0000-0000-00000000000c', 'c@khatm.test', '{"name":"Cemal"}', 'authenticated', 'authenticated');

-- ---- the tables are closed to every client role ---------------------------
select is(has_table_privilege('anon', 'public.khatm_campaigns', 'select'), false, 'anon cannot select campaigns');
select is(has_table_privilege('anon', 'public.khatm_claims', 'insert'), false, 'anon cannot insert claims');
select is(has_table_privilege('authenticated', 'public.khatm_campaigns', 'select'), false, 'members cannot select campaigns');
select is(has_table_privilege('authenticated', 'public.khatms', 'insert'), false, 'members cannot insert khatms');
select is(has_table_privilege('authenticated', 'public.khatm_claims', 'update'), false, 'members cannot update claims');
select is(has_table_privilege('anon', 'public.khatm_guest_starts', 'select'), false, 'anon cannot read the start ledger');
select is(has_function_privilege('anon', 'public.create_khatm_campaign(text, text, date, integer)', 'execute'),
  false, 'anon cannot use the member start');
select is(has_function_privilege('anon', 'public.create_guest_khatm_campaign(text, text, date, integer, text, text)', 'execute'),
  false, 'anon cannot start directly: only the server action can');
select is(has_function_privilege('authenticated', 'public.create_guest_khatm_campaign(text, text, date, integer, text, text)', 'execute'),
  false, 'nor can a member');
select is(has_function_privilege('anon', 'public.my_khatm_campaigns()', 'execute'), false, 'anon has no account list');
select is(has_function_privilege('anon', 'public.khatm_campaign(text)', 'execute'), true, 'anon can read a campaign by code');
select is(has_function_privilege('anon', 'public.claim_juz(uuid, integer, text)', 'execute'), true, 'anon can claim');

-- ---- a member starts a campaign --------------------------------------------
select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000a');

select throws_ok(
  $$ select public.create_khatm_campaign('  ', null, null, 2) $$,
  'give the khatm a title (up to 80 characters)', 'a title is required');
select throws_ok(
  $$ select public.create_khatm_campaign('X', null, null, 0) $$,
  'start with between 1 and 30 khatms', 'at least one khatm');
select throws_ok(
  $$ select public.create_khatm_campaign('X', null, current_date - 10, 1) $$,
  'the target date has already passed', 'a past target date is refused');

insert into pg_temp.kv
  select 'code', public.create_khatm_campaign('For Ahmed', 'May Allah have mercy on him', current_date + 7, 2);

select matches(pg_temp.v('code'), '^[a-z0-9]{8}$', 'the code is 8 characters');
select is(
  (public.khatm_campaign(pg_temp.v('code')) -> 'campaign' ->> 'is_owner')::boolean,
  true, 'the creator is told they own it');

-- ---- anon reads and claims -------------------------------------------------
select pg_temp.as_anon();

select is(jsonb_array_length(public.khatm_campaign(pg_temp.v('code')) -> 'khatms'), 2, 'anon sees both khatms');
select is((public.khatm_campaign(pg_temp.v('code')) ->> 'signed_in')::boolean, false, 'anon is not signed in');
select is(public.khatm_campaign(pg_temp.v('code')) -> 'campaign' ->> 'created_by_name', 'Aisha', 'the creator is named');
select is(public.khatm_campaign('nope0000'), null, 'an unknown code returns nothing');
select is(public.khatm_campaign(pg_temp.v('code')) -> 'campaign' -> 'is_owner', 'false'::jsonb,
  'anon is told false, not null, for is_owner');

insert into pg_temp.kv select 'k1', public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 ->> 'id';
insert into pg_temp.kv select 'k2', public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 1 ->> 'id';
insert into pg_temp.kv select 'camp', public.khatm_campaign(pg_temp.v('code')) -> 'campaign' ->> 'id';

select throws_ok(
  format($$ select public.claim_juz(%L, 1, '   ') $$, pg_temp.v('k1')),
  'add your name (up to 40 characters)', 'a guest must give a name');
select throws_ok(
  format($$ select public.claim_juz(%L, 31, 'Zara') $$, pg_temp.v('k1')),
  'there are 30 juz', 'there is no juz 31');
select throws_ok(
  format($$ select public.add_khatm(%L) $$, pg_temp.v('camp')),
  'khatm not found', 'anon cannot run a member''s campaign');

insert into pg_temp.kv select 'guest', public.claim_juz(pg_temp.v('k1')::uuid, 1, 'Zara')::text;

select isnt(pg_temp.v('guest')::jsonb ->> 'token', null, 'a guest gets a token');

-- Since 0050 (D93) anyone with the link marks any juz read or unread; the
-- token no longer matters here. Its own suite is 032.
select lives_ok(
  format($$ select public.set_juz_read(%L, true, 'wrong') $$, pg_temp.v('guest')::jsonb ->> 'claim_id'),
  'a wrong token still marks it read (D93)');
select lives_ok(
  format($$ select public.set_juz_read(%L, false) $$, pg_temp.v('guest')::jsonb ->> 'claim_id'),
  'and no token marks it unread');
select lives_ok(
  format($$ select public.set_juz_read(%L, true, %L) $$,
    pg_temp.v('guest')::jsonb ->> 'claim_id', pg_temp.v('guest')::jsonb ->> 'token'),
  'the right token marks it read');
select is(
  (public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 -> 'claims' -> 0 ->> 'read')::boolean,
  true, 'the read shows on the page');

-- ---- another member ---------------------------------------------------------
select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000b');

select throws_ok(
  format($$ select public.claim_juz(%L, 1) $$, pg_temp.v('k1')),
  'someone has just taken that juz', 'a taken juz cannot be claimed again');

insert into pg_temp.kv select 'bclaim', public.claim_juz(pg_temp.v('k1')::uuid, 2) ->> 'claim_id';

select is(
  (select c ->> 'name' from jsonb_array_elements(
     public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 -> 'claims') c
   where (c ->> 'juz')::int = 2),
  'Bilal', 'a member claims under their own name');
select is(
  (select (c ->> 'mine')::boolean from jsonb_array_elements(
     public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 -> 'claims') c
   where (c ->> 'juz')::int = 2),
  true, 'and it is marked as theirs');

select throws_ok(
  format($$ select public.release_juz(%L) $$, pg_temp.v('guest')::jsonb ->> 'claim_id'),
  'claim not found', 'a member cannot release someone else''s claim');
select throws_ok(
  format($$ select public.add_khatm(%L) $$, pg_temp.v('camp')),
  'khatm not found', 'only the creator adds a khatm');
select throws_ok(
  format($$ select public.set_khatm_campaign_closed(%L, true) $$, pg_temp.v('camp')),
  'khatm not found', 'only the creator closes it');

select is((select count(*) from public.my_khatm_campaigns()), 1::bigint, 'a claimer sees it in their list');
select is((select my_unread from public.my_khatm_campaigns()), 1, 'with one unread juz');

select pg_temp.as_anon();
select is(
  (select c -> 'mine' from jsonb_array_elements(
     public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 0 -> 'claims') c
   where (c ->> 'juz')::int = 2),
  'false'::jsonb, 'a member''s claim reads as mine = false, not null, to anon');

select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000b');
select lives_ok(
  format($$ select public.release_juz(%L) $$, pg_temp.v('bclaim')),
  'a member gives back their own juz');

select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000c');
select is((select count(*) from public.my_khatm_campaigns()), 0::bigint, 'an outsider has no campaigns');

-- ---- the creator runs it ----------------------------------------------------
select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000a');

select throws_ok(
  format($$ select public.remove_khatm(%L) $$, pg_temp.v('k1')),
  'someone has claimed a juz in this khatm, so it stays', 'a claimed khatm cannot be removed');
select lives_ok(format($$ select public.add_khatm(%L) $$, pg_temp.v('camp')), 'the creator adds a khatm');
select is(jsonb_array_length(public.khatm_campaign(pg_temp.v('code')) -> 'khatms'), 3, 'now there are three');
select lives_ok(format($$ select public.remove_khatm(%L) $$, pg_temp.v('k2')), 'an unclaimed khatm can be removed');
select lives_ok(
  format($$ select public.release_juz(%L) $$, pg_temp.v('guest')::jsonb ->> 'claim_id'),
  'the creator can free a guest''s juz');
select lives_ok(
  format($$ select public.set_khatm_campaign_closed(%L, true) $$, pg_temp.v('camp')),
  'the creator closes it');

select pg_temp.as_anon();
select throws_ok(
  format($$ select public.claim_juz(%L, 5, 'Zara') $$, pg_temp.v('k1')),
  'this khatm is closed', 'a closed khatm takes no claims');

select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000a');
select lives_ok(
  format($$ select public.set_khatm_campaign_closed(%L, false) $$, pg_temp.v('camp')),
  'and reopens it');

-- ---- a guest starts one (through the server action, as service_role) --------
select pg_temp.as_service();

select throws_ok(
  $$ select public.create_guest_khatm_campaign('For Grandad', null, null, 1, ' ', 'ip-1') $$,
  'add your name (up to 40 characters)', 'a guest start needs a nickname');

insert into pg_temp.kv
  select 'gstart', public.create_guest_khatm_campaign('For Grandad', null, null, 1, 'Yusuf', 'ip-1')::text;

select matches(pg_temp.v('gstart')::jsonb ->> 'code', '^[a-z0-9]{8}$', 'a guest start returns a code');
select isnt(pg_temp.v('gstart')::jsonb ->> 'token', null, 'and an owner token');

select pg_temp.as_anon();
insert into pg_temp.kv
  select 'gcamp', public.khatm_campaign(pg_temp.v('gstart')::jsonb ->> 'code') -> 'campaign' ->> 'id';

select is(public.khatm_campaign(pg_temp.v('gstart')::jsonb ->> 'code') -> 'campaign' ->> 'created_by_name',
  'Yusuf', 'the page names the guest by their nickname');
select throws_ok(
  format($$ select public.add_khatm(%L) $$, pg_temp.v('gcamp')),
  'khatm not found', 'without the owner token a guest campaign cannot be run');
select throws_ok(
  format($$ select public.add_khatm(%L, 'wrong') $$, pg_temp.v('gcamp')),
  'khatm not found', 'nor with a wrong one');
select lives_ok(
  format($$ select public.add_khatm(%L, %L) $$, pg_temp.v('gcamp'), pg_temp.v('gstart')::jsonb ->> 'token'),
  'the owner token runs it');

insert into pg_temp.kv
  select 'gclaim', public.claim_juz(
    (public.khatm_campaign(pg_temp.v('gstart')::jsonb ->> 'code') -> 'khatms' -> 0 ->> 'id')::uuid, 4, 'Zara') ->> 'claim_id';
select lives_ok(
  format($$ select public.release_juz(%L, null, %L) $$, pg_temp.v('gclaim'), pg_temp.v('gstart')::jsonb ->> 'token'),
  'a guest creator frees a juz with the owner token');

select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000b');
select throws_ok(
  format($$ select public.delete_khatm_campaign(%L) $$, pg_temp.v('gcamp')),
  'khatm not found', 'a member cannot delete a guest''s campaign');

select pg_temp.as_anon();
select is(
  (select count(*) from public.khatm_summaries(array[pg_temp.v('code'), pg_temp.v('gstart')::jsonb ->> 'code', 'nope0000'])),
  2::bigint, 'summaries return the codes that exist');

select pg_temp.as_service();
select lives_ok(
  $$ select public.create_guest_khatm_campaign('G' || n, null, null, 1, 'Yusuf', 'ip-1') from generate_series(1, 4) n $$,
  'five guest starts from one connection in a day are fine');
select throws_ok(
  $$ select public.create_guest_khatm_campaign('G6', null, null, 1, 'Yusuf', 'ip-1') $$,
  'you have started a lot of khatms today. Try again tomorrow',
  'the sixth from the same connection is refused');
select lives_ok(
  $$ select public.create_guest_khatm_campaign('Other', null, null, 1, 'Musa', 'ip-2') $$,
  'another connection is unaffected');

select pg_temp.as_anon();
select lives_ok(
  format($$ select public.delete_khatm_campaign(%L, %L) $$, pg_temp.v('gcamp'), pg_temp.v('gstart')::jsonb ->> 'token'),
  'the owner token deletes it');
select is(public.khatm_campaign(pg_temp.v('gstart')::jsonb ->> 'code'), null, 'and the guest''s link is gone');

-- ---- rate limits on claims and member starts ---------------------------------
select pg_temp.as_anon();

select lives_ok(
  format($$ select public.claim_juz(%L, n, 'Bot') from generate_series(1, 30) n $$,
    public.khatm_campaign(pg_temp.v('code')) -> 'khatms' -> 1 ->> 'id'),
  'thirty guest claims go through');
select throws_ok(
  format($$ select public.claim_juz(%L, 3, 'Bot') $$, pg_temp.v('k1')),
  'a lot of juz were just claimed here. Try again in a few minutes',
  'the thirty-first in ten minutes is refused');

select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000c');
select lives_ok(
  $$ select public.create_khatm_campaign('Ramadan ' || n, null, null, 1) from generate_series(1, 10) n $$,
  'ten campaigns in a day are fine');
select throws_ok(
  $$ select public.create_khatm_campaign('One more', null, null, 1) $$,
  'you have started a lot of khatms today. Try again tomorrow',
  'the eleventh is refused');

-- ---- deleting ---------------------------------------------------------------
select pg_temp.impersonate('cc000000-0000-0000-0000-00000000000a');
select lives_ok(format($$ select public.delete_khatm_campaign(%L) $$, pg_temp.v('camp')), 'the creator deletes it');
select is(public.khatm_campaign(pg_temp.v('code')), null, 'and the link is gone');

select pg_temp.reset_role();
select is(
  (select count(*) from public.khatm_claims cl
     left join public.khatms k on k.id = cl.khatm_id where k.id is null),
  0::bigint, 'no claims outlive their khatm');

select * from finish();
rollback;
