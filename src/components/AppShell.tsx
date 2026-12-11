"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AudioLines,
  Award,
  Bell,
  BookOpen,
  Brain,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  Compass,
  Flame,
  GitBranch,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  Undo2,
  User,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useTheme } from "@/context/ThemeContext";
import { CiroMark } from "./CiroMark";
import type { FocusModule, NavTab } from "@/types/domain";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { NowDashboardView } from "./views/NowDashboardView";
import { CiroCharacter } from "./ciro/CiroCharacter";
import { CiroCompanion } from "./ciro/CiroCompanion";

function ViewLoadingFallback() {
  return (
    <div className="flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div className="flex flex-col items-center gap-2.5">
        <div className="h-1 w-24 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div className="animate-loading-bar h-full w-1/3 rounded-full bg-[var(--accent)]" />
        </div>
        <span className="text-xs text-[var(--ink-muted)]">Carregando...</span>
      </div>
    </div>
  );
}

const ChatView = dynamic(
  () => import("./views/ChatView").then((m) => m.ChatView),
  { loading: () => <ViewLoadingFallback /> }
);
const FinancesView = dynamic(
  () => import("./views/FinancesView").then((m) => m.FinancesView),
  { loading: () => <ViewLoadingFallback /> }
);
const ResolutionsView = dynamic(
  () => import("./views/ResolutionsView").then((m) => m.ResolutionsView),
  { loading: () => <ViewLoadingFallback /> }
);
const TasksView = dynamic(
  () => import("./views/TasksView").then((m) => m.TasksView),
  { loading: () => <ViewLoadingFallback /> }
);
const RemindersView = dynamic(
  () => import("./views/RemindersView").then((m) => m.RemindersView),
  { loading: () => <ViewLoadingFallback /> }
);
const HabitsView = dynamic(
  () => import("./views/HabitsView").then((m) => m.HabitsView),
  { loading: () => <ViewLoadingFallback /> }
);
const DietView = dynamic(
  () => import("./views/DietView").then((m) => m.DietView),
  { loading: () => <ViewLoadingFallback /> }
);
const JournalView = dynamic(
  () => import("./views/JournalView").then((m) => m.JournalView),
  { loading: () => <ViewLoadingFallback /> }
);
const RewardsView = dynamic(
  () => import("./views/RewardsView").then((m) => m.RewardsView),
  { loading: () => <ViewLoadingFallback /> }
);
const WeeklySummaryView = dynamic(
  () => import("./views/WeeklySummaryView").then((m) => m.WeeklySummaryView),
  { loading: () => <ViewLoadingFallback /> }
);
const VoiceLiveOverlay = dynamic(
  () => import("./voice/VoiceLiveOverlay").then((m) => m.VoiceLiveOverlay),
  { ssr: false }
);
const CiroMemoryModal = dynamic(
  () => import("./CiroMemoryModal").then((m) => m.CiroMemoryModal),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);
const OnboardingWelcomeModal = dynamic(
  () =>
    import("./OnboardingWelcomeModal").then((m) => m.OnboardingWelcomeModal),
  { ssr: false }
);

interface NavItemDef {
  id: NavTab;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  placement: "rail" | "topbar";
}

const NAV_ITEMS: NavItemDef[] = [
  { id: "now", label: "Agora", icon: Compass, placement: "rail" },
  { id: "chat", label: "Conversa", icon: MessageSquare, placement: "rail" },
  { id: "resolutions", label: "Resoluções", icon: GitBranch, placement: "rail" },
  { id: "finances", label: "Finanças", icon: Wallet, placement: "rail" },
  { id: "tasks", label: "Agenda", icon: CalendarDays, placement: "topbar" },
  { id: "reminders", label: "Lembretes", icon: Bell, placement: "topbar" },
  { id: "habits", label: "Hábitos", icon: Flame, placement: "topbar" },
  { id: "diet", label: "Dieta", icon: Utensils, placement: "topbar" },
  { id: "journal", label: "Diário", icon: BookOpen, placement: "topbar" },
  { id: "rewards", label: "Recompensas", icon: Award, placement: "topbar" },
  {
    id: "summary",
    label: "Resumo Semanal",
    shortLabel: "Resumo",
    icon: CalendarRange,
    placement: "topbar",
  },
];

const RAIL_ITEMS = NAV_ITEMS.filter((i) => i.placement === "rail");
const TOPBAR_ITEMS = NAV_ITEMS.filter((i) => i.placement === "topbar");

export function AppShell() {
  const {
    data,
    loading,
    activeTab,
    setActiveTab,
    voiceOpen,
    setVoiceOpen,
    effectiveFocusModules,
    needsOnboarding,
    dueToast,
    dismissDueToast,
    rewardToast,
    dismissRewardToast,
    undoToast,
    dismissUndoToast,
    triggerUndoToast,
  } = useTony();
  const { theme, toggleTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryInitialTab, setMemoryInitialTab] = useState<"memory" | "settings">(
    "memory"
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [railInside, setRailInside] = useState(false);
  const [hoveredNavIdx, setHoveredNavIdx] = useState<number | null>(null);
  const [hoveredVoice, setHoveredVoice] = useState(false);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const desktopMoreRef = useRef<HTMLDivElement | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  const railExpanded = railInside || hoveredNavIdx !== null || hoveredVoice;

  const focusModuleSet = useMemo(
    () => new Set<string>(effectiveFocusModules),
    [effectiveFocusModules]
  );

  const { primaryTopbarItems, secondaryTopbarItems } = useMemo(() => {
    const primary: NavItemDef[] = [];
    const secondary: NavItemDef[] = [];
    for (const item of TOPBAR_ITEMS) {
      if (focusModuleSet.has(item.id)) {
        primary.push(item);
      } else {
        secondary.push(item);
      }
    }
    return { primaryTopbarItems: primary, secondaryTopbarItems: secondary };
  }, [focusModuleSet]);

  const activeSecondaryTopbarItem = secondaryTopbarItems.find(
    (item) => item.id === activeTab
  );

  const { mobileFocusItems, mobileExploreItems } = useMemo(() => {
    const sheetItems = NAV_ITEMS.slice(4);
    const focus: NavItemDef[] = [];
    const explore: NavItemDef[] = [];
    for (const item of sheetItems) {
      if (focusModuleSet.has(item.id as FocusModule)) {
        focus.push(item);
      } else {
        explore.push(item);
      }
    }
    return { mobileFocusItems: focus, mobileExploreItems: explore };
  }, [focusModuleSet]);

  // Atalho global Ctrl+K / Cmd+K para Paleta de Comandos e Busca
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // R-26 / R-32: Fechar gaveta mobile com Escape e devolver foco ao botão
  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  // Fechar popover de perfil com Escape ou clique fora
  useEffect(() => {
    if (!profileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfileOpen(false);
        profileTriggerRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [profileOpen]);

  // Fechar dropdown desktop "Mais" com Escape ou clique fora
  useEffect(() => {
    if (!desktopMoreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDesktopMoreOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        desktopMoreRef.current &&
        !desktopMoreRef.current.contains(e.target as Node)
      ) {
        setDesktopMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [desktopMoreOpen]);

  const handleLogout = async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
      window.location.replace("/auth");
    }
  };

  const renderView = () => {
    switch (activeTab) {
      case "now":
        return <NowDashboardView />;
      case "chat":
        return <ChatView />;
      case "finances":
        return <FinancesView />;
      case "resolutions":
        return <ResolutionsView />;
      case "tasks":
        return <TasksView />;
      case "reminders":
        return <RemindersView />;
      case "habits":
        return <HabitsView />;
      case "diet":
        return <DietView />;
      case "journal":
        return <JournalView />;
      case "rewards":
        return <RewardsView />;
      case "summary":
        return <WeeklySummaryView />;
    }
  };

  const pendingRemindersCount =
    data?.reminders.filter((r) => !r.completed).length ?? 0;
  const availablePoints = data?.rewards?.summary.availablePoints ?? 0;
  const appStreak = data?.rewards?.summary.appStreak ?? 0;
  const readyRewardsCount = data?.rewards?.summary.readyRewardsCount ?? 0;
  const equippedCosmetics =
    data?.rewards?.equippedCosmetics ?? data?.profile.equippedCosmetics ?? {};

  const userDisplay =
    data?.profile.displayName?.trim() ||
    data?.appStatus.userEmail?.split("@")[0] ||
    "Conta";
  const userInitial =
    userDisplay && userDisplay !== "Você" && userDisplay !== "Conta"
      ? userDisplay[0].toUpperCase()
      : null;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Link de salto para navegação por teclado (R-32) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--accent-ink)]"
      >
        Pular para o conteúdo principal
      </a>

      {/* Desktop Icon Rail enxuto: Ciro + 4 módulos centrais + Modo Voz */}
      <aside
        aria-label="Navegação principal"
        onMouseEnter={() => setRailInside(true)}
        onMouseLeave={() => {
          setRailInside(false);
          setHoveredNavIdx(null);
          setHoveredVoice(false);
        }}
        className="relative z-30 hidden w-[74px] shrink-0 flex-col items-center justify-between overflow-visible py-4 md:flex"
      >
        {/* Fundo da barra que expande suavemente de 74px para 106px no hover */}
        <div
          aria-hidden="true"
          className={`rail-backdrop pointer-events-none absolute inset-y-0 left-0 border-r bg-[var(--bg-rail)] ${
            railExpanded
              ? "w-[106px] border-[var(--border-strong)] shadow-[var(--shadow-elevated)]"
              : "w-[74px] border-[var(--border-subtle)] shadow-none"
          }`}
        />

        {/* Topo: Marca do Ciro + 4 módulos centrais (mesmo eixo central 37px) */}
        <div className="relative z-10 flex w-full flex-col items-center">
          <div className="relative mb-6 flex h-12 w-full items-center">
            <button
              type="button"
              onClick={() => setActiveTab("now")}
              onMouseEnter={() => {
                setHoveredNavIdx(null);
                setHoveredVoice(false);
              }}
              onFocus={() => {
                setHoveredNavIdx(null);
                setHoveredVoice(false);
              }}
              aria-label="Ciro: ir para Agora"
              className="rail-dock-btn group absolute left-[13px] top-1/2 flex h-12 min-w-[48px] -translate-y-1/2 items-center rounded-xl border border-transparent px-0 hover:z-40 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)] hover:pr-3.5 hover:shadow-[var(--shadow-elevated)] focus-visible:z-40 focus-visible:border-[var(--border-strong)] focus-visible:bg-[var(--bg-surface)] focus-visible:pr-3.5"
            >
              <span className="flex w-[46px] shrink-0 items-center justify-center">
                <CiroMark
                  size={38}
                  decorative={true}
                  className="transition-transform duration-200 ease-in-out group-hover:scale-110"
                />
              </span>
              <span className="rail-dock-label pointer-events-none ml-0 max-w-0 -translate-x-1 overflow-hidden whitespace-nowrap font-editorial text-lg font-semibold text-[var(--ink-primary)] opacity-0 group-hover:ml-1 group-hover:max-w-[90px] group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:ml-1 group-focus-visible:max-w-[90px] group-focus-visible:translate-x-0 group-focus-visible:opacity-100">
                Ciro
              </span>
            </button>
          </div>

          <nav
            aria-label="Módulos principais"
            className="flex w-full flex-col items-center gap-2"
          >
            {RAIL_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const dist =
                hoveredNavIdx === null ? 99 : Math.abs(hoveredNavIdx - idx);
              const isFocused = dist === 0;
              const scale = dist === 0 ? 1.16 : dist === 1 ? 1.08 : 1;

              return (
                <div
                  key={item.id}
                  className="relative flex h-11 w-full items-center"
                >
                  {/* Marcador de aba ativa por forma + cor */}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--accent)]"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    onMouseEnter={() => {
                      setHoveredNavIdx(idx);
                      setHoveredVoice(false);
                    }}
                    onFocus={() => {
                      setHoveredNavIdx(idx);
                      setHoveredVoice(false);
                    }}
                    onBlur={() => setHoveredNavIdx(null)}
                    aria-label={item.label}
                    aria-current={active ? "page" : undefined}
                    style={{
                      transform: `translateY(-50%) scale(${scale})`,
                    }}
                    className={`rail-dock-btn absolute left-[13px] top-1/2 flex h-11 min-w-[48px] items-center rounded-xl border px-0 text-sm font-medium ${
                      isFocused
                        ? "z-40 border-[var(--border-strong)] bg-[var(--bg-surface)] pr-4 text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
                        : dist === 1
                          ? active
                            ? "z-20 border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "z-20 border-transparent bg-transparent text-[var(--ink-primary)]"
                          : active
                            ? "z-10 border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "z-10 border-transparent bg-transparent text-[var(--ink-secondary)]"
                    }`}
                  >
                    <span className="flex w-[46px] shrink-0 items-center justify-center">
                      <span
                        className={`relative flex items-center justify-center ${
                          active && isFocused ? "text-[var(--accent)]" : ""
                        }`}
                      >
                        <Icon
                          aria-hidden={true}
                          className="h-[19px] w-[19px]"
                        />
                      </span>
                    </span>

                    <span
                      className={`rail-dock-label pointer-events-none overflow-hidden whitespace-nowrap text-[13px] font-semibold text-[var(--ink-primary)] ${
                        isFocused
                          ? "-ml-1 max-w-[155px] translate-x-0 opacity-100"
                          : "ml-0 max-w-0 -translate-x-1 opacity-0"
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Rodapé da barra lateral: apenas Modo Voz em destaque */}
        <div className="relative z-10 flex w-full flex-col items-center border-t border-[var(--border-subtle)] pt-3">
          <div className="relative flex h-11 w-full items-center">
            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              onMouseEnter={() => {
                setHoveredVoice(true);
                setHoveredNavIdx(null);
              }}
              onFocus={() => {
                setHoveredVoice(true);
                setHoveredNavIdx(null);
              }}
              onBlur={() => setHoveredVoice(false)}
              aria-label="Modo Voz em Tempo Real"
              style={{
                transform: `translateY(-50%) scale(${hoveredVoice ? 1.15 : 1})`,
              }}
              className={`rail-dock-btn absolute left-[13px] top-1/2 flex h-11 min-w-[48px] items-center rounded-xl border border-transparent bg-[var(--accent)] px-0 text-[var(--accent-ink)] ${
                hoveredVoice
                  ? "z-40 bg-[var(--accent-hover)] pr-4 shadow-[var(--shadow-elevated)]"
                  : "z-10"
              }`}
            >
              <span className="flex w-[46px] shrink-0 items-center justify-center">
                <AudioLines
                  aria-hidden={true}
                  className="h-[19px] w-[19px]"
                />
              </span>
              <span
                className={`rail-dock-label pointer-events-none overflow-hidden whitespace-nowrap text-[13px] font-semibold text-[var(--accent-ink)] ${
                  hoveredVoice
                    ? "-ml-1 max-w-[130px] translate-x-0 opacity-100"
                    : "ml-0 max-w-0 -translate-x-1 opacity-0"
                }`}
              >
                Modo Voz
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop Top Bar discreta: pílula de focos + menu Mais + avatar */}
        <header className="relative z-20 hidden h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 md:flex lg:px-7">
          <div className="flex min-w-0 items-center gap-1.5">
            {primaryTopbarItems.length > 0 && (
              <nav
                aria-label="Módulos de rotina"
                className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-rail)]/70 p-1"
              >
                {primaryTopbarItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-[13px] font-medium transition duration-150 lg:px-3 ${
                        active
                          ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                          : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      <Icon
                        aria-hidden={true}
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? "text-[var(--accent)]" : ""
                        }`}
                      />
                      <span>{item.shortLabel ?? item.label}</span>
                      {item.id === "reminders" && pendingRemindersCount > 0 && (
                        <span
                          aria-label={`${pendingRemindersCount} lembretes pendentes`}
                          className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold leading-none text-[var(--accent-ink)] tabular-nums"
                        >
                          {pendingRemindersCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {secondaryTopbarItems.length > 0 && (
              <div ref={desktopMoreRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setDesktopMoreOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={desktopMoreOpen}
                  className={`flex h-10 items-center gap-1.5 rounded-2xl border px-3 text-[13px] font-medium transition ${
                    activeSecondaryTopbarItem || desktopMoreOpen
                      ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                      : "border-[var(--border-subtle)] bg-[var(--bg-rail)]/70 text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {activeSecondaryTopbarItem ? (
                    <>
                      <activeSecondaryTopbarItem.icon
                        aria-hidden={true}
                        className="h-3.5 w-3.5 text-[var(--accent)]"
                      />
                      <span>
                        {activeSecondaryTopbarItem.shortLabel ??
                          activeSecondaryTopbarItem.label}
                      </span>
                    </>
                  ) : (
                    <span>Mais módulos</span>
                  )}
                  <ChevronDown
                    aria-hidden={true}
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      desktopMoreOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {desktopMoreOpen && (
                  <div
                    role="menu"
                    aria-label="Mais módulos"
                    className="animate-msg-in absolute left-0 top-12 z-50 w-56 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-popover)]"
                  >
                    <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                      Explorar mais
                    </div>
                    {secondaryTopbarItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActiveTab(item.id);
                            setDesktopMoreOpen(false);
                          }}
                          className={`mt-0.5 flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                            active
                              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                              : "text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Icon
                              aria-hidden={true}
                              className="h-3.5 w-3.5 text-[var(--accent)]"
                            />
                            <span>{item.label}</span>
                          </span>
                          {item.id === "reminders" &&
                            pendingRemindersCount > 0 && (
                              <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[var(--accent-ink)] tabular-nums">
                                {pendingRemindersCount}
                              </span>
                            )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pílula discreta de Pontos de Ritmo + Busca rápida (Ctrl+K) + Avatar */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("rewards")}
              aria-label={`Pontos de Ritmo: ${availablePoints} pontos. Abrir Recompensas`}
              className="relative flex h-9 items-center gap-1.5 rounded-full border border-[var(--honey-border)] bg-[var(--honey-bg)] px-3 text-xs font-bold tabular-nums text-[var(--honey-ink)] transition hover:brightness-95"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--accent)]"
              />
              <span>{availablePoints} pts</span>
              {appStreak > 0 && (
                <span className="hidden text-[11px] font-semibold opacity-80 xl:inline">
                  · {appStreak}d
                </span>
              )}
              {readyRewardsCount > 0 && (
                <span
                  aria-label={`${readyRewardsCount} recompensas disponíveis`}
                  className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--sage-ink)] px-1 text-[10px] font-bold leading-none text-[var(--bg-surface)]"
                >
                  {readyRewardsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Abrir busca rápida e comandos (Ctrl+K)"
              className="flex h-9 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              <Search aria-hidden={true} className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Buscar</span>
              <kbd className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                Ctrl K
              </kbd>
            </button>

            <div ref={profileMenuRef} className="relative shrink-0">
              <button
                ref={profileTriggerRef}
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Preferências e conta"
                className={`flex h-9 items-center gap-1.5 rounded-full border pl-1.5 pr-2.5 text-xs font-medium transition ${
                  profileOpen
                    ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent)]">
                  {userInitial ? (
                    userInitial
                  ) : (
                    <User aria-hidden={true} className="h-3.5 w-3.5" />
                  )}
                </span>
                <ChevronDown
                  aria-hidden={true}
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    profileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  aria-label="Menu de preferências e conta"
                  className="animate-msg-in absolute right-0 top-11 z-50 w-60 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-popover)]"
                >
                  <div className="border-b border-[var(--border-subtle)] px-3 py-2">
                    <div className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                      {userDisplay}
                    </div>
                    <div className="truncate text-[11px] text-[var(--ink-muted)]">
                      {data?.appStatus.storageMode === "supabase"
                        ? data.appStatus.userEmail ?? "Conta sincronizada"
                        : "Modo local"}
                    </div>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        setMemoryInitialTab("memory");
                        setMemoryOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-surface-hover)]"
                    >
                      <Brain
                        aria-hidden={true}
                        className="h-4 w-4 text-[var(--accent)]"
                      />
                      <span>Memória Pessoal do Ciro</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        setMemoryInitialTab("settings");
                        setMemoryOpen(true);
                      }}
                      className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-surface-hover)]"
                    >
                      <SlidersHorizontal
                        aria-hidden={true}
                        className="h-4 w-4 text-[var(--accent)]"
                      />
                      <span>Configurações</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleTheme();
                        setProfileOpen(false);
                      }}
                      className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-surface-hover)]"
                    >
                      {theme === "dark" ? (
                        <Sun
                          aria-hidden={true}
                          className="h-4 w-4 text-[var(--accent)]"
                        />
                      ) : (
                        <Moon
                          aria-hidden={true}
                          className="h-4 w-4 text-[var(--accent)]"
                        />
                      )}
                      <span>
                        {theme === "dark"
                          ? "Mudar para modo claro"
                          : "Mudar para modo escuro"}
                      </span>
                    </button>

                    {data?.appStatus.storageMode === "supabase" && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          void handleLogout();
                        }}
                        className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)]"
                      >
                        <LogOut aria-hidden={true} className="h-4 w-4" />
                        <span>Sair da conta</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-rail)] px-4 md:hidden">
          <button
            type="button"
            onClick={() => setActiveTab("now")}
            className="flex min-h-[44px] items-center gap-2 text-left"
          >
            <CiroMark size={32} decorative={true} />
            <span className="font-editorial text-xl font-semibold tracking-tight text-[var(--ink-primary)]">
              Ciro
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("rewards")}
              aria-label={`Pontos de Ritmo: ${availablePoints}. Abrir Recompensas`}
              className="flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--honey-border)] bg-[var(--honey-bg)] px-2.5 text-[11px] font-bold tabular-nums text-[var(--honey-ink)]"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
              />
              <span>{availablePoints}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Mudar para modo claro suave"
                  : "Mudar para modo escuro quente"
              }
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              {theme === "dark" ? (
                <Sun aria-hidden={true} className="h-4 w-4" />
              ) : (
                <Moon aria-hidden={true} className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
            >
              <AudioLines aria-hidden={true} className="h-4 w-4" />
              <span>Voz</span>
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="relative min-h-0 flex-1 overflow-hidden"
        >
          {!loading && data && (
            <div key={activeTab} className="h-full">
              {renderView()}
            </div>
          )}

          <div
            role="status"
            aria-live="polite"
            aria-hidden={!loading}
            className={`ciro-loader-overlay absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-6 text-center ${
              loading ? "" : "is-done"
            }`}
          >
            <CiroMark size={52} decorative={true} />
            <div className="h-1 w-28 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div className="animate-loading-bar h-full w-1/3 rounded-full bg-[var(--accent)]" />
            </div>
            <p className="text-sm text-[var(--ink-secondary)]">
              Ciro está chegando...
            </p>
          </div>
        </main>

        {/* Mobile Bottom Navigation (alvos >= 48px + área segura) */}
        <nav
          aria-label="Navegação inferior"
          className="flex shrink-0 items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-rail)] px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
        >
          {NAV_ITEMS.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMoreOpen(false);
                }}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                <Icon aria-hidden={true} className="h-5 w-5" />
                <span>{item.shortLabel ?? item.label}</span>
              </button>
            );
          })}
          <button
            ref={moreTriggerRef}
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-controls="mobile-more-sheet"
            className={`flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium transition ${
              moreOpen
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <Menu aria-hidden={true} className="h-5 w-5" />
            <span>Mais</span>
          </button>
        </nav>
      </div>

      {/* Mobile "Mais" Drawer */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-[var(--scrim)] md:hidden"
          onClick={() => {
            setMoreOpen(false);
            moreTriggerRef.current?.focus();
          }}
        >
          <div
            id="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Todos os módulos"
            onClick={(e) => e.stopPropagation()}
            className="animate-msg-in w-full rounded-t-3xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-popover)]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                Todos os módulos
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  moreTriggerRef.current?.focus();
                }}
                aria-label="Fechar menu de módulos"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X aria-hidden={true} className="h-5 w-5" />
              </button>
            </div>
            {mobileFocusItems.length > 0 && (
              <div className="mb-3.5">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                  Seus focos
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {mobileFocusItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMoreOpen(false);
                        }}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                        }`}
                      >
                        <Icon
                          aria-hidden={true}
                          className="h-4 w-4 shrink-0 text-[var(--accent)]"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {mobileExploreItems.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  {mobileFocusItems.length > 0 ? "Explorar mais" : "Módulos"}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {mobileExploreItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMoreOpen(false);
                        }}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        <Icon
                          aria-hidden={true}
                          className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setMemoryInitialTab("memory");
                  setMemoryOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <Brain aria-hidden={true} className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span className="truncate">Memória</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setMemoryInitialTab("settings");
                  setMemoryOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <SlidersHorizontal aria-hidden={true} className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span className="truncate">Configurações</span>
              </button>
            </div>

            {data?.appStatus.storageMode === "supabase" && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-4 text-xs font-semibold text-[var(--clay-ink)]"
              >
                <LogOut aria-hidden={true} className="h-4 w-4" />
                <span>Sair ({data.appStatus.userEmail})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Due Reminder Toast */}
      {dueToast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-msg-in fixed right-4 top-16 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-popover)]"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Bell aria-hidden={true} className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--accent)]">
              Lembrete agora
            </div>
            <div className="truncate text-sm font-medium text-[var(--ink-primary)]">
              {dueToast.title}
            </div>
          </div>
          <button
            type="button"
            onClick={dismissDueToast}
            aria-label="Fechar lembrete"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Editorial Reward Toast */}
      {rewardToast && (
        <div
          key={rewardToast.id}
          role="status"
          aria-live="polite"
          className="animate-msg-in fixed right-4 top-16 z-50 flex max-w-xs items-center gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-popover)]"
        >
          <CiroCharacter
            variant="bust"
            size={34}
            cosmetics={equippedCosmetics}
            expression="happy"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold tabular-nums text-[var(--accent)]">
              {rewardToast.pointsDelta > 0
                ? `+${rewardToast.pointsDelta} pts`
                : rewardToast.kind === "cosmetic"
                  ? "Item do Ciro"
                  : "Conquista Ciro"}
            </div>
            <div className="truncate text-xs font-semibold text-[var(--ink-primary)]">
              {rewardToast.title}
            </div>
            {rewardToast.subtitle && (
              <div className="truncate text-[11px] text-[var(--ink-muted)]">
                {rewardToast.subtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              dismissRewardToast();
              setActiveTab("rewards");
            }}
            className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Ver
          </button>
          <button
            type="button"
            onClick={dismissRewardToast}
            aria-label="Fechar aviso de pontos"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X aria-hidden={true} className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Undo Deletion Toast (10s) */}
      {undoToast && (
        <div
          key={undoToast.id}
          role="status"
          aria-live="polite"
          className={`${undoToast.closing ? "animate-msg-out pointer-events-none" : "animate-msg-in"} fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] md:bottom-6 md:left-auto md:right-6 md:translate-x-0`}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--ink-primary)]">
              {undoToast.label}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void triggerUndoToast()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
              >
                <Undo2 aria-hidden={true} className="h-3.5 w-3.5" />
                <span>Desfazer</span>
              </button>
              <button
                type="button"
                onClick={dismissUndoToast}
                aria-label="Fechar aviso"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X aria-hidden={true} className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="h-1 w-full bg-[var(--bg-subtle)]">
            <div className="animate-toast-10s h-full bg-[var(--accent)]" />
          </div>
        </div>
      )}

      {memoryOpen && (
        <CiroMemoryModal
          open={memoryOpen}
          initialTab={memoryInitialTab}
          onClose={() => {
            setMemoryOpen(false);
            profileTriggerRef.current?.focus();
          }}
        />
      )}
      {paletteOpen && (
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onOpenMemory={() => {
            setMemoryInitialTab("memory");
            setMemoryOpen(true);
          }}
        />
      )}
      {voiceOpen && <VoiceLiveOverlay />}
      {needsOnboarding && <OnboardingWelcomeModal />}
      <CiroCompanion />
    </div>
  );
}
