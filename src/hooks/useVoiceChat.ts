
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

// ==========================================
// TIPOS
// ==========================================

export type VoiceOption = {
  voiceURI: string;
  name: string;
  lang: string;
  gender?: string;
};

type SpeechSegment = {
  audio?: string;
  audioBase64?: string;
  base64?: string;
  subtitles?: string;
  text?: string;
  pauseAfterMs?: number;
  delivery?: string;
};

type SpeechResponse = {
  provider?: string;
  voice?: string;
  personality?: string;
  segments?: SpeechSegment[];
  prosody?: boolean;
  localToken?: string;
};

type UseVoiceChatOptions = {
  language?: string;
  personality?: string;
};

type SpeechProgress = {
  text: string;
  index: number;
  total: number;
};

type RecognitionAlternative = {
  transcript: string;
};

type RecognitionResult = {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionAlternative;
};

type RecognitionEvent = {
  resultIndex: number;
  results: RecognitionResult[];
};

type RecognitionErrorEvent = {
  error?: string;
};

type RecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionConstructor = new () => RecognitionInstance;

const API_URL = "http://127.0.0.1:3001/api/tts";
const LOCAL_TOKEN_KEY = "frigate_local_token";

const MAX_CHUNK_LENGTH = 420;

const VOICE_OPTIONS: VoiceOption[] = [
  {
    voiceURI: "auto",
    name: "Automática",
    lang: "pt-BR",
  },
  {
    voiceURI: "pt-BR-AntonioNeural",
    name: "Antônio",
    lang: "pt-BR",
    gender: "male",
  },
  {
    voiceURI: "pt-BR-FranciscaNeural",
    name: "Francisca",
    lang: "pt-BR",
    gender: "female",
  },
];

// ==========================================
// UTILITÁRIOS
// ==========================================

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function cleanSpeechText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "e")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[*_#~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitTextIntoChunks(
  text: string,
  maxLength = MAX_CHUNK_LENGTH
): string[] {
  const normalized = cleanSpeechText(text);

  if (!normalized) return [];

  if (normalized.length <= maxLength) {
    return [normalized];
  }

  const sentences = normalized.match(/[^.!?;:]+[.!?;:]*/g) ?? [
    normalized,
  ];

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const part = sentence.trim();

    if (!part) continue;

    if (part.length > maxLength) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }

      const words = part.split(/\s+/);

      for (const word of words) {
        const updated = current
          ? `${current} ${word}`
          : word;

        if (updated.length > maxLength && current) {
          chunks.push(current.trim());
          current = word;
        } else {
          current = updated;
        }
      }

      continue;
    }

    const updated = current
      ? `${current} ${part}`
      : part;

    if (updated.length > maxLength && current) {
      chunks.push(current.trim());
      current = part;
    } else {
      current = updated;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

function getPauseBetweenChunks(text: string): number {
  const trimmed = text.trim();

  if (/[.!?]$/.test(trimmed)) return 420;
  if (/[,;:]$/.test(trimmed)) return 260;

  return 180;
}

function getRecognitionConstructor():
  | RecognitionConstructor
  | null {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };

  return (
    browser.SpeechRecognition ??
    browser.webkitSpeechRecognition ??
    null
  );
}

// ==========================================
// HOOK
// ==========================================

export function useVoiceChat(options: UseVoiceChatOptions = {}) {
  const language = options.language ?? "pt-BR";

  const [personality, setPersonality] = useState(
    options.personality ?? "Equilibrado"
  );

  const [selectedVoiceURI, setSelectedVoiceURI] = useState("auto");

  const [transcript, setTranscript] = useState("");
  const [subtitle, setSubtitle] = useState("");

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [error, setError] = useState("");

  const [speechSupported, setSpeechSupported] = useState(false);
  const [microphoneSupported, setMicrophoneSupported] =
    useState(false);

  const [voices] = useState<VoiceOption[]>(VOICE_OPTIONS);

  const recognitionRef = useRef<RecognitionInstance | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const cancelledRef = useRef(false);
  const listeningManuallyStoppedRef = useRef(false);

  const speechIdRef = useRef(0);

  const subtitleTimeoutRef = useRef<number | null>(null);

  // ==========================================
  // SUPORTE DO NAVEGADOR
  // ==========================================

  useEffect(() => {
    const Recognition = getRecognitionConstructor();

    setSpeechSupported(
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    );

    setMicrophoneSupported(Boolean(Recognition));

    return () => {
      recognitionRef.current?.abort();

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }

      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }

      if (subtitleTimeoutRef.current !== null) {
        window.clearTimeout(subtitleTimeoutRef.current);
      }
    };
  }, []);

  // ==========================================
  // AUTENTICAÇÃO
  // ==========================================

  const getAuthenticationHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const localToken = localStorage.getItem(LOCAL_TOKEN_KEY);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }

    if (localToken) {
      headers["X-Frigate-Local-Token"] = localToken;
    }

    return headers;
  }, []);

  // ==========================================
  // LIMPEZA DO ÁUDIO
  // ==========================================

  const clearCurrentAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.src = "";
      audioRef.current = null;
    }

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }

    if (subtitleTimeoutRef.current !== null) {
      window.clearTimeout(subtitleTimeoutRef.current);
      subtitleTimeoutRef.current = null;
    }
  }, []);

  // ==========================================
  // PARAR A FALA
  // ==========================================

  const stopSpeaking = useCallback(() => {
    cancelledRef.current = true;

    speechIdRef.current += 1;

    clearCurrentAudio();

    setIsSpeaking(false);
    setSubtitle("");
  }, [clearCurrentAudio]);

  // ==========================================
  // REQUISIÇÃO DE ÁUDIO
  // ==========================================

  const requestSpeech = useCallback(
    async (
      text: string,
      rate: number
    ): Promise<SpeechResponse> => {
      const headers = await getAuthenticationHeaders();

      const response = await fetch(API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({
          text,
          personality,
          selectedVoice:
            selectedVoiceURI === "auto"
              ? undefined
              : selectedVoiceURI,
          voice:
            selectedVoiceURI === "auto"
              ? undefined
              : selectedVoiceURI,
          rate,
        }),
      });

      if (!response.ok) {
        const message = await response.text();

        throw new Error(
          message || `Erro ao gerar áudio: ${response.status}`
        );
      }

      const data = (await response.json()) as SpeechResponse;

      if (data.localToken) {
        localStorage.setItem(
          LOCAL_TOKEN_KEY,
          data.localToken
        );
      }

      if (!Array.isArray(data.segments)) {
        throw new Error("O servidor não retornou segmentos de áudio.");
      }

      return data;
    },
    [
      getAuthenticationHeaders,
      personality,
      selectedVoiceURI,
    ]
  );

  // ==========================================
  // REPRODUZIR UM SEGMENTO
  // ==========================================

  const playAudioSegment = useCallback(
    async (
      segment: SpeechSegment,
      speechId: number
    ): Promise<void> => {
      if (cancelledRef.current || speechId !== speechIdRef.current) {
        return;
      }

      const base64 =
        segment.audioBase64 ??
        segment.audio ??
        segment.base64;

      if (!base64) {
        throw new Error("Segmento de áudio vazio.");
      }

      const subtitleText =
        segment.subtitles ??
        segment.text ??
        "";

      setSubtitle(subtitleText);

      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);

      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      const blob = new Blob([bytes], {
        type: "audio/mpeg",
      });

      const url = URL.createObjectURL(blob);

      audioUrlRef.current = url;

      const audio = new Audio(url);

      audioRef.current = audio;
      audio.preload = "auto";

      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();

        audio.onerror = () => {
          reject(new Error("Não foi possível reproduzir o áudio."));
        };

        audio.play().catch(reject);
      });

      if (audioUrlRef.current === url) {
        URL.revokeObjectURL(url);
        audioUrlRef.current = null;
      }

      if (audioRef.current === audio) {
        audioRef.current = null;
      }

      if (
        cancelledRef.current ||
        speechId !== speechIdRef.current
      ) {
        return;
      }

      const pause = Math.max(
        0,
        Math.min(segment.pauseAfterMs ?? 0, 2000)
      );

      if (pause > 0) {
        await wait(pause);
      }
    },
    []
  );

  // ==========================================
  // REPRODUZIR RESPOSTA COMPLETA
  // ==========================================

  const speak = useCallback(
    async (
      text: string,
      rate = 1,
      onProgress?: (progress: SpeechProgress) => void
    ): Promise<void> => {
      const normalizedText = cleanSpeechText(text);

      if (!normalizedText) return;

      stopSpeaking();

      cancelledRef.current = false;

      const speechId = speechIdRef.current;

      setError("");
      setSubtitle("");
      setIsSpeaking(true);

      const chunks = splitTextIntoChunks(normalizedText);

      if (!chunks.length) {
        setIsSpeaking(false);
        return;
      }

      try {
        let nextRequest: Promise<SpeechResponse> | null = null;

        for (let i = 0; i < chunks.length; i++) {
          if (
            cancelledRef.current ||
            speechId !== speechIdRef.current
          ) {
            break;
          }

          const currentRequest =
            nextRequest ??
            requestSpeech(chunks[i], rate);

          if (i + 1 < chunks.length) {
            nextRequest = requestSpeech(
              chunks[i + 1],
              rate
            );
          } else {
            nextRequest = null;
          }

          const response = await currentRequest;

          if (
            cancelledRef.current ||
            speechId !== speechIdRef.current
          ) {
            break;
          }

          const segments = response.segments ?? [];

          for (let j = 0; j < segments.length; j++) {
            if (
              cancelledRef.current ||
              speechId !== speechIdRef.current
            ) {
              break;
            }

            await playAudioSegment(
              segments[j],
              speechId
            );

            onProgress?.({
              text:
                segments[j].subtitles ??
                segments[j].text ??
                "",
              index: i + 1,
              total: chunks.length,
            });
          }

          if (
            i + 1 < chunks.length &&
            !cancelledRef.current &&
            speechId === speechIdRef.current
          ) {
            await wait(getPauseBetweenChunks(chunks[i]));
          }
        }
      } catch (err) {
        if (!cancelledRef.current) {
          console.error("Erro na reprodução de voz:", err);

          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível reproduzir a resposta."
          );
        }
      } finally {
        if (speechId === speechIdRef.current) {
          clearCurrentAudio();

          setIsSpeaking(false);
          setSubtitle("");
        }
      }
    },
    [
      clearCurrentAudio,
      playAudioSegment,
      requestSpeech,
      stopSpeaking,
    ]
  );

  // ==========================================
  // LIMPAR TRANSCRIÇÃO
  // ==========================================

  const clearTranscript = useCallback(() => {
    setTranscript("");
  }, []);

  // ==========================================
  // PARAR MICROFONE
  // ==========================================

  const stopListening = useCallback(() => {
    listeningManuallyStoppedRef.current = true;

    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }

    setIsListening(false);
  }, []);

  // ==========================================
  // INICIAR RECONHECIMENTO
  // ==========================================

  const startListening = useCallback(() => {
    const Recognition = getRecognitionConstructor();

    if (!Recognition) {
      setError(
        "Seu navegador não oferece suporte ao reconhecimento de voz."
      );
      return;
    }

    try {
      recognitionRef.current?.abort();

      const recognition = new Recognition();

      recognition.lang = language;
      recognition.continuous = false;
      recognition.interimResults = true;

      listeningManuallyStoppedRef.current = false;

      recognition.onstart = () => {
        setIsListening(true);
        setError("");
      };

      recognition.onresult = (event) => {
        let finalText = "";
        let interimText = "";

        for (
          let i = event.resultIndex;
          i < event.results.length;
          i++
        ) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? "";

          if (result.isFinal) {
            finalText += text;
          } else {
            interimText += text;
          }
        }

        const recognizedText = (
          finalText || interimText
        ).trim();

        if (recognizedText) {
          setTranscript(recognizedText);
        }
      };

      recognition.onerror = (event) => {
        if (event.error !== "no-speech" && event.error !== "aborted") {
          setError(
            `Erro no microfone: ${event.error ?? "desconhecido"}`
          );
        }

        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;

      recognition.start();
    } catch (err) {
      console.error("Erro ao iniciar microfone:", err);

      setIsListening(false);
      setError("Não foi possível iniciar o microfone.");
    }
  }, [language]);

  // ==========================================
  // ESCUTA CONTÍNUA
  // ==========================================

  const startContinuousListening = useCallback(() => {
    const Recognition = getRecognitionConstructor();

    if (!Recognition) {
      setError(
        "Seu navegador não oferece suporte ao reconhecimento de voz."
      );
      return;
    }

    try {
      recognitionRef.current?.abort();

      const recognition = new Recognition();

      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = true;

      listeningManuallyStoppedRef.current = false;

      recognition.onstart = () => {
        setIsListening(true);
        setError("");
      };

      recognition.onresult = (event) => {
        let finalText = "";
        let interimText = "";

        for (
          let i = event.resultIndex;
          i < event.results.length;
          i++
        ) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? "";

          if (result.isFinal) {
            finalText += text;
          } else {
            interimText += text;
          }
        }

        const recognizedText = (
          finalText || interimText
        ).trim();

        if (recognizedText) {
          setTranscript(recognizedText);
        }
      };

      recognition.onerror = (event) => {
        if (event.error !== "no-speech" && event.error !== "aborted") {
          setError(
            `Erro no microfone: ${event.error ?? "desconhecido"}`
          );
        }

        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);

        if (
          !listeningManuallyStoppedRef.current &&
          recognitionRef.current === recognition
        ) {
          try {
            recognition.start();
          } catch {
            setIsListening(false);
          }
        }
      };

      recognitionRef.current = recognition;

      recognition.start();
    } catch (err) {
      console.error("Erro ao iniciar escuta contínua:", err);

      setIsListening(false);
      setError("Não foi possível iniciar a escuta contínua.");
    }
  }, [language]);

  // ==========================================
  // ATUALIZAR PERSONALIDADE
  // ==========================================

  useEffect(() => {
    if (options.personality) {
      setPersonality(options.personality);
    }
  }, [options.personality]);

  // ==========================================
  // RETORNO
  // ==========================================

  return {
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,

    transcript,
    clearTranscript,

    subtitle,

    isListening,
    isSpeaking,

    error,
    setError,

    speechSupported,
    microphoneSupported,

    startListening,
    startContinuousListening,
    stopListening,

    speak,
    stopSpeaking,

    personality,
    setPersonality,
  };
}