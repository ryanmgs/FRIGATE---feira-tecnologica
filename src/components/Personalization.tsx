
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "../lib/supabaseClient";
import ChatHome from "./ChatHome";
import FrigateLogo from "./FrigateLogo";
import LoadingScreen from "./LoadingScreen";

// ==========================================
// 1. TIPOS
// ==========================================

type Personality =
  | "Equilibrado"
  | "Descontraído"
  | "Formal"
  | "Divertido"
  | "Objetivo"
  | "Professor";

type Theme = "light" | "dark";

type CachedProfile = {
  username: string;
  assistant_name: string;
  personality: Personality;
  specialties: string[];
  allowed_apps: string[];
  theme: Theme;
  setup_completed: boolean;
};

type PersonalizationProps = {
  session: Session;
  onSignOut: () => Promise<void>;
};

// ==========================================
// 2. CONFIGURAÇÕES
// ==========================================

const LOCAL_TOKEN_KEY = "frigate_local_token";

const LOCAL_SERVER_URL = "http://127.0.0.1:3001";

const PERSONALITIES: Personality[] = [
  "Equilibrado",
  "Descontraído",
  "Formal",
  "Divertido",
  "Objetivo",
  "Professor",
];

const PERSONALITY_DESCRIPTIONS: Record<
  Personality,
  string
> = {
  Equilibrado:
    "Natural, amigável e prestativo. Equilibra descontração e seriedade.",

  Descontraído:
    "Informal, próximo e comunicativo. Usa expressões naturais e conversa de maneira leve.",

  Formal:
    "Sério, educado e profissional. Utiliza linguagem formal e respostas bem estruturadas.",

  Divertido:
    "Animado e bem-humorado. Faz piadas oportunas e utiliza brincadeiras de maneira natural.",

  Objetivo:
    "Direto e prático. Prioriza respostas curtas, claras e sem enrolação.",

  Professor:
    "Paciente e didático. Ensina passo a passo e utiliza exemplos para facilitar o aprendizado.",
};

const SPECIALTIES = [
  "Programação",
  "Estudos",
  "Tecnologia",
  "Música",
  "Organização",
  "Criatividade",
  "Jogos",
  "Escrita",
];

const APPLICATIONS = [
  "Spotify",
  "Email",
  "Bloco de Notas",
  "Canva",
];

// ==========================================
// 3. FUNÇÕES AUXILIARES
// ==========================================

function getProfileCacheKey(userId: string) {
  return `frigate_profile_${userId}`;
}

function isPersonality(
  value: unknown
): value is Personality {
  return (
    typeof value === "string" &&
    PERSONALITIES.includes(value as Personality)
  );
}

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

function getDefaultUsername(session: Session): string {
  const metadata = session.user.user_metadata ?? {};

  const possibleName =
    metadata.username ??
    metadata.full_name ??
    metadata.name;

  if (
    typeof possibleName === "string" &&
    possibleName.trim()
  ) {
    return possibleName.trim();
  }

  return (
    session.user.email?.split("@")[0] ||
    "Navegante"
  );
}

function getDefaultProfile(
  session: Session
): CachedProfile {
  return {
    username: getDefaultUsername(session),
    assistant_name: "FRIGATE",
    personality: "Equilibrado",
    specialties: [],
    allowed_apps: [],
    theme: "light",
    setup_completed: false,
  };
}

// ==========================================
// 4. CACHE LOCAL
// ==========================================

function readProfileCache(
  userId: string
): CachedProfile | null {
  try {
    const raw = localStorage.getItem(
      getProfileCacheKey(userId)
    );

    if (!raw) return null;

    const parsed = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed !== "object"
    ) {
      return null;
    }

    return {
      username:
        typeof parsed.username === "string"
          ? parsed.username
          : "Navegante",

      assistant_name:
        typeof parsed.assistant_name === "string"
          ? parsed.assistant_name
          : "FRIGATE",

      personality: isPersonality(parsed.personality)
        ? parsed.personality
        : "Equilibrado",

      specialties: Array.isArray(parsed.specialties)
        ? parsed.specialties.filter(
            (item: unknown): item is string =>
              typeof item === "string"
          )
        : [],

      allowed_apps: Array.isArray(parsed.allowed_apps)
        ? parsed.allowed_apps.filter(
            (item: unknown): item is string =>
              typeof item === "string"
          )
        : [],

      theme: isTheme(parsed.theme)
        ? parsed.theme
        : "light",

      setup_completed:
        parsed.setup_completed === true,
    };
  } catch (error) {
    console.warn(
      "FRIGATE: não foi possível carregar o perfil local.",
      error
    );

    return null;
  }
}

function saveProfileCache(
  userId: string,
  profile: CachedProfile
) {
  try {
    localStorage.setItem(
      getProfileCacheKey(userId),
      JSON.stringify(profile)
    );

    return true;
  } catch (error) {
    console.warn(
      "FRIGATE: não foi possível salvar o perfil local.",
      error
    );

    return false;
  }
}

// ==========================================
// 5. COMPONENTE
// ==========================================

function Personalization({
  session,
  onSignOut,
}: PersonalizationProps) {

  // ==========================================
  // 5.1 ESTADOS DO PERFIL
  // ==========================================

  const [username, setUsername] = useState(
    () => getDefaultUsername(session)
  );

  const [assistantName, setAssistantName] = useState(
    "FRIGATE"
  );

  const [personality, setPersonality] =
    useState<Personality>("Equilibrado");

  const [specialties, setSpecialties] =
    useState<string[]>([]);

  const [allowedApps, setAllowedApps] =
    useState<string[]>([]);

  const [theme, setTheme] = useState<Theme>("light");

  // ==========================================
  // 5.2 ESTADOS DE CONTROLE
  // ==========================================

  const [completed, setCompleted] = useState(false);

  const [loadingProfile, setLoadingProfile] =
    useState(true);

  const [saving, setSaving] = useState(false);

  const [message, setMessage] = useState("");

  const [messageType, setMessageType] = useState<
    "success" | "error" | "warning" | ""
  >("");

  // ==========================================
  // 5.3 NOVA TELA DE CARREGAMENTO
  // ==========================================

  const [showLoadingScreen, setShowLoadingScreen] =
    useState(true);

  // ==========================================
  // 6. APLICAR PERFIL
  // ==========================================

  function applyProfile(profile: CachedProfile) {
    setUsername(profile.username);

    setAssistantName(profile.assistant_name);

    setPersonality(profile.personality);

    setSpecialties(profile.specialties);

    setAllowedApps(profile.allowed_apps);

    setTheme(profile.theme);

    setCompleted(profile.setup_completed);
  }

  // ==========================================
  // 7. CARREGAR PERFIL
  // ==========================================

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setLoadingProfile(true);

      const userId = session.user.id;

      const cached = readProfileCache(userId);

      // --------------------------------------
      // CARREGAR PRIMEIRO O CACHE LOCAL
      // --------------------------------------

      if (cached) {
        if (cancelled) return;

        applyProfile(cached);
      }

      // --------------------------------------
      // BUSCAR PERFIL NO SUPABASE
      // --------------------------------------

      try {
        const { data, error } = await supabase
          .from("profiles")
          .select(
            "username, assistant_name, personality, specialties, allowed_apps, theme, setup_completed"
          )
          .eq("user_id", userId)
          .maybeSingle();

        if (error) {
          throw error;
        }

        if (cancelled) return;

        if (data) {
          const remoteProfile: CachedProfile = {
            username:
              typeof data.username === "string" &&
              data.username.trim()
                ? data.username.trim()
                : getDefaultUsername(session),

            assistant_name:
              typeof data.assistant_name === "string" &&
              data.assistant_name.trim()
                ? data.assistant_name.trim()
                : "FRIGATE",

            personality: isPersonality(data.personality)
              ? data.personality
              : "Equilibrado",

            specialties: Array.isArray(data.specialties)
              ? data.specialties.filter(
                  (item: unknown): item is string =>
                    typeof item === "string"
                )
              : [],

            allowed_apps: Array.isArray(data.allowed_apps)
              ? data.allowed_apps.filter(
                  (item: unknown): item is string =>
                    typeof item === "string"
                )
              : [],

            theme: isTheme(data.theme)
              ? data.theme
              : "light",

            setup_completed:
              data.setup_completed === true,
          };

          applyProfile(remoteProfile);

          saveProfileCache(
            userId,
            remoteProfile
          );
        } else if (!cached) {
          applyProfile(
            getDefaultProfile(session)
          );
        }
      } catch (error) {
        console.warn(
          "FRIGATE: não foi possível carregar o perfil na nuvem.",
          error
        );

        if (!cancelled && !cached) {
          applyProfile(
            getDefaultProfile(session)
          );

          setMessage(
            "Não foi possível consultar as configurações na nuvem. Você pode continuar utilizando as configurações deste dispositivo."
          );

          setMessageType("warning");
        }
      } finally {
        if (!cancelled) {
          setLoadingProfile(false);
        }
      }
    }

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [session.user.id]);

  // ==========================================
  // 8. ALTERNAR ESPECIALIDADES
  // ==========================================

  function toggleSpecialty(item: string) {
    setSpecialties((current) => {
      if (current.includes(item)) {
        return current.filter(
          (specialty) => specialty !== item
        );
      }

      return [...current, item];
    });
  }

  // ==========================================
  // 9. ALTERNAR APLICATIVOS
  // ==========================================

  function toggleApplication(item: string) {
    setAllowedApps((current) => {
      if (current.includes(item)) {
        return current.filter(
          (application) => application !== item
        );
      }

      return [...current, item];
    });
  }

  // ==========================================
  // 10. PREPARAR SESSÃO OFFLINE
  // ==========================================

  async function prepareOfflineSession(): Promise<boolean> {
    try {
      const response = await fetch(
        `${LOCAL_SERVER_URL}/api/session/bootstrap`,
        {
          method: "POST",

          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Não foi possível preparar a sessão offline."
        );
      }

      if (typeof data.localToken === "string") {
        localStorage.setItem(
          LOCAL_TOKEN_KEY,
          data.localToken
        );

        return true;
      }

      return false;
    } catch (error) {
      console.warn(
        "FRIGATE: preparação da sessão offline indisponível.",
        error
      );

      return false;
    }
  }

  // ==========================================
  // 11. VALIDAR E SALVAR CONFIGURAÇÕES
  // ==========================================

  async function handleSave(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (saving) return;

    const cleanUsername = username.trim();

    const cleanAssistantName =
      assistantName.trim();

    if (!cleanUsername) {
      setMessage(
        "Informe seu nome de usuário."
      );

      setMessageType("error");

      return;
    }

    if (!cleanAssistantName) {
      setMessage(
        "Informe o nome do seu assistente."
      );

      setMessageType("error");

      return;
    }

    if (cleanUsername.length > 50) {
      setMessage(
        "O nome de usuário deve ter no máximo 50 caracteres."
      );

      setMessageType("error");

      return;
    }

    if (cleanAssistantName.length > 40) {
      setMessage(
        "O nome do assistente deve ter no máximo 40 caracteres."
      );

      setMessageType("error");

      return;
    }

    setSaving(true);

    setMessage("");
    setMessageType("");

    const profile: CachedProfile = {
      username: cleanUsername,

      assistant_name: cleanAssistantName,

      personality,

      specialties,

      allowed_apps: allowedApps,

      theme,

      setup_completed: true,
    };

    const userId = session.user.id;

    // --------------------------------------
    // SALVAR PRIMEIRO NO CACHE LOCAL
    // --------------------------------------

    const cacheSaved = saveProfileCache(
      userId,
      profile
    );

    // --------------------------------------
    // SALVAR NO SUPABASE
    // --------------------------------------

    let cloudSaved = false;

    try {
      const { error } = await supabase
        .from("profiles")
        .upsert(
          {
            user_id: userId,

            username: profile.username,

            assistant_name:
              profile.assistant_name,

            personality: profile.personality,

            specialties: profile.specialties,

            allowed_apps: profile.allowed_apps,

            theme: profile.theme,

            setup_completed: true,
          },
          {
            onConflict: "user_id",
          }
        );

      if (error) {
        throw error;
      }

      cloudSaved = true;
    } catch (error) {
      console.warn(
        "FRIGATE: não foi possível sincronizar o perfil com o Supabase.",
        error
      );
    }

    // --------------------------------------
    // PREPARAR TOKEN OFFLINE
    // --------------------------------------

    await prepareOfflineSession();

    // --------------------------------------
    // CONCLUIR PERSONALIZAÇÃO
    // --------------------------------------

    if (!cacheSaved) {
      setMessage(
        "Não foi possível salvar as configurações neste dispositivo. Verifique o espaço disponível."
      );

      setMessageType("error");

      setSaving(false);

      return;
    }

    setUsername(cleanUsername);

    setAssistantName(cleanAssistantName);

    setCompleted(true);

    if (cloudSaved) {
      setMessage(
        "Suas configurações foram salvas com sucesso!"
      );

      setMessageType("success");
    } else {
      setMessage(
        "Suas configurações foram salvas neste dispositivo. A sincronização com a nuvem será tentada novamente quando a conexão estiver disponível."
      );

      setMessageType("warning");
    }

    setSaving(false);
  }

  // ==========================================
  // 12. SAIR E LIMPAR SESSÃO LOCAL
  // ==========================================

  async function handleSignOutAndClear() {
    localStorage.removeItem(LOCAL_TOKEN_KEY);

    await onSignOut();
  }

  // ==========================================
  // 13. NOVA TELA DE CARREGAMENTO
  // ==========================================

  if (showLoadingScreen) {
    return (
      <LoadingScreen
        ready={!loadingProfile}
        onComplete={() => {
          setShowLoadingScreen(false);
        }}
      />
    );
  }

  // ==========================================
  // 14. ABRIR CHAT
  // ==========================================

  if (completed) {
    return (
      <ChatHome
        username={username}
        email={session.user.email ?? ""}
        assistantName={assistantName}
        theme={theme}
        specialties={specialties}
        personality={personality}
        accessToken={session.access_token}
        userId={session.user.id}
        onOpenSettings={() => {
          setCompleted(false);
          setMessage("");
          setMessageType("");
        }}
        onSignOut={handleSignOutAndClear}
      />
    );
  }

  // ==========================================
  // 15. TELA DE PERSONALIZAÇÃO
  // ==========================================

  return (
    <main
      className={`frigate-personalization theme-${theme}`}
    >
      <style>{personalizationStyles}</style>

      <div className="personalization-background">
        <div className="personalization-decoration decoration-one"></div>
        <div className="personalization-decoration decoration-two"></div>
      </div>

      <section className="personalization-container">

        {/* CABEÇALHO */}

        <header className="personalization-header">

          <div className="personalization-brand">

            <div className="personalization-brand-icon">
              <FrigateLogo alt="" />
            </div>

            <div>
              <strong>FRIGATE</strong>

              <span>
                SEU ASSISTENTE PESSOAL
              </span>
            </div>

          </div>

          <button
            type="button"
            className="personalization-signout"
            onClick={() => void handleSignOutAndClear()}
          >
            Sair da conta
          </button>

        </header>

        {/* INTRODUÇÃO */}

        <div className="personalization-intro">

          <span className="personalization-eyebrow">
            PERSONALIZE SUA EXPERIÊNCIA
          </span>

          <h1>
            Vamos configurar seu assistente?
          </h1>

          <p>
            Escolha como o FRIGATE deve conversar,
            quais assuntos devem receber atenção
            especial e quais aplicativos poderão
            fazer parte das suas futuras integrações.
          </p>

        </div>

        <form
          className="personalization-form"
          onSubmit={handleSave}
        >

          {/* IDENTIDADE */}

          <section className="personalization-section">

            <div className="personalization-section-heading">

              <span className="section-number">
                01
              </span>

              <div>
                <h2>Identidade</h2>

                <p>
                  Defina como você e seu assistente serão identificados.
                </p>
              </div>

            </div>

            <div className="personalization-fields">

              <label className="personalization-field">
                <span>Seu nome de usuário</span>

                <input
                  type="text"
                  value={username}
                  onChange={(event) =>
                    setUsername(event.target.value)
                  }
                  placeholder="Como devemos chamar você?"
                  maxLength={50}
                  required
                />
              </label>

              <label className="personalization-field">
                <span>Nome do assistente</span>

                <input
                  type="text"
                  value={assistantName}
                  onChange={(event) =>
                    setAssistantName(event.target.value)
                  }
                  placeholder="Exemplo: FRIGATE"
                  maxLength={40}
                  required
                />
              </label>

            </div>

          </section>

          {/* PERSONALIDADE */}

          <section className="personalization-section">

            <div className="personalization-section-heading">

              <span className="section-number">
                02
              </span>

              <div>
                <h2>Personalidade</h2>

                <p>
                  Escolha o jeito como seu assistente deverá conversar.
                </p>
              </div>

            </div>

            <div className="personality-grid">

              {PERSONALITIES.map((item) => {
                const selected =
                  personality === item;

                return (
                  <button
                    type="button"
                    key={item}
                    className={`personality-card ${
                      selected ? "selected" : ""
                    }`}
                    onClick={() =>
                      setPersonality(item)
                    }
                    aria-pressed={selected}
                  >
                    <span className="personality-card-check">
                      {selected ? "✓" : ""}
                    </span>

                    <strong>{item}</strong>

                    <span>
                      {PERSONALITY_DESCRIPTIONS[item]}
                    </span>

                  </button>
                );
              })}

            </div>

            <div className="personality-selected">

              <span className="personality-selected-dot"></span>

              Personalidade selecionada:{" "}
              <strong>{personality}</strong>

            </div>

          </section>

          {/* ESPECIALIDADES */}

          <section className="personalization-section">

            <div className="personalization-section-heading">

              <span className="section-number">
                03
              </span>

              <div>
                <h2>Especialidades</h2>

                <p>
                  Escolha os assuntos nos quais o FRIGATE
                  deverá dar atenção especial.
                </p>
              </div>

            </div>

            <div className="personalization-options">

              {SPECIALTIES.map((item) => {
                const selected =
                  specialties.includes(item);

                return (
                  <button
                    type="button"
                    key={item}
                    className={`personalization-option ${
                      selected ? "selected" : ""
                    }`}
                    onClick={() =>
                      toggleSpecialty(item)
                    }
                    aria-pressed={selected}
                  >
                    <span className="option-check">
                      {selected ? "✓" : "+"}
                    </span>

                    {item}

                  </button>
                );
              })}

            </div>

            <p className="personalization-helper">
              Você poderá alterar essas opções posteriormente.
            </p>

          </section>

          {/* APLICATIVOS */}

          <section className="personalization-section">

            <div className="personalization-section-heading">

              <span className="section-number">
                04
              </span>

              <div>
                <h2>Aplicativos permitidos</h2>

                <p>
                  Selecione os aplicativos que poderão fazer
                  parte das integrações do FRIGATE.
                </p>
              </div>

            </div>

            <div className="personalization-options">

              {APPLICATIONS.map((item) => {
                const selected =
                  allowedApps.includes(item);

                return (
                  <button
                    type="button"
                    key={item}
                    className={`personalization-option ${
                      selected ? "selected" : ""
                    }`}
                    onClick={() =>
                      toggleApplication(item)
                    }
                    aria-pressed={selected}
                  >
                    <span className="option-check">
                      {selected ? "✓" : "+"}
                    </span>

                    {item}

                  </button>
                );
              })}

            </div>

            <p className="personalization-helper">
              Selecionar um aplicativo representa sua preferência
              de integração. Isso não ativa automaticamente
              uma integração que ainda não foi implementada.
            </p>

          </section>

          {/* TEMA */}

          <section className="personalization-section">

            <div className="personalization-section-heading">

              <span className="section-number">
                05
              </span>

              <div>
                <h2>Aparência</h2>

                <p>
                  Escolha o tema visual do seu assistente.
                </p>
              </div>

            </div>

            <div className="theme-options">

              <button
                type="button"
                className={`theme-option light-option ${
                  theme === "light" ? "selected" : ""
                }`}
                onClick={() => setTheme("light")}
                aria-pressed={theme === "light"}
              >

                <span className="theme-preview light-preview">
                  <span></span>
                  <span></span>
                  <span></span>
                </span>

                <strong>Tema claro</strong>

                <small>
                  Visual leve e luminoso
                </small>

                {theme === "light" && (
                  <span className="theme-check">✓</span>
                )}

              </button>

              <button
                type="button"
                className={`theme-option dark-option ${
                  theme === "dark" ? "selected" : ""
                }`}
                onClick={() => setTheme("dark")}
                aria-pressed={theme === "dark"}
              >

                <span className="theme-preview dark-preview">
                  <span></span>
                  <span></span>
                  <span></span>
                </span>

                <strong>Tema escuro</strong>

                <small>
                  Visual confortável para ambientes escuros
                </small>

                {theme === "dark" && (
                  <span className="theme-check">✓</span>
                )}

              </button>

            </div>

          </section>

          {/* MENSAGENS */}

          {message && (
            <div
              className={`personalization-message ${messageType}`}
              role="status"
            >
              {message}
            </div>
          )}

          {/* BOTÃO FINAL */}

          <footer className="personalization-footer">

            <div>
              <strong>Pronto para começar?</strong>

              <p>
                Suas preferências poderão ser alteradas
                nas configurações do assistente.
              </p>
            </div>

            <button
              type="submit"
              className="personalization-save"
              disabled={saving}
            >
              {saving
                ? "Salvando configurações..."
                : "Salvar e iniciar FRIGATE ↗"}
            </button>

          </footer>

        </form>

        <div className="personalization-bottom">
          FRIGATE · ASSISTENTE PESSOAL
        </div>

      </section>
    </main>
  );
}

// ==========================================
// 16. ESTILOS
// ==========================================

const personalizationStyles = `
.frigate-personalization {
  --p-bg: #f3f7fa;
  --p-card: #ffffff;
  --p-text: #203442;
  --p-muted: #728492;
  --p-border: #dce7ed;
  --p-primary: #167ba8;
  --p-primary-dark: #105f85;
  --p-primary-soft: #e7f4fa;
  --p-input: #ffffff;

  position: relative;
  width: 100%;
  min-height: 100vh;
  overflow: hidden;
  padding: 35px 20px 50px;
  box-sizing: border-box;
  background: var(--p-bg);
  color: var(--p-text);
  font-family: inherit;
}

.frigate-personalization.theme-dark {
  --p-bg: #101d29;
  --p-card: #192b39;
  --p-text: #edf5f9;
  --p-muted: #a3b5c1;
  --p-border: #314653;
  --p-primary: #55b8e2;
  --p-primary-dark: #2b91bd;
  --p-primary-soft: #203e50;
  --p-input: #132633;
}

.frigate-personalization *,
.frigate-personalization *::before,
.frigate-personalization *::after {
  box-sizing: border-box;
}

.personalization-background {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.personalization-decoration {
  position: absolute;
  border-radius: 50%;
  opacity: 0.45;
  filter: blur(2px);
}

.decoration-one {
  width: 420px;
  height: 420px;
  top: -180px;
  right: -130px;
  background: radial-gradient(
    circle,
    rgba(76, 174, 215, 0.16),
    transparent 70%
  );
}

.decoration-two {
  width: 480px;
  height: 480px;
  left: -260px;
  bottom: -200px;
  background: radial-gradient(
    circle,
    rgba(76, 174, 215, 0.13),
    transparent 70%
  );
}

.personalization-container {
  position: relative;
  z-index: 1;
  width: min(100%, 940px);
  margin: 0 auto;
}

.personalization-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 55px;
}

.personalization-brand {
  display: flex;
  align-items: center;
  gap: 13px;
}

/* LOGO IMPORTADA */

.personalization-brand-icon {
  display: grid;
  place-items: center;
  overflow: hidden;
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  border: 1px solid var(--p-border);
  border-radius: 15px;
  background: #ffffff;
}

.personalization-brand-icon img {
  display: block;
  width: 78%;
  height: 78%;
  object-fit: contain;
  object-position: center;
}

.personalization-brand strong {
  display: block;
  font-size: 20px;
  letter-spacing: 2px;
}

.personalization-brand span {
  display: block;
  margin-top: 4px;
  color: var(--p-muted);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 1.6px;
}

.personalization-signout {
  padding: 9px 14px;
  border: 1px solid var(--p-border);
  border-radius: 9px;
  background: var(--p-card);
  color: var(--p-muted);
  cursor: pointer;
  transition: 0.2s;
}

.personalization-signout:hover {
  color: var(--p-text);
  border-color: var(--p-primary);
}

.personalization-intro {
  max-width: 700px;
  margin-bottom: 35px;
}

.personalization-eyebrow {
  color: var(--p-primary);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 2px;
}

.personalization-intro h1 {
  margin: 12px 0;
  font-size: clamp(27px, 4vw, 39px);
  line-height: 1.2;
  letter-spacing: -1px;
}

.personalization-intro p {
  max-width: 650px;
  margin: 0;
  color: var(--p-muted);
  font-size: 15px;
  line-height: 1.75;
}

.personalization-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.personalization-section {
  padding: 28px;
  border: 1px solid var(--p-border);
  border-radius: 17px;
  background: var(--p-card);
  box-shadow: 0 5px 20px rgba(20, 60, 85, 0.035);
}

.personalization-section-heading {
  display: flex;
  align-items: flex-start;
  gap: 15px;
  margin-bottom: 24px;
}

.section-number {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--p-primary-soft);
  color: var(--p-primary);
  font-size: 12px;
  font-weight: 800;
}

.personalization-section-heading h2 {
  margin: 0 0 5px;
  font-size: 19px;
}

.personalization-section-heading p {
  margin: 0;
  color: var(--p-muted);
  font-size: 13px;
  line-height: 1.6;
}

.personalization-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 17px;
}

.personalization-field {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.personalization-field > span {
  font-size: 13px;
  font-weight: 700;
}

.personalization-field input {
  width: 100%;
  min-height: 47px;
  padding: 0 14px;
  border: 1px solid var(--p-border);
  border-radius: 9px;
  outline: none;
  background: var(--p-input);
  color: var(--p-text);
  font: inherit;
  font-size: 14px;
  transition: 0.2s;
}

.personalization-field input:focus {
  border-color: var(--p-primary);
  box-shadow: 0 0 0 3px var(--p-primary-soft);
}

.personalization-field input::placeholder {
  color: var(--p-muted);
  opacity: 0.75;
}

.personality-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.personality-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  min-height: 145px;
  padding: 19px 17px;
  border: 1px solid var(--p-border);
  border-radius: 12px;
  background: var(--p-input);
  color: var(--p-text);
  text-align: left;
  cursor: pointer;
  transition: 0.2s;
}

.personality-card:hover {
  border-color: var(--p-primary);
  transform: translateY(-2px);
}

.personality-card.selected {
  border: 2px solid var(--p-primary);
  padding: 18px 16px;
  background: var(--p-primary-soft);
}

.personality-card strong {
  font-size: 15px;
}

.personality-card > span:last-child {
  color: var(--p-muted);
  font-size: 12px;
  line-height: 1.6;
}

.personality-card-check {
  position: absolute;
  top: 12px;
  right: 12px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--p-primary);
  color: #ffffff;
  font-size: 12px;
}

.personality-selected {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 17px;
  color: var(--p-muted);
  font-size: 12px;
}

.personality-selected strong {
  color: var(--p-primary);
}

.personality-selected-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--p-primary);
}

.personalization-options {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.personalization-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 13px;
  border: 1px solid var(--p-border);
  border-radius: 9px;
  background: var(--p-input);
  color: var(--p-text);
  font-size: 13px;
  cursor: pointer;
  transition: 0.2s;
}

.personalization-option:hover {
  border-color: var(--p-primary);
}

.personalization-option.selected {
  border-color: var(--p-primary);
  background: var(--p-primary-soft);
  color: var(--p-primary);
}

.option-check {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--p-border);
  border-radius: 5px;
  font-size: 12px;
  font-weight: 800;
}

.personalization-option.selected .option-check {
  border-color: var(--p-primary);
  background: var(--p-primary);
  color: #ffffff;
}

.personalization-helper {
  margin: 14px 0 0;
  color: var(--p-muted);
  font-size: 11px;
  line-height: 1.6;
}

.theme-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 15px;
}

.theme-option {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  padding: 16px;
  border: 1px solid var(--p-border);
  border-radius: 12px;
  background: var(--p-input);
  color: var(--p-text);
  text-align: left;
  cursor: pointer;
  transition: 0.2s;
}

.theme-option.selected {
  border: 2px solid var(--p-primary);
  padding: 15px;
}

.theme-option strong {
  font-size: 14px;
}

.theme-option small {
  color: var(--p-muted);
  font-size: 11px;
}

.theme-preview {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 65px;
  padding: 10px;
  margin-bottom: 5px;
  border-radius: 8px;
}

.light-preview {
  background: #edf3f6;
}

.dark-preview {
  background: #152936;
}

.theme-preview span {
  height: 35px;
  border-radius: 5px;
}

.light-preview span:first-child {
  width: 25%;
  background: #ffffff;
}

.light-preview span:nth-child(2) {
  width: 45%;
  background: #bcdce9;
}

.light-preview span:last-child {
  flex: 1;
  background: #ffffff;
}

.dark-preview span:first-child {
  width: 25%;
  background: #294555;
}

.dark-preview span:nth-child(2) {
  width: 45%;
  background: #267ba5;
}

.dark-preview span:last-child {
  flex: 1;
  background: #294555;
}

.theme-check {
  position: absolute;
  top: 13px;
  right: 13px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--p-primary);
  color: white;
  font-size: 12px;
}

.personalization-message {
  padding: 13px 15px;
  border: 1px solid var(--p-border);
  border-radius: 9px;
  font-size: 13px;
  line-height: 1.6;
}

.personalization-message.success {
  border-color: #8ccca7;
  background: rgba(67, 170, 110, 0.09);
  color: #318854;
}

.personalization-message.warning {
  border-color: #dfc17c;
  background: rgba(220, 171, 62, 0.10);
  color: #a17b27;
}

.personalization-message.error {
  border-color: #e5a0a0;
  background: rgba(220, 70, 70, 0.09);
  color: #c54b4b;
}

.personalization-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 23px 26px;
  border: 1px solid var(--p-border);
  border-radius: 15px;
  background: var(--p-card);
}

.personalization-footer strong {
  font-size: 15px;
}

.personalization-footer p {
  margin: 6px 0 0;
  color: var(--p-muted);
  font-size: 11px;
  line-height: 1.5;
}

.personalization-save {
  flex-shrink: 0;
  min-height: 47px;
  padding: 0 22px;
  border: none;
  border-radius: 9px;
  background: var(--p-primary);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: 0.2s;
}

.personalization-save:hover:not(:disabled) {
  background: var(--p-primary-dark);
  transform: translateY(-1px);
}

.personalization-save:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.personalization-bottom {
  margin-top: 27px;
  color: var(--p-muted);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 2px;
  text-align: center;
}

@media (max-width: 700px) {
  .frigate-personalization {
    padding: 22px 13px 35px;
  }

  .personalization-header {
    margin-bottom: 38px;
  }

  .personalization-intro {
    margin-bottom: 25px;
  }

  .personalization-section {
    padding: 20px 16px;
  }

  .personalization-fields {
    grid-template-columns: 1fr;
  }

  .personality-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .personality-card {
    min-height: 155px;
    padding: 15px 12px;
  }

  .personality-card.selected {
    padding: 14px 11px;
  }

  .theme-options {
    grid-template-columns: 1fr;
  }

  .personalization-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .personalization-save {
    width: 100%;
  }
}

@media (max-width: 420px) {
  .personality-grid {
    grid-template-columns: 1fr;
  }

  .personalization-brand span {
    font-size: 8px;
  }

  .personalization-signout {
    padding: 8px 10px;
    font-size: 11px;
  }
}
`;

export default Personalization;
