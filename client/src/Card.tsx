// Cartas desenhadas em código — pop art de quadrinhos: cores chapadas,
// contorno preto grosso, meio-tom discreto, raios e onda rosa.
// Valor e naipe sempre legíveis; a paleta muda com o estilo escolhido.
import type { CSSProperties } from "react";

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
const SKIN = "#f6cf9f";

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

/** Coroa simples de tinta. */
export function CrownMark({ size = 56, color = "var(--accent)" }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 100 74" width={size} height={size * 0.74} aria-hidden style={{ display: "block", overflow: "visible" }}>
      <path d="M6 54 L12 18 L34 40 L50 10 L66 40 L88 18 L94 54 Z" fill={color} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      <rect x="6" y="54" width="88" height="10" rx="3" fill={color} stroke={INK} strokeWidth="4.5" />
      <circle cx="12" cy="14" r="6.5" fill={color} stroke={INK} strokeWidth="4" />
      <circle cx="50" cy="7" r="7" fill={color} stroke={INK} strokeWidth="4" />
      <circle cx="88" cy="14" r="6.5" fill={color} stroke={INK} strokeWidth="4" />
    </svg>
  );
}

/* ---------------- Figuras da corte (chapadas, tinta grossa) ---------------- */

function CourtFigure({ rank, suit, ink }: { rank: number; suit: Suit; ink: string }) {
  const glyph = SUIT_GLYPH[suit];
  const isK = rank === 13;
  const isQ = rank === 12;
  return (
    <svg viewBox="0 0 100 134" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden>
      {/* manto */}
      <path d="M12 134 C14 106 26 94 50 94 C74 94 86 106 88 134 Z" fill={ink} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M68 98 C78 104 84 116 86 134 L70 134 C70 120 69 108 68 98Z" fill="#000" opacity="0.18" />
      {/* gola */}
      {isQ ? (
        <path d="M34 96 L50 114 L66 96 L60 92 L50 102 L40 92 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      ) : (
        <path d="M32 94 L50 116 L68 94 L74 100 L50 128 L26 100 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      )}
      <circle cx="50" cy="124" r="9.5" fill="var(--deck-face)" stroke={INK} strokeWidth="3" />
      <text x="50" y="129.5" textAnchor="middle" fontSize="13" fontWeight="900" fill={ink}>{glyph}</text>

      {/* cabelo da rainha */}
      {isQ && (
        <path
          d="M50 22 C28 22 20 40 22 62 C23 78 18 88 14 96 C24 92 28 96 30 88 C32 98 40 100 42 92 L58 92 C60 100 68 98 70 88 C72 96 76 92 86 96 C82 88 77 78 78 62 C80 40 72 22 50 22Z"
          fill="var(--deck-accent2)"
          stroke={INK}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      )}

      {/* rosto */}
      <ellipse cx="50" cy="60" rx="19" ry="23" fill={SKIN} stroke={INK} strokeWidth="3.5" />
      <path d="M62 42 C68 50 69 66 64 78 C68 64 67 52 62 42Z" fill="#e0aa72" opacity="0.75" />

      {isK && (
        <>
          <path d="M32 62 C32 82 40 94 50 94 C60 94 68 82 68 62 C64 74 58 78 50 78 C42 78 36 74 32 62Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M40 72 Q50 67 60 72 Q55 76 50 74 Q45 76 40 72Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M28 40 L33 14 L45 30 L50 10 L55 30 L67 14 L72 40 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <rect x="28" y="38" width="44" height="8" rx="3" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.5" />
          <circle cx="33" cy="11" r="4.5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="50" cy="7" r="5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="67" cy="11" r="4.5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <text x="50" y="45.5" textAnchor="middle" fontSize="9" fontWeight="900" fill={ink}>{glyph}</text>
          <path d="M36 52 l9 2 M64 52 l-9 2" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <circle cx="41" cy="58" r="2.4" fill={INK} />
          <circle cx="59" cy="58" r="2.4" fill={INK} />
          <path d="M50 58 q3 6 0 9" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      )}

      {isQ && (
        <>
          <path d="M34 42 Q50 26 66 42 L62 34 Q50 24 38 34 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="50" cy="28" r="5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <text x="50" y="32" textAnchor="middle" fontSize="8" fontWeight="900" fill={ink}>{glyph}</text>
          <path d="M35 54 q6 -4 11 0 M54 54 q6 -4 11 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <circle cx="41" cy="57" r="2.4" fill={INK} />
          <circle cx="59" cy="57" r="2.4" fill={INK} />
          <path d="M50 58 q2.5 5 0 8" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M43 72 Q50 68 57 72 Q50 78 43 72Z" fill="var(--deck-red)" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="37" cy="67" r="3.4" fill="var(--deck-accent2)" opacity="0.55" />
          <circle cx="63" cy="67" r="3.4" fill="var(--deck-accent2)" opacity="0.55" />
          <circle cx="31" cy="66" r="3" fill="var(--deck-accent)" stroke={INK} strokeWidth="2.2" />
          <circle cx="69" cy="66" r="3" fill="var(--deck-accent)" stroke={INK} strokeWidth="2.2" />
        </>
      )}

      {!isK && !isQ && (
        <>
          <path
            d="M50 40 C34 40 22 30 18 12 C30 20 40 18 46 8 C44 2 47 -2 50 -2 C53 -2 56 2 54 8 C60 18 70 20 82 12 C78 30 66 40 50 40Z"
            fill="var(--deck-accent2)"
            stroke={INK}
            strokeWidth="3.5"
            strokeLinejoin="round"
            transform="translate(0 6)"
          />
          <circle cx="17" cy="17" r="5.5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="50" cy="3" r="5.5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="83" cy="17" r="5.5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <rect x="32" y="42" width="36" height="7" rx="3.5" fill="var(--deck-dark)" stroke={INK} strokeWidth="3" />
          <path d="M35 56 q6 -4 11 0" stroke={INK} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <circle cx="41" cy="59" r="2.4" fill={INK} />
          <path d="M54 58 q5 3 11 0" stroke={INK} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M50 58 q3 6 0 9" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M39 71 Q50 82 61 71 Q50 76 39 71Z" fill="#fff" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
          <circle cx="36" cy="66" r="3.2" fill="var(--deck-accent2)" opacity="0.6" />
          <circle cx="64" cy="66" r="3.2" fill="var(--deck-accent2)" opacity="0.6" />
          <path
            d="M28 90 q5 -8 11 -2 q4 -9 11 -3 q7 -6 11 3 q6 -6 11 2 q-4 8 -12 6 q-10 4 -20 0 q-8 2 -12 -6Z"
            fill="var(--deck-face)"
            stroke={INK}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

function JokerFigure() {
  return (
    <svg viewBox="0 0 100 120" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden>
      <path d="M14 118 L30 92 L42 112 L50 90 L58 112 L70 92 L86 118 Z" fill="var(--deck-accent2)" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M30 92 L42 112 L50 90 L44 118 L26 118 Z" fill="var(--deck-accent)" opacity="0.9" />
      <ellipse cx="50" cy="62" rx="24" ry="30" fill="#fffaf0" stroke={INK} strokeWidth="3.5" />
      <path
        d="M50 38 C32 38 18 26 13 6 C27 15 38 13 45 2 C43 -4 46 -8 50 -8 C54 -8 57 -4 55 2 C62 13 73 15 87 6 C82 26 68 38 50 38Z"
        fill="var(--deck-accent2)"
        stroke={INK}
        strokeWidth="3.5"
        strokeLinejoin="round"
        transform="translate(0 10)"
      />
      <circle cx="12" cy="15" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
      <circle cx="50" cy="1" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
      <circle cx="88" cy="15" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
      <rect x="28" y="44" width="44" height="8" rx="4" fill="var(--deck-dark)" stroke={INK} strokeWidth="3" />
      <text x="38" y="66" textAnchor="middle" fontSize="15" fontWeight="900" fill="var(--deck-dark)">★</text>
      <text x="62" y="66" textAnchor="middle" fontSize="15" fontWeight="900" fill="var(--deck-red)">★</text>
      <path d="M50 64 q3.5 7 0 10" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M34 79 Q50 96 66 79 Q50 86 34 79Z" fill="#fff" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M43 84 v4 M50 86 v4 M57 84 v4" stroke={INK} strokeWidth="1.8" />
      <circle cx="33" cy="73" r="4" fill="var(--deck-accent2)" opacity="0.65" />
      <circle cx="67" cy="73" r="4" fill="var(--deck-accent2)" opacity="0.65" />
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

const archStyle: CSSProperties = {
  position: "absolute",
  inset: "11% 15%",
  border: "2.6cqw solid #141414",
  borderRadius: "46% 46% 10% 10% / 30% 30% 7% 7%",
  overflow: "hidden",
  background:
    "radial-gradient(circle, color-mix(in srgb, var(--deck-accent2) 38%, transparent) 1.3px, transparent 1.8px) 0 0 / 7px 7px, linear-gradient(165deg, var(--deck-face) 0%, var(--deck-face-2) 100%)",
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

export function CardFace({ card }: { card: CardData }) {
  const ink = inkColor(card);
  const isJoker = card.suit === null;
  const isFace = card.rank >= 11 && card.rank <= 13;
  const isAce = card.rank === 14;
  const label = rankLabel(card.rank);
  const twoDigits = label.length > 1; // o 10: menor e condensado, inteiro no canto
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
      style={{
        ...cardBase,
        background:
          "radial-gradient(circle, color-mix(in srgb, #141414 10%, transparent) 1px, transparent 1.5px) 0 0 / 8px 8px, linear-gradient(155deg, var(--deck-face) 0%, var(--deck-face-2) 100%)",
        border: "3cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55)",
        color: ink,
      }}
    >
      {corner({ top: "4%", left: "5%" })}
      {corner({ bottom: "4%", right: "5%", transform: "rotate(180deg)" }, true)}

      {isJoker && (
        <div style={archStyle}>
          <div style={{ position: "absolute", inset: "6% 8% 16%" }}>
            <JokerFigure />
          </div>
          <div
            className="font-display"
            style={{
              position: "absolute", left: 0, right: 0, bottom: "4%", textAlign: "center",
              fontSize: "12.5cqw", letterSpacing: "0.04em", whiteSpace: "nowrap", color: "var(--deck-red)", textShadow: EMBOSS_SOFT,
            }}
          >
            CORINGA
          </div>
        </div>
      )}

      {isAce && card.suit && (
        <div style={archStyle}>
          <svg viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            <path d="M62 6 L30 62 H46 L38 104 L78 44 H58 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" strokeLinejoin="round" opacity="0.95" />
            <path d="M0 118 Q16 104 32 116 T64 116 T100 110 V140 H0 Z" fill="var(--deck-accent2)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", paddingBottom: "12%" }}>
            <span style={{ fontSize: "62cqw", lineHeight: 1, textShadow: EMBOSS_SOFT }}>
              {SUIT_GLYPH[card.suit]}
            </span>
          </div>
        </div>
      )}

      {isFace && card.suit && (
        <div style={archStyle}>
          <div style={{ position: "absolute", inset: "3% 6% 0" }}>
            <CourtFigure rank={card.rank} suit={card.suit} ink={ink} />
          </div>
        </div>
      )}

      {!isJoker && !isAce && !isFace && card.suit && (
        <>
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
  return (
    <div
      style={{
        ...cardBase,
        background: "var(--deck-back)",
        border: "3cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55)",
      }}
    >
      <svg viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        {/* meio-tom */}
        {Array.from({ length: 7 }).map((_, r) =>
          Array.from({ length: 5 }).map((_, c) => (
            <circle key={`${r}-${c}`} cx={10 + c * 20 + (r % 2) * 10} cy={10 + r * 19} r="1.6" fill="#ffffff" opacity="0.28" />
          )),
        )}
        {/* raios */}
        <path d="M30 4 L8 44 H19 L13 70 L40 28 H27 Z" fill="var(--deck-bolt)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M84 10 L68 38 H76 L71 56 L92 24 H82 Z" fill="var(--deck-bolt)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
        {/* barbatana */}
        <path d="M38 108 C44 76 58 58 82 46 C72 70 72 90 80 108 Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M52 92 C57 74 66 62 78 54" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
        {/* onda rosa */}
        <path
          d="M0 112 Q12 98 25 110 T50 110 T75 110 T100 104 V140 H0 Z"
          fill="var(--deck-wave)"
          stroke={INK}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <path d="M8 126 q6 -6 12 0 M38 130 q6 -6 12 0 M68 126 q6 -6 12 0" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" opacity="0.65" />
        {/* respingos */}
        <circle cx="18" cy="86" r="2.2" fill="var(--deck-wave)" stroke={INK} strokeWidth="1.4" />
        <circle cx="88" cy="76" r="1.8" fill="var(--deck-wave)" stroke={INK} strokeWidth="1.2" />
        <circle cx="26" cy="66" r="1.5" fill="#ffffff" opacity="0.8" />
      </svg>
      <div
        className="font-display"
        style={{
          position: "absolute", left: 0, right: 0, top: "52%", textAlign: "center",
          fontSize: "12cqw", letterSpacing: "0.02em", whiteSpace: "nowrap",
          color: "#ffffff", textShadow: "1.2cqw 1.2cqw 0 #141414",
        }}
      >
        REI DO MONTE
      </div>
      <div style={{ position: "absolute", inset: "4.5%", border: "1.8cqw solid rgba(255,255,255,0.75)", borderRadius: "6cqw", pointerEvents: "none" }} />
    </div>
  );
}

/** Sized wrapper: card scales with its width via container-query units. */
export function SizedCard({ width, children, style }: { width: number; children: React.ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ width, flexShrink: 0, containerType: "inline-size", ...style }}>{children}</div>
  );
}
