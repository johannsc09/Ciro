import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  BillPayment,
  CalendarEvent,
  CardInvoice,
  CardInvoiceItem,
  ChatMessage,
  CreditCard,
  Habit,
  HabitLog,
  JournalEntry,
  MealEntry,
  ReminderItem,
  ResolutionBoard,
  ResolutionEdge,
  ResolutionNode,
  RewardEvent,
  RewardRedemption,
  RoutineBlock,
  RoutineBlockLog,
  SavingsGoal,
  Subscription,
  TaskItem,
  TaskOccurrenceLog,
  Transaction,
  UserCosmetic,
  UserProfile,
  UserReward,
  WeeklySummary,
} from "@/types/domain";
import { LOCAL_DEMO_USER_ID } from "@/lib/supabase/config";

export interface LocalStoreData {
  profile: UserProfile;
  messages: ChatMessage[];
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  subscriptions: Subscription[];
  billPayments: BillPayment[];
  creditCards: CreditCard[];
  cardInvoices: CardInvoice[];
  cardInvoiceItems?: CardInvoiceItem[];
  habits: Habit[];
  habitLogs: HabitLog[];
  tasks: TaskItem[];
  taskOccurrenceLogs?: TaskOccurrenceLog[];
  calendarEvents?: CalendarEvent[];
  routineBlocks?: RoutineBlock[];
  routineBlockLogs?: RoutineBlockLog[];
  reminders: ReminderItem[];
  meals: MealEntry[];
  journalEntries: JournalEntry[];
  weeklySummaries: WeeklySummary[];
  resolutionBoards: ResolutionBoard[];
  resolutionNodes: ResolutionNode[];
  resolutionEdges: ResolutionEdge[];
  userRewards: UserReward[];
  rewardEvents: RewardEvent[];
  rewardRedemptions: RewardRedemption[];
  userCosmetics: UserCosmetic[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "local-store.json");

function isoDaysAgo(daysAgo: number, hour = 12, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function dateDaysAhead(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function isoHoursAhead(hoursAhead: number, minute = 0): string {
  const d = new Date();
  d.setHours(d.getHours() + hoursAhead, minute, 0, 0);
  return d.toISOString();
}

export function createSeedData(userId = LOCAL_DEMO_USER_ID): LocalStoreData {
  const habitWaterId = crypto.randomUUID();
  const habitWorkoutId = crypto.randomUUID();
  const habitReadId = crypto.randomUUID();
  const boardId = crypto.randomUUID();
  const mainCarId = crypto.randomUUID();
  const subMoneyId = crypto.randomUUID();
  const subReviewId = crypto.randomUUID();
  const subTestDriveId = crypto.randomUUID();

  return {
    profile: {
      userId,
      displayName: "Você",
      dailyCalorieGoal: 2100,
      dailyProteinGoal: 140,
      dailyCarbsGoal: 220,
      dailyFatGoal: 70,
      monthlyIncomePersonal: 6800,
      monthlyIncomeBusiness: 2450,
      voiceMinutesLimit: 60,
      voiceMinutesUsed: 4.5,
      planTier: "basico",
      aiMemory: "",
      aiTone: "equilibrado",
      dailyBriefingDate: null,
      dailyBriefingText: null,
      equippedCosmetics: {},
      dateFormat: "DD-MM-YYYY",
      timeFormat: "24h",
      currencyCode: "BRL",
      hideZeroCents: false,
      autoArchiveTasks: true,
    },
    messages: [
      {
        id: crypto.randomUUID(),
        userId,
        role: "assistant",
        content:
          "Olá! Eu sou o **Ciro**, seu assistente pessoal com IA. Você pode falar comigo naturalmente por texto, áudio, foto ou no modo de Voz em Tempo Real.\n\nExperimente mandar algo como:\n*\"Gastei 30 reais no almoço, me lembre de pagar a conta de luz amanhã às 14h, comi um sanduíche no jantar\"*\n\nEu interpreto tudo de uma vez e organizo automaticamente para você.",
        mediaType: "none",
        mediaUrl: null,
        toolActions: [],
        createdAt: isoDaysAgo(0, 8, 30),
      },
    ],
    transactions: [
      {
        id: crypto.randomUUID(),
        userId,
        scope: "personal",
        type: "income",
        amount: 6800,
        category: "Salário",
        description: "Salário mensal",
        occurredAt: isoDaysAgo(4, 9, 0),
        createdAt: isoDaysAgo(4, 9, 0),
      },
      {
        id: crypto.randomUUID(),
        userId,
        scope: "business",
        type: "income",
        amount: 2450,
        category: "Serviços",
        description: "Projeto consultoria cliente Alpha",
        occurredAt: isoDaysAgo(2, 15, 20),
        createdAt: isoDaysAgo(2, 15, 20),
      },
      {
        id: crypto.randomUUID(),
        userId,
        scope: "personal",
        type: "expense",
        amount: 420.5,
        category: "Mercado",
        description: "Compras da semana",
        occurredAt: isoDaysAgo(3, 18, 10),
        createdAt: isoDaysAgo(3, 18, 10),
      },
      {
        id: crypto.randomUUID(),
        userId,
        scope: "business",
        type: "expense",
        amount: 149.9,
        category: "Software",
        description: "Ferramentas de nuvem e domínio",
        occurredAt: isoDaysAgo(1, 11, 5),
        createdAt: isoDaysAgo(1, 11, 5),
      },
      {
        id: crypto.randomUUID(),
        userId,
        scope: "personal",
        type: "expense",
        amount: 34.0,
        category: "Transporte",
        description: "Corrida de aplicativo",
        occurredAt: isoDaysAgo(0, 9, 40),
        createdAt: isoDaysAgo(0, 9, 40),
      },
    ],
    savingsGoals: [
      {
        id: crypto.randomUUID(),
        userId,
        scope: "personal",
        name: "Reserva de Emergência",
        targetAmount: 20000,
        currentAmount: 12400,
        deadline: dateDaysAhead(180),
        createdAt: isoDaysAgo(15),
      },
      {
        id: crypto.randomUUID(),
        userId,
        scope: "business",
        name: "Caixa para Novo Equipamento",
        targetAmount: 8000,
        currentAmount: 4200,
        deadline: dateDaysAhead(90),
        createdAt: isoDaysAgo(10),
      },
    ],
    subscriptions: [
      {
        id: crypto.randomUUID(),
        userId,
        scope: "personal",
        name: "Academia & Bem-estar",
        amount: 119.9,
        billingCycle: "monthly",
        billingDay: 5,
        category: "Saúde",
        active: true,
        createdAt: isoDaysAgo(20),
      },
      {
        id: crypto.randomUUID(),
        userId,
        scope: "business",
        name: "Suite Produtividade & IA",
        amount: 99.0,
        billingCycle: "monthly",
        billingDay: 12,
        category: "Software",
        active: true,
        createdAt: isoDaysAgo(20),
      },
    ],
    billPayments: [],
    creditCards: [],
    cardInvoices: [],
    cardInvoiceItems: [],
    habits: [
      {
        id: habitWaterId,
        userId,
        name: "Beber 2,5L de água",
        icon: "droplets",
        color: "sky",
        frequency: "daily",
        createdAt: isoDaysAgo(14),
      },
      {
        id: habitWorkoutId,
        userId,
        name: "Treino de 40 min",
        icon: "dumbbell",
        color: "emerald",
        frequency: "daily",
        createdAt: isoDaysAgo(14),
      },
      {
        id: habitReadId,
        userId,
        name: "Ler 20 minutos",
        icon: "book",
        color: "violet",
        frequency: "daily",
        createdAt: isoDaysAgo(14),
      },
    ],
    habitLogs: [
      { id: crypto.randomUUID(), userId, habitId: habitWaterId, completedDate: dateDaysAgo(3), createdAt: isoDaysAgo(3) },
      { id: crypto.randomUUID(), userId, habitId: habitWaterId, completedDate: dateDaysAgo(2), createdAt: isoDaysAgo(2) },
      { id: crypto.randomUUID(), userId, habitId: habitWaterId, completedDate: dateDaysAgo(1), createdAt: isoDaysAgo(1) },
      { id: crypto.randomUUID(), userId, habitId: habitWaterId, completedDate: dateDaysAgo(0), createdAt: isoDaysAgo(0) },
      { id: crypto.randomUUID(), userId, habitId: habitWorkoutId, completedDate: dateDaysAgo(2), createdAt: isoDaysAgo(2) },
      { id: crypto.randomUUID(), userId, habitId: habitWorkoutId, completedDate: dateDaysAgo(1), createdAt: isoDaysAgo(1) },
      { id: crypto.randomUUID(), userId, habitId: habitReadId, completedDate: dateDaysAgo(1), createdAt: isoDaysAgo(1) },
    ],
    tasks: [
      {
        id: crypto.randomUUID(),
        userId,
        title: "Fechar proposta comercial do mês",
        description: "Revisar escopo, prazos e enviar PDF atualizado.",
        status: "in_progress",
        priority: "high",
        dueDate: dateDaysAhead(1),
        createdAt: isoDaysAgo(2),
        updatedAt: isoDaysAgo(0),
      },
      {
        id: crypto.randomUUID(),
        userId,
        title: "Organizar notas fiscais de novembro",
        description: "Separar comprovantes do negócio para contabilidade.",
        status: "todo",
        priority: "medium",
        dueDate: dateDaysAhead(3),
        createdAt: isoDaysAgo(1),
        updatedAt: isoDaysAgo(1),
      },
      {
        id: crypto.randomUUID(),
        userId,
        title: "Atualizar planilha de metas",
        description: "Conferir aporte mensal da reserva.",
        status: "done",
        priority: "low",
        dueDate: dateDaysAgo(0),
        createdAt: isoDaysAgo(3),
        updatedAt: isoDaysAgo(0),
      },
    ],
    reminders: [
      {
        id: crypto.randomUUID(),
        userId,
        title: "Tomar vitaminas e hidratar",
        remindAt: isoHoursAhead(3, 0),
        recurrence: "daily",
        completed: false,
        createdAt: isoDaysAgo(2),
      },
      {
        id: crypto.randomUUID(),
        userId,
        title: "Revisão financeira semanal",
        remindAt: isoHoursAhead(28, 0),
        recurrence: "weekly",
        completed: false,
        createdAt: isoDaysAgo(5),
      },
    ],
    meals: [
      {
        id: crypto.randomUUID(),
        userId,
        name: "Ovos mexidos com pão integral e café",
        mealType: "breakfast",
        calories: 410,
        proteinG: 26,
        carbsG: 34,
        fatG: 18,
        items: [
          { name: "3 ovos mexidos", portion: "150g", calories: 220 },
          { name: "Pão integral (2 fatias)", portion: "50g", calories: 130 },
          { name: "Café com leite sem açúcar", portion: "200ml", calories: 60 },
        ],
        imageUrl: null,
        eatenAt: isoDaysAgo(0, 8, 15),
        createdAt: isoDaysAgo(0, 8, 15),
      },
      {
        id: crypto.randomUUID(),
        userId,
        name: "Frango grelhado, arroz integral e salada",
        mealType: "lunch",
        calories: 620,
        proteinG: 48,
        carbsG: 62,
        fatG: 16,
        items: [
          { name: "Peito de frango grelhado", portion: "180g", calories: 295 },
          { name: "Arroz integral", portion: "150g", calories: 185 },
          { name: "Salada verde com azeite", portion: "1 prato", calories: 140 },
        ],
        imageUrl: null,
        eatenAt: isoDaysAgo(0, 12, 40),
        createdAt: isoDaysAgo(0, 12, 40),
      },
    ],
    journalEntries: [
      {
        id: crypto.randomUUID(),
        userId,
        title: "Foco da semana",
        content:
          "Manter consistência nos treinos pela manhã e responder clientes apenas em dois blocos do dia para preservar concentração profunda.",
        mood: "motivado",
        tags: ["foco", "rotina"],
        entryType: "journal",
        createdAt: isoDaysAgo(1, 21, 0),
      },
      {
        id: crypto.randomUUID(),
        userId,
        title: "Ideia rápida",
        content: "Criar pacote trimestral de acompanhamento para novos clientes em janeiro.",
        mood: "criativo",
        tags: ["negócio", "ideias"],
        entryType: "note",
        createdAt: isoDaysAgo(0, 10, 15),
      },
    ],
    weeklySummaries: [
      {
        id: crypto.randomUUID(),
        userId,
        weekStart: dateDaysAgo(7),
        weekEnd: dateDaysAgo(1),
        summaryMarkdown:
          "### Visão Geral da Semana\nVocê manteve excelente ritmo financeiro e consistência nos hábitos diários.\n\n- **Finanças:** Entradas de R$ 9.250,00 contra R$ 604,40 em despesas registradas, com saldo positivo sólido entre pessoal e negócio.\n- **Hábitos & Dieta:** Sequência de hidratação ativa e boa média de proteínas nas refeições.\n- **Próximo passo:** Concluir a proposta comercial prioritária e revisar os lembretes da semana.",
        metrics: {
          incomeTotal: 9250,
          expenseTotal: 604.4,
          netBalance: 8645.6,
          tasksCompleted: 1,
          tasksPending: 2,
          habitCheckins: 7,
          avgDailyCalories: 1030,
          mealsLogged: 2,
          journalCount: 2,
          remindersCreated: 2,
        },
        createdAt: isoDaysAgo(1, 23, 0),
      },
    ],
    resolutionBoards: [
      {
        id: boardId,
        userId,
        title: "Resoluções 2027",
        description: "Mapa de objetivos principais e rotas passo a passo",
        createdAt: isoDaysAgo(1),
      },
    ],
    resolutionNodes: [
      {
        id: mainCarId,
        userId,
        boardId,
        title: "Comprar um carro",
        notes: "Objetivo principal do ano: fechar com entrada confortável e sem aperto.",
        kind: "main",
        category: "Finanças",
        color: "emerald",
        x: 620,
        y: 220,
        width: 300,
        height: 160,
        completed: false,
        createdAt: isoDaysAgo(1),
        updatedAt: isoDaysAgo(1),
      },
      {
        id: subReviewId,
        userId,
        boardId,
        title: "Pesquisar modelos e reviews",
        notes: "Comparar consumo, manutenção e seguro dos 3 modelos favoritos.",
        kind: "sub",
        category: "Pesquisa",
        color: "sky",
        x: 100,
        y: 120,
        width: 240,
        height: 120,
        completed: true,
        createdAt: isoDaysAgo(1),
        updatedAt: isoDaysAgo(1),
      },
      {
        id: subMoneyId,
        userId,
        boardId,
        title: "Juntar valor da entrada",
        notes: "Separar aporte mensal na meta financeira.",
        kind: "sub",
        category: "Finanças",
        color: "amber",
        x: 100,
        y: 300,
        width: 240,
        height: 120,
        completed: false,
        createdAt: isoDaysAgo(1),
        updatedAt: isoDaysAgo(1),
      },
      {
        id: subTestDriveId,
        userId,
        boardId,
        title: "Agendar test-drives",
        notes: "Visitar concessionárias e testar conforto e direção.",
        kind: "sub",
        category: "Pessoal",
        color: "violet",
        x: 360,
        y: 120,
        width: 220,
        height: 120,
        completed: false,
        createdAt: isoDaysAgo(1),
        updatedAt: isoDaysAgo(1),
      },
    ],
    resolutionEdges: [
      {
        id: crypto.randomUUID(),
        userId,
        boardId,
        sourceNodeId: subReviewId,
        targetNodeId: subTestDriveId,
        createdAt: isoDaysAgo(1),
      },
      {
        id: crypto.randomUUID(),
        userId,
        boardId,
        sourceNodeId: subTestDriveId,
        targetNodeId: mainCarId,
        createdAt: isoDaysAgo(1),
      },
      {
        id: crypto.randomUUID(),
        userId,
        boardId,
        sourceNodeId: subMoneyId,
        targetNodeId: mainCarId,
        createdAt: isoDaysAgo(1),
      },
    ],
    userRewards: [
      {
        id: crypto.randomUUID(),
        userId,
        title: "Café ou doce especial",
        description: "Uma pausa gostosa depois de manter o ritmo nos hábitos.",
        costPoints: 80,
        repeatable: true,
        pinned: true,
        linkedResolutionNodeId: null,
        category: "mimo",
        archived: false,
        createdAt: isoDaysAgo(2),
        updatedAt: isoDaysAgo(2),
      },
    ],
    rewardEvents: [],
    rewardRedemptions: [],
    userCosmetics: [],
    calendarEvents: [],
    routineBlocks: [],
    routineBlockLogs: [],
    taskOccurrenceLogs: [],
  };
}

let writeQueue: Promise<void> = Promise.resolve();

export function readLocalStore(): LocalStoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const seed = createSeedData();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      ...createSeedData(),
      ...parsed,
      profile: {
        ...createSeedData().profile,
        ...(parsed.profile ?? {}),
      },
      billPayments: parsed.billPayments ?? [],
      creditCards: parsed.creditCards ?? [],
      cardInvoices: (parsed.cardInvoices ?? []).map((inv) => ({
        ...inv,
        manualAmount: inv.manualAmount ?? inv.amount ?? 0,
        paidAmount: inv.paidAmount ?? (inv.paid ? inv.amount ?? 0 : 0),
      })),
      cardInvoiceItems: parsed.cardInvoiceItems ?? [],
      resolutionBoards: parsed.resolutionBoards ?? [],
      resolutionNodes: parsed.resolutionNodes ?? [],
      resolutionEdges: parsed.resolutionEdges ?? [],
      userRewards: parsed.userRewards ?? [],
      rewardEvents: parsed.rewardEvents ?? [],
      rewardRedemptions: parsed.rewardRedemptions ?? [],
      userCosmetics: parsed.userCosmetics ?? [],
      calendarEvents: parsed.calendarEvents ?? [],
      routineBlocks: parsed.routineBlocks ?? [],
      routineBlockLogs: parsed.routineBlockLogs ?? [],
      taskOccurrenceLogs: parsed.taskOccurrenceLogs ?? [],
    };
  } catch {
    const seed = createSeedData();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
}

export async function updateLocalStore<T>(
  mutator: (store: LocalStoreData) => T | Promise<T>
): Promise<T> {
  let result!: T;
  writeQueue = writeQueue.then(async () => {
    const store = readLocalStore();
    result = await mutator(store);
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
  });
  await writeQueue;
  return result;
}
