"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  GoogleGenAI,
  Modality,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import {
  CheckCircle2,
  KeyRound,
  Mic,
  MicOff,
  PhoneOff,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { CiroCharacter } from "@/components/ciro/CiroCharacter";
import {
  arrayBufferToBase64,
  downsampleFloat32ToInt16,
  PcmAudioPlayer,
} from "@/lib/voice/audio-io";
import type { ToolActionCard } from "@/types/domain";

type ConnectionState = "connecting" | "live" | "missing_key" | "error";

export function VoiceLiveOverlay() {
  const {
    data,
    voiceOpen,
    setVoiceOpen,
    refresh,
    setActiveTab,
    openTasksTab,
  } = useTony();
  const [status, setStatus] = useState<ConnectionState>("connecting");
  const [errorMsg, setErrorMsg] = useState("");
  const [muted, setMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [userTranscript, setUserTranscript] = useState("");
  const [tonyTranscript, setTonyTranscript] = useState("");
  const [liveActions, setLiveActions] = useState<ToolActionCard[]>([]);
  const [orbLevel, setOrbLevel] = useState(0.08);

  const mutedRef = useRef(false);
  const sessionRef = useRef<Session | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // R-26 / R-32: Fechar modal de voz com Escape
  useEffect(() => {
    if (!voiceOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setVoiceOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [voiceOpen, setVoiceOpen]);

  const cleanup = useCallback(() => {
    try {
      sessionRef.current?.close();
    } catch {
      // ignore
    }
    sessionRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;

    if (captureCtxRef.current) {
      void captureCtxRef.current.close();
      captureCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!voiceOpen) {
      cleanup();
      return;
    }

    let cancelled = false;

    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    async function startLiveSession() {
      try {
        setStatus("connecting");
        setErrorMsg("");
        setElapsedSec(0);
        setUserTranscript("");
        setTonyTranscript("");
        setLiveActions([]);
        const tokenRes = await fetch("/api/voice/token", { method: "POST" });
        const tokenJson = await tokenRes.json();
        if (!tokenRes.ok) {
          if (tokenJson.error === "GEMINI_API_KEY_MISSING") {
            setStatus("missing_key");
            setErrorMsg(
              tokenJson.message || "Chave de voz ainda não configurada."
            );
            return;
          }
          throw new Error(
            tokenJson.message || "Falha ao iniciar sessão de voz."
          );
        }

        if (cancelled) return;

        const player = new PcmAudioPlayer();
        playerRef.current = player;

        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          micStream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = micStream;

        const ai = new GoogleGenAI({
          apiKey: tokenJson.token,
          httpOptions: { apiVersion: "v1alpha" },
        });

        const session = await ai.live.connect({
          model: tokenJson.model || "gemini-3.8-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: tokenJson.voiceName || "Charon",
                },
              },
            },
            systemInstruction: {
              parts: [{ text: tokenJson.systemInstruction }],
            },
            tools: [{ functionDeclarations: tokenJson.functionDeclarations }],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              if (!cancelled) setStatus("live");
            },
            onmessage: async (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.interrupted) {
                player.clearQueue();
              }
              if (content?.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    const level = player.enqueueBase64Pcm24k(
                      part.inlineData.data
                    );
                    setOrbLevel((prev) =>
                      Math.max(prev * 0.7, Math.min(1, level * 4))
                    );
                  }
                }
              }
              if (content?.inputTranscription?.text) {
                setUserTranscript(content.inputTranscription.text);
              }
              if (content?.outputTranscription?.text) {
                setTonyTranscript((prev) =>
                  `${prev} ${content.outputTranscription?.text ?? ""}`
                    .trim()
                    .slice(-260)
                );
              }

              if (message.toolCall?.functionCalls?.length) {
                const functionResponses = await Promise.all(
                  message.toolCall.functionCalls.map(async (fc) => {
                    try {
                      const execRes = await fetch("/api/tools/execute", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          name: fc.name,
                          arguments: fc.args ?? {},
                        }),
                      });
                      const execJson = await execRes.json();
                      if (execJson.actionCard) {
                        setLiveActions((prev) => [
                          execJson.actionCard as ToolActionCard,
                          ...prev.slice(0, 4),
                        ]);
                      }
                      void refresh();
                      return {
                        id: fc.id,
                        name: fc.name,
                        response: execJson.result ?? { ok: true },
                      };
                    } catch {
                      return {
                        id: fc.id,
                        name: fc.name,
                        response: { ok: false },
                      };
                    }
                  })
                );

                session.sendToolResponse({ functionResponses });
              }
            },
            onerror: (err) => {
              if (!cancelled) {
                setStatus("error");
                setErrorMsg(
                  err?.message || "Erro na conexão de voz em tempo real."
                );
              }
            },
            onclose: () => {
              // Session closed
            },
          },
        });

        if (cancelled) {
          session.close();
          return;
        }
        sessionRef.current = session;

        const captureCtx = new AudioContext();
        captureCtxRef.current = captureCtx;
        const source = captureCtx.createMediaStreamSource(micStream);
        const processor = captureCtx.createScriptProcessor(4096, 1, 1);

        processor.onaudioprocess = (event) => {
          if (mutedRef.current || !sessionRef.current) return;
          const floatData = event.inputBuffer.getChannelData(0);
          const { pcm, rms } = downsampleFloat32ToInt16(
            floatData,
            captureCtx.sampleRate,
            16000
          );
          setOrbLevel((prev) =>
            Math.max(0.08, prev * 0.75 + Math.min(1, rms * 6) * 0.25)
          );
          const b64 = arrayBufferToBase64(pcm.buffer as ArrayBuffer);
          sessionRef.current.sendRealtimeInput({
            audio: {
              data: b64,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        };

        source.connect(processor);
        processor.connect(captureCtx.destination);
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Não foi possível acessar o microfone ou conectar ao modo voz."
          );
        }
      }
    }

    void startLiveSession();

    return () => {
      cancelled = true;
      clearInterval(timer);
      cleanup();
    };
  }, [voiceOpen, cleanup, refresh]);

  if (!voiceOpen) return null;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const secs = String(elapsedSec % 60).padStart(2, "0");
  const ringScale = 1 + orbLevel * 0.24;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modo Voz em Tempo Real"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[var(--bg-canvas)] p-6 text-[var(--ink-primary)]"
    >
      {/* Header */}
      <div className="flex w-full max-w-2xl items-center justify-between">
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)]">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              status === "live"
                ? "bg-[var(--sage-ink)]"
                : status === "connecting"
                  ? "bg-[var(--accent)]"
                  : "bg-[var(--clay-ink)]"
            }`}
          />
          <span className="tabular-nums">
            {status === "live"
              ? `Voz em tempo real · ${mins}:${secs}`
              : status === "connecting"
                ? "Conectando ao Modo Voz..."
                : status === "missing_key"
                  ? "Modo Voz indisponível"
                  : "Conexão encerrada"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setVoiceOpen(false)}
          aria-label="Fechar modo voz"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
        >
          <X aria-hidden={true} className="h-5 w-5" />
        </button>
      </div>

      {/* Centro acústico */}
      <div className="flex w-full max-w-xl flex-col items-center justify-center gap-8 text-center">
        {status === "missing_key" || status === "error" ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-elevated)]">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <KeyRound aria-hidden={true} className="h-6 w-6" />
            </div>
            <h2 className="font-editorial text-xl font-medium text-[var(--ink-primary)]">
              {status === "missing_key"
                ? "Ative a voz em tempo real"
                : "Não foi possível conectar"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {errorMsg}
            </p>
            <p className="mt-4 text-xs text-[var(--ink-muted)]">
              Enquanto isso, você pode usar a conversa por texto ou gravar notas
              de áudio normalmente.
            </p>
          </div>
        ) : (
          <>
            <div className="relative flex items-center justify-center py-8">
              <div
                aria-hidden="true"
                className="absolute h-56 w-56 rounded-full border border-[var(--border-strong)] bg-[var(--accent-soft)] transition-transform duration-100"
                style={{ transform: `scale(${ringScale * 1.12})` }}
              />
              <div
                className="relative flex h-40 w-40 items-center justify-center rounded-full border-2 border-[var(--accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] transition-transform duration-100"
                style={{ transform: `scale(${ringScale})` }}
              >
                <CiroCharacter
                  variant="bust"
                  size={104}
                  cosmetics={
                    data?.rewards?.equippedCosmetics ??
                    data?.profile.equippedCosmetics ??
                    {}
                  }
                />
              </div>
            </div>

            <div className="min-h-[84px] space-y-2 px-4">
              {userTranscript && (
                <p className="text-xs text-[var(--ink-secondary)]">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    Você:
                  </span>{" "}
                  {userTranscript}
                </p>
              )}
              <p className="font-editorial text-lg font-normal text-[var(--ink-primary)]">
                {tonyTranscript ||
                  (status === "live"
                    ? "Pode falar naturalmente. Estou ouvindo."
                    : "Preparando áudio bidirecional...")}
              </p>
            </div>

            {liveActions.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {liveActions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      if (
                        act.entityType === "routine_block" ||
                        act.entityType === "routine_block_log" ||
                        act.entityType === "calendar_event"
                      ) {
                        openTasksTab("calendar");
                      } else {
                        setActiveTab(act.module);
                      }
                      setVoiceOpen(false);
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--sage-ink)] transition hover:opacity-90"
                  >
                    <CheckCircle2
                      aria-hidden={true}
                      className="h-3.5 w-3.5"
                    />
                    <span>{act.title}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Controles */}
      <div className="flex items-center gap-4 pb-4">
        {status === "live" && (
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Ativar microfone" : "Silenciar microfone"}
            aria-pressed={muted}
            className={`flex h-14 w-14 items-center justify-center rounded-full border transition ${
              muted
                ? "border-[var(--honey-border)] bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            {muted ? (
              <MicOff aria-hidden={true} className="h-6 w-6" />
            ) : (
              <Mic aria-hidden={true} className="h-6 w-6" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => setVoiceOpen(false)}
          className="flex h-14 items-center gap-2 rounded-full bg-[var(--clay-ink)] px-6 text-sm font-semibold text-[var(--bg-surface)] shadow-[var(--shadow-elevated)] transition hover:opacity-90"
        >
          <PhoneOff aria-hidden={true} className="h-5 w-5" />
          <span>Encerrar</span>
        </button>
      </div>
    </div>
  );
}
