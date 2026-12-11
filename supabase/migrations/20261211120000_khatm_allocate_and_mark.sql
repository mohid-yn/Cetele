-- ============================================================================
-- 0050 · Shared khatms: allocate a juz to someone else, mark anyone's read (D93)
-- ----------------------------------------------------------------------------
-- Owner, 2026-12-11: anyone with a khatm's link may
--   1. ALLOCATE an open juz to a typed name (a parent, a friend with no phone),
--   2. mark ANY juz read or unread, not only their own.
--
-- An allocation is a claim in the guest shape (0048): a name and the hash of a
-- fresh token, no account. It never lands on anyone's account, Today card or
-- unread count. The token goes back to whoever allocated it, so that browser
-- can take it back (release_juz, unchanged); the creator can still free it.
--
-- Allocations count toward the same per-campaign limit as guest claims (30
-- account-less claims in 10 minutes), whoever makes them, so a member cannot
-- use allocation to flood a khatm either.
--
-- set_juz_read drops its holder check. Claim ids are already on the page for
-- anyone holding the link, so "anyone with the id" is "anyone with the link",
-- which is the rule the owner chose. The token argument stays, ignored, so the
-- signature (and every caller) is unchanged.
-- ============================================================================

create or replace function public.allocate_juz(
  p_khatm uuid,
  p_juz integer,
  p_name text
) returns jsonb
  language plpgsql security definer volatile set search_path = '' as $$
declare
  v_campaign public.khatm_campaigns%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_token text;
  v_claim uuid;
begin
  if p_juz is null or p_juz not between 1 and 30 then
    raise exception 'there are 30 juz';
  end if;
  if char_length(v_name) not between 1 and 40 then
    raise exception 'add their name (up to 40 characters)';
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

  if v_claim is null then
    raise exception 'someone has just taken that juz';
  end if;

  return jsonb_build_object('claim_id', v_claim, 'token', v_token);
end;
$$;

revoke all on function public.allocate_juz(uuid, integer, text) from public;
grant execute on function public.allocate_juz(uuid, integer, text) to anon, authenticated;

create or replace function public.set_juz_read(
  p_claim uuid,
  p_read boolean,
  p_token text default null
) returns void
  language plpgsql security definer volatile set search_path = '' as $$
begin
  update public.khatm_claims
     set read_at = case when p_read then coalesce(read_at, now()) else null end
   where id = p_claim;
  if not found then
    raise exception 'claim not found';
  end if;
end;
$$;

revoke all on function public.set_juz_read(uuid, boolean, text) from public;
grant execute on function public.set_juz_read(uuid, boolean, text) to anon, authenticated;
