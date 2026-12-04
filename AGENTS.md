# Ciro App: Regras do Projeto

## 1. Comunicação, Copy e Estilo Visual
- Responda em português (PT-BR) claro, direto e sem jargão desnecessário ao explicar decisões técnicas ao usuário.
- **Zero travessão longo (`U+2014`)** em qualquer texto de interface, README ou resposta.
- Evite estética genérica de IA: priorize interface calma, editorial, limpa e funcional nos modos claro e escuro nativos (sem `filter: invert()` na marca).
- Placeholders de `<input>` devem ser genéricos (nunca sugerir dados pessoais do autor) e curtos (<= ~24 caracteres) para não cortar em celulares de 360px; quando útil, acompanhe com uma linha de exemplo com quebra automática e oculte dicas de onboarding após o primeiro uso (ex.: após a primeira mensagem do usuário no chat).
- Quando houver ambiguidade real de produto ou regra de negócio, confirme rapidamente com o usuário antes de editar código.
- Para mudanças visuais grandes (ex.: redesign de tela ou animações de entrada), gere uma prévia interativa em HTML antes de implementar quando o usuário pedir ou houver múltiplas direções.

## 2. Regras de UX Mobile e Interação
- **Sem overflow horizontal no celular**: em listas, feeds de chat e cards dentro de CSS Grid/Flex, aplique `w-full min-w-0 overflow-hidden` nos itens e `overflow-x-hidden` no container de scroll, além de `break-words [overflow-wrap:anywhere]` em textos livres.
- **Chat**:
  - No celular (`pointer: coarse` ou largura < 768px), a tecla `Enter` cria parágrafo (`enterKeyHint="enter"`) e o envio acontece apenas pelo botão Enviar; no desktop, `Enter` envia e `Shift + Enter` quebra linha.
  - Exija duração mínima de **1,5 segundos** para gravar/enviar áudios antes de chamar `/api/chat`.
- **Mapa de Resoluções**:
  - Preserve zoom no desktop (`Alt + Scroll` com `{ passive: false }`) e zoom por pinça com 2 dedos no celular (`touchstart`/`touchmove`/`gesturestart` com `{ passive: false }`).
  - Todo card criado (IA ou manual) ou solto após arraste deve passar pelo motor anticolisão (`src/lib/resolutions/layout.ts`) para nenhum balão ficar em cima de outro.
  - Nunca coloque modais `position: fixed` dentro de elementos com `.ciro-reveal` ou `transform`.
  - Mantenha a barra superior recolhível para preservar a área útil do mapa no celular.
- **Notificações**:
  - Nunca dependa apenas de `new Notification()` (falha no Chrome Android e PWAs mobile). Use sempre o helper `src/lib/notifications.ts` com Service Worker (`public/sw.js` via `ServiceWorkerRegistration.showNotification`) e Web Push (VAPID).

## 3. Regras de Domínio e Dados
- **Preservação de dados**: mantenha intactos o bucket `tonyboy-media` no Supabase Storage, tabelas existentes e chaves de `localStorage` ao refatorar.
- **Finanças**:
  - `subscriptions.kind` separa `fixed` (Conta Fixa) e `budget` (Estimativa Mensal). Despesas vinculadas via `transactions.subscription_id` não podem somar em dobro na projeção mensal (use `Math.max(planejado, gasto)` no mês).
  - Metas de economia usam edição livre de saldo (`+ Adicionar`, `- Retirar`, `Definir saldo`), sem quantidades predefinidas fixas, com cálculo de ritmo por dia, mês e ano (`src/lib/finances/goal-pace.ts`).
- **Segurança**:
  - Toda nova tabela no Supabase deve ativar RLS (`auth.uid() = user_id`).
  - Rotas `PATCH` devem usar allowlist explícita de campos.
  - Rotas `/api/cron/*` devem ser fail-closed exigindo `CRON_SECRET` com `crypto.timingSafeEqual`.
  - Nunca exiba chaves, tokens ou segredos reais ao usuário nem os commite no Git.

## 4. Infraestrutura, Build e Deploy
- **Supabase SQL**: ao criar uma nova tabela via migration, inclua explicitamente `grant select, insert, update, delete on table public.<tabela> to authenticated, service_role;` e `notify pgrst, 'reload schema';`.
- **Next.js 16 (Turbopack)**: pacotes CommonJS no servidor (como `web-push`) devem usar `import * as ...` e estar listados em `serverExternalPackages` no `next.config.ts`.
- **Vercel**: no `.vercelignore`, ancore caminhos na raiz (`/.local-data`, `/data/local-store.json`, `/supabase`) para nunca excluir `src/lib/supabase/`.
- **Validação obrigatória antes de publicar**: rode `npm run typecheck`, `npm run lint` e confirme 0 travessões longos (`U+2014`) em `src/` e `public/` antes de executar `npx vercel deploy --prod --yes`.
- **PowerShell 5.1 (Windows)**: use `;` em vez de `&&` e `-LiteralPath` ao lidar com pastas dinâmicas contendo `[id]`.
