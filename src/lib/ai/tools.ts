import crypto from "node:crypto";
import { z } from "zod";
import type { FunctionDeclaration } from "@google/genai";
import type { ToolActionCard } from "@/types/domain";
import {
  clearModuleRecords,
  createCalendarEvent,
  createCardInvoiceItems,
  createCreditCard,
  createHabit,
  createJournalEntry,
  createMeal,
  createReminder,
  createResolutionBoard,
  createResolutionEdge,
  createResolutionNode,
  createRoutineBlocks,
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
  deleteResolutionBoard,
  deleteResolutionNode,
  deleteSavingsGoal,
  deleteSubscription,
  deleteTask,
  deleteTransaction,
  deleteUserReward,
  equipUserCosmetics,
  findAndUpdateTaskByTitle,
  getOverview,
  logHabitByName,
  purchaseRareCosmetic,
  redeemUserReward,
  setBillPayment,
  toggleHabitForDate,
  toggleRoutineBlockLog,
  updateCreditCard,
  updateHabit,
  updateJournalEntry,
  updateMeal,
  updateReminder,
  updateResolutionBoard,
  updateResolutionNode,
  updateRoutineBlock,
  updateSavingsGoal,
  updateSubscription,
  updateTask,
  updateTransaction,
  updateUserProfile,
  updateUserReward,
  upsertCardInvoice,
  type ClearableModule,
} from "@/lib/data/repository";
import {
  computeAiRoutePositions,
  findNearestFreeSpot,
  normalizeNodeRect,
} from "@/lib/resolutions/layout";
import { COSMETICS_CATALOG } from "@/lib/rewards/cosmetics";
import { formatMonthKeyShort } from "@/lib/finances/card-math";
import {
  computeHabitWithStats,
  formatFrequencyLabel,
  formatHabitNumber,
} from "@/lib/habits/habit-math";
import {
  findRoutineConflicts,
  getDateKeyForDayInCurrentWeek,
  getSaoPauloNowInfo,
  isValidTimeHHMM,
  normalizeTimeHHMM,
  ROUTINE_DAYS,
} from "@/lib/routine/helpers";
import type { RoutineColorVariant, RoutineDayOfWeek } from "@/types/domain";
import { generateWeeklySummaryForUser } from "./weekly-summary";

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
        savings_goal_name: {
          type: "string",
          description:
            "Opcional: nome da meta de economia vinculada a este lançamento ('expense' para depósito na meta, 'income' para resgate da meta).",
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
    name: "update_savings_goal_balance",
    description:
      "Adiciona, retira ou define o saldo de uma meta de economia existente (ex: 'guardei 300 reais na meta viagem', 'retirei 100 da reserva'). Executa imediatamente.",
    parameters: {
      type: "object",
      properties: {
        goal_name: { type: "string", description: "Nome ou trecho do nome da meta de economia." },
        mode: {
          type: "string",
          enum: ["add", "subtract", "set"],
          description: "'add' para somar ao saldo, 'subtract' para retirar e 'set' para definir o saldo exato.",
        },
        amount: { type: "number", description: "Valor em reais (número >= 0)." },
        record_transaction: {
          type: "boolean",
          description:
            "Para 'add' e 'subtract': se true (padrão), também registra o depósito/resgate no extrato do mês. Use false apenas se o usuário pedir só ajuste de saldo sem lançar no mês.",
        },
      },
      required: ["goal_name", "mode", "amount"],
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
    description:
      "Cadastra um novo cartão de crédito com limite, dia de fechamento, dia de vencimento, cor opcional e fatura inicial opcional.",
    parameters: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["personal", "business"] },
        name: { type: "string", description: "Nome do cartão (ex: Nubank, Itaú)." },
        brand: { type: "string", description: "Bandeira (Visa, Mastercard, Elo, Amex)." },
        credit_limit: { type: "number", description: "Limite do cartão em reais." },
        closing_day: { type: "number", description: "Dia de fechamento (1 a 31)." },
        due_day: { type: "number", description: "Dia de vencimento (1 a 31)." },
        color: {
          type: "string",
          enum: ["amber", "emerald", "sky", "violet", "zinc"],
          description: "Cor visual do cartão (opcional).",
        },
        initial_invoice_amount: {
          type: "number",
          description: "Valor opcional da fatura inicial já para registrar junto.",
        },
        initial_invoice_month: {
          type: "string",
          description: "Mês YYYY-MM da fatura inicial (opcional, padrão mês atual).",
        },
      },
      required: ["name", "credit_limit", "closing_day", "due_day"],
    },
  },
  {
    name: "add_card_purchase",
    description:
      "Lança uma compra à vista ou parcelada (1x a 24x, com ou sem juros) diretamente na fatura de um cartão de crédito cadastrado. Usa o dia de fechamento do cartão para escolher a fatura automaticamente quando o mês não for informado.",
    parameters: {
      type: "object",
      properties: {
        card_name: { type: "string", description: "Nome ou trecho do nome do cartão (ex: 'Picpay', 'Nubank')." },
        description: { type: "string", description: "Descrição breve da compra." },
        amount: { type: "number", description: "Valor TOTAL da compra em reais (antes de juros, se houver)." },
        category: { type: "string", description: "Categoria curta em português (ex: Alimentação, Compras, Lazer)." },
        installments: { type: "number", description: "Número de parcelas (1 a 24, padrão 1)." },
        interest_rate: { type: "number", description: "Taxa de juros em % (opcional, padrão 0)." },
        interest_mode: {
          type: "string",
          enum: ["monthly", "total"],
          description: "'monthly' para % ao mês via Tabela Price (padrão) ou 'total' para acréscimo percentual fixo sobre o total.",
        },
        first_month_key: { type: "string", description: "Mês YYYY-MM da 1ª fatura (opcional; se omitido, calculado pelo fechamento do cartão)." },
        purchased_at: { type: "string", description: "Data/hora ISO-8601 da compra (opcional)." },
      },
      required: ["card_name", "description", "amount"],
    },
  },
  {
    name: "update_card_invoice",
    description:
      "Paga (integral ou parcialmente), reabre ou ajusta o valor de uma fatura mensal de cartão. Ao pagar (paid=true ou pay_amount>0), registra automaticamente o lançamento do pagamento no extrato do mês por padrão (record_transaction=true), exceto quando o usuário pedir para não lançar no extrato.",
    parameters: {
      type: "object",
      properties: {
        card_name: { type: "string", description: "Nome do cartão." },
        month_key: { type: "string", description: "Mês YYYY-MM (opcional, padrão mês atual)." },
        amount: { type: "number", description: "Novo valor total da fatura em reais (opcional, exige confirmed=true para sobrescrever valor existente)." },
        paid: { type: "boolean", description: "true para pagar/marcar paga, false para reabrir (remove o lançamento de pagamento vinculado)." },
        pay_amount: { type: "number", description: "Valor pago em reais (opcional; use para pagamento parcial ou com juros/desconto)." },
        record_transaction: {
          type: "boolean",
          description: "Para pagamentos: true (padrão) cria o lançamento de pagamento no extrato do mês; use false apenas se o usuário pedir para não lançar no extrato.",
        },
        paid_at: { type: "string", description: "Data/hora ISO-8601 do pagamento (opcional)." },
        confirmed: {
          type: "boolean",
          description: "Necessário apenas se estiver sobrescrevendo o valor de uma fatura já existente.",
        },
      },
      required: ["card_name"],
    },
  },
  {
    name: "update_monthly_income",
    description:
      "Define ou atualiza a renda fixa mensal (salário/pró-labore) pessoal ou do negócio. Configurar pela primeira vez (quando estava 0) executa imediatamente; alterar valor já cadastrado exige confirmed=true.",
    parameters: {
      type: "object",
      properties: {
        monthly_income_personal: { type: "number", description: "Renda fixa mensal pessoal em reais." },
        monthly_income_business: { type: "number", description: "Renda fixa mensal do negócio em reais." },
        confirmed: {
          type: "boolean",
          description: "Obrigatório ser true ao alterar uma renda já cadastrada (> 0).",
        },
      },
      required: [],
    },
  },
  {
    name: "create_task",
    description:
      "Cria uma nova tarefa com prioridade, prazo, horário opcional na grade do Calendário e flag opcional is_routine_breaker (2x pontos quando o usuário pedir para quebrar a rotina repetitiva).",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: ["low", "medium", "high"] },
        status: {
          type: "string",
          enum: ["todo", "in_progress", "done", "not_done"],
        },
        due_date: { type: "string", description: "Data YYYY-MM-DD" },
        start_time: {
          type: "string",
          description: "Horário opcional de início HH:MM (ex: '15:00').",
        },
        end_time: {
          type: "string",
          description: "Horário opcional de término HH:MM (ex: '16:00').",
        },
        is_routine_breaker: {
          type: "boolean",
          description:
            "Use true quando criar uma atividade sugerida para quebrar a rotina repetitiva (vale 2x pontos, até 1 por dia).",
        },
        recurrence_frequency: {
          type: "string",
          enum: ["none", "daily", "weekly", "monthly", "yearly"],
          description: "Frequência opcional de repetição da tarefa (padrão 'none').",
        },
        recurrence_interval: {
          type: "number",
          description: "Intervalo opcional (ex: 2 = a cada 2 semanas). Padrão 1.",
        },
        recurrence_weekdays: {
          type: "array",
          items: { type: "number" },
          description: "Dias da semana (0=Dom..6=Sáb) quando recurrence_frequency='weekly'.",
        },
        recurrence_end_date: {
          type: "string",
          description: "Data final opcional YYYY-MM-DD para encerrar a repetição.",
        },
        recurrence_count: {
          type: "number",
          description: "Número máximo opcional de ocorrências.",
        },
        recurrence_duration_value: {
          type: "number",
          description: "Duração opcional da repetição (ex: 3 para 'por 3 meses').",
        },
        recurrence_duration_unit: {
          type: "string",
          enum: ["days", "weeks", "months", "years"],
          description: "Unidade da duração da repetição.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "update_task_status",
    description:
      "Atualiza o status de uma tarefa existente (ex: marcar como concluída ou não concluída com observação).",
    parameters: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        title_query: { type: "string" },
        status: {
          type: "string",
          enum: ["todo", "in_progress", "done", "not_done"],
        },
        status_note: {
          type: "string",
          description:
            "Observação ou motivo opcional (especialmente ao marcar como not_done / não concluída).",
        },
      },
      required: ["status"],
    },
  },
  {
    name: "create_calendar_event",
    description:
      "Cria um Evento pontual (em qualquer data/mês, com horário ou dia inteiro) ou um Aniversário (repete automaticamente todo ano naquela data) no Calendário Unificado.",
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["event", "birthday"],
          description: "'event' para evento pontual ou 'birthday' para aniversário anual.",
        },
        title: { type: "string", description: "Título do evento ou nome do aniversário." },
        event_date: { type: "string", description: "Data no formato YYYY-MM-DD." },
        start_time: { type: "string", description: "Horário de início HH:MM (opcional para dia inteiro/aniversário)." },
        end_time: { type: "string", description: "Horário de término HH:MM (opcional)." },
        all_day: { type: "boolean", description: "true para evento de dia inteiro." },
        color_variant: {
          type: "string",
          enum: ["peach", "sage", "slate", "amber", "lavender", "neutral"],
        },
        notes: { type: "string", description: "Observações ou ideia de presente (opcional)." },
        recurrence_frequency: {
          type: "string",
          enum: ["none", "daily", "weekly", "monthly", "yearly"],
          description: "Frequência opcional (padrão 'none' para evento, 'yearly' para aniversário).",
        },
        recurrence_interval: { type: "number" },
        recurrence_end_date: { type: "string", description: "Data final YYYY-MM-DD opcional." },
        recurrence_count: { type: "number" },
        recurrence_duration_value: { type: "number" },
        recurrence_duration_unit: {
          type: "string",
          enum: ["days", "weeks", "months", "years"],
        },
      },
      required: ["kind", "title", "event_date"],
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
    description:
      "Cria um novo hábito de check simples (Sim/Não) ou meta quantitativa (ex.: beber 2500 ml de água, estudar 90 min, ler 20 págs), com frequência diária, dias da semana ou X vezes por semana.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome do hábito." },
        frequency: { type: "string", enum: ["daily", "weekly"] },
        frequency_type: {
          type: "string",
          enum: ["daily", "days", "weekly"],
          description: "'daily' (diário), 'days' (dias específicos da semana) ou 'weekly' (X vezes/semana).",
        },
        frequency_days: {
          type: "array",
          items: { type: "number" },
          description: "Dias da semana (0=Dom a 6=Sáb) quando frequency_type='days'.",
        },
        weekly_target: {
          type: "number",
          description: "Meta semanal (1 a 6) quando frequency_type='weekly'.",
        },
        goal_type: {
          type: "string",
          enum: ["check", "quant"],
          description: "'check' para Sim/Não (padrão) ou 'quant' para meta quantitativa.",
        },
        unit: {
          type: "string",
          description: "Unidade da meta quantitativa (ex.: 'ml', 'L', 'min', 'h', 'págs' ou personalizada).",
        },
        target_value: {
          type: "number",
          description: "Meta diária numérica quando goal_type='quant' (aceita decimais como 2.5).",
        },
        step_value: {
          type: "number",
          description: "Atalho de incremento quando goal_type='quant' (ex.: 250, 0.5, 15, 5).",
        },
        color: { type: "string", description: "Cor do hábito (hex ou nome, opcional)." },
        show_on_now: {
          type: "boolean",
          description: "Exibir no check-in rápido da aba Agora (padrão true).",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "log_habit",
    description:
      "Registra conclusão, progresso quantitativo (ex.: 'bebi 500ml de água', 'estudei 1h', 'li 15 páginas' com conversão automática entre ml/L e min/h) ou dia de folga justificada (excused=true) para um hábito hoje ou em uma data YYYY-MM-DD.",
    parameters: {
      type: "object",
      properties: {
        habit_name: { type: "string", description: "Nome ou trecho do nome do hábito." },
        date: { type: "string", description: "YYYY-MM-DD (opcional, padrão hoje)." },
        completed: { type: "boolean", description: "true para marcar feito (padrão), false para desmarcar." },
        amount: {
          type: "number",
          description: "Quantidade para hábitos quantitativos (ex.: 500 para 500ml, 1 para 1h). Quando informado, soma ou define o progresso do dia.",
        },
        unit: {
          type: "string",
          description: "Unidade informada pelo usuário (ex.: 'ml', 'L', 'min', 'h', 'págs'). Convertida automaticamente para a unidade do hábito.",
        },
        mode: {
          type: "string",
          enum: ["add", "set"],
          description: "'add' para somar ao progresso do dia (padrão) ou 'set' para definir o valor exato.",
        },
        excused: {
          type: "boolean",
          description: "true para registrar dia de folga justificada (preserva streak sem contar falta).",
        },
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
      "Edita um registro existente de qualquer módulo do site (lançamento, conta fixa/estimativa, meta de economia, cartão, tarefa, lembrete, hábito, refeição, nota, resolução, quadro de resoluções ou recompensa). OBRIGATÓRIO: só envie confirmed=true depois que o usuário confirmar explicitamente a alteração.",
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
            "resolution_board",
            "reward",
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
            "Campos a alterar (ex: amount, description, category, scope, type, kind, billingCycle, billingDay, name, brand, color, creditLimit, closingDay, dueDay, targetAmount, currentAmount, title, priority, status, dueDate, remindAt, recurrence, completed, frequency, calories, content, mood, notes, costPoints, repeatable, pinned).",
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
            "resolution_board",
            "reward",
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
    name: "create_resolution_board",
    description:
      "Cria um novo quadro (board) no mapa visual de Resoluções (ex: '2027', 'Carreira', 'Saúde').",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Título do novo quadro." },
        description: { type: "string", description: "Descrição opcional do quadro." },
      },
      required: ["title"],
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
        layout: {
          type: "string",
          enum: ["chain", "star"],
          description: "'chain' para passos em sequência (padrão) ou 'star' para todos apontando direto para a meta.",
        },
        sub_goals: {
          type: "array",
          items: { type: "string" },
          description: "Lista opcional de sub-metas que serão conectadas por setas até a Meta Principal.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "add_resolution_subgoal",
    description:
      "Adiciona uma ou mais sub-metas a uma Meta Principal ou quadro já existente na aba Resoluções, posicionando sem sobreposição e conectando por setas.",
    parameters: {
      type: "object",
      properties: {
        parent_title_query: {
          type: "string",
          description: "Trecho do título da Meta Principal (ou nó de destino) à qual conectar as sub-metas.",
        },
        board_title: {
          type: "string",
          description: "Opcional: nome do quadro se quiser criar sub-metas soltas em um quadro específico.",
        },
        sub_goals: {
          type: "array",
          items: { type: "string" },
          description: "Lista com os títulos das sub-metas a criar (1 ou mais).",
        },
        notes: { type: "string", description: "Detalhes opcionais (aplicado quando houver 1 sub-meta)." },
        category: { type: "string", description: "Categoria opcional." },
        layout: {
          type: "string",
          enum: ["chain", "star"],
          description: "'chain' para encadear passos (padrão) ou 'star' para todos apontarem direto ao destino.",
        },
      },
      required: ["sub_goals"],
    },
  },
  {
    name: "connect_resolution_nodes",
    description:
      "Conecta dois balões/metas existentes na aba Resoluções com uma seta direcional (origem -> destino).",
    parameters: {
      type: "object",
      properties: {
        source_query: { type: "string", description: "Trecho do título do balão de origem." },
        target_query: { type: "string", description: "Trecho do título do balão de destino." },
      },
      required: ["source_query", "target_query"],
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
    name: "purchase_ciro_cosmetic",
    description:
      "Compra e desbloqueia um cosmético raro do personagem Ciro usando Pontos de Ritmo disponíveis.",
    parameters: {
      type: "object",
      properties: {
        cosmetic_query: { type: "string", description: "Nome ou trecho do nome do cosmético a comprar." },
      },
      required: ["cosmetic_query"],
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
    name: "update_profile_preferences",
    description:
      "Atualiza preferências do usuário: nome preferido, tom de voz do Ciro (direto/equilibrado/acolhedor), Memória Pessoal do Ciro (acrescentar ou substituir), metas diárias de dieta (calorias, proteína, carboidratos, gordura) e módulos em foco exibidos na aba Agora e na barra superior.",
    parameters: {
      type: "object",
      properties: {
        display_name: { type: "string", description: "Como o Ciro deve chamar o usuário." },
        ai_tone: {
          type: "string",
          enum: ["direto", "equilibrado", "acolhedor"],
          description: "Tom de voz das respostas do Ciro.",
        },
        append_memory: {
          type: "string",
          description: "Informação nova para acrescentar à Memória Pessoal do Ciro sem apagar o que já existe.",
        },
        ai_memory: {
          type: "string",
          description: "Substitui o texto completo da Memória Pessoal (use append_memory na maioria dos casos).",
        },
        daily_calorie_goal: { type: "number", description: "Meta diária de calorias (kcal)." },
        daily_protein_goal: { type: "number", description: "Meta diária de proteína (g)." },
        daily_carbs_goal: { type: "number", description: "Meta diária de carboidratos (g)." },
        daily_fat_goal: { type: "number", description: "Meta diária de gorduras (g)." },
        focus_modules: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "finances",
              "tasks",
              "reminders",
              "habits",
              "resolutions",
              "diet",
              "journal",
              "rewards",
            ],
          },
          description:
            "Lista de módulos em foco exibidos na aba Agora e em destaque na navegação superior.",
        },
      },
      required: [],
    },
  },
  {
    name: "generate_weekly_summary",
    description:
      "Gera e salva um novo Resumo Semanal com base nos dados reais dos últimos 7 dias do usuário.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "create_routine_block",
    description:
      "Cria um ou mais blocos na rotina da aba Agenda > Calendário. Se houver conflito de horário com bloco existente e allow_overlap=false, retorna needs_confirmation=true listando o conflito para perguntar ao usuário antes de sobrepor.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Título do bloco de rotina (ex: 'Estudos', 'Academia', 'Trabalho focado').",
        },
        days_of_week: {
          type: "array",
          items: { type: "number" },
          description:
            "Lista de dias da semana (0=Domingo, 1=Segunda, 2=Terça, 3=Quarta, 4=Quinta, 5=Sexta, 6=Sábado).",
        },
        start_time: {
          type: "string",
          description: "Horário de início no formato HH:MM (ex: '09:00').",
        },
        end_time: {
          type: "string",
          description: "Horário de término no formato HH:MM (ex: '11:00').",
        },
        color_variant: {
          type: "string",
          enum: ["peach", "sage", "slate", "amber", "lavender", "neutral"],
          description:
            "Cor do bloco: 'peach' (pêssego/padrão), 'sage' (verde), 'slate' (azul), 'amber' (âmbar), 'lavender' (lavanda), 'neutral' (neutro).",
        },
        notes: {
          type: "string",
          description: "Observações internas opcionais para o bloco.",
        },
        linked_habit_name: {
          type: "string",
          description: "Opcional: nome de um hábito existente para vincular ao bloco.",
        },
        linked_resolution_title: {
          type: "string",
          description: "Opcional: título de uma resolução existente para vincular ao bloco.",
        },
        allow_overlap: {
          type: "boolean",
          description:
            "Padrão false. Só passe true após avisar o usuário sobre um conflito de horário e ele confirmar que deseja manter os blocos lado a lado.",
        },
        recurrence_frequency: {
          type: "string",
          enum: ["daily", "weekly", "monthly", "yearly"],
          description: "Frequência da rotina (padrão 'weekly').",
        },
        recurrence_interval: { type: "number", description: "Intervalo opcional (padrão 1)." },
        recurrence_start_date: {
          type: "string",
          description: "Data de início YYYY-MM-DD (padrão: hoje).",
        },
        recurrence_end_date: {
          type: "string",
          description: "Data final YYYY-MM-DD para encerrar a rotina (opcional).",
        },
        recurrence_count: {
          type: "number",
          description: "Número máximo de ocorrências antes de encerrar (opcional).",
        },
        recurrence_duration_value: {
          type: "number",
          description: "Duração da repetição (ex: 2 para 'por 2 meses').",
        },
        recurrence_duration_unit: {
          type: "string",
          enum: ["days", "weeks", "months", "years"],
          description: "Unidade da duração ('days', 'weeks', 'months', 'years').",
        },
      },
      required: ["title", "days_of_week", "start_time", "end_time"],
    },
  },
  {
    name: "toggle_routine_block_completion",
    description:
      "Marca ou desmarca um bloco da Rotina Semanal como concluído em uma data (padrão: hoje), disparando automaticamente pontuação, bônus de dia 100% concluído e sincronismo com hábito ou resolução vinculados.",
    parameters: {
      type: "object",
      properties: {
        block_id: {
          type: "string",
          description: "ID exato do bloco de rotina (preferencial quando visível no contexto).",
        },
        title_query: {
          type: "string",
          description: "Nome ou trecho do título do bloco para localizar quando block_id não foi informado.",
        },
        day_of_week: {
          type: "number",
          description: "Opcional: dia da semana (0=Dom a 6=Sáb). Padrão: hoje.",
        },
        date: {
          type: "string",
          description: "Opcional: data YYYY-MM-DD. Padrão: hoje (ou data correspondente na semana atual).",
        },
        completed: {
          type: "boolean",
          description: "true para marcar como concluído (padrão), false para desmarcar.",
        },
      },
      required: [],
    },
  },
  {
    name: "append_routine_block_note",
    description:
      "Adiciona ou atualiza o texto de observação (notes) de um bloco específico da Rotina Semanal.",
    parameters: {
      type: "object",
      properties: {
        block_id: {
          type: "string",
          description: "ID exato do bloco de rotina (preferencial quando visível no contexto).",
        },
        title_query: {
          type: "string",
          description: "Nome ou trecho do título do bloco caso block_id não tenha sido informado.",
        },
        day_of_week: {
          type: "number",
          description: "Opcional: dia da semana (0=Dom a 6=Sáb) para desambiguar blocos repetidos em vários dias.",
        },
        note: {
          type: "string",
          description: "Texto da observação a adicionar ou definir no bloco.",
        },
        mode: {
          type: "string",
          enum: ["append", "replace"],
          description: "'append' (padrão) acrescenta ao final das observações existentes; 'replace' substitui o texto todo.",
        },
      },
      required: ["note"],
    },
  },
  {
    name: "get_overview",
    description:
      "Consulta os dados reais do usuário (finanças, contas fixas, cartões, faturas, tarefas, rotina semanal, lembretes, hábitos, dieta, diário, resoluções ou recompensas/pontos/cosméticos) para responder perguntas ou localizar itens antes de editar/excluir.",
    parameters: {
      type: "object",
      properties: {
        module: {
          type: "string",
          enum: ["all", "finances", "resolutions", "tasks", "routine", "reminders", "habits", "diet", "journal", "rewards"],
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
  savings_goal_name: z.string().optional(),
  occurred_at: z.string().optional(),
});

const savingsGoalSchema = z.object({
  scope: z.enum(["personal", "business"]).default("personal"),
  name: z.string().min(1),
  target_amount: z.coerce.number().positive(),
  current_amount: z.coerce.number().nonnegative().optional(),
  deadline: z.string().optional(),
});

const updateSavingsGoalBalanceSchema = z.object({
  goal_name: z.string().min(1),
  mode: z.enum(["add", "subtract", "set"]),
  amount: z.coerce.number().nonnegative(),
  record_transaction: z.boolean().optional(),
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
  color: z.enum(["amber", "emerald", "sky", "violet", "zinc"]).default("amber"),
  initial_invoice_amount: z.coerce.number().nonnegative().optional(),
  initial_invoice_month: z.string().optional(),
});

const addCardPurchaseSchema = z.object({
  card_name: z.string().min(1),
  description: z.string().min(1),
  amount: z.coerce.number().positive(),
  category: z.string().default("Outros"),
  installments: z.coerce.number().int().min(1).max(24).default(1),
  interest_rate: z.coerce.number().nonnegative().default(0),
  interest_mode: z.enum(["monthly", "total"]).default("monthly"),
  first_month_key: z.string().optional(),
  purchased_at: z.string().optional(),
});

const updateInvoiceSchema = z.object({
  card_name: z.string().min(1),
  month_key: z.string().optional(),
  amount: z.coerce.number().nonnegative().optional(),
  paid: z.boolean().optional(),
  pay_amount: z.coerce.number().positive().optional(),
  record_transaction: z.boolean().optional(),
  paid_at: z.string().optional(),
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
  status: z.enum(["todo", "in_progress", "done", "not_done"]).default("todo"),
  due_date: z.string().nullable().optional(),
  start_time: z.string().nullable().optional(),
  end_time: z.string().nullable().optional(),
  is_routine_breaker: z.boolean().default(false),
  recurrence_frequency: z
    .enum(["none", "daily", "weekly", "monthly", "yearly"])
    .optional(),
  recurrence_interval: z.coerce.number().int().min(1).max(365).optional(),
  recurrence_weekdays: z
    .array(z.coerce.number().int().min(0).max(6))
    .optional(),
  recurrence_end_date: z.string().nullable().optional(),
  recurrence_count: z.coerce.number().int().min(1).max(1000).optional(),
  recurrence_duration_value: z.coerce.number().int().min(1).max(999).optional(),
  recurrence_duration_unit: z
    .enum(["days", "weeks", "months", "years"])
    .optional(),
});

const updateTaskSchema = z.object({
  task_id: z.string().optional(),
  title_query: z.string().optional(),
  status: z.enum(["todo", "in_progress", "done", "not_done"]),
  status_note: z.string().nullable().optional(),
});

const createCalendarEventSchema = z.object({
  kind: z.enum(["event", "birthday"]).default("event"),
  title: z.string().min(1),
  event_date: z.string().min(8),
  start_time: z.string().nullable().optional(),
  end_time: z.string().nullable().optional(),
  all_day: z.boolean().optional(),
  color_variant: z
    .enum(["peach", "sage", "slate", "amber", "lavender", "neutral"])
    .optional(),
  notes: z.string().nullable().optional(),
  recurrence_frequency: z
    .enum(["none", "daily", "weekly", "monthly", "yearly"])
    .optional(),
  recurrence_interval: z.coerce.number().int().min(1).max(365).optional(),
  recurrence_end_date: z.string().nullable().optional(),
  recurrence_count: z.coerce.number().int().min(1).max(1000).optional(),
  recurrence_duration_value: z.coerce.number().int().min(1).max(999).optional(),
  recurrence_duration_unit: z
    .enum(["days", "weeks", "months", "years"])
    .optional(),
});

const reminderSchema = z.object({
  title: z.string().min(1),
  remind_at: z.string().min(1),
  recurrence: z.enum(["once", "daily", "weekly", "monthly"]).default("once"),
});

const createHabitSchema = z.object({
  name: z.string().min(1),
  frequency: z.enum(["daily", "weekly"]).default("daily"),
  frequency_type: z.enum(["daily", "days", "weekly"]).optional(),
  frequency_days: z.array(z.coerce.number().int().min(0).max(6)).optional(),
  weekly_target: z.coerce.number().int().min(1).max(6).optional(),
  goal_type: z.enum(["check", "quant"]).default("check"),
  unit: z.string().optional(),
  target_value: z.coerce.number().positive().optional(),
  step_value: z.coerce.number().positive().optional(),
  color: z.string().default("#E2A068"),
  show_on_now: z.boolean().default(true),
});

const logHabitSchema = z.object({
  habit_name: z.string().min(1),
  date: z.string().optional(),
  completed: z.boolean().default(true),
  amount: z.coerce.number().nonnegative().optional(),
  unit: z.string().optional(),
  mode: z.enum(["add", "set"]).default("add"),
  excused: z.boolean().optional(),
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
    "habit",
    "meal",
    "journal",
    "resolution_node",
    "resolution_board",
    "reward",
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
    "resolution_board",
    "reward",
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

const createRoutineBlockSchema = z.object({
  title: z.string().min(1),
  days_of_week: z.array(z.coerce.number().int().min(0).max(6)).min(1),
  start_time: z.string().min(4),
  end_time: z.string().min(4),
  color_variant: z
    .enum(["peach", "sage", "slate", "amber", "lavender", "neutral"])
    .default("peach"),
  notes: z.string().nullable().optional(),
  linked_habit_name: z.string().optional(),
  linked_resolution_title: z.string().optional(),
  allow_overlap: z.boolean().default(false),
  recurrence_frequency: z
    .enum(["daily", "weekly", "monthly", "yearly"])
    .optional(),
  recurrence_interval: z.coerce.number().int().min(1).max(365).optional(),
  recurrence_start_date: z.string().nullable().optional(),
  recurrence_end_date: z.string().nullable().optional(),
  recurrence_count: z.coerce.number().int().min(1).max(1000).optional(),
  recurrence_duration_value: z.coerce.number().int().min(1).max(999).optional(),
  recurrence_duration_unit: z
    .enum(["days", "weeks", "months", "years"])
    .optional(),
});

const toggleRoutineBlockSchema = z.object({
  block_id: z.string().optional(),
  title_query: z.string().optional(),
  day_of_week: z.coerce.number().int().min(0).max(6).optional(),
  date: z.string().optional(),
  completed: z.boolean().default(true),
});

const appendRoutineNoteSchema = z.object({
  block_id: z.string().optional(),
  title_query: z.string().optional(),
  day_of_week: z.coerce.number().int().min(0).max(6).optional(),
  note: z.string().min(1),
  mode: z.enum(["append", "replace"]).default("append"),
});

const overviewQuerySchema = z.object({
  module: z
    .enum([
      "all",
      "finances",
      "resolutions",
      "tasks",
      "routine",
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

const purchaseCosmeticToolSchema = z.object({
  cosmetic_query: z.string().min(1),
});

const createResolutionBoardSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(""),
});

const createResolutionSchema = z.object({
  board_title: z.string().optional(),
  title: z.string().min(1),
  notes: z.string().default(""),
  category: z.string().default("Pessoal"),
  layout: z.enum(["chain", "star"]).default("chain"),
  sub_goals: z.array(z.string()).default([]),
});

const addResolutionSubgoalSchema = z.object({
  parent_title_query: z.string().optional(),
  board_title: z.string().optional(),
  sub_goals: z.array(z.string().min(1)).min(1),
  notes: z.string().default(""),
  category: z.string().optional(),
  layout: z.enum(["chain", "star"]).default("chain"),
});

const connectResolutionNodesSchema = z.object({
  source_query: z.string().min(1),
  target_query: z.string().min(1),
});

const toggleResolutionSchema = z.object({
  title_query: z.string().min(1),
  completed: z.boolean(),
});

const updateProfilePreferencesSchema = z.object({
  display_name: z.string().optional(),
  ai_tone: z.enum(["direto", "equilibrado", "acolhedor"]).optional(),
  append_memory: z.string().optional(),
  ai_memory: z.string().optional(),
  daily_calorie_goal: z.coerce.number().positive().optional(),
  daily_protein_goal: z.coerce.number().positive().optional(),
  daily_carbs_goal: z.coerce.number().positive().optional(),
  daily_fat_goal: z.coerce.number().positive().optional(),
  focus_modules: z
    .array(
      z.enum([
        "finances",
        "tasks",
        "reminders",
        "habits",
        "resolutions",
        "diet",
        "journal",
        "rewards",
      ])
    )
    .optional(),
});

export interface ToolExecutionContext {
  mealImageUrl?: string | null;
  overviewCache?: import("@/types/domain").OverviewPayload | null;
}

const RECENT_LOG_DEDUPE_MS = 15 * 60 * 1000;

function normalizeDedupeText(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function isWithinRecentWindow(
  iso: string | null | undefined,
  windowMs: number
): boolean {
  if (!iso) return false;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return false;
  return Date.now() - parsed <= windowMs;
}

export async function executeTool(
  userId: string,
  name: string,
  rawArgs: Record<string, unknown>,
  context?: ToolExecutionContext
): Promise<{ result: Record<string, unknown>; actionCard?: ToolActionCard }> {
  const loadOverview = async (forceFresh = false) => {
    if (!forceFresh && context?.overviewCache) {
      return context.overviewCache;
    }
    const ov = await getOverview(userId, {
      storageMode: "local",
      aiMode: "gemini",
      authenticated: true,
    });
    if (context) {
      context.overviewCache = ov;
    }
    return ov;
  };
  const invalidateOverviewCache = () => {
    if (context) {
      context.overviewCache = null;
    }
  };

  switch (name) {
    case "add_transaction": {
      const parsed = addTxSchema.parse(rawArgs);
      const overview = await loadOverview();
      let linkedSubId: string | null = null;
      let linkedSubName: string | null = null;
      let linkedGoalId: string | null = null;
      let linkedGoalName: string | null = null;

      if (parsed.savings_goal_name?.trim()) {
        const needle = parsed.savings_goal_name.trim().toLowerCase();
        const match = overview.savingsGoals.find(
          (g) =>
            g.name.toLowerCase().includes(needle) ||
            needle.includes(g.name.toLowerCase())
        );
        if (match) {
          linkedGoalId = match.id;
          linkedGoalName = match.name;
        }
      } else if (parsed.type === "expense" && parsed.monthly_bill_name?.trim()) {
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

      const targetDesc = normalizeDedupeText(parsed.description);
      const targetCat = normalizeDedupeText(
        linkedGoalId ? "Metas" : parsed.category
      );
      const dupTx = overview.transactions.find(
        (t) =>
          t.type === parsed.type &&
          t.scope === parsed.scope &&
          Math.abs(t.amount - parsed.amount) < 0.01 &&
          normalizeDedupeText(t.description) === targetDesc &&
          normalizeDedupeText(t.category) === targetCat &&
          isWithinRecentWindow(t.createdAt, RECENT_LOG_DEDUPE_MS)
      );
      if (dupTx) {
        return {
          result: {
            ok: true,
            duplicate: true,
            transaction: dupTx,
            message:
              "Esse lançamento idêntico acabou de ser registrado. Não foi criado novamente para evitar duplicidade.",
          },
        };
      }

      const tx = await createTransaction(userId, {
        scope: parsed.scope,
        type: parsed.type,
        amount: parsed.amount,
        category: linkedGoalId ? "Metas" : parsed.category,
        description: parsed.description,
        subscriptionId: linkedGoalId ? null : linkedSubId,
        savingsGoalId: linkedGoalId,
        occurredAt: parsed.occurred_at,
      });
      overview.transactions.unshift(tx);
      const sign = tx.type === "income" ? "+" : "-";
      const titlePrefix = linkedGoalId
        ? tx.type === "expense"
          ? "Depósito em meta"
          : "Resgate de meta"
        : tx.type === "income"
          ? "Receita"
          : "Despesa";
      return {
        result: {
          ok: true,
          transaction: tx,
          linkedMonthlyBill: linkedSubName,
          linkedSavingsGoal: linkedGoalName,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `${titlePrefix}: ${tx.description}`,
          subtitle: linkedGoalName
            ? `Meta: ${linkedGoalName}`
            : linkedSubName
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
      const overview = await loadOverview();
      const targetName = normalizeDedupeText(parsed.name);
      const existingGoal = overview.savingsGoals.find(
        (g) => normalizeDedupeText(g.name) === targetName
      );
      if (existingGoal) {
        return {
          result: {
            ok: true,
            duplicate: true,
            goal: existingGoal,
            message: `A meta de economia "${existingGoal.name}" já existe. Não foi duplicada.`,
          },
        };
      }
      const goal = await createSavingsGoal(userId, {
        scope: parsed.scope,
        name: parsed.name,
        targetAmount: parsed.target_amount,
        currentAmount: parsed.current_amount ?? 0,
        deadline: parsed.deadline ?? null,
      });
      overview.savingsGoals.push(goal);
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

    case "update_savings_goal_balance": {
      const parsed = updateSavingsGoalBalanceSchema.parse(rawArgs);
      const overview = await loadOverview();
      const q = parsed.goal_name.trim().toLowerCase();
      const target = overview.savingsGoals.find(
        (g) =>
          g.name.toLowerCase().includes(q) || q.includes(g.name.toLowerCase())
      );
      if (!target) {
        return {
          result: {
            ok: false,
            error: `Meta de economia "${parsed.goal_name}" não encontrada.`,
          },
        };
      }
      const shouldRecordTx =
        parsed.mode === "set" ? false : (parsed.record_transaction ?? true);
      const patch =
        parsed.mode === "set"
          ? { currentAmount: parsed.amount }
          : {
              addAmount: parsed.mode === "add" ? parsed.amount : -parsed.amount,
              recordTransaction: shouldRecordTx,
            };
      const updated = await updateSavingsGoal(userId, target.id, patch);
      if (!updated) {
        return { result: { ok: false, error: "Não foi possível atualizar a meta." } };
      }
      const modeLabel =
        parsed.mode === "add"
          ? `+ ${formatBRL(parsed.amount)}`
          : parsed.mode === "subtract"
            ? `- ${formatBRL(parsed.amount)}`
            : `Saldo ${formatBRL(updated.currentAmount)}`;
      return {
        result: {
          ok: true,
          goal: updated,
          recordedTransaction: shouldRecordTx,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Meta: ${updated.name}`,
          subtitle: shouldRecordTx
            ? `Guardado: ${formatBRL(updated.currentAmount)} de ${formatBRL(updated.targetAmount)} • Registrado no saldo do mês`
            : `Guardado: ${formatBRL(updated.currentAmount)} de ${formatBRL(updated.targetAmount)}`,
          badge: modeLabel,
          entityType: "savings_goal",
          entityId: updated.id,
        },
      };
    }

    case "add_subscription": {
      const parsed = subscriptionSchema.parse(rawArgs);
      const overview = await loadOverview();
      const targetName = normalizeDedupeText(parsed.name);
      const existingSub = overview.subscriptions.find(
        (s) =>
          s.active &&
          s.kind === parsed.kind &&
          normalizeDedupeText(s.name) === targetName &&
          Math.abs(s.amount - parsed.amount) < 0.01
      );
      if (existingSub) {
        return {
          result: {
            ok: true,
            duplicate: true,
            subscription: existingSub,
            message: `A conta/estimativa "${existingSub.name}" (${formatBRL(existingSub.amount)}) já está cadastrada. Não foi duplicada.`,
          },
        };
      }
      const sub = await createSubscription(userId, {
        scope: parsed.scope,
        kind: parsed.kind,
        name: parsed.name,
        amount: parsed.amount,
        billingCycle: parsed.billing_cycle,
        billingDay: parsed.billing_day,
        category: parsed.category,
      });
      overview.subscriptions.push(sub);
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
      const overview = await loadOverview();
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
      const overview = await loadOverview();
      const targetName = normalizeDedupeText(parsed.name);
      const existingCard = overview.creditCards.find(
        (c) => normalizeDedupeText(c.name) === targetName
      );
      if (existingCard) {
        return {
          result: {
            ok: true,
            duplicate: true,
            card: existingCard,
            message: `O cartão "${existingCard.name}" já está cadastrado. Não foi duplicado.`,
          },
        };
      }
      const card = await createCreditCard(userId, {
        scope: parsed.scope,
        name: parsed.name,
        brand: parsed.brand,
        creditLimit: parsed.credit_limit,
        closingDay: parsed.closing_day,
        dueDay: parsed.due_day,
        color: parsed.color,
      });
      overview.creditCards.push(card);
      let initialInvoice = null;
      if (parsed.initial_invoice_amount !== undefined) {
        const mk = parsed.initial_invoice_month || currentMonthKeyBR();
        initialInvoice = await upsertCardInvoice(userId, card.id, mk, {
          amount: parsed.initial_invoice_amount,
          paid: false,
        });
      }
      return {
        result: { ok: true, card, initialInvoice },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Cartão: ${card.name}`,
          subtitle: initialInvoice
            ? `Fecha dia ${card.closingDay} • Vence dia ${card.dueDay} • Fatura ${formatBRL(initialInvoice.amount)}`
            : `Fecha dia ${card.closingDay} • Vence dia ${card.dueDay}`,
          badge: formatBRL(card.creditLimit),
          entityType: "credit_card",
          entityId: card.id,
        },
      };
    }

    case "add_card_purchase": {
      const parsed = addCardPurchaseSchema.parse(rawArgs);
      const overview = await loadOverview();
      const q = parsed.card_name.trim().toLowerCase();
      const card = overview.creditCards.find(
        (c) =>
          c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())
      );
      if (!card) {
        return {
          result: {
            ok: false,
            error: `Cartão "${parsed.card_name}" não encontrado.`,
          },
        };
      }
      const { items, invoices, plan } = await createCardInvoiceItems(userId, {
        cardId: card.id,
        description: parsed.description,
        category: parsed.category,
        principalAmount: parsed.amount,
        installments: parsed.installments,
        interestRate: parsed.interest_rate,
        interestMode: parsed.interest_mode,
        firstMonthKey: parsed.first_month_key,
        purchasedAt: parsed.purchased_at,
      });
      const firstMk = items[0]?.monthKey ?? currentMonthKeyBR();
      const installmentSummary =
        plan.installments > 1
          ? `${plan.installments}x de ${formatBRL(plan.regularInstallmentAmount)}${
              plan.totalInterest > 0
                ? ` (juros +${formatBRL(plan.totalInterest)})`
                : ""
            }`
          : "À vista";
      return {
        result: {
          ok: true,
          card: card.name,
          firstMonthKey: firstMk,
          plan,
          itemsCount: items.length,
          invoicesUpdated: invoices.map((i) => ({
            monthKey: i.monthKey,
            amount: i.amount,
          })),
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `${card.name}: ${parsed.description}`,
          subtitle: `${parsed.category} • ${installmentSummary} • 1ª fatura ${formatMonthKeyShort(firstMk)}`,
          badge: formatBRL(plan.totalAmount),
          entityType: "credit_card",
          entityId: card.id,
        },
      };
    }

    case "update_card_invoice": {
      const parsed = updateInvoiceSchema.parse(rawArgs);
      const overview = await loadOverview();
      const q = parsed.card_name.trim().toLowerCase();
      const card = overview.creditCards.find(
        (c) =>
          c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())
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
      const existingInv = overview.cardInvoices.find(
        (i) => i.cardId === card.id && i.monthKey === mk
      );
      const isOverwritingNonZeroAmount =
        Boolean(existingInv && existingInv.amount > 0) &&
        parsed.amount !== undefined &&
        Math.abs(parsed.amount - (existingInv?.amount ?? 0)) > 0.009;

      if (isOverwritingNonZeroAmount && !parsed.confirmed) {
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            existingAmount: existingInv?.amount,
            message: `A fatura de ${mk} do cartão "${card.name}" já está em ${formatBRL(existingInv?.amount ?? 0)}. Peça confirmação ao usuário antes de sobrescrever para ${formatBRL(parsed.amount ?? 0)}.`,
          },
        };
      }

      const isPaying =
        parsed.paid === true ||
        (parsed.pay_amount !== undefined && parsed.pay_amount > 0);
      const shouldRecordTx = isPaying
        ? (parsed.record_transaction ?? true)
        : false;

      const inv = await upsertCardInvoice(userId, card.id, mk, {
        amount: parsed.amount,
        paid: parsed.paid,
        payAmount: parsed.pay_amount,
        paidAt: parsed.paid_at,
        recordTransaction: shouldRecordTx,
      });

      const statusText = inv.paid
        ? shouldRecordTx
          ? "Paga • Registrado no extrato do mês"
          : "Marcada como paga"
        : inv.paidAmount > 0
          ? shouldRecordTx
            ? `Parcial (${formatBRL(inv.paidAmount)} de ${formatBRL(inv.amount)}) • Registrado no extrato`
            : `Parcial (${formatBRL(inv.paidAmount)} de ${formatBRL(inv.amount)})`
          : "Fatura em aberto";

      return {
        result: {
          ok: true,
          card: card.name,
          invoice: inv,
          recordedTransaction: shouldRecordTx,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "finances",
          title: `Fatura ${card.name} (${formatMonthKeyShort(mk)})`,
          subtitle: statusText,
          badge: formatBRL(inv.amount),
          entityType: "credit_card",
          entityId: card.id,
        },
      };
    }

    case "update_monthly_income": {
      const parsed = updateIncomeSchema.parse(rawArgs);
      if (
        parsed.monthly_income_personal === undefined &&
        parsed.monthly_income_business === undefined
      ) {
        return {
          result: {
            ok: false,
            error: "Informe ao menos a renda mensal pessoal ou do negócio.",
          },
        };
      }
      const overview = await loadOverview();
      const overwritingPersonal =
        parsed.monthly_income_personal !== undefined &&
        overview.profile.monthlyIncomePersonal > 0 &&
        parsed.monthly_income_personal !== overview.profile.monthlyIncomePersonal;
      const overwritingBusiness =
        parsed.monthly_income_business !== undefined &&
        overview.profile.monthlyIncomeBusiness > 0 &&
        parsed.monthly_income_business !== overview.profile.monthlyIncomeBusiness;

      if ((overwritingPersonal || overwritingBusiness) && !parsed.confirmed) {
        return {
          result: {
            ok: false,
            requires_confirmation: true,
            currentPersonal: overview.profile.monthlyIncomePersonal,
            currentBusiness: overview.profile.monthlyIncomeBusiness,
            message:
              "Peça confirmação explícita ao usuário antes de alterar uma renda fixa mensal já cadastrada.",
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
      const overview = await loadOverview();
      const targetTitle = normalizeDedupeText(parsed.title);
      const targetDue = parsed.due_date ?? null;
      const existingTask = overview.tasks.find(
        (t) =>
          t.status !== "done" &&
          normalizeDedupeText(t.title) === targetTitle &&
          (t.dueDate ?? null) === targetDue
      );
      if (existingTask) {
        return {
          result: {
            ok: true,
            duplicate: true,
            task: existingTask,
            message: `A tarefa "${existingTask.title}" já está aberta. Não foi duplicada.`,
          },
        };
      }
      const cleanStart =
        parsed.start_time && isValidTimeHHMM(parsed.start_time)
          ? normalizeTimeHHMM(parsed.start_time)
          : null;
      const cleanEnd =
        parsed.end_time && isValidTimeHHMM(parsed.end_time)
          ? normalizeTimeHHMM(parsed.end_time)
          : null;
      const taskRecEndType = parsed.recurrence_duration_value &&
        parsed.recurrence_duration_unit
        ? "duration"
        : parsed.recurrence_end_date
          ? "until"
          : parsed.recurrence_count
            ? "count"
            : "never";
      const task = await createTask(userId, {
        title: parsed.title,
        description: parsed.description,
        priority: parsed.priority,
        status: parsed.status,
        dueDate: parsed.due_date ?? null,
        startTime: cleanStart,
        endTime: cleanEnd,
        isRoutineBreaker: parsed.is_routine_breaker,
        ...(parsed.recurrence_frequency && parsed.recurrence_frequency !== "none"
          ? {
              recurrenceFrequency: parsed.recurrence_frequency,
              recurrenceInterval: parsed.recurrence_interval ?? 1,
              recurrenceWeekdays: parsed.recurrence_weekdays as
                | RoutineDayOfWeek[]
                | undefined,
              recurrenceStartDate:
                parsed.due_date ?? getSaoPauloNowInfo().dateKey,
              recurrenceEndType: taskRecEndType,
              recurrenceEndDate: parsed.recurrence_end_date ?? null,
              recurrenceCount: parsed.recurrence_count ?? null,
              recurrenceDurationValue: parsed.recurrence_duration_value ?? null,
              recurrenceDurationUnit: parsed.recurrence_duration_unit ?? null,
            }
          : {}),
      });
      overview.tasks.unshift(task);
      return {
        result: { ok: true, task },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "tasks",
          title: `Tarefa: ${task.title}`,
          subtitle: task.dueDate
            ? `Data: ${task.dueDate}${cleanStart ? ` · ${cleanStart}${cleanEnd ? `-${cleanEnd}` : ""}` : ""}`
            : "Sem prazo definido",
          badge: task.isRoutineBreaker
            ? "Quebra 2x pts"
            : `Prioridade ${priorityLabels[task.priority] ?? task.priority}`,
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
          ...(parsed.status_note !== undefined
            ? { statusNote: parsed.status_note }
            : {}),
        });
      } else if (parsed.title_query) {
        updated = await findAndUpdateTaskByTitle(
          userId,
          parsed.title_query,
          parsed.status,
          parsed.status_note
        );
      }
      if (!updated) {
        return { result: { ok: false, error: "Tarefa não encontrada" } };
      }
      const statusLabel =
        updated.status === "done"
          ? "Concluída"
          : updated.status === "not_done"
            ? "Não concluída"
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
          subtitle: updated.statusNote
            ? `${statusLabel} · ${updated.statusNote.slice(0, 60)}`
            : `Status alterado para ${statusLabel}`,
          badge: statusLabel,
          entityType: "task",
          entityId: updated.id,
        },
      };
    }

    case "create_calendar_event": {
      const parsed = createCalendarEventSchema.parse(rawArgs);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.event_date)) {
        return {
          result: {
            ok: false,
            error: "Data inválida. Use YYYY-MM-DD.",
          },
        };
      }
      const overview = await loadOverview();
      const normTitle = normalizeDedupeText(parsed.title);
      const duplicate = (overview.calendarEvents ?? []).find(
        (e) =>
          e.kind === parsed.kind &&
          e.eventDate === parsed.event_date &&
          normalizeDedupeText(e.title) === normTitle
      );
      if (duplicate) {
        return {
          result: {
            ok: true,
            duplicate: true,
            event: duplicate,
            message: "Esse item já está cadastrado no calendário nessa data.",
          },
        };
      }
      const startTime =
        parsed.start_time && isValidTimeHHMM(parsed.start_time)
          ? normalizeTimeHHMM(parsed.start_time)
          : null;
      const endTime =
        parsed.end_time && isValidTimeHHMM(parsed.end_time)
          ? normalizeTimeHHMM(parsed.end_time)
          : null;
      const evRecEndType =
        parsed.recurrence_duration_value && parsed.recurrence_duration_unit
          ? "duration"
          : parsed.recurrence_end_date
            ? "until"
            : parsed.recurrence_count
              ? "count"
              : "never";
      const created = await createCalendarEvent(userId, {
        kind: parsed.kind,
        title: parsed.title,
        eventDate: parsed.event_date,
        startTime,
        endTime,
        allDay:
          parsed.kind === "birthday"
            ? true
            : Boolean(parsed.all_day ?? !startTime),
        colorVariant: parsed.color_variant as RoutineColorVariant | undefined,
        notes: parsed.notes ?? null,
        ...(parsed.recurrence_frequency
          ? {
              recurrenceFrequency: parsed.recurrence_frequency,
              recurrenceInterval: parsed.recurrence_interval ?? 1,
              recurrenceStartDate: parsed.event_date,
              recurrenceEndType: evRecEndType,
              recurrenceEndDate: parsed.recurrence_end_date ?? null,
              recurrenceCount: parsed.recurrence_count ?? null,
              recurrenceDurationValue: parsed.recurrence_duration_value ?? null,
              recurrenceDurationUnit: parsed.recurrence_duration_unit ?? null,
            }
          : {}),
      });
      invalidateOverviewCache();
      return {
        result: { ok: true, event: created },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "tasks",
          title:
            created.kind === "birthday"
              ? `Aniversário: ${created.title}`
              : `Evento: ${created.title}`,
          subtitle: created.allDay
            ? `${created.eventDate} · ${created.kind === "birthday" ? "Anual" : "Dia inteiro"}`
            : `${created.eventDate} · ${created.startTime ?? ""} - ${created.endTime ?? ""}`,
          badge: created.kind === "birthday" ? "Aniversário" : "Calendário",
          entityType: "calendar_event",
          entityId: created.id,
        },
      };
    }

    case "create_reminder": {
      const parsed = reminderSchema.parse(rawArgs);
      const overview = await loadOverview();
      const targetTitle = normalizeDedupeText(parsed.title);
      const targetMs = Date.parse(parsed.remind_at);
      const existingReminder = overview.reminders.find((r) => {
        if (r.completed) return false;
        if (normalizeDedupeText(r.title) !== targetTitle) return false;
        const rMs = Date.parse(r.remindAt);
        if (Number.isNaN(targetMs) || Number.isNaN(rMs)) return true;
        return Math.abs(rMs - targetMs) <= 5 * 60 * 1000;
      });
      if (existingReminder) {
        return {
          result: {
            ok: true,
            duplicate: true,
            reminder: existingReminder,
            message: `O lembrete "${existingReminder.title}" já está agendado para esse horário. Não foi duplicado.`,
          },
        };
      }
      const reminder = await createReminder(userId, {
        title: parsed.title,
        remindAt: parsed.remind_at,
        recurrence: parsed.recurrence,
      });
      overview.reminders.push(reminder);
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
      const overview = await loadOverview();
      const targetName = normalizeDedupeText(parsed.name);
      const existingHabit = overview.habits.find(
        (h) => normalizeDedupeText(h.name) === targetName
      );
      if (existingHabit) {
        return {
          result: {
            ok: true,
            duplicate: true,
            habit: existingHabit,
            message: `O hábito "${existingHabit.name}" já existe. Não foi duplicado.`,
          },
        };
      }
      const habit = await createHabit(userId, {
        name: parsed.name,
        frequency: parsed.frequency,
        frequencyType: parsed.frequency_type ?? parsed.frequency,
        frequencyDays: parsed.frequency_days,
        weeklyTarget: parsed.weekly_target,
        goalType: parsed.goal_type,
        unit: parsed.unit,
        targetValue: parsed.target_value,
        stepValue: parsed.step_value,
        color: parsed.color,
        showOnNow: parsed.show_on_now,
      });
      const todayKey = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
      const habitStats = computeHabitWithStats(habit, [], todayKey);
      overview.habits.push(habitStats);
      const quantSubtitle =
        habitStats.goalType === "quant"
          ? ` • Meta: ${formatHabitNumber(habitStats.targetValue)} ${habitStats.unit}`
          : "";
      return {
        result: { ok: true, habit: habitStats },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "habits",
          title: `Novo hábito: ${habit.name}`,
          subtitle: `${formatFrequencyLabel(habitStats)}${quantSubtitle}`,
          badge: "Criado",
          entityType: "habit",
          entityId: habit.id,
        },
      };
    }

    case "log_habit": {
      const parsed = logHabitSchema.parse(rawArgs);
      if (!parsed.completed && !parsed.excused && parsed.amount === undefined) {
        const overview = await loadOverview();
        const q = parsed.habit_name.trim().toLowerCase();
        const found = overview.habits.find(
          (h) =>
            h.name.toLowerCase().includes(q) || q.includes(h.name.toLowerCase())
        );
        if (!found) {
          return {
            result: { ok: false, error: `Hábito "${parsed.habit_name}" não encontrado.` },
          };
        }
        const toggled = await toggleHabitForDate(userId, found.id, parsed.date, false);
        const updatedHabit = toggled.habit ?? found;
        return {
          result: { ok: true, habit: updatedHabit, completed: false },
          actionCard: {
            id: crypto.randomUUID(),
            toolName: name,
            module: "habits",
            title: `Hábito desmarcado: ${updatedHabit.name}`,
            subtitle: `Sequência atual: ${updatedHabit.streak} ${updatedHabit.streak === 1 ? "dia" : "dias"}`,
            badge: "Desmarcado",
            entityType: "habit_log",
            entityId: updatedHabit.id,
          },
        };
      }
      const { habit } = await logHabitByName(
        userId,
        parsed.habit_name,
        parsed.date,
        {
          amount: parsed.amount,
          unit: parsed.unit,
          mode: parsed.mode,
          excused: parsed.excused,
        }
      );

      if (parsed.excused) {
        return {
          result: { ok: true, habit, excused: true },
          actionCard: {
            id: crypto.randomUUID(),
            toolName: name,
            module: "habits",
            title: `Folga justificada: ${habit.name}`,
            subtitle: `Streak preservado em ${habit.streak} ${habit.streak === 1 ? "dia" : "dias"}`,
            badge: "Folga",
            entityType: "habit_log",
            entityId: habit.id,
          },
        };
      }

      if (habit.goalType === "quant") {
        const pct = Math.min(
          100,
          Math.round((habit.todayProgress / Math.max(0.01, habit.targetValue)) * 100)
        );
        return {
          result: { ok: true, habit },
          actionCard: {
            id: crypto.randomUUID(),
            toolName: name,
            module: "habits",
            title: `${habit.completedToday ? "Meta atingida" : "Progresso"}: ${habit.name}`,
            subtitle: `${formatHabitNumber(habit.todayProgress)} / ${formatHabitNumber(habit.targetValue)} ${habit.unit} (${pct}%) • Streak: ${habit.streak}d`,
            badge: `${pct}%`,
            entityType: "habit_log",
            entityId: habit.id,
          },
        };
      }

      return {
        result: { ok: true, habit },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "habits",
          title: `Hábito feito: ${habit.name}`,
          subtitle: `Sequência atual: ${habit.streak} ${habit.streak === 1 ? "dia" : "dias"}`,
          badge: `${habit.streak}d`,
          entityType: "habit_log",
          entityId: habit.id,
        },
      };
    }

    case "log_meal": {
      const parsed = logMealSchema.parse(rawArgs);
      const overview = await loadOverview();
      const targetName = normalizeDedupeText(parsed.name);
      const existingMeal = overview.meals.find(
        (m) =>
          m.mealType === parsed.meal_type &&
          normalizeDedupeText(m.name) === targetName &&
          Math.abs(m.calories - parsed.calories) <= 15 &&
          isWithinRecentWindow(m.createdAt, RECENT_LOG_DEDUPE_MS)
      );
      if (existingMeal) {
        return {
          result: {
            ok: true,
            duplicate: true,
            meal: existingMeal,
            message: `A refeição "${existingMeal.name}" acabou de ser registrada. Não foi duplicada.`,
          },
        };
      }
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
      overview.meals.unshift(meal);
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
      const overview = await loadOverview();
      const targetTitle = normalizeDedupeText(parsed.title);
      const targetContent = normalizeDedupeText(parsed.content);
      const existingEntry = overview.journalEntries.find(
        (j) =>
          normalizeDedupeText(j.title) === targetTitle &&
          normalizeDedupeText(j.content) === targetContent &&
          isWithinRecentWindow(j.createdAt, RECENT_LOG_DEDUPE_MS)
      );
      if (existingEntry) {
        return {
          result: {
            ok: true,
            duplicate: true,
            entry: existingEntry,
            message: "Esse registro no diário acabou de ser salvo. Não foi duplicado.",
          },
        };
      }
      const entry = await createJournalEntry(userId, {
        title: parsed.title,
        content: parsed.content,
        entryType: parsed.entry_type,
        mood: parsed.mood,
        tags: parsed.tags,
      });
      overview.journalEntries.unshift(entry);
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
      const overview = await loadOverview();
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

      invalidateOverviewCache();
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
            subscriptionId:
              u.subscriptionId === null
                ? null
                : typeof u.subscriptionId === "string"
                  ? u.subscriptionId
                  : undefined,
            savingsGoalId:
              u.savingsGoalId === null
                ? null
                : typeof u.savingsGoalId === "string"
                  ? u.savingsGoalId
                  : undefined,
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
            scope: u.scope === "personal" || u.scope === "business" ? u.scope : undefined,
            kind: u.kind === "fixed" || u.kind === "budget" ? u.kind : undefined,
            name: typeof u.name === "string" ? u.name : undefined,
            amount: u.amount !== undefined ? Number(u.amount) : undefined,
            billingCycle:
              u.billingCycle === "monthly" || u.billingCycle === "yearly"
                ? u.billingCycle
                : undefined,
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
            scope: u.scope === "personal" || u.scope === "business" ? u.scope : undefined,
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
            scope: u.scope === "personal" || u.scope === "business" ? u.scope : undefined,
            name: typeof u.name === "string" ? u.name : undefined,
            brand: typeof u.brand === "string" ? u.brand : undefined,
            creditLimit: u.creditLimit !== undefined ? Number(u.creditLimit) : undefined,
            closingDay: u.closingDay !== undefined ? Number(u.closingDay) : undefined,
            dueDay: u.dueDay !== undefined ? Number(u.dueDay) : undefined,
            color: typeof u.color === "string" ? u.color : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "finances",
                  title: `Cartão editado: ${updated.name}`,
                  subtitle: `Fecha dia ${updated.closingDay} • Vence dia ${updated.dueDay}`,
                  badge: formatBRL(updated.creditLimit),
                  entityType: "credit_card",
                  entityId: updated.id,
                }
              : undefined,
          };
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
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "tasks",
                  title: `Tarefa editada: ${updated.title}`,
                  subtitle: updated.dueDate ? `Prazo: ${updated.dueDate}` : "Atualizada",
                  badge: priorityLabels[updated.priority] ?? updated.priority,
                  entityType: "task",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "reminder": {
          const item =
            overview.reminders.find((r) => r.id === parsed.id) ??
            overview.reminders.find((r) => r.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Lembrete não encontrado." } };
          const updated = await updateReminder(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            remindAt: typeof u.remindAt === "string" ? u.remindAt : undefined,
            recurrence:
              u.recurrence === "once" ||
              u.recurrence === "daily" ||
              u.recurrence === "weekly" ||
              u.recurrence === "monthly"
                ? u.recurrence
                : undefined,
            completed: typeof u.completed === "boolean" ? u.completed : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "reminders",
                  title: `Lembrete editado: ${updated.title}`,
                  subtitle: updated.completed ? "Concluído" : "Atualizado",
                  badge: updated.recurrence,
                  entityType: "reminder",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "habit": {
          const item =
            overview.habits.find((h) => h.id === parsed.id) ??
            overview.habits.find((h) => h.name.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Hábito não encontrado." } };
          const updated = await updateHabit(userId, item.id, {
            name: typeof u.name === "string" ? u.name : undefined,
            color: typeof u.color === "string" ? u.color : undefined,
            frequency:
              u.frequency === "daily" || u.frequency === "weekly"
                ? u.frequency
                : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "habits",
                  title: `Hábito editado: ${updated.name}`,
                  subtitle: updated.frequency === "daily" ? "Diário" : "Semanal",
                  badge: "Atualizado",
                  entityType: "habit",
                  entityId: updated.id,
                }
              : undefined,
          };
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
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "diet",
                  title: `Refeição editada: ${updated.name}`,
                  subtitle: `P: ${updated.proteinG}g • C: ${updated.carbsG}g • G: ${updated.fatG}g`,
                  badge: `${updated.calories} kcal`,
                  entityType: "meal",
                  entityId: updated.id,
                }
              : undefined,
          };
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
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "journal",
                  title: `Nota editada: ${updated.title || "Anotação"}`,
                  subtitle: updated.content.slice(0, 68),
                  badge: updated.mood,
                  entityType: "journal",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "resolution_node": {
          const item =
            overview.resolutionNodes.find((n) => n.id === parsed.id) ??
            overview.resolutionNodes.find((n) => n.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Meta/resolução não encontrada." } };
          const updated = await updateResolutionNode(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            notes: typeof u.notes === "string" ? u.notes : undefined,
            category: typeof u.category === "string" ? u.category : undefined,
            color: typeof u.color === "string" ? u.color : undefined,
            completed: typeof u.completed === "boolean" ? u.completed : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "resolutions",
                  title: `Resolução editada: ${updated.title}`,
                  subtitle: updated.category,
                  badge: updated.completed ? "Concluída" : "Atualizada",
                  entityType: "resolution_node",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "resolution_board": {
          const item =
            overview.resolutionBoards.find((b) => b.id === parsed.id) ??
            overview.resolutionBoards.find((b) => b.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Quadro de resoluções não encontrado." } };
          const updated = await updateResolutionBoard(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            description: typeof u.description === "string" ? u.description : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "resolutions",
                  title: `Quadro editado: ${updated.title}`,
                  subtitle: updated.description || "Mapa de Resoluções",
                  badge: "Quadro",
                  entityType: "resolution_board",
                  entityId: updated.id,
                }
              : undefined,
          };
        }
        case "reward": {
          const item =
            overview.rewards.items.find((r) => r.id === parsed.id) ??
            overview.rewards.items.find((r) => r.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Recompensa não encontrada." } };
          const updated = await updateUserReward(userId, item.id, {
            title: typeof u.title === "string" ? u.title : undefined,
            description: typeof u.description === "string" ? u.description : undefined,
            costPoints: u.costPoints !== undefined ? Number(u.costPoints) : undefined,
            repeatable: typeof u.repeatable === "boolean" ? u.repeatable : undefined,
            pinned: typeof u.pinned === "boolean" ? u.pinned : undefined,
          });
          return {
            result: { ok: true, updated },
            actionCard: updated
              ? {
                  id: crypto.randomUUID(),
                  toolName: name,
                  module: "rewards",
                  title: `Recompensa editada: ${updated.title}`,
                  subtitle: updated.repeatable ? "Recorrente" : "Única",
                  badge: updated.costPoints > 0 ? `${updated.costPoints} pts` : "Por meta",
                  entityType: "reward",
                  entityId: updated.id,
                }
              : undefined,
          };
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
      const overview = await loadOverview();
      const q = (parsed.search_query ?? "").toLowerCase();

      invalidateOverviewCache();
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
        case "resolution_board": {
          const item =
            overview.resolutionBoards.find((b) => b.id === parsed.id) ??
            overview.resolutionBoards.find((b) => b.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Quadro de resoluções não encontrado." } };
          await deleteResolutionBoard(userId, item.id);
          return { result: { ok: true, deleted: item.title } };
        }
        case "reward": {
          const item =
            overview.rewards.items.find((r) => r.id === parsed.id) ??
            overview.rewards.items.find((r) => r.title.toLowerCase().includes(q));
          if (!item) return { result: { ok: false, error: "Recompensa não encontrada." } };
          await deleteUserReward(userId, item.id);
          return { result: { ok: true, deleted: item.title } };
        }
      }
    }

    // --- LIMPEZA EM MASSA DE UM MÓDULO (COM CONFIRMAÇÃO OBRIGATÓRIA) ---
    case "clear_module_records": {
      const parsed = clearModuleSchema.parse(rawArgs);
      const info = moduleClearLabels[parsed.target_module];
      if (!parsed.confirmed) {
        const overview = await loadOverview();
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
      invalidateOverviewCache();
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

    case "create_resolution_board": {
      const parsed = createResolutionBoardSchema.parse(rawArgs);
      const overview = await loadOverview();
      const targetTitle = normalizeDedupeText(parsed.title);
      const existingBoard = overview.resolutionBoards.find(
        (b) => normalizeDedupeText(b.title) === targetTitle
      );
      if (existingBoard) {
        return {
          result: {
            ok: true,
            duplicate: true,
            board: existingBoard,
            message: `O quadro "${existingBoard.title}" já existe em Resoluções. Não foi duplicado.`,
          },
        };
      }
      const board = await createResolutionBoard(userId, {
        title: parsed.title.trim(),
        description: parsed.description.trim(),
      });
      overview.resolutionBoards.push(board);
      return {
        result: { ok: true, board },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "resolutions",
          title: `Quadro: ${board.title}`,
          subtitle: board.description || "Novo mapa de resoluções",
          badge: "Quadro",
          entityType: "resolution_board",
          entityId: board.id,
        },
      };
    }

    case "create_resolution": {
      const parsed = createResolutionSchema.parse(rawArgs);
      const overview = await loadOverview();

      const targetMainTitle = normalizeDedupeText(parsed.title);
      const existingMainNode = overview.resolutionNodes.find(
        (n) =>
          n.kind === "main" &&
          normalizeDedupeText(n.title) === targetMainTitle
      );

      let board = existingMainNode
        ? overview.resolutionBoards.find((b) => b.id === existingMainNode.boardId)
        : parsed.board_title
          ? overview.resolutionBoards.find((b) =>
              b.title.toLowerCase().includes(parsed.board_title!.toLowerCase())
            )
          : overview.resolutionBoards[0];

      if (!board) {
        board = await createResolutionBoard(userId, {
          title: parsed.board_title?.trim() || "Resoluções 2027",
        });
        overview.resolutionBoards.push(board);
      }

      const boardExistingNodes = overview.resolutionNodes.filter(
        (n) => n.boardId === board!.id
      );

      if (existingMainNode) {
        const existingTitles = new Set(
          boardExistingNodes.map((n) => normalizeDedupeText(n.title))
        );
        const newSubGoals = parsed.sub_goals.filter((sg) => {
          const k = normalizeDedupeText(sg);
          if (!k || existingTitles.has(k)) return false;
          existingTitles.add(k);
          return true;
        });

        if (newSubGoals.length === 0) {
          return {
            result: {
              ok: true,
              duplicate: true,
              board: board.title,
              mainNode: existingMainNode,
              message: `A meta principal "${existingMainNode.title}" já existe no quadro "${board.title}". Não foi criada novamente para evitar duplicidade.`,
            },
          };
        }

        const subPositions = computeAiRoutePositions({
          parent: {
            x: existingMainNode.x,
            y: existingMainNode.y,
            width: existingMainNode.width,
            height: existingMainNode.height,
          },
          existingNodes: boardExistingNodes.map((n) => ({
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.height,
          })),
          count: newSubGoals.length,
          layout: parsed.layout,
        });

        const addedSubNodes = [];
        for (let i = 0; i < newSubGoals.length; i++) {
          const pos = subPositions[i];
          const sn = await createResolutionNode(userId, {
            boardId: board.id,
            title: newSubGoals[i],
            kind: "sub",
            category: parsed.category,
            color: i === 0 ? "sky" : "violet",
            x: pos.x,
            y: pos.y,
            width: pos.width,
            height: pos.height,
          });
          addedSubNodes.push(sn);
          overview.resolutionNodes.push(sn);
        }
        for (let i = 0; i < addedSubNodes.length; i++) {
          const targetId =
            parsed.layout === "chain" && i < addedSubNodes.length - 1
              ? addedSubNodes[i + 1].id
              : existingMainNode.id;
          await createResolutionEdge(userId, {
            boardId: board.id,
            sourceNodeId: addedSubNodes[i].id,
            targetNodeId: targetId,
          });
        }
        return {
          result: {
            ok: true,
            reusedMainNode: true,
            board: board.title,
            mainNode: existingMainNode,
            subNodesCount: addedSubNodes.length,
          },
          actionCard: {
            id: crypto.randomUUID(),
            toolName: name,
            module: "resolutions",
            title: `Sub-metas ligadas a ${existingMainNode.title}`,
            subtitle: `${board.title} • ${addedSubNodes.length} novas sub-metas`,
            badge: existingMainNode.category,
            entityType: "resolution_node",
            entityId: existingMainNode.id,
          },
        };
      }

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
      overview.resolutionNodes.push(mainNode);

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
        layout: parsed.layout,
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
        overview.resolutionNodes.push(sn);
      }

      for (let i = 0; i < subNodes.length; i++) {
        const targetId =
          parsed.layout === "chain" && i < subNodes.length - 1
            ? subNodes[i + 1].id
            : mainNode.id;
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

    case "add_resolution_subgoal": {
      const parsed = addResolutionSubgoalSchema.parse(rawArgs);
      const overview = await loadOverview();

      let parentNode = parsed.parent_title_query?.trim()
        ? overview.resolutionNodes.find((n) =>
            n.title
              .toLowerCase()
              .includes(parsed.parent_title_query!.trim().toLowerCase())
          )
        : undefined;

      let board = parentNode
        ? overview.resolutionBoards.find((b) => b.id === parentNode!.boardId)
        : parsed.board_title?.trim()
          ? overview.resolutionBoards.find((b) =>
              b.title
                .toLowerCase()
                .includes(parsed.board_title!.trim().toLowerCase())
            )
          : overview.resolutionBoards[0];

      if (!board) {
        board = await createResolutionBoard(userId, {
          title: parsed.board_title?.trim() || "Resoluções 2027",
        });
        overview.resolutionBoards.push(board);
      }

      const boardNodes = overview.resolutionNodes.filter(
        (n) => n.boardId === board!.id
      );
      if (!parentNode && !parsed.parent_title_query?.trim()) {
        parentNode = boardNodes.find((n) => n.kind === "main");
      }

      const category = parsed.category?.trim() || parentNode?.category || "Pessoal";
      const existingBoardTitles = new Set(
        boardNodes.map((n) => normalizeDedupeText(n.title))
      );
      const uniqueSubGoals = parsed.sub_goals.filter((sg) => {
        const key = normalizeDedupeText(sg);
        if (!key || existingBoardTitles.has(key)) return false;
        existingBoardTitles.add(key);
        return true;
      });
      if (uniqueSubGoals.length === 0) {
        return {
          result: {
            ok: true,
            duplicate: true,
            board: board.title,
            message: `Essas sub-metas já existem no quadro "${board.title}". Nenhuma cópia foi criada.`,
          },
        };
      }
      const subNodes = [];

      if (parentNode) {
        const subPositions = computeAiRoutePositions({
          parent: {
            x: parentNode.x,
            y: parentNode.y,
            width: parentNode.width,
            height: parentNode.height,
          },
          existingNodes: boardNodes.map((n) => ({
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.height,
          })),
          count: uniqueSubGoals.length,
          layout: parsed.layout,
        });

        for (let i = 0; i < uniqueSubGoals.length; i++) {
          const pos = subPositions[i];
          const sn = await createResolutionNode(userId, {
            boardId: board.id,
            title: uniqueSubGoals[i],
            notes: uniqueSubGoals.length === 1 ? parsed.notes : "",
            kind: "sub",
            category,
            color: i % 2 === 0 ? "sky" : "violet",
            x: pos.x,
            y: pos.y,
            width: pos.width,
            height: pos.height,
          });
          subNodes.push(sn);
        }

        for (let i = 0; i < subNodes.length; i++) {
          const targetId =
            parsed.layout === "chain" && i < subNodes.length - 1
              ? subNodes[i + 1].id
              : parentNode.id;
          await createResolutionEdge(userId, {
            boardId: board.id,
            sourceNodeId: subNodes[i].id,
            targetNodeId: targetId,
          });
        }
      } else {
        const occupied = boardNodes.map((n) => normalizeNodeRect(n));
        for (let i = 0; i < uniqueSubGoals.length; i++) {
          const spot = findNearestFreeSpot(240 + i * 280, 180, 240, 140, occupied);
          occupied.push(
            normalizeNodeRect({ x: spot.x, y: spot.y, width: 240, height: 140 })
          );
          const sn = await createResolutionNode(userId, {
            boardId: board.id,
            title: uniqueSubGoals[i],
            notes: uniqueSubGoals.length === 1 ? parsed.notes : "",
            kind: "sub",
            category,
            color: "sky",
            x: spot.x,
            y: spot.y,
            width: 240,
            height: 140,
          });
          subNodes.push(sn);
        }
      }

      return {
        result: {
          ok: true,
          board: board.title,
          parent: parentNode?.title ?? null,
          createdNodes: subNodes,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "resolutions",
          title:
            subNodes.length === 1
              ? `Sub-meta: ${subNodes[0].title}`
              : `${subNodes.length} sub-metas adicionadas`,
          subtitle: parentNode ? `Ligada a ${parentNode.title}` : board.title,
          badge: category,
          entityType: "resolution_node",
          entityId: subNodes[0]?.id,
        },
      };
    }

    case "connect_resolution_nodes": {
      const parsed = connectResolutionNodesSchema.parse(rawArgs);
      const overview = await loadOverview();
      const sq = parsed.source_query.trim().toLowerCase();
      const tq = parsed.target_query.trim().toLowerCase();
      const source = overview.resolutionNodes.find((n) =>
        n.title.toLowerCase().includes(sq)
      );
      const target = overview.resolutionNodes.find(
        (n) => n.id !== source?.id && n.title.toLowerCase().includes(tq)
      );
      if (!source || !target) {
        return {
          result: {
            ok: false,
            error: "Não encontrei ambos os balões informados no mapa de Resoluções.",
          },
        };
      }
      if (source.boardId !== target.boardId) {
        return {
          result: {
            ok: false,
            error: "Os dois balões estão em quadros diferentes e não podem ser conectados.",
          },
        };
      }
      const existingEdge = overview.resolutionEdges.find(
        (e) => e.sourceNodeId === source.id && e.targetNodeId === target.id
      );
      if (existingEdge) {
        return {
          result: {
            ok: true,
            duplicate: true,
            edge: existingEdge,
            message: `Os balões "${source.title}" e "${target.title}" já estão conectados.`,
          },
        };
      }
      const edge = await createResolutionEdge(userId, {
        boardId: source.boardId,
        sourceNodeId: source.id,
        targetNodeId: target.id,
      });
      overview.resolutionEdges.push(edge);
      return {
        result: { ok: true, edge, source: source.title, target: target.title },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "resolutions",
          title: "Conexão criada no mapa",
          subtitle: `${source.title} -> ${target.title}`,
          badge: "Rota",
          entityType: "overview",
        },
      };
    }

    case "toggle_resolution_node": {
      const parsed = toggleResolutionSchema.parse(rawArgs);
      const overview = await loadOverview();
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
      const overview = await loadOverview();
      const targetTitle = normalizeDedupeText(parsed.title);
      const existingReward = overview.rewards.items.find(
        (r) => !r.archived && normalizeDedupeText(r.title) === targetTitle
      );
      if (existingReward) {
        return {
          result: {
            ok: true,
            duplicate: true,
            reward: existingReward,
            message: `A recompensa "${existingReward.title}" já existe. Não foi duplicada.`,
          },
        };
      }
      let linkedResolutionNodeId: string | null = null;
      let linkedNodeTitle: string | null = null;

      if (parsed.linked_resolution_query?.trim()) {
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
      overview.rewards.items.unshift(created);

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
      const overview = await loadOverview();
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

    case "purchase_ciro_cosmetic": {
      const parsed = purchaseCosmeticToolSchema.parse(rawArgs);
      const q = parsed.cosmetic_query
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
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
      const res = await purchaseRareCosmetic(userId, matched.id);
      if (!res.ok) {
        return { result: { ok: false, error: res.error } };
      }
      return {
        result: {
          ok: true,
          cosmetic: matched.name,
          availablePoints: res.rewards?.summary.availablePoints ?? 0,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "rewards",
          title: `Desbloqueado: ${matched.name}`,
          subtitle: "Já equipado no Ciro",
          badge: matched.costPoints ? `-${matched.costPoints} pts` : "Raro",
          entityType: "reward",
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

      const overview = await loadOverview();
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

    case "update_profile_preferences": {
      const parsed = updateProfilePreferencesSchema.parse(rawArgs);
      let nextMemory: string | undefined = parsed.ai_memory;
      let memorySkippedReason: string | null = null;
      if (parsed.append_memory?.trim()) {
        const addition = parsed.append_memory.trim().replace(/\s+/g, " ");
        const sensitivePattern =
          /\b(senha|password|pin\s*[:=]|cvv|cpf\s*[:=]?\s*\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4})\b/i;
        if (sensitivePattern.test(addition)) {
          memorySkippedReason = "Informação sensível ignorada por segurança.";
        } else {
          const overview = await loadOverview();
          const existingMem = (overview.profile.aiMemory ?? "").trim();
          const existingLines = existingMem
            .split(/\r?\n/)
            .map((l) => normalizeDedupeText(l))
            .filter(Boolean);
          const normAddition = normalizeDedupeText(addition);
          const alreadyExists =
            normAddition.length > 0 &&
            existingLines.some(
              (line) =>
                line === normAddition ||
                (normAddition.length >= 12 && line.includes(normAddition))
            );
          if (alreadyExists) {
            memorySkippedReason = "Informação já registrada na memória.";
          } else {
            const combined = existingMem
              ? `${existingMem}\n${addition}`
              : addition;
            nextMemory =
              combined.length <= 3000
                ? combined
                : combined.slice(combined.length - 3000);
          }
        }
      }

      const hasOtherUpdate =
        parsed.display_name !== undefined ||
        parsed.ai_tone !== undefined ||
        parsed.daily_calorie_goal !== undefined ||
        parsed.daily_protein_goal !== undefined ||
        parsed.daily_carbs_goal !== undefined ||
        parsed.daily_fat_goal !== undefined ||
        parsed.focus_modules !== undefined;

      if (nextMemory === undefined && !hasOtherUpdate && memorySkippedReason) {
        return {
          result: { ok: true, skipped: true, message: memorySkippedReason },
        };
      }

      const updated = await updateUserProfile(userId, {
        displayName: parsed.display_name?.trim() || undefined,
        aiTone: parsed.ai_tone,
        aiMemory: nextMemory,
        dailyCalorieGoal: parsed.daily_calorie_goal,
        dailyProteinGoal: parsed.daily_protein_goal,
        dailyCarbsGoal: parsed.daily_carbs_goal,
        dailyFatGoal: parsed.daily_fat_goal,
        focusModules: parsed.focus_modules
          ? Array.from(new Set(parsed.focus_modules))
          : undefined,
        onboardingCompleted: parsed.focus_modules ? true : undefined,
      });
      invalidateOverviewCache();

      const isDietChange =
        parsed.daily_calorie_goal !== undefined ||
        parsed.daily_protein_goal !== undefined ||
        parsed.daily_carbs_goal !== undefined ||
        parsed.daily_fat_goal !== undefined;
      const isFocusChange = parsed.focus_modules !== undefined;
      const isMemoryAppend = Boolean(
        parsed.append_memory?.trim() && nextMemory !== undefined && !isDietChange && !isFocusChange
      );

      return {
        result: { ok: true, profile: updated },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: isDietChange ? "diet" : "journal",
          title: isDietChange
            ? "Metas da dieta atualizadas"
            : isFocusChange
              ? "Focos da aba Agora atualizados"
              : isMemoryAppend
                ? "Contexto salvo na Memória do Ciro"
                : "Preferências do Ciro salvas",
          subtitle: isDietChange
            ? `${updated.dailyCalorieGoal} kcal • P:${updated.dailyProteinGoal}g C:${updated.dailyCarbsGoal}g G:${updated.dailyFatGoal}g`
            : isFocusChange
              ? `${(updated.focusModules ?? []).length} módulos em destaque`
              : isMemoryAppend
                ? parsed.append_memory!.trim().slice(0, 90)
                : `Nome: ${updated.displayName} • Tom: ${updated.aiTone ?? "equilibrado"}`,
          badge: isDietChange
            ? `${updated.dailyCalorieGoal} kcal`
            : isFocusChange
              ? "Focos"
              : "Memória",
          entityType: "overview",
        },
      };
    }

    case "generate_weekly_summary": {
      const summary = await generateWeeklySummaryForUser(userId);
      return {
        result: { ok: true, summary },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: name,
          module: "summary",
          title: "Resumo semanal gerado",
          subtitle: `Período ${summary.weekStart} a ${summary.weekEnd}`,
          badge: "Resumo",
          entityType: "overview",
        },
      };
    }

    case "create_routine_block": {
      const parsed = createRoutineBlockSchema.parse(rawArgs);
      if (
        !isValidTimeHHMM(parsed.start_time) ||
        !isValidTimeHHMM(parsed.end_time)
      ) {
        return {
          result: {
            ok: false,
            error: "Horário inválido. Use o formato HH:MM (ex: 09:00 e 11:00).",
          },
        };
      }
      const startTime = normalizeTimeHHMM(parsed.start_time);
      const endTime = normalizeTimeHHMM(parsed.end_time);
      if (endTime <= startTime) {
        return {
          result: {
            ok: false,
            error: "O horário de término precisa ser maior que o de início.",
          },
        };
      }

      const uniqueDays = Array.from(
        new Set(parsed.days_of_week as RoutineDayOfWeek[])
      ).sort((a, b) => a - b);

      const overview = await loadOverview();
      const normTitle = normalizeDedupeText(parsed.title);

      // Anti-duplicidade: filtra dias onde ja existe bloco identico
      const existingBlocks = overview.routineBlocks ?? [];
      const nonDuplicateDays = uniqueDays.filter(
        (day) =>
          !existingBlocks.some(
            (b) =>
              b.dayOfWeek === day &&
              normalizeDedupeText(b.title) === normTitle &&
              b.startTime === startTime &&
              b.endTime === endTime
          )
      );

      if (nonDuplicateDays.length === 0) {
        return {
          result: {
            ok: true,
            duplicate: true,
            message:
              "Esse bloco já está cadastrado exatamente nesse horário e nesses dias.",
          },
        };
      }

      // Validacao de conflito de horario antes de criar
      const conflicts = findRoutineConflicts(
        existingBlocks,
        nonDuplicateDays,
        startTime,
        endTime
      );
      if (conflicts.length > 0 && !parsed.allow_overlap) {
        return {
          result: {
            ok: false,
            needs_confirmation: true,
            conflicts: conflicts.map((c) => ({
              id: c.block.id,
              title: c.block.title,
              day_of_week: c.block.dayOfWeek,
              day_label: ROUTINE_DAYS[c.block.dayOfWeek]?.full ?? c.dayShort,
              start_time: c.block.startTime,
              end_time: c.block.endTime,
            })),
            message:
              "Conflito de horário detectado. Avise o usuário sobre o(s) bloco(s) conflitante(s) e pergunte se prefere ajustar o horário ou manter lado a lado (rechamando com allow_overlap=true).",
          },
        };
      }

      let linkedHabitId: string | null = null;
      if (parsed.linked_habit_name?.trim()) {
        const needle = normalizeDedupeText(parsed.linked_habit_name);
        const matchHabit = overview.habits.find(
          (h) =>
            normalizeDedupeText(h.name) === needle ||
            normalizeDedupeText(h.name).includes(needle)
        );
        if (matchHabit) linkedHabitId = matchHabit.id;
      }

      let linkedResolutionId: string | null = null;
      if (parsed.linked_resolution_title?.trim()) {
        const needle = normalizeDedupeText(parsed.linked_resolution_title);
        const matchNode = overview.resolutionNodes.find(
          (n) =>
            normalizeDedupeText(n.title) === needle ||
            normalizeDedupeText(n.title).includes(needle)
        );
        if (matchNode) linkedResolutionId = matchNode.id;
      }

      const recEndType =
        parsed.recurrence_duration_value && parsed.recurrence_duration_unit
          ? "duration"
          : parsed.recurrence_end_date
            ? "until"
            : parsed.recurrence_count
              ? "count"
              : "never";

      const created = await createRoutineBlocks(userId, {
        daysOfWeek: nonDuplicateDays,
        title: parsed.title.trim(),
        startTime,
        endTime,
        colorVariant: parsed.color_variant as RoutineColorVariant,
        notes: parsed.notes ?? null,
        linkedHabitId,
        linkedResolutionId,
        recurrenceFrequency: parsed.recurrence_frequency ?? "weekly",
        recurrenceInterval: parsed.recurrence_interval ?? 1,
        recurrenceWeekdays: nonDuplicateDays,
        recurrenceStartDate:
          parsed.recurrence_start_date ?? getSaoPauloNowInfo().dateKey,
        recurrenceEndType: recEndType,
        recurrenceEndDate: parsed.recurrence_end_date ?? null,
        recurrenceCount: parsed.recurrence_count ?? null,
        recurrenceDurationValue: parsed.recurrence_duration_value ?? null,
        recurrenceDurationUnit: parsed.recurrence_duration_unit ?? null,
      });
      invalidateOverviewCache();

      const daysLabel = nonDuplicateDays
        .map((d) => ROUTINE_DAYS[d]?.short ?? String(d))
        .join(", ");

      return {
        result: {
          ok: true,
          blocks: created,
          daysLabel,
          overlapped: conflicts.length > 0,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: "create_routine_block",
          module: "tasks",
          title: `Rotina: ${parsed.title.trim()}`,
          subtitle: `${daysLabel} · ${startTime} - ${endTime}`,
          badge:
            created.length > 1
              ? `${created.length} dias`
              : ROUTINE_DAYS[nonDuplicateDays[0]]?.short ?? "Rotina",
          entityType: "routine_block",
          entityId: created[0]?.id,
        },
      };
    }

    case "toggle_routine_block_completion": {
      const parsed = toggleRoutineBlockSchema.parse(rawArgs);
      const overview = await loadOverview();
      const allBlocks = overview.routineBlocks ?? [];
      if (allBlocks.length === 0) {
        return {
          result: {
            ok: false,
            error: "Nenhum bloco de rotina cadastrado ainda.",
          },
        };
      }

      const nowInfo = getSaoPauloNowInfo();
      const requestedDay = (parsed.day_of_week ??
        nowInfo.dayOfWeek) as RoutineDayOfWeek;

      let matched = parsed.block_id
        ? allBlocks.find((b) => b.id === parsed.block_id) ?? null
        : null;

      if (!matched && parsed.title_query?.trim()) {
        const needle = normalizeDedupeText(parsed.title_query);
        const findInList = (list: typeof allBlocks) =>
          list.find((b) => normalizeDedupeText(b.title) === needle) ??
          list.find((b) => normalizeDedupeText(b.title).includes(needle)) ??
          list.find((b) => needle.includes(normalizeDedupeText(b.title)));

        const dayList = allBlocks.filter((b) => b.dayOfWeek === requestedDay);
        matched = findInList(dayList) ?? null;

        if (!matched && parsed.day_of_week === undefined) {
          const allMatches = allBlocks.filter((b) => {
            const norm = normalizeDedupeText(b.title);
            return (
              norm === needle || norm.includes(needle) || needle.includes(norm)
            );
          });
          if (allMatches.length === 1) {
            matched = allMatches[0];
          } else if (allMatches.length > 1) {
            return {
              result: {
                ok: false,
                needs_clarification: true,
                matches: allMatches.map((b) => ({
                  id: b.id,
                  title: b.title,
                  day_of_week: b.dayOfWeek,
                  day_label: ROUTINE_DAYS[b.dayOfWeek]?.full ?? "",
                  start_time: b.startTime,
                  end_time: b.endTime,
                })),
                message:
                  "Esse bloco não está agendado para hoje, mas aparece em outros dias da semana. Pergunte ao usuário qual dia ele quer marcar.",
              },
            };
          }
        }
      }

      if (!matched) {
        return {
          result: {
            ok: false,
            error:
              "Não encontrei esse bloco na rotina do dia informado. Confira o nome ou o dia da semana.",
          },
        };
      }

      const targetDate =
        parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
          ? parsed.date
          : getDateKeyForDayInCurrentWeek(matched.dayOfWeek);

      const toggleResult = await toggleRoutineBlockLog(
        userId,
        matched.id,
        targetDate,
        parsed.completed
      );
      invalidateOverviewCache();

      const totalPoints =
        (toggleResult.pointsDelta ?? 0) +
        (toggleResult.linkedPointsDelta ?? 0) +
        (toggleResult.dailyBonusAwarded ?? 0);

      const badgeText = !toggleResult.log.completed
        ? "Reaberto"
        : toggleResult.dailyBonusAwarded > 0
          ? `+${totalPoints} pts (Dia 100%)`
          : totalPoints > 0
            ? `+${totalPoints} pts`
            : "Concluído";

      return {
        result: {
          ok: true,
          block: {
            id: matched.id,
            title: matched.title,
            day_of_week: matched.dayOfWeek,
            day_label: ROUTINE_DAYS[matched.dayOfWeek]?.full ?? "",
            start_time: matched.startTime,
            end_time: matched.endTime,
          },
          date: targetDate,
          completed: toggleResult.log.completed,
          pointsDelta: toggleResult.pointsDelta,
          linkedPointsDelta: toggleResult.linkedPointsDelta,
          dailyBonusAwarded: toggleResult.dailyBonusAwarded,
          totalPointsDelta: totalPoints,
          linkedHabitSynced: toggleResult.linkedHabitSynced,
          linkedResolutionSynced: toggleResult.linkedResolutionSynced,
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: "toggle_routine_block_completion",
          module: "tasks",
          title: toggleResult.log.completed
            ? `Bloco concluído: ${matched.title}`
            : `Bloco desmarcado: ${matched.title}`,
          subtitle: `${ROUTINE_DAYS[matched.dayOfWeek]?.short ?? ""} · ${matched.startTime} - ${matched.endTime}`,
          badge: badgeText,
          entityType: "routine_block_log",
          entityId: matched.id,
        },
      };
    }

    case "append_routine_block_note": {
      const parsed = appendRoutineNoteSchema.parse(rawArgs);
      const overview = await loadOverview();
      const allBlocks = overview.routineBlocks ?? [];
      if (allBlocks.length === 0) {
        return {
          result: {
            ok: false,
            error: "Nenhum bloco de rotina cadastrado ainda.",
          },
        };
      }

      const nowInfo = getSaoPauloNowInfo();
      let matched = parsed.block_id
        ? allBlocks.find((b) => b.id === parsed.block_id) ?? null
        : null;

      if (!matched && parsed.title_query?.trim()) {
        const needle = normalizeDedupeText(parsed.title_query);
        const matchesBlock = (b: (typeof allBlocks)[number]) => {
          const norm = normalizeDedupeText(b.title);
          return (
            norm === needle || norm.includes(needle) || needle.includes(norm)
          );
        };

        if (parsed.day_of_week !== undefined) {
          const dayMatches = allBlocks.filter(
            (b) => b.dayOfWeek === parsed.day_of_week && matchesBlock(b)
          );
          matched = dayMatches[0] ?? null;
        } else {
          const todayMatches = allBlocks.filter(
            (b) => b.dayOfWeek === nowInfo.dayOfWeek && matchesBlock(b)
          );
          if (todayMatches.length === 1) {
            matched = todayMatches[0];
          } else {
            const weekMatches = allBlocks.filter(matchesBlock);
            if (weekMatches.length === 1) {
              matched = weekMatches[0];
            } else if (weekMatches.length > 1) {
              return {
                result: {
                  ok: false,
                  needs_clarification: true,
                  matches: weekMatches.map((b) => ({
                    id: b.id,
                    title: b.title,
                    day_of_week: b.dayOfWeek,
                    day_label: ROUTINE_DAYS[b.dayOfWeek]?.full ?? "",
                    start_time: b.startTime,
                    end_time: b.endTime,
                  })),
                  message:
                    "Encontrei esse bloco em mais de um dia da semana. Pergunte ao usuário em qual dia ele deseja salvar a observação.",
                },
              };
            }
          }
        }
      }

      if (!matched) {
        return {
          result: {
            ok: false,
            error:
              "Não encontrei esse bloco na rotina semanal. Confira o título ou informe o dia da semana.",
          },
        };
      }

      const cleanNote = parsed.note.trim();
      const existingNote = matched.notes?.trim() ?? "";
      const nextNotes =
        parsed.mode === "replace" || !existingNote
          ? cleanNote
          : `${existingNote}\n${cleanNote}`;

      const updated = await updateRoutineBlock(userId, matched.id, {
        notes: nextNotes,
      });
      invalidateOverviewCache();

      if (!updated) {
        return {
          result: { ok: false, error: "Não foi possível atualizar a observação." },
        };
      }

      return {
        result: {
          ok: true,
          block: updated,
          day_label: ROUTINE_DAYS[updated.dayOfWeek]?.full ?? "",
        },
        actionCard: {
          id: crypto.randomUUID(),
          toolName: "append_routine_block_note",
          module: "tasks",
          title: `Observação em ${updated.title}`,
          subtitle: `${ROUTINE_DAYS[updated.dayOfWeek]?.short ?? ""} · ${updated.startTime} - ${updated.endTime}`,
          badge: "Nota salva",
          entityType: "routine_block",
        },
      };
    }

    case "get_overview": {
      const parsed = overviewQuerySchema.parse(rawArgs);
      const overview = await loadOverview();
      const mod = parsed.module;
      const summary: Record<string, unknown> = {};
      if (mod === "all") {
        summary.profile = {
          displayName: overview.profile.displayName,
          aiTone: overview.profile.aiTone ?? "equilibrado",
          aiMemory: overview.profile.aiMemory ?? "",
          dailyCalorieGoal: overview.profile.dailyCalorieGoal,
          dailyProteinGoal: overview.profile.dailyProteinGoal,
          dailyCarbsGoal: overview.profile.dailyCarbsGoal,
          dailyFatGoal: overview.profile.dailyFatGoal,
          focusModules: overview.profile.focusModules ?? null,
        };
        summary.latestWeeklySummary = overview.weeklySummaries[0]
          ? {
              weekStart: overview.weeklySummaries[0].weekStart,
              weekEnd: overview.weeklySummaries[0].weekEnd,
              metrics: overview.weeklySummaries[0].metrics,
            }
          : null;
      }
      if (mod === "all" || mod === "finances") {
        const income = overview.transactions
          .filter((t) => t.type === "income")
          .reduce((s, t) => s + t.amount, 0);
        const expense = overview.transactions
          .filter((t) => t.type === "expense")
          .reduce((s, t) => s + t.amount, 0);
        const savedInGoals = overview.transactions
          .filter((t) => t.type === "expense" && Boolean(t.savingsGoalId))
          .reduce((s, t) => s + t.amount, 0);
        const withdrawnFromGoals = overview.transactions
          .filter((t) => t.type === "income" && Boolean(t.savingsGoalId))
          .reduce((s, t) => s + t.amount, 0);
        const commonExpense = Math.max(0, expense - savedInGoals);
        summary.finances = {
          monthlyIncomePersonal: overview.profile.monthlyIncomePersonal,
          monthlyIncomeBusiness: overview.profile.monthlyIncomeBusiness,
          income,
          expense,
          commonExpense,
          savedInGoals,
          withdrawnFromGoals,
          balance: income - expense,
          transactionsCount: overview.transactions.length,
          recentTransactions: overview.transactions.slice(0, 15),
          goals: overview.savingsGoals,
          subscriptions: overview.subscriptions,
          billPayments: overview.billPayments,
          creditCards: overview.creditCards,
          cardInvoices: overview.cardInvoices,
          cardInvoiceItems: overview.cardInvoiceItems.slice(0, 30),
        };
      }
      if (mod === "all" || mod === "tasks") {
        summary.tasks = overview.tasks.slice(0, 15);
      }
      if (mod === "all" || mod === "tasks" || mod === "routine") {
        const nowInfo = getSaoPauloNowInfo();
        summary.routine = {
          todayDateKey: nowInfo.dateKey,
          todayDayOfWeek: nowInfo.dayOfWeek,
          currentTime: nowInfo.currentTimeLabel,
          blocks: overview.routineBlocks ?? [],
          todayLogs: (overview.routineBlockLogs ?? []).filter(
            (l) => l.date === nowInfo.dateKey
          ),
          calendarEvents: overview.calendarEvents ?? [],
        };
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
