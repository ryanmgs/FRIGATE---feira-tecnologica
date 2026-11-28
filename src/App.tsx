
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { supabase } from "./lib/supabaseClient";

import Personalization from "./components/Personalization";
import FrigateLogo from "./components/FrigateLogo";
import LoadingScreen from "./components/LoadingScreen";

import type { Session } from "@supabase/supabase-js";

import "./App.css";

// ======================================
// 1. TIPOS
// ======================================

type Mode = "login" | "register";

type FeedbackType =
  | "success"
  | "error"
  | "info";

type IconName =
  | "mail"
  | "lock"
  | "user"
  | "eye"
  | "eye-off"
  | "arrow"
  | "shield";

function Icon({ name }: { name: IconName }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  return (
    <svg {...common}>
      {name === "mail" && (
        <>
          <rect
            x="3"
            y="5"
            width="18"
            height="14"
            rx="2"
          />
          <path d="m3 7 9 7 9-7" />
        </>
      )}

      {name === "lock" && (
        <>
          <rect
            x="4"
            y="10"
            width="16"
            height="11"
            rx="2"
          />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          <path d="M12 14v3" />
        </>
      )}

      {name === "user" && (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </>
      )}

      {name === "eye" && (
        <>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}

      {name === "eye-off" && (
        <>
          <path d="M3 3l18 18" />
          <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
          <path d="M9.9 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-3.1 3.8M6.2 6.2C3.4 8 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5-.9" />
        </>
      )}

      {name === "arrow" && (
        <>
          <path d="M5 12h14" />
          <path d="M12 5l7 7-7 7" />
        </>
      )}

      {name === "shield" && (
        <>
          <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
    </svg>
  );
}

// ======================================
// 2. COMPONENTE PRINCIPAL
// ======================================

function App() {

  // ======================================
  // 2.1 ESTADOS DE AUTENTICAÇÃO
  // ======================================

  const [mode, setMode] = useState<Mode>("login");

  const [showPassword, setShowPassword] =
    useState(false);

  const [session, setSession] =
    useState<Session | null>(null);

  const [checkingSession, setCheckingSession] =
    useState(true);

  const [isLoading, setIsLoading] =
    useState(false);

  // ======================================
  // 2.2 TELA DE CARREGAMENTO
  // ======================================

  const [showLoadingScreen, setShowLoadingScreen] =
    useState(true);

  // ======================================
  // 2.3 LOGIN GOOGLE
  // ======================================

  const [googleLoading, setGoogleLoading] =
    useState(false);

  // ======================================
  // 2.4 MENSAGENS
  // ======================================

  const [feedback, setFeedback] = useState("");

  const [feedbackType, setFeedbackType] =
    useState<FeedbackType>("info");

  // ======================================
  // 3. VERIFICAR SESSÃO
  // ======================================

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const {
          data,
          error,
        } = await supabase.auth.getSession();

        if (!active) return;

        if (error) {
          setFeedback(error.message);
          setFeedbackType("error");
        }

        setSession(data.session);
      } catch (error) {
        console.error(
          "FRIGATE: erro ao verificar sessão.",
          error
        );

        if (active) {
          setFeedback(
            "Não foi possível verificar sua sessão."
          );

          setFeedbackType("error");
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    void checkSession();

    // Observar alterações na autenticação.
    // Inclui o retorno do login com Google.

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (active) {
          setSession(newSession);
          setCheckingSession(false);
        }
      }
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // ======================================
  // 4. MENSAGENS DE FEEDBACK
  // ======================================

  function showMessage(
    message: string,
    type: FeedbackType = "info"
  ) {
    setFeedback(message);
    setFeedbackType(type);
  }

  // ======================================
  // 5. ALTERNAR LOGIN E CADASTRO
  // ======================================

  function changeMode(newMode: Mode) {
    setMode(newMode);

    setShowPassword(false);

    setFeedback("");
  }

  // ======================================
  // 6. LOGIN COM GOOGLE
  // ======================================

  async function handleGoogleSignIn() {
    if (googleLoading || isLoading) return;

    setGoogleLoading(true);

    setFeedback("");

    try {
      const {
        error,
      } = await supabase.auth.signInWithOAuth({
        provider: "google",

        options: {
          redirectTo: window.location.origin,

          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) {
        throw error;
      }

      // O Supabase inicia automaticamente
      // o redirecionamento no navegador.
    } catch (error) {
      console.error(
        "FRIGATE: erro no login com Google.",
        error
      );

      showMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível entrar com o Google.",
        "error"
      );

      setGoogleLoading(false);
    }
  }

  // ======================================
  // 7. CADASTRO E LOGIN COM EMAIL
  // ======================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const formData = new FormData(
      event.currentTarget
    );

    const email = String(
      formData.get("email") ?? ""
    ).trim();

    const password = String(
      formData.get("password") ?? ""
    );

    setIsLoading(true);

    setFeedback("");

    try {
      if (mode === "register") {

        // ------------------------------
        // CADASTRO
        // ------------------------------

        const username = String(
          formData.get("username") ?? ""
        ).trim();

        const {
          data,
          error,
        } = await supabase.auth.signUp({
          email,
          password,

          options: {
            data: {
              username,
            },

            emailRedirectTo: window.location.origin,
          },
        });

        if (error) {
          throw error;
        }

        if (data.session) {
          showMessage(
            "Conta criada com sucesso! Bem-vindo ao FRIGATE.",
            "success"
          );
        } else {
          showMessage(
            "Cadastro realizado! Confira seu email para confirmar sua conta antes de entrar.",
            "success"
          );
        }

      } else {

        // ------------------------------
        // LOGIN
        // ------------------------------

        const {
          error,
        } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          throw error;
        }

        showMessage(
          "Login realizado com sucesso!",
          "success"
        );
      }

    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Ocorreu um erro inesperado.";

      const normalizedError =
        errorMessage.toLowerCase();

      if (
        normalizedError.includes("invalid login") ||
        normalizedError.includes("invalid credentials")
      ) {
        showMessage(
          "Email ou senha incorretos. Verifique seus dados.",
          "error"
        );

      } else if (
        normalizedError.includes("email not confirmed")
      ) {
        showMessage(
          "Seu email ainda não foi confirmado. Confira sua caixa de entrada.",
          "error"
        );

      } else if (
        normalizedError.includes("already registered")
      ) {
        showMessage(
          "Este email já possui um cadastro. Tente entrar na sua conta.",
          "error"
        );

      } else {
        showMessage(
          errorMessage,
          "error"
        );
      }

    } finally {
      setIsLoading(false);
    }
  }

  // ======================================
  // 8. ENCERRAR SESSÃO
  // ======================================

  async function handleSignOut() {
    setIsLoading(true);

    try {
      const {
        error,
      } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }

      setFeedback("");

    } catch (error) {
      showMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível sair da conta.",
        "error"
      );

    } finally {
      setIsLoading(false);
    }
  }

  // ======================================
  // 9. TRANSIÇÃO DE CARREGAMENTO
  // ======================================

  if (showLoadingScreen) {
    return (
      <LoadingScreen
        ready={!checkingSession}
        onComplete={() => {
          setShowLoadingScreen(false);
        }}
      />
    );
  }

  // ======================================
  // 10. USUÁRIO CONECTADO
  // ======================================

  if (session) {
    return (
      <Personalization
        session={session}
        onSignOut={handleSignOut}
      />
    );
  }

  // ======================================
  // 11. TELA DE LOGIN E CADASTRO
  // ======================================

  return (
    <main className={`auth-page ${mode}`}>

      {/* ==================================
          PAINEL DE IDENTIDADE
      ================================== */}

      <section className="brand-panel">

        {/* LOGO */}

        <div className="brand-logo">
          <FrigateLogo
            className="auth-brand-image"
            alt=""
          />

          <span>FRIGATE</span>
        </div>

        {/* TEXTO DE APRESENTAÇÃO */}

        <div className="brand-message">

          <h2>
            Olá, eu sou
            <br />
            <span>FRIGATE</span>
          </h2>

          <p>
            Estou aqui para ajudar no que precisar.
          </p>

        </div>

        {/* ONDAS DO OCEANO */}

        <svg
          className="ocean-waves"
          viewBox="0 0 700 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 75 C110 20 145 130 260 90 S430 15 530 70 S640 105 700 60 L700 240 L0 240Z"
            fill="#164D69"
          />

          <path
            d="M0 105 C100 140 145 40 260 85 S430 130 530 90 S650 65 700 95 L700 240 L0 240Z"
            fill="#309CB7"
          />

          <path
            d="M0 140 C100 95 190 160 285 145 S420 115 510 135 S625 165 700 130 L700 240 L0 240Z"
            fill="#A4CAD2"
          />
        </svg>

        {/* RODAPÉ */}

        <div className="brand-footer">

          <FrigateLogo
            className="auth-brand-image"
            alt=""
          />

          <span>
            {mode === "login"
              ? "Tecnologia que conversa com você."
              : "Navegação inteligente para o seu dia."}
          </span>

        </div>

      </section>

      {/* ==================================
          PAINEL DE FORMULÁRIOS
      ================================== */}

      <section className="form-panel">

        {/* ALTERNAR LOGIN E CADASTRO */}

        <div className="top-switch">

          <span>
            {mode === "login"
              ? "Ainda não tem uma conta?"
              : "Já tem uma conta?"}
          </span>

          <button
            type="button"
            onClick={() =>
              changeMode(
                mode === "login"
                  ? "register"
                  : "login"
              )
            }
          >
            {mode === "login"
              ? "Criar conta"
              : "Entrar"}{" "}
            →
          </button>

        </div>

        <div className="form-content">

          {mode === "login" ? (

            // ==================================
            // TELA DE LOGIN
            // ==================================

            <>
              <div className="form-heading">

                <span className="eyebrow">
                  BEM-VINDO DE VOLTA AO FRIGATE
                </span>

                <h1>Vamos navegar?</h1>

                <p>
                  Entre na sua conta. Seus projetos estão
                  prontos para navegar.
                </p>

              </div>

              {/* LOGIN COM GOOGLE */}

              <button
                type="button"
                className="google-button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || isLoading}
              >

                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.1v5.1h6.6c3.9-3.6 6.1-8.8 6.1-14.9Z"
                  />

                  <path
                    fill="#34A853"
                    d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z"
                  />

                  <path
                    fill="#FBBC05"
                    d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z"
                  />

                  <path
                    fill="#EA4335"
                    d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z"
                  />
                </svg>

                <span>
                  {googleLoading
                    ? "Conectando com Google..."
                    : "Continuar com Google"}
                </span>

              </button>

              <div className="divider">
                <span>ou entre com e-mail</span>
              </div>

              {/* FORMULÁRIO DE LOGIN */}

              <form onSubmit={handleSubmit}>

                <div className="field-group">

                  <label htmlFor="login-email">
                    E-mail
                  </label>

                  <div className="input-wrapper">

                    <Icon name="mail" />

                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      placeholder="seuemail@exemplo.com"
                      autoComplete="email"
                      required
                    />

                  </div>
                </div>

                <div className="field-group">

                  <label htmlFor="login-password">
                    Senha
                  </label>

                  <div className="input-wrapper">

                    <Icon name="lock" />

                    <input
                      id="login-password"
                      name="password"
                      type={
                        showPassword
                          ? "text"
                          : "password"
                      }
                      placeholder="Digite sua senha"
                      autoComplete="current-password"
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() =>
                        setShowPassword(!showPassword)
                      }
                      aria-label={
                        showPassword
                          ? "Ocultar senha"
                          : "Mostrar senha"
                      }
                    >
                      <Icon
                        name={
                          showPassword
                            ? "eye-off"
                            : "eye"
                        }
                      />
                    </button>

                  </div>
                </div>

                {/* OPÇÕES */}

                <div className="form-options">

                  <label className="checkbox-label">

                    <input
                      type="checkbox"
                      defaultChecked
                    />

                    <span>
                      Manter conectado
                    </span>

                  </label>

                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      showMessage(
                        "A recuperação de senha será implementada em breve.",
                        "info"
                      )
                    }
                  >
                    Esqueci minha senha
                  </button>

                </div>

                {/* ENTRAR */}

                <button
                  type="submit"
                  className="primary-button"
                  disabled={isLoading}
                >
                  <span>
                    {isLoading
                      ? "Entrando..."
                      : "Entrar no FRIGATE"}
                  </span>

                  {!isLoading && (
                    <Icon name="arrow" />
                  )}
                </button>

              </form>

              {/* SEGURANÇA */}

              <div className="security-note">

                <Icon name="shield" />

                <span>
                  Seu espaço, protegido e só seu.
                </span>

              </div>
            </>

          ) : (

            // ==================================
            // TELA DE CADASTRO
            // ==================================

            <>
              <div className="form-heading">

                <span className="eyebrow">
                  UM NOVO COMEÇO
                </span>

                <h1>Olá, eu sou FRIGATE</h1>

                <p>
                  Crie sua conta e navegue com mais calma
                  no seu dia a dia.
                </p>

              </div>

              {/* FORMULÁRIO DE CADASTRO */}

              <form onSubmit={handleSubmit}>

                <div className="field-group">

                  <label htmlFor="register-username">
                    Como podemos chamar você?
                  </label>

                  <div className="input-wrapper">

                    <Icon name="user" />

                    <input
                      id="register-username"
                      name="username"
                      type="text"
                      placeholder="Seu nome de usuário"
                      autoComplete="username"
                      minLength={2}
                      required
                    />

                  </div>
                </div>

                <div className="field-group">

                  <label htmlFor="register-email">
                    E-mail
                  </label>

                  <div className="input-wrapper">

                    <Icon name="mail" />

                    <input
                      id="register-email"
                      name="email"
                      type="email"
                      placeholder="seuemail@exemplo.com"
                      autoComplete="email"
                      required
                    />

                  </div>
                </div>

                <div className="field-group">

                  <label htmlFor="register-password">
                    Crie uma senha
                  </label>

                  <div className="input-wrapper">

                    <Icon name="lock" />

                    <input
                      id="register-password"
                      name="password"
                      type={
                        showPassword
                          ? "text"
                          : "password"
                      }
                      placeholder="Mínimo de 8 caracteres"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() =>
                        setShowPassword(!showPassword)
                      }
                      aria-label={
                        showPassword
                          ? "Ocultar senha"
                          : "Mostrar senha"
                      }
                    >
                      <Icon
                        name={
                          showPassword
                            ? "eye-off"
                            : "eye"
                        }
                      />
                    </button>

                  </div>

                  <span className="password-hint">
                    ✓ Pelo menos 8 caracteres
                  </span>

                </div>

                {/* TERMOS */}

                <label className="terms-label">

                  <input
                    type="checkbox"
                    required
                  />

                  <span>
                    Li e aceito os{" "}
                    <strong>Termos de uso</strong> e a{" "}
                    <strong>Política de privacidade</strong>{" "}
                    do FRIGATE.
                  </span>

                </label>

                {/* CRIAR CONTA */}

                <button
                  type="submit"
                  className="primary-button register-button"
                  disabled={isLoading}
                >
                  <span>
                    {isLoading
                      ? "Criando conta..."
                      : "Criar minha conta"}
                  </span>

                  {!isLoading && (
                    <Icon name="arrow" />
                  )}
                </button>

              </form>

              <p className="register-caption">
                Sem complicação. É só começar!
              </p>

            </>
          )}

          {/* MENSAGENS */}

          {feedback && (
            <div
              className={`feedback-message ${feedbackType}`}
              role="status"
              aria-live="polite"
            >
              {feedback}
            </div>
          )}

        </div>

        {/* RODAPÉ */}

        {mode === "register" && (
          <footer className="page-footer">
            <span>© 2026 FRIGATE</span>
            <span>Privacidade</span>
            <span>Precisa de ajuda?</span>
          </footer>
        )}

      </section>

    </main>
  );
}

export default App;
