-- Integration suite: temporary fixtures, real roles and RLS. ALL changes roll back.
begin;
create temporary table test_results (name text, passed boolean);
grant all on test_results to authenticated, anon;
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'TEST FAILED: %', label; end if; insert into test_results values(label,true); end $$;
create function pg_temp.expect_failure(command jsonb, message text, slug text default 'qa-navalha') returns void language plpgsql as $$
begin
  begin perform public.app_command(slug, command);
  exception when others then
    if position(message in sqlerrm) > 0 then insert into test_results values(message,true); return; end if;
    raise exception 'Unexpected error: % (wanted %)',sqlerrm,message;
  end;
  raise exception 'Command should have failed: %',message;
end $$;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('f0000000-0000-4000-8000-000000000001','qa-owner@example.invalid',now(),'{"name":"QA owner"}'),
 ('f0000000-0000-4000-8000-000000000002','qa-barber@example.invalid',now(),'{"name":"QA barber"}'),
 ('f0000000-0000-4000-8000-000000000003','qa-client@example.invalid',now(),'{"name":"QA client", "role":"owner"}'),
 ('f0000000-0000-4000-8000-000000000004','qa-other@example.invalid',now(),'{"name":"QA other"}');
insert into public.shops(id,slug,name,days) values
 ('f1000000-0000-4000-8000-000000000001','qa-navalha','QA Barber Shop','{0,1,2,3,4,5,6}'),
 ('f1000000-0000-4000-8000-000000000002','qa-other','Other Shop','{0,1,2,3,4,5,6}');
insert into public.barbers(id,"shopId",name) values
 ('f2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','QA Barber'),
 ('f2000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000001','Other Barber'),
 ('f2000000-0000-4000-8000-000000000003','f1000000-0000-4000-8000-000000000002','Other Tenant Barber');
insert into public.memberships("shopId",email,name,role,"barberId") values
 ('f1000000-0000-4000-8000-000000000001','qa-owner@example.invalid','QA Owner','owner',null),
 ('f1000000-0000-4000-8000-000000000001','qa-barber@example.invalid','QA Barber','barber','f2000000-0000-4000-8000-000000000001');
insert into public.services(id,"shopId",name,duration,price) values
 ('f3000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','Corte QA',30,4500),
 ('f3000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000002','Corte outro',30,4500);
create temporary table test_commands (name text, value jsonb);
grant select,update on test_commands to authenticated;
insert into test_commands values ('book',jsonb_build_object('type','book','appointment',jsonb_build_object(
 'id','f4000000-0000-4000-8000-000000000001','shopId','f1000000-0000-4000-8000-000000000001',
 'barberId','f2000000-0000-4000-8000-000000000001','serviceId','f3000000-0000-4000-8000-000000000001',
 'customer','Cliente QA','phone','11999999999','date',((now() at time zone 'America/Sao_Paulo')::date + 2),'start',540,'end',570,'price',1,'note','')));

set local role authenticated;
select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000003',true);
select pg_temp.assert_true(public.app_snapshot('qa-navalha')->'identity'->>'role' = 'client','User metadata cannot elevate role');
select public.app_command('qa-navalha', value) from test_commands where name = 'book';
select public.app_command('qa-navalha', value) from test_commands where name = 'book';
select pg_temp.assert_true((select count(*) = 1 from public.appointments),'Booking retry is idempotent');
select pg_temp.assert_true((select price = 4500 and "clientId" = auth.uid() from public.appointments limit 1),'Price and customer identity are server controlled');
select public.app_command('qa-navalha',jsonb_set(jsonb_set(jsonb_set(value,'{type}','"reschedule"'),'{appointment,start}','600'),'{appointment,end}','630')) from test_commands;
select pg_temp.assert_true((select start=600 and "clientId"=auth.uid() from public.appointments limit 1),'Client rescheduling preserves identity');
select public.app_command('qa-navalha',jsonb_set(value,'{type}','"reschedule"')) from test_commands;
select pg_temp.assert_true((select count(*)=1 and min(start)=540 from public.appointments),'Rescheduling changes existing booking without duplication');
select pg_temp.expect_failure(jsonb_set(value,'{appointment,id}','"f4000000-0000-4000-8000-000000000002"'),'ocupado') from test_commands;
select pg_temp.expect_failure(jsonb_set(jsonb_set(value,'{appointment,id}','"f4000000-0000-4000-8000-000000000002"'),'{appointment,barberId}','"f2000000-0000-4000-8000-000000000003"'),'profissional disponível') from test_commands;
select pg_temp.expect_failure(jsonb_set(jsonb_set(value,'{appointment,id}','"f4000000-0000-4000-8000-000000000002"'),'{appointment,serviceId}','"f3000000-0000-4000-8000-000000000002"'),'serviço disponível') from test_commands;
select pg_temp.expect_failure(jsonb_set(jsonb_set(jsonb_set(value,'{appointment,id}','"f4000000-0000-4000-8000-000000000002"'),'{appointment,start}','525'),'{appointment,end}','555'),'fora do expediente') from test_commands;
select pg_temp.expect_failure(jsonb_set(jsonb_set(value,'{appointment,id}','"f4000000-0000-4000-8000-000000000002"'),'{appointment,end}','600'),'duração do serviço') from test_commands;
select pg_temp.expect_failure('{"type":"cash","value":{}}','apenas para o proprietário');
select pg_temp.expect_failure('{"type":"status","id":"f4000000-0000-4000-8000-000000000001","status":"completed"}','não pode alterar');
select pg_temp.assert_true((select count(*) = 0 from public.memberships),'RLS hides memberships from clients');
select pg_temp.assert_true((select count(*) = 0 from public.cash_entries),'RLS hides cash from clients');
do $$ begin
  begin update public.appointments set price = 1; raise exception 'Direct write unexpectedly allowed';
  exception when insufficient_privilege then insert into test_results values('Direct writes blocked',true); end;
end $$;

select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000004',true);
select pg_temp.assert_true((select count(*) = 0 from public.appointments),'RLS hides other clients appointments');
select pg_temp.assert_true(public.app_snapshot('qa-navalha')->'appointments'->0->>'customer' = 'Horário ocupado','Public occupancy hides customer names');
select pg_temp.assert_true(public.app_snapshot('qa-navalha')->'appointments'->0->>'phone' = '','Public occupancy hides phone numbers');
select pg_temp.expect_failure('{"type":"status","id":"f4000000-0000-4000-8000-000000000001","status":"cancelled"}','não pode alterar');
select pg_temp.expect_failure(jsonb_set(value,'{type}','"reschedule"'),'não pode alterar') from test_commands;

select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000002',true);
select pg_temp.assert_true(public.app_snapshot('qa-navalha')->'identity'->>'role' = 'barber','Barber identity resolved from membership');
select pg_temp.expect_failure(jsonb_build_object('type','availability','value',jsonb_build_object('id',gen_random_uuid(),'barberId','f2000000-0000-4000-8000-000000000002','date',(now() at time zone 'America/Sao_Paulo')::date+2,'start',540,'end',1140)),'própria agenda');
select pg_temp.expect_failure(jsonb_build_object('type','availability','value',jsonb_build_object('id',gen_random_uuid(),'barberId','f2000000-0000-4000-8000-000000000001','date',(now() at time zone 'America/Sao_Paulo')::date+2,'start',700,'end',600)),'término precisa');
select pg_temp.expect_failure(jsonb_build_object('type','availability','value',jsonb_build_object('id',gen_random_uuid(),'barberId','f2000000-0000-4000-8000-000000000001','date',(now() at time zone 'America/Sao_Paulo')::date+2,'start',500,'end',1140)),'dentro do expediente');
select pg_temp.expect_failure(jsonb_build_object('type','availability','value',jsonb_build_object('id',gen_random_uuid(),'barberId','f2000000-0000-4000-8000-000000000001','date',(now() at time zone 'America/Sao_Paulo')::date+2,'start',540,'end',1140,'closed',true)),'Já existem agendamentos');
select pg_temp.expect_failure(jsonb_build_object('type','availability','value',jsonb_build_object('id',gen_random_uuid(),'barberId','f2000000-0000-4000-8000-000000000001','date',(now() at time zone 'America/Sao_Paulo')::date+2,'start',540,'end',1140,'breakStart',720,'breakEnd',660)),'fim da pausa');
select pg_temp.expect_failure('{"type":"shop","value":{}}','apenas para o proprietário');

select set_config('request.jwt.claim.sub','f0000000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true(public.app_snapshot('qa-navalha')->'identity'->>'role' = 'owner','Owner identity');
select pg_temp.assert_true(public.app_snapshot('qa-other')->'identity'->>'role' = 'client','Owner privilege does not cross tenants');
select pg_temp.expect_failure('{"type":"shop","value":{}}','apenas para o proprietário','qa-other');
select pg_temp.expect_failure('{"type":"status","id":"f4000000-0000-4000-8000-000000000001","status":"completed"}','Aguarde');
select pg_temp.expect_failure('{"type":"shop","value":{"name":"QA Shop","open":600,"close":1140,"days":[0,1,2,3,4,5,6]}}','reservas fora');
select public.app_command('qa-navalha',jsonb_build_object('type','availability','value',jsonb_build_object('id',gen_random_uuid(),'barberId','f2000000-0000-4000-8000-000000000001','date',(now() at time zone 'America/Sao_Paulo')::date+2,'start',540,'end',1140,'breakStart',720,'breakEnd',780)));
select pg_temp.expect_failure(jsonb_set(jsonb_set(jsonb_set(value,'{appointment,id}','"f4000000-0000-4000-8000-000000000002"'),'{appointment,start}','720'),'{appointment,end}','750'),'pausa neste horário') from test_commands;

-- A historical fixture tests completion without changing the server clock.
reset role;
insert into public.appointments(id,"shopId","barberId","serviceId",customer,phone,date,start,"end",price) values
 ('f4000000-0000-4000-8000-000000000009','f1000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000001','f3000000-0000-4000-8000-000000000001','Cliente histórico','11999999999',(now() at time zone 'America/Sao_Paulo')::date-1,540,570,4500);
do $$ begin
  begin insert into public.appointments("shopId","barberId","serviceId",customer,phone,date,start,"end",price)
    select "shopId","barberId","serviceId",customer,phone,date,start,"end",price from public.appointments where id='f4000000-0000-4000-8000-000000000009';
    raise exception 'Exclusion missing';
  exception when exclusion_violation then insert into test_results values('Database exclusion constraint blocks overlaps',true); end;
end $$;
set local role authenticated;
select public.app_command('qa-navalha','{"type":"status","id":"f4000000-0000-4000-8000-000000000009","status":"completed"}');
select public.app_command('qa-navalha','{"type":"status","id":"f4000000-0000-4000-8000-000000000009","status":"completed"}');
select pg_temp.assert_true((select count(*)=1 from public.cash_entries),'Completion creates exactly one cash entry');
select pg_temp.assert_true((select amount=4500 from public.cash_entries limit 1),'Completion preserves booked price');

set local role anon;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.assert_true(public.app_snapshot('qa-navalha')->'identity'->>'role'='client','Anonymous catalog access');
do $$ begin
  begin perform public.app_command('qa-navalha','{"type":"cash"}'); raise exception 'Anonymous write allowed';
  exception when insufficient_privilege then insert into test_results values('Anonymous writes blocked',true); end;
end $$;
reset role;
select jsonb_build_object('passed',count(*),'failed',0,'checks',jsonb_agg(name)) as test_report from test_results;
rollback;
