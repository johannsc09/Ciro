"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Eye, EyeOff, Moon, Sun } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { useTheme } from "@/context/ThemeContext";
import { CiroMark } from "@/components/CiroMark";

type AuthMode = "login" | "signup" | "reset";

export default function AuthPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const supabase = createBrowserSupabaseClient();

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setMessage(null);
  };

  if (!supabase) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] p-6 text-center text-[var(--ink-primary)]">
        <div className="max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-elevated)]">
          <div className="mx-auto mb-4 flex justify-center">
            <CiroMark size={56} />
          </div>
          <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)]">
            Modo Local Ativo
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            O armazenamento em nuvem ainda não foi configurado em{" "}
            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs text-[var(--accent)]">
              .env.local
            </code>
            , então o Ciro está funcionando com salvamento local automático
            sem precisar de login.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
          >
            <ArrowLeft aria-hidden={true} className="h-4 w-4" />
            <span>Voltar ao início</span>
          </Link>
        </div>
      </main>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (err) throw err;
        router.replace("/");
        router.refresh();
      } else if (mode === "signup") {
        const { error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { name: name.trim() || "Você" } },
        });
        if (err) throw err;
        setMessage(
          "Conta criada. Se a confirmação por e-mail estiver ativa, verifique sua caixa de entrada."
        );
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo: `${window.location.origin}/auth`,
          }
        );
        if (err) throw err;
        setMessage(
          "Enviamos um link de recuperação para o seu e-mail. Confira sua caixa de entrada."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro na autenticação");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-[100dvh] w-full flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)] md:flex-row">
      {/* Esquerda: Painel de acesso ancorado (42% / largura confortável fixa) */}
      <section
        aria-label="Acesso à conta do Ciro"
        className="flex min-h-[100dvh] w-full shrink-0 flex-col justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-7 sm:px-10 md:min-h-0 md:w-[440px] md:border-b-0 md:border-r lg:w-[480px]"
      >
        {/* Topo do painel: marca + tema */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CiroMark size={38} />
            <span className="font-editorial text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
              Ciro
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === "dark"
                ? "Mudar para modo claro suave"
                : "Mudar para modo escuro quente"
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            {theme === "dark" ? (
              <Sun aria-hidden={true} className="h-4 w-4" />
            ) : (
              <Moon aria-hidden={true} className="h-4 w-4" />
            )}
          </button>
        </header>

        {/* Centro: formulário limpo e direto */}
        <div className="mx-auto my-10 w-full max-w-sm">
          <div className="mb-7">
            <h1 className="font-editorial text-[clamp(1.75rem,3vw,2.2rem)] font-medium leading-tight tracking-tight text-[var(--ink-primary)]">
              {mode === "login"
                ? "Bem-vindo de volta"
                : mode === "signup"
                  ? "Crie seu espaço"
                  : "Recuperar acesso"}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
              {mode === "login"
                ? "Acesse sua rotina, suas finanças e seus mapas."
                : mode === "signup"
                  ? "Organize seu dia inteiro em um lugar calmo."
                  : "Informe seu e-mail para receber o link de redefinição."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
                >
                  Como o Ciro deve te chamar
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-semibold text-[var(--ink-secondary)]"
              >
                E-mail
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {mode !== "reset" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Senha
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="text-xs font-medium text-[var(--ink-muted)] transition hover:text-[var(--accent)] hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo de 6 caracteres"
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2.5 pl-3.5 pr-11 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword ? "Ocultar senha" : "Mostrar senha"
                    }
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden={true} className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden={true} className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--clay-ink)]"
              >
                {error}
              </div>
            )}
            {message && (
              <div
                role="status"
                className="rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--sage-ink)]"
              >
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[46px] w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {loading
                ? "Aguarde..."
                : mode === "login"
                  ? "Entrar"
                  : mode === "signup"
                    ? "Criar conta"
                    : "Enviar link de recuperação"}
            </button>
          </form>
        </div>

        {/* Rodapé do painel: alternância de modo */}
        <footer className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--ink-secondary)]">
          {mode === "login" ? (
            <>
              <span>Ainda não tem conta?</span>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className="min-h-[36px] font-semibold text-[var(--accent)] hover:underline"
              >
                Criar agora
              </button>
            </>
          ) : (
            <>
              <span>
                {mode === "reset" ? "Lembrou da senha?" : "Já possui conta?"}
              </span>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="min-h-[36px] font-semibold text-[var(--accent)] hover:underline"
              >
                Voltar para entrar
              </button>
            </>
          )}
        </footer>
      </section>

      {/* Direita: Mesa visual do Ciro com mapa pontilhado vivo de Resoluções */}
      <aside
        aria-label="Visão do espaço pessoal Ciro"
        style={{
          backgroundImage:
            "radial-gradient(var(--dot-grid) 1.25px, transparent 1.25px)",
          backgroundSize: "24px 24px",
        }}
        className="relative hidden flex-1 flex-col justify-between overflow-hidden bg-[var(--bg-canvas)] p-10 md:flex lg:p-14"
      >
        <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
          <span>Assistente pessoal · Texto, foto e voz</span>
          <span>Finanças · Resoluções · Rotina</span>
        </div>

        {/* Composição orgânica de mapa livre (sem bento rígido nem gradientes genéricos) */}
        <div className="mx-auto my-auto w-full max-w-lg py-6">
          <div className="flex items-center justify-between gap-6">
            {/* Balão de Meta Principal */}
            <div className="w-64 rounded-2xl border-2 border-[var(--accent)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-elevated)]">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                  Meta Principal
                </span>
                <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
                  75%
                </span>
              </div>
              <p className="mt-2.5 font-editorial text-lg font-medium leading-snug text-[var(--ink-primary)]">
                Organizar meu ano com clareza
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div className="h-full w-3/4 rounded-full bg-[var(--accent)]" />
              </div>
            </div>

            {/* Selo circular ilustrado do Ciro */}
            <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]">
              <CiroMark size={68} decorative={true} />
            </div>
          </div>

          {/* Curvas orgânicas conectando os balões */}
          <svg
            aria-hidden="true"
            viewBox="0 0 460 56"
            fill="none"
            className="my-1 h-12 w-full text-[var(--ink-muted)]"
          >
            <path
              d="M115 2 C 115 32, 95 26, 95 54"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="2"
            />
            <path
              d="M148 2 C 148 34, 330 16, 330 54"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeDasharray="5 5"
            />
            <circle cx="95" cy="52" r="3.5" fill="currentColor" fillOpacity="0.55" />
            <circle cx="330" cy="52" r="3.5" fill="currentColor" fillOpacity="0.55" />
          </svg>

          {/* Sub-balões deslocados organicamente (assimétricos) */}
          <div className="grid grid-cols-12 items-start gap-4">
            <div className="col-span-6 rounded-2xl border border-[var(--sage-border)] bg-[var(--sage-bg)] p-4 text-[var(--sage-ink)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide opacity-85">
                  Finanças
                </span>
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[var(--sage-ink)] text-[var(--bg-surface)]">
                  <Check aria-hidden={true} className="h-3 w-3" />
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold">Contas e reservas em dia</p>
              <p className="mt-0.5 text-xs opacity-85">
                Entradas, saídas e metas num só lugar.
              </p>
            </div>

            <div className="col-span-6 mt-5 rounded-2xl border border-[var(--mist-border)] bg-[var(--mist-bg)] p-4 text-[var(--mist-ink)]">
              <span className="text-[11px] font-semibold uppercase tracking-wide opacity-85">
                Rotina
              </span>
              <p className="mt-2 text-sm font-semibold">Hábitos, dieta e lembretes</p>
              <p className="mt-0.5 text-xs opacity-85">
                Registre falando ou mandando foto.
              </p>
            </div>
          </div>

          {/* Balão de fala leve na base */}
          <div className="mt-5 ml-auto max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
            <span className="font-semibold text-[var(--ink-primary)]">
              &ldquo;Gastei 35 no almoço e me lembre da revisão às 16h&rdquo;
            </span>
            <span className="mt-1 block text-[11px] text-[var(--ink-muted)]">
              O Ciro interpreta tudo de uma vez e organiza para você.
            </span>
          </div>
        </div>

        <p className="font-editorial text-sm italic text-[var(--ink-secondary)]">
          Um passo de cada vez, tudo no mesmo mapa.
        </p>
      </aside>
    </main>
  );
}
