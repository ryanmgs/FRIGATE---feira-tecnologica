
import { useEffect, useRef, useState } from "react";
import FrigateLogo from "./FrigateLogo";
import "./LoadingScreen.css";

type LoadingScreenProps = {
  ready: boolean;
  onComplete: () => void;
};

export default function LoadingScreen({
  ready,
  onComplete,
}: LoadingScreenProps) {
  const [leaving, setLeaving] = useState(false);

  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!ready) {
      setLeaving(false);
      return;
    }

    setLeaving(true);

    const timer = window.setTimeout(() => {
      onCompleteRef.current();
    }, 1150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [ready]);

  return (
    <div
      className={`frigate-loading-screen ${
        leaving ? "is-leaving" : ""
      }`}
      role="status"
      aria-live="polite"
      aria-busy={!ready}
    >
      <div className="loading-background-glow" />

      <div className="loading-content">
        <div className="loading-logo-frame">
          <div className="loading-logo-ring" />
          <FrigateLogo alt="Logo do FRIGATE" />
        </div>

        <h1>FRIGATE</h1>

        <p className="loading-subtitle">
          Seu assistente pessoal
        </p>

        <div className="loading-progress">
          <span />
        </div>

        <p className="loading-status">
          {ready
            ? "Tudo pronto. Bem-vindo!"
            : "Preparando seu ambiente..."}
        </p>
      </div>

      {/* ONDAS ANIMADAS NA BASE */}

      <div className="loading-waves" aria-hidden="true">
        <svg
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
        >
          <path
            className="loading-wave wave-back"
            d="M0 150 C180 90 300 210 480 155 C670 95 780 210 960 150 C1140 90 1270 205 1440 140 L1440 320 L0 320 Z"
          />

          <path
            className="loading-wave wave-middle"
            d="M0 190 C180 130 300 245 500 185 C690 125 820 245 1010 185 C1190 125 1300 240 1440 180 L1440 320 L0 320 Z"
          />

          <path
            className="loading-wave wave-front"
            d="M0 220 C180 170 330 275 520 220 C720 160 850 275 1040 220 C1220 165 1320 275 1440 215 L1440 320 L0 320 Z"
          />
        </svg>
      </div>

      {/* ONDA QUE FAZ A TRANSIÇÃO PARA A APLICAÇÃO */}

      <div
        className="loading-wave-curtain"
        aria-hidden="true"
      />
    </div>
  );
}
