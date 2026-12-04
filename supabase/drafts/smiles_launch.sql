-- Additive SMILES launch services. Existing accounts, cards and sessions remain canonical.
begin;
create table public.smiles_trial_access (
 player_id uuid primary key references public.platform_players(id) on delete restrict,
 started_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '7 days'),
 check(expires_at = started_at + interval '7 days')
);
create table public.smiles_studio_slots (
 id uuid primary key default gen_random_uuid(),
 studio text not null check(studio='mediahub-primorskaya'),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 enabled boolean not null default false,
 unique(studio,starts_at),
 check(extract(minute from starts_at at time zone 'Europe/Moscow')=0),
 check(extract(second from starts_at)=0),
 check(ends_at=starts_at+interval '1 hour')
);
create table public.smiles_studio_bookings (
 id uuid primary key default gen_random_uuid(),
 slot_id uuid not null references public.smiles_studio_slots(id) on delete restrict,
 player_id uuid not null references public.platform_players(id) on delete restrict,
 purpose text not null check(purpose in ('podcast','music','stream')),
 status text not null default 'confirmed' check(status in ('confirmed','cancelled')),
 created_at timestamptz not null default now(),
 cancelled_at timestamptz
);
create unique index smiles_one_booking_per_slot on public.smiles_studio_bookings(slot_id) where status='confirmed';
create index smiles_booking_owner on public.smiles_studio_bookings(player_id,created_at desc);
alter table public.smiles_trial_access enable row level security;
alter table public.smiles_studio_slots enable row level security;
alter table public.smiles_studio_bookings enable row level security;
revoke all on public.smiles_trial_access,public.smiles_studio_slots,public.smiles_studio_bookings from public,anon,authenticated;
grant select,insert,update on public.smiles_trial_access,public.smiles_studio_slots,public.smiles_studio_bookings to service_role;
-- Only the authenticated Edge gateway calls this service-only, invoker-rights function.
create function public.smiles_book_studio(p_player_id uuid,p_slot_id uuid,p_purpose text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_slot public.smiles_studio_slots; v_booking public.smiles_studio_bookings; v_identity uuid;
begin
 if p_purpose is null or p_purpose not in ('podcast','music','stream') then return jsonb_build_object('ok',false,'error','invalid_purpose'); end if;
 select * into v_slot from public.smiles_studio_slots where id=p_slot_id for update;
 if not found or not v_slot.enabled or v_slot.starts_at<=now() then return jsonb_build_object('ok',false,'error','slot_unavailable'); end if;
 select identity_id into v_identity from public.platform_players where id=p_player_id;
 if not exists(select 1 from public.triznes_membership_cards where identity_id=v_identity and tier='black' and status='active' and issued_at<=now() and (expires_at is null or expires_at>=v_slot.ends_at)) then
  return jsonb_build_object('ok',false,'error','black_card_required');
 end if;
 select * into v_booking from public.smiles_studio_bookings where slot_id=p_slot_id and status='confirmed';
 if found then
  if v_booking.player_id=p_player_id then return jsonb_build_object('ok',true,'booking_id',v_booking.id,'already_booked',true); end if;
  return jsonb_build_object('ok',false,'error','slot_taken');
 end if;
 insert into public.smiles_studio_bookings(slot_id,player_id,purpose) values(p_slot_id,p_player_id,p_purpose) returning * into v_booking;
 return jsonb_build_object('ok',true,'booking_id',v_booking.id);
end $$;
revoke all on function public.smiles_book_studio(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.smiles_book_studio(uuid,uuid,text) to service_role;
commit;
