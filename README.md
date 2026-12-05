<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/ciro-icon-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./public/ciro-icon.png" />
    <img alt="Ciro logo" src="./public/ciro-icon.png" width="84" />
  </picture>

  <h1>Ciro</h1>
  <p><strong>Assistente pessoal multimodal para rotina, finanças, metas visuais, hábitos, dieta, lembretes e recompensas.</strong></p>

  <p>
    <a href="https://ciro-app-two.vercel.app"><strong>Acessar Demo em Produção</strong></a>
    &nbsp;·&nbsp;
    <a href="#modulos-do-aplicativo">Módulos</a>
    &nbsp;·&nbsp;
    <a href="#arquitetura">Arquitetura</a>
    &nbsp;·&nbsp;
    <a href="#seguranca-e-privacidade">Segurança</a>
    &nbsp;·&nbsp;
    <a href="#como-rodar-localmente">Rodar Localmente</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS-3FCF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Google_Gemini-Multimodal_%2B_Live-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" />
    <img src="https://img.shields.io/badge/PWA-Web_Push_VAPID-D97757?style=flat-square" alt="PWA + Web Push" />
    <img src="https://img.shields.io/badge/License-MIT-2E7D5B?style=flat-square" alt="License MIT" />
  </p>
</div>

---

> **English Summary**
>
> **Ciro** is a full-stack personal AI assistant PWA built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Supabase (Auth, PostgreSQL with RLS, Storage, `pg_cron` + `pg_net`)**, and **Google Gemini** (`gemini-3.5-flash-lite` with automatic fallback + real-time bidirectional voice via Gemini Live). Users manage personal and business finances (including credit cards, fractional monthly budgets without double counting, and pace-calculated savings goals), interactive freeform goal maps with AI-generated routes, tasks, recurring reminders with closed-browser Web Push notifications, habits, meal photo nutrition tracking, journaling, automated weekly summaries, and a **Rewards & Rhythm Points** system with personal rewards, milestones, unlockable SVG cosmetics, and an interactive Ciro companion.
>
> Live deployment: **[ciro-app-two.vercel.app](https://ciro-app-two.vercel.app)**

---

## Visão Geral

O **Ciro** reúne em um único espaço editorial, calmo e responsivo (desktop e celular PWA) as principais áreas da vida pessoal e profissional, integradas diretamente a um assistente multimodal que realmente executa ações no banco de dados.

Em vez de preencher vários formulários espalhados, você pode simplesmente escrever, gravar um áudio, conversar por voz ao vivo ou fotografar um prato: o Ciro interpreta a intenção, registra os dados nos módulos corretos, devolve cards clicáveis com opção de desfazer e mantém tudo sincronizado entre dispositivos.

---

## Módulos do Aplicativo

### 1. Agora (Painel do Dia)
- **Briefing Diário Inteligente**: resumo diário personalizado gerado com base nas suas pendências, rotina, ritmo de recompensas e memória pessoal, salvo em cache por data para evitar chamadas desnecessárias.
- **Barra de Comando Expansível + Estação Rápida**: acesso instantâneo ao Ciro na tela inicial com sugestões contextuais clicáveis, atalho para **Conversar por Voz**, **Foto de Prato** e **Nota de Áudio** (com trava mínima de 1,5s).
- **Indicadores do Dia**: saldo do mês, hábitos concluídos hoje, tarefas abertas e calorias consumidas.
- **Cartão de Ritmo e Recompensa Fixada**: acompanha seus **Pontos de Ritmo**, sequência de dias ativos, presença nos módulos do dia e barra de progresso da recompensa principal com resgate em 1 clique quando liberada.
- **Pré-visualização do Financeiro**: acesso rápido direto da tela inicial às subcategorias **Lançamentos**, **Contas** (com baixa de pagamento em 1 clique e barra das estimativas) e **Metas**.

### 2. Conversa Multimodal e Modo Voz ao Vivo
- **Entrada unificada**: texto com suporte a múltiplos parágrafos no celular (`Enter` quebra linha no mobile e envia pelo botão; no PC `Enter` envia e `Shift + Enter` quebra linha), gravação de áudio com proteção contra envios acidentais menores que `1,5s` e envio de fotos de refeições.
- **Tool Calling real**: o assistente executa operações estruturadas (lançamentos, contas, estimativas, metas, tarefas, lembretes, hábitos, refeições, anotações, resoluções, recompensas pessoais e cosméticos do Ciro) e exibe cards interativos com botão de **Desfazer** e atalho direto para o módulo afetado.
- **Memória Pessoal e Tom do Ciro**: modal dedicado onde o usuário configura contexto recorrente (rotina, objetivos, restrições alimentares) e escolhe o estilo de resposta (`Direto`, `Equilibrado` ou `Acolhedor`).
- **Modo Voz em Tempo Real**: ligação bidirecional de áudio via **Gemini Live** com emissão segura de token efêmero no backend (`/api/voice/token`) e avatar do Ciro refletindo os cosméticos equipados.

### 3. Finanças (Pessoal e Negócio)
- **Filtros de escopo e período**: alterne entre **Todos / Pessoal / Negócio** e períodos **Diário / Mensal / Anual**, com configuração de renda fixa mensal.
- **Gráficos interativos**: comparativo de entradas vs saídas e distribuição de gastos por categoria.
- **Contas Fixas vs Estimativas Mensais**:
  - **Conta Fixa**: valor único com dia de vencimento (ex.: Aluguel, Internet) e baixa instantânea por mês (`Pago / Pendente`).
  - **Estimativa Mensal**: orçamento para gastos fracionados (ex.: `Moto: R$ 80/mês`), onde lançamentos menores (ex.: `Gasolina R$ 20`) podem ser vinculados diretamente à estimativa. A projeção mensal **não soma em dobro**: reserva o valor planejado e só aumenta se os gastos reais ultrapassarem a estimativa.
- **Cartões de Crédito e Faturas**: cadastro de cartões com limite, dia de fechamento/vencimento e acompanhamento das próximas 4 faturas mensais.
- **Metas de Economia e Reserva**:
  - Edição livre de saldo (`+ Adicionar`, `- Retirar` ou `Definir saldo` com qualquer valor).
  - Calculadora automática de ritmo para bater a meta no prazo: exibe exatamente quanto guardar **Por dia**, **Por mês** e **Por ano**.

### 4. Mapa de Resoluções (Quadro Livre)
- **Canvas interativo**: quadros ilimitados com alternância entre modo **Mapa** e **Lista**, barra superior recolhível para máxima área de leitura no celular, pan livre e zoom suave (`Alt + Scroll` no desktop e gesto de **pinça com 2 dedos** no celular).
- **Edição produtiva**: seleção múltipla por arraste, edição em lote de cores/conclusão, atalhos `Ctrl + Z` / `Ctrl + Y` (Undo/Redo) e inspetor lateral por card.
- **IA integrada ao mapa**:
  - Geração de rotas (**Em Sequência** ou **Em Estrela**) com **prévia editável** antes de desenhar no quadro.
  - **Motor anticolisão** (`src/lib/resolutions/layout.ts`): posiciona cards gerados pela IA, criados manualmente ou movidos pelo usuário sempre em espaços livres com margem de respiro, sem sobreposição.
  - Dicas práticas da IA por sub-meta, vínculo ao vivo com uma **Meta de Economia** ou **Recompensa Pessoal** e conversão direta em **Tarefa** (com prevenção de duplicatas).

### 5. Rotina Diária e Consolidação
- **Tarefas**: visualização em **Lista**, **Kanban** (A Fazer / Em Andamento / Concluídas) e **Calendário**, com prioridades e prazos.
- **Lembretes com Web Push em segundo plano**: suporte a recorrência (`Único`, `Diário`, `Semanal`, `Mensal`) com reagendamento automático ao concluir e entrega de notificações no navegador **mesmo com o app fechado** (via Service Worker + VAPID + cron a cada 1 minuto).
- **Hábitos**: check-in otimista, contagem de sequência diária (streak) e calendário mensal de consistência.
- **Dieta e Nutrição**: metas personalizáveis de calorias e macros (proteína, carboidrato, gordura), registro manual ou por **foto do prato analisada pela IA** e gráfico dos últimos 7 dias.
- **Diário e Anotações**: registro de notas rápidas e entradas de diário com humor e busca instantânea.
- **Resumo Semanal**: consolidado automático da semana (saldo, tarefas, hábitos, dieta e análise textual em Markdown).

### 6. Recompensas, Pontos de Ritmo e Companheiro Ciro
- **Pontos de Ritmo (Ledger Idempotente)**: ganhe pontos automaticamente ao concluir tarefas (por prioridade), fazer check-in em hábitos, concluir sub-metas e metas principais no Mapa de Resoluções e manter presença diária nos módulos, com estorno exato caso uma conclusão seja desfeita.
- **Recompensas Pessoais**: crie seus próprios prêmios reais (categorias `Pausa`, `Mimo`, `Experiência`, `Compra` e `Geral`, com sugestões rápidas e faixas de pontos), fixe um alvo principal para acompanhar na tela **Agora** e vincule recompensas diretamente a metas do **Mapa de Resoluções**.
- **Marcos de Consistência (Milestones)**: 9 conquistas progressivas (como sequências de hábitos, entregas de tarefas, presença semanal e metas no mapa) que rendem bônus extras de pontos.
- **Inventário e Cosméticos do Ciro**: 15 itens ilustrados em SVG editorial distribuídos em 4 slots (`Cabeça`, `Óculos`, `Corpo` e `Detalhe`), desbloqueados por conquistas reais de consistência ou resgatados como itens raros com Pontos de Ritmo. O visual equipado aparece no avatar da barra superior, na conversa, no modo voz e no personagem flutuante.
- **Companheiro Ciro Interativo**: personagem animado que acompanha o uso do aplicativo, oferece dicas contextuais ao focar campos de formulário, celebra conquistas e conta com modo descanso persistente e suporte a `prefers-reduced-motion`.

### 7. Experiência Geral
- **Paleta de Comandos (`Ctrl + K`)**: busca unificada em tarefas, gastos, notas, metas, recompensas pessoais e navegação rápida.
- **Indicador de Ritmo na Navegação**: pílula discreta na barra superior com saldo de Pontos de Ritmo, sequência de dias e contador de recompensas prontas para resgate.
- **Tema Claro e Escuro nativo**: paleta quente editorial com ícones próprios em light e dark mode.
- **Desfazer exclusões**: toast animado de 10 segundos para reverter exclusões acidentais em qualquer módulo.
- **Animação em cascata (`Cascata Editorial`)**: transições suaves entre telas respeitando `prefers-reduced-motion`.

---

## Arquitetura

```mermaid
flowchart LR
  User["Usuário (Desktop / Mobile PWA)"] --> UI["Next.js 16 App Router + React 19"]
  UI --> SW["Service Worker (public/sw.js)"]
  UI --> API["Next.js Route Handlers (/api/*)"]

  API --> Gemini["Google Gemini API (Chat, Visão, Áudio e Live Voice)"]
  API --> SupaAuth["Supabase Auth + PostgreSQL (RLS)"]
  API --> SupaStorage["Supabase Storage (Mídia privada)"]

  SupaCron["Supabase pg_cron + pg_net (1 min) + Vault"] --> CronAPI["POST /api/cron/reminders"]
  CronAPI --> WebPush["Web Push (VAPID)"]
  WebPush --> SW
  SW --> User
```

### Principais decisões técnicas
- **Camada de repositório desacoplada (`src/lib/data/repository.ts`)**: abstrai o acesso a dados permitindo rodar tanto com **Supabase em produção** quanto em **modo local JSON** (`data/local-store.json`) para desenvolvimento rápido sem chaves externas.
- **Cadeia de fallback de modelos (`src/lib/ai/models.ts`)**: tenta `gemini-3.5-flash-lite` com timeout controlado e alterna automaticamente para `gemini-3.5-flash` ou `gemini-3.1-flash-lite` em caso de pico de latência ou `429/503`.
- **Atualizações otimistas (`src/context/TonyContext.tsx`)**: check-ins de hábitos, tarefas, contas e lembretes respondem instantaneamente na interface com sincronização em segundo plano e rollback em caso de falha.
- **Notificações Web Push sem custo adicional**: como o plano gratuito da Vercel limita crons a 1 execução por dia, o disparo de lembretes a cada 1 minuto é agendado via `pg_cron` + `pg_net` direto no PostgreSQL do Supabase, lendo o `CRON_SECRET` de forma segura pelo `supabase_vault`.

---

## Stack Tecnológica

| Camada | Tecnologias |
| --- | --- |
| **Frontend** | Next.js 16 (App Router + Turbopack), React 19, TypeScript 5, Tailwind CSS v4, Lucide Icons |
| **Inteligência Artificial** | `@google/genai` (`gemini-3.5-flash-lite` + fallback chain + Gemini Live para voz em tempo real) |
| **Backend & Validação** | Next.js Route Handlers, Zod, `web-push` (VAPID) |
| **Banco, Auth e Storage** | Supabase (PostgreSQL, Row Level Security, Auth, Storage, `pg_cron`, `pg_net`, `supabase_vault`) |
| **PWA & Notificações** | Web App Manifest, Service Worker (`public/sw.js`), Push API + Notifications API |
| **Hospedagem** | Vercel |

---

## Estrutura do Projeto

```text
ciro-app/
├── public/
│   ├── manifest.json                 # Configuração PWA
│   ├── sw.js                         # Service Worker para Web Push e foco ao clicar no alerta
│   ├── ciro-icon.png                 # Marca Ciro (tema claro)
│   └── ciro-icon-dark.png            # Marca Ciro (tema escuro)
├── src/
│   ├── app/
│   │   ├── api/                      # Route Handlers REST, Chat IA, Voz, Push e Crons
│   │   ├── auth/page.tsx             # Login, cadastro e recuperação de senha
│   │   ├── globals.css               # Tokens de tema claro/escuro e animações
│   │   ├── layout.tsx                # Fontes (Newsreader + Plus Jakarta Sans) e metadata PWA
│   │   └── page.tsx                  # Entrada principal do AppShell
│   ├── components/
│   │   ├── AppShell.tsx              # Navegação split desktop, barra mobile e toasts globais
│   │   ├── CiroMark.tsx              # Logotipo adaptativo ao tema ativo
│   │   ├── CiroMemoryModal.tsx       # Memória pessoal e tom do assistente
│   │   ├── CommandPalette.tsx        # Busca rápida e paleta de comandos (Ctrl+K)
│   │   ├── chat/                     # Renderização limpa de Markdown e indicador de pensamento
│   │   ├── ciro/                     # Avatar SVG customizável (CiroCharacter) e companheiro interativo
│   │   ├── finances/                 # Gráficos financeiros e painel de cartões/faturas
│   │   ├── views/                    # As 11 abas principais do aplicativo
│   │   └── voice/                    # Overlay de conversa por voz em tempo real
│   ├── context/
│   │   ├── ThemeContext.tsx          # Alternância de tema claro/escuro
│   │   └── TonyContext.tsx           # Estado global, ações otimistas, desfazer e alertas
│   ├── lib/
│   │   ├── ai/                       # Motor de chat, prompt, fallback de modelos, tools e resumo
│   │   ├── data/                     # Repositórios Supabase (principal e recompensas) + fallback local JSON
│   │   ├── finances/goal-pace.ts     # Cálculo de ritmo diário/mensal/anual das metas
│   │   ├── push/web-push-server.ts   # Envio VAPID e limpeza de inscrições expiradas
│   │   ├── resolutions/              # Helpers de cor/notas e motor anticolisão do mapa
│   │   ├── rewards/                  # Motor de Pontos de Ritmo, marcos e catálogo de cosméticos
│   │   ├── supabase/                 # Clients SSR/browser, config e storage
│   │   ├── voice/audio-io.ts         # Captura e reprodução PCM para voz ao vivo
│   │   ├── api-auth.ts               # Verificação de sessão nas rotas de API
│   │   └── notifications.ts          # Diagnóstico, registro do SW e assinatura Web Push
│   └── types/domain.ts               # Tipagens compartilhadas de todo o domínio
├── supabase/
│   ├── schema.sql                    # Schema base com tabelas e políticas RLS
│   ├── migration_etapa3_finances.sql # Contas fixas, pagamentos mensais e cartões
│   ├── migration_resolutions.sql     # Quadros, nós e conexões do Mapa de Resoluções
│   ├── migration_ciro_features.sql   # Memória IA, Web Push e Estimativas Mensais
│   └── migration_rewards.sql         # Recompensas pessoais, ledger de pontos e cosméticos do Ciro
├── next.config.ts                    # Headers de segurança (CSP, HSTS, etc.) e SW headers
└── vercel.json                       # Agendamento do resumo semanal
```

---

## Principais Rotas de API

| Grupo | Endpoints | Finalidade |
| --- | --- | --- |
| **Core & Perfil** | `GET /api/overview`, `PATCH /api/profile`, `GET /api/health` | Estado consolidado, metas/renda/memória e healthcheck |
| **IA & Voz** | `POST /api/chat`, `POST /api/briefing`, `POST /api/voice/token`, `POST /api/tools/execute` | Chat multimodal, briefing diário em cache, token Gemini Live e execução de ferramentas |
| **Finanças** | `/api/transactions`, `/api/subscriptions`, `/api/subscriptions/[id]/pay`, `/api/goals`, `/api/cards`, `/api/cards/[id]/invoice` | Lançamentos (com vínculo a contas/estimativas), contas fixas/estimativas, metas e faturas |
| **Resoluções** | `/api/resolutions/boards`, `/api/resolutions/nodes`, `/api/resolutions/edges`, `/api/resolutions/generate`, `/api/resolutions/tip` | CRUD do mapa livre, geração de rotas pela IA e dicas por sub-meta |
| **Rotina** | `/api/tasks`, `/api/reminders`, `/api/habits`, `/api/habits/[id]/toggle`, `/api/meals`, `/api/journal`, `/api/weekly-summary/generate` | Tarefas, lembretes recorrentes, hábitos, refeições, diário e resumo semanal |
| **Recompensas** | `/api/rewards`, `/api/rewards/[id]`, `/api/rewards/[id]/redeem`, `/api/rewards/cosmetics` | Recompensas pessoais, resgate de prêmios, Pontos de Ritmo e desbloqueio/equipamento de cosméticos |
| **Mídia & Push** | `GET /api/media`, `/api/push/subscribe`, `POST /api/push/test` | Proxy autenticado de mídia privada e gestão/teste de Web Push |
| **Crons** | `POST /api/cron/reminders`, `GET /api/cron/weekly-summary` | Disparo de lembretes a cada 1 min e geração semanal (autenticados via `CRON_SECRET`) |

---

## Segurança e Privacidade

- **Isolamento por usuário (RLS)**: todas as tabelas do PostgreSQL possuem políticas de Row Level Security vinculadas a `auth.uid() = user_id`.
- **Headers HTTP endurecidos (`next.config.ts`)**: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` e remoção de `X-Powered-By`.
- **Proteção contra Mass Assignment**: rotas de atualização (`PATCH`) aplicam allowlist explícita de campos permitidos antes de gravar no banco.
- **Rotas de Cron fail-closed**: `/api/cron/reminders` e `/api/cron/weekly-summary` exigem `CRON_SECRET` via Bearer Token validado em tempo constante (`crypto.timingSafeEqual`).
- **Uploads validados**: limite de tamanho (10 MB) e allowlist estrita de MIME types para imagens e áudios no chat e no proxy de mídia (`/api/media`).
- **Funções SQL seguras**: `handle_new_user` com `search_path` fixo em `public` e `EXECUTE` revogado de `PUBLIC`, `anon` e `authenticated`.

---

## Como Rodar Localmente

> **Modo local sem configuração externa**: basta rodar os comandos abaixo para testar o aplicativo imediatamente usando armazenamento local em `data/local-store.json` (nenhuma chave externa é obrigatória para experimentar a interface).

```bash
git clone https://github.com/johannsc09/Ciro.git
cd Ciro
npm install
npm run dev
```

Acesse **[http://localhost:3000](http://localhost:3000)**.

<details>
<summary><strong>Ver configuração completa (Supabase, Gemini, Web Push e Scripts)</strong></summary>

### 1. Variáveis de ambiente

Copie o arquivo de exemplo e preencha suas credenciais no `.env.local`:

```bash
cp .env.example .env.local
```

```env
GEMINI_API_KEY=sua_chave_gemini

NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_anon_key
SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key

CRON_SECRET=um_segredo_aleatorio_hex_64_chars

# Chaves VAPID para Web Push (gere com: npx web-push generate-vapid-keys)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=sua_chave_publica_vapid
VAPID_PRIVATE_KEY=sua_chave_privada_vapid
VAPID_SUBJECT=mailto:seu-email@dominio.com
```

### 2. Banco de dados no Supabase

Execute os scripts SQL da pasta `supabase/` nesta ordem no SQL Editor:
1. `supabase/schema.sql`
2. `supabase/migration_etapa3_finances.sql`
3. `supabase/migration_resolutions.sql`
4. `supabase/migration_ciro_features.sql`
5. `supabase/migration_rewards.sql`

### 3. Scripts úteis

```bash
npm run dev        # Servidor de desenvolvimento
npm run typecheck  # Verificação estrita de tipos TypeScript (tsc --noEmit)
npm run lint       # Análise estática ESLint
npm run build      # Build de produção Next.js
```

</details>

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](./LICENSE) para mais detalhes.

## Autor

Desenvolvido por **Johann**.

- **GitHub**: [github.com/johannsc09](https://github.com/johannsc09)
- **LinkedIn**: [linkedin.com/in/jorrann-santos-9a78b6439](https://www.linkedin.com/in/jorrann-santos-9a78b6439/)
