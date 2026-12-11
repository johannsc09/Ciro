import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { updateUserProfile } from "@/lib/data/repository";
import {
  VALID_CURRENCY_CODES,
  VALID_DATE_FORMATS,
  VALID_TIME_FORMATS,
} from "@/lib/formatters";
import type {
  AiTone,
  CurrencyCodePref,
  DateFormatPref,
  FocusModule,
  TimeFormatPref,
} from "@/types/domain";

const VALID_TONES: AiTone[] = ["direto", "equilibrado", "acolhedor"];
const VALID_FOCUS_MODULES: Set<FocusModule> = new Set([
  "finances",
  "tasks",
  "reminders",
  "habits",
  "resolutions",
  "diet",
  "journal",
  "rewards",
]);

export async function PATCH(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const body = await req.json();

  const parsedTone =
    typeof body.aiTone === "string" &&
    VALID_TONES.includes(body.aiTone as AiTone)
      ? (body.aiTone as AiTone)
      : undefined;

  const parsedFocusModules: FocusModule[] | undefined = Array.isArray(
    body.focusModules
  )
    ? Array.from(
        new Set(
          body.focusModules.filter(
            (m: unknown): m is FocusModule =>
              typeof m === "string" && VALID_FOCUS_MODULES.has(m as FocusModule)
          )
        )
      )
    : undefined;

  const parsedOnboarding =
    typeof body.onboardingCompleted === "boolean"
      ? body.onboardingCompleted
      : undefined;

  const parsedDateFormat =
    typeof body.dateFormat === "string" &&
    VALID_DATE_FORMATS.includes(body.dateFormat as DateFormatPref)
      ? (body.dateFormat as DateFormatPref)
      : undefined;

  const parsedTimeFormat =
    typeof body.timeFormat === "string" &&
    VALID_TIME_FORMATS.includes(body.timeFormat as TimeFormatPref)
      ? (body.timeFormat as TimeFormatPref)
      : undefined;

  const parsedCurrencyCode =
    typeof body.currencyCode === "string" &&
    VALID_CURRENCY_CODES.includes(body.currencyCode as CurrencyCodePref)
      ? (body.currencyCode as CurrencyCodePref)
      : undefined;

  const parsedHideZeroCents =
    typeof body.hideZeroCents === "boolean" ? body.hideZeroCents : undefined;

  const parsedAutoArchiveTasks =
    typeof body.autoArchiveTasks === "boolean"
      ? body.autoArchiveTasks
      : undefined;

  try {
    const profile = await updateUserProfile(auth.session.userId, {
      displayName:
        typeof body.displayName === "string"
          ? body.displayName.trim().slice(0, 80)
          : undefined,
      monthlyIncomePersonal:
        body.monthlyIncomePersonal !== undefined
          ? Number(body.monthlyIncomePersonal)
          : undefined,
      monthlyIncomeBusiness:
        body.monthlyIncomeBusiness !== undefined
          ? Number(body.monthlyIncomeBusiness)
          : undefined,
      dailyCalorieGoal:
        body.dailyCalorieGoal !== undefined
          ? Number(body.dailyCalorieGoal)
          : undefined,
      dailyProteinGoal:
        body.dailyProteinGoal !== undefined
          ? Number(body.dailyProteinGoal)
          : undefined,
      dailyCarbsGoal:
        body.dailyCarbsGoal !== undefined
          ? Number(body.dailyCarbsGoal)
          : undefined,
      dailyFatGoal:
        body.dailyFatGoal !== undefined
          ? Number(body.dailyFatGoal)
          : undefined,
      aiMemory:
        typeof body.aiMemory === "string"
          ? body.aiMemory.trim().slice(0, 3000)
          : undefined,
      aiTone: parsedTone,
      onboardingCompleted: parsedOnboarding,
      focusModules: parsedFocusModules,
      dateFormat: parsedDateFormat,
      timeFormat: parsedTimeFormat,
      currencyCode: parsedCurrencyCode,
      hideZeroCents: parsedHideZeroCents,
      autoArchiveTasks: parsedAutoArchiveTasks,
    });
    return NextResponse.json(profile);
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Erro ao atualizar perfil";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
