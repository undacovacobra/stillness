-- Apply on an isolated development database first. Do not run against production before the preview gate.
-- Retains existing marketing attribution, free-trial claims, and billing entitlement logic.
begin;

create table stillness_private.marketing_landings_v2 (
  visit_id uuid primary key,
  source text not null check (source in ('youtube','tiktok','pinterest','reddit','instagram','facebook','x','producthunt','stillness_sample','direct')),
  medium text not null default '' check (char_length(medium) <= 200 and medium !~ '[[:cntrl:]]'),
  campaign text not null default '' check (char_length(campaign) <= 200 and campaign !~ '[[:cntrl:]]'),
  content text not null default '' check (char_length(content) <= 200 and content !~ '[[:cntrl:]]'),
  landed_at timestamptz not null default now()
);
alter table stillness_private.marketing_landings_v2 enable row level security;
revoke all on table stillness_private.marketing_landings_v2 from public, anon, authenticated;
grant select, insert on table stillness_private.marketing_landings_v2 to service_role;
create index marketing_landings_v2_landed_idx on stillness_private.marketing_landings_v2 (landed_at);

alter table stillness_private.marketing_attribution
  drop constraint marketing_attribution_source_check,
  add constraint marketing_attribution_source_check check (source in ('youtube','tiktok','pinterest','reddit','instagram','facebook','x','producthunt','stillness_sample','direct')),
  add column medium text not null default '' check (char_length(medium) <= 200 and medium !~ '[[:cntrl:]]'),
  add column campaign text not null default '' check (char_length(campaign) <= 200 and campaign !~ '[[:cntrl:]]'),
  add column content text not null default '' check (char_length(content) <= 200 and content !~ '[[:cntrl:]]'),
  add column visit_id uuid unique references stillness_private.marketing_landings_v2(visit_id) on delete set null;

-- Null user ID records the anonymous landing only. The server derives a non-null
-- user ID from its existing verified account session, not from request input.
create function public.stillness_marketing_capture_v2(
  p_user_id uuid, p_visit_id uuid, p_source text, p_medium text, p_campaign text, p_content text
) returns boolean language plpgsql security invoker set search_path = '' as $function$
declare
  landing stillness_private.marketing_landings_v2%rowtype;
begin
  if p_visit_id is null or p_source is null or p_source not in ('youtube','tiktok','pinterest','reddit','instagram','facebook','x','producthunt','stillness_sample','direct')
    or p_medium is null or p_campaign is null or p_content is null
    or char_length(p_medium) > 200 or char_length(p_campaign) > 200 or char_length(p_content) > 200
    or (p_medium || p_campaign || p_content) ~ '[[:cntrl:]]' then
    raise exception 'Invalid marketing attribution' using errcode = '22023';
  end if;
  insert into stillness_private.marketing_landings_v2 (visit_id, source, medium, campaign, content)
    values (p_visit_id, p_source, p_medium, p_campaign, p_content)
    on conflict (visit_id) do nothing;
  if p_user_id is null then return true; end if;

  select * into landing from stillness_private.marketing_landings_v2 where visit_id = p_visit_id;
  if not found or landing.landed_at < now() - interval '30 days'
    or (landing.source, landing.medium, landing.campaign, landing.content)
       is distinct from (p_source, p_medium, p_campaign, p_content) then
    return false;
  end if;
  -- Credit a new member to their first eligible visit only. Existing attributed users
  -- and visits already linked to another member cannot be reassigned.
  insert into stillness_private.marketing_attribution (user_id, source, medium, campaign, content, visit_id)
    select m.user_id, landing.source, landing.medium, landing.campaign, landing.content, landing.visit_id
    from public.stillness_members m
    where m.user_id = p_user_id and m.subscription_id is null
      and m.created_at >= landing.landed_at - interval '5 minutes'
      and m.created_at >= now() - interval '30 days'
      and not exists (
        select 1 from stillness_private.free_trial_claims c
        where c.user_id = p_user_id and c.started_at < landing.landed_at
      )
    on conflict do nothing;
  return true;
end;
$function$;
revoke all on function public.stillness_marketing_capture_v2(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.stillness_marketing_capture_v2(uuid,uuid,text,text,text,text) to service_role;

-- Keep the old RPC/response for existing report readers. The new event breakdown
-- uses the actual free-trial claim, existing completion hook, and live paid milestone.
create function public.stillness_marketing_summary_v2()
returns table(source text, medium text, campaign text, content text, event text, event_count bigint)
language sql stable security invoker set search_path = '' as $function$
  with events as (
    select l.source, l.medium, l.campaign, l.content, 'landing'::text as event
    from stillness_private.marketing_landings_v2 l where l.landed_at >= now() - interval '7 days'
    union all
    select t.source, t.medium, t.campaign, t.content, 'attributed'
    from stillness_private.marketing_attribution t where t.attributed_at >= now() - interval '7 days'
    union all
    select t.source, t.medium, t.campaign, t.content, 'trial_start'
    from stillness_private.free_trial_claims c
    join stillness_private.marketing_attribution t using (user_id)
    left join stillness_private.marketing_landings_v2 l on l.visit_id = t.visit_id
    where c.started_at >= now() - interval '7 days' and c.started_at >= coalesce(l.landed_at, t.attributed_at)
    union all
    select t.source, t.medium, t.campaign, t.content, 'first_meditation'
    from stillness_private.marketing_attribution t where t.first_session_at >= now() - interval '7 days'
    union all
    select t.source, t.medium, t.campaign, t.content, 'paid_conversion'
    from stillness_private.marketing_attribution t where t.first_paid_at >= now() - interval '7 days'
  )
  select e.source, e.medium, e.campaign, e.content, e.event, count(*)
  from events e group by e.source, e.medium, e.campaign, e.content, e.event
  order by e.source, e.campaign, e.content, e.event;
$function$;
revoke all on function public.stillness_marketing_summary_v2() from public, anon, authenticated;
grant execute on function public.stillness_marketing_summary_v2() to service_role;

commit;
