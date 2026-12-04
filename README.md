# Navalha · Gestão e agendamento de barbearias

PWA para agendar atendimentos e acompanhar a operação de uma barbearia. O sistema reúne reservas, disponibilidade da equipe, histórico de clientes e registro de caixa.

## Experimente localmente

Com Node.js 24 e npm:

```bash
npm ci
npm run dev:demo
```

Abra [localhost:5174](http://localhost:5174). Alterne entre **Proprietário**, **Barbeiro** e **Cliente** para explorar os fluxos. A demonstração roda com dados fictícios no navegador e dispensa conta ou configuração do Supabase.

| Perfil | O que pode fazer |
| --- | --- |
| Proprietário | Acompanhar indicadores, gerenciar equipe, serviços e expediente, consultar clientes e exportar o caixa em CSV. |
| Barbeiro | Consultar a própria agenda, ajustar a disponibilidade e registrar a conclusão dos atendimentos. |
| Cliente | Consultar horários e criar, reagendar ou cancelar suas reservas. |

Para avaliar a instalação do PWA e o funcionamento offline, gere o build da demonstração com `npm run build:demo`, execute `npm run preview:demo` e abra [localhost:4174](http://localhost:4174).

## Arquitetura

- **Interface** · React, TypeScript, Vite e Tailwind CSS. `src/pages/` e `src/components/` organizam as telas e os fluxos por perfil.
- **Domínio** · `src/lib/domain.ts` concentra validações e regras de horários. `src/lib/insights.ts` calcula os indicadores e `src/lib/csv.ts` prepara a exportação do caixa.
- **Dados** · `src/lib/repository.ts` centraliza chamadas ao Supabase, cache local, Realtime e persistência da demonstração. `supabase/migrations/` versiona o esquema, as políticas e os comandos do PostgreSQL.
- **PWA** · `vite-plugin-pwa` gera o manifesto e o Service Worker. A agenda carregada anteriormente pode ser consultada offline. Alterações exigem conexão e o app sinaliza quando apresenta dados em cache.

### Regras que protegem a agenda e os dados

- Uma restrição de exclusão no PostgreSQL impede reservas sobrepostas para o mesmo profissional. Uma trava transacional por barbearia coordena alterações concorrentes de reservas, expediente e disponibilidade. O reagendamento preserva a reserva original quando a nova operação falha.
- A criação de reservas aceita um identificador de solicitação para evitar duplicidade em novas tentativas. A conclusão do atendimento gera no máximo uma entrada correspondente no caixa.
- O Supabase Auth confirma a identidade por e-mail. O banco determina o papel por vínculo com a barbearia e usa RLS e chaves estrangeiras compostas para isolar os dados. Escritas passam por funções RPC que validam permissões e regras no servidor. A consulta pública apresenta a ocupação dos horários sem expor dados pessoais das reservas.

## Ambiente conectado ao Supabase

1. Aplique as migrations de `supabase/migrations/` em ordem em um projeto Supabase. A migration inicial cria a barbearia de exemplo `studio-navalha` e seus serviços.
2. Copie `.env.example` para `.env.local`. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_SHOP_SLUG`. Use a chave publicável no frontend e mantenha credenciais administrativas fora das variáveis `VITE_*`.
3. Com uma conta administradora do banco, adicione em `public.memberships` o vínculo inicial com `role = 'owner'`, o ID da barbearia, o nome e o e-mail do proprietário em minúsculas. O proprietário deve cadastrar e confirmar esse mesmo e-mail no app. Depois, cadastre os profissionais pelo painel para disponibilizar horários.
4. Configure a origem da aplicação no Supabase Auth para os redirecionamentos de confirmação de e-mail e recuperação de senha. Em desenvolvimento, use [localhost:3000](http://localhost:3000) com `npm run dev`. A prévia do build usa [localhost:4173](http://localhost:4173).

Para publicar, gere `dist/` com `npm run build` e sirva-o em hospedagem estática HTTPS, com fallback para `index.html` e revalidação de cache do `sw.js`. Use o build `dist-demo/` para publicar a demonstração com dados fictícios.

## Como validar

| Comando ou arquivo | Cobertura |
| --- | --- |
| `npm test` | Regras de agenda, indicadores e exportação CSV. |
| `npm run typecheck` e `npm run format:check` | Tipos e formatação do frontend. |
| `npm run build` e `npm run build:demo` | Builds e geração dos arquivos do PWA. |
| `npm run test:smoke` | HTTP, manifesto, Service Worker e catálogo público. Requer `.env.local` e os servidores nas portas 3000 e 4173. |
| `supabase/tests/security.sql` | Cenários de autorização e integridade do banco. Execute em uma instância de teste com acesso administrativo. O script reverte as fixtures ao final. |

## Escopo atual

O caixa registra entradas e despesas. O lembrete pode ser copiado para envio manual. Pagamentos, notificações automáticas e sincronização de escritas offline estão fora do escopo. A aplicação carrega snapshots por barbearia. Para históricos maiores, a evolução prevista é paginar as consultas por período.

