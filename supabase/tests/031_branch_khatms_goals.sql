-- ============================================================================
-- Logic + grants test suite: 0049 (khatms and dhikr goals on a branch, D91)
-- ----------------------------------------------------------------------------
-- Pins: only a branch's admins (organisers count) post to it; any of them runs
-- what is posted, not only its starter; members of circles at or under the
-- branch see it, others do not (but the code still opens it); a goal counts
-- per person, needs an account to add to, bounds each batch, and closes itself
-- at the target; the goal tables are closed to every client role.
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
create function pg_temp.reset_role() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', null, true);
end;
$$;

create table pg_temp.kv (k text primary key, v text);
grant all on pg_temp.kv to public;
create function pg_temp.v(key text) returns text language sql as $$
  select v from pg_temp.kv where k = key;
$$;
grant execute on function pg_temp.v(text) to public;

-- O organiser · S admin of Melbourne · T admin of Melbourne too · M member of
-- a circle in South East (under Melbourne) · Q member of a Queensland circle.
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('cf000000-0000-0000-0000-00000000000f', 'o@bg.test', '{"name":"O"}', 'authenticated', 'authenticated'),
  ('cf000000-0000-0000-0000-000000000005', 's@bg.test', '{"name":"S"}', 'authenticated', 'authenticated'),
  ('cf000000-0000-0000-0000-000000000006', 't@bg.test', '{"name":"T"}', 'authenticated', 'authenticated'),
  ('cf000000-0000-0000-0000-00000000000a', 'm@bg.test', '{"name":"M"}', 'authenticated', 'authenticated'),
  ('cf000000-0000-0000-0000-00000000000c', 'q@bg.test', '{"name":"Q"}', 'authenticated', 'authenticated');
update public.profiles set is_super_admin = true
 where id = 'cf000000-0000-0000-0000-00000000000f';

insert into public.branches (id, parent_id, name) values
  ('cf000000-0000-0000-0000-000000000100', null, 'BG Nexus'),
  ('cf000000-0000-0000-0000-000000000102', 'cf000000-0000-0000-0000-000000000100', 'Melbourne'),
  ('cf000000-0000-0000-0000-000000000103', 'cf000000-0000-0000-0000-000000000102', 'South East'),
  ('cf000000-0000-0000-0000-000000000105', 'cf000000-0000-0000-0000-000000000100', 'Queensland');
insert into public.branch_stewards (branch_id, user_id) values
  ('cf000000-0000-0000-0000-000000000102', 'cf000000-0000-0000-0000-000000000005'),
  ('cf000000-0000-0000-0000-000000000102', 'cf000000-0000-0000-0000-000000000006');
insert into public.groups (id, name, created_by, branch_id) values
  ('cf000000-0000-0000-0000-000000000200', 'BG SE circle', 'cf000000-0000-0000-0000-00000000000a', 'cf000000-0000-0000-0000-000000000103'),
  ('cf000000-0000-0000-0000-000000000202', 'BG QLD circle', 'cf000000-0000-0000-0000-00000000000c', 'cf000000-0000-0000-0000-000000000105');
insert into public.memberships (user_id, group_id, role) values
  ('cf000000-0000-0000-0000-00000000000a', 'cf000000-0000-0000-0000-000000000200', 'owner'),
  ('cf000000-0000-0000-0000-00000000000c', 'cf000000-0000-0000-0000-000000000202', 'owner');

-- ---- grants ----------------------------------------------------------------
select is(has_table_privilege('anon', 'public.branch_goals', 'select'), false, 'anon cannot select goals');
select is(has_table_privilege('authenticated', 'public.branch_goals', 'select'), false, 'members cannot select goals');
select is(has_table_privilege('authenticated', 'public.branch_goal_tallies', 'insert'), false, 'members cannot write tallies');
select is(has_function_privilege('anon', 'public.add_to_branch_goal(uuid, integer)', 'execute'), false, 'anon cannot add to a goal');
select is(has_function_privilege('anon', 'public.create_branch_goal(uuid, text, text, bigint, date)', 'execute'), false, 'anon cannot post a goal');
select is(has_function_privilege('anon', 'public.create_branch_khatm_campaign(uuid, text, text, date, integer)', 'execute'), false, 'anon cannot post a branch khatm');
select is(has_function_privilege('anon', 'public.branch_goal(text)', 'execute'), true, 'anon can read a goal by code');
select is(has_function_privilege('anon', 'public.branch_items_for_me()', 'execute'), false, 'anon has no reach');

-- ---- posting: the branch's admins and organisers only ----------------------
select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.create_branch_goal('cf000000-0000-0000-0000-000000000102', 'Salawat', null, 1000, null) $$,
  'only an admin of this branch can post to it', 'a member cannot post a goal to the branch');
select throws_ok(
  $$ select public.create_branch_khatm_campaign('cf000000-0000-0000-0000-000000000102', 'For the ummah', null, null, 1) $$,
  'only an admin of this branch can post to it', 'nor a khatm');

select pg_temp.impersonate('cf000000-0000-0000-0000-000000000005');
insert into pg_temp.kv values ('goal',
  public.create_branch_goal('cf000000-0000-0000-0000-000000000102', '  Salawat  ', 'On the Prophet', 10, null));
insert into pg_temp.kv values ('khatm',
  public.create_branch_khatm_campaign('cf000000-0000-0000-0000-000000000102', 'For the ummah', null, null, 2));
select throws_ok(
  $$ select public.create_branch_goal('cf000000-0000-0000-0000-000000000105', 'Salawat', null, 10, null) $$,
  'only an admin of this branch can post to it', 'an admin cannot post to a branch they do not run');
select throws_ok(
  $$ select public.create_branch_goal('cf000000-0000-0000-0000-000000000102', 'Salawat', null, 0, null) $$,
  'set a target between 1 and 100,000,000', 'a target must be positive');
select throws_ok(
  $$ select public.create_branch_goal('cf000000-0000-0000-0000-000000000102', 'Salawat', null, 10, current_date - 1) $$,
  'the target date has already passed', 'no deadline in the past');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000f');
select lives_ok(
  $$ select public.create_branch_goal('cf000000-0000-0000-0000-000000000105', 'Istighfar', null, 100, null) $$,
  'an organiser posts to any branch');

select pg_temp.reset_role();
select is((select title from public.branch_goals where code = pg_temp.v('goal')), 'Salawat', 'the title is trimmed');
select is((select b.name from public.khatm_campaigns c join public.branches b on b.id = c.branch_id
            where c.code = pg_temp.v('khatm')), 'Melbourne', 'the khatm is on the branch');
select is((select count(*) from public.khatms k join public.khatm_campaigns c on c.id = k.campaign_id
            where c.code = pg_temp.v('khatm')), 2::bigint, 'with its khatms');

-- ---- reach: circles at or under the branch ---------------------------------
select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000a');
select set_eq(
  $$ select kind || ':' || code from public.branch_items_for_me() $$,
  $$ values ('goal:' || pg_temp.v('goal')), ('khatm:' || pg_temp.v('khatm')) $$,
  'a member under Melbourne sees its goal and khatm');
select is((select branch_name from public.branch_items_for_me() where kind = 'goal'), 'Melbourne', 'named by branch');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000c');
select is((select count(*) from public.branch_items_for_me() where code in (pg_temp.v('goal'), pg_temp.v('khatm'))),
  0::bigint, 'a Queensland member does not');
select is((public.branch_goal(pg_temp.v('goal')) ->> 'title'), 'Salawat', 'but the link still opens it');

-- ---- counting --------------------------------------------------------------
select pg_temp.as_anon();
select is((public.branch_goal(pg_temp.v('goal')) ->> 'signed_in')::boolean, false, 'anon reads it signed out');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000a');
insert into pg_temp.kv values ('goal_id', (public.branch_goal(pg_temp.v('goal')) ->> 'id'));
select throws_ok(
  $$ select public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 0) $$,
  'add between 1 and 1000 at a time', 'a batch is at least one');
select throws_ok(
  $$ select public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 1001) $$,
  'add between 1 and 1000 at a time', 'and at most 1000');
select is((public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 3) ->> 'mine')::bigint, 3::bigint, 'taps count');
select is((public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 2) ->> 'mine')::bigint, 5::bigint, 'and accumulate per person');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000c');
select is((public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 4) ->> 'total')::bigint, 9::bigint,
  'anyone with an account and the link adds to the total');
select is((public.branch_goal(pg_temp.v('goal')) ->> 'people')::bigint, 2::bigint, 'two people have taken part');
select is((public.branch_goal(pg_temp.v('goal')) ->> 'mine')::bigint, 4::bigint, 'and each sees their own part');

select is((public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 5) ->> 'closed')::boolean, true,
  'the batch that crosses the target closes the goal');
select is((public.branch_goal(pg_temp.v('goal')) ->> 'total')::bigint, 14::bigint, 'and counts in full');
select throws_ok(
  $$ select public.add_to_branch_goal(pg_temp.v('goal_id')::uuid, 1) $$,
  'this goal is closed', 'a closed goal takes no more');

-- ---- running: every admin of the branch, nobody else ------------------------
select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.set_branch_goal_closed(pg_temp.v('goal_id')::uuid, false) $$,
  'goal not found', 'a member cannot reopen it');
select is((public.khatm_campaign(pg_temp.v('khatm')) -> 'campaign' ->> 'is_owner')::boolean, false,
  'a member does not run the branch khatm');
insert into pg_temp.kv values ('campaign_id', (public.khatm_campaign(pg_temp.v('khatm')) -> 'campaign' ->> 'id'));
select throws_ok(
  $$ select public.set_khatm_campaign_closed(pg_temp.v('campaign_id')::uuid, true, null) $$,
  'khatm not found', 'nor close it');

-- T did not start either, but runs Melbourne.
select pg_temp.impersonate('cf000000-0000-0000-0000-000000000006');
select lives_ok(
  $$ select public.set_branch_goal_closed(pg_temp.v('goal_id')::uuid, false) $$,
  'another admin of the branch reopens the goal');
select is((public.khatm_campaign(pg_temp.v('khatm')) -> 'campaign' ->> 'is_owner')::boolean, true,
  'and runs the khatm');
select is((public.khatm_campaign(pg_temp.v('khatm')) -> 'campaign' ->> 'branch_name'), 'Melbourne',
  'the khatm page names its branch');
select lives_ok(
  $$ select public.set_khatm_campaign_closed(pg_temp.v('campaign_id')::uuid, true, null) $$,
  'and can close it');
select is((select count(*) from public.branch_shared_items('cf000000-0000-0000-0000-000000000102')),
  2::bigint, 'the branch page lists both');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000a');
select is((select count(*) from public.branch_items_for_me() where kind = 'khatm' and code = pg_temp.v('khatm')),
  0::bigint, 'a closed khatm leaves Today');
select throws_ok(
  $$ select * from public.branch_shared_items('cf000000-0000-0000-0000-000000000102') $$,
  'branch not found', 'a member cannot list a branch''s items');

select pg_temp.impersonate('cf000000-0000-0000-0000-000000000005');
select lives_ok($$ select public.delete_branch_goal(pg_temp.v('goal_id')::uuid) $$, 'an admin deletes the goal');
select pg_temp.reset_role();
select is((select count(*) from public.branch_goal_tallies where goal_id = pg_temp.v('goal_id')::uuid),
  0::bigint, 'its tallies go with it');

-- ---- placing circles in no branch (D92): organisers only -------------------
select pg_temp.reset_role();
insert into public.groups (id, name, created_by) values
  ('cf000000-0000-0000-0000-000000000209', 'BG loose circle', 'cf000000-0000-0000-0000-00000000000a');
insert into public.memberships (user_id, group_id, role) values
  ('cf000000-0000-0000-0000-00000000000a', 'cf000000-0000-0000-0000-000000000209', 'owner');
insert into public.branch_requests (group_id, branch_id, requested_by) values
  ('cf000000-0000-0000-0000-000000000209', 'cf000000-0000-0000-0000-000000000105', 'cf000000-0000-0000-0000-00000000000a');

select is(has_function_privilege('anon', 'public.place_circle(uuid, uuid)', 'execute'), false, 'anon cannot place a circle');
select is(has_function_privilege('anon', 'public.unplaced_circles()', 'execute'), false, 'anon cannot list loose circles');

select pg_temp.impersonate('cf000000-0000-0000-0000-000000000005');
select throws_ok($$ select * from public.unplaced_circles() $$,
  'only organisers can see circles outside every branch', 'a branch admin cannot list loose circles');
select throws_ok(
  $$ select public.place_circle('cf000000-0000-0000-0000-000000000209', 'cf000000-0000-0000-0000-000000000102') $$,
  'only organisers can place a circle', 'a branch admin cannot place one');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.place_circle('cf000000-0000-0000-0000-000000000209', 'cf000000-0000-0000-0000-000000000102') $$,
  'only organisers can place a circle', 'the circle''s own owner cannot skip the request');

select pg_temp.impersonate('cf000000-0000-0000-0000-00000000000f');
select is(
  (select requested_branch_name from public.unplaced_circles() where group_id = 'cf000000-0000-0000-0000-000000000209'),
  'Queensland', 'the list shows where a circle asked to go');
select is(
  (select members from public.unplaced_circles() where group_id = 'cf000000-0000-0000-0000-000000000209'),
  1, 'and its size');
select is(
  (select count(*) from public.unplaced_circles() where group_id = 'cf000000-0000-0000-0000-000000000200'),
  0::bigint, 'circles already in a branch are not listed');
select throws_ok(
  $$ select public.place_circle('cf000000-0000-0000-0000-000000000200', 'cf000000-0000-0000-0000-000000000102') $$,
  'that circle is already in a branch; move it from there', 'place does not move a placed circle');
select lives_ok(
  $$ select public.place_circle('cf000000-0000-0000-0000-000000000209', 'cf000000-0000-0000-0000-000000000102') $$,
  'an organiser places a loose circle');
select pg_temp.reset_role();
select is((select branch_id from public.groups where id = 'cf000000-0000-0000-0000-000000000209'),
  'cf000000-0000-0000-0000-000000000102'::uuid, 'it is now in the branch');
select is((select count(*) from public.branch_requests where group_id = 'cf000000-0000-0000-0000-000000000209'),
  0::bigint, 'its open request is cleared');
select is((select count(*) from public.audit_log where action = 'place_circle' and group_id = 'cf000000-0000-0000-0000-000000000209'),
  1::bigint, 'the placing is audited');

select * from finish();
rollback;
