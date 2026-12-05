"use client";

import React from "react";
import { useTheme } from "@/context/ThemeContext";
import type { EquippedCosmetics } from "@/types/domain";

// Paleta fixa dos cosméticos: mantém as mesmas cores no modo claro e no modo escuro
const COSMETIC_PALETTE = {
  terracotta: "#BD4C24",
  terracottaLight: "#F2CCB6",
  terracottaDeep: "#8E3316",
  strawHat: "#E6C789",
  laurelFill: "#9FD1B0",
  laurelStroke: "#23643D",
  goldRim: "#D4A12A",
  amberLens: "rgba(214, 137, 42, 0.36)",
  chainGold: "#D4844C",
  mugBody: "#F0D7A7",
  mugSteam: "#A89885",
  starWarm: "#D96A38",
  leafFill: "#8DC49E",
  leafStroke: "#23643D",
  headphonePad: "#3A322B",
  outlineCosmetic: "#1F1B16",
  capeFill: "#A33E1E",
  capeInner: "#D98A5F",
} as const;

export interface CiroCharacterMotionRefs {
  leftLegRef?: React.Ref<SVGGElement>;
  rightLegRef?: React.Ref<SVGGElement>;
  leftPupilRef?: React.Ref<SVGCircleElement>;
  rightPupilRef?: React.Ref<SVGCircleElement>;
}

interface CiroCharacterProps {
  variant: "bust" | "full";
  size?: number;
  cosmetics?: EquippedCosmetics | null;
  expression?: "calm" | "happy";
  isBlinking?: boolean;
  className?: string;
  motionRefs?: CiroCharacterMotionRefs;
}

function ExactLogoHair({ stroke }: { stroke: string }) {
  return (
    <g
      stroke={stroke}
      strokeWidth={2.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {/* Traço principal do topete subindo para a direita */}
      <path d="M 43.5 34.5 C 44.5 23, 53 19.5, 62 21.5 C 68.5 23, 72.5 20.5, 72.2 15.5" />
      {/* Mecha paralela interna */}
      <path
        d="M 65.5 25.2 C 71.5 26.2, 76.2 22.8, 75.5 16.8"
        strokeWidth={2.5}
      />
      {/* Curva direita voltando em onda suave sobre a testa */}
      <path d="M 79.5 19 C 86.2 23, 85.2 33, 76.2 36.2 C 67.2 39.2, 62.5 33.2, 56.5 31.2 C 53 30.2, 51 31.5, 50.2 33.5" />
    </g>
  );
}

function TopCosmeticsLayer({
  cosmetics,
  inkStroke,
}: {
  cosmetics: EquippedCosmetics;
  inkStroke: string;
}) {
  return (
    <>
      {/* Detalhe / Aura */}
      {cosmetics.aura === "hand_stars" && (
        <g
          stroke={COSMETIC_PALETTE.starWarm}
          strokeWidth={2.1}
          strokeLinecap="round"
          fill="none"
        >
          <path d="M 18 28 L 18 36 M 14 32 L 22 32" />
          <path d="M 101 23 L 101 32 M 96.5 27.5 L 105.5 27.5" />
          <circle cx="104" cy="45" r="1.9" fill={COSMETIC_PALETTE.starWarm} />
        </g>
      )}

      {cosmetics.aura === "botanical_leaves" && (
        <g
          stroke={COSMETIC_PALETTE.leafStroke}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={COSMETIC_PALETTE.leafFill}
        >
          <path d="M 15 36 C 14 29, 21 25, 25 27 C 25 33, 20 37, 15 36 Z" />
          <path d="M 103 31 C 106 24, 99 20, 94 23 C 94 29, 98 33, 103 31 Z" />
          <path d="M 100 44 C 105 40, 107 45, 103 49 C 99 49, 98 46, 100 44 Z" />
        </g>
      )}

      {cosmetics.aura === "focus_halo" && (
        <ellipse
          cx="60"
          cy="11"
          rx="23"
          ry="4.2"
          fill="none"
          stroke={COSMETIC_PALETTE.goldRim}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      )}

      {/* Cordinha editorial nos óculos */}
      {cosmetics.eyewear === "scholar_chain" && (
        <g
          fill="none"
          stroke={COSMETIC_PALETTE.chainGold}
          strokeWidth={1.9}
          strokeDasharray="2.5 2.5"
          strokeLinecap="round"
        >
          <path d="M 33 58 Q 29 76 37 89" />
          <path d="M 91 59 Q 94 77 85 89" />
        </g>
      )}

      {/* Cabeça */}
      {cosmetics.head === "beret" && (
        <g
          stroke={COSMETIC_PALETTE.outlineCosmetic}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M 33 34 C 31 19, 57 13, 79 20 C 89 23, 92 30, 82 34 C 67 31, 46 30, 33 34 Z"
            fill={COSMETIC_PALETTE.terracotta}
          />
          <path
            d="M 59 16 C 60 11, 65 10, 67 12"
            fill="none"
            stroke={inkStroke}
            strokeWidth={2.2}
          />
        </g>
      )}

      {cosmetics.head === "headphones" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M 27 57 C 24 21, 91 20, 90 56"
            fill="none"
            stroke={COSMETIC_PALETTE.terracotta}
            strokeWidth={3.6}
          />
          <rect
            x="19.5"
            y="49"
            width="9"
            height="19"
            rx="4.5"
            fill={COSMETIC_PALETTE.terracotta}
            stroke={COSMETIC_PALETTE.outlineCosmetic}
            strokeWidth={2.1}
          />
          <rect
            x="88"
            y="48.5"
            width="9"
            height="19"
            rx="4.5"
            fill={COSMETIC_PALETTE.terracotta}
            stroke={COSMETIC_PALETTE.outlineCosmetic}
            strokeWidth={2.1}
          />
          <line
            x1="27.5"
            y1="53"
            x2="27.5"
            y2="64"
            stroke={COSMETIC_PALETTE.headphonePad}
            strokeWidth={2.2}
          />
          <line
            x1="89"
            y1="52.5"
            x2="89"
            y2="63.5"
            stroke={COSMETIC_PALETTE.headphonePad}
            strokeWidth={2.2}
          />
        </g>
      )}

      {cosmetics.head === "explorer_hat" && (
        <g
          stroke={COSMETIC_PALETTE.outlineCosmetic}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M 21 34 Q 59 27 96 35 Q 59 39 21 34 Z"
            fill={COSMETIC_PALETTE.strawHat}
          />
          <path
            d="M 38 32 C 40 17, 49 15, 59 17 C 70 15, 77 19, 79 32"
            fill={COSMETIC_PALETTE.strawHat}
          />
          <path
            d="M 39 28.5 Q 59 25.5 78 28.5"
            fill="none"
            stroke={COSMETIC_PALETTE.terracotta}
            strokeWidth={3.3}
          />
        </g>
      )}

      {cosmetics.head === "laurel" && (
        <g
          stroke={COSMETIC_PALETTE.laurelStroke}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={COSMETIC_PALETTE.laurelFill}
        >
          <ellipse
            cx="40"
            cy="24"
            rx="5.5"
            ry="2.7"
            transform="rotate(-24 40 24)"
          />
          <ellipse
            cx="50"
            cy="19.5"
            rx="5.5"
            ry="2.7"
            transform="rotate(-10 50 19.5)"
          />
          <ellipse
            cx="78"
            cy="24"
            rx="5.5"
            ry="2.7"
            transform="rotate(24 78 24)"
          />
          <ellipse
            cx="68"
            cy="19.5"
            rx="5.5"
            ry="2.7"
            transform="rotate(10 68 19.5)"
          />
        </g>
      )}

      {cosmetics.head === "beanie" && (
        <g
          stroke={COSMETIC_PALETTE.outlineCosmetic}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M 35 34 C 37 15, 81 15, 83 34 Z"
            fill={COSMETIC_PALETTE.terracotta}
          />
          <rect
            x="33"
            y="29"
            width="52"
            height="7.8"
            rx="3.9"
            fill={COSMETIC_PALETTE.terracottaLight}
          />
          <circle
            cx="59"
            cy="13.5"
            r="4.3"
            fill={COSMETIC_PALETTE.terracottaLight}
          />
        </g>
      )}
    </>
  );
}

function BodyAccessoryBackLayer({
  cosmetics,
}: {
  cosmetics: EquippedCosmetics;
}) {
  if (cosmetics.accessory !== "cape") return null;
  return (
    <g
      stroke={COSMETIC_PALETTE.outlineCosmetic}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M 32 74 C 19 85, 16 104, 24 114 C 38 112, 82 112, 96 114 C 104 103, 100 84, 88 74 Z"
        fill={COSMETIC_PALETTE.capeFill}
      />
    </g>
  );
}

function BodyAccessoryFrontLayer({
  cosmetics,
}: {
  cosmetics: EquippedCosmetics;
}) {
  if (cosmetics.accessory === "terracotta_scarf") {
    return (
      <g
        stroke={COSMETIC_PALETTE.outlineCosmetic}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M 31 76 Q 59 84 88 76 Q 89 85 84 87 Q 59 94 34 86 Q 30 83 31 76 Z"
          fill={COSMETIC_PALETTE.terracotta}
        />
        <path
          d="M 69 83 L 76 101 L 65 103 L 61 86 Z"
          fill={COSMETIC_PALETTE.terracotta}
        />
      </g>
    );
  }

  if (cosmetics.accessory === "bow_tie") {
    return (
      <g
        stroke={COSMETIC_PALETTE.outlineCosmetic}
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M 59 78 L 46 72 L 46 84 Z"
          fill={COSMETIC_PALETTE.terracotta}
        />
        <path
          d="M 59 78 L 72 72 L 72 84 Z"
          fill={COSMETIC_PALETTE.terracotta}
        />
        <circle cx="59" cy="78" r="3.5" fill={COSMETIC_PALETTE.strawHat} />
      </g>
    );
  }

  if (cosmetics.accessory === "coffee_mug") {
    return (
      <g
        stroke={COSMETIC_PALETTE.outlineCosmetic}
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M 88 86 L 104 86 L 102 103 C 102 106, 90 106, 90 103 Z"
          fill={COSMETIC_PALETTE.mugBody}
        />
        <path
          d="M 103 90 C 109 90, 109 99, 103 99"
          fill="none"
          stroke={COSMETIC_PALETTE.outlineCosmetic}
        />
        <path
          d="M 93 81 Q 91 77 94 74"
          fill="none"
          stroke={COSMETIC_PALETTE.mugSteam}
          strokeWidth={1.8}
        />
        <path
          d="M 99 81 Q 97 77 100 73"
          fill="none"
          stroke={COSMETIC_PALETTE.mugSteam}
          strokeWidth={1.8}
        />
      </g>
    );
  }

  if (cosmetics.accessory === "cape") {
    return (
      <g
        stroke={COSMETIC_PALETTE.outlineCosmetic}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M 33 76 Q 59 83 87 76"
          fill="none"
          stroke={COSMETIC_PALETTE.capeInner}
          strokeWidth={3.2}
        />
        <circle cx="59" cy="79.5" r="3.5" fill={COSMETIC_PALETTE.goldRim} />
      </g>
    );
  }

  return null;
}

export function CiroCharacter({
  variant,
  size = 56,
  cosmetics,
  expression = "calm",
  isBlinking = false,
  className = "",
  motionRefs,
}: CiroCharacterProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const bodyFill = isDark ? "#221F1B" : "#FBF8F2";
  const inkStroke = isDark ? "#EFE9DF" : "#1F1B16";
  const cheekFill = isDark
    ? "rgba(229, 154, 108, 0.28)"
    : "rgba(189, 76, 36, 0.22)";

  const eq: EquippedCosmetics = cosmetics ?? {};
  const rimColor =
    eq.eyewear === "gold_rim" ? COSMETIC_PALETTE.goldRim : inkStroke;
  const lensFill =
    eq.eyewear === "retro_shades" ? COSMETIC_PALETTE.amberLens : "none";

  // MEIO-CORPO: fiel à logo oficial (ciro-icon.png), apenas acessórios superiores, olhar sempre fixo
  if (variant === "bust") {
    const mouthPath =
      expression === "happy"
        ? "M 49 69 Q 57 75 65 69"
        : "M 49 71 Q 57 69 65 68.5";

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`shrink-0 select-none ${className}`}
      >
        <circle
          cx="60"
          cy="60"
          r="51"
          fill={bodyFill}
          stroke={inkStroke}
          strokeWidth={3.2}
        />
        <path
          d="M 27 21 C 50 6, 88 10, 105 38 C 118 60, 109 94, 83 107 C 56 120, 20 107, 11 78 C 4 54, 13 31, 32 18"
          stroke={inkStroke}
          strokeWidth={2.1}
          strokeLinecap="round"
          opacity={0.82}
        />

        {/* Contorno do meio-corpo aberto parando suavemente dentro do círculo */}
        <path
          d="M 26 90 C 28 74, 31 56, 36 44 C 38.5 38, 41 35, 44 33"
          stroke={inkStroke}
          strokeWidth={3.2}
          strokeLinecap="round"
        />
        <path
          d="M 79 34 C 87 42, 91 58, 92 77 L 93 88"
          stroke={inkStroke}
          strokeWidth={3.2}
          strokeLinecap="round"
        />

        <ExactLogoHair stroke={inkStroke} />

        {/* Olhos calmos fixos */}
        <line
          x1="42"
          y1="50"
          x2="50"
          y2="49.5"
          stroke={inkStroke}
          strokeWidth={2.3}
          strokeLinecap="round"
        />
        <circle cx="46.5" cy="56" r="3.1" fill={inkStroke} />
        <line
          x1="70"
          y1="49"
          x2="81"
          y2="48.5"
          stroke={inkStroke}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        <circle cx="75.5" cy="56" r="3.4" fill={inkStroke} />

        <path
          d={mouthPath}
          stroke={inkStroke}
          strokeWidth={2.6}
          strokeLinecap="round"
        />

        {/* Óculos assimétricos */}
        <g
          stroke={rimColor}
          strokeWidth={3.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M 36 53 L 28 56 L 26 62" fill="none" />
          <circle cx="46.5" cy="55.5" r="10.8" fill={lensFill} />
          <path d="M 57 54 Q 60 52 62.5 54" fill="none" />
          <circle cx="76.5" cy="56" r="15.8" fill={lensFill} />
        </g>

        <TopCosmeticsLayer cosmetics={eq} inkStroke={inkStroke} />
      </svg>
    );
  }

  // CORPO COMPLETO: exclusivo para o Inventário e para o Ciro Flutuante (com pernas articuladas)
  const mouthPath =
    expression === "happy"
      ? "M 50 66.5 Q 57.5 73 65 66.5"
      : "M 51 67.5 Q 58 67.2 64.5 67.5";

  return (
    <svg
      width={size}
      height={Math.round(size * 1.13)}
      viewBox="0 0 120 136"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
    >
      <BodyAccessoryBackLayer cosmetics={eq} />

      {/* Perna esquerda articulada no quadril (47, 108) */}
      <g ref={motionRefs?.leftLegRef}>
        <path
          d="M 44 105 L 44 118 C 44 120, 41.5 121, 38.5 121.5 C 37.5 124, 45 125, 50.5 123 C 51.5 120, 51 113, 51.5 106 Z"
          fill={bodyFill}
          stroke={inkStroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Perna direita articulada no quadril (69, 108) */}
      <g ref={motionRefs?.rightLegRef}>
        <path
          d="M 65.5 106 C 66 113, 65.5 120, 66.5 123 C 73 124.5, 80.5 123.5, 79.5 121 C 76.5 120.5, 73 119.5, 73 117.5 L 73 105 Z"
          fill={bodyFill}
          stroke={inkStroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Preenchimento do corpo */}
      <path
        d="M 44 33 C 38 38, 35 48, 33 60 C 31 70, 29 78, 29 88 C 29 101, 38 111, 58 112 C 78 112, 89 103, 89 85 C 89 72, 88 45, 79 34 C 74 37, 67 38, 61 35 C 55 32, 48 31, 44 33 Z"
        fill={bodyFill}
      />
      {/* Contorno externo com encaixe suave nos quadris */}
      <path
        d="M 44 33 C 38 38, 35 48, 33 60 C 31 70, 29 78, 29 88 C 29 99, 35 107, 44 109.5"
        stroke={inkStroke}
        strokeWidth={2.9}
        strokeLinecap="round"
      />
      <path
        d="M 51.5 111.5 C 55.5 112.2, 61.5 112.2, 65.5 111.5"
        stroke={inkStroke}
        strokeWidth={2.9}
        strokeLinecap="round"
      />
      <path
        d="M 73 109.5 C 82 106.5, 89 98, 89 85 C 89 72, 88 45, 79 34"
        stroke={inkStroke}
        strokeWidth={2.9}
        strokeLinecap="round"
      />

      <ExactLogoHair stroke={inkStroke} />

      {expression === "happy" && (
        <>
          <ellipse cx="38" cy="64" rx="4.2" ry="2.2" fill={cheekFill} />
          <ellipse cx="80" cy="65" rx="4.5" ry="2.3" fill={cheekFill} />
        </>
      )}

      {/* Olhos (somente o CiroCompanion anima leftPupilRef / rightPupilRef) */}
      {isBlinking ? (
        <>
          <path
            d="M 41 55 Q 45 57.5 49 55"
            fill="none"
            stroke={inkStroke}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <path
            d="M 70 55 Q 76 58 82 55"
            fill="none"
            stroke={inkStroke}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <line
            x1="41.5"
            y1="50.5"
            x2="49.5"
            y2="50.5"
            stroke={inkStroke}
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          <circle
            ref={motionRefs?.leftPupilRef}
            cx="45.5"
            cy="55.5"
            r="2.7"
            fill={inkStroke}
          />
          <line
            x1="69.5"
            y1="50.2"
            x2="80.5"
            y2="50.2"
            stroke={inkStroke}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          <circle
            ref={motionRefs?.rightPupilRef}
            cx="75.2"
            cy="55.6"
            r="3.1"
            fill={inkStroke}
          />
        </>
      )}

      <path
        d={mouthPath}
        stroke={inkStroke}
        strokeWidth={2.4}
        strokeLinecap="round"
      />

      {/* Óculos assimétricos */}
      <g
        stroke={rimColor}
        strokeWidth={2.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M 35 52 L 29 54 L 27 59" fill="none" />
        <circle cx="45.5" cy="54.5" r="10.2" fill={lensFill} />
        <path d="M 55.6 53.5 Q 58.2 51.8 60.8 53.5" fill="none" />
        <circle cx="75.8" cy="55.2" r="15.2" fill={lensFill} />
      </g>

      <TopCosmeticsLayer cosmetics={eq} inkStroke={inkStroke} />
      <BodyAccessoryFrontLayer cosmetics={eq} />
    </svg>
  );
}
