// Rei do Monte — pure game engine (server-authoritative).
//
// Rules implemented exactly as requested:
// - 2..6 players, 1..4 full decks (52 cards + 2 jokers each); 1 deck
//   is the fast game Richard asked for (2026-12-28) in any mode.
// - Everyone starts with 3 random cards.
// - The trick leader plays any card and sets the suit; the others must
//   follow that suit. Highest card of the suit wins the trick and takes
//   every played card into their pile; the winner leads the next trick.
// - After each trick everyone draws 1 card (while the deck lasts) —
//   except after the final trick (below): nobody draws, the match ends.
// - A player without the led suit must buy cards until they get one of
//   the suit — and then they are forced to play that card.
// - The joker can be played on any suit and is the ONLY optional card:
//   with the suit in hand you may play the joker instead; without the
//   suit you may play the joker instead of buying. The joker is the
//   strongest card of the trick.
// - End: as soon as the FIRST player empties their hand, the match
//   ends. The trick in progress is still resolved first — everyone who
//   still owes a card in it plays (buying/joker/collecting as usual) —
//   the accumulated pot goes to whoever wins that final trick, and the
//   cards left in the other hands score 1 point each for their owner
//   (same accounting as the old anti-infinite sweep, so no point in
//   play is created or lost; cards still in the deck score nothing).
//   Zeroing the hand ends the match but does not by itself win it:
//   whoever has the most points after that accounting is Rei do Monte
//   (ties share the crown).
//
// Clarified edge cases (also stated in the in-game rules):
// - Tie at the top (the highest card played twice or more in the same
//   trick — same rank+suit from multiple decks, or several jokers): the
//   trick is NOT awarded. Its cards accumulate in a pot on the table and
//   the player who played the tied highest card FIRST leads the next
//   trick, free to lead another suit. Whoever wins that trick takes the
//   whole pot plus the new trick's cards (1 point per card). Repeated
//   ties keep accumulating, without limit, until someone wins a trick.
//   Everyone still draws 1 card after a tied trick, as after any trick.
// - If the FINAL trick itself ties at the top, there is no next trick
//   to dispute the pot: the final trick plus the whole accumulated pot
//   go to the player who first played the tied highest card (the same
//   pending-pot rule as before). Collecting the final trick (deck
//   exhausted, no suit) also collects the pot (see the collect rule
//   below) and ends the match instead of opening another trick.
// - If the leader opens with a joker, the next suited card defines the
//   suit everyone must follow; the joker stays the strongest card.
// - If the deck is exhausted (including running out mid-buy) and the
//   player whose turn it is has no card of the led suit, COLLECT RULE
//   (Richard, 2026-12-28): collecting NEVER scores - not the first
//   time, not the second, not from the pot, and a collected card left
//   in hand at the close scores nothing either. A collected card
//   (trick + pot) goes into the collector's hand marked collectedOnce
//   (gold dot), playable from the next trick on and counting as hand
//   for the empty-hand end; it only scores if later taken by WINNING
//   a trick. Collected a SECOND time it leaves the game, still with
//   no point for anyone - that is the anti-infinite: a card returns
//   to a hand by collecting at most once, so the endgame always ends. With 4+ players in the match the player collects ON THE
//   SPOT, even if others still owe a card in the trick, and opens a
//   new trick so nobody is left out of the round; the only exception
//   is the final trick (someone already zeroed their hand), which
//   still runs to the end so everyone who owes a card plays it. With
//   2-3 players they pass and the trick continues: if a later player
//   has the suit (or spends a joker) it resolves normally, and only
//   if nobody after them has the suit does the first passer collect.
//   A joker may always be spent instead of collecting/passing.
// Modes (chosen at room creation, changeable by the host in the lobby):
// - classico: the rules above.
// - duplas: exactly 4 players, partners opposite each other (seats 1+3
//   vs 2+4); the crown goes to the pair with the highest summed points.
// - sem-coringa: decks built without jokers.
// - coringa-maluco: every joker taken in a trick/pot/collect scores 2
//   points instead of 1 (jokers left in hand/deck at the close score as
//   usual: hand 1, deck 0).
// - curta: 1 deck, 5-card starting hands.
// - sobrevivencia: emptying your hand does NOT end the match — with the
//   deck gone and no post-trick draw to refill it, you are out. The last
//   player still holding cards wins (pending pot goes to them); if
//   everyone empties together, pile points break the tie.
// - campeonato: classic rules, a configurable number of matches in a
//   row in the same room (2-10, default 5); the champion is decided
//   either by rounds (most matches won) or by total points summed
//   across every match — the host picks both when setting it up.
// - Legacy rooms saved before this rule may already have an empty hand
//   mid-match (that player used to sit out and draw again). They are
//   closed under the new rule: if a trick is in progress it is the
//   final one; between tricks the match is finalized on the next
//   action/tick, with any pending pot going to whoever first played
//   the tied highest card and remaining hands scoring 1 point each.
//   The old anti-infinite sweep remains only as that safety net.

export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export const SUITS: Suit[] = ["spades", "hearts", "diamonds", "clubs"];

export interface CardT {
  id: string;
  suit: Suit | null; // null = joker
  rank: number; // 2..14 (11 J, 12 Q, 13 K, 14 A), 15 = joker
  /**
   * Já foi recolhida e voltou pra mão de quem recolheu (pontinho
   * dourado). Recolher nunca dá ponto: se essa carta ficar na mão no
   * fechamento, vale 0 — só vira ponto se for levada vencendo uma
   * vaza; se for recolhida de novo, sai de jogo sem ponto pra
   * ninguém. Estados antigos não têm o campo (= nunca recolhida).
   */
  collectedOnce?: boolean;
}

export interface PlayerT {
  id: string;
  name: string;
  token: string; // secret seat token; "" for bots
  viewerKey: string; // verified Muse identity bound to the seat ("" if none)
  isBot: boolean;
  hand: CardT[];
  /** Entrou no meio da partida: assiste e joga a partir da próxima. */
  spectating?: boolean;
  pile: number;
  tricks: number;
  /** Duplas 2x2: 0 ou 1 (parceiros sentam frente a frente). Outros modos: null. */
  team?: number | null;
  /** Sobrevivência: ficou sem cartas com o baralho acabado e saiu da disputa. */
  eliminated?: boolean;
  /** Campeonato da sala: pontos acumulados das partidas já fechadas. */
  champPoints?: number;
  /** Campeonato da sala: partidas vencidas. */
  champWins?: number;
  /** Cor do jogador nesta sala (id da paleta PLAYER_COLOR_IDS). */
  color?: string;
  /** True se a cor foi escolhida pelo jogador (não automática/substituta). */
  colorChosen?: boolean;
}

export interface TrickPlay {
  playerId: string;
  card: CardT;
}

export interface GameEvent {
  id: number;
  kind: "play" | "draw" | "trick" | "join" | "leave" | "system" | "win" | "joker" | "collect" | "tie";
  playerId: string | null;
  text: string;
  at: number;
}

/**
 * Como a partida fechou, pra tela final declarar sem recalcular:
 * quem zerou a mão primeiro, quem ficou com a última vaza e o pote,
 * e quantos pontos cada mão restante rendeu ao dono (1 por carta).
 */
export interface EndSummary {
  zeroedById: string | null;
  finalTrickWinnerId: string | null;
  /** Cartas da última vaza entregues ao vencedor dela. */
  finalTrickPoints: number;
  /** Cartas do pote acumulado entregues junto com a última vaza. */
  potPoints: number;
  /** A última vaza empatou no topo: vaza + pote foram pra quem jogou a maior primeiro. */
  tiedFinalTrick: boolean;
  /** A última vaza foi recolhida (baralho esgotado, sem o naipe). */
  collectedFinalTrick: boolean;
  /** Pontos da mão restante de cada jogador da partida (inclusive 0). */
  handPoints: { playerId: string; points: number }[];
  /** Cartas que sobraram no baralho: não valem pontos. */
  deckLeft: number;
  /** Sobrevivência: quem ficou por último com cartas (null se todos zeraram juntos). */
  survivorId?: string | null;
  /** Modo em que a partida foi jogada. */
  mode?: GameMode;
}

/** Modos de jogo escolhíveis na criação da sala (clássico = regras originais). */
export type GameMode =
  | "classico"
  | "duplas"
  | "sem-coringa"
  | "coringa-maluco"
  | "curta"
  | "sobrevivencia"
  | "campeonato";
export const GAME_MODES: GameMode[] = [
  "classico",
  "duplas",
  "sem-coringa",
  "coringa-maluco",
  "curta",
  "sobrevivencia",
  "campeonato",
];
export const MODE_LABEL: Record<GameMode, string> = {
  classico: "Clássico",
  duplas: "Duplas 2×2",
  "sem-coringa": "Sem coringa",
  "coringa-maluco": "Coringa Maluco",
  curta: "Partida curta",
  sobrevivencia: "Sobrevivência",
  campeonato: "Campeonato da sala",
};
/** Campeonato da sala: partidas padrão (o dono escolhe de 2 a 10). */
export const CHAMPIONSHIP_MATCHES = 5;
export const CHAMP_MIN_MATCHES = 2;
export const CHAMP_MAX_MATCHES = 10;
/**
 * Como se ganha o campeonato: "rounds" = quem vencer mais partidas;
 * "points" = somatória dos pontos de todas as partidas. Os dois
 * números (pontos e vitórias) são sempre registrados na tabela, então
 * trocar o critério no meio não perde nada.
 */
export type ChampWinMode = "rounds" | "points";
export function clampChampMatches(n: number): number {
  if (!Number.isFinite(n)) return CHAMPIONSHIP_MATCHES;
  return Math.min(CHAMP_MAX_MATCHES, Math.max(CHAMP_MIN_MATCHES, Math.round(n)));
}
/** Total de partidas do campeonato atual (salas antigas: 5). */
export function champMatchesOf(state: GameState): number {
  return clampChampMatches(state.champMatchesTotal ?? CHAMPIONSHIP_MATCHES);
}
/** Critério do campeonato atual (salas antigas: somatória de pontos). */
export function champWinModeOf(state: GameState): ChampWinMode {
  return state.champWinMode === "rounds" ? "rounds" : "points";
}
/** Campeonato fechado: todas as partidas já foram somadas. */
export function champDoneOf(state: GameState): boolean {
  return modeOf(state) === "campeonato" && (state.champMatchesDone ?? 0) >= champMatchesOf(state);
}
/** Zera a tabela do campeonato (partidas somadas, pontos e vitórias). */
export function resetChampionshipTable(state: GameState): void {
  state.champMatchesDone = 0;
  state.champCountedDone = 0;
  for (const p of state.players) {
    p.champPoints = 0;
    p.champWins = 0;
  }
}
/**
 * Aplica a configuração guardada pro próximo campeonato (escolhida na
 * tela final/lobby quando o atual já fechou ou a revanche entra no
 * campeonato vindo de outro modo) e limpa a pendência.
 */
function applyPendingChampConfig(state: GameState): void {
  if (state.nextChampMatchesTotal !== undefined) {
    state.champMatchesTotal = clampChampMatches(state.nextChampMatchesTotal);
  }
  if (state.nextChampWinMode !== undefined) state.champWinMode = state.nextChampWinMode;
  state.nextChampMatchesTotal = undefined;
  state.nextChampWinMode = undefined;
}
/**
 * Guarda a escolha do dono (quantas partidas + rounds ou somatória)
 * no lugar certo: se o campeonato que vem é um NOVO (o atual já
 * fechou, ou a revanche entra no campeonato vindo de outro modo), a
 * escolha fica pendente e só vale quando ele começar — a tabela que
 * acabou de fechar não muda. Se é o campeonato em andamento, vale na
 * hora, sem deixar o total cair pra menos do que já foi jogado + 1.
 */
export function setChampionshipConfig(
  state: GameState,
  matches: number | undefined,
  winMode: ChampWinMode | undefined,
): void {
  const done = state.champMatchesDone ?? 0;
  const total = champMatchesOf(state);
  const nextIsNewChamp =
    (state.status === "finished" &&
      nextModeOf(state) === "campeonato" &&
      (modeOf(state) !== "campeonato" || done >= total)) ||
    (state.status === "lobby" && modeOf(state) === "campeonato" && done > 0 && done >= total);
  if (nextIsNewChamp) {
    if (matches !== undefined) state.nextChampMatchesTotal = clampChampMatches(matches);
    if (winMode !== undefined) state.nextChampWinMode = winMode;
    return;
  }
  if (matches !== undefined) {
    const min = modeOf(state) === "campeonato" && done > 0 ? done + 1 : CHAMP_MIN_MATCHES;
    state.champMatchesTotal = Math.min(CHAMP_MAX_MATCHES, Math.max(min, clampChampMatches(matches)));
  }
  if (winMode !== undefined) state.champWinMode = winMode;
}

export function modeOf(state: GameState): GameMode {
  return state.mode && GAME_MODES.includes(state.mode) ? state.mode : "classico";
}

/** Modo da próxima partida: a escolha do criador na tela final, ou repetir o atual. */
export function nextModeOf(state: GameState): GameMode {
  return state.nextMode && GAME_MODES.includes(state.nextMode) ? state.nextMode : modeOf(state);
}

/**
 * Aplica a escolha de modo da revanche: trocar de modo zera a tabela do
 * campeonato e ajusta baralhos/lugares às regras do novo modo (curta é
 * sempre 1 baralho; nos demais modos vale de 1 a 4, como o criador
 * deixou no stepper da revanche; duplas é 2×2).
 * Repetir o modo atual não mexe em nada (campeonato continua a tabela).
 */
export function applyNextMode(state: GameState): GameMode {
  const next = nextModeOf(state);
  state.nextMode = undefined;
  if (next === modeOf(state)) return next;
  state.mode = next;
  resetChampionshipTable(state);
  // Entrando no campeonato: vale a configuração escolhida na tela
  // final. Saindo dele, a pendência não faz mais sentido.
  if (next === "campeonato") applyPendingChampConfig(state);
  else {
    state.nextChampMatchesTotal = undefined;
    state.nextChampWinMode = undefined;
  }
  for (const p of state.players) {
    p.team = null;
    p.eliminated = false;
  }
  state.maxPlayers = next === "duplas" ? 4 : Math.min(6, Math.max(state.maxPlayers, state.players.length));
  if (next === "curta") state.decks = 1;
  else state.decks = Math.min(4, Math.max(1, state.decks || 2));
  return next;
}
/** Cartas na mão inicial: 5 na partida curta, 3 nos demais modos. */
export function handSizeOf(mode: GameMode): number {
  return mode === "curta" ? 5 : 3;
}
/**
 * Pontos de um conjunto de cartas levadas numa vaza/pote/recolhida:
 * 1 por carta — no Coringa maluco, cada coringa levado vale 2.
 */
export function pointsForPlays(state: GameState, plays: TrickPlay[]): number {
  const maluco = modeOf(state) === "coringa-maluco";
  return plays.reduce((sum, t) => sum + (maluco && t.card.suit === null ? 2 : 1), 0);
}
/** Totais das duplas (índice = time). Fora do modo duplas devolve [0, 0]. */
export function teamTotals(state: GameState): [number, number] {
  const totals: [number, number] = [0, 0];
  for (const p of state.players) {
    if (p.team === 0 || p.team === 1) totals[p.team] += p.pile;
  }
  return totals;
}

export type RoomStatus = "lobby" | "playing" | "finished";
/** Dois estilos: Pop (quadrinhos) e Nanquim (gravura). O antigo tema
 *  Noturno (neon) foi removido: quem tinha ele salvo cai pro Pop, e o
 *  "modo noturno" virou um filtro de leitura nas configurações. */
export type ThemeId = "monte" | "nanquim";
export const THEMES: ThemeId[] = ["monte", "nanquim"];

/**
 * Tema válido de uma sala. Temas removidos caem sem travar: o antigo
 * "Papel" (pergaminho) vira Nanquim; Rosa Elétrico (marmore), Raio
 * Amarelo (taverna) e o Noturno (neon) viram Pop —
 * salas e preferências salvas antes abrem direto, sem quebrar.
 */
export function themeOf(raw: string | undefined): ThemeId {
  if (raw === "pergaminho") return "nanquim";
  return THEMES.includes(raw as ThemeId) ? (raw as ThemeId) : "monte";
}

export interface GameState {
  status: RoomStatus;
  code: string;
  hostId: string;
  maxPlayers: number;
  decks: number;
  theme: ThemeId;
  /** Modo de jogo da sala. Estados antigos podem não ter (= clássico). */
  mode?: GameMode;
  /**
   * Modo escolhido pelo criador da sala para a revanche (tela final).
   * Só vale quando a partida termina; ao começar a próxima, vira o modo
   * da sala. Estados antigos podem não ter (= repetir o modo atual).
   */
  nextMode?: GameMode;
  /** Campeonato: total de partidas escolhido (2..10; antigo = 5). */
  champMatchesTotal?: number;
  /** Campeonato: rounds (mais vitórias) ou somatória de pontos. */
  champWinMode?: ChampWinMode;
  /** Próximo campeonato: total escolhido na tela final/lobby. */
  nextChampMatchesTotal?: number;
  /** Próximo campeonato: critério escolhido na tela final/lobby. */
  nextChampWinMode?: ChampWinMode;
  /** Campeonato: partidas já fechadas e somadas (0..total). */
  champMatchesDone?: number;
  /** Campeonato: última partida já somada, pra nunca somar duas vezes. */
  champCountedDone?: number;
  players: PlayerT[];
  deck: CardT[];
  trick: TrickPlay[];
  ledSuit: Suit | null;
  leaderId: string | null;
  turnId: string | null;
  forcedCardId: string | null;
  trickNumber: number;
  /** Quem passou nesta vaza (2-3 jogadores ou última vaza, sem o naipe): não joga carta nela. */
  passedIds?: string[];
  /**
   * Primeiro a passar desde a última carta jogada (2-3 jogadores ou
   * última vaza): se ninguém depois dele tiver o naipe (nem gastar
   * coringa), é ele quem recolhe a vaza no fim, sem ponto. Carta do
   * naipe/coringa jogada depois limpa a pendência (vaza normal).
   * Com 4+ jogadores fora da última vaza ninguém passa: recolhe na hora.
   */
  pendingCollectorId?: string | null;
  /** Cartas acumuladas de vazas empatadas no topo, aguardando vencedor. */
  pot?: TrickPlay[];
  /** Quem jogou primeiro a maior carta da última vaza empatada (abre a próxima). */
  potLeaderId?: string | null;
  lastTrick: {
    number: number;
    plays: TrickPlay[];
    /** null numa vaza empatada ainda em disputa no pote. */
    winnerId: string | null;
    ledSuit: Suit | null;
    /** A vaza empatou no topo e foi pro pote. */
    tied?: boolean;
    /** Empate: pontos do pote. Vitória: pontos levados. Recolhida: sempre 0 (recolher não dá ponto). */
    potCards?: number;
    /** Empate: quantidade de cartas no pote (difere dos pontos no Coringa maluco). */
    potCardCount?: number;
    /** A vaza foi recolhida (sem naipe, baralho acabado), não vencida. */
    collected?: boolean;
    /** Recolhida: quantas cartas voltaram pra mão de quem recolheu (sem ponto). */
    toHandCount?: number;
  } | null;
  winners: string[];
  /** Primeiro jogador a zerar a mão: a vaza em andamento vira a última. Estados antigos podem não ter. */
  zeroedById?: string | null;
  /** Fechamento da partida (tela final). Estados antigos podem não ter. */
  endSummary?: EndSummary | null;
  events: GameEvent[];
  eventSeq: number;
  version: number;
  lastMoveAt: number;
  /** Prazo da jogada atual; null fora de partida. Estados antigos podem não ter. */
  turnDeadlineAt: number | null;
  /** Ritmo da sala: 15_000 padrão ou 7_000 no modo relâmpago. */
  turnMs?: number;
  /** IDs de jogadas já aplicadas (retry seguro sem duplicar compra/jogada). */
  processedActionIds?: string[];
  createdAt: number;
}

/** Tempo padrão de cada jogada antes da jogada automática. */
export const TURN_MS = 15_000;
/** Modo relâmpago: 7 segundos por jogada. */
export const LIGHTNING_MS = 7_000;

export function turnMsOf(state: GameState): number {
  return state.turnMs === LIGHTNING_MS ? LIGHTNING_MS : TURN_MS;
}

function setTurn(state: GameState, playerId: string | null): void {
  state.turnId = playerId;
  state.turnDeadlineAt = playerId ? Date.now() + turnMsOf(state) : null;
  state.lastMoveAt = Date.now();
}

export const BOT_NAMES = [
  "Barão", "Duquesa", "Cavaleiro", "Rainha", "Bobo",
  "Princesa", "Capitão", "Maga", "Trovador", "Guardião",
];

/**
 * Paleta de cores do jogador (8 pra até 6 na mesa: sempre sobra cor
 * livre). O jogador escolhe ao lado do nome ou deixa automática; a
 * sala nunca repete cor — escolhida que já está em uso vira a
 * primeira livre como substituta só nesta sala (a preferência salva
 * no aparelho não muda). Robôs também ganham cor automática única.
 * Os hex/nomes vivem no cliente (App.tsx), aqui só os ids.
 */
export const PLAYER_COLOR_IDS = [
  "azul",
  "rosa",
  "amarelo",
  "verde",
  "roxo",
  "laranja",
  "turquesa",
  "vermelho",
] as const;
export type PlayerColorId = (typeof PLAYER_COLOR_IDS)[number];

export function isPlayerColorId(value: unknown): value is PlayerColorId {
  return typeof value === "string" && (PLAYER_COLOR_IDS as readonly string[]).includes(value);
}

/**
 * Dá uma cor única ao jogador dentro da sala. Preferida livre entra
 * como escolhida; preferida ocupada (ou nenhuma) recebe a primeira
 * livre da paleta. Retorna a cor final e se houve substituição.
 */
export function assignPlayerColor(
  state: GameState,
  player: PlayerT,
  preferred: string | null | undefined,
): { color: PlayerColorId; substituted: boolean } {
  const used = new Set(
    state.players.filter((p) => p.id !== player.id && isPlayerColorId(p.color)).map((p) => p.color),
  );
  if (isPlayerColorId(preferred) && !used.has(preferred)) {
    player.color = preferred;
    player.colorChosen = true;
    return { color: preferred, substituted: false };
  }
  const free = PLAYER_COLOR_IDS.find((id) => !used.has(id)) ?? PLAYER_COLOR_IDS[0];
  player.color = free;
  player.colorChosen = false;
  return { color: free, substituted: isPlayerColorId(preferred) };
}

/**
 * Cor efetiva de cada um pra exibição: resolve salas antigas (sem
 * cor) e qualquer duplicada guardada, sempre sem repetir — quem
 * escolheu mantém a sua (primeiro da mesa em caso de empate antigo),
 * o resto pega a primeira livre, na ordem da mesa.
 */
export function effectivePlayerColors(state: GameState): Map<string, PlayerColorId> {
  const result = new Map<string, PlayerColorId>();
  const used = new Set<string>();
  for (const pass of [true, false]) {
    for (const p of state.players) {
      if (result.has(p.id)) continue;
      if (pass && !(p.colorChosen && isPlayerColorId(p.color) && !used.has(p.color))) continue;
      if (isPlayerColorId(p.color) && !used.has(p.color)) {
        result.set(p.id, p.color);
        used.add(p.color);
      }
    }
  }
  for (const p of state.players) {
    if (result.has(p.id)) continue;
    const free = PLAYER_COLOR_IDS.find((id) => !used.has(id)) ?? PLAYER_COLOR_IDS[0];
    result.set(p.id, free);
    used.add(free);
  }
  return result;
}

export function randId(len = 10): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

export function roomCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const buf = new Uint32Array(5);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

/**
 * Inteiro uniforme em [0, n) sem viés: sorteia de crypto.getRandomValues
 * e rejeita valores na cauda que o módulo favoreceria (rejection sampling).
 * Humano e robô recebem do mesmo baralho, embaralhado do mesmo jeito —
 * ninguém tem carta melhor por ser robô.
 */
function randomBelow(n: number): number {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while ((buf[0] ?? 0) >= limit);
  return (buf[0] ?? 0) % n;
}

/** Fisher-Yates com sorteio uniforme: toda ordem do baralho é igualmente provável. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    const tmp = a[i] as T;
    a[i] = a[j] as T;
    a[j] = tmp;
  }
  return a;
}

export function buildDeck(decks: number, includeJokers = true): CardT[] {
  const cards: CardT[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (let rank = 2; rank <= 14; rank++) {
        cards.push({ id: `${d}-${suit}-${rank}`, suit, rank });
      }
    }
    if (includeJokers) {
      cards.push({ id: `${d}-joker-1`, suit: null, rank: 15 });
      cards.push({ id: `${d}-joker-2`, suit: null, rank: 15 });
    }
  }
  return shuffle(cards);
}

export function newRoom(
  code: string,
  hostName: string,
  maxPlayers: number,
  decks: number,
  theme: ThemeId,
  turnMs: number = TURN_MS,
  mode: GameMode = "classico",
  champMatches: number = CHAMPIONSHIP_MATCHES,
  champWinMode: ChampWinMode = "points",
): { state: GameState; host: PlayerT } {
  const host: PlayerT = {
    id: randId(8),
    name: hostName,
    token: randId(24),
    viewerKey: "",
    isBot: false,
    hand: [],
    pile: 0,
    tricks: 0,
    team: null,
    eliminated: false,
    champPoints: 0,
    champWins: 0,
  };
  const state: GameState = {
    status: "lobby",
    code,
    hostId: host.id,
    // Duplas é sempre 2x2; partida curta é sempre 1 baralho. Nos
    // demais modos, 1 baralho é a opção de partida rápida.
    maxPlayers: mode === "duplas" ? 4 : maxPlayers,
    decks: mode === "curta" ? 1 : Math.min(4, Math.max(1, decks || 2)),
    theme,
    mode,
    champMatchesTotal: clampChampMatches(champMatches),
    champWinMode,
    champMatchesDone: 0,
    champCountedDone: 0,
    players: [host],
    deck: [],
    trick: [],
    ledSuit: null,
    leaderId: null,
    turnId: null,
    forcedCardId: null,
    trickNumber: 0,
    passedIds: [],
    pendingCollectorId: null,
    pot: [],
    potLeaderId: null,
    lastTrick: null,
    winners: [],
    zeroedById: null,
    endSummary: null,
    events: [],
    eventSeq: 0,
    version: 0,
    lastMoveAt: Date.now(),
    turnDeadlineAt: null,
    turnMs: turnMs === LIGHTNING_MS ? LIGHTNING_MS : TURN_MS,
    processedActionIds: [],
    createdAt: Date.now(),
  };
  pushEvent(state, "system", host.id, `${hostName} criou a sala ${code}.`);
  return { state, host };
}

export function pushEvent(state: GameState, kind: GameEvent["kind"], playerId: string | null, text: string): void {
  state.eventSeq += 1;
  state.events.push({ id: state.eventSeq, kind, playerId, text, at: Date.now() });
  if (state.events.length > 40) state.events = state.events.slice(-40);
}

export function playerById(state: GameState, id: string | null): PlayerT | undefined {
  return state.players.find((p) => p.id === id);
}

export function activePlayers(state: GameState): PlayerT[] {
  return state.players.filter((p) => !p.spectating);
}

export function startGame(state: GameState): void {
  // Revanche: vale o modo que o criador escolheu na tela final.
  const mode = applyNextMode(state);
  // Campeonato fechado (todas as partidas somadas): começar de novo
  // zera a tabela e vale a configuração escolhida pro novo.
  if (mode === "campeonato" && champDoneOf(state)) {
    resetChampionshipTable(state);
    applyPendingChampConfig(state);
    pushEvent(
      state,
      "system",
      null,
      `Novo campeonato da sala: tabela zerada, ${champMatchesOf(state)} partidas pela frente, ` +
        (champWinModeOf(state) === "rounds" ? "quem vencer mais rounds leva!" : "vale a somatória de pontos!"),
    );
  }
  // Espectadores entram jogando nesta partida (revanche/próxima).
  for (const p of state.players) p.spectating = false;
  if (mode === "curta") state.decks = 1;
  else state.decks = Math.min(4, Math.max(1, state.decks || 2));
  if (mode === "duplas") state.maxPlayers = 4;
  state.deck = buildDeck(state.decks, mode !== "sem-coringa");
  state.trick = [];
  state.ledSuit = null;
  state.forcedCardId = null;
  state.passedIds = [];
  state.pendingCollectorId = null;
  state.trickNumber = 1;
  state.pot = [];
  state.potLeaderId = null;
  state.lastTrick = null;
  state.winners = [];
  state.zeroedById = null;
  state.endSummary = null;
  state.players.forEach((p, idx) => {
    p.hand = [];
    p.pile = 0;
    p.tricks = 0;
    p.eliminated = false;
    // Duplas: parceiros frente a frente (lugares 1 e 3 contra 2 e 4).
    p.team = mode === "duplas" ? idx % 2 : null;
    p.champPoints = p.champPoints ?? 0;
    p.champWins = p.champWins ?? 0;
  });
  for (let i = 0; i < handSizeOf(mode); i++) {
    for (const p of state.players) {
      const card = state.deck.pop();
      if (card) p.hand.push(card);
    }
  }
  const leader = state.players[randomBelow(state.players.length)] ?? state.players[0];
  state.leaderId = leader?.id ?? null;
  state.status = "playing";
  setTurn(state, state.leaderId);
  const champNote =
    mode === "campeonato"
      ? ` Campeonato da sala: partida ${(state.champMatchesDone ?? 0) + 1} de ${champMatchesOf(state)}, ` +
        (champWinModeOf(state) === "rounds" ? "quem vencer mais rounds é o campeão." : "vale a somatória de pontos.")
      : "";
  pushEvent(
    state,
    "system",
    null,
    `A partida começou no modo ${MODE_LABEL[mode]}! ${leader?.name ?? ""} abre a primeira vaza.${champNote}`,
  );
}

export interface LegalInfo {
  playableIds: string[];
  /** No suit card and no joker: the only move is buying. */
  mustDraw: boolean;
  /** Buying is allowed (no suit card in hand, deck remains). */
  canDraw: boolean;
  /** The card bought from the suit that must be played now. */
  forcedCardId: string | null;
  /**
   * Deck exhausted and no suit card: with 4+ players collect on the
   * spot and open a new trick; with 2-3 (or in the final trick) pass
   * and collect at the end only if nobody after you has the suit.
   * Collecting never scores: the cards go to your hand.
   */
  canCollect: boolean;
}

export function legalInfo(state: GameState, player: PlayerT): LegalInfo {
  const none: LegalInfo = { playableIds: [], mustDraw: false, canDraw: false, forcedCardId: null, canCollect: false };
  if (state.status !== "playing" || state.turnId !== player.id) return none;
  // Mão zerada não joga nem compra de volta: a vaza em andamento é a
  // última e quem zerou só assiste ao fechamento dela.
  if (player.hand.length === 0) return none;
  // Já passou nesta vaza (sem o naipe): aguarda a resolução dela.
  if ((state.passedIds ?? []).includes(player.id)) return none;
  // Carta da vez (comprada do naipe): só ela pode ser jogada. Se o id
  // guardado não estiver mais na mão (estado antigo), ele é ignorado
  // e valem as regras normais — nunca trava a vez numa carta fantasma.
  if (state.forcedCardId && player.hand.some((c) => c.id === state.forcedCardId)) {
    return { ...none, playableIds: [state.forcedCardId], forcedCardId: state.forcedCardId };
  }
  // Leader (empty trick) or suit not defined yet (joker led): anything goes.
  if (state.trick.length === 0 || state.ledSuit === null) {
    return { ...none, playableIds: player.hand.map((c) => c.id) };
  }
  const suitCards = player.hand.filter((c) => c.suit === state.ledSuit);
  const jokers = player.hand.filter((c) => c.suit === null);
  if (suitCards.length > 0) {
    // Must follow suit; the joker is the only optional alternative.
    return { ...none, playableIds: [...suitCards, ...jokers].map((c) => c.id) };
  }
  if (state.deck.length > 0) {
    // No suit: buy until finding one — or spend the joker instead.
    return { ...none, playableIds: jokers.map((c) => c.id), mustDraw: jokers.length === 0, canDraw: true };
  }
  // Deck exhausted and no suit card: collect (4+ players, on the spot)
  // or pass (2-3 players / final trick) — or spend a joker instead.
  return { ...none, playableIds: jokers.map((c) => c.id), canCollect: player.hand.length > 0 };
}

export function drawCard(state: GameState, player: PlayerT): { ok: boolean; error?: string; drawn?: CardT; forced?: boolean } {
  if (finalizeZeroedBetweenTricks(state)) {
    return { ok: false, error: "A partida já encerrou: um jogador zerou a mão." };
  }
  const info = legalInfo(state, player);
  if (!info.canDraw) return { ok: false, error: "Você não pode comprar agora." };
  const card = state.deck.pop();
  if (!card) return { ok: false, error: "O baralho acabou." };
  player.hand.push(card);
  state.lastMoveAt = Date.now();
  if (card.suit !== null && card.suit === state.ledSuit) {
    state.forcedCardId = card.id;
    pushEvent(state, "draw", player.id, `${player.name} comprou até achar o naipe — é a carta da vez!`);
    return { ok: true, drawn: card, forced: true };
  }
  pushEvent(state, "draw", player.id, `${player.name} comprou uma carta.`);
  return { ok: true, drawn: card, forced: false };
}

/**
 * Compra de uma vez até achar o naipe (um toque só): as cartas compradas
 * ficam na mão e a do naipe fica forçada. Se o baralho acabar antes,
 * devolve forced=false e o jogador recolhe/passa (canCollect): com
 * 4+ jogadores recolhe na hora e abre outra vaza; com 2-3 (ou na
 * última vaza) passa e só recolhe se ninguém depois tiver o naipe.
 * Recolher nunca dá ponto: as cartas vão pra mão dele.
 */
export function drawUntilSuit(
  state: GameState,
  player: PlayerT,
): { ok: boolean; error?: string; drawn?: CardT; forced?: boolean; drawnCount?: number } {
  if (finalizeZeroedBetweenTricks(state)) {
    return { ok: false, error: "A partida já encerrou: um jogador zerou a mão." };
  }
  const info = legalInfo(state, player);
  if (!info.canDraw) return { ok: false, error: "Você não pode comprar agora." };
  let count = 0;
  let last: CardT | undefined;
  while (state.deck.length > 0) {
    const card = state.deck.pop() as CardT;
    player.hand.push(card);
    count += 1;
    last = card;
    if (card.suit !== null && card.suit === state.ledSuit) {
      state.forcedCardId = card.id;
      state.lastMoveAt = Date.now();
      pushEvent(
        state,
        "draw",
        player.id,
        count === 1
          ? `${player.name} comprou e achou o naipe — é a carta da vez!`
          : `${player.name} comprou ${count} cartas até achar o naipe — é a carta da vez!`,
      );
      return { ok: true, drawn: card, forced: true, drawnCount: count };
    }
  }
  state.lastMoveAt = Date.now();
  pushEvent(state, "draw", player.id, `${player.name} comprou ${count} carta(s) e o baralho acabou sem o naipe.`);
  return { ok: true, drawn: last, forced: false, drawnCount: count };
}

/** Pote acumulado de vazas empatadas (estados antigos podem não ter o campo). */
export function potOf(state: GameState): TrickPlay[] {
  return state.pot ?? [];
}

/**
 * Jogadas empatadas no topo da vaza, em ordem de jogada: coringas são os
 * mais fortes; sem coringa, vale a maior carta do naipe da vaza. Uma só
 * jogada = vencedora; duas ou mais = empate e a vaza vai pro pote.
 */
function topContenders(state: GameState): TrickPlay[] {
  const jokers = state.trick.filter((t) => t.card.suit === null);
  if (jokers.length > 0) return jokers;
  const suited = state.trick.filter((t) => t.card.suit === state.ledSuit);
  const pool = suited.length > 0 ? suited : state.trick;
  const top = Math.max(...pool.map((t) => t.card.rank));
  return pool.filter((t) => t.card.rank === top);
}

function finishGame(state: GameState): void {
  state.status = "finished";
  setTurn(state, null);
  state.forcedCardId = null;
  const mode = modeOf(state);
  const active = activePlayers(state);
  if (mode === "duplas") {
    // A coroa é da dupla: pontos somados dos parceiros.
    const totals = teamTotals(state);
    const best = Math.max(...totals);
    const winningTeams = [0, 1].filter((t) => totals[t] === best);
    state.winners = active.filter((p) => p.team !== null && p.team !== undefined && winningTeams.includes(p.team)).map((p) => p.id);
    const names = active.filter((p) => state.winners.includes(p.id)).map((p) => p.name).join(" e ");
    pushEvent(
      state,
      "win",
      state.winners[0] ?? null,
      winningTeams.length > 1
        ? `Empate entre as duplas (${totals[0]} a ${totals[1]})! ${names} dividem a coroa.`
        : `A dupla ${names} é a Rei do Monte com ${best} pontos somados (${totals[0]} a ${totals[1]})!`,
    );
    return;
  }
  if (mode === "sobrevivencia") {
    // Vencedor já definido pelo fechamento (último com cartas, ou
    // desempate por pontos se todos zeraram juntos).
    if (state.winners.length === 0) {
      const max = Math.max(...active.map((p) => p.pile));
      state.winners = active.filter((p) => p.pile === max).map((p) => p.id);
    }
    const names = active.filter((p) => state.winners.includes(p.id)).map((p) => p.name).join(" e ");
    pushEvent(
      state,
      "win",
      state.winners[0] ?? null,
      state.winners.length > 1
        ? `Todos zeraram juntos! No desempate por pontos, ${names} dividem a coroa da sobrevivência.`
        : `${names} sobreviveu por último e é o Rei do Monte!`,
    );
    return;
  }
  const max = Math.max(...active.map((p) => p.pile));
  state.winners = active.filter((p) => p.pile === max).map((p) => p.id);
  const names = active.filter((p) => state.winners.includes(p.id)).map((p) => p.name).join(" e ");
  pushEvent(
    state,
    "win",
    state.winners[0] ?? null,
    state.winners.length > 1
      ? `Empate no topo! ${names} dividem a coroa com ${max} pontos.`
      : `${names} é o Rei do Monte com ${max} pontos!`,
  );
  if (mode === "campeonato") {
    // Soma a partida na tabela uma única vez.
    const done = state.champMatchesDone ?? 0;
    if ((state.champCountedDone ?? 0) <= done) {
      for (const p of active) {
        p.champPoints = (p.champPoints ?? 0) + p.pile;
        if (state.winners.includes(p.id)) p.champWins = (p.champWins ?? 0) + 1;
      }
      state.champMatchesDone = done + 1;
      state.champCountedDone = done + 1;
    }
    const total = champMatchesOf(state);
    const byRounds = champWinModeOf(state) === "rounds";
    const table = [...active]
      .sort((a, b) =>
        byRounds
          ? (b.champWins ?? 0) - (a.champWins ?? 0) || (b.champPoints ?? 0) - (a.champPoints ?? 0)
          : (b.champPoints ?? 0) - (a.champPoints ?? 0) || (b.champWins ?? 0) - (a.champWins ?? 0),
      )
      .map((p) => `${p.name} ${p.champWins ?? 0} rounds · ${p.champPoints ?? 0} pts`)
      .join(" | ");
    if ((state.champMatchesDone ?? 0) >= total) {
      const scoreOf = (p: PlayerT) => (byRounds ? p.champWins ?? 0 : p.champPoints ?? 0);
      const champMax = Math.max(...active.map(scoreOf));
      const champs = active.filter((p) => scoreOf(p) === champMax).map((p) => p.name).join(" e ");
      pushEvent(
        state,
        "system",
        null,
        `Campeonato da sala fechado (${total} partidas)! Campeão: ${champs} com ${champMax} ` +
          `${byRounds ? (champMax === 1 ? "round vencido" : "rounds vencidos") : "pontos na somatória"}. Tabela: ${table}.`,
      );
    } else {
      pushEvent(
        state,
        "system",
        null,
        `Campeonato da sala: partida ${state.champMatchesDone} de ${total} somada. Tabela: ${table}.`,
      );
    }
  }
}

/**
 * Quem zerou a mão primeiro e disparou o fim da partida. O registro
 * (zeroedById) manda; em sala antiga, salva antes da regra e já com
 * alguém de mão vazia na partida, vale o primeiro de mão vazia da mesa
 * (espectador não conta: ele assiste de mão vazia a partida inteira).
 */
export function zeroedPlayer(state: GameState): PlayerT | undefined {
  // Sobrevivência inverte a regra: zerar a mão elimina, não encerra.
  if (modeOf(state) === "sobrevivencia") return undefined;
  const active = activePlayers(state);
  return (
    active.find((p) => p.id === state.zeroedById) ??
    active.find((p) => p.hand.length === 0)
  );
}

/** A vaza em andamento é a última: alguém já zerou a mão nela (ou antes, sala antiga). */
export function isFinalTrick(state: GameState): boolean {
  return state.status === "playing" && !!zeroedPlayer(state);
}

/**
 * Fecha a partida depois da última vaza já resolvida (vencedor dela e
 * pote já entregues por quem chamou): as cartas que sobraram nas mãos
 * viram 1 ponto cada pro dono — EXCETO carta recolhida (pontinho
 * dourado), que vale 0 na mão: recolher nunca dá ponto, nem no
 * fechamento. O resumo fica gravado pra tela final e ninguém compra
 * carta depois disso.
 */
function closeMatch(
  state: GameState,
  summary: Omit<EndSummary, "handPoints" | "deckLeft">,
  headline: string,
): void {
  const handPoints = activePlayers(state).map((p) => {
    const points = p.hand.filter((c) => !c.collectedOnce).length;
    p.pile += points;
    p.hand = [];
    return { playerId: p.id, points };
  });
  state.zeroedById = summary.zeroedById;
  state.endSummary = { ...summary, handPoints, deckLeft: state.deck.length, mode: modeOf(state) };
  state.trick = [];
  state.ledSuit = null;
  state.forcedCardId = null;
  resetTrickPass(state);
  state.pot = [];
  state.potLeaderId = null;
  state.leaderId = null;
  const scored = handPoints.filter((h) => h.points > 0);
  const handText =
    scored.length > 0
      ? ` Cartas restantes nas mãos viram pontos pro dono (1 ponto cada; carta recolhida não vale ponto na mão): ${scored
          .map((h) => `${playerById(state, h.playerId)?.name ?? ""} +${h.points}`)
          .join(", ")}.`
      : " Nenhuma carta restante na mão valeu ponto (carta recolhida não vale ponto na mão).";
  const deckText =
    state.deck.length > 0
      ? ` As ${state.deck.length} cartas ainda no baralho não valem pontos.`
      : "";
  pushEvent(state, "system", summary.zeroedById, `${headline}${handText}${deckText}`);
  finishGame(state);
}

/**
 * Rede de segurança anti-infinito (salas antigas): baralho vazio, mais
 * de 2 jogadores na partida e menos cartas nas mãos do que jogadores —
 * não dá pra fechar outra vaza completa. Com a regra nova isso é
 * alcançado só via estado antigo, porque mão vazia já encerra a partida.
 */
export function endgameSweepNeeded(state: GameState): boolean {
  // Sobrevivência joga com quem ainda tem cartas, até sobrar um.
  if (modeOf(state) === "sobrevivencia") return false;
  if (state.deck.length > 0) return false;
  const active = activePlayers(state);
  if (active.length <= 2) return false;
  const inHands = active.reduce((sum, p) => sum + p.hand.length, 0);
  return inHands > 0 && inHands < active.length;
}

/**
 * Encerra sem vaza em andamento pra resolver (sala antiga entre vazas,
 * ou anti-infinito): pote pendente sem disputa possível fica com quem
 * jogou primeiro a maior carta da última vaza empatada, e as mãos
 * restantes viram pontos no fechamento comum.
 */
function sweepRemainingHands(state: GameState, reason: string): void {
  const active = activePlayers(state);
  const pot = potOf(state);
  let recipient: PlayerT | undefined;
  if (pot.length > 0) {
    recipient = active.find((p) => p.id === state.potLeaderId) ?? active[0];
    if (recipient) {
      recipient.pile += pointsForPlays(state, pot);
      if (state.lastTrick?.tied) {
        state.lastTrick = { ...state.lastTrick, winnerId: recipient.id, potCards: pointsForPlays(state, pot), potCardCount: pot.length };
      }
    }
  }
  const zeroed = zeroedPlayer(state);
  closeMatch(
    state,
    {
      zeroedById: zeroed?.id ?? null,
      finalTrickWinnerId: recipient?.id ?? null,
      finalTrickPoints: 0,
      potPoints: pointsForPlays(state, pot),
      tiedFinalTrick: pot.length > 0 && !!state.lastTrick?.tied,
      collectedFinalTrick: false,
    },
    recipient && pot.length > 0
      ? `${reason} O pote acumulado (+${pointsForPlays(state, pot)} pontos) fica com ${recipient.name}, que jogou a maior carta empatada primeiro.`
      : reason,
  );
}

/**
 * Sala antiga (antes da regra) entre vazas já com alguém de mão vazia:
 * não há vaza em andamento pra resolver, então a partida finaliza na
 * hora — pote pendente e mãos restantes fecham a conta. Com vaza em
 * andamento não faz nada: ela é a última e se resolve jogando.
 * Devolve true se encerrou a partida agora.
 */
export function finalizeZeroedBetweenTricks(state: GameState): boolean {
  if (state.status !== "playing" || state.trick.length > 0) return false;
  if (modeOf(state) === "sobrevivencia") {
    // Entre vazas já com um só jogador com cartas (ou nenhum): fecha.
    const withCards = activePlayers(state).filter((p) => p.hand.length > 0);
    if (state.deck.length === 0 && withCards.length <= 1) {
      closeSurvival(
        state,
        withCards.length === 1
          ? `Só ${withCards[0]?.name} ficou com cartas na mão.`
          : "Todos ficaram sem cartas ao mesmo tempo.",
        { winnerId: withCards[0]?.id ?? null, finalTrickPoints: 0, tiedFinalTrick: false, collectedFinalTrick: false },
      );
      return true;
    }
    return false;
  }
  const zeroed = zeroedPlayer(state);
  if (!zeroed) return false;
  sweepRemainingHands(state, `${zeroed.name} zerou a mão e a partida encerrou.`);
  return true;
}

/**
 * Sobrevivência: marca quem ficou sem cartas com o baralho acabado
 * (sem compra pós-vaza pra refazer a mão, está fora da disputa).
 */
function markEliminated(state: GameState): void {
  if (modeOf(state) !== "sobrevivencia" || state.deck.length > 0) return;
  for (const p of activePlayers(state)) {
    if (p.hand.length === 0 && !p.eliminated) {
      p.eliminated = true;
      pushEvent(state, "system", p.id, `${p.name} ficou sem cartas e saiu da sobrevivência.`);
    }
  }
}

/**
 * Fecha a Sobrevivência: sobrou um jogador com cartas (vence, e o pote
 * pendente fica com ele) ou todos zeraram juntos (desempate por pontos
 * do monte). As cartas restantes nas mãos viram pontos pro dono, como
 * no fechamento comum, pra placar fechar a conta.
 */
function closeSurvival(
  state: GameState,
  headline: string,
  final: { winnerId: string | null; finalTrickPoints: number; potPoints?: number; tiedFinalTrick: boolean; collectedFinalTrick: boolean },
): void {
  const active = activePlayers(state);
  const pot = potOf(state);
  const potPoints = final.potPoints ?? pointsForPlays(state, pot);
  const withCards = active.filter((p) => p.hand.length > 0);
  const survivor = withCards.length === 1 ? withCards[0] : undefined;
  let potRecipient: PlayerT | undefined;
  if (pot.length > 0) {
    potRecipient = survivor ?? active.find((p) => p.id === state.potLeaderId) ?? active[0];
    if (potRecipient) {
      potRecipient.pile += potPoints;
      if (state.lastTrick?.tied) {
        state.lastTrick = { ...state.lastTrick, winnerId: potRecipient.id, potCards: potPoints, potCardCount: pot.length };
      }
    }
  }
  markEliminated(state);
  if (survivor) {
    state.winners = [survivor.id];
  } else {
    const max = Math.max(...active.map((p) => p.pile));
    state.winners = active.filter((p) => p.pile === max).map((p) => p.id);
  }
  const potText =
    pot.length > 0 && potRecipient
      ? ` O pote acumulado (+${potPoints} pontos) ficou com ${potRecipient.name}.`
      : "";
  closeMatch(
    state,
    {
      zeroedById: null,
      finalTrickWinnerId: final.winnerId ?? potRecipient?.id ?? null,
      finalTrickPoints: final.finalTrickPoints,
      potPoints,
      tiedFinalTrick: final.tiedFinalTrick,
      collectedFinalTrick: final.collectedFinalTrick,
      survivorId: survivor?.id ?? null,
    },
    `${headline}${potText}`,
  );
}

export function passedIdsOf(state: GameState): string[] {
  return state.passedIds ?? [];
}

/** Quem ainda deve carta nesta vaza: na partida, com cartas, sem ter jogado nem passado. */
function owingPlayers(state: GameState, excludeId?: string): PlayerT[] {
  const played = new Set(state.trick.map((t) => t.playerId));
  const passed = new Set(passedIdsOf(state));
  return activePlayers(state).filter(
    (p) => p.id !== excludeId && p.hand.length > 0 && !played.has(p.id) && !passed.has(p.id),
  );
}

/** Próximo a jogar na ordem da mesa a partir de `fromId` (quem ainda deve carta). */
function nextOwing(state: GameState, fromId: string): PlayerT | undefined {
  const owing = new Set(owingPlayers(state).map((p) => p.id));
  const startIdx = state.players.findIndex((p) => p.id === fromId);
  for (let step = 1; step <= state.players.length; step++) {
    const p = state.players[(startIdx + step) % state.players.length];
    if (p && owing.has(p.id)) return p;
  }
  return undefined;
}

function resetTrickPass(state: GameState): void {
  state.passedIds = [];
  state.pendingCollectorId = null;
}

/**
 * Recolhe a vaza (cartas da mesa + pote) pra mão de quem recolheu e
 * abre outra vaza com ele — ou encerra a partida, se alguém já zerou a
 * mão nesta vaza (última vaza) / sobrou um só na Sobrevivência.
 * RECOLHER NUNCA DÁ PONTO (Richard, 2026-12-28): nem na 1ª, nem na 2ª
 * recolhida, nem do pote. Carta nunca recolhida vai pra MÃO de quem
 * recolheu, marcada com o pontinho dourado (collectedOnce), jogável
 * da próxima vaza em diante e contando como mão; carta marcada que
 * ficar na mão no fechamento vale 0 e só vira ponto se depois for
 * levada vencendo uma vaza. Carta JÁ marcada, recolhida de novo, sai
 * de jogo sem ponto pra ninguém — é o anti-infinito (sem isso as
 * cartas voltavam pra mão pra sempre e a partida não acabava).
 * `delayed`: a recolhida só se confirmou no fim da vaza, porque ninguém
 * depois de quem passou tinha o naipe (2-3 jogadores ou última vaza).
 * `immediate`: 4+ jogadores — recolheu na hora, sem esperar a rodada
 * terminar, e abre outra vaza pra ninguém ficar sem jogar.
 */
function awardCollect(
  state: GameState,
  player: PlayerT,
  delayed: boolean,
  immediate = false,
): { ok: boolean } {
  const zeroed = zeroedPlayer(state);
  const survival = modeOf(state) === "sobrevivencia";
  const trickPlays = state.trick;
  const potPlays = potOf(state);
  const toHand: CardT[] = [];
  let discarded = 0;
  for (const play of [...trickPlays, ...potPlays]) {
    if (play.card.collectedOnce) {
      discarded += 1; // 2ª recolhida: sai de jogo, sem ponto pra ninguém
    } else {
      play.card.collectedOnce = true;
      toHand.push(play.card);
    }
  }
  player.hand.push(...toHand);
  state.lastTrick = {
    number: state.trickNumber,
    plays: state.trick,
    winnerId: player.id,
    ledSuit: state.ledSuit,
    tied: false,
    potCards: 0,
    potCardCount: trickPlays.length + potPlays.length,
    collected: true,
    toHandCount: toHand.length,
  };
  const parts: string[] = [];
  if (toHand.length > 0)
    parts.push(
      `${toHand.length} ${toHand.length === 1 ? "carta vai" : "cartas vão"} pra mão de ${player.name} com pontinho dourado`,
    );
  if (discarded > 0)
    parts.push(
      `${discarded} ${discarded === 1 ? "carta já recolhida sai" : "cartas já recolhidas saem"} de jogo`,
    );
  pushEvent(
    state,
    "collect",
    player.id,
    `${delayed ? "Ninguém mais tinha o naipe: " : `${player.name} não tinha o naipe e o baralho acabou — `}` +
      `${player.name} recolheu ${zeroed ? "a última vaza" : `a vaza ${state.trickNumber}`}` +
      `${potPlays.length > 0 ? " e o pote acumulado" : ""}, sem ponto: ${parts.join(" e ")}` +
      `${immediate && !zeroed ? `. ${player.name} abre outra vaza pra todos jogarem` : ""}.`,
  );
  state.pot = [];
  state.potLeaderId = null;
  state.trick = [];
  state.ledSuit = null;
  state.forcedCardId = null;
  resetTrickPass(state);
  state.trickNumber += 1;
  if (survival) {
    markEliminated(state);
    const withCards = activePlayers(state).filter((p) => p.hand.length > 0);
    if (withCards.length <= 1) {
      closeSurvival(
        state,
        withCards.length === 1
          ? `Só ${withCards[0]?.name} ficou com cartas na mão.`
          : "Todos ficaram sem cartas ao mesmo tempo.",
        { winnerId: player.id, finalTrickPoints: 0, potPoints: 0, tiedFinalTrick: false, collectedFinalTrick: true },
      );
    } else {
      state.leaderId = player.id;
      setTurn(state, player.id);
    }
    return { ok: true };
  }
  if (zeroed) {
    closeMatch(
      state,
      {
        zeroedById: zeroed.id,
        finalTrickWinnerId: player.id,
        finalTrickPoints: 0,
        potPoints: 0,
        tiedFinalTrick: false,
        collectedFinalTrick: true,
      },
      `${zeroed.name} zerou a mão — a última vaza foi recolhida sem ponto e a partida encerrou, sem compra depois dela.`,
    );
    return { ok: true };
  }
  if (endgameSweepNeeded(state)) {
    sweepRemainingHands(state, "Sobraram cartas de menos pra fechar outra vaza completa.");
    return { ok: true };
  }
  state.leaderId = player.id;
  setTurn(state, player.id);
  return { ok: true };
}

/**
 * Recolhe na hora? Com 4+ jogadores na partida, sim (Richard,
 * 2026-12-28): baralho esgotado, sem o naipe na vez, o jogador pega
 * as cartas da mesa na hora — mesmo sem a rodada ter passado por
 * todos — e abre outra vaza, pra ninguém ficar sem jogar. A exceção
 * é a última vaza (alguém já zerou a mão): ela roda até o fim, pra
 * quem ainda deve carta jogar antes de a partida encerrar. Com 2-3
 * jogadores também passa, como antes.
 */
export function collectsImmediately(state: GameState): boolean {
  return activePlayers(state).length >= 4 && !zeroedPlayer(state);
}

/**
 * Baralho esgotado e sem o naipe na vez (coringa pode ser gasto em vez
 * disso). Com 4+ jogadores (fora da última vaza): recolhe NA HORA as
 * cartas da mesa e do pote pra mão, sem ponto, e abre outra vaza pra
 * todos jogarem. Com 2-3 jogadores (ou na última vaza): se ainda há
 * quem deva carta, o jogador PASSA e a rodada continua; se alguém
 * depois tiver o naipe (ou gastar coringa), a vaza resolve normal;
 * se ninguém mais tiver, quem passou primeiro recolhe pra mão, sem
 * ponto. Sendo o último a jogar, recolhe na hora (ou entrega a quem
 * já tinha passado).
 */
export function collectTrick(
  state: GameState,
  player: PlayerT,
): { ok: boolean; error?: string; passed?: boolean } {
  if (finalizeZeroedBetweenTricks(state)) {
    return { ok: false, error: "A partida já encerrou: um jogador zerou a mão." };
  }
  const info = legalInfo(state, player);
  if (!info.canCollect) return { ok: false, error: "Você não pode recolher a vaza agora." };
  if (collectsImmediately(state)) {
    return awardCollect(state, player, false, true);
  }
  const owing = owingPlayers(state, player.id);
  if (owing.length > 0) {
    state.passedIds = [...passedIdsOf(state), player.id];
    const firstPasser = !state.pendingCollectorId;
    if (firstPasser) state.pendingCollectorId = player.id;
    state.lastMoveAt = Date.now();
    pushEvent(
      state,
      "collect",
      player.id,
      firstPasser
        ? `${player.name} não tem o naipe e o baralho acabou — passou a vez. A vaza continua: se ninguém mais tiver o naipe, ${player.name} recolhe as cartas pra mão, sem ponto.`
        : `${player.name} também não tem o naipe e passou a vez.`,
    );
    const next = nextOwing(state, player.id) ?? owing[0];
    if (next) setTurn(state, next.id);
    return { ok: true, passed: true };
  }
  // Ninguém mais deve carta: recolhe quem passou primeiro (pode ser
  // outro jogador, se este era o último e também não tinha o naipe).
  const recipient = playerById(state, state.pendingCollectorId ?? null) ?? player;
  return awardCollect(state, recipient, recipient.id !== player.id);
}

function resolveTrick(state: GameState): void {
  const contenders = topContenders(state);
  const firstTop = contenders[0] as TrickPlay;
  const potPlaysBefore = potOf(state);
  const potBefore = pointsForPlays(state, potPlaysBefore);
  const trickCount = pointsForPlays(state, state.trick);
  const tied = contenders.length > 1;
  // Alguém zerou a mão nesta vaza (ou já estava zerado, sala antiga):
  // esta é a última — resolve, entrega vaza + pote e encerra, sem a
  // compra pós-vaza que refaria a mão de quem zerou.
  const zeroed = zeroedPlayer(state);
  // Empate: ninguém leva — a vaza acumula no pote e quem jogou a maior
  // carta primeiro abre a próxima, podendo trocar o naipe. Na última
  // vaza não há próxima: vaza + pote ficam com quem jogou a maior
  // primeiro. Vitória: leva a vaza + todo o pote acumulado.
  const opener = playerById(state, firstTop.playerId) as PlayerT;

  if (tied && zeroed) {
    const total = potBefore + trickCount;
    opener.pile += total;
    state.lastTrick = {
      number: state.trickNumber,
      plays: state.trick,
      winnerId: opener.id,
      ledSuit: state.ledSuit,
      tied: true,
      potCards: total,
      potCardCount: potPlaysBefore.length + state.trick.length,
    };
    state.pot = [];
    state.potLeaderId = null;
  } else if (tied) {
    state.pot = [...potOf(state), ...state.trick];
    state.potLeaderId = opener.id;
    state.lastTrick = {
      number: state.trickNumber,
      plays: state.trick,
      winnerId: null,
      ledSuit: state.ledSuit,
      tied: true,
      potCards: pointsForPlays(state, state.pot),
      potCardCount: state.pot.length,
    };
  } else {
    const total = potBefore + trickCount;
    opener.pile += total;
    opener.tricks += 1;
    state.lastTrick = {
      number: state.trickNumber,
      plays: state.trick,
      winnerId: opener.id,
      ledSuit: state.ledSuit,
      tied: false,
      potCards: total,
      potCardCount: potPlaysBefore.length + state.trick.length,
    };
    state.pot = [];
    state.potLeaderId = null;
  }
  const resolvedNumber = state.trickNumber;
  state.trick = [];
  state.ledSuit = null;
  state.forcedCardId = null;
  resetTrickPass(state);
  state.trickNumber += 1;

  if (zeroed) {
    // Última vaza resolvida: nada de compra pós-vaza nem próxima vaza.
    if (tied) {
      pushEvent(
        state,
        "tie",
        opener.id,
        `Empate na maior carta (${cardLabel(firstTop.card)}) na última vaza! Sem próxima vaza pra disputar, ela e o pote acumulado (+${potBefore + trickCount} pontos) ficam com ${opener.name}, que jogou a maior primeiro.`,
      );
    } else if (potBefore > 0) {
      pushEvent(
        state,
        "trick",
        opener.id,
        `${opener.name} levou a última vaza e o pote acumulado (+${potBefore + trickCount} pontos: ${potBefore} do empate + ${trickCount} desta vaza).`,
      );
    } else {
      pushEvent(state, "trick", opener.id, `${opener.name} levou a última vaza (+${trickCount} pontos).`);
    }
    closeMatch(
      state,
      {
        zeroedById: zeroed.id,
        finalTrickWinnerId: opener.id,
        finalTrickPoints: trickCount,
        potPoints: potBefore,
        tiedFinalTrick: tied,
        collectedFinalTrick: false,
      },
      `${zeroed.name} zerou a mão — a última vaza foi resolvida e a partida encerrou, sem compra depois dela.`,
    );
    return;
  }

  // Everyone in the match draws 1 card after the trick — tied or not —
  // starting from whoever opens the next one (spectators only watch).
  const active = activePlayers(state);
  let cursor: PlayerT | undefined = opener;
  for (let i = 0; i < active.length && state.deck.length > 0; i++) {
    const card = state.deck.pop();
    if (card && cursor) cursor.hand.push(card);
    if (cursor) {
      const idx = active.findIndex((p) => p.id === cursor?.id);
      cursor = active[(idx + 1) % active.length];
    }
  }

  // Opener leads; if their hand is empty (endgame), the lead passes on
  // to the next player in the match (never a spectator). Bounded: when
  // every hand is empty the game ends below instead of passing forever.
  let leader = opener;
  for (let i = 0; i < active.length && leader.hand.length === 0; i++) {
    const idx = active.findIndex((p) => p.id === leader.id);
    const next = active[(idx + 1) % active.length];
    if (!next || next.id === leader.id) break;
    leader = next;
  }
  const withCards = active.filter((p) => p.hand.length > 0);
  const survival = modeOf(state) === "sobrevivencia";
  if (survival) markEliminated(state);
  const willEnd =
    state.deck.length === 0 && (withCards.length <= 1 || endgameSweepNeeded(state));

  if (tied) {
    const potTotal = potOf(state).length;
    const potPointsTotal = pointsForPlays(state, potOf(state));
    pushEvent(
      state,
      "tie",
      opener.id,
      willEnd
        ? `Empate na maior carta (${cardLabel(firstTop.card)}) na vaza ${resolvedNumber}! Ninguém leva: as cartas acumulam no pote (${potTotal} cartas, ${potPointsTotal} pontos em jogo).`
        : leader.id === opener.id
        ? `Empate na maior carta (${cardLabel(firstTop.card)}) na vaza ${resolvedNumber}! Ninguém leva: as cartas acumulam no pote (${potTotal} cartas, ${potPointsTotal} pontos em jogo). ${opener.name}, que jogou a maior primeiro, abre a próxima e pode trocar o naipe — quem fizer fica com tudo.`
        : `Empate na maior carta (${cardLabel(firstTop.card)}) na vaza ${resolvedNumber}! Ninguém leva: as cartas acumulam no pote (${potTotal} cartas, ${potPointsTotal} pontos em jogo). ${opener.name} jogou a maior primeiro, mas está sem cartas — ${leader.name} abre a próxima e pode trocar o naipe.`,
    );
  } else if (potBefore > 0) {
    pushEvent(
      state,
      "trick",
      opener.id,
      `${opener.name} levou a vaza ${resolvedNumber} e o pote acumulado (+${potBefore + trickCount} pontos: ${potBefore} do empate + ${trickCount} desta vaza).`,
    );
  } else {
    pushEvent(state, "trick", opener.id, `${opener.name} levou a vaza ${resolvedNumber} (+${trickCount} pontos).`);
  }

  if (survival && state.deck.length === 0 && withCards.length <= 1) {
    closeSurvival(
      state,
      withCards.length === 1
        ? `Só ${withCards[0]?.name} ficou com cartas na mão.`
        : "Todos ficaram sem cartas ao mesmo tempo.",
      {
        winnerId: tied ? null : opener.id,
        finalTrickPoints: tied ? 0 : trickCount,
        potPoints: tied ? undefined : potBefore,
        tiedFinalTrick: tied,
        collectedFinalTrick: false,
      },
    );
    return;
  }
  if (state.deck.length === 0 && withCards.length === 0) {
    // Sem cartas pra disputar o pote, ele fica com quem jogou primeiro
    // a maior carta empatada (sweep cuida disso); sem pote, só encerra.
    if (potOf(state).length > 0) {
      sweepRemainingHands(state, "Acabaram as cartas com o pote ainda em jogo.");
    } else {
      finishGame(state);
    }
    return;
  }
  if (state.deck.length === 0 && withCards.length === 1) {
    sweepRemainingHands(state, `Só ${withCards[0]?.name} tinha cartas.`);
    return;
  }
  if (endgameSweepNeeded(state)) {
    sweepRemainingHands(state, "Sobraram cartas de menos pra fechar outra vaza completa.");
    return;
  }

  state.leaderId = leader.id;
  setTurn(state, leader.id);
}

export function playCard(state: GameState, player: PlayerT, cardId: string): { ok: boolean; error?: string } {
  if (finalizeZeroedBetweenTricks(state)) {
    return { ok: false, error: "A partida já encerrou: um jogador zerou a mão." };
  }
  const info = legalInfo(state, player);
  if (!info.playableIds.includes(cardId)) {
    return { ok: false, error: "Essa carta não pode ser jogada agora." };
  }
  const idx = player.hand.findIndex((c) => c.id === cardId);
  if (idx < 0) return { ok: false, error: "Carta não está na sua mão." };
  const [card] = player.hand.splice(idx, 1) as [CardT];
  if (state.ledSuit === null && card.suit !== null) state.ledSuit = card.suit;
  state.trick.push({ playerId: player.id, card });
  // Alguém depois de quem passou tinha o naipe (ou gastou coringa): a
  // recolhida pendente cai e a vaza resolve normal — maior carta leva.
  if (state.pendingCollectorId && state.pendingCollectorId !== player.id) {
    state.pendingCollectorId = null;
  }
  state.forcedCardId = null;
  state.lastMoveAt = Date.now();
  if (card.suit === null) {
    pushEvent(state, "joker", player.id, `${player.name} jogou um CORINGA!`);
  } else {
    pushEvent(state, "play", player.id, `${player.name} jogou ${cardLabel(card)}.`);
  }
  // Zerou a mão: o primeiro a zerar dispara o fim — quem ainda deve
  // carta nesta vaza joga, ela é resolvida e a partida encerra.
  if (player.hand.length === 0 && modeOf(state) === "sobrevivencia") {
    if (state.deck.length === 0) {
      pushEvent(
        state,
        "system",
        player.id,
        `${player.name} ficou sem cartas com o baralho acabado — está fora da sobrevivência quando a vaza resolver.`,
      );
    }
  } else if (player.hand.length === 0 && !state.zeroedById) {
    state.zeroedById = player.id;
    pushEvent(
      state,
      "system",
      player.id,
      `${player.name} zerou a mão! Esta é a última vaza: quem ainda deve carta joga, a vaza é resolvida e a partida encerra.`,
    );
  }

  // Next player who still owes a card in this trick (empty hands and
  // players who passed without the suit sit out the rest of it).
  const next = nextOwing(state, player.id);
  if (!next) {
    const collector = playerById(state, state.pendingCollectorId ?? null);
    if (collector) awardCollect(state, collector, true);
    else resolveTrick(state);
  } else {
    setTurn(state, next.id);
  }
  return { ok: true };
}

export function cardLabel(card: CardT): string {
  if (card.suit === null) return "Coringa";
  const ranks: Record<number, string> = { 11: "J", 12: "Q", 13: "K", 14: "A" };
  const suits: Record<Suit, string> = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
  return `${ranks[card.rank] ?? card.rank}${suits[card.suit]}`;
}

/**
 * Jogada automática quando o tempo estoura (humano ou robô):
 * - tem o naipe: joga a MAIOR carta do naipe;
 * - não tem: compra automaticamente até vir o naipe e joga essa carta;
 * - abrindo a vaza: maior carta com naipe (coringa só se for o que há);
 * - baralho esgotado sem o naipe: com 4+ recolhe na hora e abre outra
 *   vaza; com 2-3 (ou na última vaza) passa e recolhe no fim só se
 *   ninguém depois tiver o naipe. Recolher nunca dá ponto.
 * Na última vaza joga a carta devida normalmente; depois do fim, nada.
 */
export function autoPlayTurn(state: GameState): boolean {
  if (finalizeZeroedBetweenTricks(state)) return true;
  if (state.status !== "playing" || !state.turnId) return false;
  const player = playerById(state, state.turnId);
  if (!player || player.hand.length === 0) return false;
  const byRankDesc = (a: CardT, b: CardT) => b.rank - a.rank;
  const suited = player.hand.filter((c) => c.suit !== null);
  const jokers = player.hand.filter((c) => c.suit === null);

  pushEvent(state, "system", player.id, `Tempo esgotado para ${player.name} — jogada automática.`);

  // Carta da vez: se o jogador comprou o naipe e não jogou, ela é
  // jogada automaticamente aqui. Se por algum motivo ela não puder
  // sair (id velho fora da mão), limpa e segue a lógica normal abaixo
  // em vez de devolver false e deixar a partida travada no prazo.
  if (state.forcedCardId) {
    const forcedId = state.forcedCardId;
    if (player.hand.some((c) => c.id === forcedId) && playCard(state, player, forcedId).ok) {
      return true;
    }
    state.forcedCardId = null;
  }

  if (state.trick.length === 0 || state.ledSuit === null) {
    const card = [...suited].sort(byRankDesc)[0] ?? jokers[0];
    return card ? playCard(state, player, card.id).ok : false;
  }

  const suitCards = player.hand.filter((c) => c.suit === state.ledSuit);
  if (suitCards.length > 0) {
    const card = [...suitCards].sort(byRankDesc)[0] as CardT;
    return playCard(state, player, card.id).ok;
  }

  // Sem o naipe: compra até achar (a carta achada fica forçada e é jogada).
  if (state.deck.length > 0) {
    const result = drawUntilSuit(state, player);
    if (result.ok && result.forced && state.forcedCardId) {
      return playCard(state, player, state.forcedCardId).ok;
    }
  }
  // Baralho esgotado sem o naipe: recolhe na hora (4+ jogadores) ou
  // passa a vaza (2-3 / última vaza). Se recolheu e abre a próxima,
  // a jogada automática já sai com a maior carta de outro naipe.
  if (legalInfo(state, player).canCollect) {
    if (!collectTrick(state, player).ok) return false;
    if (state.status !== "playing") return true; // última vaza recolhida: partida encerrada
    if (state.turnId !== player.id || state.trick.length > 0) return true; // passou: vaza continua
    const lead = [...player.hand.filter((c) => c.suit !== null)].sort(byRankDesc)[0]
      ?? player.hand.find((c) => c.suit === null);
    return lead ? playCard(state, player, lead.id).ok : false;
  }
  const fallback = [...suited].sort((a, b) => a.rank - b.rank)[0] ?? jokers[0];
  return fallback ? playCard(state, player, fallback.id).ok : false;
}

/**
 * Se o prazo da jogada atual estourou, executa a jogada automática.
 * Sala antiga entre vazas com mão zerada finaliza na hora, sem esperar
 * o prazo — o relógio nunca ressuscita uma partida que já devia ter acabado.
 */
export function enforceTurnTimeout(state: GameState, now = Date.now()): boolean {
  if (finalizeZeroedBetweenTricks(state)) return true;
  if (state.status !== "playing" || !state.turnId) return false;
  if (state.turnDeadlineAt == null) {
    // Estado antigo sem prazo: conta a partir da última jogada.
    state.turnDeadlineAt = (state.lastMoveAt || now) + turnMsOf(state);
  }
  if (now < state.turnDeadlineAt) return false;
  return autoPlayTurn(state);
}

/**
 * Robô estrategista (todos os modos), decisão imediata a partir da mesa:
 *
 * Regras principais sempre respeitadas: carta forçada é jogada, sem o
 * naipe compra até achar (ou, com o baralho esgotado, recolhe na hora
 * com 4+ jogadores / passa com 2-3 — recolher nunca dá ponto), coringa é
 * opcional e guardado para quando vale.
 *
 * - Duplas: se o parceiro já está vencendo a vaza sozinho, joga a MENOR
 *   carta do naipe (nunca empata com ele nem passa por cima) e guarda as
 *   fortes. Se o parceiro está empatado no topo com um adversário, quebra
 *   o empate com a menor carta que vence, se tiver. Se um adversário está
 *   vencendo, toma a vaza com a menor carta que vence.
 * - Solo (e adversário vencendo nas duplas): toma com a menor carta que
 *   vence — levar a vaza e abrir a próxima vale mais que guardar a forte
 *   (provado em simulação contra a lógica antiga). Sem carta que vença,
 *   desvia com a menor — nunca empata no topo de graça (empate só pra
 *   negar um pote grande na última posição).
 * - Coringa: só sai pra levar vaza/pote que vale (pote grande, última
 *   posição com vaza cheia, Coringa maluco) — nunca pra roubar do
 *   parceiro, nunca em cima de outro coringa (empataria) salvo negar pote
 *   enorme sendo o último a jogar.
 * - Abrindo a vaza: abre com a maior carta com naipe, guardando o
 *   coringa (coringa abrindo só em pote enorme sem A). Na Sobrevivência
 *   prefere comprar a gastar
 *   coringa sem naipe (carta na mão é vida) e recolher sempre que pode.
 * - Última vaza (alguém zerou): coringa sai mais fácil, porque não há
 *   próxima vaza pra guardar — mas comprar continua bom (as cartas
 *   compradas viram pontos da mão no fechamento).
 */
export function botStep(state: GameState): boolean {
  if (finalizeZeroedBetweenTricks(state)) return true;
  if (state.status !== "playing" || !state.turnId) return false;
  const bot = playerById(state, state.turnId);
  if (!bot || !bot.isBot || bot.hand.length === 0) return false;
  const info = legalInfo(state, bot);
  const play = (card: CardT | undefined) => (card ? playCard(state, bot, card.id).ok : false);
  const byRank = (a: CardT, b: CardT) => a.rank - b.rank;
  const mode = modeOf(state);
  const duplas = mode === "duplas" && bot.team !== null && bot.team !== undefined;
  const finalTrick = isFinalTrick(state);
  // Valor em pontos do que está na mesa: vaza atual + pote acumulado.
  const potPoints = pointsForPlays(state, potOf(state));
  const trickPoints = pointsForPlays(state, state.trick);
  const tableValue = potPoints + trickPoints;

  if (info.forcedCardId) return play(bot.hand.find((c) => c.id === info.forcedCardId));
  const playable = bot.hand.filter((c) => info.playableIds.includes(c.id));
  const joker = playable.find((c) => c.suit === null);
  const suitPlays = playable.filter((c) => c.suit !== null).sort(byRank);

  // Quem ainda joga depois do robô nesta vaza (posição na mesa).
  const playedIds = new Set(state.trick.map((t) => t.playerId));
  const passedIds = new Set(passedIdsOf(state));
  const remainingAfter = activePlayers(state).filter(
    (p) => p.id !== bot.id && !playedIds.has(p.id) && !passedIds.has(p.id) && p.hand.length > 0,
  ).length;
  const isLast = remainingAfter === 0;

  // --- Abrindo a vaza (ou naipe ainda não definido: coringa abriu) ---
  if (state.trick.length === 0 || state.ledSuit === null) {
    // Coringa já na mesa vencendo: só outro coringa empata — não vale
    // gastar; joga a menor carta com naipe (ela define o naipe).
    const jokerOnTable = state.trick.some((t) => t.card.suit === null);
    if (jokerOnTable) return play(suitPlays[0] ?? playable[0]);
    if (suitPlays.length === 0) return play(joker ?? playable[0]);
    const strongest = suitPlays.at(-1) as CardT;
    // Pote enorme sem A na mão: o coringa abre e segura a vaza (se outro
    // coringa empatar, o robô jogou o primeiro e abre a próxima).
    if (potPoints >= 10 && joker && strongest.rank < 14) return play(joker);
    // Abrindo: maior carta com naipe, guardando o coringa. Com pote em
    // jogo é a mesma força — quem abre forte leva o pote pra casa.
    return play(strongest);
  }

  // --- Seguindo a vaza ---
  const contenders = topContenders(state);
  const topRank = Math.max(...contenders.map((t) => t.card.rank));
  const jokerOnTable = contenders.some((t) => t.card.suit === null);
  const partnerOf = (id: string) =>
    duplas && id !== bot.id && playerById(state, id)?.team === bot.team;
  const partnerWinningAlone =
    contenders.length === 1 && partnerOf((contenders[0] as TrickPlay).playerId);
  const partnerTiedTop = contenders.length > 1 && contenders.some((t) => partnerOf(t.playerId));

  // Baralho esgotado sem o naipe. Com 4+ jogadores o robô recolheria
  // NA HORA: cartas pra mão, zero ponto — inclusive roubando a vaza
  // que o parceiro já estava vencendo. Por isso, recolhendo na hora,
  // o coringa sai mais fácil (leva os pontos em vez de pegar as
  // cartas de graça pro monte de ninguém). Com 2-3 (ou última vaza)
  // passar pode entregar a vaza a quem tiver o naipe depois, e o
  // coringa só sai se a mesa vale muito; sendo o último, recolher
  // já garante as cartas pra mão.
  if (info.canCollect) {
    const immediate = collectsImmediately(state);
    const jokerWorthIt =
      !!joker &&
      !jokerOnTable &&
      (immediate
        ? partnerWinningAlone ||
          tableValue >= 4 ||
          (mode === "coringa-maluco" && tableValue >= 3)
        : !isLast &&
          !partnerWinningAlone &&
          (tableValue >= 7 ||
            (finalTrick && tableValue >= 4) ||
            (mode === "coringa-maluco" && tableValue >= 5)));
    if (jokerWorthIt) return play(joker);
    return collectTrick(state, bot).ok;
  }

  // Sem o naipe: comprar é o padrão (a carta forçada pode até vencer, e
  // as compradas viram pontos da mão). Coringa só pra levar mesa cheia
  // de adversário — nunca pra roubar vaza do parceiro.
  if (info.canDraw) {
    const stealFromPartner = partnerWinningAlone || partnerTiedTop;
    const jokerWorthIt =
      !!joker &&
      !jokerOnTable &&
      !stealFromPartner &&
      (tableValue >= 8 ||
        (isLast && tableValue >= 5) ||
        (finalTrick && tableValue >= 4) ||
        (mode === "coringa-maluco" && tableValue >= 6));
    if (jokerWorthIt) return play(joker);
    const result = drawUntilSuit(state, bot);
    if (!result.ok) return false;
    if (result.forced && state.forcedCardId) {
      return play(bot.hand.find((c) => c.id === state.forcedCardId));
    }
    // Baralho esgotado sem o naipe: recolhe na hora (4+) ou passa a
    // vaza (2-3 / última vaza), recolhendo sem ponto se ninguém tiver.
    return collectTrick(state, bot).ok;
  }

  if (suitPlays.length === 0) return play(joker ?? playable[0]);

  const lowest = suitPlays[0] as CardT;
  // Menor carta que não empata com o topo (empatar entrega a vaza ao pote).
  const duck = suitPlays.find((c) => c.rank !== topRank) ?? lowest;
  const winning = suitPlays.find((c) => c.rank > topRank && !jokerOnTable);

  // Parceiro vencendo sozinho: menor carta do naipe, sem empatar com ele
  // e sem passar por cima — as fortes ficam guardadas pra próxima. Se
  // toda carta do naipe empataria com o parceiro, o coringa garante a
  // vaza pra dupla quando a mesa vale.
  if (partnerWinningAlone) {
    if (joker && suitPlays.every((c) => c.rank === topRank) && tableValue >= 4) return play(joker);
    return play(duck);
  }

  // Parceiro empatado no topo: quebra o empate pra dupla com a menor
  // carta que vence; sem ela, desvia com a menor que não piora o empate.
  if (partnerTiedTop) return play(winning ?? duck);

  if (winning) {
    // Toma com a menor carta que vence: levar a vaza e abrir a próxima
    // vale mais que guardar a forte (simulação novo x antigo provou).
    return play(winning);
  }

  // Não vence com o naipe. Coringa leva a mesa se valer — posição e pote
  // mandam; em cima de outro coringa só pra negar pote enorme no fim.
  if (joker) {
    const jokerWorthIt = jokerOnTable
      ? isLast && tableValue >= 10
      : tableValue >= 7 ||
        (isLast && tableValue >= 4) ||
        (finalTrick && tableValue >= 3) ||
        (mode === "coringa-maluco" && tableValue >= 5);
    if (jokerWorthIt) return play(joker);
  }

  // Empatar no topo de propósito só nega pote grande sendo o último:
  // a vaza vai pro pote em vez de ir pro adversário.
  const tieCard = suitPlays.find((c) => c.rank === topRank && !jokerOnTable);
  if (tieCard && isLast && tableValue >= 8) return play(tieCard);
  return play(duck);
}
