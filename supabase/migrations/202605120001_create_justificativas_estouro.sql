create table if not exists public.estouros_conta (
  chave_registro text primary key,
  conta_gerencial text not null,
  cod_nbz text not null,
  departamento text not null,
  competencia date not null,
  vl_real numeric not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists estouros_conta_departamento_idx
  on public.estouros_conta (departamento);

create index if not exists estouros_conta_competencia_idx
  on public.estouros_conta (competencia);

create table if not exists public.justificativas_estouro (
  id uuid primary key default gen_random_uuid(),
  chave_registro text not null unique
    references public.estouros_conta (chave_registro)
    on update cascade
    on delete restrict,
  motivo text not null,
  status text not null default 'pendente_aprovacao',
  responsavel text not null,
  prazo date,
  aprovado boolean generated always as (status = 'aprovado') stored,
  aprovado_por text,
  aprovado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint justificativas_estouro_status_check
    check (status in ('pendente_aprovacao', 'aprovado', 'reprovado')),
  constraint justificativas_estouro_aprovacao_check
    check (
      status = 'pendente_aprovacao'
      or length(trim(coalesce(aprovado_por, ''))) > 0
    )
);

create index if not exists justificativas_estouro_status_idx
  on public.justificativas_estouro (status);

create index if not exists justificativas_estouro_chave_registro_idx
  on public.justificativas_estouro (chave_registro);

create table if not exists public.justificativas_estouro_historico (
  id bigint generated always as identity primary key,
  justificativa_id uuid not null
    references public.justificativas_estouro (id)
    on delete cascade,
  chave_registro text not null,
  acao text not null,
  status_anterior text,
  status_novo text,
  motivo_anterior text,
  motivo_novo text,
  responsavel_anterior text,
  responsavel_novo text,
  prazo_anterior date,
  prazo_novo date,
  aprovado_por text,
  criado_em timestamptz not null default now()
);

create index if not exists justificativas_estouro_historico_chave_idx
  on public.justificativas_estouro_historico (chave_registro);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

create or replace function public.set_approval_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pendente_aprovacao' then
    new.aprovado_por = null;
    new.aprovado_em = null;
  elsif tg_op = 'INSERT' or old.status is distinct from new.status then
    new.aprovado_em = coalesce(new.aprovado_em, now());
  end if;

  return new;
end;
$$;

create or replace function public.log_justificativa_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  action_name text;
begin
  if tg_op = 'INSERT' then
    action_name = 'criada';

    insert into public.justificativas_estouro_historico (
      justificativa_id,
      chave_registro,
      acao,
      status_novo,
      motivo_novo,
      responsavel_novo,
      prazo_novo,
      aprovado_por
    )
    values (
      new.id,
      new.chave_registro,
      action_name,
      new.status,
      new.motivo,
      new.responsavel,
      new.prazo,
      new.aprovado_por
    );

    return new;
  end if;

  if old.status is distinct from new.status then
    action_name = case
      when new.status = 'aprovado' then 'aprovada'
      when new.status = 'reprovado' then 'reprovada'
      else 'status_alterado'
    end;
  elsif old.motivo is distinct from new.motivo
    or old.responsavel is distinct from new.responsavel
    or old.prazo is distinct from new.prazo then
    action_name = 'editada';
  else
    return new;
  end if;

  insert into public.justificativas_estouro_historico (
    justificativa_id,
    chave_registro,
    acao,
    status_anterior,
    status_novo,
    motivo_anterior,
    motivo_novo,
    responsavel_anterior,
    responsavel_novo,
    prazo_anterior,
    prazo_novo,
    aprovado_por
  )
  values (
    new.id,
    new.chave_registro,
    action_name,
    old.status,
    new.status,
    old.motivo,
    new.motivo,
    old.responsavel,
    new.responsavel,
    old.prazo,
    new.prazo,
    new.aprovado_por
  );

  return new;
end;
$$;

drop trigger if exists set_estouros_conta_updated_at
  on public.estouros_conta;

create trigger set_estouros_conta_updated_at
before update on public.estouros_conta
for each row
execute function public.set_updated_at();

drop trigger if exists set_justificativas_estouro_updated_at
  on public.justificativas_estouro;

create trigger set_justificativas_estouro_updated_at
before update on public.justificativas_estouro
for each row
execute function public.set_updated_at();

drop trigger if exists set_justificativas_estouro_approval_fields
  on public.justificativas_estouro;

create trigger set_justificativas_estouro_approval_fields
before insert or update on public.justificativas_estouro
for each row
execute function public.set_approval_fields();

drop trigger if exists log_justificativas_estouro_history
  on public.justificativas_estouro;

create trigger log_justificativas_estouro_history
after insert or update on public.justificativas_estouro
for each row
execute function public.log_justificativa_history();

create or replace view public.vw_justificativas_powerbi
with (security_invoker = true)
as
select
  e.chave_registro,
  e.conta_gerencial,
  e.cod_nbz,
  e.departamento,
  e.competencia,
  e.vl_real,
  j.id as justificativa_id,
  j.motivo,
  coalesce(j.status, 'sem_justificativa') as status,
  j.responsavel,
  j.prazo,
  coalesce(j.aprovado, false) as aprovado,
  j.aprovado_por,
  j.aprovado_em,
  j.criado_em as justificado_em,
  j.atualizado_em as justificativa_atualizada_em
from public.estouros_conta e
left join public.justificativas_estouro j
  on j.chave_registro = e.chave_registro
where e.ativo = true;

create or replace view public.vw_justificativas_admin
with (security_invoker = true)
as
select
  j.id,
  j.chave_registro,
  e.conta_gerencial,
  e.cod_nbz,
  e.departamento,
  e.competencia,
  e.vl_real,
  j.motivo,
  j.status,
  j.responsavel,
  j.prazo,
  j.aprovado,
  j.aprovado_por,
  j.aprovado_em,
  j.criado_em,
  j.atualizado_em
from public.justificativas_estouro j
join public.estouros_conta e
  on e.chave_registro = j.chave_registro
where e.ativo = true;

alter table public.estouros_conta enable row level security;
alter table public.justificativas_estouro enable row level security;
alter table public.justificativas_estouro_historico enable row level security;

drop policy if exists "public read estouros conta"
  on public.estouros_conta;

create policy "public read estouros conta"
on public.estouros_conta
for select
to anon
using (ativo = true);

drop policy if exists "public insert justificativas estouro"
  on public.justificativas_estouro;

create policy "public insert justificativas estouro"
on public.justificativas_estouro
for insert
to anon
with check (
  chave_registro is not null
  and length(trim(chave_registro)) > 0
  and length(trim(motivo)) > 0
  and length(trim(responsavel)) > 0
  and status = 'pendente_aprovacao'
  and aprovado_por is null
);

drop policy if exists "public read justificativas estouro"
  on public.justificativas_estouro;

create policy "public read justificativas estouro"
on public.justificativas_estouro
for select
to anon
using (true);

drop policy if exists "public approve justificativas estouro"
  on public.justificativas_estouro;

create policy "public approve justificativas estouro"
on public.justificativas_estouro
for update
to anon
using (true)
with check (
  status in ('pendente_aprovacao', 'aprovado', 'reprovado')
  and (
    status = 'pendente_aprovacao'
    or length(trim(coalesce(aprovado_por, ''))) > 0
  )
);

drop policy if exists "public read justificativas historico"
  on public.justificativas_estouro_historico;

create policy "public read justificativas historico"
on public.justificativas_estouro_historico
for select
to anon
using (true);
