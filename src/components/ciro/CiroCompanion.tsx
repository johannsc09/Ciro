"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Moon, Sparkles, Sun } from "lucide-react";
import { useTony } from "@/context/TonyContext";
import type { NavTab } from "@/types/domain";
import { CiroCharacter } from "./CiroCharacter";

const RESTING_STORAGE_KEY = "ciro_companion_resting_v1";
const restingListeners = new Set<() => void>();

function subscribeResting(cb: () => void) {
  restingListeners.add(cb);
  return () => {
    restingListeners.delete(cb);
  };
}

function getRestingSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(RESTING_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function setRestingPersisted(next: boolean) {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RESTING_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // storage indisponível
    }
  }
  restingListeners.forEach((cb) => cb());
}

function subscribeEmpty() {
  return () => {};
}

function subscribeReducedMotion(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribeCoarsePointer(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(pointer: coarse)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getCoarsePointerSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: coarse)").matches;
}

interface ArcFlight {
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  startTime: number;
  duration: number;
  targetEl?: HTMLElement | null;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function isEligibleTextInput(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.dataset.ciroIgnore === "true") return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return (
      type === "text" ||
      type === "search" ||
      type === "email" ||
      type === "url" ||
      type === "number"
    );
  }
  return false;
}

function normalizeHint(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function getContextualSpeechForInput(el: HTMLElement, tab: NavTab): string {
  const custom = el.dataset.ciroTip?.trim();
  if (custom) return custom;

  const placeholder = el.getAttribute("placeholder") ?? "";
  const ariaLabel = el.getAttribute("aria-label") ?? "";
  const id = el.id ?? "";
  let labelText = "";
  if (id) {
    const lbl = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    labelText = lbl?.textContent ?? "";
  }
  const combined = normalizeHint(`${id} ${placeholder} ${ariaLabel} ${labelText}`);

  // Tela Agora
  if (id === "now-quick-prompt" || combined.includes("fale com o ciro")) {
    return "Me diga um gasto, tarefa ou lembrete que eu organizo!";
  }

  // Conversa
  if (tab === "chat" || combined.includes("mensagem para o ciro")) {
    return "Pode mandar aqui! Eu registro tudo pra você.";
  }

  // Tarefas
  if (tab === "tasks") {
    return "Vamos tirar essa tarefa do papel! Comece com um verbo.";
  }

  // Lembretes
  if (tab === "reminders") {
    return "Pode deixar comigo, eu te aviso na hora certa!";
  }

  // Hábitos
  if (tab === "habits" || id === "new-habit-input") {
    return "Qual hábito vamos construir juntos? Comece leve!";
  }

  // Dieta e Nutrição (detecta cada campo individualmente)
  if (tab === "diet") {
    if (combined.includes("kcal") || combined.includes("caloria")) {
      return "Dica: um valor aproximado já ajuda na meta de hoje.";
    }
    if (combined.includes("prot")) {
      return "Boa! Proteína em gramas ajuda na saciedade.";
    }
    if (combined.includes("carb")) {
      return "Energia pro dia! Informe os carboidratos em gramas.";
    }
    if (combined.includes("gord") || combined.includes("fat")) {
      return "Feche os macros com as gorduras em gramas.";
    }
    return "O que você comeu? Você também pode mandar foto no Chat!";
  }

  // Diário e Anotações
  if (tab === "journal") {
    if (combined.includes("buscar")) {
      return "O que estamos procurando nas suas notas?";
    }
    if (el.tagName === "TEXTAREA") {
      return "Registre uma ideia, aprendizado ou como foi seu dia!";
    }
    if (combined.includes("titulo")) {
      return "Dê um título curto para encontrar fácil depois.";
    }
    return "Vamos guardar esse pensamento no seu Diário.";
  }

  // Recompensas
  if (tab === "rewards") {
    if (id === "reward-title-input" || combined.includes("nome da recompensa")) {
      return "Escolha um prêmio real que dê vontade de conquistar!";
    }
    if (id === "reward-desc-input" || combined.includes("detalhe")) {
      return "Dica: imagine como vai aproveitar esse momento.";
    }
    if (
      (el as HTMLInputElement).type === "number" ||
      combined.includes("pontos")
    ) {
      return "Defina um custo justo em Pontos de Ritmo.";
    }
    return "Vamos criar uma recompensa bem legal!";
  }

  // Finanças
  if (tab === "finances") {
    if (
      combined.includes("valor") ||
      combined.includes("r$") ||
      combined.includes("renda") ||
      combined.includes("limite") ||
      (el as HTMLInputElement).type === "number"
    ) {
      return "Quanto foi? Manter o saldo em dia dá tranquilidade.";
    }
    if (combined.includes("meta") || combined.includes("econom")) {
      return "Qual objetivo vamos começar a juntar?";
    }
    if (combined.includes("cartao") || combined.includes("bandeira")) {
      return "Cadastre o cartão para acompanhar a fatura fácil.";
    }
    if (combined.includes("conta") || combined.includes("assinatura")) {
      return "Anote a conta fixa para nunca perder o vencimento.";
    }
    return "Vamos deixar suas finanças organizadas!";
  }

  // Fallback genérico
  if (combined.includes("buscar") || combined.includes("pesquisar")) {
    return "O que vamos procurar agora?";
  }
  return "Estou aqui! Vamos preencher isso juntos.";
}

export function CiroCompanion() {
  const {
    data,
    activeTab,
    openRewardsTab,
    voiceOpen,
    rewardToast,
    undoToast,
  } = useTony();

  const isClient = useSyncExternalStore(
    subscribeEmpty,
    () => true,
    () => false
  );
  const resting = useSyncExternalStore(
    subscribeResting,
    getRestingSnapshot,
    () => false
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const isCoarsePointer = useSyncExternalStore(
    subscribeCoarsePointer,
    getCoarsePointerSnapshot,
    () => false
  );

  const [isBlinking, setIsBlinking] = useState(false);
  const [manualCelebrating, setManualCelebrating] = useState(false);
  const [manualBubbleText, setManualBubbleText] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPinned, setMenuPinned] = useState(false);
  const [alignSide, setAlignSide] = useState<"right" | "left">("right");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const leftLegRef = useRef<SVGGElement | null>(null);
  const rightLegRef = useRef<SVGGElement | null>(null);
  const leftPupilRef = useRef<SVGCircleElement | null>(null);
  const rightPupilRef = useRef<SVGCircleElement | null>(null);

  const posRef = useRef<{ x: number; y: number } | null>(null);
  const flightRef = useRef<ArcFlight | null>(null);
  const focusedElRef = useRef<HTMLElement | null>(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const lookRef = useRef({ x: 0, y: 0 });
  const bodyTiltRef = useRef(0);
  const legLRef = useRef(0);
  const legRRef = useRef(0);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeMenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restingRef = useRef(resting);
  const reducedMotionRef = useRef(reducedMotion);
  const undoOpenRef = useRef(false);
  const activeTabRef = useRef<NavTab>(activeTab);

  const hidden =
    !isClient ||
    isCoarsePointer ||
    activeTab === "resolutions" ||
    voiceOpen ||
    !data;

  const celebrating = manualCelebrating || Boolean(rewardToast);
  const controlsVisible = menuOpen || menuPinned;
  const bubbleText = controlsVisible
    ? null
    : (manualBubbleText ??
      (rewardToast
        ? rewardToast.pointsDelta > 0
          ? `Boa! +${rewardToast.pointsDelta} pts`
          : rewardToast.title
        : null));

  useEffect(() => {
    restingRef.current = resting;
  }, [resting]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    undoOpenRef.current = Boolean(undoToast && !undoToast.closing);
  }, [undoToast]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // Fechar menu fixado ao clicar fora ou apertar Escape
  useEffect(() => {
    if (!menuPinned) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setMenuPinned(false);
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuPinned(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuPinned]);

  const showBubble = (text: string, duration = 4200) => {
    setManualBubbleText(text);
    if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = setTimeout(() => {
      setManualBubbleText(null);
    }, duration);
  };

  // Piscada natural ocasional
  useEffect(() => {
    if (hidden) return;
    let openTimer: ReturnType<typeof setTimeout> | null = null;
    let blinkTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const schedule = () => {
      const delay = 3600 + Math.random() * 3400;
      blinkTimer = setTimeout(() => {
        if (cancelled) return;
        if (!restingRef.current) {
          setIsBlinking(true);
          openTimer = setTimeout(() => {
            if (cancelled) return;
            setIsBlinking(false);
            schedule();
          }, 140);
        } else {
          schedule();
        }
      }, delay);
    };
    schedule();

    return () => {
      cancelled = true;
      if (blinkTimer) clearTimeout(blinkTimer);
      if (openTimer) clearTimeout(openTimer);
    };
  }, [hidden]);

  // Loop de física (voo em arco Bézier + perninhas indo para trás + olhar exclusivo no cursor)
  useEffect(() => {
    if (hidden) return;

    const getHomeCoords = () => {
      const w = restingRef.current ? 56 : 74;
      const h = restingRef.current ? 66 : 86;
      const bottomOffset = undoOpenRef.current ? 92 : 20;
      return {
        x: Math.max(16, window.innerWidth - w - 20),
        y: Math.max(82, window.innerHeight - h - bottomOffset),
      };
    };

    if (!posRef.current) {
      posRef.current = getHomeCoords();
      mouseRef.current = {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };
    }

    const updateSideForX = (destX: number) => {
      // Se estiver muito perto da borda esquerda, alinha à esquerda; caso contrário, alinha à direita para nunca cortar
      const nextSide: "left" | "right" = destX < 260 ? "left" : "right";
      setAlignSide(nextSide);
    };

    const isInputVisibleInViewport = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      return rect.top >= 88 && rect.bottom <= window.innerHeight - 20;
    };

    const getInputCornerCoords = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      const ciroW = 74;
      const ciroH = 82;
      const tx = Math.min(
        window.innerWidth - ciroW - 14,
        Math.max(86, rect.right - ciroW - 4)
      );
      const ty = Math.max(66, rect.top - ciroH + 14);
      return { x: tx, y: ty };
    };

    const startArcFlight = (
      destX: number,
      destY: number,
      targetEl: HTMLElement | null = null
    ) => {
      updateSideForX(destX);
      const curr = posRef.current ?? getHomeCoords();
      if (reducedMotionRef.current) {
        posRef.current = { x: destX, y: destY };
        flightRef.current = null;
        return;
      }
      const dist = Math.hypot(destX - curr.x, destY - curr.y);
      if (dist < 6 && !targetEl) return;
      const lift = Math.min(48, Math.max(16, dist * 0.14));
      const ctrlX = (curr.x + destX) / 2;
      const ctrlY = Math.min(curr.y, destY) - lift;
      const dur = Math.round(950 * Math.min(1.25, Math.max(0.7, dist / 460)));
      flightRef.current = {
        startX: curr.x,
        startY: curr.y,
        ctrlX,
        ctrlY,
        endX: destX,
        endY: destY,
        startTime: performance.now(),
        duration: dur,
        targetEl,
      };
    };

    const flyHome = () => {
      const h = getHomeCoords();
      startArcFlight(h.x, h.y, null);
    };

    focusedElRef.current = null;
    flyHome();

    const lastScrollTopByTarget = new WeakMap<EventTarget, number>();

    const onFocusIn = (e: FocusEvent) => {
      if (restingRef.current) return;
      if (!isEligibleTextInput(e.target)) return;
      if (e.target.closest('[role="dialog"]')) return;
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      focusedElRef.current = e.target;
      setMenuPinned(false);
      setMenuOpen(false);
      const dest = getInputCornerCoords(e.target);
      startArcFlight(dest.x, dest.y, e.target);
      const speech = getContextualSpeechForInput(e.target, activeTabRef.current);
      showBubble(speech, 4600);
    };

    const onFocusOut = (e: FocusEvent) => {
      if (e.target === focusedElRef.current) {
        focusedElRef.current = null;
        blurTimerRef.current = setTimeout(() => {
          if (!focusedElRef.current) {
            setManualBubbleText(null);
            flyHome();
          }
        }, 620);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };

    const onResize = () => {
      if (
        focusedElRef.current &&
        document.body.contains(focusedElRef.current) &&
        isInputVisibleInViewport(focusedElRef.current)
      ) {
        const dest = getInputCornerCoords(focusedElRef.current);
        startArcFlight(dest.x, dest.y, focusedElRef.current);
      } else {
        focusedElRef.current = null;
        flyHome();
      }
    };

    const onScroll = (e: Event) => {
      const scrollTarget = e.target;
      const currentScrollTop =
        scrollTarget instanceof HTMLElement
          ? scrollTarget.scrollTop
          : window.scrollY;
      const prevScrollTop = scrollTarget
        ? (lastScrollTopByTarget.get(scrollTarget) ?? 0)
        : 0;
      if (scrollTarget) {
        lastScrollTopByTarget.set(scrollTarget, currentScrollTop);
      }
      const scrolledDown = currentScrollTop > prevScrollTop + 4;

      if (!focusedElRef.current) return;

      // Ao rolar para baixo ou se o input sair da área visível, volta suavemente para o canto dele
      if (
        scrolledDown ||
        !document.body.contains(focusedElRef.current) ||
        !isInputVisibleInViewport(focusedElRef.current)
      ) {
        focusedElRef.current = null;
        setManualBubbleText(null);
        flyHome();
        return;
      }

      if (!flightRef.current) {
        const dest = getInputCornerCoords(focusedElRef.current);
        posRef.current = { x: dest.x, y: dest.y };
        updateSideForX(dest.x);
      }
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, {
      passive: true,
      capture: true,
    });

    let rafId = 0;
    const tick = (now: number) => {
      const pos = posRef.current ?? getHomeCoords();
      posRef.current = pos;

      let targetTilt = 0;
      let targetLegL = 0;
      let targetLegR = 0;
      let bobY = 0;
      let airborneFactor = 0;

      const flight = flightRef.current;
      if (flight) {
        // Acompanha ao vivo a posição do input caso ele esteja animando (ex.: morphing da caixa na tela Agora)
        if (flight.targetEl && document.body.contains(flight.targetEl)) {
          const liveDest = getInputCornerCoords(flight.targetEl);
          flight.endX = liveDest.x;
          flight.endY = liveDest.y;
          flight.ctrlX = (flight.startX + liveDest.x) / 2;
          const dist = Math.hypot(
            liveDest.x - flight.startX,
            liveDest.y - flight.startY
          );
          const lift = Math.min(48, Math.max(16, dist * 0.14));
          flight.ctrlY = Math.min(flight.startY, liveDest.y) - lift;
        }

        const rawT = Math.min(1, (now - flight.startTime) / flight.duration);
        const t = easeInOutCubic(rawT);
        const omt = 1 - t;

        const nextX =
          omt * omt * flight.startX +
          2 * omt * t * flight.ctrlX +
          t * t * flight.endX;
        const nextY =
          omt * omt * flight.startY +
          2 * omt * t * flight.ctrlY +
          t * t * flight.endY;

        const vx = nextX - pos.x;
        pos.x = nextX;
        pos.y = nextY;

        airborneFactor = Math.sin(rawT * Math.PI);
        const dirSign = flight.endX >= flight.startX ? 1 : -1;

        targetTilt =
          dirSign * Math.min(7.5, Math.abs(vx) * 0.9 + airborneFactor * 4.5);

        const flutter = Math.sin(now * 0.011) * 4.5 * airborneFactor;
        const baseTrail = dirSign * 26 * airborneFactor;
        targetLegL = baseTrail + flutter;
        targetLegR =
          baseTrail - flutter * 0.85 + dirSign * 4 * airborneFactor;

        if (rawT >= 1) {
          pos.x = flight.endX;
          pos.y = flight.endY;
          updateSideForX(flight.endX);
          flightRef.current = null;
        }
      } else {
        // Se o input focado ainda estiver mudando de tamanho (transição CSS), acompanha suavemente no pouso
        if (
          focusedElRef.current &&
          document.body.contains(focusedElRef.current)
        ) {
          if (!isInputVisibleInViewport(focusedElRef.current)) {
            focusedElRef.current = null;
            setManualBubbleText(null);
            flyHome();
          } else {
            const liveDest = getInputCornerCoords(focusedElRef.current);
            pos.x += (liveDest.x - pos.x) * 0.22;
            pos.y += (liveDest.y - pos.y) * 0.22;
          }
        }
        if (!reducedMotionRef.current) {
          bobY = restingRef.current
            ? Math.sin(now * 0.001) * 1.2
            : Math.sin(now * 0.0018) * 2.8;
          targetTilt = restingRef.current ? 0 : Math.sin(now * 0.0012) * 1.1;
        }
      }

      bodyTiltRef.current += (targetTilt - bodyTiltRef.current) * 0.16;
      legLRef.current += (targetLegL - legLRef.current) * 0.18;
      legRRef.current += (targetLegR - legRRef.current) * 0.18;

      if (containerRef.current) {
        containerRef.current.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${(pos.y + bobY).toFixed(1)}px, 0) rotate(${bodyTiltRef.current.toFixed(2)}deg)`;
      }

      if (leftLegRef.current) {
        leftLegRef.current.setAttribute(
          "transform",
          `rotate(${legLRef.current.toFixed(1)} 47 108)`
        );
      }
      if (rightLegRef.current) {
        rightLegRef.current.setAttribute(
          "transform",
          `rotate(${legRRef.current.toFixed(1)} 69 108)`
        );
      }

      if (shadowRef.current) {
        const shadowOpacity = restingRef.current
          ? 0.32
          : Math.max(0.14, 0.72 - airborneFactor * 0.55);
        const shadowScale = 1 - airborneFactor * 0.45 - bobY * 0.02;
        shadowRef.current.style.opacity = shadowOpacity.toFixed(2);
        shadowRef.current.style.transform = `scaleX(${shadowScale.toFixed(2)})`;
      }

      if (!restingRef.current) {
        const cx = pos.x + 37;
        const cy = pos.y + 40;
        const mdx = mouseRef.current.x - cx;
        const mdy = mouseRef.current.y - cy;
        const dist = Math.hypot(mdx, mdy) || 1;
        const factor = Math.min(1, dist / 190);
        const targetLx = (mdx / dist) * 2.4 * factor;
        const targetLy = (mdy / dist) * 1.9 * factor;
        lookRef.current.x += (targetLx - lookRef.current.x) * 0.18;
        lookRef.current.y += (targetLy - lookRef.current.y) * 0.18;
      } else {
        lookRef.current.x *= 0.85;
        lookRef.current.y *= 0.85;
      }

      if (leftPupilRef.current) {
        leftPupilRef.current.setAttribute(
          "cx",
          (45.5 + lookRef.current.x * 0.85).toFixed(2)
        );
        leftPupilRef.current.setAttribute(
          "cy",
          (55.5 + lookRef.current.y * 0.85).toFixed(2)
        );
      }
      if (rightPupilRef.current) {
        rightPupilRef.current.setAttribute(
          "cx",
          (75.2 + lookRef.current.x * 1.15).toFixed(2)
        );
        rightPupilRef.current.setAttribute(
          "cy",
          (55.6 + lookRef.current.y * 1.15).toFixed(2)
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
      if (closeMenuTimerRef.current) clearTimeout(closeMenuTimerRef.current);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [hidden, activeTab, undoToast]);

  const handleMouseEnter = () => {
    if (closeMenuTimerRef.current) {
      clearTimeout(closeMenuTimerRef.current);
      closeMenuTimerRef.current = null;
    }
    setMenuOpen(true);
  };

  const handleMouseLeave = () => {
    if (menuPinned) return;
    if (closeMenuTimerRef.current) clearTimeout(closeMenuTimerRef.current);
    // Atraso suave para permitir mover o mouse sem os botões sumirem
    closeMenuTimerRef.current = setTimeout(() => {
      setMenuOpen(false);
    }, 340);
  };

  const toggleResting = () => {
    const next = !resting;
    setRestingPersisted(next);
    setMenuPinned(false);
    setMenuOpen(false);
    if (!next) {
      setManualCelebrating(true);
      showBubble("Voltei! Pronto para continuar.", 2200);
      setTimeout(() => setManualCelebrating(false), 1200);
    } else {
      setManualBubbleText(null);
    }
  };

  const handleOpenInventory = () => {
    setMenuPinned(false);
    setMenuOpen(false);
    openRewardsTab("inventory");
  };

  if (hidden) return null;

  const equipped =
    data.rewards?.equippedCosmetics ?? data.profile.equippedCosmetics ?? {};
  const alignClass = alignSide === "left" ? "left-0" : "right-0";

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      aria-label="Companheiro Ciro"
      className={`fixed left-0 top-0 z-30 hidden select-none transition-opacity duration-300 md:block ${
        resting ? "opacity-75" : "opacity-100"
      }`}
      style={{ willChange: "transform" }}
    >
      <div
        className={`relative flex flex-col items-center drop-shadow-[0_10px_16px_rgba(31,27,22,0.16)] ${
          celebrating ? "animate-bounce" : ""
        }`}
      >
        {/* Balão contextual ao pousar nos inputs ou celebrar (sempre alinhado para dentro da tela) */}
        {bubbleText && (
          <div
            className={`pointer-events-none absolute bottom-full mb-2 w-max max-w-[230px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold leading-snug text-[var(--ink-primary)] shadow-[var(--shadow-popover)] ${alignClass}`}
          >
            {bubbleText}
          </div>
        )}

        {/* Menu de ações com ponte contínua de hover (pb-2 sem vão!) e alinhamento seguro */}
        {controlsVisible && (
          <div
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            className={`absolute bottom-full pb-2 ${alignClass}`}
          >
            <div className="flex items-center gap-1.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-popover)]">
              <button
                type="button"
                onClick={handleOpenInventory}
                className="inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-transparent bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Sparkles aria-hidden={true} className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Inventário</span>
              </button>
              <button
                type="button"
                onClick={toggleResting}
                className="inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-transparent bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                {resting ? (
                  <>
                    <Sun aria-hidden={true} className="h-3.5 w-3.5 text-[var(--honey-ink)]" />
                    <span>Acordar</span>
                  </>
                ) : (
                  <>
                    <Moon aria-hidden={true} className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                    <span>Descansar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setMenuPinned((prev) => {
              const next = !prev;
              setMenuOpen(next);
              return next;
            });
          }}
          aria-expanded={controlsVisible}
          aria-label={
            resting
              ? "Opções do Ciro (descansando)"
              : "Opções do Ciro: Inventário ou Descansar"
          }
          className="rounded-2xl focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <CiroCharacter
            variant="full"
            size={resting ? 54 : 74}
            cosmetics={equipped}
            expression={celebrating ? "happy" : "calm"}
            isBlinking={isBlinking}
            motionRefs={{
              leftLegRef,
              rightLegRef,
              leftPupilRef,
              rightPupilRef,
            }}
          />
        </button>

        <div
          ref={shadowRef}
          aria-hidden="true"
          className="-mt-1 h-1.5 w-9 rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(31, 27, 22, 0.2) 0%, transparent 72%)",
          }}
        />
      </div>
    </div>
  );
}
