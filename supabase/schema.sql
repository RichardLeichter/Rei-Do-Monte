-- Rei do Monte — schema do Supabase (rodar inteiro no SQL Editor).
-- Idempotente: pode rodar de novo sem apagar salas.
create table if not exists public.rooms (
  code text primary key,
  state jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Ninguém acessa a tabela direto pelo navegador: só a função da Vercel,
-- com a chave service_role, chama as funções abaixo. Assim as mãos dos
-- outros jogadores nunca saem do servidor.
alter table public.rooms enable row level security;
revoke all on public.rooms from anon, authenticated;
grant all on public.rooms to service_role;

create or replace function public.rdm_load_room(p_code text)
returns jsonb language sql security definer set search_path = public as $$
  select state from public.rooms where code = upper(p_code);
$$;

create or replace function public.rdm_insert_room(p_state jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  -- Limpeza de abandonadas: sala parada há mais de 24h sai (ninguém
  -- voltou); sala só de robôs parada há mais de 1h também sai. Sala só
  -- vive enquanto tem humano dentro (leaveRoom apaga na hora ao sair
  -- o último humano; isto aqui cobre quem fechou o app sem sair).
  delete from public.rooms where updated_at < now() - interval '24 hours';
  delete from public.rooms
   where updated_at < now() - interval '1 hour'
     and not exists (
       select 1 from jsonb_array_elements(coalesce(state->'players', '[]'::jsonb)) as pl
        where coalesce((pl->>'isBot')::boolean, false) = false
     );
  insert into public.rooms (code, state, version)
  values (p_state->>'code', p_state, coalesce((p_state->>'version')::int, 0))
  on conflict (code) do nothing;
  return found;
end $$;

-- Salva só se ninguém mexeu na sala no meio do caminho (versão esperada).
create or replace function public.rdm_save_room(p_state jsonb, p_expected integer)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.rooms
     set state = p_state,
         version = coalesce((p_state->>'version')::int, p_expected + 1),
         updated_at = now()
   where code = p_state->>'code' and version = p_expected;
  return found;
end $$;

create or replace function public.rdm_delete_room(p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from public.rooms where code = upper(p_code);
  return found;
end $$;

revoke all on function public.rdm_load_room(text) from public, anon, authenticated;
revoke all on function public.rdm_insert_room(jsonb) from public, anon, authenticated;
revoke all on function public.rdm_save_room(jsonb, integer) from public, anon, authenticated;
revoke all on function public.rdm_delete_room(text) from public, anon, authenticated;
grant execute on function public.rdm_load_room(text) to service_role;
grant execute on function public.rdm_insert_room(jsonb) to service_role;
grant execute on function public.rdm_save_room(jsonb, integer) to service_role;
grant execute on function public.rdm_delete_room(text) to service_role;
