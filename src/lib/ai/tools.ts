import crypto from "node:crypto";
import { z } from "zod";
import type { FunctionDeclaration } from "@google/genai";
import type { ToolActionCard } from "@/types/domain";
import {
  clearModuleRecords,
  createCreditCard,
  createHabit,
  createJournalEntry,
  createMeal,
  createReminder,
  createResolutionBoard,
  createResolutionEdge,
  createResolutionNode,
  createSavingsGoal,
  createSubscription,
  createTask,
  createTransaction,
  createUserReward,
  deleteCreditCard,
  deleteHabit,
  deleteJournalEntry,
  deleteMeal,
  deleteReminder,
  deleteResolutionNode,
  deleteSavingsGoal,
  deleteSubscription,
  deleteTask,
  deleteTransaction,
  equipUserCosmetics,
  findAndUpdateTaskByTitle,
  getOverview,
  logHabitByName,
  redeemUserReward,
  setBillPayment,
  updateCreditCard,
  updateJournalEntry,
  updateMeal,
  updateReminder,
  updateResolutionNode,
  updateSavingsGoal,
  updateSubscription,
  updateTask,
  updateTransaction,
  updateUserProfile,
  upsertCardInvoice,
  type ClearableModule,
} from "@/lib/data/repository";
import {
  computeAiRoutePositions,
  findNearestFreeSpot,
  normalizeNodeRect,
} from "@/lib/resolutions/layout";
import { COSMETICS_CATALOG } from "@/lib/rewards/cosmetics";

interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const TOOL_SPECS: ToolSpec[] = [
  {
    name: "add_transaction",
    description:
      "Registra uma receita ou despesa financeira (pessoal ou do negócio). Use sempre que o usuário mencionar gasto, compra, pagamento ou recebimento de dinheiro.",
    parameters: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          enum: ["personal", "business"],
          description: "Escopo financeiro: 'personal' ou 'business'. Padrão: 'personal'.",
        },
        type: {
          type: "string",
          enum: ["income", "expense"],
          description: "'expense' para gasto/despesa, 'income' para receita/entrada.",
        },
        amount: { type: "number", description: "Valor em reais (número positivo)." },
        category: {
          type: "string",
          description: "Categoria curta em português (ex: Alimentação, Transporte, Moradia, Lazer, Saúde, Software, Serviços, Salário).",
        },
        description: { type: "string", description: "Descrição breve do lançamento." },
        monthly_bill_name: {
          type: "string",
          description:
            "Opcional: nome da estimativa mensal ou conta mensal à qual este gasto pertence (ex: 'Moto', 'Mercado'), para abater do orçamento mensal.",
        },
        occurred_at: { type: "string", description: "Data/hora ISO-8601 opcional." },
      },
      required: ["type", "amount", "category", "description"],
    },
  },
  {
    name: "create_savings_goal",
    description: "Cria uma nova meta de economia financeira (pessoal ou do negócio).",
    parameters: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["personal", "business"] },
        name: { type: "string", description: "Nome da meta." },
        target_amount: { type: "number", description: "Valor alvo em reais." },
        current_amount: { type: "number", description: "Valor já guardado (opcional)." },
        deadline: { type: "string", description: "Data limite YYYY-MM-DD (opcional)." },
      },
      required: ["name", "target_amount"],
    },
  },
  {
    name: "add_subscription",
    description:
      "Registra uma conta fixa mensal/anual (valor único, ex: aluguel, internet) ou uma estimativa mensal para gastos picados (ex: moto R$ 80/mês, mercado R$ 600/mês).",
    parameters: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["personal", "business"] },
        kind: {
          type: "string",
          enum: ["fixed", "budget"],
          description:
            "'fixed' para conta fixa de valor único (padrão) ou 'budget' para estimativa mensal fracionada em vários lançamentos (ex: gasolina/manutenção de moto).",
        },
        name: { type: "string", description: "Nome da conta fixa ou estimativa mensal." },
        amount: { type: "number", description: "Valor cobrado ou estimado por ciclo." },
        billing_cycle: { type: "string", enum: ["monthly", "yearly"] },
        billing_day: { type: "number", description: "Dia específico de cobrança no mês (1 a 31)." },
        category: { type: "string", description: "Categoria da conta." },
      },
      required: ["name", "amount"],
    },
  },
  {
    name: "mark_bill_paid",
    description:
      "Marca uma conta fixa/mensal como paga ou pendente no mês atual (ou mês YYYY-MM especificado). Ex: 'já paguei a internet desse mês'.",
    parameters: {
      type: "object",
      properties: {
        bill_name: { type: "string", description: "Nome ou trecho do nome da conta fixa." },
        month_key: { type: "string", description: "Mês no formato YYYY-MM (opcional, padrão mês atual)." },
        paid: { type: "boolean", description: "true para paga, false para pendente." },
      },
      required: ["bill_name", "paid"],
    },
  },
  {
    name: "create_credit_card",
    description: "Cadastra um novo cartão de crédito com limite, dia de fechamento e dia de vencimento.",
    parameters: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["personal", "business"] },
        name: { type: "string", description: "Nome do cartão (ex: Nubank, Itaú)." },
        brand: { type: "string", description: "Bandeira (Visa, Mastercard, Elo, Amex)." },
        credit_limit: { type: "number", description: "Limite do cartão em reais." },
        closing_day: { type: "number", description: "Dia de fechamento (1 a 31)." },
        due_day: { type: "number", description: "Dia de vencimento (1 a 31)." },
      },
      required: ["name", "credit_limit", "closing_day", "due_day"],
    },
  },
  {
    name: "update_card_invoice",
    description:
      "Atualiza o valor ou status (paga/aberta) da fatura mensal de um cartão de crédito. Exige confirmed=true se estiver alterando uma fatura já existente.",
    parameters: {
      type: "object",
      properties: {
        card_name: { type: "string", description: "Nome do cartão." },
        month_key: { type: "string", description: "Mês YYYY-MM (opcional, padrão mês atual)." },
        amount: { type: "number", description: "Valor da fatura em reais (opcional)." },
        paid: { type: "boolean", description: "true para paga, false para aberta (opcional)." },
        confirmed: {
          type: "boolean",
          description: "Obrigatório ser true somente após o usuário confirmar explicitamente a alteração.",
        },
      },
      required: ["card_name"],
    },
  },
  {
    name: "update_monthly_income",
    description:
      "Atualiza a renda fixa mensal (salário/pró-labore) pessoal ou do negócio. Exige confirmação explícita do usuário (confirmed=true).",
    parameters: {
      type: "object",
      properties: {
        monthly_income_personal: { type: "number", description: "Renda fixa mensal pessoal em reais." },
        monthly_income_business: { type: "number", description: "Renda fixa mensal do negócio em reais." },
        confirmed: {
          type: "boolean",
          description: "Deve ser true SOMENTE após o usuário confirmar explicitamente.",
        },
      },
      required: ["confirmed"],
    },
  },
  {
    name: "create_task",
    description: "Cria uma nova tarefa com prioridade e prazo opcional.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high"] },
        status: { type: "string", enum: ["todo", "in_progress", "done"] },
        due_date: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["title"],
    },
  },
  {
    name: "update_task_status",
    description: "Atualiza o status de uma tarefa existente (ex: marcar como concluída).",
    parameters: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        title_query: { type: "string" },
        status: { type: "string", enum: ["todo", "in_progress", "done"] },
      },
      required: ["status"],
    },
  },
  {
    name: "create_reminder",
    description: "Cria um lembrete único ou recorrente (diário, semanal ou mensal).",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        remind_at: { type: "string", description: "ISO-8601 com offset -03:00." },
        recurrence: { type: "string", enum: ["once", "daily", "weekly", "monthly"] },
      },
      required: ["title", "remind_at"],
    },
  },
  {
    name: "create_habit",
    description: "Cria um novo hábito diário ou semanal.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        frequency: { type: "string", enum: ["daily", "weekly"] },
        color: { type: "string", enum: ["emerald", "sky", "violet", "amber", "rose"] },
      },
      required: ["name"],
    },
  },
  {
    name: "log_habit",
    description: "Marca um hábito como concluído hoje (ou data YYYY-MM-DD). Se não existir, cria automaticamente.",
    parameters: {
      type: "object",
      properties: {
        habit_name: { type: "string" },
        date: { type: "string" },
      },
      required: ["habit_name"],
    },
  },
  {
    name: "log_meal",
    description: "Registra uma refeição na dieta com estimativa de calorias e macronutrientes.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        meal_type: { type: "string", enum: ["breakfast", "lunch", "dinner", "snack"] },
        calories: { type: "number" },
        protein_g: { type: "number" },
        carbs_g: { type: "number" },
        fat_g: { type: "number" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              portion: { type: "string" },
              calories: { type: "number" },
            },
            required: ["name", "portion", "calories"],
          },
        },
      },
      required: ["name", "meal_type", "calories", "protein_g", "carbs_g", "fat_g"],
    },
  },
  {
    name: "add_journal_entry",
    description: "Salva uma entrada no diário pessoal ou anotação rápida.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        content: { type: "string" },
        entry_type: { type: "string", enum: ["journal", "note"] },
        mood: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["content"],
    },
  },
  {
    name: "edit_record",
    description:
      "Edita um registro existente de qualquer módulo do site (lançamento, conta fixa, meta, cartão, tarefa, lembrete, refeição ou nota). OBRIGATÓRIO: só envie confirmed=true depois que o usuário confirmar explicitamente a alteração.",
    parameters: {
      type: "object",
      properties: {
        entity_type: {
          type: "string",
          enum: [
            "transaction",
            "subscription",
            "savings_goal",
            "credit_card",
            "task",
            "reminder",
            "meal",
            "journal",
          ],
        },
        id: { type: "string", description: "ID do registro (se conhecido)." },
        search_query: {
          type: "string",
          description: "Trecho do nome/descrição/título para localizar o registro.",
        },
        updates: {
          type: "object",
          description:
            "Campos a alterar (ex: amount, description, category, scope, type, name, billingDay, targetAmount, currentAmount, title, priority, status, dueDate, remindAt, completed, calories, content, mood).",
        },
        confirmed: {
          type: "boolean",
          description: "Deve ser true SOMENTE após o usuário confirmar explicitamente a edição.",
        },
      },
      required: ["entity_type", "updates", "confirmed"],
    },
  },
  {
    name: "delete_record",
    description:
      "Exclui um registro específico de qualquer módulo do site. OBRIGATÓRIO: só envie confirmed=true depois que o usuário confirmar explicitamente a exclusão.",
    parameters: {
      type: "object",
      properties: {
        entity_type: {
          type: "string",
          enum: [
            "transaction",
            "subscription",
            "savings_goal",
            "credit_card",
            "task",
            "reminder",
            "habit",
            "meal",
            "journal",
            "resolution_node",
          ],
        },
        id: { type: "string", description: "ID do registro (se conhecido)." },
        search_query: {
          type: "string",
          description: "Trecho do nome/descrição/título para localizar o item.",
        },
        confirmed: {
          type: "boolean",
          description: "Deve ser true SOMENTE após o usuário confirmar explicitamente a exclusão.",
        },
      },
      required: ["entity_type", "confirmed"],
    },
  },
  {
    name: "clear_module_records",
    description:
      "Apaga TODOS os registros de um módulo específico (ex: apagar todos os lançamentos de finanças). OBRIGATÓRIO: só envie confirmed=true depois que o usuário confirmar explicitamente que deseja apagar tudo.",
    parameters: {
      type: "object",
      properties: {
        target_module: {
          type: "string",
          enum: [
            "transactions",
            "subscriptions",
            "savings_goals",
            "credit_cards",
            "tasks",
            "reminders",
            "habits",
            "meals",
            "journal_entries",
          ],
        },
        confirmed: {
          type: "boolean",
          description: "Deve ser true SOMENTE após o usuário confirmar explicitamente que quer apagar todos os itens.",
        },
      },
      required: ["target_module", "confirmed"],
    },
  },
  {
    name: "create_resolution",
    description:
      "Cria uma Meta Principal na aba Resoluções (mapa visual) e, opcionalmente, já cria e conecta sub-metas passo a passo apontando para ela.",
    parameters: {
      type: "object",
      properties: {
        board_title: {
          type: "string",
          description: "Nome do quadro (ex: '2027', 'Carreira'). Se omitido, usa o primeiro quadro existente ou cria 'Resoluções 2027'.",
        },
        title: { type: "string", description: "Título da Meta Principal." },
        notes: { type: "string", description: "Detalhes opcionais." },
        category: { type: "string", description: "Categoria (ex: Finanças, Carreira, Saúde, Pessoal)." },
        sub_goals: {
          type: "array",
          items: { type: "string" },
          description: "Lista opcional de sub-metas em ordem cadenciada que serão conectadas por setas até a Meta Principal.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "toggle_resolution_node",
    description:
      "Marca uma meta ou sub-meta da aba Resoluções como concluída ou pendente.",
    parameters: {
      type: "object",
      properties: {
        title_query: { type: "string", description: "Trecho do título da meta/sub-meta." },
        completed: { type: "boolean", description: "true para concluir, false para reabrir." },
      },
      required: ["title_query", "completed"],
    },
  },
  {
    name: "create_reward",
    description:
      "Cria uma recompensa pessoal na aba Recompensas para o usuário resgatar com Pontos de Ritmo ou ao concluir uma Resolução específica.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Nome da recompensa (ex: Jantar especial, Café artesanal)." },
        description: { type: "string", description: "Descrição opcional." },
        cost_points: { type: "number", description: "Custo em Pontos de Ritmo (ex: 80, 200, 450). Use 0 se for vinculada apenas a uma resolução." },
        repeatable: { type: "boolean", description: "true se puder resgatar várias vezes, false se for única." },
        pinned: { type: "boolean", description: "true para fixar como Próximo Alvo na tela Agora." },
        category: {
          type: "string",
          enum: ["pausa", "mimo", "experiencia", "compra", "geral"],
        },
        linked_resolution_query: {
          type: "string",
          description: "Opcional: trecho do título de uma meta em Resoluções para vincular a recompensa.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "redeem_reward",
    description:
      "Resgata uma recompensa pessoal disponível quando o usuário solicitar explicitamente.",
    parameters: {
      type: "object",
      properties: {
        title_query: { type: "string", description: "Trecho do nome da recompensa a resgatar." },
      },
      required: ["title_query"],
    },
  },
  {
    name: "equip_ciro_cosmetic",
    description:
      "Equipa ou remove um cosmético já desbloqueado no personagem do Ciro (ex: Boina Editorial, Fone Studio, Cachecol Terracota, Armação Dourada).",
    parameters: {
      type: "object",
      properties: {
        cosmetic_query: {
          type: "string",
          description: "Nome do cosmético (ou 'classico' para remover todos).",
        },
        equip: {
          type: "boolean",
          description: "true para equipar (padrão), false para remover o item.",
        },
      },
      required: ["cosmetic_query"],
    },
  },
  {
    name: "get_overview",
    description:
      "Consulta os dados reais do usuário (finanças, contas fixas, cartões, faturas, tarefas, lembretes, hábitos, dieta, diário, resoluções ou recompensas/pontos/cosméticos) para responder perguntas ou localizar itens antes de editar/excluir.",
    parameters: {
      type: "object",
      properties: {
        module: {
          type: "string",
          enum: ["all", "finances", "resolutions", "tasks", "reminders", "habits", "diet", "journal", "rewards"],
        },
      },
      required: ["module"],
    },
  },
];

export function getInteractionsTools() {
  return TOOL_SPECS.map((spec) => ({
    type: "function" as const,
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
  }));
}

export function getLiveFunctionDeclarations(): FunctionDeclaration[] {
  return TOOL_SPECS.map((spec) => ({
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters as FunctionDeclaration["parameters"],
  }));
}

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function currentMonthKeyBR(): string {
  return new Date()
    .toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
    .slice(0, 7);
}

const mealTypeLabels: Record<string, string> = {
  breakfast: "Café da manhã",
  lunch: "Almoço",
  dinner: "Jantar",
  snack: "Lanche",
};

const priorityLabels: Record<string, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

const moduleClearLabels: Record<ClearableModule, { label: string; nav: ToolActionCard["module"] }> = {
  transactions: { label: "lançamentos financeiros", nav: "finances" },
  subscriptions: { label: "contas fixas/mensais", nav: "finances" },
  savings_goals: { label: "metas de economia", nav: "finances" },
  credit_cards: { label: "cartões de crédito", nav: "finances" },
  tasks: { label: "tarefas", nav: "tasks" },
  reminders: { label: "lembretes", nav: "reminders" },
  habits: { label: "hábitos", nav: "habits" },
  meals: { label: "refeições da dieta", nav: "diet" },
  journal_entries: { label: "anotações do diário", nav: "journal" },
};

const addTxSchema = z.object({
  scope: z.enum(["personal", "business"]).default("personal"),
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number().nonnegative(),
  category: z.string().default("Outros"),
  description: z.string().min(1),
  monthly_bill_name: z.string().optional(),
  occurred_at: z.string().optional(),
});

const savingsGoalSchema = z.object({
  scope: z.enum(["personal", "business"]).default("personal"),
  name: z.string().min(1),
  target_amount: z.coerce.number().positive(),
  current_amount: z.coerce.number().nonnegative().optional(),
  deadline: z.string().optional(),
});

const subscriptionSchema = z.object({
  scope: z.enum(["personal", "business"]).default("personal"),
  kind: z.enum(["fixed", "budget"]).default("fixed"),
  name: z.string().min(1),
  amount: z.coerce.number().nonnegative(),
  billing_cycle: z.enum(["monthly", "yearly"]).default("monthly"),
  billing_day: z.coerce.number().int().min(1).max(31).default(1),
  category: z.string().default("Assinaturas"),
});

const markBillPaidSchema = z.object({
  bill_name: z.string().min(1),
  month_key: z.string().optional(),
  paid: z.boolean(),
});

const createCardSchema = z.object({
  scope: z.enum(["personal", "business"]).default("personal"),
  name: z.string().min(1),
  brand: z.string().default("Mastercard"),
  credit_limit: z.coerce.number().nonnegative(),
  closing_day: z.coerce.number().int().min(1).max(31),
  due_day: z.coerce.number().int().min(1).max(31),
});

const updateInvoiceSchema = z.object({
  card_name: z.string().min(1),
  month_key: z.string().optional(),
  amount: z.coerce.number().nonnegative().optional(),
  paid: z.boolean().optional(),
  confirmed: z.boolean().optional(),
});

const updateIncomeSchema = z.object({
  monthly_income_personal: z.coerce.number().nonnegative().optional(),
  monthly_income_business: z.coerce.number().nonnegative().optional(),
  confirmed: z.boolean().default(false),
});

const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(""),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  status: z.enum(["todo", "in_progress", "done"]).default("todo"),
  due_date: z.string().nullable().optional(),
});

const updateTaskSchema = z.object({
  task_id: z.string().optional(),
  title_query: z.string().optional(),
  status: z.enum(["todo", "in_progress", "done"]),
});

const reminderSchema = z.object({
  title: z.string().min(1),
  remind_at: z.string().min(1),
  recurrence: z.enum(["once", "daily", "weekly", "monthly"]).default("once"),
});

const createHabitSchema = z.object({
  name: z.string().min(1),
  frequency: z.enum(["daily", "weekly"]).default("daily"),
  color: z.string().default("emerald"),
});

const logHabitSchema = z.object({
  habit_name: z.string().min(1),
  date: z.string().optional(),
});

const logMealSchema = z.object({
  name: z.string().min(1),
  meal_type: z.enum(["breakfast", "lunch", "dinner", "snack"]).default("lunch"),
  calories: z.coerce.number().nonnegative(),
  protein_g: z.coerce.number().nonnegative().default(0),
  carbs_g: z.coerce.number().nonnegative().default(0),
  fat_g: z.coerce.number().nonnegative().default(0),
  items: z
    .array(
      z.object({
        name: z.string(),
        portion: z.string().default("1 porção"),
        calories: z.coerce.number().nonnegative(),
      })
    )
    .default([]),
});

const journalSchema = z.object({
  title: z.string().default(""),
  content: z.string().min(1),
  entry_type: z.enum(["journal", "note"]).default("note"),
  mood: z.string().default("neutro"),
  tags: z.array(z.string()).default([]),
});

const editRecordSchema = z.object({
  entity_type: z.enum([
    "transaction",
    "subscription",
    "savings_goal",
    "credit_card",
    "task",
    "reminder",
    "meal",
    "journal",
  ]),
  id: z.string().optional(),
  search_query: z.string().optional(),
  updates: z.record(z.string(), z.unknown()),
  confirmed: z.boolean().default(false),
});

const deleteRecordSchema = z.object({
  entity_type: z.enum([
    "transaction",
    "subscription",
    "savings_goal",
    "credit_card",
    "task",
    "reminder",
    "habit",
    "meal",
    "journal",
    "resolution_node",
  ]),
  id: z.string().optional(),
  search_query: z.string().optional(),
  confirmed: z.boolean().default(false),
});

const clearModuleSchema = z.object({
  target_module: z.enum([
    "transactions",
    "subscriptions",
    "savings_goals",
    "credit_cards",
    "tasks",
    "reminders",
    "habits",
    "meals",
    "journal_entries",
  ]),
  confirmed: z.boolean().default(false),
});

const overviewQuerySchema = z.object({
  module: z
    .enum([
      "all",
      "finances",
      "resolutions",
      "tasks",
      "reminders",
      "habits",
      "diet",
      "journal",
      "rewards",
    ])
    .default("all"),
});

const createRewardToolSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(""),
  cost_points: z.coerce.number().int().min(0).max(100000).default(200),
  repeatable: z.boolean().default(true),
  pinned: z.boolean().default(false),
  category: z
    .enum(["pausa", "mimo", "experiencia", "compra", "geral"])
    .default("mimo"),
  linked_resolution_query: z.string().optional(),
});

const redeemRewardToolSchema = z.object({
  title_query: z.string().min(1),
});

const equipCosmeticToolSchema = z.object({
  cosmetic_query: z.string().min(1),
  equip: z.boolean().default(true),
});

const createResolutionSchema = z.object({
  board_title: z.string().optional(),
  title: z.string().min(1),
  notes: z.string().default(""),
  category: z.string().default("Pessoal"),
  sub_goals: z.array(z.string()).default([]),
});

const toggleResolutionSchema = z.object({
  title_query: z.string().min(1),
  completed: z.boolean(),
});

export interface ToolExecutionContext {
  mealImageUrl?: string | null;
}

export async function executeTool(
  userId: string,
  name: string,
  rawArgs: Record<string, unknown>,
  context?: ToolExecutionContext
): Promise<{ result: Record<string, unknown>; actionCard?: ToolActionCard }> {
  switch (name) {
    case "add_transaction": {
      const parsed = addTxSchema.parse(rawArgs);
      let linkedSubId: string | null = null;
      let linkedSubName: string | null = null;
      if (parsed.type === "expense" && parsed.monthly_bill_name?.trim()) {
        const overview = await getOverview(userId, {
          storageMode: "local",
          aiMode: "demo",
          authenticated: true,
        });
        const needle = parsed.monthly_bill_name.trim().toLowerCase();
        const match = overview.subscriptions.find(
          (s) =>
            s.active &&
            (s.name.toLowerCase().includes(needle) ||
              needle.includes(s.name.toLowerCase()))
        );
        if (match) {
          linkedSubId = match.id;
          linkedSubName = match.name;
        }
      }

      const tx = await createTransaction(userId, {
        scope: parsed.scope,
        type: parsed.type,
        amount: parsed.amount,
        category: parsed.category,
        description: parsed.description,
        subscriptionId: linkedSubId,
        occurredAt: parsed.occurred_at,
      });
      const sign = tx.type === "income" ? "+" : "-";
      return {
        result: { ok: true, transaction: tx, linkedMonthlyBill: linkedSubName },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `${tx.type === "income" ? "Receita" : "Despesa"}: ${tx.description}`,
          subtitle: linkedSubName
            ? `${tx.category} • Conta: ${linkedSubName}`
            : `${tx.category} • ${tx.scope === "business" ? "Negócio" : "Pessoal"}`,
          badge: `${sign} ${formatBRL(tx.amount)}`,
          entityType: "transaction",
          entityId: tx.id,
        },
      };
    }

    case "create_savings_goal": {
      const parsed = savingsGoalSchema.parse(rawArgs);
      const goal = await createSavingsGoal(userId, {
        scope: parsed.scope,
        name: parsed.name,
        targetAmount: parsed.target_amount,
        currentAmount: parsed.current_amount ?? 0,
        deadline: parsed.deadline ?? null,
      });
      return {
        result: { ok: true, goal },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Meta: ${goal.name}`,
          subtitle: `${goal.scope === "business" ? "Negócio" : "Pessoal"}`,
          badge: formatBRL(goal.targetAmount),
          entityType: "savings_goal",
          entityId: goal.id,
        },
      };
    }

    case "add_subscription": {
      const parsed = subscriptionSchema.parse(rawArgs);
      const sub = await createSubscription(userId, {
        scope: parsed.scope,
        kind: parsed.kind,
        name: parsed.name,
        amount: parsed.amount,
        billingCycle: parsed.billing_cycle,
        billingDay: parsed.billing_day,
        category: parsed.category,
      });
      const isBudget = sub.kind === "budget";
      return {
        result: { ok: true, subscription: sub },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `${isBudget ? "Estimativa mensal" : "Conta fixa"}: ${sub.name}`,
          subtitle: isBudget
            ? `Gastos fracionados • ${sub.billingCycle === "yearly" ? "Anual" : "Mensal"}`
            : `Todo dia ${sub.billingDay} • ${sub.billingCycle === "yearly" ? "Anual" : "Mensal"}`,
          badge: formatBRL(sub.amount),
          entityType: "subscription",
          entityId: sub.id,
        },
      };
    }

    case "mark_bill_paid": {
      const parsed = markBillPaidSchema.parse(rawArgs);
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const q = parsed.bill_name.toLowerCase();
      const bill = overview.subscriptions.find((s) =>
        s.name.toLowerCase().includes(q)
      );
      if (!bill) {
        return {
          result: {
            ok: false,
            error: `Conta fixa "${parsed.bill_name}" não encontrada.`,
          },
        };
      }
      const mk = parsed.month_key || currentMonthKeyBR();
      const payment = await setBillPayment(userId, bill.id, mk, parsed.paid);
      return {
        result: { ok: true, bill: bill.name, payment },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Conta ${parsed.paid ? "paga" : "pendente"}: ${bill.name}`,
          subtitle: `Mês ${mk} • Dia ${bill.billingDay}`,
          badge: formatBRL(bill.amount),
          entityType: "subscription",
          entityId: bill.id,
        },
      };
    }

    case "create_credit_card": {
      const parsed = createCardSchema.parse(rawArgs);
      const card = await createCreditCard(userId, {
        scope: parsed.scope,
        name: parsed.name,
        brand: parsed.brand,
        creditLimit: parsed.credit_limit,
        closingDay: parsed.closing_day,
        dueDay: parsed.due_day,
      });
      return {
        result: { ok: true, card },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Cartão: ${card.name}`,
          subtitle: `Fecha dia ${card.closingDay} • Vence dia ${card.dueDay}`,
          badge: formatBRL(card.creditLimit),
          entityType: "overview",
        },
      };
    }

    case "update_card_invoice": {
      const parsed = updateInvoiceSchema.parse(rawArgs);
      if (!parsed.confirmed) {
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            message: `Peça confirmação ao usuário antes de alterar a fatura do cartão "${parsed.card_name}".`,
          },
        };
      }
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const q = parsed.card_name.toLowerCase();
      const card = overview.creditCards.find((c) =>
        c.name.toLowerCase().includes(q)
      );
      if (!card) {
        return {
          result: {
            ok: false,
            error: `Cartão "${parsed.card_name}" não encontrado.`,
          },
        };
      }
      const mk = parsed.month_key || currentMonthKeyBR();
      const inv = await upsertCardInvoice(userId, card.id, mk, {
        amount: parsed.amount,
        paid: parsed.paid,
      });
      return {
        result: { ok: true, card: card.name, invoice: inv },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Fatura ${card.name} (${mk})`,
          subtitle: inv.paid ? "Marcada como paga" : "Fatura em aberto",
          badge: formatBRL(inv.amount),
          entityType: "overview",
        },
      };
    }

    case "update_monthly_income": {
      const parsed = updateIncomeSchema.parse(rawArgs);
      if (!parsed.confirmed) {
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            message:
              "Peça confirmação explícita ao usuário antes de alterar a renda fixa mensal.",
          },
        };
      }
      const profile = await updateUserProfile(userId, {
        monthlyIncomePersonal: parsed.monthly_income_personal,
        monthlyIncomeBusiness: parsed.monthly_income_business,
      });
      return {
        result: { ok: true, profile },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: "Renda fixa mensal atualizada",
          subtitle: `Pessoal: ${formatBRL(profile.monthlyIncomePersonal)} • Negócio: ${formatBRL(profile.monthlyIncomeBusiness)}`,
          badge: formatBRL(
            profile.monthlyIncomePersonal + profile.monthlyIncomeBusiness
          ),
          entityType: "overview",
        },
      };
    }

    case "create_task": {
      const parsed = createTaskSchema.parse(rawArgs);
      const task = await createTask(userId, {
        title: parsed.title,
        description: parsed.description,
        priority: parsed.priority,
        status: parsed.status,
        dueDate: parsed.due_date ?? null,
      });
      return {
        result: { ok: true, task },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "tasks",
          title: `Tarefa: ${task.title}`,
          subtitle: task.dueDate ? `Prazo: ${task.dueDate}` : "Sem prazo definido",
          badge: `Prioridade ${priorityLabels[task.priority] ?? task.priority}`,
          entityType: "task",
          entityId: task.id,
        },
      };
    }

    case "update_task_status": {
      const parsed = updateTaskSchema.parse(rawArgs);
      let updated = null;
      if (parsed.task_id) {
        updated = await updateTask(userId, parsed.task_id, {
          status: parsed.status,
        });
      } else if (parsed.title_query) {
        updated = await findAndUpdateTaskByTitle(
          userId,
          parsed.title_query,
          parsed.status
        );
      }
      if (!updated) {
        return { result: { ok: false, error: "Tarefa não encontrada" } };
      }
      const statusLabel =
        updated.status === "done"
          ? "Concluída"
          : updated.status === "in_progress"
            ? "Em andamento"
            : "A fazer";
      return {
        result: { ok: true, task: updated },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "tasks",
          title: `Tarefa atualizada: ${updated.title}`,
          subtitle: `Status alterado para ${statusLabel}`,
          badge: statusLabel,
          entityType: "task",
          entityId: updated.id,
        },
      };
    }

    case "create_reminder": {
      const parsed = reminderSchema.parse(rawArgs);
      const reminder = await createReminder(userId, {
        title: parsed.title,
        remindAt: parsed.remind_at,
        recurrence: parsed.recurrence,
      });
      const dtLabel = new Date(reminder.remindAt).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
      const recLabel =
        reminder.recurrence === "once"
          ? "Único"
          : reminder.recurrence === "daily"
            ? "Diário"
            : reminder.recurrence === "weekly"
              ? "Semanal"
              : "Mensal";
      return {
        result: { ok: true, reminder },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "reminders",
          title: `Lembrete: ${reminder.title}`,
          subtitle: `${dtLabel} • ${recLabel}`,
          badge: dtLabel,
          entityType: "reminder",
          entityId: reminder.id,
        },
      };
    }

    case "create_habit": {
      const parsed = createHabitSchema.parse(rawArgs);
      const habit = await createHabit(userId, {
        name: parsed.name,
        frequency: parsed.frequency,
        color: parsed.color,
      });
      return {
        result: { ok: true, habit },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "habits",
          title: `Novo hábito: ${habit.name}`,
          subtitle: habit.frequency === "daily" ? "Diário" : "Semanal",
          badge: "Criado",
          entityType: "habit",
          entityId: habit.id,
        },
      };
    }

    case "log_habit": {
      const parsed = logHabitSchema.parse(rawArgs);
      const { habit } = await logHabitByName(
        userId,
        parsed.habit_name,
        parsed.date
      );
      return {
        result: { ok: true, habit },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "habits",
          title: `Hábito feito: ${habit.name}`,
          subtitle: `Sequência atual: ${habit.streak} ${habit.streak === 1 ? "dia" : "dias"}`,
          badge: `${habit.streak}d 🔥`,
          entityType: "habit_log",
          entityId: habit.id,
        },
      };
    }

    case "log_meal": {
      const parsed = logMealSchema.parse(rawArgs);
      const meal = await createMeal(userId, {
        name: parsed.name,
        mealType: parsed.meal_type,
        calories: parsed.calories,
        proteinG: parsed.protein_g,
        carbsG: parsed.carbs_g,
        fatG: parsed.fat_g,
        items: parsed.items,
        imageUrl: context?.mealImageUrl ?? null,
      });
      return {
        result: { ok: true, meal },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "diet",
          title: `${mealTypeLabels[meal.mealType] ?? "Refeição"}: ${meal.name}`,
          subtitle: `P: ${meal.proteinG}g • C: ${meal.carbsG}g • G: ${meal.fatG}g`,
          badge: `${meal.calories} kcal`,
          entityType: "meal",
          entityId: meal.id,
        },
      };
    }

    case "add_journal_entry": {
      const parsed = journalSchema.parse(rawArgs);
      const entry = await createJournalEntry(userId, {
        title: parsed.title,
        content: parsed.content,
        entryType: parsed.entry_type,
        mood: parsed.mood,
        tags: parsed.tags,
      });
      return {
        result: { ok: true, entry },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "journal",
          title:
            entry.title ||
            (entry.entryType === "journal" ? "Entrada no Diário" : "Anotação Rápida"),
          subtitle: entry.content.slice(0, 72),
          badge: entry.mood,
          entityType: "journal",
          entityId: entry.id,
        },
      };
    }

    // --- EDIÇÃO UNIVERSAL (COM CONFIRMAÇÃO OBRIGATÓRIA) ---
    case "edit_record": {
      const parsed = editRecordSchema.parse(rawArgs);
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const q = (parsed.search_query ?? "").toLowerCase();
      const u = parsed.updates;

      if (!parsed.confirmed) {
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            message:
              "Ação bloqueada por segurança: explique ao usuário exatamente qual registro será editado e quais novos valores serão aplicados, e peça confirmação explícita antes de chamar edit_record com confirmed=true.",
          },
        };
      }

      switch (parsed.entity_type) {
        case "transaction": {
          const item =
            overview.transactions.find((t) => t.id === parsed.id) ??
            overview.transactions.find((t) =>
              t.description.toLowerCase().includes(q)
            );
          if (!item) return { result: { ok: false, error: "Lançamento não encontrado." } };
          const updated = await updateTransaction(userId, item.id, {
            description: typeof u.description === "string" ? u.description : undefined,
            category: typeof u.category === "string" ? u.category : undefined,
            amount: u.amount !== undefined ? Number(u.amount) : undefined,
            type: u.type === "income" || u.type === "expense" ? u.type : undefined,
            scope: u.scope === "personal" || u.scope === "business" ? u.scope : undefined,
            occurredAt: typeof u.occurredAt === "string" ? u.occurredAt : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "finances",
                  title: `Editado: ${updated.description}`,
                  subtitle: updated.category,
                  badge: formatBRL(updated.amount),
                  entityType: "transaction",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "subscription": {
          const item =
            overview.subscriptions.find((s) => s.id === parsed.id) ??
            overview.subscriptions.find((s) => s.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Conta fixa não encontrada." } };
          const updated = await updateSubscription(userId, item.id, {
            name: typeof u.name === "string" ? u.name : undefined,
            amount: u.amount !== undefined ? Number(u.amount) : undefined,
            billingDay: u.billingDay !== undefined ? Number(u.billingDay) : undefined,
            category: typeof u.category === "string" ? u.category : undefined,
            active: typeof u.active === "boolean" ? u.active : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "finances",
                  title: `Conta editada: ${updated.name}`,
                  subtitle: `Dia ${updated.billingDay}`,
                  badge: formatBRL(updated.amount),
                  entityType: "subscription",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "savings_goal": {
          const item =
            overview.savingsGoals.find((g) => g.id === parsed.id) ??
            overview.savingsGoals.find((g) => g.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Meta não encontrada." } };
          const updated = await updateSavingsGoal(userId, item.id, {
            name: typeof u.name === "string" ? u.name : undefined,
            targetAmount: u.targetAmount !== undefined ? Number(u.targetAmount) : undefined,
            currentAmount: u.currentAmount !== undefined ? Number(u.currentAmount) : undefined,
            deadline: typeof u.deadline === "string" ? u.deadline : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "finances",
                  title: `Meta editada: ${updated.name}`,
                  subtitle: `Guardado: ${formatBRL(updated.currentAmount)}`,
                  badge: formatBRL(updated.targetAmount),
                  entityType: "savings_goal",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "credit_card": {
          const item =
            overview.creditCards.find((c) => c.id === parsed.id) ??
            overview.creditCards.find((c) => c.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Cartão não encontrado." } };
          const updated = await updateCreditCard(userId, item.id, {
            name: typeof u.name === "string" ? u.name : undefined,
            creditLimit: u.creditLimit !== undefined ? Number(u.creditLimit) : undefined,
            closingDay: u.closingDay !== undefined ? Number(u.closingDay) : undefined,
            dueDay: u.dueDay !== undefined ? Number(u.dueDay) : undefined,
          });
          return { result: { ok: true, updated } };
        }
        case "task": {
          const item =
            overview.tasks.find((t) => t.id === parsed.id) ??
            overview.tasks.find((t) => t.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Tarefa não encontrada." } };
          const updated = await updateTask(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            description: typeof u.description === "string" ? u.description : undefined,
            priority:
              u.priority === "low" || u.priority === "medium" || u.priority === "high"
                ? u.priority
                : undefined,
            status:
              u.status === "todo" || u.status === "in_progress" || u.status === "done"
                ? u.status
                : undefined,
            dueDate: typeof u.dueDate === "string" ? u.dueDate : undefined,
          });
          return { result: { ok: true, updated } };
        }
        case "reminder": {
          const item =
            overview.reminders.find((r) => r.id === parsed.id) ??
            overview.reminders.find((r) => r.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Lembrete não encontrado." } };
          const updated = await updateReminder(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            remindAt: typeof u.remindAt === "string" ? u.remindAt : undefined,
            completed: typeof u.completed === "boolean" ? u.completed : undefined,
          });
          return { result: { ok: true, updated } };
        }
        case "meal": {
          const item =
            overview.meals.find((m) => m.id === parsed.id) ??
            overview.meals.find((m) => m.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Refeição não encontrada." } };
          const updated = await updateMeal(userId, item.id, {
            name: typeof u.name === "string" ? u.name : undefined,
            calories: u.calories !== undefined ? Number(u.calories) : undefined,
            proteinG: u.proteinG !== undefined ? Number(u.proteinG) : undefined,
            carbsG: u.carbsG !== undefined ? Number(u.carbsG) : undefined,
            fatG: u.fatG !== undefined ? Number(u.fatG) : undefined,
          });
          return { result: { ok: true, updated } };
        }
        case "journal": {
          const item =
            overview.journalEntries.find((j) => j.id === parsed.id) ??
            overview.journalEntries.find(
              (j) =>
                j.title.toLowerCase().includes(q) ||
                j.content.toLowerCase().includes(q)
            );
          if (!item) return { result: { ok: false, error: "Anotação não encontrada." } };
          const updated = await updateJournalEntry(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            content: typeof u.content === "string" ? u.content : undefined,
            mood: typeof u.mood === "string" ? u.mood : undefined,
          });
          return { result: { ok: true, updated } };
        }
      }
    }

    // --- EXCLUSÃO INDIVIDUAL (COM CONFIRMAÇÃO OBRIGATÓRIA) ---
    case "delete_record": {
      const parsed = deleteRecordSchema.parse(rawArgs);
      if (!parsed.confirmed) {
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            message:
              "Ação bloqueada por segurança: informe ao usuário qual item será excluído e peça confirmação explícita antes de chamar delete_record com confirmed=true.",
          },
        };
      }
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const q = (parsed.search_query ?? "").toLowerCase();

      switch (parsed.entity_type) {
        case "transaction": {
          const item =
            overview.transactions.find((t) => t.id === parsed.id) ??
            overview.transactions.find((t) => t.description.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Lançamento não encontrado." } };
          await deleteTransaction(userId, item.id);
          return { result: { ok: true, deleted: item.description } };
        }
        case "subscription": {
          const item =
            overview.subscriptions.find((s) => s.id === parsed.id) ??
            overview.subscriptions.find((s) => s.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Conta fixa não encontrada." } };
          await deleteSubscription(userId, item.id);
          return { result: { ok: true, deleted: item.name } };
        }
        case "savings_goal": {
          const item =
            overview.savingsGoals.find((g) => g.id === parsed.id) ??
            overview.savingsGoals.find((g) => g.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Meta não encontrada." } };
          await deleteSavingsGoal(userId, item.id);
          return { result: { ok: true, deleted: item.name } };
        }
        case "credit_card": {
          const item =
            overview.creditCards.find((c) => c.id === parsed.id) ??
            overview.creditCards.find((c) => c.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Cartão não encontrado." } };
          await deleteCreditCard(userId, item.id);
          return { result: { ok: true, deleted: item.name } };
        }
        case "task": {
          const item =
            overview.tasks.find((t) => t.id === parsed.id) ??
            overview.tasks.find((t) => t.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Tarefa não encontrada." } };
          await deleteTask(userId, item.id);
          return { result: { ok: true, deleted: item.title } };
        }
        case "reminder": {
          const item =
            overview.reminders.find((r) => r.id === parsed.id) ??
            overview.reminders.find((r) => r.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Lembrete não encontrado." } };
          await deleteReminder(userId, item.id);
          return { result: { ok: true, deleted: item.title } };
        }
        case "habit": {
          const item =
            overview.habits.find((h) => h.id === parsed.id) ??
            overview.habits.find((h) => h.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Hábito não encontrado." } };
          await deleteHabit(userId, item.id);
          return { result: { ok: true, deleted: item.name } };
        }
        case "meal": {
          const item =
            overview.meals.find((m) => m.id === parsed.id) ??
            overview.meals.find((m) => m.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Refeição não encontrada." } };
          await deleteMeal(userId, item.id);
          return { result: { ok: true, deleted: item.name } };
        }
        case "journal": {
          const item =
            overview.journalEntries.find((j) => j.id === parsed.id) ??
            overview.journalEntries.find(
              (j) =>
                j.title.toLowerCase().includes(q) ||
                j.content.toLowerCase().includes(q)
            );
          if (!item) return { result: { ok: false, error: "Anotação não encontrada." } };
          await deleteJournalEntry(userId, item.id);
          return { result: { ok: true, deleted: item.title || item.content.slice(0, 40) } };
        }
        case "resolution_node": {
          const item =
            overview.resolutionNodes.find((n) => n.id === parsed.id) ??
            overview.resolutionNodes.find((n) => n.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Meta/resolução não encontrada." } };
          await deleteResolutionNode(userId, item.id);
          return { result: { ok: true, deleted: item.title } };
        }
      }
    }

    // --- LIMPEZA EM MASSA DE UM MÓDULO (COM CONFIRMAÇÃO OBRIGATÓRIA) ---
    case "clear_module_records": {
      const parsed = clearModuleSchema.parse(rawArgs);
      const info = moduleClearLabels[parsed.target_module];
      if (!parsed.confirmed) {
        const overview = await getOverview(userId, {
          storageMode: "local",
          aiMode: "gemini",
          authenticated: true,
        });
        const countMap: Record<ClearableModule, number> = {
          transactions: overview.transactions.length,
          subscriptions: overview.subscriptions.length,
          savings_goals: overview.savingsGoals.length,
          credit_cards: overview.creditCards.length,
          tasks: overview.tasks.length,
          reminders: overview.reminders.length,
          habits: overview.habits.length,
          meals: overview.meals.length,
          journal_entries: overview.journalEntries.length,
        };
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            count: countMap[parsed.target_module],
            message: `Ação bloqueada por segurança: avise ao usuário que existem ${countMap[parsed.target_module]} ${info.label} e peça confirmação explícita antes de chamar clear_module_records com confirmed=true.`,
          },
        };
      }

      const removedCount = await clearModuleRecords(userId, parsed.target_module);
      return {
        result: { ok: true, removedCount, module: parsed.target_module },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: info.nav,
          title: `Limpeza concluída: ${info.label}`,
          subtitle: `${removedCount} registros removidos`,
          badge: `-${removedCount}`,
          entityType: "overview",
        },
      };
    }

    case "create_resolution": {
      const parsed = createResolutionSchema.parse(rawArgs);
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });

      let board = parsed.board_title
        ? overview.resolutionBoards.find((b) =>
            b.title.toLowerCase().includes(parsed.board_title!.toLowerCase())
          )
        : overview.resolutionBoards[0];

      if (!board) {
        board = await createResolutionBoard(userId, {
          title: parsed.board_title?.trim() || "Resoluções 2027",
        });
      }

      const boardExistingNodes = overview.resolutionNodes.filter(
        (n) => n.boardId === board.id
      );
      const occupied = boardExistingNodes.map((n) => normalizeNodeRect(n));
      const mainW = 280;
      const mainH = 160;
      const prefMainX = parsed.sub_goals.length > 0 ? 740 : 280;
      const prefMainY = 180;
      const mainSpot = findNearestFreeSpot(
        prefMainX,
        prefMainY,
        mainW,
        mainH,
        occupied
      );

      const mainNode = await createResolutionNode(userId, {
        boardId: board.id,
        title: parsed.title,
        notes: parsed.notes,
        kind: "main",
        category: parsed.category,
        color: "emerald",
        x: mainSpot.x,
        y: mainSpot.y,
        width: mainW,
        height: mainH,
      });

      const subPositions = computeAiRoutePositions({
        parent: {
          x: mainNode.x,
          y: mainNode.y,
          width: mainNode.width,
          height: mainNode.height,
        },
        existingNodes: [
          ...boardExistingNodes.map((n) => ({
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.height,
          })),
          {
            x: mainNode.x,
            y: mainNode.y,
            width: mainNode.width,
            height: mainNode.height,
          },
        ],
        count: parsed.sub_goals.length,
        layout: "chain",
      });

      const subNodes = [];
      for (let i = 0; i < parsed.sub_goals.length; i++) {
        const stepTitle = parsed.sub_goals[i];
        const pos = subPositions[i];
        const sn = await createResolutionNode(userId, {
          boardId: board.id,
          title: stepTitle,
          kind: "sub",
          category: parsed.category,
          color: i === 0 ? "sky" : "violet",
          x: pos.x,
          y: pos.y,
          width: pos.width,
          height: pos.height,
        });
        subNodes.push(sn);
      }

      for (let i = 0; i < subNodes.length; i++) {
        const targetId = i < subNodes.length - 1 ? subNodes[i + 1].id : mainNode.id;
        await createResolutionEdge(userId, {
          boardId: board.id,
          sourceNodeId: subNodes[i].id,
          targetNodeId: targetId,
        });
      }

      return {
        result: { ok: true, board: board.title, mainNode, subNodesCount: subNodes.length },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "resolutions",
          title: `Resolução: ${mainNode.title}`,
          subtitle: `${board.title}${subNodes.length > 0 ? ` • ${subNodes.length} sub-metas ligadas` : ""}`,
          badge: mainNode.category,
          entityType: "resolution_node",
          entityId: mainNode.id,
        },
      };
    }

    case "toggle_resolution_node": {
      const parsed = toggleResolutionSchema.parse(rawArgs);
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const q = parsed.title_query.toLowerCase();
      const target = overview.resolutionNodes.find((n) =>
        n.title.toLowerCase().includes(q)
      );
      if (!target) {
        return {
          result: {
            ok: false,
            error: `Meta/resolução "${parsed.title_query}" não encontrada.`,
          },
        };
      }
      const updated = await updateResolutionNode(userId, target.id, {
        completed: parsed.completed,
      });
      return {
        result: { ok: true, node: updated },
        actionCard: updated
          ? {
              id: crypto.randomUUID(),
              toolName: name,
              module: "resolutions",
              title: `${updated.completed ? "Concluída" : "Reaberta"}: ${updated.title}`,
              subtitle: updated.kind === "main" ? "Meta Principal" : "Sub-meta",
              badge: updated.completed ? "Feita ✓" : "Aberta",
              entityType: "resolution_node",
              entityId: updated.id,
            }
          : undefined,
      };
    }

    case "create_reward": {
      const parsed = createRewardToolSchema.parse(rawArgs);
      let linkedResolutionNodeId: string | null = null;
      let linkedNodeTitle: string | null = null;

      if (parsed.linked_resolution_query?.trim()) {
        const overview = await getOverview(userId, {
          storageMode: "local",
          aiMode: "gemini",
          authenticated: true,
        });
        const q = parsed.linked_resolution_query.trim().toLowerCase();
        const found = overview.resolutionNodes.find((n) =>
          n.title.toLowerCase().includes(q)
        );
        if (found) {
          linkedResolutionNodeId = found.id;
          linkedNodeTitle = found.title;
        }
      }

      const created = await createUserReward(userId, {
        title: parsed.title,
        description: parsed.description,
        costPoints: parsed.cost_points,
        repeatable: parsed.repeatable,
        pinned: parsed.pinned,
        category: parsed.category,
        linkedResolutionNodeId,
      });

      return {
        result: { ok: true, reward: created },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "rewards",
          title: `Recompensa: ${created.title}`,
          subtitle: linkedNodeTitle
            ? `Vinculada a "${linkedNodeTitle}"`
            : created.repeatable
              ? "Recorrente"
              : "Recompensa única",
          badge: created.costPoints > 0 ? `${created.costPoints} pts` : "Por meta",
          entityType: "reward",
          entityId: created.id,
        },
      };
    }

    case "redeem_reward": {
      const parsed = redeemRewardToolSchema.parse(rawArgs);
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const q = parsed.title_query.trim().toLowerCase();
      const target = overview.rewards.items.find(
        (r) => !r.archived && r.title.toLowerCase().includes(q)
      );
      if (!target) {
        return {
          result: {
            ok: false,
            error: `Recompensa "${parsed.title_query}" não encontrada.`,
          },
        };
      }
      const res = await redeemUserReward(userId, target.id);
      if (!res.ok) {
        return { result: { ok: false, error: res.error } };
      }
      return {
        result: {
          ok: true,
          redemption: res.redemption,
          availablePoints: res.rewards?.summary.availablePoints ?? 0,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "rewards",
          title: `Resgatada: ${target.title}`,
          subtitle: "Aproveite sua conquista!",
          badge: target.costPoints > 0 ? `-${target.costPoints} pts` : "Liberada",
          entityType: "reward",
          entityId: target.id,
        },
      };
    }

    case "equip_ciro_cosmetic": {
      const parsed = equipCosmeticToolSchema.parse(rawArgs);
      const q = parsed.cosmetic_query
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

      if (q.includes("classic") || q.includes("padrao") || q.includes("limpar")) {
        const res = await equipUserCosmetics(userId, {
          head: null,
          eyewear: null,
          accessory: null,
          aura: null,
        });
        return {
          result: { ok: true, equippedCosmetics: res.equippedCosmetics },
          actionCard: {
            id: crypto.randomUUID(),
            toolName: name,
            module: "rewards",
            title: "Visual do Ciro: Clássico",
            subtitle: "Cosméticos removidos",
            badge: "Inventário",
            entityType: "reward",
          },
        };
      }

      const matched = COSMETICS_CATALOG.find((c) =>
        c.name
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .includes(q)
      );
      if (!matched) {
        return {
          result: {
            ok: false,
            error: `Cosmético "${parsed.cosmetic_query}" não encontrado no catálogo.`,
          },
        };
      }

      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const isUnlocked = overview.rewards.unlockedCosmetics.some(
        (u) => u.cosmeticId === matched.id
      );
      if (!isUnlocked) {
        return {
          result: {
            ok: false,
            error: `${matched.name} ainda está bloqueado (${matched.requirementLabel}).`,
          },
        };
      }

      const res = await equipUserCosmetics(userId, {
        [matched.slot]: parsed.equip ? matched.id : null,
      });
      return {
        result: { ok: true, equippedCosmetics: res.equippedCosmetics },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "rewards",
          title: `${parsed.equip ? "Equipado" : "Removido"}: ${matched.name}`,
          subtitle: "Visual do Ciro atualizado",
          badge: "Inventário",
          entityType: "reward",
        },
      };
    }

    case "get_overview": {
      const parsed = overviewQuerySchema.parse(rawArgs);
      const overview = await getOverview(userId, {
        storageMode: "local",
        aiMode: "gemini",
        authenticated: true,
      });
      const mod = parsed.module;
      const summary: Record<string, unknown> = {};
      if (mod === "all" || mod === "finances") {
        const income = overview.transactions
          .filter((t) => t.type === "income")
          .reduce((s, t) => s + t.amount, 0);
        const expense = overview.transactions
          .filter((t) => t.type === "expense")
          .reduce((s, t) => s + t.amount, 0);
        summary.finances = {
          monthlyIncomePersonal: overview.profile.monthlyIncomePersonal,
          monthlyIncomeBusiness: overview.profile.monthlyIncomeBusiness,
          income,
          expense,
          balance: income - expense,
          transactionsCount: overview.transactions.length,
          recentTransactions: overview.transactions.slice(0, 15),
          goals: overview.savingsGoals,
          subscriptions: overview.subscriptions,
          billPayments: overview.billPayments,
          creditCards: overview.creditCards,
          cardInvoices: overview.cardInvoices,
        };
      }
      if (mod === "all" || mod === "tasks") {
        summary.tasks = overview.tasks.slice(0, 15);
      }
      if (mod === "all" || mod === "reminders") {
        summary.reminders = overview.reminders.slice(0, 15);
      }
      if (mod === "all" || mod === "habits") {
        summary.habits = overview.habits;
      }
      if (mod === "all" || mod === "diet") {
        const today = new Date().toLocaleDateString("en-CA", {
          timeZone: "America/Sao_Paulo",
        });
        const todayMeals = overview.meals.filter(
          (m) =>
            new Date(m.eatenAt).toLocaleDateString("en-CA", {
              timeZone: "America/Sao_Paulo",
            }) === today
        );
        summary.diet = {
          dailyGoal: overview.profile.dailyCalorieGoal,
          todayCalories: todayMeals.reduce((s, m) => s + m.calories, 0),
          todayMeals,
          recentMeals: overview.meals.slice(0, 10),
        };
      }
      if (mod === "all" || mod === "journal") {
        summary.journal = overview.journalEntries.slice(0, 10);
      }
      if (mod === "all" || mod === "resolutions") {
        summary.resolutions = {
          boards: overview.resolutionBoards,
          nodes: overview.resolutionNodes,
          edgesCount: overview.resolutionEdges.length,
        };
      }
      if (mod === "all" || mod === "rewards") {
        summary.rewards = {
          summary: overview.rewards.summary,
          activeRewards: overview.rewards.items.filter((i) => !i.archived),
          unlockedCosmetics: overview.rewards.cosmeticsCatalog
            .filter((c) => c.unlocked)
            .map((c) => ({ name: c.name, slot: c.slot, equipped: c.equipped })),
          recentMilestones: overview.rewards.milestones.filter((m) => m.unlocked),
        };
      }
      return { result: { ok: true, overview: summary } };
    }

    default:
      return {
        result: { ok: false, error: `Tool desconhecida: ${name}` },
      };
  }
}
