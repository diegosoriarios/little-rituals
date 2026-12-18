-- Admin-assigned tasks may override consent limits (intensity cap / no-list).
-- Mark them so background consent invalidation does not wipe them out before
-- the partner can confirm/veto them.

alter table public.tasks
  add column if not exists admin_override boolean not null default false;

create or replace function public.invalidate_consent_tasks(p_couple_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap integer := public.member_intensity_cap(p_couple_id);
  v_count integer;
begin
  update public.tasks t
  set status = 'invalidated',
      invalidation_reason = 'consent',
      resolved_at = now(),
      resolved_by = null
  where t.couple_id = p_couple_id
    and t.status = 'pending'
    and not t.admin_override
    and (
      public.intensity_level(t.intensity) > v_cap
      or t.primary_act_tag in ('public', 'photos')
      or t.act_tags && array['public', 'photos']::text[]
      or exists (
        select 1
        from public.no_list_entries nle
        where nle.user_id in (
          select cm.user_id
          from public.couple_members cm
          where cm.couple_id = p_couple_id
            and cm.is_active
        )
          and (
            (
              nle.tag is not null
              and (nle.tag = t.primary_act_tag or nle.tag = any(t.act_tags))
            )
            or (
              nle.note is not null
              and nle.note <> ''
              and lower(t.text) like '%' || lower(trim(nle.note)) || '%'
            )
          )
      )
    );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.invalidate_consent_tasks(uuid) from public, anon, authenticated;
