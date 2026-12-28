# Rei-Do-Monte

Jogo de cartas Rei do Monte para 2 a 6 jogadores, com salas por código, robôs, 2 a 4 baralhos com coringas. Criado por [r_leichter](https://github.com/RichardLeichter).

## Como colocar no ar (Vercel + Supabase, grátis)

1. **Supabase**: crie um projeto, abra **SQL Editor**, cole todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e rode (Run).
2. **Vercel**: no projeto ligado a este repositório, em **Settings → Environment Variables**, adicione só a variável secreta:
   - `SUPABASE_SERVICE_ROLE_KEY` = chave **secret/service_role** do Supabase (Project Settings → API Keys; só no servidor, nunca compartilhe)
3. Faça um novo deploy na Vercel. Pronto: crie uma sala e mande o código pros amigos.

A Project URL pública e a chave publishable do Supabase já estão no código (`api/actions.ts`) como padrão — não são segredo. Para trocar de projeto, defina `SUPABASE_URL` na Vercel, que ela vence o padrão.

O estado das salas fica no Postgres do Supabase e só a função da Vercel (`api/actions.ts`) acessa — as mãos dos outros jogadores nunca chegam ao navegador.

Pra economizar armazenamento, a sala é apagada quando o último humano sai ou encerra (com amigos ainda dentro, ela continua viva pra revanche/campeonato). Salas abandonadas também são limpas ao criar uma sala nova: lobby parado há mais de 24h e qualquer sala parada há mais de 7 dias — partida em andamento e sala em revanche nunca entram na limpeza de 24h.
