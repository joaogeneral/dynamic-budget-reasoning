
# Justificativas de Estouro OBZ

Aplicacao React + Vite para gestores justificarem estouros exibidos no Power BI. O fluxo usa Supabase/PostgreSQL como base operacional e entrega uma view pronta para DirectQuery no Power BI.

## Fluxo

1. O processo oficial carrega os estouros na tabela `public.estouros_conta`.
2. O Power BI gera um link para cada estouro usando `ChaveRegistro`.
3. O gestor abre o link e registra motivo, responsavel e prazo.
4. A justificativa entra como `pendente_aprovacao`.
5. O Financeiro acessa `/admin` para aprovar ou reprovar.
6. O Power BI consome `public.vw_justificativas_powerbi`.
7. Cada criacao ou mudanca relevante gera registro em `public.justificativas_estouro_historico`.

## Chave de relacionamento

A chave deve ser a mesma no Power BI e no Supabase:

```DAX
ChaveRegistro =
Fato150501[Conta Gerencial] & "|" &
Fato150501[CodNBZ] & "|" &
FORMAT(Fato150501[Competencia], "YYYY-MM")
```

## Tabelas

`public.estouros_conta`

Tabela oficial dos estouros. A pagina de justificativa so aceita chaves existentes e ativas nessa tabela.

Campos principais:

```text
chave_registro
conta_gerencial
cod_nbz
departamento
competencia
vl_real
ativo
```

`public.justificativas_estouro`

Tabela de respostas dos gestores e aprovacao.

Campos principais:

```text
chave_registro
motivo
status
responsavel
prazo
aprovado
aprovado_por
aprovado_em
```

`public.justificativas_estouro_historico`

Auditoria automatica de criacao, edicao e aprovacao/reprovacao.

## Carga da tabela oficial

Exemplo de upsert para carregar ou atualizar um estouro:

```sql
insert into public.estouros_conta (
  chave_registro,
  conta_gerencial,
  cod_nbz,
  departamento,
  competencia,
  vl_real,
  ativo
)
values (
  'ContaX|123|2026-05',
  'ContaX',
  '123',
  'Financeiro',
  '2026-05-01',
  1500.00,
  true
)
on conflict (chave_registro)
do update set
  conta_gerencial = excluded.conta_gerencial,
  cod_nbz = excluded.cod_nbz,
  departamento = excluded.departamento,
  competencia = excluded.competencia,
  vl_real = excluded.vl_real,
  ativo = excluded.ativo;
```

## URL dinamica no Power BI

Crie uma coluna com o link da pagina publicada:

```DAX
LinkJustificativa =
"https://SEU-DOMINIO.vercel.app/?chave=" &
ENCODEURL(Fato150501[ChaveRegistro])
```

Os demais campos aparecem a partir da tabela oficial `estouros_conta`. Se quiser manter fallback visual antes da carga oficial, tambem pode passar os parametros extras:

```DAX
LinkJustificativa =
"https://SEU-DOMINIO.vercel.app/?chave=" &
ENCODEURL(Fato150501[ChaveRegistro]) &
"&conta=" & ENCODEURL(Fato150501[Conta Gerencial]) &
"&codnbz=" & ENCODEURL(Fato150501[CodNBZ]) &
"&departamento=" & ENCODEURL(Fato150501[Departamento]) &
"&competencia=" & FORMAT(Fato150501[Competencia], "YYYY-MM") &
"&vl_real=" & FORMAT(Fato150501[Vl Real], "0.00")
```

Use essa coluna como categoria de dados `URL da Web`.

## Tela admin

Acesse:

```text
https://SEU-DOMINIO.vercel.app/admin
```

Funcionalidades:

- listar justificativas por status;
- aprovar;
- reprovar;
- informar aprovador;
- consultar detalhe e historico.

Neste momento a tela admin ainda usa acesso publico pela publishable key. Para producao, o proximo passo recomendado e proteger `/admin` com login ou funcao server-side.

## Supabase

1. Vincule o projeto:

```bash
supabase link --project-ref SEU_PROJECT_REF
```

2. Aplique a migration:

```bash
supabase db push
```

A migration cria:

- `public.estouros_conta`;
- `public.justificativas_estouro`;
- `public.justificativas_estouro_historico`;
- `public.vw_justificativas_powerbi`;
- `public.vw_justificativas_admin`;
- triggers de `atualizado_em`, aprovacao e historico.

## Variaveis de ambiente

Copie `.env.example` para `.env` e preencha:

```bash
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_SUA_CHAVE
```

No Vercel, configure as mesmas variaveis no projeto.

A chave usada no frontend deve ser a **Publishable key** nova do Supabase, no formato `sb_publishable_...`. Nao use a chave legada `anon`.

## Desenvolvimento

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Power BI

Conecte no Supabase/PostgreSQL e use DirectQuery na view:

```sql
select
  chave_registro,
  conta_gerencial,
  cod_nbz,
  departamento,
  competencia,
  vl_real,
  justificativa_id,
  motivo,
  status,
  responsavel,
  prazo,
  aprovado,
  aprovado_por,
  aprovado_em,
  justificado_em,
  justificativa_atualizada_em
from public.vw_justificativas_powerbi;
```

Relacione `vw_justificativas_powerbi[chave_registro]` com `Fato150501[ChaveRegistro]`.
