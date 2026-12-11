import type { FocusModule } from "@/types/domain";

export interface FocusModuleMeta {
  id: FocusModule;
  label: string;
  shortDesc: string;
  firstStepLabel: string;
  firstStepCta: string;
}

export const FOCUS_MODULES_META: FocusModuleMeta[] = [
  {
    id: "finances",
    label: "Finanças",
    shortDesc: "Gastos, contas fixas, cartões e metas",
    firstStepLabel: "Registrar um gasto ou conta mensal",
    firstStepCta: "Abrir Finanças",
  },
  {
    id: "tasks",
    label: "Agenda",
    shortDesc: "Calendário, rotina, lista e Kanban",
    firstStepLabel: "Adicionar sua primeira tarefa ou compromisso",
    firstStepCta: "Abrir Agenda",
  },
  {
    id: "habits",
    label: "Hábitos",
    shortDesc: "Rotina diária com sequência",
    firstStepLabel: "Criar um hábito para acompanhar",
    firstStepCta: "Abrir Hábitos",
  },
  {
    id: "resolutions",
    label: "Resoluções",
    shortDesc: "Mapa visual de metas e passos",
    firstStepLabel: "Criar sua primeira meta no mapa",
    firstStepCta: "Abrir Resoluções",
  },
  {
    id: "reminders",
    label: "Lembretes",
    shortDesc: "Alertas únicos e recorrentes",
    firstStepLabel: "Agendar um lembrete importante",
    firstStepCta: "Abrir Lembretes",
  },
  {
    id: "diet",
    label: "Dieta",
    shortDesc: "Refeições, calorias e macros",
    firstStepLabel: "Registrar uma refeição ou meta",
    firstStepCta: "Abrir Dieta",
  },
  {
    id: "journal",
    label: "Diário",
    shortDesc: "Anotações rápidas e reflexões",
    firstStepLabel: "Escrever sua primeira anotação",
    firstStepCta: "Abrir Diário",
  },
  {
    id: "rewards",
    label: "Recompensas",
    shortDesc: "Pontos de ritmo e prêmios pessoais",
    firstStepLabel: "Definir um prêmio pessoal",
    firstStepCta: "Abrir Recompensas",
  },
];

export const FOCUS_MODULE_BY_ID: Record<FocusModule, FocusModuleMeta> =
  Object.fromEntries(
    FOCUS_MODULES_META.map((item) => [item.id, item])
  ) as Record<FocusModule, FocusModuleMeta>;
