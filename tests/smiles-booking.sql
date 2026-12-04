-- Test fixtures are rolled back. Do not run with an auto-commit SQL splitter.
begin;
do $$
declare i1 uuid; i2 uuid; p1 uuid; p2 uuid; s uuid; r jsonb; t timestamptz; n int;
begin
 insert into public.operator_identities(channel,external_user_id,display_name) values('telegram','smiles-test-'||gen_random_uuid(),'SMILES TEST') returning id into i1;
 insert into public.operator_identities(channel,external_user_id,display_name) values('telegram','smiles-test-'||gen_random_uuid(),'SMILES TEST') returning id into i2;
 -- Existing identity trigger provisions canonical players automatically.
 select id into p1 from public.platform_players where identity_id=i1;
 select id into p2 from public.platform_players where identity_id=i2;
 assert p1 is not null and p2 is not null,'Canonical player provisioning';
 t=date_trunc('hour',now())+interval '90 days';
 insert into public.smiles_studio_slots(studio,starts_at,ends_at,enabled) values('mediahub-primorskaya',t,t+interval '1 hour',true) returning id into s;
 r=public.smiles_book_studio(p1,s,'music');assert r->>'error'='black_card_required','No-card booking must fail';
 insert into public.triznes_membership_cards(tier,serial_no,card_code,identity_id,owner_name,expires_at)
 values('black',2147483601,'SMILES-TEST-'||i1,i1,'TEST',now()+interval '100 days'),('black',2147483602,'SMILES-TEST-'||i2,i2,'TEST',now()+interval '100 days');
 r=public.smiles_book_studio(p1,s,'music');assert r->>'ok'='true','First booking must succeed';
 r=public.smiles_book_studio(p1,s,'music');assert r->>'already_booked'='true','Duplicate request must be idempotent';
 r=public.smiles_book_studio(p2,s,'music');assert r->>'error'='slot_taken','Other player cannot take booked slot';
 update public.smiles_studio_bookings set status='cancelled',cancelled_at=now() where slot_id=s and player_id=p1;
 r=public.smiles_book_studio(p2,s,'stream');assert r->>'ok'='true','Cancelled slot must reopen';
 update public.triznes_membership_cards set expires_at=now()-interval '1 day' where identity_id=i2;
 r=public.smiles_book_studio(p2,s,'stream');assert r->>'error'='black_card_required','Expired card must fail';
 r=public.smiles_book_studio(p1,s,'invalid');assert r->>'error'='invalid_purpose','Invalid purpose must fail';
 insert into public.smiles_trial_access(player_id) values(p1);select expires_at into t from public.smiles_trial_access where player_id=p1;
 insert into public.smiles_trial_access(player_id) values(p1) on conflict(player_id) do nothing;
 assert (select expires_at=t from public.smiles_trial_access where player_id=p1),'Trial must not renew';
 assert not has_table_privilege('anon','public.smiles_studio_bookings','SELECT'),'Anonymous access must be denied';
 assert not has_table_privilege('authenticated','public.smiles_studio_bookings','UPDATE'),'Direct client writes must be denied';
 assert not has_function_privilege('anon','public.smiles_book_studio(uuid,uuid,text)','EXECUTE'),'Client RPC access must be denied';
end $$;
rollback;
