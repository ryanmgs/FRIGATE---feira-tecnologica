
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import { supabase } from "../lib/supabaseClient";
import FormattedMessage from "./FormattedMessage";
import FrigateLogo from "./FrigateLogo";

import MiniPlayer, {
  type MiniPlayerMode,
} from "./MiniPlayer";

import { useVoiceChat } from "../hooks/useVoiceChat";

import "./ChatHome.css";

// ======================================
// 1. TIPOS
// ======================================

type Message = {
  id: string;
  role: "assistant" | "user";
  content: string;
  created_at: string;
  synced: boolean;
  conversation_id?: string;
};

type Conversation = {
  id: string;
  title: string;
  messages: Message[];
  created_at: string;
  updated_at: string;
  synced: boolean;
};

type Memory = {
  id: string;
  content: string;
  category: string;
  created_at: string;
};

type Provider = "groq" | "ollama" | null;

type MessageSource = "text" | "voice";

type Personality =
  | "Equilibrado"
  | "Descontraído"
  | "Formal"
  | "Divertido"
  | "Objetivo"
  | "Professor";

type SpeechProgress = {
  text: string;
  index: number;
  total: number;
};

type ChatHomeProps = {
  username: string;
  email: string;
  assistantName: string;
  theme: "light" | "dark";
  specialties: string[];
  personality: Personality;
  accessToken: string;
  userId: string;
  onOpenSettings: () => void;
  onSignOut: () => Promise<void>;
};

// ======================================
// 2. CONFIGURAÇÕES
// ======================================

const CHAT_API_URL = "http://127.0.0.1:3001/api/chat";
const LOCAL_TOKEN_KEY = "frigate_local_token";

const historyCacheKey = (userId: string) =>
  `frigate_history_${userId}`;

const memoryCacheKey = (userId: string) =>
  `frigate_memories_${userId}`;

// ======================================
// 2.1 NORMALIZAÇÃO DA FALA
// ======================================

function normalizeSpeechText(text: string): string {
  return text
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ======================================
// 2.2 IDENTIFICAR ECO DA VOZ DA IA
// ======================================

function isLikelyAssistantEcho(
  recognizedText: string,
  assistantText: string
): boolean {
  const heard = normalizeSpeechText(recognizedText);
  const spoken = normalizeSpeechText(assistantText);

  if (!heard || !spoken) {
    return false;
  }

  const explicitInterrupt =
    /^(para|pare|interrompe|interrompa|interromper|cancela|cancele|cancelar|espera|espere|chega|silencio)(\s|$)/.test(
      heard
    );

  if (explicitInterrupt) {
    return false;
  }

  if (heard.length < 3) {
    return false;
  }

  return spoken.includes(heard);
}

// ======================================
// 2.3 GERAR IDENTIFICADORES
// ======================================

function createId(): string {
  if (
    typeof crypto !== "undefined" &&
    "randomUUID" in crypto
  ) {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    (character) => {
      const random = Math.floor(Math.random() * 16);

      const value =
        character === "x"
          ? random
          : (random & 0x3) | 0x8;

      return value.toString(16);
    }
  );
}

// ======================================
// 2.4 CACHE DO HISTÓRICO
// ======================================

function readHistoryCache(userId: string): Conversation[] {
  try {
    const raw = localStorage.getItem(
      historyCacheKey(userId)
    );

    if (!raw) return [];

    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) return [];

    return parsed as Conversation[];
  } catch (error) {
    console.warn(
      "FRIGATE: cache do histórico inválido.",
      error
    );

    return [];
  }
}

// ======================================
// 2.5 CACHE DA MEMÓRIA
// ======================================

function readMemoryCache(userId: string): Memory[] {
  try {
    const raw = localStorage.getItem(
      memoryCacheKey(userId)
    );

    if (!raw) return [];

    const parsed = JSON.parse(raw);

    return Array.isArray(parsed)
      ? (parsed as Memory[])
      : [];
  } catch {
    return [];
  }
}

// ======================================
// 2.6 MESCLAR MENSAGENS
// ======================================

function mergeMessages(
  remote: Message[],
  cached: Message[]
): Message[] {
  const result = new Map<string, Message>();

  remote.forEach((message) => {
    result.set(message.id, {
      ...message,
      synced: true,
    });
  });

  cached.forEach((message) => {
    const remoteMessage = result.get(message.id);

    result.set(
      message.id,
      remoteMessage
        ? { ...message, synced: true }
        : { ...message, synced: false }
    );
  });

  return [...result.values()].sort(
    (a, b) =>
      new Date(a.created_at).getTime() -
      new Date(b.created_at).getTime()
  );
}

// ======================================
// 2.7 ÍCONES SVG DO FRIGATE
// ======================================

type ChatIconName =
  | "plus"
  | "conversation"
  | "trash"
  | "brain"
  | "settings"
  | "logout"
  | "microphone"
  | "microphone-off"
  | "volume"
  | "volume-off"
  | "stop"
  | "send"
  | "mini-player"
  | "arrow-left"
  | "close"
  | "lock"
  | "check";

function ChatIcon({
  name,
  size = 18,
}: {
  name: ChatIconName;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="frigate-ui-icon"
    >
      {name === "plus" && (
        <>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </>
      )}

      {name === "conversation" && (
        <>
          <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
          <path d="M8 11h8" />
          <path d="M8 15h5" />
        </>
      )}

      {name === "trash" && (
        <>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="m19 6-1 14H6L5 6" />
          <path d="M10 11v5" />
          <path d="M14 11v5" />
        </>
      )}

      {name === "brain" && (
        <>
          <path d="M12 18V5" />
          <path d="M12 8a4 4 0 0 0-7.5-1.9A4.5 4.5 0 0 0 5 15a3.5 3.5 0 0 0 7 1" />
          <path d="M12 8a4 4 0 0 1 7.5-1.9A4.5 4.5 0 0 1 19 15a3.5 3.5 0 0 1-7 1" />
          <path d="M8 11h1" />
          <path d="M15 11h1" />
        </>
      )}

      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.8-.7a8 8 0 0 1-1.7 1l-.3 1.9h-2.8l-.3-1.9a8 8 0 0 1-1.7-1l-1.8.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.8.7a8 8 0 0 1 1.7-1l.3-1.9h2.8l.3 1.9a8 8 0 0 1 1.7 1l1.8-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" />
        </>
      )}

      {name === "logout" && (
        <>
          <path d="M10 17l5-5-5-5" />
          <path d="M15 12H3" />
          <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
        </>
      )}

      {name === "microphone" && (
        <>
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10v2a7 7 0 0 0 14 0v-2" />
          <path d="M12 19v3" />
          <path d="M8 22h8" />
        </>
      )}

      {name === "microphone-off" && (
        <>
          <path d="M9 9v3a3 3 0 0 0 5.1 2.1" />
          <path d="M15 9V5a3 3 0 0 0-5.8-1" />
          <path d="M5 10v2a7 7 0 0 0 12 5" />
          <path d="M19 10v2a7 7 0 0 1-.5 2.6" />
          <path d="M12 19v3" />
          <path d="M8 22h8" />
          <path d="m2 2 20 20" />
        </>
      )}

      {name === "volume" && (
        <>
          <path d="M11 5 6 9H2v6h4l5 4Z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 5a10 10 0 0 1 0 14" />
        </>
      )}

      {name === "volume-off" && (
        <>
          <path d="M11 5 6 9H2v6h4l5 4Z" />
          <path d="m17 9 5 6" />
          <path d="m22 9-5 6" />
        </>
      )}

      {name === "stop" && (
        <rect
          x="5"
          y="5"
          width="14"
          height="14"
          rx="2"
          fill="currentColor"
          stroke="none"
        />
      )}

      {name === "send" && (
        <>
          <path d="M22 2 11 13" />
          <path d="m22 2-7 20-4-9-9-4Z" />
        </>
      )}

      {name === "mini-player" && (
        <>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M13 13h6v5h-6z" />
          <path d="M7 7h10" />
          <path d="M7 10h4" />
        </>
      )}

      {name === "arrow-left" && (
        <>
          <path d="m12 19-7-7 7-7" />
          <path d="M19 12H5" />
        </>
      )}

      {name === "close" && (
        <>
          <path d="m18 6-12 12" />
          <path d="m6 6 12 12" />
        </>
      )}

      {name === "lock" && (
        <>
          <rect x="4" y="10" width="16" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </>
      )}

      {name === "check" && (
        <path d="m5 12 4 4L19 6" />
      )}
    </svg>
  );
}

// ======================================
// 3. COMPONENTE
// ======================================

function ChatHome({
  username,
  email,
  assistantName,
  theme,
  specialties,
  personality,
  accessToken,
  userId,
  onOpenSettings,
  onSignOut,
}: ChatHomeProps) {

  // ======================================
  // 3.1 ESTADOS PRINCIPAIS
  // ======================================

  const [input, setInput] = useState("");

  const inputRef = useRef<HTMLTextAreaElement | null>(
    null
  );

  const messagesEndRef = useRef<HTMLDivElement | null>(
    null
  );

  const [activeProvider, setActiveProvider] =
    useState<Provider>(null);

  const [conversations, setConversations] =
    useState<Conversation[]>(() =>
      readHistoryCache(userId)
    );

  const [activeConversationId, setActiveConversationId] =
    useState<string | null>(
      () => readHistoryCache(userId)[0]?.id ?? null
    );

  const [sending, setSending] = useState(false);

  const [historyLoading, setHistoryLoading] =
    useState(true);

  const [historyNotice, setHistoryNotice] =
    useState("");

  const sendingRef = useRef(false);

  const sendRequestIdRef = useRef(0);

  // ======================================
  // 3.2 ESTADOS DA MEMÓRIA
  // ======================================

  const [memories, setMemories] = useState<Memory[]>(
    () => readMemoryCache(userId)
  );

  const [memoryOpen, setMemoryOpen] = useState(false);

  const [memoryLoading, setMemoryLoading] =
    useState(false);

  const [memoryNotice, setMemoryNotice] =
    useState("");

  // ======================================
  // 3.3 ESTADOS DE ÁUDIO
  // ======================================

  const {
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,

    transcript,
    clearTranscript,

    isListening,
    isSpeaking,

    error: voiceError,
    setError: setVoiceError,

    speechSupported,
    microphoneSupported,

    startListening,
    startContinuousListening,
    stopListening,

    speak,
    stopSpeaking,
  } = useVoiceChat({
    language: "pt-BR",
    personality,
  });

  const availableVoices = useMemo(() => {
    if (!Array.isArray(voices)) {
      return [];
    }

    return voices.filter(
      (voice) =>
        voice &&
        typeof voice.voiceURI === "string" &&
        voice.voiceURI.length > 0
    );
  }, [voices]);

  const [speechRate, setSpeechRate] = useState(0.9);

  const [readingMessageId, setReadingMessageId] =
    useState<string | null>(null);

  // ======================================
  // 3.4 ESTADOS DO MODO VOZ
  // ======================================

  const [voiceMode, setVoiceMode] = useState(false);

  const [voiceMicrophoneEnabled, setVoiceMicrophoneEnabled] =
    useState(false);

  const [voiceAudioEnabled, setVoiceAudioEnabled] =
    useState(true);

  const [voiceCaption, setVoiceCaption] = useState("");

  const voiceCaptionRef = useRef<HTMLDivElement | null>(
    null
  );

  const voiceCaptionTextRef = useRef("");

  const voiceModeRef = useRef(false);

  const voiceMicrophoneEnabledRef = useRef(false);

  const voiceAudioEnabledRef = useRef(true);

  const readingRequestRef = useRef(0);

  const lastAppliedVoiceTextRef = useRef("");

  const lastContinuousTranscriptRef = useRef("");

  const pendingVoiceCommandRef = useRef("");

  const voiceCommandTimerRef = useRef<number | null>(null);

  const sendMessageRef = useRef<
    (
      text: string,
      source: MessageSource
    ) => Promise<void>
  >(async () => {});

  function updateVoiceCaption(text: string) {
    voiceCaptionTextRef.current = text;
    setVoiceCaption(text);
  }

  // ======================================
  // 3.5 ESTADOS DO MINI PLAYER
  // ======================================

  const [miniPlayerOpen, setMiniPlayerOpen] =
    useState(false);

  const [miniPlayerMode, setMiniPlayerMode] =
    useState<MiniPlayerMode>("chat");

  // ======================================
  // 3.6 CONVERSA ATUAL
  // ======================================

  const activeConversation = useMemo(
    () =>
      conversations.find(
        (item) => item.id === activeConversationId
      ) ?? null,
    [conversations, activeConversationId]
  );

  // ======================================
  // 4. CAMPO DE TEXTO EXPANSÍVEL
  // ======================================

  useEffect(() => {
    const textarea = inputRef.current;

    if (!textarea) return;

    textarea.style.height = "auto";

    const maxHeight = 180;

    textarea.style.height = `${Math.min(
      textarea.scrollHeight,
      maxHeight
    )}px`;

    textarea.style.overflowY =
      textarea.scrollHeight > maxHeight
        ? "auto"
        : "hidden";
  }, [input]);

  // ======================================
  // 5. ROLAGEM AUTOMÁTICA DO CHAT
  // ======================================

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [
    activeConversationId,
    activeConversation?.messages.length,
    sending,
  ]);

  // ======================================
  // 6. ACOMPANHAR LEGENDA EM TEMPO REAL
  // ======================================

  useEffect(() => {
    const caption = voiceCaptionRef.current;

    if (!caption || !voiceMode || !voiceCaption) {
      return;
    }

    caption.scrollTop = caption.scrollHeight;
  }, [voiceCaption, voiceMode]);

  // ======================================
  // 7. INTEGRAR TRANSCRIÇÃO AO CHAT
  // ======================================

  useEffect(() => {
    const currentTranscript = transcript.trim();

    if (voiceModeRef.current) {
      if (
        !voiceMicrophoneEnabledRef.current ||
        !currentTranscript
      ) {
        return;
      }

      const previousTranscript =
        lastContinuousTranscriptRef.current;

      let newText = currentTranscript;

      if (
        previousTranscript &&
        currentTranscript.startsWith(previousTranscript)
      ) {
        newText = currentTranscript
          .slice(previousTranscript.length)
          .trim();
      } else if (
        previousTranscript &&
        previousTranscript === currentTranscript
      ) {
        return;
      }

      lastContinuousTranscriptRef.current =
        currentTranscript;

      if (!newText) {
        return;
      }

      const isEcho = isLikelyAssistantEcho(
        newText,
        voiceCaptionTextRef.current
      );

      if (isEcho) {
        return;
      }

      if (isSpeaking) {
        stopCurrentReading();
      }

      pendingVoiceCommandRef.current = [
        pendingVoiceCommandRef.current,
        newText,
      ]
        .filter(Boolean)
        .join(" ")
        .trim();

      if (voiceCommandTimerRef.current !== null) {
        window.clearTimeout(
          voiceCommandTimerRef.current
        );
      }

      voiceCommandTimerRef.current = window.setTimeout(
        () => {
          voiceCommandTimerRef.current = null;

          const command =
            pendingVoiceCommandRef.current.trim();

          pendingVoiceCommandRef.current = "";

          lastContinuousTranscriptRef.current = "";

          clearTranscript();

          if (
            !command ||
            !voiceModeRef.current ||
            !voiceMicrophoneEnabledRef.current ||
            sendingRef.current
          ) {
            return;
          }

          stopListening();
          stopCurrentReading();

          void sendMessageRef.current(
            command,
            "voice"
          );
        },
        600
      );

      return;
    }

    if (!currentTranscript) return;

    const previousTranscript =
      lastAppliedVoiceTextRef.current;

    let newText = currentTranscript;

    if (
      previousTranscript &&
      currentTranscript.startsWith(previousTranscript)
    ) {
      newText = currentTranscript
        .slice(previousTranscript.length)
        .trim();
    }

    if (newText) {
      setInput((current) => {
        const existingText = current.trim();

        return existingText
          ? `${existingText} ${newText}`
          : newText;
      });
    }

    lastAppliedVoiceTextRef.current =
      currentTranscript;

    clearTranscript();
  }, [
    transcript,
    clearTranscript,
    isSpeaking,
  ]);

  // ======================================
  // 8. CONTROLES DO MICROFONE NORMAL
  // ======================================

  function toggleMicrophone() {
    if (isListening) {
      stopListening();
      return;
    }

    lastAppliedVoiceTextRef.current = "";

    setVoiceError("");

    stopSpeaking();

    setReadingMessageId(null);

    readingRequestRef.current += 1;

    startListening();
  }

  // ======================================
  // 9. CONTROLES DE LEITURA EM VOZ ALTA
  // ======================================

  async function handleSpeakMessage(
    message: Message,
    onSpeechProgress?: (progress: SpeechProgress) => void
  ) {
    if (!speechSupported) {
      setVoiceError(
        "A leitura em voz alta não está disponível neste navegador."
      );
      return;
    }

    if (
      readingMessageId === message.id &&
      isSpeaking
    ) {
      stopCurrentReading();
      return;
    }

    const requestId =
      ++readingRequestRef.current;

    setReadingMessageId(message.id);

    setVoiceError("");

    try {
      await speak(
        message.content,
        speechRate,
        onSpeechProgress
          ? (progress) => {
              if (
                readingRequestRef.current !== requestId
              ) {
                return;
              }

              onSpeechProgress(progress);
            }
          : undefined
      );
    } catch (error) {
      if (readingRequestRef.current === requestId) {
        console.warn(
          "FRIGATE: erro ao reproduzir áudio.",
          error
        );

        setVoiceError(
          "Não foi possível reproduzir a resposta em áudio."
        );
      }
    } finally {
      if (
        readingRequestRef.current === requestId
      ) {
        setReadingMessageId(null);
      }
    }
  }

  function stopCurrentReading() {
    readingRequestRef.current += 1;

    stopSpeaking();

    setReadingMessageId(null);
  }

  // ======================================
  // 10. RECONHECIMENTO CONTÍNUO DO MODO VOZ
  // ======================================

  function startVoiceRecognition() {
    if (
      !voiceModeRef.current ||
      !voiceMicrophoneEnabledRef.current
    ) {
      return;
    }

    if (sendingRef.current) {
      return;
    }

    if (!microphoneSupported) {
      setVoiceError(
        "O reconhecimento de voz não está disponível neste navegador."
      );
      return;
    }

    if (voiceCommandTimerRef.current !== null) {
      window.clearTimeout(
        voiceCommandTimerRef.current
      );

      voiceCommandTimerRef.current = null;
    }

    pendingVoiceCommandRef.current = "";

    lastContinuousTranscriptRef.current = "";

    clearTranscript();

    setVoiceError("");

    startContinuousListening();
  }

  // ======================================
  // 11. ENTRAR NO MODO VOZ
  // ======================================

  function enterVoiceMode() {
    if (voiceModeRef.current) return;

    stopCurrentReading();
    stopListening();
    clearTranscript();

    if (voiceCommandTimerRef.current !== null) {
      window.clearTimeout(
        voiceCommandTimerRef.current
      );

      voiceCommandTimerRef.current = null;
    }

    pendingVoiceCommandRef.current = "";
    lastContinuousTranscriptRef.current = "";

    voiceMicrophoneEnabledRef.current = false;

    setVoiceMicrophoneEnabled(false);

    voiceModeRef.current = true;

    setVoiceMode(true);

    updateVoiceCaption("");

    setVoiceError("");
  }

  // ======================================
  // 12. SAIR DO MODO VOZ
  // ======================================

  function exitVoiceMode() {
    voiceModeRef.current = false;

    voiceMicrophoneEnabledRef.current = false;

    setVoiceMode(false);

    setVoiceMicrophoneEnabled(false);

    updateVoiceCaption("");

    if (voiceCommandTimerRef.current !== null) {
      window.clearTimeout(
        voiceCommandTimerRef.current
      );

      voiceCommandTimerRef.current = null;
    }

    pendingVoiceCommandRef.current = "";
    lastContinuousTranscriptRef.current = "";

    stopListening();
    stopCurrentReading();
    clearTranscript();

    setVoiceError("");
  }

  // ======================================
  // 13. LIGAR E DESLIGAR MICROFONE
  // ======================================

  function toggleVoiceMicrophone() {
    if (!microphoneSupported) {
      setVoiceError(
        "Seu navegador não oferece suporte ao reconhecimento de voz. Experimente o Google Chrome ou Microsoft Edge."
      );
      return;
    }

    if (voiceMicrophoneEnabledRef.current) {
      voiceMicrophoneEnabledRef.current = false;

      setVoiceMicrophoneEnabled(false);

      if (voiceCommandTimerRef.current !== null) {
        window.clearTimeout(
          voiceCommandTimerRef.current
        );

        voiceCommandTimerRef.current = null;
      }

      pendingVoiceCommandRef.current = "";
      lastContinuousTranscriptRef.current = "";

      stopListening();
      clearTranscript();

      return;
    }

    voiceMicrophoneEnabledRef.current = true;

    setVoiceMicrophoneEnabled(true);

    setVoiceError("");

    if (!sendingRef.current) {
      startVoiceRecognition();
    }
  }

  // ======================================
  // 14. LIGAR E DESLIGAR ÁUDIO
  // ======================================

  function toggleVoiceAudio() {
    const nextValue =
      !voiceAudioEnabledRef.current;

    voiceAudioEnabledRef.current = nextValue;

    setVoiceAudioEnabled(nextValue);

    if (!nextValue) {
      stopCurrentReading();
    }

    setVoiceError("");
  }

  // ======================================
  // 15. CONTROLE DA JANELA ELECTRON
  // ======================================

  function resizeElectronWindow(
    mode: MiniPlayerMode | null
  ) {
    const desktopAPI = (
      window as Window & {
        frigateDesktop?: {
          setMiniPlayer: (
            mode: MiniPlayerMode | null
          ) => Promise<boolean>;
        };
      }
    ).frigateDesktop;

    if (!desktopAPI) {
      console.warn(
        "FRIGATE: controle desktop disponível somente no Electron."
      );

      return;
    }

    void desktopAPI
      .setMiniPlayer(mode)
      .then((success) => {
        if (!success) {
          console.warn(
            "FRIGATE: não foi possível redimensionar a janela."
          );
        }
      })
      .catch((error) => {
        console.error(
          "FRIGATE: erro ao controlar mini player:",
          error
        );
      });
  }

  // ======================================
  // 16. ALTERNAR ENTRE CHAT E VOZ NO MINI PLAYER
  // ======================================

  function selectMiniPlayerMode(
    mode: MiniPlayerMode
  ) {
    setMiniPlayerMode(mode);

    if (mode === "voice") {
      voiceModeRef.current = true;

      setVoiceMode(true);

      updateVoiceCaption("");

      setVoiceError("");

      resizeElectronWindow("voice");

      return;
    }

    voiceModeRef.current = false;

    voiceMicrophoneEnabledRef.current = false;

    setVoiceMode(false);

    setVoiceMicrophoneEnabled(false);

    pendingVoiceCommandRef.current = "";

    lastContinuousTranscriptRef.current = "";

    if (voiceCommandTimerRef.current !== null) {
      window.clearTimeout(
        voiceCommandTimerRef.current
      );

      voiceCommandTimerRef.current = null;
    }

    stopListening();

    stopCurrentReading();

    clearTranscript();

    updateVoiceCaption("");

    resizeElectronWindow("chat");
  }

  // ======================================
  // 17. ABRIR MINI PLAYER
  // ======================================

  function enterMiniPlayer(
    mode: MiniPlayerMode
  ) {
    setMiniPlayerOpen(true);

    selectMiniPlayerMode(mode);
  }

  // ======================================
  // 18. VOLTAR PARA JANELA COMPLETA
  // ======================================

  function returnToFullWindow() {
    setMiniPlayerOpen(false);

    resizeElectronWindow(null);
  }

  // ======================================
  // 19. CACHE LOCAL DO HISTÓRICO
  // ======================================

  useEffect(() => {
    try {
      localStorage.setItem(
        historyCacheKey(userId),
        JSON.stringify(conversations)
      );
    } catch (error) {
      console.warn(
        "FRIGATE: não foi possível atualizar o cache do histórico.",
        error
      );
    }
  }, [conversations, userId]);

  // ======================================
  // 20. CACHE LOCAL DA MEMÓRIA
  // ======================================

  useEffect(() => {
    try {
      localStorage.setItem(
        memoryCacheKey(userId),
        JSON.stringify(memories)
      );
    } catch (error) {
      console.warn(
        "FRIGATE: não foi possível atualizar o cache da memória.",
        error
      );
    }
  }, [memories, userId]);

  // ======================================
  // 21. SINCRONIZAR HISTÓRICO PENDENTE
  // ======================================

  async function syncPendingHistory(
    source: Conversation[]
  ): Promise<Conversation[]> {
    const result: Conversation[] = [];

    for (const conversation of source) {
      try {
        const {
          error: conversationError,
        } = await supabase
          .from("frigate_conversations")
          .upsert(
            {
              id: conversation.id,
              user_id: userId,
              title: conversation.title,
              updated_at: conversation.updated_at,
            },
            {
              onConflict: "id",
            }
          );

        if (conversationError) {
          throw conversationError;
        }

        const synchronizedMessages: Message[] = [];

        for (const message of conversation.messages) {
          if (!message.synced) {
            const {
              error: messageError,
            } = await supabase
              .from("frigate_messages")
              .upsert(
                {
                  id: message.id,
                  conversation_id: conversation.id,
                  user_id: userId,
                  role: message.role,
                  content: message.content,
                  created_at: message.created_at,
                },
                {
                  onConflict: "id",
                  ignoreDuplicates: true,
                }
              );

            if (messageError) {
              synchronizedMessages.push(message);
              continue;
            }

            synchronizedMessages.push({
              ...message,
              synced: true,
            });
          } else {
            synchronizedMessages.push(message);
          }
        }

        result.push({
          ...conversation,
          synced: true,
          messages: synchronizedMessages,
        });
      } catch (error) {
        console.warn(
          "FRIGATE: sincronização pendente.",
          error
        );

        result.push(conversation);
      }
    }

    return result;
  }

  // ======================================
  // 22. CRIAR CONVERSA RASCUNHO
  // ======================================

  function createDraftConversation(): Conversation {
    const now = new Date().toISOString();

    return {
      id: createId(),
      title: "Nova conversa",
      messages: [],
      created_at: now,
      updated_at: now,
      synced: false,
    };
  }

  // ======================================
  // 23. CARREGAR E SINCRONIZAR HISTÓRICO
  // ======================================

  useEffect(() => {
    let cancelled = false;

    async function loadHistory() {
      setHistoryLoading(true);
      setHistoryNotice("");

      try {
        const {
          data: remoteRows,
          error: conversationsError,
        } = await supabase
          .from("frigate_conversations")
          .select(
            "id, title, created_at, updated_at"
          )
          .eq("user_id", userId)
          .order("updated_at", {
            ascending: false,
          });

        if (conversationsError) {
          throw conversationsError;
        }

        const remoteIds = (
          remoteRows ?? []
        ).map((row) => row.id as string);

        let remoteMessages: Message[] = [];

        if (remoteIds.length > 0) {
          const {
            data: messageRows,
            error: messagesError,
          } = await supabase
            .from("frigate_messages")
            .select(
              "id, conversation_id, role, content, created_at"
            )
            .eq("user_id", userId)
            .in("conversation_id", remoteIds)
            .order("created_at", {
              ascending: true,
            });

          if (messagesError) {
            throw messagesError;
          }

          remoteMessages = (
            messageRows ?? []
          ).map((row) => ({
            id: row.id,
            role: row.role as Message["role"],
            content: row.content,
            created_at: row.created_at,
            synced: true,
            conversation_id: row.conversation_id,
          }));
        }

        if (cancelled) return;

        const cached = readHistoryCache(userId);

        const remoteConversations: Conversation[] =
          (remoteRows ?? []).map((row) => {
            const cachedConversation = cached.find(
              (item) => item.id === row.id
            );

            const groupedRemoteMessages =
              remoteMessages.filter(
                (message) =>
                  message.conversation_id === row.id
              );

            const cacheIsNewer =
              cachedConversation &&
              new Date(
                cachedConversation.updated_at
              ).getTime() >
                new Date(row.updated_at).getTime();

            return {
              id: row.id,

              title: cacheIsNewer
                ? cachedConversation.title
                : row.title,

              messages: mergeMessages(
                groupedRemoteMessages,
                cachedConversation?.messages ?? []
              ),

              created_at: row.created_at,

              updated_at: cacheIsNewer
                ? cachedConversation.updated_at
                : row.updated_at,

              synced: true,
            };
          });

        const pendingLocal = cached.filter(
          (item) =>
            !item.synced &&
            !remoteIds.includes(item.id)
        );

        let merged = [
          ...remoteConversations,
          ...pendingLocal,
        ].sort(
          (a, b) =>
            new Date(b.updated_at).getTime() -
            new Date(a.updated_at).getTime()
        );

        merged = await syncPendingHistory(merged);

        if (cancelled) return;

        if (merged.length === 0) {
          const first = createDraftConversation();

          merged = [first];

          setActiveConversationId(first.id);
        } else {
          setActiveConversationId((current) =>
            current &&
            merged.some((item) => item.id === current)
              ? current
              : merged[0].id
          );
        }

        setConversations(merged);
      } catch (error) {
        console.warn(
          "FRIGATE: não foi possível carregar o histórico online.",
          error
        );

        if (!cancelled) {
          const cached = readHistoryCache(userId);

          if (cached.length > 0) {
            setConversations(cached);

            setActiveConversationId((current) =>
              current &&
              cached.some((item) => item.id === current)
                ? current
                : cached[0].id
            );
          } else {
            const first = createDraftConversation();

            setConversations([first]);

            setActiveConversationId(first.id);
          }

          setHistoryNotice(
            "Histórico em modo local. A sincronização será retomada quando a conexão voltar."
          );
        }
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    }

    void loadHistory();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // ======================================
  // 24. SINCRONIZAÇÃO QUANDO A INTERNET VOLTA
  // ======================================

  useEffect(() => {
    if (historyLoading) return;

    async function syncAfterReconnect() {
      const cached = readHistoryCache(userId);

      if (cached.length === 0) return;

      const synchronized =
        await syncPendingHistory(cached);

      setConversations(synchronized);
    }

    function handleOnline() {
      void syncAfterReconnect();
    }

    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener(
        "online",
        handleOnline
      );
    };
  }, [userId, historyLoading]);

  // ======================================
  // 25. MEMÓRIA DE LONGO PRAZO
  // ======================================

  async function loadMemories(showNotice = false) {
    setMemoryLoading(true);
    setMemoryNotice("");

    try {
      const { data, error } = await supabase
        .from("frigate_memories")
        .select(
          "id, content, category, created_at"
        )
        .eq("user_id", userId)
        .order("updated_at", {
          ascending: false,
        })
        .limit(40);

      if (error) throw error;

      const rows: Memory[] = (data ?? []).map(
        (row) => ({
          id: row.id,
          content: row.content,
          category: row.category || "geral",
          created_at: row.created_at,
        })
      );

      setMemories(rows);
    } catch (error) {
      console.warn(
        "FRIGATE: não foi possível atualizar a memória online.",
        error
      );

      if (showNotice) {
        setMemoryNotice(
          "Não foi possível acessar a memória na nuvem. Exibindo os dados disponíveis neste dispositivo."
        );
      }
    } finally {
      setMemoryLoading(false);
    }
  }

  useEffect(() => {
    void loadMemories();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // ======================================
  // 26. EXCLUIR LEMBRANÇA
  // ======================================

  async function deleteMemory(memory: Memory) {
    const confirmed = window.confirm(
      `Deseja apagar esta lembrança?\n\n“${memory.content}”`
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("frigate_memories")
      .delete()
      .eq("id", memory.id)
      .eq("user_id", userId);

    if (error) {
      setMemoryNotice(
        "Não foi possível apagar esta lembrança. Verifique sua conexão e tente novamente."
      );

      return;
    }

    setMemories((current) =>
      current.filter(
        (item) => item.id !== memory.id
      )
    );
  }

  // ======================================
  // 27. CRIAR NOVA CONVERSA
  // ======================================

  function createNewChat() {
    stopCurrentReading();

    if (isListening) {
      stopListening();
    }

    const conversation = createDraftConversation();

    setConversations((current) => [
      conversation,
      ...current,
    ]);

    setActiveConversationId(conversation.id);

    setInput("");

    setActiveProvider(null);

    setVoiceError("");

    if (
      voiceModeRef.current &&
      voiceMicrophoneEnabledRef.current &&
      !sendingRef.current
    ) {
      window.setTimeout(() => {
        startVoiceRecognition();
      }, 250);
    }
  }

  // ======================================
  // 28. EXCLUIR CONVERSA
  // ======================================

  async function deleteConversation(
    conversation: Conversation
  ) {
    const confirmed = window.confirm(
      `Apagar a conversa “${conversation.title}”?\n\nTodas as mensagens dessa conversa serão excluídas.`
    );

    if (!confirmed) return;

    const { error: deleteError } = await supabase
      .from("frigate_conversations")
      .delete()
      .eq("id", conversation.id)
      .eq("user_id", userId);

    if (deleteError && conversation.synced) {
      window.alert(
        "Não foi possível apagar a conversa na nuvem. Verifique sua conexão e tente novamente."
      );

      return;
    }

    const remaining = conversations.filter(
      (item) => item.id !== conversation.id
    );

    setConversations(remaining);

    if (activeConversationId === conversation.id) {
      stopCurrentReading();

      if (remaining.length > 0) {
        setActiveConversationId(remaining[0].id);
      } else {
        const next = createDraftConversation();

        setConversations([next]);

        setActiveConversationId(next.id);
      }
    }
  }

  // ======================================
  // 29. SALVAR MENSAGENS
  // ======================================

  async function persistMessage(
    conversationId: string,
    title: string,
    message: Message,
    updatedAt: string
  ): Promise<boolean> {
    try {
      const {
        error: conversationError,
      } = await supabase
        .from("frigate_conversations")
        .upsert(
          {
            id: conversationId,
            user_id: userId,
            title,
            updated_at: updatedAt,
          },
          {
            onConflict: "id",
          }
        );

      if (conversationError) {
        throw conversationError;
      }

      const { error: messageError } = await supabase
        .from("frigate_messages")
        .upsert(
          {
            id: message.id,
            conversation_id: conversationId,
            user_id: userId,
            role: message.role,
            content: message.content,
            created_at: message.created_at,
          },
          {
            onConflict: "id",
            ignoreDuplicates: true,
          }
        );

      if (messageError) {
        throw messageError;
      }

      return true;
    } catch (error) {
      console.warn(
        "FRIGATE: mensagem mantida no cache local.",
        error
      );

      return false;
    }
  }

  // ======================================
  // 30. MARCAR MENSAGEM COMO SINCRONIZADA
  // ======================================

  function markMessageSynced(
    conversationId: string,
    messageId: string
  ) {
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              synced: true,

              messages: conversation.messages.map(
                (message) =>
                  message.id === messageId
                    ? {
                        ...message,
                        synced: true,
                      }
                    : message
              ),
            }
          : conversation
      )
    );
  }

  // ======================================
  // 31. ENVIAR MENSAGEM
  // ======================================

  async function sendMessage(
    rawText: string,
    source: MessageSource
  ) {
    const text = rawText.trim();

    const conversation = activeConversation;

    if (
      !text ||
      sendingRef.current ||
      !conversation
    ) {
      return;
    }

    const requestId = ++sendRequestIdRef.current;

    let microphoneStartedForResponse = false;

    sendingRef.current = true;

    setSending(true);

    if (voiceCommandTimerRef.current !== null) {
      window.clearTimeout(
        voiceCommandTimerRef.current
      );

      voiceCommandTimerRef.current = null;
    }

    pendingVoiceCommandRef.current = "";
    lastContinuousTranscriptRef.current = "";

    stopCurrentReading();
    stopListening();
    clearTranscript();

    const conversationId = conversation.id;

    const isFirstMessage =
      conversation.title === "Nova conversa" &&
      conversation.messages.length === 0;

    const conversationTitle = isFirstMessage
      ? text.slice(0, 55)
      : conversation.title;

    const now = new Date().toISOString();

    const userMessage: Message = {
      id: createId(),
      role: "user",
      content: text,
      created_at: now,
      synced: false,
    };

    const conversationMessages = [
      ...conversation.messages,
      userMessage,
    ];

    setConversations((current) =>
      current.map((item) =>
        item.id === conversationId
          ? {
              ...item,
              title: conversationTitle,
              updated_at: now,
              messages: conversationMessages,
            }
          : item
      )
    );

    if (source === "text") {
      setInput("");
    }

    void persistMessage(
      conversationId,
      conversationTitle,
      userMessage,
      now
    ).then((saved) => {
      if (saved) {
        markMessageSynced(
          conversationId,
          userMessage.id
        );
      }
    });

    function releaseForVoicePlayback() {
      if (sendRequestIdRef.current !== requestId) {
        return;
      }

      sendingRef.current = false;

      setSending(false);

      if (
        voiceModeRef.current &&
        voiceMicrophoneEnabledRef.current
      ) {
        startVoiceRecognition();

        microphoneStartedForResponse = true;
      }
    }

    function handleVoiceSpeechProgress(
      progress: SpeechProgress
    ) {
      if (
        !voiceModeRef.current ||
        !voiceAudioEnabledRef.current
      ) {
        return;
      }

      updateVoiceCaption(progress.text);
    }

    try {
      const localToken =
        localStorage.getItem(LOCAL_TOKEN_KEY) || "";

      const response = await fetch(CHAT_API_URL, {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          "X-Frigate-Local-Token": localToken,
        },

        body: JSON.stringify({
          messages: conversationMessages
            .slice(-8)
            .map((message) => ({
              role: message.role,
              content: message.content,
            })),

          memories: memories
            .map((memory) => memory.content)
            .slice(0, 20),

          personality,

          assistantName,
          specialties,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Erro ao conversar com o FRIGATE."
        );
      }

      if (typeof data.localToken === "string") {
        localStorage.setItem(
          LOCAL_TOKEN_KEY,
          data.localToken
        );
      }

      if (
        data.provider === "groq" ||
        data.provider === "ollama"
      ) {
        setActiveProvider(data.provider);
      }

      if (typeof data.reply !== "string") {
        throw new Error(
          "O servidor não retornou uma resposta válida."
        );
      }

      const assistantMessage: Message = {
        id: createId(),
        role: "assistant",
        content: data.reply,
        created_at: new Date().toISOString(),
        synced: false,
      };

      const isVoiceReply =
        source === "voice" &&
        voiceModeRef.current;

      const shouldSpeakResponse =
        isVoiceReply &&
        voiceAudioEnabledRef.current &&
        speechSupported;

      if (isVoiceReply) {
        updateVoiceCaption(
          shouldSpeakResponse
            ? ""
            : assistantMessage.content
        );
      }

      setConversations((current) =>
        current
          .map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  updated_at:
                    assistantMessage.created_at,

                  messages: [
                    ...item.messages,
                    assistantMessage,
                  ],
                }
              : item
          )
          .sort(
            (a, b) =>
              new Date(b.updated_at).getTime() -
              new Date(a.updated_at).getTime()
          )
      );

      void persistMessage(
        conversationId,
        conversationTitle,
        assistantMessage,
        assistantMessage.created_at
      ).then((saved) => {
        if (saved) {
          markMessageSynced(
            conversationId,
            assistantMessage.id
          );
        }
      });

      if (isVoiceReply) {
        releaseForVoicePlayback();
      }

      if (shouldSpeakResponse) {
        await handleSpeakMessage(
          assistantMessage,
          handleVoiceSpeechProgress
        );
      }
    } catch (error) {
      console.error(
        "Erro na comunicação com o FRIGATE:",
        error
      );

      const errorMessage: Message = {
        id: createId(),
        role: "assistant",

        content:
          error instanceof Error
            ? `Não consegui completar sua solicitação: ${error.message}`
            : "Não foi possível conversar com o FRIGATE.",

        created_at: new Date().toISOString(),

        synced: false,
      };

      const isVoiceError =
        source === "voice" &&
        voiceModeRef.current;

      const shouldSpeakError =
        isVoiceError &&
        voiceAudioEnabledRef.current &&
        speechSupported;

      if (isVoiceError) {
        updateVoiceCaption(
          shouldSpeakError
            ? ""
            : errorMessage.content
        );
      }

      setConversations((current) =>
        current
          .map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  updated_at: errorMessage.created_at,

                  messages: [
                    ...item.messages,
                    errorMessage,
                  ],
                }
              : item
          )
          .sort(
            (a, b) =>
              new Date(b.updated_at).getTime() -
              new Date(a.updated_at).getTime()
          )
      );

      void persistMessage(
        conversationId,
        conversationTitle,
        errorMessage,
        errorMessage.created_at
      ).then((saved) => {
        if (saved) {
          markMessageSynced(
            conversationId,
            errorMessage.id
          );
        }
      });

      if (isVoiceError) {
        releaseForVoicePlayback();
      }

      if (shouldSpeakError) {
        await handleSpeakMessage(
          errorMessage,
          handleVoiceSpeechProgress
        );
      }
    } finally {
      if (sendRequestIdRef.current === requestId) {
        sendingRef.current = false;

        setSending(false);

        if (
          voiceModeRef.current &&
          voiceMicrophoneEnabledRef.current &&
          !microphoneStartedForResponse
        ) {
          startVoiceRecognition();
        }
      }
    }
  }

  sendMessageRef.current = sendMessage;

  // ======================================
  // 32. ENVIAR MENSAGEM PELO FORMULÁRIO
  // ======================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    await sendMessage(input, "text");
  }

  // ======================================
  // 33. INDICADOR DA IA
  // ======================================

  const providerLabel =
    activeProvider === "groq"
      ? "IA na nuvem"
      : activeProvider === "ollama"
        ? "IA local (reserva)"
        : "IA híbrida";

  // ======================================
  // 34. STATUS DO MODO VOZ
  // ======================================

  const voiceStatus = isSpeaking
    ? "FRIGATE está falando"
    : sending
      ? "FRIGATE está pensando"
      : voiceMicrophoneEnabled && isListening
        ? "Estou ouvindo você"
        : voiceMicrophoneEnabled
          ? "Microfone ativado"
          : "Microfone desligado";

  const voiceActivityClass = isSpeaking
    ? "speaking"
    : sending
      ? "thinking"
      : isListening
        ? "listening"
        : "idle";

  // ======================================
  // 35. MINI PLAYER
  // ======================================

  if (miniPlayerOpen) {
    return (
      <div className={`mini-player-root theme-${theme}`}>
        <MiniPlayer
          mode={miniPlayerMode}
          theme={theme}
          assistantName={assistantName}
          username={username}
          messages={
            activeConversation?.messages ?? []
          }
          input={input}
          sending={sending}
          voiceStatus={voiceStatus}
          voiceCaption={voiceCaption}
          isListening={isListening}
          isSpeaking={isSpeaking}
          microphoneEnabled={voiceMicrophoneEnabled}
          audioEnabled={voiceAudioEnabled}
          microphoneSupported={microphoneSupported}
          speechSupported={speechSupported}
          voiceError={voiceError}
          onInputChange={setInput}
          onSend={() => {
            void sendMessage(input, "text");
          }}
          onSwitchMode={selectMiniPlayerMode}
          onReturnToFull={returnToFullWindow}
          onToggleMicrophone={toggleVoiceMicrophone}
          onToggleAudio={toggleVoiceAudio}
          onStopSpeaking={stopCurrentReading}
          onClearVoiceError={() => {
            setVoiceError("");
          }}
        />
      </div>
    );
  }

  // ======================================
  // 36. INTERFACE
  // ======================================

  return (
    <main
      className={`chat-home theme-${theme} ${
        voiceMode ? "voice-mode-active" : ""
      }`}
    >
      {/* BARRA LATERAL */}

      <aside className="chat-sidebar">

        {/* MARCA */}

        <div className="chat-brand">
          <div className="chat-brand-icon">
            <FrigateLogo alt="" />
          </div>

          <div>
            <strong>FRIGATE</strong>
            <small>Seu assistente pessoal</small>
          </div>
        </div>

        {/* NOVA CONVERSA */}

        <button
          className="new-chat-button"
          onClick={createNewChat}
          type="button"
        >
          <ChatIcon name="plus" size={19} />
          Nova conversa
        </button>

        {/* HISTÓRICO */}

        <div className="chat-history">
          <span className="chat-section-title">
            SUAS CONVERSAS
          </span>

          <div className="conversation-list">

            {historyLoading &&
              conversations.length === 0 && (
                <p className="history-empty">
                  Carregando conversas...
                </p>
              )}

            {!historyLoading &&
              conversations.length === 0 && (
                <p className="history-empty">
                  Nenhuma conversa salva.
                </p>
              )}

            {conversations.map((conversation) => (
              <div
                className={
                  activeConversationId === conversation.id
                    ? "conversation-row active"
                    : "conversation-row"
                }
                key={conversation.id}
              >
                <button
                  type="button"
                  className="conversation-item"
                  onClick={() => {
                    stopCurrentReading();

                    setActiveConversationId(
                      conversation.id
                    );
                  }}
                  title={conversation.title}
                >
                  <span className="conversation-icon">
                    <ChatIcon name="conversation" size={16} />
                  </span>

                  <span className="conversation-title">
                    {conversation.title}
                  </span>
                </button>

                <button
                  type="button"
                  className="delete-conversation-button"
                  onClick={() =>
                    void deleteConversation(conversation)
                  }
                  aria-label={`Apagar conversa ${conversation.title}`}
                  title="Apagar conversa"
                >
                  <ChatIcon name="trash" size={15} />
                </button>
              </div>
            ))}
          </div>

          {historyNotice && (
            <p className="history-notice">
              {historyNotice}
            </p>
          )}
        </div>

        {/* PERFIL E CONFIGURAÇÕES */}

        <div className="chat-sidebar-bottom">

          <div className="chat-user-profile">
            <div className="chat-user-avatar">
              {username.charAt(0).toUpperCase()}
            </div>

            <div className="chat-user-info">
              <strong>{username}</strong>
              <small>{email}</small>
            </div>
          </div>

          <button
            className="sidebar-action memory-action"
            onClick={() => {
              setMemoryOpen(true);
              void loadMemories(true);
            }}
            type="button"
          >
            <ChatIcon name="brain" size={17} />
            Memória do FRIGATE
          </button>

          <button
            className="sidebar-action"
            onClick={onOpenSettings}
            type="button"
          >
            <ChatIcon name="settings" size={17} />
            Personalizar assistente
          </button>

          <button
            className="sidebar-action logout-action"
            onClick={() => void onSignOut()}
            type="button"
          >
            <ChatIcon name="logout" size={17} />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* ÁREA PRINCIPAL */}

      <section className="chat-main">

        {voiceMode ? (

          /* ==================================
             TELA EXCLUSIVA DO MODO VOZ
          ================================== */

          <section className="voice-mode-screen">

            <header className="voice-mode-header">

              <div>
                <span className="chat-eyebrow">
                  CONVERSA POR VOZ
                </span>

                <h1>Modo Voz</h1>

                <p>
                  Converse naturalmente com {assistantName}.
                </p>
              </div>

              <div className="voice-mode-header-actions">

                <button
                  type="button"
                  className="voice-mode-back"
                  onClick={() => enterMiniPlayer("voice")}
                >
                  <ChatIcon name="mini-player" size={16} />
                  Mini player
                </button>

                <button
                  type="button"
                  className="voice-mode-back"
                  onClick={exitVoiceMode}
                >
                  <ChatIcon name="arrow-left" size={16} />
                  Voltar ao chat
                </button>

              </div>
            </header>

            <div className="voice-mode-layout">

              {/* ORBE E STATUS */}

              <section
                className={`voice-mode-stage ${voiceActivityClass}`}
              >

                <div className="voice-orb-shell">
                  <div className="voice-orb">
                    <FrigateLogo alt="" />
                  </div>
                </div>

                <div
                  className={`voice-mode-status ${voiceActivityClass}`}
                >
                  <span className="voice-mode-status-dot"></span>
                  {voiceStatus}
                </div>

                <p className="voice-mode-guidance">
                  {isSpeaking
                    ? `${assistantName} está respondendo.`
                    : sending
                      ? "Estou organizando sua resposta..."
                      : voiceMicrophoneEnabled
                        ? isListening
                          ? "Pode falar normalmente. Estou ouvindo."
                          : "Preparando o reconhecimento de voz..."
                        : "Ative o microfone para começar a conversar."}
                </p>

              </section>

              {/* LEGENDA DAS RESPOSTAS DA IA */}

              <section
                className="voice-caption-area"
                aria-live="polite"
                aria-atomic="true"
              >

                <div className="voice-caption-header">
                  <span className="voice-caption-author">
                    {assistantName}
                  </span>

                  <span className="voice-caption-label">
                    LEGENDA
                  </span>
                </div>

                <div
                  className="voice-caption-content"
                  ref={voiceCaptionRef}
                >
                  {voiceCaption ? (
                    <FormattedMessage
                      content={voiceCaption}
                    />
                  ) : (
                    <p className="voice-caption-placeholder">
                      As respostas do {assistantName} aparecerão aqui.
                    </p>
                  )}
                </div>

              </section>
            </div>

            {/* AVISOS */}

            {voiceError && (
              <p
                className="voice-mode-error"
                role="alert"
              >
                <span>{voiceError}</span>

                <button
                  type="button"
                  onClick={() => setVoiceError("")}
                  aria-label="Fechar aviso"
                >
                  <ChatIcon name="close" size={16} />
                </button>
              </p>
            )}

            {/* CONTROLES */}

            <footer className="voice-mode-footer">

              <div className="voice-mode-controls">

                {/* MICROFONE */}

                <button
                  type="button"
                  className={`voice-control-button microphone-control ${
                    voiceMicrophoneEnabled
                      ? "enabled"
                      : ""
                  }`}
                  onClick={toggleVoiceMicrophone}
                  disabled={!microphoneSupported}
                  aria-pressed={voiceMicrophoneEnabled}
                >
                  <span className="voice-control-icon">
                    <ChatIcon
                      name={
                        voiceMicrophoneEnabled
                          ? "microphone"
                          : "microphone-off"
                      }
                      size={19}
                    />
                  </span>

                  <span className="voice-control-text">
                    <strong>
                      {voiceMicrophoneEnabled
                        ? "Microfone ligado"
                        : "Ligar microfone"}
                    </strong>

                    <small>
                      {voiceMicrophoneEnabled
                        ? isListening
                          ? isSpeaking
                            ? "Ouvindo enquanto responde"
                            : "Captando sua voz"
                          : sending
                            ? "Aguardando resposta"
                            : "Aguardando fala"
                        : "O reconhecimento está desligado"}
                    </small>
                  </span>
                </button>

                {/* ÁUDIO */}

                <button
                  type="button"
                  className={`voice-control-button audio-control ${
                    voiceAudioEnabled
                      ? "enabled"
                      : ""
                  }`}
                  onClick={toggleVoiceAudio}
                  disabled={!speechSupported}
                  aria-pressed={voiceAudioEnabled}
                >
                  <span className="voice-control-icon">
                    <ChatIcon
                      name={
                        voiceAudioEnabled
                          ? "volume"
                          : "volume-off"
                      }
                      size={19}
                    />
                  </span>

                  <span className="voice-control-text">
                    <strong>
                      {voiceAudioEnabled
                        ? "Áudio ativado"
                        : "Áudio desativado"}
                    </strong>

                    <small>
                      {voiceAudioEnabled
                        ? "FRIGATE fala as respostas"
                        : "FRIGATE responde em texto"}
                    </small>
                  </span>
                </button>

              </div>

              {/* CONFIGURAÇÕES DE VOZ */}

              <div className="voice-mode-settings">

                <label>
                  <span>Voz</span>

                  <select
                    value={selectedVoiceURI}
                    onChange={(event) =>
                      setSelectedVoiceURI(
                        event.target.value
                      )
                    }
                    disabled={availableVoices.length === 0}
                  >
                    {availableVoices.length === 0 && (
                      <option value="">
                        Carregando vozes...
                      </option>
                    )}

                    {availableVoices.map((voice) => (
                      <option
                        key={voice.voiceURI}
                        value={voice.voiceURI}
                      >
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Velocidade</span>

                  <select
                    value={speechRate}
                    onChange={(event) =>
                      setSpeechRate(
                        Number(event.target.value)
                      )
                    }
                  >
                    <option value={0.8}>Lenta</option>
                    <option value={1}>Normal</option>
                    <option value={1.2}>Rápida</option>
                    <option value={1.4}>Muito rápida</option>
                  </select>
                </label>

              </div>

              <p className="voice-mode-tip">
                Dica: use fones de ouvido para melhorar o reconhecimento de voz.
              </p>

            </footer>
          </section>

        ) : (

          /* ==================================
             CHAT TRADICIONAL
          ================================== */

          <>

            {/* CABEÇALHO */}

            <header className="chat-topbar">

              <div>
                <span className="chat-eyebrow">
                  ASSISTENTE PESSOAL
                </span>

                <h1>{assistantName}</h1>
              </div>

              <div className="chat-topbar-actions">

                {/* BOTÃO DE MODO VOZ */}

                <button
                  type="button"
                  className="voice-topbar-launch"
                  onClick={enterVoiceMode}
                  title="Abrir modo de voz"
                >
                  <ChatIcon name="volume" size={16} />
                  Modo Voz
                </button>

                {/* BOTÃO DO MINI PLAYER */}

                <button
                  type="button"
                  className="mini-player-launch"
                  onClick={() => enterMiniPlayer("chat")}
                  title="Abrir mini player"
                >
                  <ChatIcon name="mini-player" size={16} />
                  Mini player
                </button>

                {/* STATUS DA IA */}

                <div
                  className={`chat-status ${activeProvider || ""}`}
                  title={
                    activeProvider === "groq"
                      ? "Respostas utilizando GroqCloud"
                      : activeProvider === "ollama"
                        ? "Respostas utilizando Ollama local"
                        : "Seleção automática de inteligência artificial"
                  }
                >
                  <span></span>
                  {providerLabel}
                </div>

              </div>
            </header>

            {/* MENSAGENS */}

            <section className="chat-messages-area">

              {/* APRESENTAÇÃO */}

              <div className="chat-welcome">

                <div className="chat-welcome-anchor">
                  <FrigateLogo alt="" />
                </div>

                <h2>Olá, {username}!</h2>

                <p>
                  Eu sou {assistantName}. Como posso ajudar você hoje?
                </p>

                {specialties.length > 0 && (
                  <div className="chat-specialties">
                    {specialties.map((item) => (
                      <span key={item}>
                        {item}
                      </span>
                    ))}
                  </div>
                )}

              </div>

              {/* LISTA DE MENSAGENS */}

              <div className="chat-messages">

                {activeConversation?.messages.map(
                  (message) => {
                    const thisMessageIsSpeaking =
                      readingMessageId === message.id &&
                      isSpeaking;

                    return (
                      <div
                        key={message.id}
                        className={`chat-message ${message.role}`}
                      >

                        {/* AVATAR */}

                        <div className="chat-message-avatar">
                          {message.role === "assistant" ? (
                            <FrigateLogo alt="" />
                          ) : (
                            username.charAt(0).toUpperCase()
                          )}
                        </div>

                        {/* CONTEÚDO */}

                        <div className="chat-message-content">

                          <span className="chat-message-author">
                            {message.role === "assistant"
                              ? assistantName
                              : username}
                          </span>

                          <FormattedMessage
                            content={message.content}
                          />

                          {/* LEITURA EM VOZ ALTA */}

                          {message.role === "assistant" && (
                            <button
                              type="button"
                              className="voice-read-button"
                              onClick={() => {
                                if (thisMessageIsSpeaking) {
                                  stopCurrentReading();
                                } else {
                                  void handleSpeakMessage(message);
                                }
                              }}
                              disabled={!speechSupported}
                              aria-label={
                                thisMessageIsSpeaking
                                  ? "Interromper leitura"
                                  : "Ouvir resposta"
                              }
                              title={
                                thisMessageIsSpeaking
                                  ? "Interromper leitura"
                                  : "Ouvir resposta do FRIGATE"
                              }
                            >
                              {thisMessageIsSpeaking ? (
                                <>
                                  <ChatIcon name="stop" size={13} />
                                  Parar leitura
                                </>
                              ) : (
                                <>
                                  <ChatIcon name="volume" size={15} />
                                  Ouvir resposta
                                </>
                              )}
                            </button>
                          )}

                        </div>
                      </div>
                    );
                  }
                )}

                {/* INDICADOR DE PROCESSAMENTO */}

                {sending && (
                  <div className="chat-message assistant">

                    <div className="chat-message-avatar">
                      <FrigateLogo alt="" />
                    </div>

                    <div className="chat-message-content">

                      <span className="chat-message-author">
                        {assistantName}
                      </span>

                      <p>Estou pensando...</p>

                    </div>
                  </div>
                )}

                <div
                  className="chat-messages-end"
                  ref={messagesEndRef}
                />

              </div>
            </section>

            {/* ÁREA DE DIGITAÇÃO E ÁUDIO */}

            <footer className="chat-footer">

              {/* CONFIGURAÇÕES DE VOZ */}

              <div className="voice-settings">

                <label>
                  Voz:

                  <select
                    value={selectedVoiceURI}
                    onChange={(event) =>
                      setSelectedVoiceURI(
                        event.target.value
                      )
                    }
                    disabled={availableVoices.length === 0}
                  >
                    {availableVoices.length === 0 && (
                      <option value="">
                        Carregando vozes...
                      </option>
                    )}

                    {availableVoices.map((voice) => (
                      <option
                        key={voice.voiceURI}
                        value={voice.voiceURI}
                      >
                        {voice.name} ({voice.lang})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Velocidade:

                  <select
                    value={speechRate}
                    onChange={(event) =>
                      setSpeechRate(
                        Number(event.target.value)
                      )
                    }
                  >
                    <option value={0.8}>Lenta</option>
                    <option value={1}>Normal</option>
                    <option value={1.2}>Rápida</option>
                    <option value={1.4}>Muito rápida</option>
                  </select>
                </label>

              </div>

              {/* AVISOS DE ÁUDIO */}

              {voiceError && (
                <p
                  className="voice-error"
                  role="alert"
                >
                  <span>{voiceError}</span>

                  <button
                    type="button"
                    onClick={() => setVoiceError("")}
                    aria-label="Fechar aviso"
                  >
                    <ChatIcon name="close" size={16} />
                  </button>
                </p>
              )}

              {isListening && (
                <p className="voice-listening-indicator">
                  <span className="voice-recording-dot"></span>
                  Estou ouvindo você. Fale normalmente...
                </p>
              )}

              {/* FORMULÁRIO */}

              <form
                className="chat-composer"
                onSubmit={handleSubmit}
              >

                {/* MICROFONE */}

                <button
                  type="button"
                  className={`voice-microphone-button ${
                    isListening ? "recording" : ""
                  }`}
                  onClick={toggleMicrophone}
                  disabled={!microphoneSupported || sending}
                  aria-label={
                    isListening
                      ? "Parar gravação"
                      : "Falar com o FRIGATE"
                  }
                  aria-pressed={isListening}
                  title={
                    !microphoneSupported
                      ? "Reconhecimento de voz indisponível neste navegador"
                      : isListening
                        ? "Parar gravação"
                        : "Falar com o FRIGATE"
                  }
                >
                  <ChatIcon
                    name={
                      isListening
                        ? "stop"
                        : "microphone"
                    }
                    size={18}
                  />
                </button>

                {/* CAMPO DE TEXTO */}

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(event) =>
                    setInput(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey
                    ) {
                      event.preventDefault();

                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={`Converse com ${assistantName}...`}
                  aria-label="Escreva sua mensagem"
                  disabled={
                    sending || !activeConversation
                  }
                />

                {/* ENVIAR */}

                <button
                  type="submit"
                  disabled={
                    !input.trim() ||
                    sending ||
                    !activeConversation
                  }
                >
                  {sending ? (
                    "Enviando..."
                  ) : (
                    <>
                      Enviar
                      <ChatIcon name="send" size={15} />
                    </>
                  )}
                </button>

              </form>

              <p>
                FRIGATE utiliza IA híbrida e memória pessoal.
                Você pode gerenciar suas lembranças no menu lateral.
              </p>

            </footer>
          </>
        )}
      </section>

      {/* ======================================
          JANELA DE MEMÓRIA
      ====================================== */}

      {memoryOpen && (
        <div
          className="memory-modal-overlay"
          onClick={() => setMemoryOpen(false)}
        >
          <section
            className="memory-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="memory-modal-title"
            onClick={(event) =>
              event.stopPropagation()
            }
          >

            {/* CABEÇALHO */}

            <header className="memory-modal-header">

              <div>
                <span className="chat-eyebrow">
                  PERSONALIZAÇÃO
                </span>

                <h2 id="memory-modal-title">
                  Memória do FRIGATE
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setMemoryOpen(false)}
                aria-label="Fechar memória"
              >
                <ChatIcon name="close" size={18} />
              </button>

            </header>

            <p className="memory-description">
              Aqui ficam informações duradouras que o FRIGATE
              identifica nas conversas, como preferências,
              interesses e projetos. Você pode apagar qualquer
              lembrança.
            </p>

            {memoryNotice && (
              <p className="memory-notice">
                {memoryNotice}
              </p>
            )}

            {memoryLoading && (
              <p className="memory-empty">
                Atualizando memória...
              </p>
            )}

            {!memoryLoading &&
              memories.length === 0 && (
                <div className="memory-empty">
                  Ainda não há lembranças salvas. Conforme vocês
                  conversarem, o FRIGATE poderá guardar informações
                  úteis para conversas futuras.
                </div>
              )}

            {/* LISTA DE LEMBRANÇAS */}

            <div className="memory-list">

              {memories.map((memory) => (
                <article
                  className="memory-item"
                  key={memory.id}
                >

                  <div>
                    <span className="memory-category">
                      {memory.category}
                    </span>

                    <p>{memory.content}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void deleteMemory(memory)
                    }
                    aria-label="Apagar lembrança"
                    title="Apagar lembrança"
                  >
                    <ChatIcon name="trash" size={15} />
                  </button>

                </article>
              ))}

            </div>

            {/* RODAPÉ */}

            <footer className="memory-modal-footer">

              <span>
                {memories.length} lembrança(s)
              </span>

              <div>

                <button
                  type="button"
                  className="memory-refresh-button"
                  onClick={() =>
                    void loadMemories(true)
                  }
                  disabled={memoryLoading}
                >
                  Atualizar
                </button>

                <button
                  type="button"
                  onClick={() => setMemoryOpen(false)}
                >
                  Concluir
                </button>

              </div>

            </footer>

          </section>
        </div>
      )}
    </main>
  );
}

export default ChatHome;
