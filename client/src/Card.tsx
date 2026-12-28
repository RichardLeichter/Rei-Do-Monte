// Cartas desenhadas em código, fiéis à capa do documento de contexto:
// verso chapado (amarelo no padrão) com a coroa preta desenhada no
// centro e borda preta grossa; frente rosa chiclete com degradê
// amarelo no topo, meio-tom e tinta grossa, com figuras da corte
// ilustradas e números em relevo. As cores seguem a paleta de cada
// tema; no Nanquim vira tinta e papel com destaques pontuais.
import { useId, type CSSProperties, type ReactNode } from "react";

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
const SKIN = "var(--deck-skin, #f6cf9f)";
const SKIN_SHADE = "var(--deck-skin-shade, #e3ac74)";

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

/* ---------------- Figuras da corte ----------------
   Bustos ilustrados com tinta grossa, sombra chapada, hachura leve e
   o naipe costurado no manto. Cada figura tem silhueta própria:
   Rei de barba e cetro, Rainha de cabelo solto e tiara, Valete de
   chapéu com pluma. */

function Hatch({ d, opacity = 0.28 }: { d: string; opacity?: number }) {
  return <path d={d} stroke={INK} strokeWidth="1.7" strokeLinecap="round" fill="none" opacity={opacity} />;
}

function CourtFigure({ rank, suit, ink }: { rank: number; suit: Suit; ink: string }) {
  const glyph = SUIT_GLYPH[suit];
  const isK = rank === 13;
  const isQ = rank === 12;
  return (
    <svg viewBox="0 0 100 150" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden>
      {/* manto */}
      <path d="M8 150 C10 118 24 102 50 102 C76 102 90 118 92 150 Z" fill={ink} stroke={INK} strokeWidth="3.6" strokeLinejoin="round" />
      <path d="M72 106 C84 114 90 130 91 150 L74 150 C74 134 73 119 72 106Z" fill="#000" opacity="0.2" />
      <path d="M16 132 C22 118 32 110 42 106 C34 116 28 130 26 150 L12 150 C12 143 13 137 16 132Z" fill="#fff" opacity="0.14" />
      {/* naipes costurados no manto */}
      <text x="24" y="140" textAnchor="middle" fontSize="11" fontWeight="900" fill="#ffffff" opacity="0.4">{glyph}</text>
      <text x="76" y="140" textAnchor="middle" fontSize="11" fontWeight="900" fill="#ffffff" opacity="0.4">{glyph}</text>
      <Hatch d="M64 122 l7 10 M60 128 l6 9" opacity={0.22} />

      {/* gola de arminho (Rei/Valete) ou decote com colar (Rainha) */}
      {isQ ? (
        <>
          <path d="M32 104 L50 126 L68 104 L62 99 L50 112 L38 99 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M38 100 Q50 110 62 100" fill="none" stroke={INK} strokeWidth="2.4" />
          <circle cx="43" cy="104.5" r="2.2" fill="#fff" stroke={INK} strokeWidth="1.6" />
          <circle cx="50" cy="106.5" r="2.6" fill="var(--deck-accent2)" stroke={INK} strokeWidth="1.8" />
          <circle cx="57" cy="104.5" r="2.2" fill="#fff" stroke={INK} strokeWidth="1.6" />
        </>
      ) : (
        <>
          <path d="M28 102 L50 128 L72 102 L79 109 L50 142 L21 109 Z" fill="var(--deck-face)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="38" cy="112" r="1.9" fill={INK} />
          <circle cx="62" cy="112" r="1.9" fill={INK} />
          <circle cx="44" cy="122" r="1.9" fill={INK} />
          <circle cx="56" cy="122" r="1.9" fill={INK} />
          <circle cx="50" cy="132" r="1.9" fill={INK} />
        </>
      )}
      {/* medalhão com o naipe */}
      <circle cx="50" cy="138" r="10" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
      <circle cx="50" cy="138" r="10" fill="none" stroke="#fff" strokeWidth="1.6" opacity="0.5" strokeDasharray="3 4" />
      <text x="50" y="143.5" textAnchor="middle" fontSize="13" fontWeight="900" fill={ink}>{glyph}</text>

      {/* cabelo da Rainha, solto em ondas */}
      {isQ && (
        <>
          <path
            d="M50 24 C27 24 18 44 20 68 C21 86 15 96 10 106 C20 102 25 107 27 98 C29 109 38 111 40 101 L60 101 C62 111 71 109 73 98 C75 107 80 102 90 106 C85 96 79 86 80 68 C82 44 73 24 50 24Z"
            fill="var(--deck-accent2)"
            stroke={INK}
            strokeWidth="3.6"
            strokeLinejoin="round"
          />
          <path d="M30 40 C26 56 27 74 31 90 M70 40 C74 56 73 74 69 90 M40 30 C36 44 36 58 38 72" fill="none" stroke={INK} strokeWidth="2.2" opacity="0.35" strokeLinecap="round" />
          <path d="M26 52 C24 66 25 80 28 92" fill="none" stroke="#fff" strokeWidth="2.6" opacity="0.5" strokeLinecap="round" />
        </>
      )}

      {/* pescoço e rosto */}
      <rect x="43" y="84" width="14" height="16" rx="5" fill={SKIN_SHADE} stroke={INK} strokeWidth="3" />
      <ellipse cx="50" cy="62" rx="20" ry="25" fill={SKIN} stroke={INK} strokeWidth="3.6" />
      <path d="M63 42 C70 52 71 70 65 84 C70 68 69 53 63 42Z" fill={SKIN_SHADE} opacity="0.8" />
      <ellipse cx="30" cy="64" rx="3.6" ry="5.5" fill={SKIN} stroke={INK} strokeWidth="2.8" />
      <ellipse cx="70" cy="64" rx="3.6" ry="5.5" fill={SKIN} stroke={INK} strokeWidth="2.8" />

      {isK && (
        <>
          {/* barba cheia com fios */}
          <path d="M31 62 C30 86 39 100 50 100 C61 100 70 86 69 62 C65 76 58 81 50 81 C42 81 35 76 31 62Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M38 84 q2 7 5 10 M50 86 v11 M62 84 q-2 7 -5 10" stroke="#fff" strokeWidth="2" fill="none" opacity="0.35" strokeLinecap="round" />
          {/* bigode */}
          <path d="M38 76 Q50 69 62 76 Q56 81 50 78.5 Q44 81 38 76Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
          {/* coroa do Rei */}
          <path d="M27 44 L32 15 L44 32 L50 11 L56 32 L68 15 L73 44 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.6" strokeLinejoin="round" />
          <path d="M50 11 L50 44 M44 32 L46 44 M56 32 L54 44" stroke={INK} strokeWidth="2" opacity="0.3" fill="none" />
          <rect x="27" y="42" width="46" height="9" rx="3.5" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.6" />
          <circle cx="32" cy="12" r="4.8" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="50" cy="8" r="5.4" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="68" cy="12" r="4.8" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <text x="50" y="49.5" textAnchor="middle" fontSize="9.5" fontWeight="900" fill={ink}>{glyph}</text>
          <circle cx="37" cy="46.5" r="2.4" fill="var(--deck-accent2)" stroke={INK} strokeWidth="1.8" />
          <circle cx="63" cy="46.5" r="2.4" fill="var(--deck-accent2)" stroke={INK} strokeWidth="1.8" />
          {/* olhar de rei */}
          <path d="M34 56 l11 2.5 M66 56 l-11 2.5" stroke={INK} strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="40.5" cy="62" r="2.6" fill={INK} />
          <circle cx="59.5" cy="62" r="2.6" fill={INK} />
          <circle cx="41.4" cy="61" r="0.9" fill="#fff" />
          <circle cx="60.4" cy="61" r="0.9" fill="#fff" />
          <path d="M50 61 q3.5 7 0 10.5" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          {/* cetro */}
          <path d="M86 150 L84 96" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <path d="M86 150 L84 96" stroke="var(--deck-accent)" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="84" cy="88" r="8" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.2" />
          <text x="84" y="92.5" textAnchor="middle" fontSize="10" fontWeight="900" fill={ink}>{glyph}</text>
        </>
      )}

      {isQ && (
        <>
          {/* tiara com joia do naipe */}
          <path d="M31 46 Q50 26 69 46 L64 35 Q50 23 36 35 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.2" strokeLinejoin="round" />
          <circle cx="50" cy="29" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <text x="50" y="33.5" textAnchor="middle" fontSize="9" fontWeight="900" fill={ink}>{glyph}</text>
          <circle cx="38" cy="37" r="2.6" fill="var(--deck-accent2)" stroke={INK} strokeWidth="2" />
          <circle cx="62" cy="37" r="2.6" fill="var(--deck-accent2)" stroke={INK} strokeWidth="2" />
          {/* sobrancelhas, cílios e olhar */}
          <path d="M34 56 q6.5 -4.5 12 0 M54 56 q6.5 -4.5 12 0" stroke={INK} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M35 62 l-3 -2.5 M65 62 l3 -2.5" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="40.5" cy="61" r="2.7" fill={INK} />
          <circle cx="59.5" cy="61" r="2.7" fill={INK} />
          <circle cx="41.4" cy="60" r="0.95" fill="#fff" />
          <circle cx="60.4" cy="60" r="0.95" fill="#fff" />
          <path d="M50 61 q3 6 0 9.5" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          {/* boca e bochechas */}
          <path d="M42 78 Q50 73.5 58 78 Q50 85 42 78Z" fill="var(--deck-red)" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M45 77.5 Q50 76 55 77.5" stroke="#fff" strokeWidth="1.8" fill="none" opacity="0.7" strokeLinecap="round" />
          <circle cx="36" cy="71" r="3.8" fill="var(--deck-accent2)" opacity="0.55" />
          <circle cx="64" cy="71" r="3.8" fill="var(--deck-accent2)" opacity="0.55" />
          {/* brincos */}
          <circle cx="29.5" cy="72" r="3.2" fill="var(--deck-accent)" stroke={INK} strokeWidth="2.4" />
          <circle cx="70.5" cy="72" r="3.2" fill="var(--deck-accent)" stroke={INK} strokeWidth="2.4" />
          {/* leque com o naipe */}
          <path d="M78 150 L70 116 A20 20 0 0 1 96 122 Z" fill="var(--deck-face)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M78 150 L82 120 M78 150 L90 126" stroke={INK} strokeWidth="1.8" opacity="0.4" />
          <text x="84" y="132" textAnchor="middle" fontSize="12" fontWeight="900" fill={ink}>{glyph}</text>
        </>
      )}

      {!isK && !isQ && (
        <>
          {/* chapéu do Valete com pluma */}
          <path
            d="M50 44 C33 44 20 33 15 14 C28 23 39 21 45 10 C43 3 46 -1 50 -1 C54 -1 57 3 55 10 C61 21 72 23 85 14 C80 33 67 44 50 44Z"
            fill="var(--deck-accent2)"
            stroke={INK}
            strokeWidth="3.6"
            strokeLinejoin="round"
            transform="translate(0 8)"
          />
          <path d="M50 16 C44 26 42 36 43 46 M62 20 C66 30 67 38 66 46" stroke={INK} strokeWidth="2" fill="none" opacity="0.3" transform="translate(0 8)" />
          <circle cx="14" cy="21" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="50" cy="6" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <circle cx="86" cy="21" r="6" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" />
          <rect x="30" y="46" width="40" height="8" rx="4" fill="var(--deck-dark)" stroke={INK} strokeWidth="3.2" />
          <text x="50" y="53" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="var(--deck-accent)">{glyph}</text>
          {/* piscada e sorriso */}
          <path d="M34 60 q6.5 -4.5 12 0" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="40.5" cy="64" r="2.6" fill={INK} />
          <circle cx="41.4" cy="63" r="0.9" fill="#fff" />
          <path d="M54 63 q6 3.5 12 0" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M50 63 q3.5 6.5 0 10" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M38 78 Q50 90 62 78 Q50 83.5 38 78Z" fill="#fff" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M45 82.5 v3 M55 82.5 v3" stroke={INK} strokeWidth="1.6" />
          <circle cx="35" cy="72" r="3.6" fill="var(--deck-accent2)" opacity="0.6" />
          <circle cx="65" cy="72" r="3.6" fill="var(--deck-accent2)" opacity="0.6" />
          {/* gola franzida */}
          <path
            d="M26 98 q5 -9 12 -2.5 q4.5 -10 12 -3.5 q7.5 -6.5 12 3.5 q7 -6.5 12 2.5 q-4.5 9 -13 7 q-11 4.5 -22 0 q-8.5 2 -13 -7Z"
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

/** Estrela de 5 pontas centrada em (cx, cy) — olhos e enfeites do coringa. */
function starPath(cx: number, cy: number, r: number, rot = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.46;
    const a = ((rot + i * 36) * Math.PI) / 180;
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return `M${pts.join(" L")} Z`;
}

/**
 * Coringa redesenhado no nível das figuras da corte: busto ilustrado com
 * tinta grossa, chapéu de três pontas (vermelha, amarela e azul) com
 * guizos dourados, olhos de estrela, gola franzida e roupa partida em
 * duas cores com estrelas e naipes. Silhueta e rosto grandes pra ler
 * bem até na carta pequena da mão; no Nanquim as três cores do chapéu
 * são justamente os destaques do tema.
 */
function JokerFigure() {
  return (
    <svg viewBox="0 0 100 140" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden>
      {/* roupa partida: metade vermelha, metade azul, losango amarelo */}
      <path d="M6 150 C8 124 22 108 50 108 L50 150 Z" fill="var(--deck-red)" stroke={INK} strokeWidth="3.6" strokeLinejoin="round" />
      <path d="M94 150 C92 124 78 108 50 108 L50 150 Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="3.6" strokeLinejoin="round" />
      <path d="M78 112 C88 120 93 133 94 150 L80 150 C80 136 79 123 78 112Z" fill="#000" opacity="0.2" />
      <path d="M14 130 C18 119 26 112 36 109 C29 118 24 131 23 150 L10 150 C10 142 11 135 14 130Z" fill="#fff" opacity="0.16" />
      <path d={starPath(27, 131, 7)} fill="var(--deck-accent)" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <path d={starPath(73, 131, 7)} fill="var(--deck-accent)" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M50 118 L61 132 L50 146 L39 132 Z" fill="var(--deck-accent)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="50" cy="132" r="3.4" fill="#fff" stroke={INK} strokeWidth="2.2" />
      {/* botões-guzo da roupa */}
      <circle cx="50" cy="113" r="3.6" fill="var(--deck-accent)" stroke={INK} strokeWidth="2.4" />

      {/* gola franzida de bobo, com pontinhas coloridas */}
      <path
        d="M18 104 q4 -12 14 -6 q3 -13 13 -7 q5 -11 12 -4 q7 -7 12 4 q10 -6 13 7 q10 -6 14 6 q-6 10 -16 7 q-13 6 -30 0 q-16 3 -22 -7Z"
        fill="var(--deck-face)"
        stroke={INK}
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <circle cx="30" cy="102" r="2.6" fill="var(--deck-red)" stroke={INK} strokeWidth="1.8" />
      <circle cx="50" cy="99" r="2.6" fill="var(--deck-accent)" stroke={INK} strokeWidth="1.8" />
      <circle cx="70" cy="102" r="2.6" fill="var(--deck-dark)" stroke={INK} strokeWidth="1.8" />

      {/* pescoço e rosto branco de palhaço da corte */}
      <rect x="43" y="88" width="14" height="14" rx="5" fill="#e8ddc8" stroke={INK} strokeWidth="3" />
      <ellipse cx="25" cy="68" rx="4.4" ry="6.5" fill="#fffaf0" stroke={INK} strokeWidth="3" />
      <ellipse cx="75" cy="68" rx="4.4" ry="6.5" fill="#fffaf0" stroke={INK} strokeWidth="3" />
      <ellipse cx="50" cy="66" rx="25" ry="30" fill="#fffaf0" stroke={INK} strokeWidth="3.8" />
      <path d="M67 44 C74 57 74 78 66 91 C71 75 71 58 67 44Z" fill="#e8ddc8" opacity="0.9" />
      {/* tufos de cabelo nas laterais */}
      <path d="M27 50 q-7 8 -3 18 q5 -6 5 -13Z" fill="var(--deck-dark)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M73 50 q7 8 3 18 q-5 -6 -5 -13Z" fill="var(--deck-red)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />

      {/* chapéu de três pontas: vermelha, amarela e azul, com guizos */}
      <path
        d="M28 44 C18 40 9 29 7 13 C19 21 29 21 37 13 C34 26 32 36 34 46 Z"
        fill="var(--deck-red)"
        stroke={INK}
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
      <path
        d="M72 44 C82 40 91 29 93 13 C81 21 71 21 63 13 C66 26 68 36 66 46 Z"
        fill="var(--deck-dark)"
        stroke={INK}
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
      <path
        d="M34 46 C36 28 42 14 50 5 C58 14 64 28 66 46 C56 40 44 40 34 46Z"
        fill="var(--deck-accent)"
        stroke={INK}
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
      <path d="M16 24 q5 6 12 8 M84 24 q-5 6 -12 8 M50 12 v24" stroke={INK} strokeWidth="2.2" fill="none" opacity="0.3" strokeLinecap="round" />
      <path d="M42 18 q3 10 2 20" stroke="#fff" strokeWidth="3" fill="none" opacity="0.55" strokeLinecap="round" />
      {/* guizos dourados nas pontas */}
      {([[7, 11], [50, 4], [93, 11]] as [number, number][]).map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <circle cx={cx} cy={cy} r="6.4" fill="var(--deck-accent)" stroke={INK} strokeWidth="3.2" />
          <path d={`M${cx - 4} ${cy + 2.4} q4 2.4 8 0`} stroke={INK} strokeWidth="1.9" fill="none" strokeLinecap="round" />
          <circle cx={cx - 2} cy={cy - 2.2} r="1.5" fill="#fff" opacity="0.95" />
        </g>
      ))}
      {/* faixa do chapéu com estrelas */}
      <path d="M24 44 Q50 34 76 44 L74 55 Q50 46 26 55 Z" fill={INK} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d={starPath(36, 47.5, 3.6)} fill="var(--deck-accent)" />
      <path d={starPath(50, 45.5, 4.2)} fill="#ffffff" />
      <path d={starPath(64, 47.5, 3.6)} fill="var(--deck-accent)" />

      {/* sobrancelhas levantadas e olhos de estrela */}
      <path d="M30 58 q7 -6 14 -2 M56 56 q7 -4 14 2" stroke={INK} strokeWidth="3.2" fill="none" strokeLinecap="round" />
      <path d={starPath(38, 67, 7.4)} fill="var(--deck-dark)" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d={starPath(62, 67, 7.4)} fill="var(--deck-red)" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="38" cy="67" r="1.7" fill="#fff" />
      <circle cx="62" cy="67" r="1.7" fill="#fff" />

      {/* nariz de palhaço e bochechas */}
      <circle cx="50" cy="76" r="5.6" fill="var(--deck-red)" stroke={INK} strokeWidth="2.8" />
      <circle cx="48" cy="74" r="1.7" fill="#fff" opacity="0.95" />
      <circle cx="32" cy="80" r="4.6" fill="var(--deck-red)" opacity="0.4" />
      <circle cx="68" cy="80" r="4.6" fill="var(--deck-red)" opacity="0.4" />

      {/* sorriso largo aberto, com dentes e língua */}
      <path d="M31 84 Q50 106 69 84 Q50 93 31 84Z" fill="#7a1020" stroke={INK} strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M36 87.5 Q50 94 64 87.5 L61 93 Q50 98 39 93 Z" fill="#ffffff" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M44 91.5 v3.6 M56 91.5 v3.6" stroke={INK} strokeWidth="1.7" />
      <path d="M43 98.5 Q50 94.5 57 98.5 Q50 103 43 98.5Z" fill="var(--deck-red)" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      {/* covinhas do sorriso */}
      <path d="M28 81 q-2.5 3 -1 6.5 M72 81 q2.5 3 1 6.5" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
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

/** Arco das figuras: moldura de tinta com meio-tom e brilho diagonal. */
const archStyle: CSSProperties = {
  position: "absolute",
  inset: "10.5% 14.5%",
  border: "2.6cqw solid #141414",
  borderRadius: "48% 48% 9% 9% / 30% 30% 6% 6%",
  overflow: "hidden",
  background:
    "linear-gradient(115deg, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0) 42%), radial-gradient(circle, color-mix(in srgb, var(--deck-accent2) 36%, transparent) 1.3px, transparent 1.8px) 0 0 / 7px 7px, linear-gradient(165deg, var(--deck-face) 0%, var(--deck-face-2) 100%)",
  boxShadow: "inset 0 0 0 1.4cqw rgba(255,255,255,0.65)",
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
function InnerFrame({ light = false, color }: { light?: boolean; color?: string }) {
  const stroke = color ?? (light ? "rgba(255,255,255,0.8)" : "rgba(20,20,20,0.4)");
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

/** Meio-tom da cor do topo concentrado nos cantos superiores, como nas
 *  cartas laterais da capa: pontos grandes que somem pro centro rosa. */
function CornerHalftone() {
  const mask =
    "radial-gradient(circle at 0% 0%, black 0%, transparent 46%), radial-gradient(circle at 100% 0%, black 0%, transparent 46%)";
  return (
    <div
      aria-hidden
      style={{
        position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1,
        backgroundImage: "radial-gradient(circle, var(--deck-front-top) 2.4px, transparent 3.1px)",
        backgroundSize: "11px 11px",
        WebkitMaskImage: mask, maskImage: mask, opacity: 0.9,
      }}
    />
  );
}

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
      className="rdm-card"
      style={{
        ...cardBase,
        // Frente como as cartas laterais da capa: degradê do topo
        // (amarelo) pro corpo (rosa chiclete), meio-tom e brilho leve.
        background:
          "linear-gradient(115deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 40%), linear-gradient(180deg, var(--deck-front-top) 0%, color-mix(in srgb, var(--deck-front-top) 45%, var(--deck-front)) 16%, var(--deck-front) 38%)",
        border: "3.6cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55), inset 0 0 0 1.2cqw rgba(255,255,255,0.7)",
        color: ink,
      }}
    >
      <CornerHalftone />
      <InnerFrame />
      {corner({ top: "4.5%", left: "5.5%" })}
      {corner({ bottom: "4.5%", right: "5.5%", transform: "rotate(180deg)" }, true)}

      {isJoker && (
        <div style={archStyle}>
          {/* confetes de estrela atrás do busto */}
          <svg viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            <path d={starPath(13, 22, 5)} fill="var(--deck-red)" opacity="0.75" />
            <path d={starPath(87, 18, 5.6)} fill="var(--deck-dark)" opacity="0.75" />
            <path d={starPath(90, 52, 4)} fill="var(--deck-accent)" stroke={INK} strokeWidth="1.4" opacity="0.9" />
            <path d={starPath(10, 56, 4)} fill="var(--deck-accent)" stroke={INK} strokeWidth="1.4" opacity="0.9" />
            <circle cx="18" cy="40" r="2.2" fill="var(--deck-dark)" opacity="0.65" />
            <circle cx="82" cy="36" r="2.2" fill="var(--deck-red)" opacity="0.65" />
          </svg>
          <div style={{ position: "absolute", inset: "2.5% 5% 0" }}>
            <JokerFigure />
          </div>
          {/* faixa com o nome, sobre a roupa — sempre dentro da carta */}
          <div
            className="font-display"
            style={{
              position: "absolute", left: "4%", right: "4%", bottom: "3%",
              textAlign: "center", fontSize: "10cqw", letterSpacing: "0.03em",
              whiteSpace: "nowrap", color: "#ffffff",
              background: "var(--deck-red)", border: "2.2cqw solid #141414",
              borderRadius: "4cqw", padding: "1.2cqw 0",
              boxShadow: "0 1.6cqw 0 rgba(10,10,10,0.45)",
              textShadow: "0.7cqw 0.7cqw 0 rgba(20,20,20,0.75)",
            }}
          >
            CORINGA
          </div>
        </div>
      )}

      {isAce && card.suit && (
        <div style={archStyle}>
          <svg viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            {/* raios do medalhão */}
            {Array.from({ length: 12 }).map((_, i) => {
              const a = (i * Math.PI) / 6;
              return (
                <line
                  key={i}
                  x1={50 + Math.cos(a) * 30}
                  y1={66 + Math.sin(a) * 30}
                  x2={50 + Math.cos(a) * 44}
                  y2={66 + Math.sin(a) * 44}
                  stroke="var(--deck-accent)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              );
            })}
            <circle cx="50" cy="66" r="31" fill="var(--deck-face)" stroke={INK} strokeWidth="3.2" />
            <circle cx="50" cy="66" r="26.5" fill="none" stroke="var(--deck-accent2)" strokeWidth="2.4" strokeDasharray="4 4" />
            <path d="M0 120 Q16 106 32 118 T64 118 T100 112 V140 H0 Z" fill="var(--deck-accent2)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
            <path d="M10 130 q6 -6 12 0 M40 133 q6 -6 12 0 M70 130 q6 -6 12 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" opacity="0.6" />
          </svg>
          {/* coroa sobre o medalhão */}
          <div style={{ position: "absolute", top: "5%", left: "50%", transform: "translateX(-50%) rotate(-4deg)", width: "46%" }}>
            <CrownMark size={60} color="var(--deck-accent)" style={{ width: "100%", height: "auto" }} />
          </div>
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", paddingTop: "16%", paddingBottom: "14%" }}>
            <span style={{ fontSize: "52cqw", lineHeight: 1, textShadow: EMBOSS_SOFT }}>
              {SUIT_GLYPH[card.suit]}
            </span>
          </div>
        </div>
      )}

      {isFace && card.suit && (
        <div style={archStyle}>
          <div style={{ position: "absolute", inset: "2.5% 5% 0" }}>
            <CourtFigure rank={card.rank} suit={card.suit} ink={ink} />
          </div>
        </div>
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

/**
 * Coroa da capa: só o desenho em tinta — três pontas com orbes, faixa
 * com dois pontos, sem preenchimento. É o emblema do verso.
 */
export function CrownOutline({ style }: { style?: CSSProperties }) {
  const ink = "var(--deck-back-ink, #141414)";
  const fill = "var(--deck-back, #ffd21f)";
  return (
    <svg viewBox="0 0 120 100" aria-hidden style={{ display: "block", width: "100%", height: "auto", overflow: "visible", ...style }}>
      {/* três pontas afiadas, a do meio mais alta — sem orbes, como na capa */}
      <path
        d="M24 30 L43 54 L60 15 L77 54 L96 30 L91 70 L29 70 Z"
        fill={fill}
        stroke={ink}
        strokeWidth="5.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* facetas internas */}
      <path d="M43 54 L47 70 M77 54 L73 70 M60 15 L60 70" fill="none" stroke={ink} strokeWidth="3" opacity="0.75" />
      <path d="M33 44 L40 62 M87 44 L80 62" fill="none" stroke={ink} strokeWidth="2.6" opacity="0.45" strokeLinecap="round" />
      {/* faixa curva com três círculos */}
      <path
        d="M29 70 Q60 80 91 70 L89 84 Q60 94 31 84 Z"
        fill={fill}
        stroke={ink}
        strokeWidth="5.5"
        strokeLinejoin="round"
      />
      <circle cx="44" cy="79" r="3.6" fill="none" stroke={ink} strokeWidth="3" />
      <circle cx="60" cy="81.5" r="3.6" fill="none" stroke={ink} strokeWidth="3" />
      <circle cx="76" cy="79" r="3.6" fill="none" stroke={ink} strokeWidth="3" />
    </svg>
  );
}

/**
 * Verso exatamente como a carta central da capa: cor chapada (amarelo
 * no padrão), coroa preta desenhada no centro, borda preta grossa
 * arredondada e meio-tom discreto. Sem texto: lê em qualquer tamanho.
 */
export function CardBack() {
  return (
    <div
      className="rdm-card"
      style={{
        ...cardBase,
        background: "var(--deck-back)",
        border: "3.6cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55), inset 0 0 0 1.2cqw rgba(255,255,255,0.35)",
      }}
    >
      <div
        aria-hidden
        style={{
          position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <div style={{ width: "62%" }}>
          <CrownOutline />
        </div>
      </div>
      <InnerFrame color="color-mix(in srgb, var(--deck-back-ink) 88%, transparent)" />
    </div>
  );
}

/**
 * Carta lateral da capa (herói da tela inicial): o desenho da frente
 * sem valor — degradê amarelo no topo, corpo rosa chiclete, meio-tom
 * e borda preta grossa. Cores da paleta do tema.
 */
export function CoverSideCard() {
  return (
    <div
      className="rdm-card"
      style={{
        ...cardBase,
        background:
          "linear-gradient(180deg, var(--deck-front-top) 0%, color-mix(in srgb, var(--deck-front-top) 45%, var(--deck-front)) 16%, var(--deck-front) 38%)",
        border: "3.6cqw solid #141414",
        boxShadow: "0 2.5cqw 0 rgba(10,10,10,0.55)",
      }}
    >
      <CornerHalftone />
      <InnerFrame />
    </div>
  );
}

/** Sized wrapper: card scales with its width via container-query units. */
export function SizedCard({ width, children, style }: { width: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ width, flexShrink: 0, containerType: "inline-size", ...style }}>{children}</div>
  );
}
