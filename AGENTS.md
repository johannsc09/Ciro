# Ciro App: Regras do Projeto

## 1. Comunicação, Copy e Estilo Visual
- Responda em português (PT-BR) claro, direto e sem jargão desnecessário ao explicar decisões técnicas ao usuário.
- **Zero travessão longo (`U+2014`)** em qualquer texto de interface, README ou resposta.
- Evite estética genérica de IA: priorize interface calma, editorial, limpa e funcional nos modos claro e escuro nativos (sem `filter: invert()` na marca).
- Placeholders de `<input>` devem ser genéricos (nunca sugerir dados pessoais do autor) e curtos (<= ~24 caracteres) para não cortar em celulares de 360px; quando útil, acompanhe com uma linha de exemplo com quebra automática e oculte dicas de onboarding após o primeiro uso (ex.: após a primeira mensagem do usuário no chat).
- Quando houver ambiguidade real de produto ou regra de negócio, confirme rapidamente com o usuário antes de editar código.
- Para mudanças visuais grandes (ex.: redesign de tela ou animações de entrada), gere uma prévia interativa em HTML antes de implementar quando o usuário pedir ou houver múltiplas direções.

## 2. Regras de UX Mobile e Interação
- **Sem overflow horizontal no celular**: em listas, feeds de chat e cards dentro de CSS Grid/Flex, aplique `w-full min-w-0 overflow-hidden` nos itens e `overflow-x-hidden` no container de scroll, além de `break-words [overflow-wrap:anywhere]` em textos livres. Em `<input type="date">` / `datetime-local`, use sempre `block w-full min-w-0 max-w-full appearance-none` para evitar overflow no iOS Safari.
- **Chat**:
  - No celular (`pointer: coarse` ou largura < 768px), a tecla `Enter` cria parágrafo (`enterKeyHint="enter"`) e o envio acontece apenas pelo botão Enviar; no desktop, `Enter` envia e `Shift + Enter` quebra linha.
  - Exija duração mínima de **1,5 segundos** para gravar/enviar áudios antes de chamar `/api/chat`.
- **Mapa de Resoluções**:
  - Preserve zoom no desktop (`Alt + Scroll` com `{ passive: false }`) e zoom por pinça com 2 dedos no celular (`touchstart`/`touchmove`/`gesturestart` com `{ passive: false }`).
  - Todo card criado (IA ou manual) usa `src/lib/resolutions/layout.ts` para evitar sobreposição (sub-metas geradas orbitam ao redor da meta principal). No arrasto manual em `ResolutionsView.tsx`, use `exactNodeRect` (`gap = 8px`) **sem** clamp artificial (`MIN_COORD = 48`) para permitir coordenadas negativas sem teleporte fantasma, ocultando o editor durante o arrasto; se soltar em cima de outro balão, devolva suavemente (`340ms`) à última posição válida e exiba o aviso flutuante `"Os balões não podem ficar um em cima do outro."`.
  - Mantenha `select-none`, `onDragStart` bloqueado e `e.preventDefault()` no início do arrasto no canvas/balões (mantendo inputs e o painel lateral de edição selecionáveis) para nunca selecionar texto ao locomover o mapa.
  - Mantenha a barra superior recolhível com animação suave (`grid-template-rows` + `opacity` + `translateY`) tanto no desktop quanto no celular.
  - Nunca coloque modais `position: fixed` dentro de elementos com `.ciro-reveal` ou `transform`.
- **Tarefas (Kanban)**:
  - Arrastar e soltar com o mouse entre colunas (`A Fazer`, `Em Andamento`, `Concluídas`) fica ativo **somente no PC** (`(pointer: fine) and (min-width: 768px)`), preservando os botões rápidos de mover e o comportamento touch no celular.
- **Notificações**:
  - Nunca dependa apenas de `new Notification()` (falha no Chrome Android e PWAs mobile). Use sempre o helper `src/lib/notifications.ts` com Service Worker (`public/sw.js` via `ServiceWorkerRegistration.showNotification`) e Web Push (VAPID).

## 3. Regras de Domínio e Dados
- **Preservação de dados**: mantenha intactos o bucket `tonyboy-media` no Supabase Storage, tabelas existentes e chaves de `localStorage` ao refatorar.
- **Finanças**:
  - **Exclusividade em `transactions`**: um lançamento pode apontar para no máximo **um** vínculo dentre `subscription_id`, `savings_goal_id` e `card_invoice_id` (garantido no banco por check constraints e em `src/lib/data/repository.ts`).
  - **Contas e Estimativas (`subscriptions.kind`)**: separa `fixed` (Conta Fixa) e `budget` (Estimativa Mensal). Despesas vinculadas via `transactions.subscription_id` não podem somar em dobro na projeção mensal (use `Math.max(planejado, gasto)` no mês).
  - **Metas de Economia (`savings_goals` + `transactions.savings_goal_id`)**:
    - Edição livre de saldo (`+ Adicionar`, `- Retirar`, `Definir saldo`), sem quantidades predefinidas fixas, com cálculo de ritmo por dia, mês e ano (`src/lib/finances/goal-pace.ts`).
    - Depósitos (`type: "expense"`) abatem do saldo livre do mês e resgates (`type: "income"`) devolvem ao saldo livre, mas ficam **separados dos gastos comuns** nos resumos, no filtro `Metas` e excluídos do gráfico de categorias de despesas.
    - Sincronização total em `repository.ts`: criar, editar, excluir e **Desfazer** atualizam `current_amount` automaticamente (usando `actualDelta` real no resgate para nunca inflar o saldo); `ON DELETE SET NULL` preserva o histórico no extrato se a meta for excluída. Na aba Metas, o checkbox `Registrar no saldo do mês` vem marcado por padrão para `+ Adicionar` / `- Retirar`; `Definir saldo` é sempre ajuste manual.
  - **Cartões e Faturas v2 (`credit_cards`, `card_invoices`, `card_invoice_items` + `transactions.card_invoice_id`)**:
    - Compras à vista ou parceladas (1x a 24x) ficam em `card_invoice_items` com cálculo exato em centavos em `src/lib/finances/card-math.ts`, suportando juros em `% ao mês` (Tabela Price) ou `% total` (acréscimo fixo) e sugestão automática da 1ª fatura pelo `closingDay`.
    - `card_invoices.manual_amount` preserva valores manuais/legados somados às compras; `card_invoices.paid_amount` controla status `Aberta`, `Fechada`, `Parcial` e `Paga`.
    - Sincronização bidirecional de pagamentos: pagar fatura (integral ou parcial) pode registrar o lançamento no extrato (`card_invoice_id`); reabrir a fatura remove o(s) pagamento(s) vinculado(s); excluir o pagamento no extrato recalcula `paid_amount` e reabre a fatura (com **Desfazer** reaplicando).
    - Projeção mensal sem soma em dobro (`Math.max(fatura.amount, pago_no_extrato)`). O gráfico de categorias (Donut) ignora o lançamento de pagamento da fatura e usa as **categorias reais das compras** em `card_invoice_items` do período (e `manual_amount > 0` como `"Cartão de crédito"`).
- **Rotina Semanal (`routine_blocks`, `routine_block_logs`)**:
  - Cada bloco pertence a um dia da semana independente (`day_of_week` 0-6, `end_time > start_time`, variantes de cor `peach`/`sage`/`slate`/`amber`/`lavender`/`neutral`, `notes` e vínculos opcionais `linked_habit_id` / `linked_resolution_id`).
  - Conclusões diárias ficam em `routine_block_logs` (`unique (block_id, date)`) para preservar o molde semanal; o motor de recompensas credita/estorna de forma idempotente `+10 pts` por bloco (`routine_block:<id>:<date>`) e `+25 pts` ao fechar 100% do dia (`routine_day_bonus:<date>`), além de contabilizar aderência no Resumo Semanal (`routineCompleted`, `routinePlanned`, `routineAdherencePct`).
- **Segurança**:
  - Toda nova tabela no Supabase deve ativar RLS (`auth.uid() = user_id`).
  - Rotas `PATCH` devem usar allowlist explícita de campos.
  - Rotas `/api/cron/*` devem ser fail-closed exigindo `CRON_SECRET` com `crypto.timingSafeEqual`.
  - Nunca exiba chaves, tokens ou segredos reais ao usuário nem os commite no Git.

## 4. Infraestrutura, Build e Deploy
- **Supabase**: projeto `TonyBoy` (`rudkpblpmctuwcxqfkwn`). Ao criar uma nova tabela via migration, inclua explicitamente `grant select, insert, update, delete on table public.<tabela> to authenticated, service_role;` e `notify pgrst, 'reload schema';`. Evite `DROP POLICY`/`DROP CONSTRAINT` desnecessários em migrations aplicadas via MCP (prefira blocos `do $$ if not exists ... end $$;`).
- **Next.js 16 (Turbopack)**: pacotes CommonJS no servidor (como `web-push`) devem usar `import * as ...` e estar listados em `serverExternalPackages` no `next.config.ts`.
- **Vercel**: produção em `https://eaiciro.vercel.app`. No `.vercelignore`, ancore caminhos na raiz (`/.local-data`, `/data/local-store.json`, `/supabase`) para nunca excluir `src/lib/supabase/`.
- **Validação obrigatória antes de publicar**: rode `npm run typecheck`, `npm run lint` e confirme 0 travessões longos (`U+2014`) em `src/` e `public/` antes de executar `npx vercel deploy --prod --yes`.
- **PowerShell 5.1 (Windows)**: use `;` em vez de `&&` e `-LiteralPath` ao lidar com pastas dinâmicas contendo `[id]`.

## 5. Estado Atual e Handoff
- **Motor de IA atual (`src/lib/ai/models.ts`)**: `gemini-4-hydrogen` como modelo principal, com fallback automático para `gemini-3.5-flash` e `gemini-3.5-flash-lite` (timeout de 25s, tratamento de `404`/`408` e reinício seguro de `previous_interaction_id`).
- **Chat e Indicador de Pensamento**: `AiThinkingBar.tsx` contextualiza a execução das ferramentas; falhas de envio mantêm a mensagem no histórico com selo "Não enviada", motivo e botão **Reenviar** (`src/context/TonyContext.tsx` + `src/components/views/ChatView.tsx`), e `/api/chat` só grava no banco após a resposta da IA concluir.
- **Onboarding e Navegação Adaptativa**: `OnboardingWelcomeModal.tsx`, `src/lib/focus-modules.ts` e colunas `onboarding_completed` / `focus_modules` em `profiles` personalizam a navegação do `AppShell.tsx` e os destaques da Home (`NowDashboardView.tsx`).
- **Ferramentas do Ciro (`src/lib/ai/tools.ts` + `src/lib/ai/system-prompt.ts`)**: cobertura completa em todos os módulos, incluindo `add_card_purchase` (à vista/parcelado 1x-24x com juros `% ao mês` ou `% total`), `update_card_invoice` (pagamento integral/parcial com `record_transaction = true` por padrão), `update_savings_goal_balance` (com `record_transaction = true` por padrão em `add`/`subtract`), `add_transaction` (com `monthly_bill_name` e `savings_goal_name`) e as ferramentas de rotina (`create_routine_block`, `toggle_routine_block_completion`, `append_routine_block_note`), com contexto da rotina semanal e janelas livres injetados no prompt do chat e do modo voz (`/api/voice/token`).
- **Rotina Semanal (`WeeklyRoutinePanel.tsx` + `NowRoutineCard.tsx` + `src/hooks/useRoutine.ts` + `src/lib/routine/helpers.ts`)**: grade semanal integrada em Tarefas (`RoutineBlockCard`, `RoutineBlockModal`), cartão da rotina de hoje na Home, rotas `/api/routine`, `/api/routine/[id]`, `/api/routine/[id]/toggle` e `/api/routine/sync-tasks`, migration em `supabase/migration_weekly_routine.sql` e métricas de aderência em `WeeklySummaryView.tsx`.
- **Painel de Cartões (`src/components/finances/CreditCardsPanel.tsx`)**: painel integrado por cartão com navegação de meses, lista de compras da fatura selecionada, ajuste manual inline, modais para lançar/editar/excluir parcelas (só esta, esta e próximas ou todas) e modal de pagamento de fatura; compras no cartão também podem ser lançadas pela opção `Compra no cartão` em Novo Lançamento (`FinancesView.tsx`).
- **Performance**: atualizações otimistas em `TonyContext.tsx` (`saveCreditCardOptimistic`, `saveCardInvoiceOptimistic`, `setTaskStatusOptimistic`, `toggleBillPaymentOptimistic`), `getOverview` paralelizando todas as tabelas (incluindo `card_invoice_items`, `routine_blocks`, `routine_block_logs` e as 4 tabelas de recompensas) na mesma onda, e `getActiveSession()` usando `supabase.auth.getClaims()` com fallback para `getUser()`.
- **Formulários e Edição (`EditorModal` + `CollapsibleCreatePanel`)**: rótulos visíveis em todos os formulários do app; em Finanças, Cartões e Dieta, os formulários de criação ficam recolhidos atrás de um botão único expansível e toda edição abre em modal centralizado separado via portal, com botão discreto de excluir (com Desfazer).
- **Proteção de Autenticação (`/`)**: `src/app/page.tsx` valida `getActiveSession()` no servidor (`force-dynamic`) e redireciona direto para `/auth` sem renderizar `<AppShell />`, combinado com `Cache-Control: private, no-store, no-cache, must-revalidate` em `/`, `window.location.replace("/auth")` e revalidação no evento `pageshow` contra bfcache.
