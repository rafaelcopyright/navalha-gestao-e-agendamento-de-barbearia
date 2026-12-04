create or replace function private.command(p_slug text, p_command jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.shops; ident jsonb; cmd text := p_command->>'type'; v jsonb;
  a public.appointments; svc public.services; av public.availability;
  actor_role text; actor_barber uuid; actor_id uuid := auth.uid();
  bid uuid; rid uuid; day date; st integer; en integer; bs integer; be integer; closed boolean;
  local_now timestamp; owner boolean; email_value text;
begin
  if actor_id is null then raise exception 'Entre na sua conta para continuar.'; end if;
  -- This lock serializes booking, availability and opening-hours changes together.
  select * into s from public.shops where slug = p_slug for update;
  if s.id is null then raise exception 'Barbearia não encontrada.'; end if;
  ident := private.identity(s.id); actor_role := ident->>'role'; actor_barber := (ident->>'barberId')::uuid; owner := actor_role = 'owner';
  local_now := now() at time zone s.timezone;
  if cmd in ('shop','service','barber','cash') and not owner then raise exception 'Esta ação está disponível apenas para o proprietário.'; end if;
  if cmd in ('book','reschedule') then
    v := p_command->'appointment'; rid := (v->>'id')::uuid; bid := (v->>'barberId')::uuid;
    if (v->>'shopId')::uuid is distinct from s.id then raise exception 'Barbearia inválida.'; end if;
    if actor_role = 'barber' and actor_barber is distinct from bid then raise exception 'Você só pode alterar sua própria agenda.'; end if;
    select * into a from public.appointments where id = rid;
    if cmd = 'reschedule' then
      if a.id is null or a."shopId" <> s.id or not (owner or coalesce(actor_barber = a."barberId",false) or coalesce(a."clientId" = actor_id,false)) then raise exception 'Você não pode alterar este agendamento.'; end if;
      if a.status <> 'confirmed' then raise exception 'Este agendamento já foi finalizado.'; end if;
    elsif a.id is not null then
      if a."shopId" = s.id and (owner or actor_barber = a."barberId" or a."clientId" = actor_id) then return; end if;
      raise exception 'Identificador de reserva inválido.';
    end if;
    if not exists (select 1 from public.barbers where id = bid and "shopId" = s.id and active) then raise exception 'Escolha um profissional disponível.'; end if;
    select * into svc from public.services where id = (v->>'serviceId')::uuid and "shopId" = s.id and active;
    if svc.id is null then raise exception 'Escolha um serviço disponível.'; end if;
    day := (v->>'date')::date; st := (v->>'start')::integer; en := st + svc.duration;
    if day is null or st is null or st % 15 <> 0 or (v->>'end')::integer is distinct from en then raise exception 'Escolha um horário válido para a duração do serviço.'; end if;
    if day + make_interval(mins => st) <= local_now then raise exception 'Este horário já passou. Escolha um horário futuro.'; end if;
    if day > local_now::date + 365 then raise exception 'Escolha uma data dentro dos próximos 12 meses.'; end if;
    if length(trim(coalesce(v->>'customer',''))) not between 2 and 100 or regexp_replace(coalesce(v->>'phone',''),'[^0-9]','','g') !~ '^[0-9]{10,13}$' then raise exception 'Informe seu nome e um telefone válido com DDD.'; end if;
    select * into av from public.availability where "shopId" = s.id and "barberId" = bid and date = day;
    if not (extract(dow from day)::integer = any(s.days)) or coalesce(av.closed,false) or st < greatest(s.open,coalesce(av.start,s.open)) or en > least(s.close,coalesce(av."end",s.close)) then raise exception 'Este horário está fora do expediente. Escolha um horário disponível.'; end if;
    if av."breakStart" is not null and st < av."breakEnd" and en > av."breakStart" then raise exception 'O profissional estará em uma pausa neste horário.'; end if;
    if exists(select 1 from public.appointments where "shopId" = s.id and "barberId" = bid and date = day and status <> 'cancelled' and id <> rid and start < en and "end" > st) then raise exception 'Este horário acabou de ser ocupado. Escolha outro horário.'; end if;
    if cmd = 'reschedule' then
      update public.appointments set "barberId" = bid, "serviceId" = svc.id, customer = trim(v->>'customer'), phone = v->>'phone', date = day, start = st, "end" = en, price = svc.price, note = coalesce(v->>'note','') where id = rid and "shopId" = s.id;
    else
    insert into public.appointments(id,"shopId","barberId","serviceId","clientId",customer,phone,date,start,"end",price,note)
      values(rid,s.id,bid,svc.id,case when actor_role = 'client' then actor_id else null end,trim(v->>'customer'),v->>'phone',day,st,en,svc.price,coalesce(v->>'note',''));
    end if;
  elsif cmd = 'status' then
    select * into a from public.appointments where id = (p_command->>'id')::uuid and "shopId" = s.id;
    if a.id is null then raise exception 'Agendamento não encontrado.'; end if;
    if not (owner or coalesce(actor_barber = a."barberId",false) or (p_command->>'status' = 'cancelled' and coalesce(a."clientId" = actor_id,false))) then raise exception 'Você não pode alterar este agendamento.'; end if;
    if p_command->>'status' not in ('cancelled','completed') then raise exception 'Situação inválida.'; end if;
    if a.status = p_command->>'status' then return; end if;
    if a.status <> 'confirmed' then raise exception 'Este agendamento já foi finalizado.'; end if;
    if p_command->>'status' = 'completed' and a.date + make_interval(mins => a.start) > local_now then raise exception 'Aguarde o horário do atendimento para concluir.'; end if;
    update public.appointments set status = p_command->>'status' where id = a.id;
    if p_command->>'status' = 'completed' then
      insert into public.cash_entries("shopId",date,description,amount,kind,"appointmentId") values(s.id,local_now::date,a.customer || ' · Atendimento',a.price,'income',a.id) on conflict ("shopId","appointmentId") do nothing;
    end if;
  elsif cmd = 'availability' then
    v := p_command->'value'; bid := (v->>'barberId')::uuid; day := (v->>'date')::date; st := (v->>'start')::integer; en := (v->>'end')::integer; bs := (v->>'breakStart')::integer; be := (v->>'breakEnd')::integer; closed := coalesce((v->>'closed')::boolean,false);
    if not (owner or coalesce(actor_barber = bid,false)) then raise exception 'Você só pode alterar sua própria agenda.'; end if;
    if not exists (select 1 from public.barbers where id = bid and "shopId" = s.id) then raise exception 'Profissional inválido.'; end if;
    if day < local_now::date then raise exception 'Escolha hoje ou uma data futura.'; end if;
    if st is null or en is null or en <= st then raise exception 'O horário de término precisa ser depois do início.'; end if;
    if st < s.open or en > s.close then raise exception 'Use um horário dentro do expediente da barbearia.'; end if;
    if (bs is null) <> (be is null) then raise exception 'Informe o início e o fim da pausa.'; end if;
    if bs is not null and (be <= bs or bs < st or be > en) then raise exception 'O fim da pausa deve ser depois do início e ambos dentro do expediente.'; end if;
    if exists (select 1 from public.appointments where "shopId" = s.id and "barberId" = bid and date = day and status <> 'cancelled' and (closed or start < st or "end" > en or (bs is not null and start < be and "end" > bs))) then raise exception 'Já existem agendamentos nesse período. Reagende ou cancele esses atendimentos antes de alterar a disponibilidade.'; end if;
    insert into public.availability(id,"shopId","barberId",date,start,"end",closed,"breakStart","breakEnd") values((v->>'id')::uuid,s.id,bid,day,st,en,closed,bs,be)
      on conflict ("shopId","barberId",date) do update set start = excluded.start, "end" = excluded."end", closed = excluded.closed, "breakStart" = excluded."breakStart", "breakEnd" = excluded."breakEnd";
  elsif cmd = 'shop' then
    v := p_command->'value'; st := (v->>'open')::integer; en := (v->>'close')::integer;
    if st is null or en is null or en <= st or st < 0 or en > 1440 then raise exception 'O horário de término precisa ser depois do início.'; end if;
    if length(trim(coalesce(v->>'name',''))) < 2 or jsonb_array_length(v->'days') < 1 then raise exception 'Informe o nome e pelo menos um dia de funcionamento.'; end if;
    if exists (select 1 from public.appointments where "shopId" = s.id and date >= local_now::date and status = 'confirmed' and (start < st or "end" > en or not (v->'days' @> to_jsonb(extract(dow from date)::integer)))) then raise exception 'Existem reservas fora do novo expediente. Reagende ou cancele esses horários primeiro.'; end if;
    update public.shops set name = trim(v->>'name'), phone = left(coalesce(v->>'phone',''),20), address = left(coalesce(v->>'address',''),250), open = st, close = en, days = array(select jsonb_array_elements_text(v->'days')::integer) where id = s.id;
  elsif cmd = 'service' then
    v := p_command->'value'; rid := (v->>'id')::uuid;
    if exists (select 1 from public.services where id = rid and "shopId" <> s.id) then raise exception 'Serviço inválido.'; end if;
    if length(trim(coalesce(v->>'name',''))) = 0 or (v->>'duration')::integer not between 15 and 240 or (v->>'duration')::integer % 15 <> 0 or (v->>'price')::integer < 0 then raise exception 'Informe nome, duração em múltiplos de 15 minutos e valor válido.'; end if;
    insert into public.services(id,"shopId",name,duration,price,active) values(rid,s.id,trim(v->>'name'),(v->>'duration')::integer,(v->>'price')::integer,(v->>'active')::boolean)
      on conflict (id) do update set name = excluded.name, duration = excluded.duration, price = excluded.price, active = excluded.active;
  elsif cmd = 'barber' then
    v := p_command->'value'; rid := (v->>'id')::uuid; email_value := lower(trim(p_command->>'email'));
    if length(trim(coalesce(v->>'name',''))) < 2 or email_value !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Informe o nome e um e-mail válido do profissional.'; end if;
    if exists (select 1 from public.barbers where id = rid and "shopId" <> s.id) then raise exception 'Profissional inválido.'; end if;
    if exists (select 1 from public.memberships where "shopId" = s.id and email = email_value and (role = 'owner' or "barberId" <> rid)) then raise exception 'Este e-mail já está vinculado a outro perfil da barbearia.'; end if;
    insert into public.barbers(id,"shopId",name,color,active) values(rid,s.id,trim(v->>'name'),v->>'color',true)
      on conflict (id) do update set name = excluded.name, color = excluded.color;
    insert into public.memberships("shopId",email,name,role,"barberId") values(s.id,email_value,trim(v->>'name'),'barber',rid)
      on conflict ("shopId",email) do update set name = excluded.name;
  elsif cmd = 'cash' then
    v := p_command->'value'; rid := (v->>'id')::uuid;
    if exists (select 1 from public.cash_entries where id = rid and "shopId" = s.id) then return; end if;
    if (v->>'amount')::integer <= 0 or length(trim(coalesce(v->>'description',''))) < 1 then raise exception 'Informe uma descrição e um valor maior que zero.'; end if;
    if (v->>'date')::date > local_now::date then raise exception 'Não registre movimentos de caixa em uma data futura.'; end if;
    insert into public.cash_entries(id,"shopId",date,description,amount,kind) values(rid,s.id,(v->>'date')::date,trim(v->>'description'),(v->>'amount')::integer,v->>'kind');
  else raise exception 'Ação desconhecida.';
  end if;
  update public.shops set revision = gen_random_uuid() where id = s.id;
end $$;
