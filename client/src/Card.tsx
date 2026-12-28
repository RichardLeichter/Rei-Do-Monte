// Cartas dos três estilos (Pop, Nanquim e Noturno): as figuras da corte,
// o coringa, o Ás e o verso são arte real recortada das folhas de estilo
// aprovadas, com o valor e o naipe desenhados nítidos por cima num chip
// de canto (legível em qualquer tamanho e sempre o naipe certo da carta).
// Só os números são desenhados em código na paleta do estilo.
import { createContext, useContext, useId, type CSSProperties, type ReactNode } from "react";
import popValete from "./assets/cards/pop-valete.webp";
import popRainha from "./assets/cards/pop-rainha.webp";
import popRei from "./assets/cards/pop-rei.webp";
import popCoringa from "./assets/cards/pop-coringa.webp";
import popAs from "./assets/cards/pop-as.webp";
import popVerso from "./assets/cards/pop-verso.webp";
import nanquimValete from "./assets/cards/nanquim-valete.webp";
import nanquimRainha from "./assets/cards/nanquim-rainha.webp";
import nanquimRei from "./assets/cards/nanquim-rei.webp";
import nanquimCoringa from "./assets/cards/nanquim-coringa.webp";
import nanquimAs from "./assets/cards/nanquim-as.webp";
import nanquimVerso from "./assets/cards/nanquim-verso.webp";
import noturnoValete from "./assets/cards/noturno-valete.webp";
import noturnoRainha from "./assets/cards/noturno-rainha.webp";
import noturnoRei from "./assets/cards/noturno-rei.webp";
import noturnoCoringa from "./assets/cards/noturno-coringa.webp";
import noturnoAs from "./assets/cards/noturno-as.webp";
import noturnoVerso from "./assets/cards/noturno-verso.webp";
import tacaPop from "./assets/taca-pop.webp";
import tacaNanquim from "./assets/taca-nanquim.webp";
import tacaNoturno from "./assets/taca-noturno.webp";
import logoPop from "./assets/logo-pop.webp";
import logoNanquim from "./assets/logo-nanquim.webp";
import logoNoturno from "./assets/logo-noturno.webp";

/** Estilo visual das cartas: Pop (monte), Nanquim ou Noturno (neon). */
export type CardTheme = "monte" | "nanquim" | "neon";
const CardThemeContext = createContext<CardTheme>("monte");
export function CardThemeProvider({ theme, children }: { theme: CardTheme; children: ReactNode }) {
  return <CardThemeContext.Provider value={theme}>{children}</CardThemeContext.Provider>;
}

/** Arte real por estilo: 11=Valete, 12=Rainha, 13=Rei, 14=Ás (medalhão
 *  grande aprovado), 15=Coringa. Valor e naipe vão desenhados por cima. */
const FACE_ART: Record<CardTheme, Record<number, string>> = {
  monte: { 11: popValete, 12: popRainha, 13: popRei, 14: popAs, 15: popCoringa },
  nanquim: { 11: nanquimValete, 12: nanquimRainha, 13: nanquimRei, 14: nanquimAs, 15: nanquimCoringa },
  neon: { 11: noturnoValete, 12: noturnoRainha, 13: noturnoRei, 14: noturnoAs, 15: noturnoCoringa },
};

/** Verso aprovado por estilo: Pop coroa amarela com raios, Nanquim
 *  medalhão de tinta, Noturno coroa neon. Vale pro baralho, pras cartas
 *  dos outros, pra distribuição e pras prévias de estilo. */
const BACK_ART: Record<CardTheme, string> = {
  monte: popVerso,
  nanquim: nanquimVerso,
  neon: noturnoVerso,
};

/** Taça do Campeonato aprovada por estilo: Pop dourada de quadrinhos,
 *  Nanquim gravura em medalhão de papel, Noturno neon. Recortada da folha
 *  de modelos com fundo transparente, igual às cartas. */
const TROPHY_ART: Record<CardTheme, string> = {
  monte: tacaPop,
  nanquim: tacaNanquim,
  neon: tacaNoturno,
};

/** Logo "REI DO MONTE" aprovada por estilo (primeiro modelo): Pop amarelo
 *  e rosa com coroa dourada, Nanquim gravura, Noturno neon. Recortada do
 *  painel com fundo transparente; letras conferidas nas três. */
const LOGO_ART: Record<CardTheme, string> = {
  monte: logoPop,
  nanquim: logoNanquim,
  neon: logoNoturno,
};

/** Logo do tema atual, pra home. */
export function LogoArt({ className, style }: { className?: string; style?: CSSProperties }) {
  const theme = useContext(CardThemeContext);
  return (
    <img
      src={LOGO_ART[theme]}
      alt="Rei do Monte"
      draggable={false}
      className={className}
      style={{ display: "block", objectFit: "contain", height: "auto", maxWidth: "100%", ...style }}
    />
  );
}

/** Taça do tema atual; `size` é a altura em px. */
export function TrophyArt({ size = 48, style }: { size?: number; style?: CSSProperties }) {
  const theme = useContext(CardThemeContext);
  return (
    <img
      src={TROPHY_ART[theme]}
      alt=""
      aria-hidden
      draggable={false}
      style={{
        display: "block",
        height: size,
        width: "auto",
        objectFit: "contain",
        filter: "drop-shadow(0 2px 0 rgba(10,10,10,0.35))",
        ...style,
      }}
    />
  );
}

export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export interface CardData {
  id: string;
  suit: Suit | null;
  rank: number;
}

export const SUIT_GLYPH: Record<Suit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};
export const SUIT_NAME: Record<Suit, string> = {
  spades: "espadas",
  hearts: "copas",
  diamonds: "ouros",
  clubs: "paus",
};
export function rankLabel(rank: number): string {
  return rank === 15 ? "★" : rank === 14 ? "A" : rank === 13 ? "K" : rank === 12 ? "Q" : rank === 11 ? "J" : String(rank);
}
export function cardName(card: CardData): string {
  if (card.suit === null) return "Coringa";
  return `${rankLabel(card.rank)} de ${SUIT_NAME[card.suit]}`;
}

const INK = "#141414";

function inkColor(card: CardData): string {
  if (card.suit === null) return "var(--deck-red)";
  return card.suit === "hearts" || card.suit === "diamonds" ? "var(--deck-red)" : "var(--deck-dark)";
}

// Standard pip layouts: [x%, y%, flipped]
const PIPS: Record<number, [number, number, boolean][]> = {
  2: [[50, 16, false], [50, 84, true]],
  3: [[50, 16, false], [50, 50, false], [50, 84, true]],
  4: [[30, 16, false], [70, 16, false], [30, 84, true], [70, 84, true]],
  5: [[30, 16, false], [70, 16, false], [50, 50, false], [30, 84, true], [70, 84, true]],
  6: [[30, 16, false], [70, 16, false], [30, 50, false], [70, 50, false], [30, 84, true], [70, 84, true]],
  7: [[30, 16, false], [70, 16, false], [50, 33, false], [30, 50, false], [70, 50, false], [30, 84, true], [70, 84, true]],
  8: [[30, 16, false], [70, 16, false], [50, 33, false], [30, 50, false], [70, 50, false], [50, 67, true], [30, 84, true], [70, 84, true]],
  9: [[34, 15, false], [66, 15, false], [34, 38, false], [66, 38, false], [50, 50, false], [34, 62, true], [66, 62, true], [34, 85, true], [66, 85, true]],
  10: [[34, 15, false], [66, 15, false], [50, 27, false], [34, 38, false], [66, 38, false], [34, 62, true], [66, 62, true], [50, 73, true], [34, 85, true], [66, 85, true]],
};

/** Raio pop art. */
export function Lightning({ size = 28, color = "var(--accent)", style }: { size?: number; color?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 40 64" width={size} height={size * 1.6} aria-hidden style={{ display: "block", overflow: "visible", ...style }}>
      <path d="M24 2 L4 38 H16 L10 62 L36 24 H22 Z" fill={color} stroke={INK} strokeWidth="3.2" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Coroa do Rei do Monte, redesenhada: cinco pontas com orbes, faixa com
 * joias, brilho no metal e sombra de tinta. Legível do chip do líder
 * (11px) até a tela do vencedor.
 */
export function CrownMark({
  size = 56,
  color = "var(--accent)",
  style,
}: {
  size?: number;
  color?: string;
  style?: CSSProperties;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg
      viewBox="0 0 120 88"
      width={size}
      height={size * 0.733}
      aria-hidden
      style={{ display: "block", overflow: "visible", ...style }}
    >
      <defs>
        <linearGradient id={`crown-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="38%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      {/* pontas */}
      <path
        d="M10 62 L16 22 L38 46 L60 14 L82 46 L104 22 L110 62 Z"
        fill={color}
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M10 62 L16 22 L38 46 L60 14 L82 46 L104 22 L110 62 Z" fill={`url(#crown-${gid})`} />
      {/* facetas */}
      <path d="M60 14 L60 62 M38 46 L44 62 M82 46 L76 62" stroke={INK} strokeWidth="2.6" opacity="0.35" fill="none" />
      <path d="M22 34 L30 52 M98 34 L90 52" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.65" fill="none" />
      {/* orbes das pontas */}
      <circle cx="16" cy="17" r="7" fill={color} stroke={INK} strokeWidth="4.4" />
      <circle cx="60" cy="9" r="8" fill={color} stroke={INK} strokeWidth="4.4" />
      <circle cx="104" cy="17" r="7" fill={color} stroke={INK} strokeWidth="4.4" />
      <circle cx="13.5" cy="14.5" r="2" fill="#ffffff" opacity="0.9" />
      <circle cx="57" cy="6" r="2.4" fill="#ffffff" opacity="0.9" />
      <circle cx="101.5" cy="14.5" r="2" fill="#ffffff" opacity="0.9" />
      {/* faixa com joias */}
      <rect x="10" y="62" width="100" height="15" rx="4" fill={color} stroke={INK} strokeWidth="5" />
      <rect x="10" y="62" width="100" height="15" rx="4" fill={`url(#crown-${gid})`} />
      <path d="M60 64.5 L66 69.5 L60 74.5 L54 69.5 Z" fill="var(--deck-red, #f43f5e)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <circle cx="34" cy="69.5" r="4" fill="var(--accent2, #ff6fa5)" stroke={INK} strokeWidth="2.6" />
      <circle cx="86" cy="69.5" r="4" fill="var(--accent2, #ff6fa5)" stroke={INK} strokeWidth="2.6" />
      <circle cx="20" cy="69.5" r="2.2" fill={INK} opacity="0.55" />
      <circle cx="100" cy="69.5" r="2.2" fill={INK} opacity="0.55" />
    </svg>
  );
}

/* ---------------- Frente / verso ---------------- */

const cardBase: CSSProperties = {
  position: "relative",
  width: "100%",
  aspectRatio: "5 / 7",
  borderRadius: "9cqw",
  overflow: "hidden",
  userSelect: "none",
  WebkitUserSelect: "none",
};

/** Contorno + relevo dos valores: tinta ao redor, luz no topo e sombra
 *  embaixo — o algarismo salta da carta em qualquer tamanho. */
const EMBOSS =
  "0.45cqw 0 0 #141414, -0.45cqw 0 0 #141414, 0 0.45cqw 0 #141414, 0 -0.45cqw 0 #141414, " +
  "0.32cqw 0.32cqw 0 #141414, -0.32cqw -0.32cqw 0 #141414, 0.32cqw -0.32cqw 0 #141414, -0.32cqw 0.32cqw 0 #141414, " +
  "-0.55cqw -0.7cqw 0 rgba(255,255,255,0.95), 0.8cqw 1cqw 0 rgba(20,20,20,0.30)";
const EMBOSS_SOFT =
  "0.35cqw 0 0 rgba(20,20,20,0.55), -0.35cqw 0 0 rgba(20,20,20,0.55), 0 0.35cqw 0 rgba(20,20,20,0.55), 0 -0.35cqw 0 rgba(20,20,20,0.55), " +
  "-0.45cqw -0.55cqw 0 rgba(255,255,255,0.85), 0.65cqw 0.8cqw 0 rgba(20,20,20,0.22)";

/** Moldura interna fina com cantos ornamentados (frente e verso). */
function InnerFrame({ light = false }: { light?: boolean }) {
  const stroke = light ? "rgba(255,255,255,0.8)" : "rgba(20,20,20,0.4)";
  const corner = (style: CSSProperties) => (
    <span
      aria-hidden
      style={{
        position: "absolute",
        width: "7cqw",
        height: "7cqw",
        borderColor: stroke,
        borderStyle: "solid",
        borderWidth: 0,
        ...style,
      }}
    />
  );
  return (
    <div aria-hidden style={{ position: "absolute", inset: "3.2%", border: `1.1cqw solid ${stroke}`, borderRadius: "6.5cqw", pointerEvents: "none", zIndex: 2 }}>
      {corner({ top: "-1.1cqw", left: "-1.1cqw", borderTopWidth: "2.2cqw", borderLeftWidth: "2.2cqw", borderTopLeftRadius: "6.5cqw" })}
      {corner({ top: "-1.1cqw", right: "-1.1cqw", borderTopWidth: "2.2cqw", borderRightWidth: "2.2cqw", borderTopRightRadius: "6.5cqw" })}
      {corner({ bottom: "-1.1cqw", left: "-1.1cqw", borderBottomWidth: "2.2cqw", borderLeftWidth: "2.2cqw", borderBottomLeftRadius: "6.5cqw" })}
      {corner({ bottom: "-1.1cqw", right: "-1.1cqw", borderBottomWidth: "2.2cqw", borderRightWidth: "2.2cqw", borderBottomRightRadius: "6.5cqw" })}
    </div>
  );
}

export function CardFace({ card }: { card: CardData }) {
  const theme = useContext(CardThemeContext);
  const ink = inkColor(card);
  const isJoker = card.suit === null;
  const isFace = card.rank >= 11 && card.rank <= 13;
  const isAce = card.rank === 14;
  const label = rankLabel(card.rank);
  const twoDigits = label.length > 1; // o 10: menor e condensado, inteiro no canto
  const art = isJoker || isFace || isAce ? FACE_ART[theme][card.rank] : undefined;
  // Valor + naipe desenhados sobre a arte, num chip que cobre o índice
  // impresso na folha e garante leitura (e o naipe certo) em qualquer tamanho.
  const artCorner = (pos: CSSProperties, flip = false) => (
    <div
      style={{
        position: "absolute", zIndex: 3, textAlign: "center", lineHeight: 1,
        background: "var(--deck-face)", color: ink,
        border: "2.4cqw solid #141414", borderRadius: "5cqw",
        padding: "2.2cqw 2.6cqw 2.6cqw", minWidth: "19cqw",
        boxShadow: "0 1.6cqw 0 rgba(10,10,10,0.45)",
        ...pos,
      }}
    >
      <div className="font-display" style={{ fontSize: "19cqw", whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ fontSize: "14.5cqw", lineHeight: 1.1 }}>{isJoker ? "★" : SUIT_GLYPH[card.suit as Suit]}</div>
      {flip && <span aria-hidden style={{ display: "none" }} />}
    </div>
  );
  const corner = (pos: CSSProperties, flip = false) => (
    <div style={{ position: "absolute", textAlign: "center", lineHeight: 1, zIndex: 3, ...pos }}>
      <div
        className="font-display"
        style={{
          fontSize: twoDigits ? "16.5cqw" : "21cqw",
          letterSpacing: twoDigits ? "-0.06em" : undefined,
          whiteSpace: "nowrap",
          // Condensa o 10 pra caber inteiro na faixa visível da mão
          // sobreposta, sem o 0 sumir atrás da carta vizinha.
          transform: twoDigits ? `scaleX(0.8)` : undefined,
          transformOrigin: flip ? "100% 50%" : "0% 50%",
          textShadow: EMBOSS,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: "15.5cqw", lineHeight: 1.08, textShadow: EMBOSS }}>{isJoker ? "★" : SUIT_GLYPH[card.suit as Suit]}</div>
    </div>
  );
  return (
    <div
      className="rdm-card"
      style={{
        ...cardBase,
        background:
          "linear-gradient(115deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 38%), radial-gradient(circle, color-mix(in srgb, #141414 9%, transparent) 1px, transparent 1.5px) 0 0 / 8px 8px, linear-gradient(155deg, var(--deck-face) 0%, var(--deck-face-2) 100%)",
        border: "3cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55), inset 0 0 0 1.2cqw rgba(255,255,255,0.7)",
        color: ink,
      }}
    >
      <InnerFrame />
      {art ? (
        <>
          {artCorner({ top: "3.5%", left: "3.5%" })}
          {artCorner({ bottom: "3.5%", right: "3.5%", transform: "rotate(180deg)" }, true)}
        </>
      ) : (
        <>
          {corner({ top: "4.5%", left: "5.5%" })}
          {corner({ bottom: "4.5%", right: "5.5%", transform: "rotate(180deg)" }, true)}
        </>
      )}

      {art && (
        <img
          src={art}
          alt=""
          draggable={false}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      )}

      {!isJoker && !isAce && !isFace && card.suit && (
        <>
          {/* marca d'água central discreta */}
          <div
            aria-hidden
            style={{
              position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "58cqw", lineHeight: 1, opacity: 0.07, pointerEvents: "none",
            }}
          >
            {SUIT_GLYPH[card.suit]}
          </div>
          {(PIPS[card.rank] ?? []).map(([x, y, flipped], i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: `${x}%`,
                top: `${y}%`,
                transform: `translate(-50%, -50%)${flipped ? " rotate(180deg)" : ""}`,
                fontSize: card.rank >= 9 ? "21cqw" : "25cqw",
                lineHeight: 1,
                textShadow: EMBOSS_SOFT,
              }}
            >
              {SUIT_GLYPH[card.suit as Suit]}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function CardBack() {
  const theme = useContext(CardThemeContext);
  return (
    <div
      className="rdm-card"
      style={{
        ...cardBase,
        background: "var(--deck-back)",
        border: "3cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55), inset 0 0 0 1.2cqw rgba(255,255,255,0.55)",
      }}
    >
      <img
        src={BACK_ART[theme]}
        alt=""
        draggable={false}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
      />
      {/* brilho leve por cima da arte, igual ao acabamento da frente */}
      <div
        aria-hidden
        style={{
          position: "absolute", inset: 0, pointerEvents: "none",
          background: "linear-gradient(115deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 42%)",
        }}
      />
    </div>
  );
}

/** Sized wrapper: card scales with its width via container-query units. */
export function SizedCard({ width, children, style }: { width: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ width, flexShrink: 0, containerType: "inline-size", ...style }}>{children}</div>
  );
}
