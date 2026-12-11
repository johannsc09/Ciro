"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  Bell,
  BookOpen,
  CalendarRange,
  Camera,
  Check,
  CheckCheck,
  CheckSquare,
  Clock,
  Copy,
  Flame,
  GitBranch,
  Image as ImageIcon,
  Mic,
  MoreVertical,
  Phone,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Undo2,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { useTony, type FailedChatMessage } from "@/context/TonyContext";
import { CleanMessageText } from "@/components/chat/CleanMessageText";
import { AiThinkingBar } from "@/components/chat/AiThinkingBar";
import { CiroCharacter } from "@/components/ciro/CiroCharacter";
import type { NavTab, ToolActionCard } from "@/types/domain";

const STARTER_PROMPTS = [
  "gastei 30 reais no almoço, me lembre de pagar a conta de luz amanhã às 14h, comi um sanduíche no jantar",
  "recebi 1500 reais de um cliente no negócio e criar tarefa enviar relatório até sexta",
  "bebi 2 litros de água hoje e anotar ideia: lançar assinatura mensal para clientes",
];

function getModuleIcon(mod: Exclude<NavTab, "chat" | "now">) {
  switch (mod) {
    case "finances":
      return Wallet;
    case "resolutions":
      return GitBranch;
    case "tasks":
      return CheckSquare;
    case "reminders":
      return Bell;
    case "habits":
      return Flame;
    case "diet":
      return Utensils;
    case "journal":
      return BookOpen;
    case "rewards":
      return Award;
    case "summary":
      return CalendarRange;
  }
}

async function compressImageFile(file: File): Promise<File> {
  return new Promise((resolve) => {
    const img = new window.Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1280;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(
            new File([blob], file.name.replace(/\.\w+$/, ".jpg"), {
              type: "image/jpeg",
            })
          );
        },
        "image/jpeg",
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

const MIN_AUDIO_DURATION_MS = 1500;

function isMobileTouchKeyboard(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(pointer: coarse)").matches ||
    window.matchMedia("(max-width: 767px)").matches
  );
}

export function ChatView() {
  const {
    data,
    sendingChat,
    pendingChat,
    failedChatMessages,
    sendChat,
    retryFailedChat,
    dismissFailedChat,
    clearChat,
    setActiveTab,
    openTasksTab,
    setVoiceOpen,
    undoActionCard,
  } = useTony();

  const [text, setText] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStartedAtRef = useRef<number>(0);
  const audioChunksRef = useRef<Blob[]>([]);
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [data?.messages?.length, failedChatMessages.length, sendingChat]);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      setRecordElapsedMs(Date.now() - recordStartedAtRef.current);
    }, 100);
    return () => clearInterval(t);
  }, [recording]);

  // Ajusta a altura do campo conforme o usuário cria parágrafos
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  const handleSelectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file);
    setImageFile(compressed);
    setImagePreview(URL.createObjectURL(compressed));
    e.target.value = "";
  };

  const clearImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sendingChat) return;
    if (!text.trim() && !imageFile) return;

    setErrorMsg(null);
    const currentText = text;
    const currentImage = imageFile;
    setText("");
    clearImage();

    try {
      await sendChat({ text: currentText, imageFile: currentImage });
    } catch {
      // A mensagem permanece no histórico marcada como não enviada com botão de reenviar
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const durationMs = Date.now() - recordStartedAtRef.current;
        if (durationMs < MIN_AUDIO_DURATION_MS) {
          audioChunksRef.current = [];
          setErrorMsg(
            "Áudio muito curto (mínimo de 1,5 segundos). Grave um pouco mais para enviar ao Ciro."
          );
          return;
        }
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          const currentDraft = text.trim();
          setText("");
          try {
            await sendChat({ audioBlob: blob, text: currentDraft || undefined });
          } catch {
            // A mensagem de áudio permanece no histórico com sinalização de falha e botão de reenviar
          }
        }
      };
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();
      recorder.start();
      setRecordElapsedMs(0);
      setRecording(true);
    } catch {
      setErrorMsg(
        "Permita o acesso ao microfone para gravar mensagens de áudio."
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  // Fecha o menu kebab ao clicar fora ou apertar Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmClear(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setConfirmClear(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const feedItems = useMemo(() => {
    const persisted = (data?.messages ?? []).map((msg) => ({
      msg,
      failed: null as FailedChatMessage | null,
    }));
    const failed = failedChatMessages.map((item) => ({
      msg: item.message,
      failed: item,
    }));
    return [...persisted, ...failed].sort((a, b) =>
      a.msg.createdAt.localeCompare(b.msg.createdAt)
    );
  }, [data?.messages, failedChatMessages]);

  const hasUserSentMessage = feedItems.some(({ msg }) => msg.role === "user");

  return (
    <div className="flex h-full flex-col overflow-x-hidden bg-[var(--bg-canvas)]">
      {/* Cabeçalho compacto e limpo da Conversa */}
      <header className="ciro-reveal ciro-reveal-1 relative z-20 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <CiroCharacter
            variant="bust"
            size={32}
            cosmetics={
              data?.rewards?.equippedCosmetics ??
              data?.profile.equippedCosmetics ??
              {}
            }
          />
          <h1 className="truncate font-editorial text-lg font-medium text-[var(--ink-primary)] sm:text-xl">
            Ciro
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceOpen(true)}
            aria-label="Conversar por voz com o Ciro"
            title="Conversar por voz"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
          >
            <Phone aria-hidden={true} className="h-4 w-4" />
          </button>

          {feedItems.length > 0 && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((prev) => !prev);
                  setConfirmClear(false);
                }}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Mais opções da conversa"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                <MoreVertical aria-hidden={true} className="h-4 w-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Opções da conversa"
                  className="animate-msg-in absolute right-0 top-11 z-40 w-52 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-popover)]"
                >
                  {confirmClear ? (
                    <div className="space-y-2 rounded-xl bg-[var(--clay-bg)] p-2.5 text-xs">
                      <p className="font-semibold text-[var(--clay-ink)]">
                        Limpar todo o histórico?
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={clearing}
                          onClick={async () => {
                            setClearing(true);
                            try {
                              await clearChat();
                              setConfirmClear(false);
                              setMenuOpen(false);
                            } catch {
                              setErrorMsg("Não foi possível limpar a conversa.");
                            } finally {
                              setClearing(false);
                            }
                          }}
                          className="min-h-[32px] flex-1 rounded-lg bg-[var(--clay-ink)] px-2.5 text-[11px] font-semibold text-[var(--bg-surface)] disabled:opacity-50"
                        >
                          {clearing ? "Limpando..." : "Sim, limpar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className="min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium text-[var(--clay-ink)] hover:underline"
                        >
                          Não
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setConfirmClear(true)}
                      className="flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)]"
                    >
                      <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>Limpar histórico</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Feed de Mensagens */}
      <div className="ciro-reveal ciro-reveal-2 flex-1 overflow-x-hidden overflow-y-auto px-3 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4">
          {feedItems.map(({ msg, failed }) => {
            const isUser = msg.role === "user";
            const isOptimistic = msg.id.startsWith("__optimistic__");
            const isFailed = Boolean(failed);
            const isRetrying = Boolean(failed?.retrying);
            const isCopied = copiedId === msg.id;
            const timeLabel = new Date(msg.createdAt).toLocaleTimeString(
              "pt-BR",
              { hour: "2-digit", minute: "2-digit" }
            );
            return (
              <div
                key={msg.id}
                className={`animate-msg-in flex w-full min-w-0 flex-col ${
                  isUser ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`group relative min-w-0 max-w-[84%] overflow-hidden rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words [overflow-wrap:anywhere] sm:max-w-[76%] sm:px-4 sm:py-3 ${
                    isUser
                      ? isFailed
                        ? `rounded-br-sm border border-[var(--clay-border)] bg-[var(--clay-bg)] text-[var(--ink-primary)] ${
                            isRetrying ? "opacity-75" : ""
                          }`
                        : `rounded-br-sm border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--ink-primary)] ${
                            isOptimistic ? "opacity-80" : ""
                          }`
                      : "rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                  }`}
                >
                  {msg.mediaType === "image" && msg.mediaUrl && (
                    <img
                      src={msg.mediaUrl}
                      alt="Foto enviada na conversa"
                      width={320}
                      height={224}
                      className="mb-2.5 max-h-56 w-auto max-w-full rounded-xl border border-[var(--border-subtle)] object-cover"
                    />
                  )}
                  {msg.mediaType === "audio" && (
                    <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--accent)]">
                      <Mic aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>Mensagem de áudio</span>
                    </div>
                  )}
                  {isUser ? (
                    <>
                      <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        {msg.content}
                      </div>
                      <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] tabular-nums text-[var(--ink-secondary)]">
                        <span>{timeLabel}</span>
                        {isFailed ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--clay-ink)]">
                            <AlertCircle
                              aria-hidden={true}
                              className="h-3 w-3 shrink-0"
                            />
                            <span>
                              {isRetrying ? "Reenviando..." : "Não enviada"}
                            </span>
                          </span>
                        ) : isOptimistic ? (
                          <Clock
                            aria-hidden={true}
                            className="h-3 w-3 text-[var(--ink-muted)]"
                          />
                        ) : (
                          <CheckCheck
                            aria-hidden={true}
                            className="h-3.5 w-3.5 text-[var(--accent)]"
                          />
                        )}
                      </div>
                    </>
                  ) : (
                    <CleanMessageText text={msg.content} />
                  )}

                  {!isUser && msg.content && (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(msg.content);
                            setCopiedId(msg.id);
                            setTimeout(() => {
                              setCopiedId((prev) =>
                                prev === msg.id ? null : prev
                              );
                            }, 1800);
                          } catch {
                            // clipboard unavailable
                          }
                        }}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                      >
                        {isCopied ? (
                          <>
                            <Check
                              aria-hidden={true}
                              className="h-3.5 w-3.5 text-[var(--sage-ink)]"
                            />
                            <span className="text-[var(--sage-ink)]">
                              Copiado
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy aria-hidden={true} className="h-3.5 w-3.5" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Ações de falha de envio: aviso e botão de reenviar */}
                {failed && (
                  <div
                    role="alert"
                    className="mt-1.5 flex max-w-[84%] flex-wrap items-center justify-end gap-2 sm:max-w-[76%]"
                  >
                    <span className="text-[11px] leading-snug text-[var(--clay-ink)] break-words [overflow-wrap:anywhere]">
                      {failed.error}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={sendingChat}
                        onClick={() => void retryFailedChat(failed.id)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--clay-border)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)] disabled:opacity-50"
                      >
                        <RotateCcw
                          aria-hidden={true}
                          className={`h-3.5 w-3.5 ${
                            isRetrying ? "animate-spin" : ""
                          }`}
                        />
                        <span>{isRetrying ? "Reenviando..." : "Reenviar"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isRetrying}
                        onClick={() => dismissFailedChat(failed.id)}
                        aria-label="Remover mensagem não enviada"
                        title="Remover mensagem"
                        className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                      >
                        <X aria-hidden={true} className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Cards de ação executada */}
                {!isUser && msg.toolActions && msg.toolActions.length > 0 && (
                  <div className="mt-2 grid w-full min-w-0 max-w-full grid-cols-1 gap-2 sm:max-w-[82%] sm:grid-cols-2">
                    {msg.toolActions.map((card: ToolActionCard) => {
                      const Icon = getModuleIcon(card.module);
                      const openCardTarget = () => {
                        if (
                          card.entityType === "routine_block" ||
                          card.entityType === "routine_block_log" ||
                          card.entityType === "calendar_event"
                        ) {
                          openTasksTab("calendar");
                        } else {
                          setActiveTab(card.module);
                        }
                      };
                      return (
                        <div
                          key={card.id}
                          className="flex w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs transition hover:border-[var(--border-strong)]"
                        >
                          <button
                            type="button"
                            onClick={openCardTarget}
                            className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--sage-bg)] text-[var(--sage-ink)]">
                              <Icon aria-hidden={true} className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold text-[var(--ink-primary)]">
                                {card.title}
                              </div>
                              <div className="truncate text-[11px] text-[var(--ink-secondary)]">
                                {card.subtitle}
                              </div>
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                            {card.badge && (
                              <span className="max-w-[88px] truncate rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--ink-primary)] sm:max-w-none sm:px-2">
                                {card.badge}
                              </span>
                            )}
                            {card.entityId && (
                              <button
                                type="button"
                                onClick={() => void undoActionCard(card)}
                                aria-label={`Desfazer ${card.title}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                              >
                                <Undo2
                                  aria-hidden={true}
                                  className="h-3.5 w-3.5"
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={openCardTarget}
                              aria-label={`Abrir módulo de ${card.title}`}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                            >
                              <ArrowUpRight
                                aria-hidden={true}
                                className="h-3.5 w-3.5"
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {sendingChat && <AiThinkingBar pending={pendingChat} />}

          {/* Exemplos rápidos apenas antes da primeira mensagem do usuário */}
          {!hasUserSentMessage && (
            <div className="mt-3 space-y-2.5">
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                Toque em um exemplo para registrar várias coisas de uma só vez:
              </p>
              <div className="flex flex-col gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendChat({ text: prompt }).catch(() => {})}
                    disabled={sendingChat}
                    className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs leading-relaxed text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                  >
                    “{prompt}”
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={feedEndRef} />
        </div>
      </div>

      {/* Campo de envio */}
      <div className="ciro-reveal ciro-reveal-3 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 sm:px-8">
        <div className="mx-auto max-w-3xl">
          {errorMsg && (
            <div
              role="alert"
              className="mb-2.5 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2 text-xs font-medium text-[var(--clay-ink)]"
            >
              {errorMsg}
            </div>
          )}

          {imagePreview && (
            <div className="mb-2.5 inline-flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 pr-3">
              <img
                src={imagePreview}
                alt="Prévia da foto selecionada"
                width={48}
                height={48}
                className="h-12 w-12 rounded-lg object-cover"
              />
              <span className="text-xs font-medium text-[var(--ink-primary)]">
                Foto pronta para envio
              </span>
              <button
                type="button"
                onClick={clearImage}
                aria-label="Remover foto selecionada"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X aria-hidden={true} className="h-4 w-4" />
              </button>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-1.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-elevated)] focus-within:border-[var(--accent)]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleSelectImage}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Anexar foto de refeição ou imagem"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
            >
              {imagePreview ? (
                <ImageIcon
                  aria-hidden={true}
                  className="h-5 w-5 text-[var(--accent)]"
                />
              ) : (
                <Camera aria-hidden={true} className="h-5 w-5" />
              )}
            </button>

            <label htmlFor="chat-composer" className="sr-only">
              Mensagem para o assistente
            </label>
            <textarea
              ref={textareaRef}
              id="chat-composer"
              value={text}
              enterKeyHint="enter"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !isMobileTouchKeyboard()
                ) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              rows={1}
              placeholder={
                recording
                  ? `Gravando áudio (${(recordElapsedMs / 1000).toFixed(1)}s)...`
                  : "Mensagem para o Ciro..."
              }
              className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />

            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                aria-label="Parar gravação e enviar áudio"
                className="flex h-11 items-center gap-1.5 rounded-xl bg-[var(--clay-ink)] px-3.5 text-xs font-semibold tabular-nums text-[var(--bg-surface)]"
              >
                <Square
                  aria-hidden={true}
                  className="h-3.5 w-3.5 fill-current"
                />
                <span>{(recordElapsedMs / 1000).toFixed(1)}s</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={sendingChat}
                aria-label="Gravar mensagem de áudio"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                <Mic aria-hidden={true} className="h-5 w-5" />
              </button>
            )}

            <button
              type="submit"
              disabled={sendingChat || (!text.trim() && !imageFile)}
              aria-label="Enviar mensagem"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              <Send aria-hidden={true} className="h-4 w-4" />
            </button>
          </form>

          {!recording && !hasUserSentMessage && (
            <p className="mt-1.5 px-1 text-[11px] leading-snug text-[var(--ink-muted)]">
              Ex.: &ldquo;gastei 30 no almoço&rdquo;, &ldquo;me lembre às
              14h&rdquo; ou envie uma foto do prato.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
