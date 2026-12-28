import { z } from "zod";

// Camada pública (Vercel + Supabase): as mesmas ações do artifact, sem o SDK
// da plataforma. O estado autoritativo vive no Postgres do Supabase; esta
// função da Vercel é a única que lê/escreve salas (service_role), então as
// mãos alheias nunca chegam ao navegador.
export interface RoomStore {
  load(code: string): Promise<GameState | null>;
  insert(state: GameState): Promise<boolean>;
  save(state: GameState, expectedVersion: number): Promise<boolean>;
  remove(code: string): Promise<void>;
}
export interface Ctx { store: RoomStore; deviceKey: string }
type ActionDef<R, S> = { description: string; request: z.ZodType<R>; response: z.ZodType<unknown>; handler: (ctx: Ctx, args: R) => Promise<S> };
function defineAction<R, S>(def: ActionDef<R, S>): ActionDef<R, S> { return def; }
import {
  BOT_NAMES,
  CHAMP_MAX_MATCHES,
  CHAMP_MIN_MATCHES,
  GAME_MODES,
  MODE_LABEL,
  PLAYER_COLOR_IDS,
  THEMES,
  assignPlayerColor,
  effectivePlayerColors,
  applyNextMode,
  champMatchesOf,
  champWinModeOf,
  resetChampionshipTable,
  setChampionshipConfig,
  botStep,
  collectTrick,
  drawUntilSuit,
  enforceTurnTimeout,
  finalizeZeroedBetweenTricks,
  legalInfo,
  modeOf,
  nextModeOf,
  newRoom,
  playCard,
  pointsForPlays,
  potOf,
  playerById,
  pushEvent,
  randId,
  roomCode,
  startGame,
  themeOf,
  turnMsOf,
  type ChampWinMode,
  type GameMode,
  type GameState,
  type PlayerT,
  type ThemeId,
} from "./game";

const themeSchema = z.enum(["monte", "nanquim"]);
/** Entrada aceita temas antigos/removidos e entrega o substituto (themeOf). */
const themeInputSchema = z
  .enum(["monte", "marmore", "taverna", "neon", "nanquim", "pergaminho"])
  .transform((t) => themeOf(t));
const modeSchema = z.enum([
  "classico",
  "duplas",
  "sem-coringa",
  "coringa-maluco",
  "curta",
  "sobrevivencia",
  "campeonato",
]);
/** Campeonato: ganhar por rounds (mais partidas vencidas) ou somatória de pontos. */
const champWinModeSchema = z.enum(["rounds", "points"]);
const nameSchema = z
  .string()
  .trim()
  .min(1, "Escolha um nome para jogar.")
  .max(9, "Nome com até 9 letras, pra caber nas caixinhas da mesa.");
const codeSchema = z.string().trim().min(4).max(8);
/** Cor escolhida ao lado do nome; null/ausente = automática. */
const colorSchema = z.enum([...PLAYER_COLOR_IDS]).nullable().optional();
const tokenSchema = z.string().min(1).max(64);

const cardSchema = z.object({
  id: z.string(),
  suit: z.enum(["spades", "hearts", "diamonds", "clubs"]).nullable(),
  rank: z.number(),
  /** Já recolhida (voltou pra mão): recolher nunca dá ponto; na mão no fechamento vale 0. */
  collectedOnce: z.boolean().optional(),
});

const roomViewSchema = z.object({
  code: z.string(),
  status: z.enum(["lobby", "playing", "finished"]),
  hostId: z.string(),
  maxPlayers: z.number(),
  decks: z.number(),
  theme: themeSchema,
  mode: modeSchema,
  /** Modo da revanche escolhido pelo criador na tela final (= mode se não escolheu). */
  nextMode: modeSchema,
  /** Campeonato: partidas já fechadas e somadas; total é championshipMatches. */
  champMatchesDone: z.number(),
  championshipMatches: z.number(),
  /** Campeonato: critério atual (rounds ou somatória de pontos). */
  champWinMode: champWinModeSchema,
  /** Próximo campeonato (tela final/lobby): total e critério escolhidos. */
  nextChampionshipMatches: z.number(),
  nextChampWinMode: champWinModeSchema,
  deckCount: z.number(),
  trickNumber: z.number(),
  ledSuit: z.enum(["spades", "hearts", "diamonds", "clubs"]).nullable(),
  leaderId: z.string().nullable(),
  turnId: z.string().nullable(),
  trick: z.array(z.object({ playerId: z.string(), card: cardSchema })),
  lastTrick: z
    .object({
      number: z.number(),
      winnerId: z.string().nullable(),
      ledSuit: z.enum(["spades", "hearts", "diamonds", "clubs"]).nullable(),
      plays: z.array(z.object({ playerId: z.string(), card: cardSchema })),
      tied: z.boolean(),
      potCards: z.number(),
      potCardCount: z.number(),
      collected: z.boolean(),
      toHandCount: z.number(),
    })
    .nullable(),
  potCount: z.number(),
  /** Quem passou nesta vaza (sem o naipe, baralho esgotado). */
  passedIds: z.array(z.string()),
  /** Quem recolhe no fim se ninguém depois tiver o naipe (2-3 jogadores ou última vaza; com 4+ recolhe na hora). */
  pendingCollectorId: z.string().nullable(),
  /** Pontos que o pote vale (coringa maluco: coringa no pote vale 2). */
  potPoints: z.number(),
  potLeaderId: z.string().nullable(),
  winners: z.array(z.string()),
  /** Primeiro a zerar a mão: a vaza em andamento é a última. */
  zeroedById: z.string().nullable(),
  /** Como os pontos fecharam, pra tela final declarar. */
  endSummary: z
    .object({
      zeroedById: z.string().nullable(),
      finalTrickWinnerId: z.string().nullable(),
      finalTrickPoints: z.number(),
      potPoints: z.number(),
      tiedFinalTrick: z.boolean(),
      collectedFinalTrick: z.boolean(),
      handPoints: z.array(z.object({ playerId: z.string(), points: z.number() })),
      deckLeft: z.number(),
      survivorId: z.string().nullable(),
      mode: modeSchema,
    })
    .nullable(),
  players: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      isBot: z.boolean(),
      isHost: z.boolean(),
      handCount: z.number(),
      spectating: z.boolean(),
      pile: z.number(),
      tricks: z.number(),
      team: z.number().nullable(),
      eliminated: z.boolean(),
      champPoints: z.number(),
      champWins: z.number(),
      color: z.enum([...PLAYER_COLOR_IDS]),
    }),
  ),
  events: z.array(
    z.object({
      id: z.number(),
      kind: z.string(),
      playerId: z.string().nullable(),
      text: z.string(),
      at: z.number(),
    }),
  ),
  you: z.object({
    playerId: z.string(),
    hand: z.array(cardSchema),
    playableIds: z.array(z.string()),
    mustDraw: z.boolean(),
    canDraw: z.boolean(),
    forcedCardId: z.string().nullable(),
    canCollect: z.boolean(),
    isHost: z.boolean(),
    spectating: z.boolean(),
  }),
  version: z.number(),
  lastMoveAt: z.number(),
  turnDeadlineAt: z.number().nullable(),
  turnMs: z.number(),
  serverNow: z.number(),
});

type RoomView = z.infer<typeof roomViewSchema>;

function buildView(state: GameState, me: PlayerT): RoomView {
  const info = legalInfo(state, me);
  const colors = effectivePlayerColors(state);
  return {
    code: state.code,
    status: state.status,
    hostId: state.hostId,
    maxPlayers: state.maxPlayers,
    decks: state.decks,
    theme: themeOf(state.theme),
    mode: modeOf(state),
    nextMode: nextModeOf(state),
    champMatchesDone: state.champMatchesDone ?? 0,
    championshipMatches: champMatchesOf(state),
    champWinMode: champWinModeOf(state),
    nextChampionshipMatches: state.nextChampMatchesTotal ?? champMatchesOf(state),
    nextChampWinMode: state.nextChampWinMode ?? champWinModeOf(state),
    deckCount: state.deck.length,
    trickNumber: state.trickNumber,
    ledSuit: state.ledSuit,
    leaderId: state.leaderId,
    turnId: state.turnId,
    trick: state.trick,
    lastTrick: state.lastTrick
      ? {
          number: state.lastTrick.number,
          winnerId: state.lastTrick.winnerId,
          ledSuit: state.lastTrick.ledSuit,
          plays: state.lastTrick.plays,
          tied: state.lastTrick.tied ?? false,
          potCards: state.lastTrick.potCards ?? state.lastTrick.plays.length,
          potCardCount: state.lastTrick.potCardCount ?? state.lastTrick.plays.length,
          collected: state.lastTrick.collected ?? false,
          toHandCount: state.lastTrick.toHandCount ?? 0,
        }
      : null,
    potCount: state.pot?.length ?? 0,
    passedIds: state.passedIds ?? [],
    pendingCollectorId: state.pendingCollectorId ?? null,
    potPoints: pointsForPlays(state, potOf(state)),
    potLeaderId: state.potLeaderId ?? null,
    winners: state.winners,
    zeroedById: state.zeroedById ?? null,
    endSummary: state.endSummary
      ? {
          ...state.endSummary,
          survivorId: state.endSummary.survivorId ?? null,
          mode: state.endSummary.mode ?? modeOf(state),
        }
      : null,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      isHost: p.id === state.hostId,
      handCount: p.hand.length,
      spectating: !!p.spectating,
      pile: p.pile,
      tricks: p.tricks,
      team: p.team ?? null,
      eliminated: !!p.eliminated,
      champPoints: p.champPoints ?? 0,
      champWins: p.champWins ?? 0,
      color: colors.get(p.id) ?? PLAYER_COLOR_IDS[0],
    })),
    events: state.events.slice(-24),
    you: {
      playerId: me.id,
      hand: me.hand,
      playableIds: info.playableIds,
      mustDraw: info.mustDraw,
      canDraw: info.canDraw,
      forcedCardId: info.forcedCardId,
      canCollect: info.canCollect,
      isHost: me.id === state.hostId,
      spectating: !!me.spectating,
    },
    version: state.version,
    lastMoveAt: state.lastMoveAt,
    turnDeadlineAt: state.turnDeadlineAt ?? null,
    turnMs: turnMsOf(state),
    serverNow: Date.now(),
  };
}

async function loadRoom(ctx: Ctx, code: string): Promise<{ state: GameState } | null> {
  const state = await ctx.store.load(code.toUpperCase());
  if (!state) return null;
  if (state.turnDeadlineAt === undefined) {
    state.turnDeadlineAt =
      state.status === "playing" && state.turnId ? (state.lastMoveAt || Date.now()) + turnMsOf(state) : null;
  }
  return { state };
}

async function saveRoom(ctx: Ctx, state: GameState): Promise<void> {
  const expected = state.version;
  state.version += 1;
  const ok = await ctx.store.save(state, expected);
  if (!ok) throw new Error("A mesa mudou ao mesmo tempo. Toque de novo.");
}

/** Apaga a sala de vez (sessão encerrada, sem nenhum humano): economiza armazenamento. */
async function deleteRoomRow(ctx: Ctx, code: string): Promise<void> {
  await ctx.store.remove(code);
}


function viewerKey(ctx: Ctx): string {
  // Identidade pública: id do aparelho guardado no navegador (sem conta).
  return ctx.deviceKey ? `device:${ctx.deviceKey}` : "";
}

function requirePlayer(state: GameState, token: string): PlayerT {
  const me = state.players.find((p) => !p.isBot && p.token !== "" && p.token === token);
  if (!me) throw new Error("Sua sessão nesta sala expirou. Entre de novo com o código e o mesmo nome.");
  return me;
}

function requireHost(state: GameState, token: string): PlayerT {
  const me = requirePlayer(state, token);
  if (me.id !== state.hostId) throw new Error("Só quem criou a sala pode fazer isso.");
  return me;
}

/** Retry seguro: jogada já aplicada não se repete (compra/jogada idempotente). */
function alreadyProcessed(state: GameState, actionId: string | undefined): boolean {
  return !!actionId && (state.processedActionIds ?? []).includes(actionId);
}
function markProcessed(state: GameState, actionId: string | undefined): void {
  if (!actionId) return;
  state.processedActionIds = [...(state.processedActionIds ?? []), actionId].slice(-40);
}

function addBotTo(state: GameState): PlayerT {
  const used = new Set(state.players.map((p) => p.name));
  const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Robô ${state.players.length}`;
  const bot: PlayerT = {
    id: randId(8),
    name,
    token: "",
    viewerKey: "",
    isBot: true,
    hand: [],
    pile: 0,
    tricks: 0,
    team: null,
    eliminated: false,
    champPoints: 0,
    champWins: 0,
  };
  assignPlayerColor(state, bot, null);
  state.players.push(bot);
  pushEvent(state, "join", bot.id, `${name} (robô) sentou à mesa.`);
  return bot;
}

const okError = z.object({ ok: z.boolean(), error: z.string().nullable() });

export const Actions = {
  createRoom: defineAction({
    description: "Cria uma sala de Rei do Monte com código curto, modo de jogo (clássico, duplas 2x2, sem coringa, coringa maluco, partida curta, sobrevivência ou campeonato — com número de partidas de 2 a 10 e vitória por rounds ou somatória de pontos), de 1 a 4 baralhos em qualquer modo (1 baralho = partida mais rápida; partida curta é sempre 1) e ritmo (15s ou 7s relâmpago); opcionalmente já completa com robôs e começa (partida rápida).",
    request: z.object({
      name: nameSchema,
      maxPlayers: z.number().int().min(2).max(6).default(4),
      decks: z.number().int().min(1).max(4).default(2),
      theme: themeInputSchema.default("monte"),
      mode: modeSchema.default("classico"),
      champMatches: z.number().int().min(CHAMP_MIN_MATCHES).max(CHAMP_MAX_MATCHES).default(5),
      champWinMode: champWinModeSchema.default("points"),
      quickBots: z.number().int().min(0).max(5).default(0),
      turnSeconds: z.union([z.literal(7), z.literal(15)]).default(15),
      color: colorSchema,
    }),
    response: z.object({
      code: z.string(),
      token: z.string(),
      playerId: z.string(),
      color: z.enum([...PLAYER_COLOR_IDS]),
      colorSubstituted: z.boolean(),
    }),
    async handler(ctx, args) {
      let code = roomCode();
      for (let tries = 0; tries < 12; tries++) {
        if (!(await ctx.store.load(code))) break;
        code = roomCode();
      }
      const mode = args.mode as GameMode;
      // Duplas rápida é sempre você + 3 robôs; curta é sempre 1 baralho.
      const quickBots = mode === "duplas" && args.quickBots > 0 ? 3 : args.quickBots;
      const maxPlayers = mode === "duplas" ? 4 : Math.max(args.maxPlayers, quickBots + 1);
      // Nos demais modos vale o que foi escolhido, de 1 (rápido) a 4.
      const decks = mode === "curta" ? 1 : args.decks;
      const { state, host } = newRoom(
        code,
        args.name,
        maxPlayers,
        decks,
        args.theme as ThemeId,
        args.turnSeconds * 1000,
        mode,
        args.champMatches,
        args.champWinMode as ChampWinMode,
      );
      host.viewerKey = viewerKey(ctx);
      const hostColor = assignPlayerColor(state, host, args.color ?? null);
      for (let i = 0; i < quickBots; i++) addBotTo(state);
      if (quickBots > 0) startGame(state);
      if (!(await ctx.store.insert(state))) throw new Error("Não consegui criar a sala agora. Toque de novo.");
      return { code, token: host.token, playerId: host.id, color: hostColor.color, colorSubstituted: hostColor.substituted };
    },
  }),

  joinRoom: defineAction({
    description: "Entra numa sala pelo código (nome novo com até 9 letras); no meio da partida entra como espectador e joga na próxima. A mesma conta recupera o lugar, mesmo com nome antigo maior.",
    // Aceita nome antigo maior só pra reconectar na própria cadeira;
    // cadeira nova exige até 9 letras (checado no handler).
    request: z.object({
      code: codeSchema,
      name: z.string().trim().min(1, "Escolha um nome para jogar.").max(20),
      color: colorSchema,
    }),
    response: z.object({
      code: z.string(),
      token: z.string(),
      playerId: z.string(),
      rejoined: z.boolean(),
      spectating: z.boolean(),
      color: z.enum([...PLAYER_COLOR_IDS]),
      colorSubstituted: z.boolean(),
    }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) throw new Error("Sala não encontrada. Confira o código.");
      const { state } = loaded;
      const existing = state.players.find(
        (p) => !p.isBot && p.name.toLowerCase() === args.name.toLowerCase(),
      );
      if (existing) {
        // Reconnection only for the verified identity bound to the seat —
        // knowing the code and a name is never enough to take someone's place.
        const key = viewerKey(ctx);
        if (!key || existing.viewerKey !== key) {
          throw new Error("Esse nome já está na mesa. Se é você, volte pela mesma conta/aparelho onde entrou — ou escolha outro nome.");
        }
        // Reconexão da mesma identidade: mantém o token da cadeira (não
        // rotaciona), pra outra aba/aparelho do mesmo jogador não cair.
        if (!existing.token) existing.token = randId(24);
        // Cor: se escolheu uma nova no aparelho e ela está livre (ou é
        // a mesma), vale na cadeira; ocupada, mantém a da sala e avisa.
        let colorSubstituted = false;
        if (args.color && args.color !== existing.color) {
          const taken = state.players.some((p) => p.id !== existing.id && p.color === args.color);
          if (!taken) {
            existing.color = args.color;
            existing.colorChosen = true;
          } else {
            colorSubstituted = true;
          }
        }
        if (!existing.color) assignPlayerColor(state, existing, args.color ?? null);
        const effective = effectivePlayerColors(state).get(existing.id) ?? PLAYER_COLOR_IDS[0];
        pushEvent(state, "join", existing.id, `${existing.name} voltou à mesa.`);
        await saveRoom(ctx, state);
        return { code: state.code, token: existing.token, playerId: existing.id, rejoined: true, spectating: !!existing.spectating, color: effective, colorSubstituted };
      }
      if (args.name.length > 9) {
        throw new Error("Nome com até 9 letras, pra caber nas caixinhas da mesa.");
      }
      const spectating = state.status !== "lobby";
      if (spectating && state.players.length >= 6) {
        throw new Error("A mesa já tem 6 pessoas. Peça uma nova sala.");
      }
      if (!spectating && state.players.length >= state.maxPlayers) throw new Error("A sala está cheia.");
      const player: PlayerT = {
        id: randId(8),
        name: args.name,
        token: randId(24),
        viewerKey: viewerKey(ctx),
        isBot: false,
        hand: [],
        spectating,
        pile: 0,
        tricks: 0,
        team: null,
        eliminated: false,
        champPoints: 0,
        champWins: 0,
      };
      const assigned = assignPlayerColor(state, player, args.color ?? null);
      state.players.push(player);
      if (spectating) {
        // Lugar garantido na próxima partida/revanche.
        state.maxPlayers = Math.max(state.maxPlayers, state.players.length);
        pushEvent(state, "join", player.id, `${player.name} entrou assistindo e joga na próxima partida.`);
      } else {
        pushEvent(state, "join", player.id, `${player.name} entrou na sala.`);
      }
      await saveRoom(ctx, state);
      return { code: state.code, token: player.token, playerId: player.id, rejoined: false, spectating, color: assigned.color, colorSubstituted: assigned.substituted };
    },
  }),

  getRoom: defineAction({
    description: "Estado da sala para este jogador: mesa pública + a própria mão (mãos alheias nunca são enviadas).",
    request: z.object({ code: codeSchema, token: tokenSchema }),
    response: z.object({ room: roomViewSchema }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) throw new Error("Sala não encontrada.");
      const me = requirePlayer(loaded.state, args.token);
      // Prazo estourado vale mesmo se ninguém chamou o tick; sala antiga
      // entre vazas com mão zerada também finaliza aqui.
      if (enforceTurnTimeout(loaded.state)) await saveRoom(ctx, loaded.state);
      return { room: buildView(loaded.state, me) };
    },
  }),

  configureRoom: defineAction({
    description: "Criador da sala ajusta modo de jogo, jogadores, baralhos (1 a 4 em qualquer modo; 1 = partida mais rápida) e ritmo (no lobby), escolhe o modo e os baralhos da revanche na tela final, configura o campeonato (quantas partidas, de 2 a 10, e se ganha por rounds ou somatória de pontos — no lobby e na tela final), zera a tabela do campeonato e muda o estilo pop (a qualquer momento).",
    request: z.object({
      code: codeSchema,
      token: tokenSchema,
      maxPlayers: z.number().int().min(2).max(6).optional(),
      decks: z.number().int().min(1).max(4).optional(),
      theme: themeInputSchema.optional(),
      mode: modeSchema.optional(),
      champMatches: z.number().int().min(CHAMP_MIN_MATCHES).max(CHAMP_MAX_MATCHES).optional(),
      champWinMode: champWinModeSchema.optional(),
      resetChampionship: z.boolean().optional(),
      turnSeconds: z.union([z.literal(7), z.literal(15)]).optional(),
    }),
    response: okError,
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada." };
      const { state } = loaded;
      try {
        requireHost(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sem permissão." };
      }
      if (args.theme && THEMES.includes(args.theme as ThemeId)) state.theme = args.theme as ThemeId;
      if (state.status === "finished" && args.mode && GAME_MODES.includes(args.mode as GameMode)) {
        // Tela final: o criador escolhe o modo da revanche. A partida que
        // acabou (placar, tabela do campeonato) não muda; a escolha só
        // vale quando a revanche começar, e todo mundo vê a escolha.
        state.nextMode = args.mode as GameMode;
        if (state.nextMode !== "campeonato") {
          state.nextChampMatchesTotal = undefined;
          state.nextChampWinMode = undefined;
        }
        pushEvent(state, "system", null, `Modo da revanche: ${MODE_LABEL[state.nextMode]} — escolha de quem criou a sala.`);
      }
      if (
        state.status === "finished" &&
        (args.champMatches !== undefined || args.champWinMode !== undefined) &&
        nextModeOf(state) === "campeonato"
      ) {
        // Quantas partidas + rounds ou somatória: se o campeonato que
        // vem é novo, fica pendente pra revanche; se é o mesmo em
        // andamento, vale na hora (sem encolher abaixo do já jogado).
        setChampionshipConfig(state, args.champMatches, args.champWinMode as ChampWinMode | undefined);
      }
      if (state.status === "lobby") {
        if (args.mode && GAME_MODES.includes(args.mode as GameMode) && args.mode !== modeOf(state)) {
          state.mode = args.mode as GameMode;
          state.nextMode = undefined;
          // Trocar de modo zera a tabela do campeonato. A configuração
          // (partidas/critério) fica guardada pra quando voltar.
          resetChampionshipTable(state);
          state.nextChampMatchesTotal = undefined;
          state.nextChampWinMode = undefined;
          for (const p of state.players) {
            p.team = null;
            p.eliminated = false;
          }
          pushEvent(state, "system", null, `Modo de jogo da sala: ${args.mode}.`);
        }
        if (args.champMatches !== undefined || args.champWinMode !== undefined) {
          setChampionshipConfig(state, args.champMatches, args.champWinMode as ChampWinMode | undefined);
        }
        if (args.resetChampionship) {
          resetChampionshipTable(state);
          pushEvent(state, "system", null, "Tabela do campeonato zerada pelo dono da sala.");
        }
        const mode = modeOf(state);
        if (args.maxPlayers) state.maxPlayers = Math.max(args.maxPlayers, state.players.length);
        if (args.decks) state.decks = args.decks;
        if (args.turnSeconds) state.turnMs = args.turnSeconds * 1000;
        if (mode === "duplas") state.maxPlayers = 4;
        if (mode === "curta") state.decks = 1;
        else state.decks = Math.min(4, Math.max(1, state.decks || 2));
      }
      if (state.status === "finished" && args.decks && nextModeOf(state) !== "curta") {
        // Baralhos da revanche: 1 pra partida rápida, até 4 pra longa.
        // A partida que acabou não muda; vale quando a revanche começar.
        state.decks = args.decks;
      }
      await saveRoom(ctx, state);
      return { ok: true, error: null };
    },
  }),

  addBot: defineAction({
    description: "Host adiciona um robô à mesa no lobby.",
    request: z.object({ code: codeSchema, token: tokenSchema }),
    response: okError,
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada." };
      const { state } = loaded;
      try {
        requireHost(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sem permissão." };
      }
      if (state.status !== "lobby") return { ok: false, error: "Só dá pra adicionar robô no lobby." };
      if (state.players.length >= state.maxPlayers) return { ok: false, error: "A mesa está cheia." };
      addBotTo(state);
      await saveRoom(ctx, state);
      return { ok: true, error: null };
    },
  }),

  removePlayer: defineAction({
    description: "Host remove um jogador ou robô no lobby.",
    request: z.object({ code: codeSchema, token: tokenSchema, playerId: z.string() }),
    response: okError,
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada." };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requireHost(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sem permissão." };
      }
      if (state.status !== "lobby") return { ok: false, error: "Só no lobby." };
      if (args.playerId === me.id) return { ok: false, error: "Você não pode se remover." };
      const target = playerById(state, args.playerId);
      if (!target) return { ok: false, error: "Jogador não encontrado." };
      state.players = state.players.filter((p) => p.id !== args.playerId);
      pushEvent(state, "leave", target.isBot ? null : target.id, `${target.name} saiu da mesa.`);
      await saveRoom(ctx, state);
      return { ok: true, error: null };
    },
  }),

  startGame: defineAction({
    description: "Inicia a partida (criador da sala no lobby; ao fim, o criador pede a revanche já no modo que ele escolheu na tela final).",
    request: z.object({ code: codeSchema, token: tokenSchema }),
    response: okError,
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada." };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requirePlayer(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sessão inválida." };
      }
      if (state.status === "playing") return { ok: false, error: "A partida já está rolando." };
      // Lobby e revanche: só quem criou a sala começa — na tela final é
      // ele quem escolhe o modo da revanche; os demais aguardam ou encerram.
      if (me.id !== state.hostId) {
        return {
          ok: false,
          error:
            state.status === "finished"
              ? "Só quem criou a sala pode pedir a revanche (e escolher o modo dela)."
              : "Só quem criou a sala pode começar.",
        };
      }
      if (state.players.length < 2) return { ok: false, error: "Precisa de pelo menos 2 jogadores (adicione um robô!)." };
      if (nextModeOf(state) === "duplas" && state.players.length !== 4) {
        return {
          ok: false,
          error: `Duplas 2×2 precisa de exatamente 4 jogadores (agora são ${state.players.length}). Adicione robôs ou remova alguém no lobby.`,
        };
      }
      startGame(state);
      await saveRoom(ctx, state);
      return { ok: true, error: null };
    },
  }),

  playCard: defineAction({
    description: "Joga uma carta da própria mão na hora (o relógio é só limite); quem zera a mão primeiro torna a vaza atual a última e encerra a partida ao resolvê-la. Retry com o mesmo actionId não duplica.",
    request: z.object({ code: codeSchema, token: tokenSchema, cardId: z.string(), actionId: z.string().max(64).optional() }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable(), room: roomViewSchema.nullable() }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada.", room: null };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requirePlayer(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sessão inválida.", room: null };
      }
      if (alreadyProcessed(state, args.actionId)) {
        return { ok: true, error: null, room: buildView(state, me) };
      }
      if (finalizeZeroedBetweenTricks(state)) {
        await saveRoom(ctx, state);
        return { ok: false, error: "A partida já encerrou: um jogador zerou a mão.", room: buildView(state, me) };
      }
      if (enforceTurnTimeout(state)) {
        await saveRoom(ctx, state);
        return { ok: false, error: "Tempo esgotado: a jogada foi automática.", room: buildView(state, me) };
      }
      const result = playCard(state, me, args.cardId);
      if (!result.ok) return { ok: false, error: result.error ?? "Jogada inválida.", room: buildView(state, me) };
      markProcessed(state, args.actionId);
      await saveRoom(ctx, state);
      return { ok: true, error: null, room: buildView(state, me) };
    },
  }),

  drawCard: defineAction({
    description: "Compra de uma vez até achar o naipe (imediato na sua vez); a carta do naipe fica forçada. Se o baralho esgotar sem o naipe: com 4+ jogadores recolha as cartas da mesa na hora pra mão, sem ponto, e abra outra vaza; com 2-3 (ou na última vaza) passe e só recolha se ninguém depois tiver o naipe. Retry seguro.",
    request: z.object({ code: codeSchema, token: tokenSchema, actionId: z.string().max(64).optional() }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      drawn: cardSchema.nullable(),
      forced: z.boolean(),
      drawnCount: z.number(),
      room: roomViewSchema.nullable(),
    }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada.", drawn: null, forced: false, drawnCount: 0, room: null };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requirePlayer(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sessão inválida.", drawn: null, forced: false, drawnCount: 0, room: null };
      }
      if (alreadyProcessed(state, args.actionId)) {
        const view = buildView(state, me);
        const forcedCard = view.you.forcedCardId
          ? (me.hand.find((c) => c.id === view.you.forcedCardId) ?? null)
          : null;
        return { ok: true, error: null, drawn: forcedCard, forced: !!forcedCard, drawnCount: 0, room: view };
      }
      if (finalizeZeroedBetweenTricks(state)) {
        await saveRoom(ctx, state);
        return { ok: false, error: "A partida já encerrou: um jogador zerou a mão.", drawn: null, forced: false, drawnCount: 0, room: buildView(state, me) };
      }
      if (enforceTurnTimeout(state)) {
        await saveRoom(ctx, state);
        return { ok: false, error: "Tempo esgotado: a jogada foi automática.", drawn: null, forced: false, drawnCount: 0, room: buildView(state, me) };
      }
      const result = drawUntilSuit(state, me);
      if (!result.ok) return { ok: false, error: result.error ?? "Não pode comprar.", drawn: null, forced: false, drawnCount: 0, room: buildView(state, me) };
      markProcessed(state, args.actionId);
      await saveRoom(ctx, state);
      return {
        ok: true,
        error: null,
        drawn: result.drawn ?? null,
        forced: result.forced ?? false,
        drawnCount: result.drawnCount ?? 0,
        room: buildView(state, me),
      };
    },
  }),

  collectTrick: defineAction({
    description: "Baralho esgotado e sem o naipe na vez: recolher NUNCA dá ponto — as cartas da vaza e do pote vão pra mão de quem recolheu (pontinho dourado; na mão no fechamento valem 0; carta já recolhida antes sai de jogo, também sem ponto). Com 4+ jogadores recolhe na hora, mesmo sem a rodada ter passado por todos, e abre outra vaza pra ninguém ficar sem jogar. Com 2-3 jogadores (ou na última vaza) passa a vez: se alguém depois tiver o naipe, a maior carta fica com a vaza; se ninguém mais tiver, quem passou primeiro recolhe. Coringa pode ser gasto em vez disso.",
    request: z.object({ code: codeSchema, token: tokenSchema, actionId: z.string().max(64).optional() }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable(), room: roomViewSchema.nullable() }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada.", room: null };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requirePlayer(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sessão inválida.", room: null };
      }
      if (alreadyProcessed(state, args.actionId)) {
        return { ok: true, error: null, room: buildView(state, me) };
      }
      if (finalizeZeroedBetweenTricks(state)) {
        await saveRoom(ctx, state);
        return { ok: false, error: "A partida já encerrou: um jogador zerou a mão.", room: buildView(state, me) };
      }
      if (enforceTurnTimeout(state)) {
        await saveRoom(ctx, state);
        return { ok: false, error: "Tempo esgotado: a jogada foi automática.", room: buildView(state, me) };
      }
      const result = collectTrick(state, me);
      if (!result.ok) return { ok: false, error: result.error ?? "Não pode recolher agora.", room: buildView(state, me) };
      markProcessed(state, args.actionId);
      await saveRoom(ctx, state);
      return { ok: true, error: null, room: buildView(state, me) };
    },
  }),

  tick: defineAction({
    description: "Avança o jogo: robô joga na hora na vez dele (compra e joga num passo); prazo estourado dispara a jogada automática.",
    request: z.object({ code: codeSchema, token: tokenSchema }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable(), room: roomViewSchema.nullable() }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada.", room: null };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requirePlayer(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sessão inválida.", room: null };
      }
      if (state.status !== "playing") return { ok: true, error: null, room: buildView(state, me) };
      if (enforceTurnTimeout(state)) {
        await saveRoom(ctx, state);
        return { ok: true, error: null, room: buildView(state, me) };
      }
      const turn = playerById(state, state.turnId);
      if (!turn?.isBot) return { ok: true, error: null, room: buildView(state, me) };
      // Trava curta contra ticks simultâneos de vários aparelhos.
      if (Date.now() - state.lastMoveAt < 120) return { ok: true, error: null, room: buildView(state, me) };
      if (botStep(state)) await saveRoom(ctx, state);
      return { ok: true, error: null, room: buildView(state, me) };
    },
  }),

  convertToBot: defineAction({
    description: "Host transforma um jogador travado em robô para a partida continuar.",
    request: z.object({ code: codeSchema, token: tokenSchema, playerId: z.string() }),
    response: okError,
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada." };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requireHost(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sem permissão." };
      }
      const target = playerById(state, args.playerId);
      if (!target || target.isBot || target.spectating) return { ok: false, error: "Jogador não encontrado." };
      if (target.id === me.id) return { ok: false, error: "Você não pode virar robô." };
      target.isBot = true;
      target.token = "";
      state.lastMoveAt = Date.now() - 1000;
      pushEvent(state, "system", target.id, `${target.name} virou robô e segue jogando.`);
      await saveRoom(ctx, state);
      return { ok: true, error: null };
    },
  }),

  leaveRoom: defineAction({
    description: "Sai da sala (lobby, partida ou Encerrar na tela final/revanche): se era o último humano — partida só com robôs, por exemplo — a sala encerra na hora e é apagada, sem gastar armazenamento; com jogadores reais dentro, a partida continua pros demais (o lugar vira robô, o comando passa pra outro humano) e só apaga quando todos os humanos saírem.",
    request: z.object({ code: codeSchema, token: tokenSchema }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable(), roomDeleted: z.boolean() }),
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: true, error: null, roomDeleted: true };
      const { state } = loaded;
      let me: PlayerT;
      try {
        me = requirePlayer(state, args.token);
      } catch {
        return { ok: true, error: null, roomDeleted: false };
      }
      // Regra única pra lobby, partida e revanche: saiu o último humano,
      // a sala é apagada na hora; restou humano, a sala continua viva.
      const humansLeft = () => state.players.filter((p) => !p.isBot && p.id !== me.id).length;
      const passHost = () => {
        if (state.hostId !== me.id) return;
        const nextHuman = state.players.find((p) => !p.isBot && p.id !== me.id);
        if (nextHuman) {
          state.hostId = nextHuman.id;
          pushEvent(state, "system", nextHuman.id, `${me.name} saiu — o comando da sala passou pra ${nextHuman.name}.`);
        }
      };
      if (me.spectating) {
        state.players = state.players.filter((p) => p.id !== me.id);
        if (humansLeft() === 0) {
          await deleteRoomRow(ctx, state.code);
          return { ok: true, error: null, roomDeleted: true };
        }
        pushEvent(state, "leave", me.id, `${me.name} parou de assistir.`);
        await saveRoom(ctx, state);
        return { ok: true, error: null, roomDeleted: false };
      }
      if (state.status === "playing") {
        // Só robôs + você: sair encerra a partida na hora e apaga a sala.
        if (humansLeft() === 0) {
          await deleteRoomRow(ctx, state.code);
          return { ok: true, error: null, roomDeleted: true };
        }
        // Jogadores reais dentro: seu lugar vira robô, o comando passa
        // (se era seu) e a partida continua pros demais.
        me.isBot = true;
        me.token = "";
        state.lastMoveAt = Date.now() - 1000;
        pushEvent(state, "leave", me.id, `${me.name} saiu — um robô assumiu o lugar e a partida continua.`);
        passHost();
        await saveRoom(ctx, state);
        return { ok: true, error: null, roomDeleted: false };
      }
      // Lobby ou tela final/revanche.
      if (humansLeft() === 0) {
        await deleteRoomRow(ctx, state.code);
        return { ok: true, error: null, roomDeleted: true };
      }
      state.players = state.players.filter((p) => p.id !== me.id);
      pushEvent(state, "leave", me.id, `${me.name} saiu da sala.`);
      passHost();
      await saveRoom(ctx, state);
      return { ok: true, error: null, roomDeleted: false };
    },
  }),

  backToLobby: defineAction({
    description: "Host volta a sala para o lobby (revanche com nova configuração).",
    request: z.object({ code: codeSchema, token: tokenSchema }),
    response: okError,
    async handler(ctx, args) {
      const loaded = await loadRoom(ctx, args.code);
      if (!loaded) return { ok: false, error: "Sala não encontrada." };
      const { state } = loaded;
      try {
        requireHost(state, args.token);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Sem permissão." };
      }
      // A escolha de modo da revanche vira o modo da sala no lobby.
      applyNextMode(state);
      state.status = "lobby";
      state.deck = [];
      state.trick = [];
      state.passedIds = [];
      state.pendingCollectorId = null;
      state.pot = [];
      state.potLeaderId = null;
      state.lastTrick = null;
      state.ledSuit = null;
      state.turnId = null;
      state.leaderId = null;
      state.forcedCardId = null;
      state.turnDeadlineAt = null;
      state.winners = [];
      state.zeroedById = null;
      state.endSummary = null;
      for (const p of state.players) {
        p.hand = [];
        p.pile = 0;
        p.tricks = 0;
        p.spectating = false;
        p.team = null;
        p.eliminated = false;
        // Campeonato: tabela e partidas somadas continuam na sala.
        p.champPoints = p.champPoints ?? 0;
        p.champWins = p.champWins ?? 0;
      }
      pushEvent(state, "system", null, "De volta ao lobby. Ajustem a mesa e joguem de novo!");
      await saveRoom(ctx, state);
      return { ok: true, error: null };
    },
  }),
};
