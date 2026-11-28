
import type { FormEvent } from "react";

import FormattedMessage from "./FormattedMessage";
import FrigateLogo from "./FrigateLogo";
import "./MiniPlayer.css";

export type MiniPlayerMode = "chat" | "voice";

export type MiniPlayerMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
};

type MiniPlayerProps = {
  mode: MiniPlayerMode;

  assistantName: string;
  username: string;

  messages: MiniPlayerMessage[];

  input: string;
  sending: boolean;

  voiceStatus: string;
  voiceCaption: string;

  isListening: boolean;
  isSpeaking: boolean;

  microphoneEnabled: boolean;
  audioEnabled: boolean;

  microphoneSupported: boolean;
  speechSupported: boolean;

  voiceError: string;

  onInputChange: (value: string) => void;
  onSend: () => void;

  onSwitchMode: (mode: MiniPlayerMode) => void;
  onReturnToFull: () => void;

  onToggleMicrophone: () => void;
  onToggleAudio: () => void;
  onStopSpeaking: () => void;
  onClearVoiceError: () => void;

  theme: "light" | "dark";
};

// ======================================
// ÍCONES SVG
// ======================================

type MiniIconName =
  | "expand"
  | "chat"
  | "voice"
  | "send"
  | "microphone"
  | "microphone-off"
  | "volume"
  | "volume-off"
  | "stop"
  | "close";

function MiniIcon({
  name,
  size = 20,
}: {
  name: MiniIconName;
  size?: number;
}) {
  return (
    <svg
      className="mini-icon"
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
    >
      {name === "expand" && (
        <>
          <path d="M8 3H5a2 2 0 0 0-2 2v3" />
          <path d="M16 3h3a2 2 0 0 1 2 2v3" />
          <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
          <path d="M3 16v3a2 2 0 0 0 2 2h3" />
          <path d="M8 8 3 3" />
          <path d="m16 8 5-5" />
          <path d="m8 16-5 5" />
          <path d="m16 16 5 5" />
        </>
      )}

      {name === "chat" && (
        <>
          <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
          <path d="M8 11h8" />
          <path d="M8 15h5" />
        </>
      )}

      {name === "voice" && (
        <>
          <path d="M12 2v20" />
          <path d="M8 6v12" />
          <path d="M4 9v6" />
          <path d="M16 6v12" />
          <path d="M20 9v6" />
        </>
      )}

      {name === "send" && (
        <>
          <path d="M22 2 11 13" />
          <path d="m22 2-7 20-4-9-9-4Z" />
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

      {name === "close" && (
        <>
          <path d="m18 6-12 12" />
          <path d="m6 6 12 12" />
        </>
      )}
    </svg>
  );
}

// ======================================
// MINI PLAYER
// ======================================

function MiniPlayer({
  mode,
  assistantName,
  username,
  messages,
  input,
  sending,
  voiceStatus,
  voiceCaption,
  isListening,
  isSpeaking,
  microphoneEnabled,
  audioEnabled,
  microphoneSupported,
  speechSupported,
  voiceError,
  onInputChange,
  onSend,
  onSwitchMode,
  onReturnToFull,
  onToggleMicrophone,
  onToggleAudio,
  onStopSpeaking,
  onClearVoiceError,
  theme,
}: MiniPlayerProps) {

  // ======================================
  // ENVIO DE MENSAGEM
  // ======================================

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (input.trim() && !sending) {
      onSend();
    }
  }

  // ======================================
  // INTERFACE
  // ======================================

  return (
    <main className={`frigate-mini-player theme-${theme}`}>

      {/* CABEÇALHO */}

      <header className="mini-player-header">

        <div className="mini-player-brand">

          <div className="mini-player-anchor">
            <FrigateLogo />
          </div>

          <div className="mini-player-brand-text">
            <strong>FRIGATE</strong>
            <small>{assistantName}</small>
          </div>

        </div>

        <button
          type="button"
          className="mini-player-expand"
          onClick={onReturnToFull}
          title="Abrir janela completa"
          aria-label="Abrir janela completa"
        >
          <MiniIcon name="expand" size={19} />
        </button>

      </header>

      {/* ALTERNAR MODOS */}

      <nav className="mini-player-tabs">

        <button
          type="button"
          className={mode === "chat" ? "active" : ""}
          onClick={() => onSwitchMode("chat")}
          aria-pressed={mode === "chat"}
        >
          <span className="mini-tab-icon">
            <MiniIcon name="chat" size={17} />
          </span>

          Chat
        </button>

        <button
          type="button"
          className={mode === "voice" ? "active" : ""}
          onClick={() => onSwitchMode("voice")}
          aria-pressed={mode === "voice"}
        >
          <span className="mini-tab-icon">
            <MiniIcon name="voice" size={17} />
          </span>

          Voz
        </button>

      </nav>

      {/* ================================== */}
      {/* MODO CHAT */}
      {/* ================================== */}

      {mode === "chat" ? (

        <section className="mini-chat">

          <div className="mini-chat-messages">

            {messages.length === 0 ? (

              <div className="mini-chat-welcome">

                <div className="mini-chat-welcome-icon">
                  <FrigateLogo alt="" />
                </div>

                <strong>Olá, {username}!</strong>

                <p>
                  Converse com {assistantName} por aqui.
                </p>

              </div>

            ) : (

              messages.slice(-12).map((message) => (

                <article
                  key={message.id}
                  className={`mini-message ${message.role}`}
                >

                  <span>
                    {message.role === "assistant"
                      ? assistantName
                      : username}
                  </span>

                  <div>
                    <FormattedMessage
                      content={message.content}
                    />
                  </div>

                </article>

              ))

            )}

            {sending && (
              <div className="mini-thinking">
                {assistantName} está pensando...
              </div>
            )}

          </div>

          {/* CAMPO DE MENSAGEM */}

          <form
            className="mini-chat-composer"
            onSubmit={handleSubmit}
          >

            <textarea
              value={input}
              onChange={(event) =>
                onInputChange(event.target.value)
              }
              placeholder="Digite sua mensagem..."
              rows={1}
              disabled={sending}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />

            <button
              type="submit"
              disabled={!input.trim() || sending}
              title="Enviar mensagem"
              aria-label="Enviar mensagem"
            >
              <MiniIcon name="send" size={19} />
            </button>

          </form>

        </section>

      ) : (

        /* ================================== */
        /* MODO VOZ */
        /* ================================== */

        <section className="mini-voice">

          {/* ANIMAÇÃO CENTRAL */}

          <div
            className={`mini-voice-orb ${
              isSpeaking
                ? "speaking"
                : sending
                  ? "thinking"
                  : isListening
                    ? "listening"
                    : ""
            }`}
          >
            <span>
              <FrigateLogo alt="" />
            </span>
          </div>

          {/* STATUS */}

          <strong className="mini-voice-status">
            {voiceStatus}
          </strong>

          {/* LEGENDA DA CONVERSA */}

          <div className="mini-voice-caption">

            {voiceCaption ? (

              <FormattedMessage content={voiceCaption} />

            ) : (

              <p>
                {isListening
                  ? "Estou ouvindo você..."
                  : "Sua conversa aparecerá aqui."}
              </p>

            )}

          </div>

          {/* AVISOS DE ERRO */}

          {voiceError && (

            <div className="mini-voice-error">

              <span>{voiceError}</span>

              <button
                type="button"
                onClick={onClearVoiceError}
                aria-label="Fechar aviso"
              >
                <MiniIcon name="close" size={16} />
              </button>

            </div>

          )}

          {/* CONTROLES DE VOZ */}

          <div className="mini-voice-controls">

            {/* MICROFONE */}

            <button
              type="button"
              className={`mini-voice-control microphone ${
                microphoneEnabled ? "enabled" : ""
              }`}
              onClick={onToggleMicrophone}
              disabled={!microphoneSupported}
              aria-pressed={microphoneEnabled}
              title={
                microphoneEnabled
                  ? "Desativar microfone"
                  : "Ativar microfone"
              }
            >

              <span>
                <MiniIcon
                  name={
                    microphoneEnabled
                      ? "microphone"
                      : "microphone-off"
                  }
                />
              </span>

              <small>
                {microphoneEnabled
                  ? "Microfone ligado"
                  : "Microfone"}
              </small>

            </button>

            {/* ÁUDIO */}

            <button
              type="button"
              className={`mini-voice-control audio ${
                audioEnabled ? "enabled" : ""
              }`}
              onClick={onToggleAudio}
              disabled={!speechSupported}
              aria-pressed={audioEnabled}
              title={
                audioEnabled
                  ? "Desativar áudio"
                  : "Ativar áudio"
              }
            >

              <span>
                <MiniIcon
                  name={
                    audioEnabled
                      ? "volume"
                      : "volume-off"
                  }
                />
              </span>

              <small>
                {audioEnabled
                  ? "Áudio ligado"
                  : "Áudio"}
              </small>

            </button>

            {/* PARAR FALA */}

            {isSpeaking && (

              <button
                type="button"
                className="mini-voice-control stop"
                onClick={onStopSpeaking}
                title="Parar reprodução"
              >

                <span>
                  <MiniIcon name="stop" size={17} />
                </span>

                <small>Parar</small>

              </button>

            )}

          </div>

          {/* INSTRUÇÃO */}

          <p className="mini-voice-hint">
            Fale normalmente com {assistantName}.
          </p>

        </section>

      )}

    </main>
  );
}

export default MiniPlayer;
