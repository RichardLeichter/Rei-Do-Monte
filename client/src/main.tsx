import { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";

const spaceQueryClient = new QueryClient();
import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";


const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// Last line of defense: a render crash shows a retry screen, never a
// black page.
class BootBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        style={{
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          padding: 24,
          textAlign: "center",
          backgroundColor: "#1296e0",
          backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.16) 1.3px, transparent 1.8px)",
          backgroundSize: "14px 14px",
          color: "#ffffff",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <svg viewBox="0 0 100 74" width="76" height="56" aria-hidden="true" style={{ overflow: "visible" }}>
          <path d="M6 54 L12 18 L34 40 L50 10 L66 40 L88 18 L94 54 Z" fill="#ffd21f" stroke="#141414" strokeWidth="4.5" strokeLinejoin="round" />
          <rect x="6" y="54" width="88" height="10" rx="3" fill="#ffd21f" stroke="#141414" strokeWidth="4.5" />
          <circle cx="12" cy="14" r="6.5" fill="#ffd21f" stroke="#141414" strokeWidth="4" />
          <circle cx="50" cy="7" r="7" fill="#ffd21f" stroke="#141414" strokeWidth="4" />
          <circle cx="88" cy="14" r="6.5" fill="#ffd21f" stroke="#141414" strokeWidth="4" />
        </svg>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 900, textTransform: "uppercase", color: "#ffd21f", textShadow: "3px 3px 0 #141414", transform: "rotate(-1deg)" }}>
          Rei do Monte
        </h1>
        <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "rgba(255,255,255,0.88)", maxWidth: 320 }}>
          Algo travou ao abrir o jogo. Toque para tentar de novo.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: "14px 28px",
            fontSize: 17,
            fontWeight: 900,
            textTransform: "uppercase",
            color: "#141414",
            background: "#ffd21f",
            border: "3px solid #141414",
            borderRadius: 16,
            boxShadow: "5px 5px 0 rgba(10,5,18,0.55)",
            cursor: "pointer",
          }}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
}

// If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
// wrapping the app (every space shares the SDK's QueryClient), and keep
// BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
// attribute on the outer div. The SDK styles select on
// `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
// insets (notches, gesture bars, etc.), correct viewport sizing, and the
// hosting header/chrome offsets — dropping either breaks layout silently.
createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={spaceQueryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <BootBoundary>
          <App />
        </BootBoundary>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
