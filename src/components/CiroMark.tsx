"use client";

import React from "react";
import Image from "next/image";
import { useTheme } from "@/context/ThemeContext";

export function CiroMark({
  size = 36,
  className = "",
  decorative = false,
}: {
  size?: number;
  className?: string;
  decorative?: boolean;
}) {
  const { theme } = useTheme();
  const src = theme === "dark" ? "/ciro-icon-dark.png" : "/ciro-icon.png";

  return (
    <Image
      src={src}
      alt={decorative ? "" : "Ciro"}
      aria-hidden={decorative || undefined}
      width={size}
      height={size}
      priority
      unoptimized
      className={`ciro-mark shrink-0 select-none object-contain ${className}`}
    />
  );
}
