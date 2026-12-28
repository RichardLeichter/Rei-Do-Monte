import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  CardBack,
  CardFace,
  CardThemeProvider,
  CoinMark,
  Lightning,
  SizedCard,
  LogoArt,
  TrophyArt,
  SUIT_GLYPH,
  SUIT_NAME,
  cardName,
  rankLabel,
  type CardData
} from "./Card";
import {
  getVolumes,
  installUiClicks,
  previewVolume,
  setSoundEnabled,
  setVolume,
  sfx,
  soundEnabled,
  type VolumeCategory,
} from "./sound";
import { storageGet, storageRemove, storageSet } from "./storage";
import { Tutorial } from "./Tutorial";

// Limite do nome igual ao do servidor (nameSchema max 9).
const FIELDS = { createRoom: { name: { maxLength: 9, required: true } } };

type Room = ApiResponse<typeof api, "getRoom">["room"];
type Player = Room["players"][number];
type ThemeId = Room["theme"];
type GameMode = Room["mode"];
/** Campeonato: ganhar por rounds (mais partidas vencidas) ou somatória de pontos. */
type ChampWinMode = Room["champWinMode"];
function champWinModeLabel(mode: ChampWinMode): string {
  return mode === "rounds" ? "por rounds" : "somatória de pontos";
}
/** Ordem da tabela do campeonato pelo critério escolhido (o outro número desempata a ordem). */
function champSort(a: Player, b: Player, winMode: ChampWinMode): number {
  return winMode === "rounds"
    ? b.champWins - a.champWins || b.champPoints - a.champPoints
    : b.champPoints - a.champPoints || b.champWins - a.champWins;
}
type PlayerColorId = Player["color"];

/**
 * Paleta de cores do jogador (mesmos ids do servidor). Escolhida ao
 * lado do nome e salva no aparelho; sem escolher, a sala dá a
 * primeira livre. Na sala nunca repete: escolhida ocupada vira
 * substituta só naquela sala.
 */
const PLAYER_COLORS: { id: PlayerColorId; name: string; hex: string; ink: string }[] = [
  { id: "azul", name: "Azul", hex: "#1296e0", ink: "#ffffff" },
  { id: "rosa", name: "Rosa", hex: "#f43f5e", ink: "#ffffff" },
  { id: "amarelo", name: "Amarelo", hex: "#ffd21f", ink: "#141414" },
  { id: "verde", name: "Verde", hex: "#1faa59", ink: "#ffffff" },
  { id: "roxo", name: "Roxo", hex: "#7c3aed", ink: "#ffffff" },
  { id: "laranja", name: "Laranja", hex: "#ff7a1a", ink: "#141414" },
  { id: "turquesa", name: "Turquesa", hex: "#0fb5ae", ink: "#141414" },
  { id: "vermelho", name: "Vermelho", hex: "#d92b3a", ink: "#ffffff" },
];
function colorMeta(id: PlayerColorId | null | undefined) {
  return PLAYER_COLORS.find((c) => c.id === id) ?? PLAYER_COLORS[0]!;
}
function loadPlayerColor(): PlayerColorId | null {
  const saved = storageGet("rei-cor");
  return PLAYER_COLORS.some((c) => c.id === saved) ? (saved as PlayerColorId) : null;
}

const MODE_META: { id: GameMode; name: string; short: string; desc: string }[] = [
  { id: "classico", name: "Clássico", short: "Clássico", desc: "2 a 6 jogadores · mão de 3" },
  { id: "duplas", name: "Duplas 2×2", short: "Duplas", desc: "Parceiros frente a frente" },
  { id: "sem-coringa", name: "Sem coringa", short: "Sem coringa", desc: "Sem coringas" },
  { id: "coringa-maluco", name: "Coringa Maluco", short: "Coringa Maluco", desc: "Coringa levado vale 2" },
  { id: "curta", name: "Partida curta", short: "Curta", desc: "1 baralho · mão de 5" },
  { id: "sobrevivencia", name: "Sobrevivência", short: "Sobreviver", desc: "Último com cartas vence" },
  { id: "campeonato", name: "Campeonato da sala", short: "Campeonato", desc: "Partidas seguidas · rounds ou pontos" },
];
function modeMeta(mode: GameMode) {
  return MODE_META.find((m) => m.id === mode) ?? MODE_META[0]!;
}

/** Link público do jogo: o convite sempre aponta pra ele, com o código. */
const PUBLIC_GAME_URL = "https://reidomonte.vercel.app/";
function inviteUrl(code: string): string {
  return `${PUBLIC_GAME_URL}?sala=${encodeURIComponent(code)}`;
}
/** Código vindo do link de convite (?sala=ABCDE), se houver. */
function inviteCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("sala") ?? params.get("code") ?? params.get("room") ?? "";
    const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    return code.length >= 4 ? code : "";
  } catch {
    return "";
  }
}
/** Depois de entrar, tira o ?sala= da barra pra recarregar voltar pra cadeira. */
function clearInviteFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("sala") && !url.searchParams.has("code") && !url.searchParams.has("room")) return;
    url.searchParams.delete("sala");
    url.searchParams.delete("code");
    url.searchParams.delete("room");
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* sem histórico acessível o jogo segue igual */
  }
}

/**
 * Compartilha a sala: folha de compartilhamento do aparelho (WhatsApp e
 * cia.) com link + código; sem ela, copia o convite pra área de
 * transferência; sem clipboard, mostra código e link no aviso.
 */
async function shareRoom(code: string, showToast: (m: string) => void): Promise<void> {
  const url = inviteUrl(code);
  const text = `Vem jogar Rei do Monte comigo! Sala ${code} — abre o link que o código já vem preenchido:`;
  try {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      await navigator.share({ title: "Rei do Monte", text, url });
      return;
    }
    throw new Error("sem folha de compartilhamento");
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return; // usuário cancelou
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      showToast(`Convite da sala ${code} copiado! Cola no WhatsApp pros amigos.`);
    } catch {
      showToast(`Sala ${code}: manda o link ${url} pros amigos.`);
    }
  }
}

/** Erro passageiro de conexão (vale reconectar) x erro definitivo da sala. */
function isTransientError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : "";
  if (/não encontrada|sessão nesta sala expirou|já está na mesa|sala está cheia|mesa já tem/i.test(msg)) {
    return false;
  }
  return true;
}

const THEME_META: { id: ThemeId; name: string; short: string; desc: string }[] = [
  { id: "monte", name: "Pop", short: "Pop", desc: "Quadrinhos" },
  { id: "nanquim", name: "Nanquim", short: "Nanquim", desc: "Tinta e papel" },
];
/** Preferência salva de tema removido cai pro Pop, sem travar
 *  (inclusive o antigo tema Noturno, "neon"). */
function normalizeThemePref(saved: string): string {
  if (saved === "pergaminho") return "nanquim";
  return saved === "sala" || THEME_META.some((t) => t.id === saved) ? saved : "monte";
}
/** Textos antigos salvos com emoji viram texto limpo na tela. */
function cleanEventText(text: string): string {
  const cleaned = text.replace(/[\u{1F000}-\u{1FAFF}\u{2764}\u{FE0F}\u{265B}\u{265E}]/gu, "").trim();
  return cleaned || "Boa!";
}

interface Session {
  code: string;
  token: string;
  /** Nome usado na sala, pra reconectar na mesma cadeira se o token cair. */
  name?: string;
}

function loadSession(): Session | null {
  try {
    const raw = storageGet("rei-sessao");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    return parsed && typeof parsed.code === "string" && typeof parsed.token === "string" ? parsed : null;
  } catch {
    return null;
  }
}

type TurnSeconds = 7 | 15;

/** Tamanho da fonte (acessibilidade), guardado no aparelho. Só as
 *  LETRAS crescem (variáveis --text-* no theme.css): cartas, mesa e
 *  layout não escalam — escalar o rem da página quebrava o celular. */
type FontScale = "normal" | "grande" | "muito-grande";
function loadFontScale(): FontScale {
  const saved = storageGet("rei-fonte");
  return saved === "grande" || saved === "muito-grande" ? saved : "normal";
}

/** Erro de transporte vira português claro, nunca balão em inglês. */
function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : "";
  if (!msg || /could not confirm|reload|network|fetch|timeout|failed/i.test(msg)) {
    return "A conexão falhou por um instante. Toque de novo — sua jogada não foi perdida.";
  }
  return msg;
}

/** Repete a mesma jogada (mesmo actionId) se a resposta se perder no caminho. */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise((r) => window.setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastError;
}

function newActionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Altura REAL da tela em px, guardada em --rdm-vh.
 * No celular o dvh/vh e o % nem sempre acompanham a barra do
 * navegador e a rotação: o painel de configurações ficava medido
 * pela altura antiga, passava da tela e não rolava até as últimas
 * opções. Aqui quem manda é a medida de verdade (visualViewport),
 * recalculada em resize e rotação — com repetições atrasadas,
 * porque o Android demora um instante pra assentar a nova altura.
 */
function measureViewportHeight(): void {
  try {
    const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
    if (h > 0) document.documentElement.style.setProperty("--rdm-vh", `${h}px`);
  } catch {
    /* sem medida, o CSS cai pro 100dvh */
  }
}

function useRealViewportHeight(): void {
  useEffect(() => {
    const timers: number[] = [];
    const measureSoon = () => {
      measureViewportHeight();
      window.requestAnimationFrame(measureViewportHeight);
      for (const ms of [60, 180, 400]) timers.push(window.setTimeout(measureViewportHeight, ms));
    };
    measureSoon();
    window.addEventListener("resize", measureViewportHeight);
    window.addEventListener("orientationchange", measureSoon);
    window.visualViewport?.addEventListener("resize", measureViewportHeight);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("resize", measureViewportHeight);
      window.removeEventListener("orientationchange", measureSoon);
      window.visualViewport?.removeEventListener("resize", measureViewportHeight);
    };
  }, []);
}

export function App() {
  const queryClient = useQueryClient();
  // Link de convite (?sala=ABCDE): abre na aba Entrar com o código pronto.
  // Se já há uma cadeira guardada em OUTRA sala, o convite manda: a tela
  // inicial aparece com o código do link (a cadeira antiga só é trocada
  // quando entrar/criar de fato).
  const [inviteCode, setInviteCode] = useState<string>(() => inviteCodeFromUrl());
  const [session, setSession] = useState<Session | null>(() => {
    const stored = loadSession();
    const invite = inviteCodeFromUrl();
    if (invite && stored && stored.code !== invite) return null;
    return stored;
  });
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  // Nome tem até 9 letras (limite do servidor); nome antigo maior é cortado.
  const [name, setName] = useState(() => (storageGet("rei-nome") ?? "").slice(0, 9));
  // Cor do jogador salva no aparelho; null = automática na sala.
  const [playerColor, setPlayerColorState] = useState<PlayerColorId | null>(loadPlayerColor);
  const setPlayerColor = (color: PlayerColorId | null) => {
    setPlayerColorState(color);
    if (color) storageSet("rei-cor", color);
    else storageRemove("rei-cor");
  };
  const [homeTheme, setHomeTheme] = useState<ThemeId>("monte");
  const [themePref, setThemePref] = useState<string>(() => normalizeThemePref(storageGet("rei-tema") ?? "sala"));
  const [toast, setToast] = useState("");
  const [showRules, setShowRules] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showThemes, setShowThemes] = useState(false);
  const [showScore, setShowScore] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showA11y, setShowA11y] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // Prévia ao vivo do tema: passar sobre um estilo pinta a tela inteira
  // nele; só o toque/clique aplica de verdade.
  const [previewTheme, setPreviewTheme] = useState<ThemeId | null>(null);
  const [contrastHigh, setContrastHigh] = useState(() => storageGet("rei-contraste") === "alto");
  const [fontScale, setFontScale] = useState<FontScale>(loadFontScale);
  // Modo noturno/leitura: paleta âmbar só da interface — as cartas
  // continuam com a cor normal (não é tema, sem véu sobre elas).
  const [nightMode, setNightMode] = useState(() => storageGet("rei-noturno") === "ligado");
  const [soundOn, setSoundOn] = useState(soundEnabled());
  // Clique suave em todos os botões/menus + áudio acordado no 1º toque.
  useEffect(() => installUiClicks(), []);
  // Altura real da tela (--rdm-vh) pros painéis rolarem até o fim.
  useRealViewportHeight();
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    storageSet("rei-fonte", fontScale);
  }, [fontScale]);
  useEffect(() => {
    storageSet("rei-contraste", contrastHigh ? "alto" : "normal");
  }, [contrastHigh]);
  useEffect(() => {
    storageSet("rei-noturno", nightMode ? "ligado" : "desligado");
  }, [nightMode]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3600);
  };

  const roomQuery = useQuery({
    queryKey: ["room", session?.code],
    queryFn: () => api.getRoom({ code: session?.code ?? "", token: session?.token ?? "" }),
    enabled: !!session,
    refetchInterval: 800,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: false,
  });
  const room = roomQuery.data?.room;

  // Reconexão: internet voltou, aba voltou ao foco ou aparelho acordou —
  // busca a mesa na hora, sem esperar o próximo polling. A cadeira e a
  // mão ficam guardadas no servidor e a sessão neste aparelho.
  useEffect(() => {
    const wake = () => {
      setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
      if (session) void queryClient.invalidateQueries({ queryKey: ["room", session.code] });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
    };
    window.addEventListener("online", wake);
    window.addEventListener("offline", wake);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", wake);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [queryClient, session]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["room", session?.code] });

  const enterRoom = (code: string, token: string) => {
    const s: Session = { code, token, name: name.trim() };
    storageSet("rei-sessao", JSON.stringify(s));
    storageSet("rei-nome", name.trim());
    setInviteCode("");
    clearInviteFromUrl();
    setSession(s);
  };
  const exitToHome = (invite = "") => {
    storageRemove("rei-sessao");
    setSession(null);
    setInviteCode(invite);
    queryClient.removeQueries({ queryKey: ["room"] });
  };

  // Resposta já traz a mesa nova: atualiza na hora, sem esperar o polling.
  const applyRoom = (r: { room?: Room | null }) => {
    if (r.room && session) {
      queryClient.setQueryData(["room", session.code], { room: r.room });
    } else {
      invalidate();
    }
  };
  const okOrToast = (r: { ok: boolean; error: string | null; room?: Room | null }) => {
    if (!r.ok && r.error) showToast(r.error);
    applyRoom(r);
  };
  const mutationError = (e: unknown) => showToast(friendlyError(e));

  const createRoom = useMutation({
    mutationFn: (args: {
      maxPlayers: number;
      decks: number;
      quickBots: number;
      turnSeconds: TurnSeconds;
      mode: GameMode;
      champMatches: number;
      champWinMode: ChampWinMode;
    }) =>
      api.createRoom({ name: name.trim(), theme: homeTheme, color: playerColor, ...args }),
    onSuccess: (r, args) => {
      // Partida rápida já embaralha; sala no lobby toca "entrar".
      if (args.quickBots > 0) sfx.shuffle();
      else sfx.enter();
      enterRoom(r.code, r.token);
    },
    onError: mutationError,
  });
  const joinRoom = useMutation({
    mutationFn: (args: string | { code: string; name: string }) =>
      api.joinRoom(
        typeof args === "string"
          ? { code: args.trim().toUpperCase(), name: name.trim(), color: playerColor }
          : { code: args.code.trim().toUpperCase(), name: args.name.trim(), color: playerColor },
      ),
    onSuccess: (r) => {
      sfx.enter();
      showToast(
        r.colorSubstituted
          ? `Sua cor já estava na mesa: nesta sala você ficou com ${colorMeta(r.color).name.toLowerCase()}.`
          : r.spectating
            ? "Você entrou assistindo — joga na próxima partida!"
            : r.rejoined
              ? "Bem-vindo de volta à mesa!"
              : "Você entrou na sala!",
      );
      enterRoom(r.code, r.token);
    },
    onError: mutationError,
  });

  const roomArgs = { code: session?.code ?? "", token: session?.token ?? "" };
  const configure = useMutation({
    mutationFn: (args: {
      maxPlayers?: number;
      decks?: number;
      theme?: ThemeId;
      turnSeconds?: TurnSeconds;
      mode?: GameMode;
      champMatches?: number;
      champWinMode?: ChampWinMode;
      resetChampionship?: boolean;
    }) => api.configureRoom({ ...roomArgs, ...args }),
    onSuccess: okOrToast,
    onError: mutationError,
  });
  const addBot = useMutation({ mutationFn: () => api.addBot(roomArgs), onSuccess: okOrToast, onError: mutationError });
  const removePlayer = useMutation({
    mutationFn: (playerId: string) => api.removePlayer({ ...roomArgs, playerId }),
    onSuccess: okOrToast,
    onError: mutationError,
  });
  const startGame = useMutation({ mutationFn: () => api.startGame(roomArgs), onSuccess: okOrToast, onError: mutationError });
  const convertToBot = useMutation({
    mutationFn: (playerId: string) => api.convertToBot({ ...roomArgs, playerId }),
    onSuccess: okOrToast,
    onError: mutationError,
  });
  const leaveRoom = useMutation({
    mutationFn: () => api.leaveRoom(roomArgs),
    onSuccess: (r) => {
      sfx.back();
      exitToHome();
      showToast(
        r.roomDeleted
          ? "Você saiu — a sala foi encerrada e apagada."
          : "Você saiu — a partida continua com os demais jogadores.",
      );
    },
    onError: () => {
      sfx.back();
      exitToHome();
    },
  });

  // Token caiu (outra aba, sessão antiga): a identidade do aparelho/conta
  // recupera a mesma cadeira com a mesma mão, uma vez por token.
  const rejoinAttemptedFor = useRef<string>("");
  const joinMutate = joinRoom.mutate;
  useEffect(() => {
    if (!session || room || !roomQuery.isError) return;
    const msg = roomQuery.error instanceof Error ? roomQuery.error.message : "";
    if (!/sessão nesta sala expirou/i.test(msg)) return;
    if (rejoinAttemptedFor.current === session.token) return;
    rejoinAttemptedFor.current = session.token;
    const seatName = (session.name ?? name).trim() || (storageGet("rei-nome") ?? "").trim();
    if (seatName && seatName !== name) setName(seatName);
    if (seatName) joinMutate({ code: session.code, name: seatName });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, room, roomQuery.isError, roomQuery.error]);
  const moveInFlight = useRef(false);
  const playCard = useMutation({
    mutationFn: (cardId: string) => {
      const actionId = newActionId();
      return withRetry(() => api.playCard({ ...roomArgs, cardId, actionId }));
    },
    onSuccess: (r) => {
      if (r.ok) sfx.play();
      else sfx.invalid();
      okOrToast(r);
    },
    onError: mutationError,
    onSettled: () => {
      moveInFlight.current = false;
    },
  });
  const [lastDrawnId, setLastDrawnId] = useState<string | null>(null);
  const drawCard = useMutation({
    mutationFn: () => {
      const actionId = newActionId();
      return withRetry(() => api.drawCard({ ...roomArgs, actionId }));
    },
    onSuccess: (r) => {
      if (r.ok) {
        // Um puxão por carta comprada, até achar o naipe.
        sfx.draw(r.drawnCount);
      } else {
        sfx.invalid();
      }
      if (r.ok) {
        setLastDrawnId(r.drawn?.id ?? null);
        if (r.forced && r.drawnCount > 1) {
          showToast(`Comprou ${r.drawnCount} cartas até achar o naipe!`);
        }
      }
      okOrToast(r);
    },
    onError: mutationError,
    onSettled: () => {
      moveInFlight.current = false;
    },
  });
  const tickInFlight = useRef(false);
  const tick = useMutation({
    mutationFn: () => api.tick(roomArgs),
    onSuccess: (r) => applyRoom(r),
    onError: () => {},
    onSettled: () => {
      tickInFlight.current = false;
    },
  });
  const collectTrick = useMutation({
    mutationFn: () => {
      const actionId = newActionId();
      return withRetry(() => api.collectTrick({ ...roomArgs, actionId }));
    },
    onSuccess: (r) => {
      // Passou a vaza (ainda tem gente pra jogar): quem toca o R é o
      // efeito de troca de vez, uma vez só — aqui não chama de novo.
      // Recolheu de verdade (na hora com 4+, ou no fim com 2-3): som
      // de recolher, nunca o de vitória — recolher não dá ponto.
      if (!r.ok) sfx.invalid();
      else if (r.room?.pendingCollectorId) {
        /* troca de vez: R pelo efeito abaixo */
      } else sfx.collect();
      okOrToast(r);
    },
    onError: mutationError,
    onSettled: () => {
      moveInFlight.current = false;
    },
  });

  // Avanço do jogo: robô joga quase na hora (um passo por tick, com trava
  // pra nunca disparar pedidos duplicados); prazo estourado também dispara
  // pelo tick de qualquer jogador com a mesa aberta. O relógio é só limite:
  // jogar e comprar funcionam a qualquer momento da sua vez.
  const turnIsBot = !!room && room.status === "playing" && room.players.find((p) => p.id === room.turnId)?.isBot;
  const deadlineAt = room?.status === "playing" ? room.turnDeadlineAt : null;
  const tickMutate = tick.mutate;
  useEffect(() => {
    if (!room || room.status !== "playing") return;
    const fire = () => {
      if (tickInFlight.current) return;
      tickInFlight.current = true;
      tickMutate();
    };
    // Se o tick se perder (rede caiu bem na hora, reconectando), ele
    // tenta de novo a cada 1,2s até a mesa mudar de versão/vez: quem
    // não jogou tem a carta da vez jogada automaticamente pelo
    // servidor e a partida nunca fica travada esperando um pedido só.
    let retry: number | undefined;
    const fireAndRetry = () => {
      fire();
      retry = window.setInterval(fire, 1200);
    };
    if (turnIsBot) {
      const t = window.setTimeout(fireAndRetry, 180);
      return () => {
        window.clearTimeout(t);
        window.clearInterval(retry);
      };
    }
    if (deadlineAt !== null) {
      // Prazo e "agora" os dois do servidor: o relógio do aparelho
      // (adiantado/atrasado) não adianta nem atrasa o fim da vez.
      const wait = Math.max(0, deadlineAt - room.serverNow) + 60;
      const t = window.setTimeout(fireAndRetry, wait);
      return () => {
        window.clearTimeout(t);
        window.clearInterval(retry);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnIsBot, deadlineAt, room?.version, room?.status]);

  // Sounds from new table events (never for old history).
  const lastEventId = useRef(0);
  const eventsReady = useRef(false);
  const prevStatus = useRef<string>("");
  useEffect(() => {
    if (!room) return;
    if (!eventsReady.current) {
      eventsReady.current = true;
      lastEventId.current = room.events.reduce((m, e) => Math.max(m, e.id), 0);
      prevStatus.current = room.status;
      return;
    }
    if (prevStatus.current === "lobby" && room.status === "playing") sfx.shuffle();
    else if (prevStatus.current === "finished" && room.status === "playing") sfx.rematch();
    prevStatus.current = room.status;
    for (const ev of room.events) {
      if (ev.id <= lastEventId.current) continue;
      lastEventId.current = ev.id;
      if (ev.kind === "joker" || ev.kind === "play") {
        // Coringa não tem som especial: só o pouso normal da carta.
        // O dos outros toca no voo; o seu, se ainda não tocou (ex.:
        // jogada automática por tempo), toca aqui — sem duplicar.
        if (ev.playerId === room.you.playerId) sfx.play();
      } else if (ev.kind === "tie") {
        sfx.tie();
      } else if (ev.kind === "trick") {
        // A vaza voando já toca o recolhida; sem voo, toca aqui.
        if (ev.playerId === room.you.playerId) sfx.trickWin();
        else sfx.collect();
      } else if (ev.kind === "win") {
        // Espera a última vaza chegar e a tela do vitorioso abrir.
        const delay = reducedMotion() ? 0 : 0.7;
        if (room.winners.includes(room.you.playerId)) sfx.fanfare(delay);
        else if (!room.you.spectating) sfx.defeat(delay);
      } else if (ev.kind === "draw" && ev.playerId !== room.you.playerId) {
        sfx.draw(1, true);
      } else if (ev.kind === "join" && ev.playerId && ev.playerId !== room.you.playerId) {
        // Jogador entrou na sala/lobby ou assistindo no meio da partida:
        // quem já está na mesa ouve as duas notas. Quem chegou ouve o
        // som de entrar (sfx.enter) e robô sentado pelo dono não toca.
        const joinedPlayer = room.players.find((p) => p.id === ev.playerId);
        if (joinedPlayer && !joinedPlayer.isBot) sfx.joined();
      } else if (ev.kind === "leave" && ev.playerId && ev.playerId !== room.you.playerId) {
        // Um humano saiu (lobby, assistindo ou no meio — robô assumiu):
        // quem ficou ouve as duas notas descendo. Quem saiu ouve o
        // blup de sair (sfx.back); robô removido não gera este som.
        sfx.playerLeft();
      }
      // Carta dos outros pousando: som no voo dela (Table), não aqui,
      // pra não duplicar nem tocar antes de pousar.
    }
  }, [room]);

  // Troca de vez: UM som só, o deslize R aprovado, em todos os
  // caminhos — humano→robô, robô→robô, robô→você, humano→humano,
  // jogada automática por timeout e passar sem o naipe (recolhida).
  // Este efeito é o único lugar que chama passTurn na partida: a
  // chave por troca (sala+de→para+versão) garante uma vez só mesmo
  // quando a mesma troca chega pela resposta da jogada e pelo
  // polling, sem trava de tempo engolindo robô→robô rápido. Nada na
  // abertura da tela, na primeira vez da partida nem ao reconectar;
  // o pouso da carta tem o som dele, separado. Timer sem som.
  const prevTurnId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!room) {
      prevTurnId.current = undefined;
      return;
    }
    const prev = prevTurnId.current;
    const current = room.status === "playing" ? room.turnId : null;
    if (prev != null && current != null && prev !== current) {
      sfx.passTurn(`${room.code}:${prev}->${current}@${room.version}`);
    }
    prevTurnId.current = current;
  }, [room]);

  const baseTheme: ThemeId =
    session && room
      ? themePref !== "sala"
        ? (themePref as ThemeId)
        : room.theme
      : homeTheme;
  const effectiveTheme: ThemeId = previewTheme ?? baseTheme;

  const pickTheme = (theme: ThemeId) => {
    setPreviewTheme(null);
    if (session && room) {
      if (room.you.isHost) {
        setThemePref("sala");
        storageSet("rei-tema", "sala");
        configure.mutate({ theme });
      } else {
        setThemePref(theme);
        storageSet("rei-tema", theme);
      }
    } else {
      setHomeTheme(theme);
    }
    setShowThemes(false);
  };
  const followRoomTheme = () => {
    setPreviewTheme(null);
    setThemePref("sala");
    storageSet("rei-tema", "sala");
    setShowThemes(false);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    // O clique global confirma ao ligar; ao desligar, silêncio.
  };

  // Navegação por teclado/controle nos menus principais (início, lobby,
  // fim de partida e modais): setas/D-pad/analógico movem um foco bem
  // visível, A/Enter confirma, B/Esc volta (fecha modal ou volta ao topo).
  const menuNavActive = (!session && !showTutorial) || room?.status === "lobby" || room?.status === "finished" || showRules || showThemes || showScore || showHelp || showA11y || showSettings || confirmLeave;
  const modalOpen = showRules || showThemes || showScore || showHelp || showA11y || showSettings || confirmLeave;
  useEffect(() => {
    if (!menuNavActive) return;
    const focusables = (): HTMLElement[] =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex='-1'])",
        ),
      ).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      });
    const setNavFocus = (el: HTMLElement | undefined) => {
      if (!el) return;
      document.querySelectorAll(".nav-focused").forEach((n) => n.classList.remove("nav-focused"));
      el.classList.add("nav-focused");
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    };
    const move = (dx: number, dy: number) => {
      const els = focusables();
      if (els.length === 0) return;
      const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!current || !els.includes(current)) {
        setNavFocus(els.find((el) => el.dataset.navPrimary === "true") ?? els[0]);
        return;
      }
      const cr = current.getBoundingClientRect();
      const cx = cr.left + cr.width / 2;
      const cy = cr.top + cr.height / 2;
      let best: HTMLElement | undefined;
      let bestScore = Infinity;
      for (const el of els) {
        if (el === current) continue;
        const r = el.getBoundingClientRect();
        const ex = r.left + r.width / 2;
        const ey = r.top + r.height / 2;
        const vx = ex - cx;
        const vy = ey - cy;
        const along = dx !== 0 ? vx * dx : vy * dy;
        if (along <= 4) continue;
        const across = dx !== 0 ? Math.abs(vy) : Math.abs(vx);
        const score = along + across * 2.2;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
      if (best) setNavFocus(best);
    };
    const back = () => {
      if (modalOpen) sfx.back();
      if (confirmLeave) setConfirmLeave(false);
      else if (showHelp) setShowHelp(false);
      else if (showSettings) setShowSettings(false);
      else if (showA11y) setShowA11y(false);
      else if (showRules) setShowRules(false);
      else if (showThemes) { setShowThemes(false); setPreviewTheme(null); }
      else if (showScore) setShowScore(false);
      else {
        const els = focusables();
        setNavFocus(els.find((el) => el.dataset.navPrimary === "true") ?? els[0]);
        window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
      }
    };
    const confirm = () => {
      const current = document.activeElement;
      if (current instanceof HTMLElement && current.tagName !== "INPUT") current.click();
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
      if (e.key === "Escape") {
        back();
        return;
      }
      const dirs: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const dir = dirs[e.key];
      if (!dir) return;
      if (typing && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return; // cursor do texto
      e.preventDefault();
      move(dir[0], dir[1]);
    };
    window.addEventListener("keydown", onKey);
    // Gamepad: D-pad/analógico move (com repetição), A confirma, B volta.
    let raf = 0;
    let lastMoveAt = 0;
    let prevButtons: boolean[] = [];
    const poll = () => {
      raf = window.requestAnimationFrame(poll);
      const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((g) => g && g.connected);
      if (!pad) return;
      const pressed = pad.buttons.map((b) => b.pressed);
      const edge = (i: number) => !!pressed[i] && !prevButtons[i];
      const now = performance.now();
      const axisX = pad.axes[0] ?? 0;
      const axisY = pad.axes[1] ?? 0;
      let dx = 0;
      let dy = 0;
      if (pressed[14] || axisX < -0.6) dx = -1;
      else if (pressed[15] || axisX > 0.6) dx = 1;
      else if (pressed[12] || axisY < -0.6) dy = -1;
      else if (pressed[13] || axisY > 0.6) dy = 1;
      if ((dx !== 0 || dy !== 0) && now - lastMoveAt > 210) {
        lastMoveAt = now;
        move(dx, dy);
      }
      if (edge(0)) confirm(); // A
      if (edge(1)) back(); // B
      prevButtons = pressed;
    };
    raf = window.requestAnimationFrame(poll);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.cancelAnimationFrame(raf);
      document.querySelectorAll(".nav-focused").forEach((n) => n.classList.remove("nav-focused"));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuNavActive, modalOpen, showRules, showThemes, showScore, showHelp, showA11y, showSettings, confirmLeave]);

  // Na mesa o jogo é preso à tela: nada de rolagem vazia embaixo.
  const inGame = !!session && !!room && room.status !== "lobby";
  // Só erro real de busca conta como reconexão (navigator.onLine mente em
  // alguns webviews); o polling de 800ms tenta de novo sozinho.
  const reconnecting = !!session && roomQuery.isError && isTransientError(roomQuery.error);
  return (
    <CardThemeProvider theme={effectiveTheme}>
    <div
      data-theme={effectiveTheme}
      data-contrast={contrastHigh ? "high" : undefined}
      data-font={fontScale}
      data-night={nightMode ? "on" : undefined}
      className={inGame ? "pop-page overflow-hidden" : "pop-page"}
      style={
        inGame
          ? { height: "var(--rdm-vh, 100dvh)", overscrollBehavior: "none" }
          : { minHeight: "var(--rdm-vh, 100dvh)" }
      }
    >
      <LivingBackground />
      {!session && showTutorial && <Tutorial onClose={() => setShowTutorial(false)} />}
      {!session && !showTutorial && (
        <Home
          name={name}
          setName={setName}
          theme={homeTheme}
          inviteCode={inviteCode}
          onPickTheme={pickTheme}
          onPreviewTheme={setPreviewTheme}
          onA11y={() => setShowA11y(true)}
          onQuick={(bots, decks, turnSeconds, mode, champMatches, champWinMode) =>
            createRoom.mutate({ maxPlayers: bots + 1, decks, quickBots: bots, turnSeconds, mode, champMatches, champWinMode })
          }
          onCreate={(maxPlayers, decks, turnSeconds, mode, champMatches, champWinMode) =>
            createRoom.mutate({ maxPlayers, decks, quickBots: 0, turnSeconds, mode, champMatches, champWinMode })
          }
          onJoin={(code) => joinRoom.mutate(code)}
          busy={createRoom.isPending || joinRoom.isPending}
          onRules={() => setShowRules(true)}
          onTutorial={() => setShowTutorial(true)}
          playerColor={playerColor}
          onPlayerColor={setPlayerColor}
          soundOn={soundOn}
          onToggleSound={toggleSound}
        />
      )}

      {session && !room && (roomQuery.isPending || reconnecting) && (
        <main className="anim-screen-in relative z-[1] flex min-h-[70vh] flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="anim-loading-pulse">
            <Lightning size={44} />
          </div>
          <p className="font-display text-xl">
            {roomQuery.isPending && online ? `Entrando na sala ${session.code}…` : `Reconectando à sala ${session.code}…`}
          </p>
          <button
            type="button"
            data-sfx="back"
            onClick={() => leaveRoom.mutate()}
            className="mt-2 px-4 py-2 text-sm font-black underline"
          >
            Sair e voltar ao início
          </button>
        </main>
      )}

      {session && roomQuery.isError && !room && !reconnecting && (
        <main className="anim-screen-in relative z-[1] mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
          <CoinMark size={76} />
          <p className="font-semibold">{roomQuery.error instanceof Error ? roomQuery.error.message : "Não deu pra entrar na sala."}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              data-sfx="back"
              onClick={() => exitToHome(session.code)}
              className="comic-btn font-display rounded-2xl px-6 py-3 text-lg"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Entrar de novo na sala {session.code}
            </button>
            <button
              type="button"
              data-sfx="back"
              onClick={() => leaveRoom.mutate()}
              className="comic-btn font-display rounded-2xl px-6 py-3 text-lg"
              style={{ background: "#ffffff", color: "#141414" }}
            >
              Voltar ao início
            </button>
          </div>
        </main>
      )}

      {session && room && reconnecting && (
        <div
          role="status"
          className="comic-chip font-display pointer-events-none fixed bottom-[max(0.6rem,env(safe-area-inset-bottom))] left-1/2 z-[60] w-max max-w-[94vw] -translate-x-1/2 rounded-full px-4 py-1.5 text-center text-sm leading-tight"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          Reconectando… sua cadeira está guardada
        </div>
      )}

      {session && room && room.status === "lobby" && (
        <Lobby
          room={room}
          onConfigure={(args) => configure.mutate(args)}
          onAddBot={() => addBot.mutate()}
          onRemove={(id) => removePlayer.mutate(id)}
          onStart={() => startGame.mutate()}
          onLeave={() => leaveRoom.mutate()}
          onThemes={() => setShowThemes(true)}
          onRules={() => setShowRules(true)}
          showToast={showToast}
          onShare={() => void shareRoom(room.code, showToast)}
        />
      )}

      {session && room && room.status !== "lobby" && (
        <Table
          room={room}
          lastDrawnId={lastDrawnId}
          onPlay={(id) => {
            if (moveInFlight.current) return;
            moveInFlight.current = true;
            playCard.mutate(id);
          }}
          onDraw={() => {
            if (moveInFlight.current) return;
            moveInFlight.current = true;
            drawCard.mutate();
          }}
          drawing={drawCard.isPending}
          onCollect={() => {
            if (moveInFlight.current) return;
            moveInFlight.current = true;
            collectTrick.mutate();
          }}
          onSettings={() => setShowSettings(true)}
          onLeave={() => (room.status === "playing" ? setConfirmLeave(true) : leaveRoom.mutate())}
          onRematch={() => startGame.mutate()}
          onPickNextMode={(mode) => configure.mutate({ mode })}
          onConfigureChamp={(args) => configure.mutate(args)}
          onConfigureDecks={(decks) => configure.mutate({ decks })}
          finishedBusy={startGame.isPending || configure.isPending || leaveRoom.isPending}
          showToast={showToast}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showHelp && room && (
        <HelpModal
          room={room}
          onRules={() => { setShowHelp(false); setShowRules(true); }}
          onA11y={() => { setShowHelp(false); setShowA11y(true); }}
          onClose={() => setShowHelp(false)}
        />
      )}
      {showA11y && (
        <A11yModal
          soundOn={soundOn}
          contrastHigh={contrastHigh}
          fontScale={fontScale}
          nightMode={nightMode}
          onContrast={setContrastHigh}
          onFontScale={setFontScale}
          onNightMode={setNightMode}
          onClose={() => setShowA11y(false)}
        />
      )}
      {showSettings && room && (
        <SettingsModal
          room={room}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          contrastHigh={contrastHigh}
          onContrast={setContrastHigh}
          fontScale={fontScale}
          onFontScale={setFontScale}
          nightMode={nightMode}
          onNightMode={setNightMode}
          onScore={() => { setShowSettings(false); setShowScore(true); }}
          onThemes={() => { setShowSettings(false); setShowThemes(true); }}
          onHelp={() => { setShowSettings(false); setShowHelp(true); }}
          onShare={() => { setShowSettings(false); void shareRoom(room.code, showToast); }}
          onLeave={() => {
            setShowSettings(false);
            if (room.status === "playing") setConfirmLeave(true);
            else leaveRoom.mutate();
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
      {confirmLeave && room && (
        <ConfirmLeaveModal
          spectating={room.you.spectating}
          otherHumans={room.players.filter((p) => !p.isBot && p.id !== room.you.playerId).length}
          isHost={room.you.isHost}
          busy={leaveRoom.isPending}
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => { setConfirmLeave(false); leaveRoom.mutate(); }}
        />
      )}
      {showThemes && (
        <ThemeModal
          current={baseTheme}
          preview={previewTheme}
          onPreview={setPreviewTheme}
          inRoom={!!session}
          isHost={room?.you.isHost ?? false}
          followingRoom={themePref === "sala"}
          onPick={pickTheme}
          onFollowRoom={followRoomTheme}
          onClose={() => { setShowThemes(false); setPreviewTheme(null); }}
        />
      )}
      {showScore && room && (
        <ScoreModal
          room={room}
          onConvert={(id) => convertToBot.mutate(id)}
          onClose={() => setShowScore(false)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="speech anim-pop-in fixed left-1/2 top-[max(1rem,env(safe-area-inset-top))] z-50 w-[min(92vw,430px)] -translate-x-1/2 px-4 py-3 text-center text-sm font-bold"
        >
          {toast}
        </div>
      )}
    </div>
    </CardThemeProvider>
  );
}

/* ---------------- Ícones ---------------- */

type IconName = "layers" | "volume" | "volume-x" | "help" | "x" | "check" | "share" | "gear";

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "layers":
      return (
        <svg {...common}>
          <path d="m12 3 9 5-9 5-9-5 9-5Z" />
          <path d="m3 13 9 5 9-5" />
        </svg>
      );
    case "volume":
      return (
        <svg {...common}>
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      );
    case "volume-x":
      return (
        <svg {...common}>
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          <path d="m16 9 6 6M22 9l-6 6" />
        </svg>
      );
    case "help":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3A2.6 2.6 0 1 1 12 12.6V14" />
          <circle cx="12" cy="17.4" r="0.4" fill="currentColor" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
      );
    case "share":
      return (
        <svg {...common}>
          <circle cx="6" cy="12" r="2.6" />
          <circle cx="17.5" cy="5.5" r="2.6" />
          <circle cx="17.5" cy="18.5" r="2.6" />
          <path d="m8.3 10.8 6.9-4M8.3 13.2l6.9 4" />
        </svg>
      );
    case "gear":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.4" />
          <circle cx="12" cy="12" r="6.4" />
          <path d="M12 2.6v3.1M12 18.3v3.1M2.6 12h3.1M18.3 12h3.1M5.4 5.4l2.2 2.2M16.4 16.4l2.2 2.2M18.6 5.4l-2.2 2.2M7.6 16.4l-2.2 2.2" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m4.5 12.5 5 5 10-11" />
        </svg>
      );
  }
}

function IconBtn(props: { label: string; onClick: () => void; sfx?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      data-sfx={props.sfx}
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className="comic-chip flex h-8 w-8 shrink-0 items-center justify-center rounded-full min-[420px]:h-9 min-[420px]:w-9 sm:h-10 sm:w-10"
    >
      {props.children}
    </button>
  );
}

/* ---------------- Fundo vivo: nuvens e raios devagar ---------------- */

function LivingBackground() {
  return (
    <div aria-hidden className="living-bg">
      <div className="living-rays" />
      <div className="living-cloud cloud-a" />
      <div className="living-cloud cloud-b" />
      <div className="living-cloud cloud-c" />
      <div className="living-cloud cloud-d" />
    </div>
  );
}

/* ---------------- Modos de jogo: cards com desenho ---------------- */

function ModeArt({ mode }: { mode: GameMode }) {
  const card = (suit: "spades" | "hearts" | "diamonds" | "clubs" | null, rank: number, w = 34) => (
    <SizedCard width={w}>
      <CardFace card={{ id: `mode-${mode}-${rank}`, suit, rank }} />
    </SizedCard>
  );
  switch (mode) {
    case "duplas":
      return (
        <div aria-hidden className="flex items-end justify-center">
          <div style={{ transform: "rotate(-9deg)", marginRight: -8 }}>{card("hearts", 14)}</div>
          <div style={{ transform: "rotate(9deg)" }}>{card("spades", 14)}</div>
        </div>
      );
    case "sem-coringa":
      return (
        <div aria-hidden className="relative flex justify-center">
          {card("clubs", 13)}
          <span
            className="absolute left-1/2 top-1/2 block h-[3px] w-[52px] -translate-x-1/2 -translate-y-1/2 -rotate-[32deg] rounded-full"
            style={{ background: "var(--danger)", border: "1px solid var(--ink-line)" }}
          />
        </div>
      );
    case "coringa-maluco":
      return (
        <div aria-hidden className="relative flex justify-center">
          {card(null, 15, 38)}
          <span
            className="font-display absolute -right-1 -top-2 rounded-full px-1.5 py-0.5 text-[11px] leading-none"
            style={{ background: "var(--accent)", color: "var(--accent-ink)", border: "2px solid var(--ink-line)" }}
          >
            ×2
          </span>
        </div>
      );
    case "curta":
      return (
        <div aria-hidden className="flex items-end justify-center">
          <div style={{ marginRight: -10 }}>
            <SizedCard width={34}>
              <CardBack />
            </SizedCard>
          </div>
          {card("diamonds", 12)}
        </div>
      );
    case "sobrevivencia":
      // Mesmo tamanho das outras cartas e sem descer: o desenho não
      // pode invadir o texto "Sobreviver" embaixo dele.
      return (
        <div aria-hidden className="flex items-end justify-center">
          <div style={{ transform: "rotate(-12deg)", opacity: 0.55, marginRight: -10 }}>
            <SizedCard width={30}>
              <CardBack />
            </SizedCard>
          </div>
          {card("hearts", 14)}
        </div>
      );
    case "campeonato":
      return (
        <div aria-hidden className="flex items-center justify-center" style={{ height: 50 }}>
          <TrophyArt size={50} />
        </div>
      );
    default:
      return (
        <div aria-hidden className="flex items-end justify-center">
          <div style={{ transform: "rotate(-8deg)", marginRight: -8 }}>
            <SizedCard width={32}>
              <CardBack />
            </SizedCard>
          </div>
          {card("spades", 14, 36)}
        </div>
      );
  }
}

function ModeCards(props: {
  value: GameMode;
  onChange: (m: GameMode) => void;
  label?: string;
  /** Só leitura: mostra a escolha de outra pessoa (tela final, quem não criou a sala). */
  disabled?: boolean;
  /** Grade compacta pra caber na tela única do fim da partida. */
  compact?: boolean;
}) {
  if (props.compact) {
    return (
      <div>
        <div className="grid grid-cols-4 gap-1.5 min-[420px]:gap-2 lg:grid-cols-7" role="radiogroup" aria-label={props.label ?? "Modo de jogo"}>
          {MODE_META.map((m) => {
            const selected = props.value === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Modo ${m.name}: ${m.desc}`}
                disabled={props.disabled}
                onClick={() => props.onChange(m.id)}
                className={`comic-panel relative min-w-0 px-1 pb-2 pt-2 text-center min-[420px]:px-1.5 transition-transform active:scale-[0.98] disabled:cursor-default ${
                  m.id === "campeonato" ? "col-span-2 lg:col-span-1" : ""
                }`}
                style={{
                  ...(selected
                    ? { background: "#ffffff", boxShadow: "inset 0 0 0 3px var(--ink-line), 3px 3px 0 rgba(10,10,10,0.85)" }
                    : undefined),
                  opacity: props.disabled && !selected ? 0.55 : 1,
                }}
              >
                <span className="flex h-[44px] items-center justify-center">
                  <span style={{ transform: "scale(0.78)" }}>
                    <ModeArt mode={m.id} />
                  </span>
                </span>
                <span className="font-display mt-1.5 flex min-h-[22px] items-start justify-center break-words text-[10px] leading-tight min-[420px]:text-[11px]">
                  {m.short}
                </span>
                {selected && (
                  <span
                    aria-hidden
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full"
                    style={{ background: "var(--accent)", border: "2.5px solid var(--ink-line)", color: "var(--accent-ink)" }}
                  >
                    <Icon name="check" size={12} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-center text-xs font-bold" style={{ color: "var(--page-dim)" }} role="status">
          {modeMeta(props.value).desc}
        </p>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <div
        className="grid grid-cols-4 gap-1.5 min-[560px]:gap-2.5 lg:grid-cols-7"
        role="radiogroup"
        aria-label={props.label ?? "Modo de jogo"}
      >
        {MODE_META.map((m) => {
          const selected = props.value === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Modo ${m.name}: ${m.desc}`}
              disabled={props.disabled}
              onClick={() => props.onChange(m.id)}
              className={`comic-panel relative min-w-0 px-1.5 pb-2 pt-2.5 text-center transition-transform active:scale-[0.98] disabled:cursor-default min-[560px]:px-2.5 min-[560px]:pb-2.5 lg:text-left ${
                m.id === "campeonato" ? "col-span-2 lg:col-span-1" : ""
              }`}
              style={{
                ...(selected
                  ? { background: "#ffffff", boxShadow: "inset 0 0 0 3px var(--ink-line), 3px 3px 0 rgba(10,10,10,0.85)" }
                  : undefined),
                opacity: props.disabled && !selected ? 0.55 : 1,
              }}
            >
              <span className="flex min-h-[50px] items-center justify-center lg:justify-start">
                <ModeArt mode={m.id} />
              </span>
              <span className="font-display mt-1.5 block break-words text-[11px] leading-tight min-[560px]:text-[13px] lg:text-[15px]">
                <span className="lg:hidden">{m.short}</span>
                <span className="hidden lg:inline">{m.name}</span>
              </span>
              <span className="mt-0.5 hidden text-[11px] font-semibold leading-snug xl:block" style={{ color: "var(--muted)" }}>
                {m.desc}
              </span>
              {selected && (
                <span
                  aria-hidden
                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full min-[560px]:right-1.5 min-[560px]:top-1.5 min-[560px]:h-6 min-[560px]:w-6"
                  style={{ background: "var(--accent)", border: "2.5px solid var(--ink-line)", color: "var(--accent-ink)" }}
                >
                  <Icon name="check" size={13} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 break-words text-xs font-bold" style={{ color: "var(--page-dim)" }} role="status">
        {modeMeta(props.value).desc}
      </p>
    </div>
  );
}

/* ---------------- Home repaginada ----------------
   Herói com 3 cartas em leque, botão JOGAR gigante, três caminhos
   sempre visíveis (sem aba escondida), modos em cards rolando de lado
   e layout que estica do celular em pé até a TV. */

function Home(props: {
  name: string;
  setName: (n: string) => void;
  theme: ThemeId;
  inviteCode: string;
  onPickTheme: (t: ThemeId) => void;
  onPreviewTheme: (t: ThemeId | null) => void;
  onA11y: () => void;
  onQuick: (bots: number, decks: number, turnSeconds: TurnSeconds, mode: GameMode, champMatches: number, champWinMode: ChampWinMode) => void;
  onCreate: (maxPlayers: number, decks: number, turnSeconds: TurnSeconds, mode: GameMode, champMatches: number, champWinMode: ChampWinMode) => void;
  onJoin: (code: string) => void;
  busy: boolean;
  onRules: () => void;
  onTutorial: () => void;
  playerColor: PlayerColorId | null;
  onPlayerColor: (color: PlayerColorId | null) => void;
  soundOn: boolean;
  onToggleSound: () => void;
}) {
  const [mode, setMode] = useState<GameMode>("classico");
  const [bots, setBots] = useState(3);
  const [quickDecks, setQuickDecks] = useState(2);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [decks, setDecks] = useState(2);
  const [code, setCode] = useState(props.inviteCode);
  const [colorOpen, setColorOpen] = useState(false);
  const [nameError, setNameError] = useState("");
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(15);
  const [champMatches, setChampMatches] = useState(5);
  const [champWinMode, setChampWinMode] = useState<ChampWinMode>("points");
  const joinRef = useRef<HTMLDivElement>(null);

  // Convite pelo link: código já preenchido e caminho de entrada em foco.
  useEffect(() => {
    if (props.inviteCode) {
      setCode(props.inviteCode);
      // No celular o caminho de entrada fica longe: rola até ele. No
      // PC/TV está tudo na tela, sem esconder o herói.
      if (window.innerWidth < 1024) {
        joinRef.current?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
      }
    }
  }, [props.inviteCode]);

  const withName = (fn: () => void) => {
    if (!props.name.trim()) {
      setNameError("Escolha um nome para jogar.");
      document.querySelector<HTMLInputElement>("[data-name-input]")?.focus();
      return;
    }
    setNameError("");
    fn();
  };

  const effectiveBots = mode === "duplas" ? 3 : bots;
  const effectiveQuickDecks = mode === "curta" ? 1 : quickDecks;
  const effectiveMaxPlayers = mode === "duplas" ? 4 : maxPlayers;
  const effectiveDecks = mode === "curta" ? 1 : decks;

  return (
    <main
      className="anim-screen-in relative z-[1] mx-auto flex w-full min-w-0 max-w-[1440px] flex-col px-3 pb-safe pt-3 min-[420px]:px-4 sm:px-6 sm:pt-4 lg:px-10 xl:px-14"
      style={{ minHeight: "var(--rdm-vh, 100dvh)" }}
    >
      {/* topo: tutorial à esquerda; configurações, ajuda e som à direita */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={props.onTutorial}
          aria-label="Abrir o tutorial jogável de 1 minuto"
          className="comic-chip font-display mr-auto flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm uppercase tracking-wide min-[420px]:px-4 min-[420px]:text-base"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <span aria-hidden>▶</span> Tutorial
        </button>
        <IconBtn label="Configurações" onClick={props.onA11y}>
          <Icon name="gear" />
        </IconBtn>
        <IconBtn label="Como jogar" onClick={props.onRules}>
          <Icon name="help" />
        </IconBtn>
        <IconBtn label={props.soundOn ? "Desligar sons" : "Ligar sons"} onClick={props.onToggleSound}>
          <Icon name={props.soundOn ? "volume" : "volume-x"} />
        </IconBtn>
      </div>

      {/* herói: nome de quadrinhos + 3 cartas grandes em leque */}
      <section className="grid min-w-0 items-center gap-2 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6" aria-label="Rei do Monte">
        <div className="text-center lg:text-left">
          <h1 className="relative z-0 m-0 leading-none">
            {/* Largura manda, altura automática pela proporção da arte:
                a logo inteira aparece, sem corte nas letras. */}
            <LogoArt className="mx-auto block h-auto w-full max-w-[520px] object-contain lg:mx-0 lg:max-w-[640px] xl:max-w-[700px]" />
          </h1>
          {/* nome + cor do jogador, lado a lado */}
          <div className="mx-auto mt-5 w-full min-w-0 max-w-[460px] text-left lg:mx-0">
            <div className="flex min-w-0 items-end gap-2.5">
              <div className="min-w-0 flex-1">
                <span className="font-display block text-sm uppercase tracking-wide">
                  Seu nome na mesa <span className="normal-case tracking-normal" style={{ color: "var(--page-dim)" }}>(até 9 letras)</span>
                </span>
                <input
                  {...FIELDS.createRoom.name}
                  data-name-input=""
                  aria-label="Seu nome na mesa"
                  value={props.name}
                  onChange={(e) => {
                    props.setName(e.target.value);
                    if (e.target.value.trim()) setNameError("");
                  }}
                  placeholder="Ex.: seu nome"
                  className="comic-input mt-1 w-full min-w-0 px-3 py-2.5 text-base font-semibold min-[420px]:px-4 min-[420px]:text-lg"
                />
              </div>
              <div className="shrink-0 text-center">
                <span className="font-display block text-sm uppercase tracking-wide">Sua cor</span>
                <button
                  type="button"
                  onClick={() => setColorOpen((v) => !v)}
                  aria-expanded={colorOpen}
                  aria-label={
                    props.playerColor
                      ? `Sua cor: ${colorMeta(props.playerColor).name}. Toque para trocar`
                      : "Sua cor: automática. Toque para escolher"
                  }
                  className="font-display mt-1 flex h-[52px] w-[52px] items-center justify-center rounded-full text-xl transition-transform active:scale-95"
                  style={{
                    background: props.playerColor
                      ? colorMeta(props.playerColor).hex
                      : "conic-gradient(#1296e0 0 25%, #ffd21f 0 50%, #f43f5e 0 75%, #1faa59 0)",
                    color: props.playerColor ? colorMeta(props.playerColor).ink : "#ffffff",
                    border: "3px solid var(--ink-line)",
                    boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
                    textShadow: props.playerColor ? undefined : "1px 1px 0 rgba(10,10,10,0.8)",
                  }}
                >
                  {(props.name.trim().slice(0, 1) || "?").toUpperCase()}
                </button>
              </div>
            </div>
            {colorOpen && (
              <div className="comic-panel anim-pop-in mt-2 p-3" role="group" aria-label="Escolher sua cor">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      props.onPlayerColor(null);
                      setColorOpen(false);
                    }}
                    aria-pressed={props.playerColor === null}
                    aria-label="Cor automática"
                    className="font-display flex items-center gap-1.5 rounded-full px-3 py-2 text-sm uppercase tracking-wide"
                    style={{
                      border: "2.5px solid var(--ink-line)",
                      background: props.playerColor === null ? "var(--ink-line)" : "#ffffff",
                      color: props.playerColor === null ? "var(--on-ink)" : "var(--panel-ink)",
                    }}
                  >
                    <span
                      aria-hidden
                      className="block h-5 w-5 rounded-full"
                      style={{
                        background: "conic-gradient(#1296e0 0 25%, #ffd21f 0 50%, #f43f5e 0 75%, #1faa59 0)",
                        border: "2px solid var(--ink-line)",
                      }}
                    />
                    Automática
                  </button>
                  {PLAYER_COLORS.map((c) => {
                    const selected = props.playerColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          props.onPlayerColor(c.id);
                          setColorOpen(false);
                        }}
                        aria-pressed={selected}
                        aria-label={`Cor ${c.name.toLowerCase()}`}
                        title={c.name}
                        className="flex h-10 w-10 items-center justify-center rounded-full transition-transform active:scale-95"
                        style={{
                          background: c.hex,
                          color: c.ink,
                          border: "2.5px solid var(--ink-line)",
                          boxShadow: selected
                            ? "0 0 0 3px var(--panel), 0 0 0 6px var(--ink-line)"
                            : "2px 2px 0 rgba(10,10,10,0.8)",
                        }}
                      >
                        {selected && <Icon name="check" size={18} />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs font-bold" style={{ color: "var(--muted)" }} role="status">
                  {props.playerColor
                    ? `${colorMeta(props.playerColor).name} — vale no seu chip, placar e tela final.`
                    : "Automática — a sala dá uma cor livre pra você."}
                </p>
              </div>
            )}
            {nameError && (
              <span role="alert" className="mt-1.5 block text-sm font-bold">
                {nameError}
              </span>
            )}
          </div>
        </div>
        <div aria-hidden className="hero-fan relative mx-auto flex items-end justify-center py-2 lg:py-6">
          <div className="hero-card" style={{ transform: "rotate(-14deg) translateY(14px)", marginRight: -34, zIndex: 1 }}>
            <SizedCard width={118}>
              <CardBack />
            </SizedCard>
          </div>
          <div className="hero-card" style={{ transform: "rotate(-2deg)", zIndex: 3 }}>
            <SizedCard width={138}>
              <CardFace card={{ id: "hero-ace", suit: "spades", rank: 14 }} />
            </SizedCard>
          </div>
          <div className="hero-card" style={{ transform: "rotate(13deg) translateY(16px)", marginLeft: -34, zIndex: 2 }}>
            <SizedCard width={118}>
              <CardFace card={{ id: "hero-joker", suit: null, rank: 15 }} />
            </SizedCard>
          </div>
        </div>
      </section>

      {/* modos em cards rolando de lado */}
      <section className="mt-3" aria-label="Modo de jogo">
        <h2 className="font-display text-lg uppercase tracking-wide lg:text-xl">Modo de jogo</h2>
        <ModeCards value={mode} onChange={setMode} />
        {mode === "campeonato" && (
          <ChampionshipPicker
            panel
            matches={champMatches}
            winMode={champWinMode}
            onMatches={setChampMatches}
            onWinMode={setChampWinMode}
          />
        )}
      </section>

      {/* três caminhos claros, sempre visíveis */}
      <section className="mt-3 grid min-w-0 flex-1 content-start gap-3 lg:grid-cols-[repeat(3,minmax(0,1fr))] lg:gap-4" aria-label="Como quer jogar">
        {/* 1) Jogar agora */}
        <div className="comic-panel flex min-w-0 flex-col p-3.5 min-[420px]:p-4 lg:p-5">
          <h2 className="font-display text-lg uppercase tracking-wide">Jogar agora</h2>
          <button
            type="button"
            data-nav-primary="true"
            disabled={props.busy}
            onClick={() => withName(() => props.onQuick(effectiveBots, effectiveQuickDecks, turnSeconds, mode, champMatches, champWinMode))}
            className="comic-btn font-display mt-3 w-full min-w-0 rounded-3xl px-2 py-3.5 text-[clamp(28px,9vw,36px)] uppercase leading-none tracking-wide disabled:opacity-50 min-[420px]:py-4 lg:py-5 lg:text-5xl"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            {props.busy ? "Abrindo…" : "Jogar"}
          </button>
          <div className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 min-[420px]:gap-2.5">
            <Stepper
              label="Robôs"
              value={effectiveBots}
              min={1}
              max={5}
              disabled={mode === "duplas"}
              onChange={setBots}
            />
            <Stepper
              label="Baralhos"
              value={effectiveQuickDecks}
              min={1}
              max={4}
              disabled={mode === "curta"}
              onChange={setQuickDecks}
            />
          </div>
          <RitmoPicker value={turnSeconds} onChange={setTurnSeconds} />
        </div>

        {/* 2) Criar sala */}
        <div className="comic-panel flex min-w-0 flex-col p-3.5 min-[420px]:p-4 lg:p-5">
          <h2 className="font-display text-lg uppercase tracking-wide">Criar sala</h2>
          <div className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 min-[420px]:gap-2.5">
            <Stepper
              label="Jogadores"
              value={effectiveMaxPlayers}
              min={2}
              max={6}
              disabled={mode === "duplas"}
              onChange={setMaxPlayers}
            />
            <Stepper
              label="Baralhos"
              value={effectiveDecks}
              min={1}
              max={4}
              disabled={mode === "curta"}
              onChange={setDecks}
            />
          </div>
          <RitmoPicker value={turnSeconds} onChange={setTurnSeconds} />
          {/* respiro mínimo acima do botão: nunca encosta na caixa de cima */}
          <div aria-hidden className="min-h-4 flex-1" />
          <button
            type="button"
            disabled={props.busy}
            onClick={() => withName(() => props.onCreate(effectiveMaxPlayers, effectiveDecks, turnSeconds, mode, champMatches, champWinMode))}
            className="comic-btn font-display w-full min-w-0 break-words rounded-2xl px-2 py-3.5 text-lg uppercase leading-tight tracking-wide disabled:opacity-50 min-[420px]:text-xl lg:text-2xl"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            {props.busy ? "Criando…" : "Criar sala"}
          </button>
        </div>

        {/* 3) Entrar com código */}
        <div ref={joinRef} className="comic-panel flex min-w-0 flex-col p-3.5 min-[420px]:p-4 lg:p-5">
          <h2 className="font-display text-lg uppercase tracking-wide">Entrar com código</h2>
          {props.inviteCode && (
            <p role="status" className="mt-0.5 text-sm font-bold" style={{ color: "var(--muted)" }}>
              Convite: sala {props.inviteCode}
            </p>
          )}
          <div className="mt-3 flex min-w-0 gap-2 min-[420px]:gap-2.5">
            <input
              aria-label="Código da sala"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && code.length >= 4 && !props.busy) withName(() => props.onJoin(code));
              }}
              placeholder="ABC12"
              className="comic-input font-display min-w-0 flex-1 px-2 py-3 text-center text-xl tracking-[0.22em] min-[420px]:px-4 min-[420px]:text-2xl min-[420px]:tracking-[0.3em]"
            />
            <button
              type="button"
              disabled={props.busy || code.length < 4}
              onClick={() => withName(() => props.onJoin(code))}
              className="comic-btn font-display shrink-0 rounded-2xl px-4 py-3 text-base uppercase disabled:opacity-50 min-[420px]:px-6 min-[420px]:text-lg"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Entrar
            </button>
          </div>
        </div>
      </section>

      {/* estilo */}
      <section className="mt-4" aria-label="Estilo do jogo">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-base uppercase tracking-wide">Estilo</h2>
          <span className="text-sm font-bold" style={{ color: "var(--page-dim)" }}>
            {THEME_META.find((t) => t.id === props.theme)?.name}
          </span>
        </div>
        <div className="mt-1.5 grid w-full max-w-[360px] grid-cols-[repeat(2,minmax(0,1fr))] gap-2 min-[420px]:gap-2.5">
          {THEME_META.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => props.onPickTheme(t.id)}
              onMouseEnter={() => props.onPreviewTheme(t.id)}
              onMouseLeave={() => props.onPreviewTheme(null)}
              onFocus={() => props.onPreviewTheme(t.id)}
              onBlur={() => props.onPreviewTheme(null)}
              aria-label={`Estilo ${t.name} (passe sobre ele para pré-visualizar)`}
              aria-pressed={props.theme === t.id}
              className="comic-panel relative flex min-w-0 flex-col items-center px-0.5 pb-1.5 pt-2 transition-transform active:scale-[0.97] min-[420px]:px-1"
              style={
                props.theme === t.id
                  ? { boxShadow: "inset 0 0 0 3px var(--ink-line), 2px 2px 0 rgba(10,10,10,0.8)", background: "#ffffff" }
                  : undefined
              }
            >
              <DeckPreview theme={t.id} width={36} />
              <span className="font-display mt-1.5 max-w-full truncate text-sm">{t.short}</span>
              {props.theme === t.id && (
                <span
                  aria-hidden
                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full"
                  style={{ background: "var(--accent)", border: "2.5px solid var(--ink-line)", color: "var(--accent-ink)" }}
                >
                  <Icon name="check" size={12} />
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      <footer className="mb-1 mt-4 text-center text-xs font-semibold" style={{ color: "var(--page-dim)" }}>
        Feito por{" "}
        <a
          href="https://github.com/RichardLeichter"
          target="_blank"
          rel="noreferrer"
          aria-label="Perfil de r_leichter no GitHub"
          className="font-black underline"
        >
          r_leichter
        </a>
      </footer>
    </main>
  );
}

function RitmoPicker(props: { value: TurnSeconds; onChange: (v: TurnSeconds) => void }) {
  const options: { value: TurnSeconds; label: string }[] = [
    { value: 15, label: "Normal · 15s" },
    { value: 7, label: "Relâmpago · 7s" },
  ];
  return (
    <div className="mt-2">
      <div className="text-xs font-black uppercase tracking-wide" style={{ color: "var(--muted)" }}>
        Tempo por jogada
      </div>
      <div className="mt-1.5 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-1.5" role="group" aria-label="Tempo por jogada">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={props.value === o.value}
            onClick={() => props.onChange(o.value)}
            className="font-display min-w-0 break-words rounded-xl px-1 py-1.5 text-[12px] leading-tight min-[420px]:px-2 min-[420px]:text-sm"
            style={{
              border: "2.5px solid var(--ink-line)",
              background: props.value === o.value ? "var(--ink-line)" : "#ffffff",
              color: props.value === o.value ? "var(--on-ink)" : "var(--panel-ink)",
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stepper(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="min-w-0 rounded-2xl px-2 py-2 min-[420px]:px-3" style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}>
      <div className="truncate text-[11px] font-black uppercase tracking-wide min-[420px]:text-xs" style={{ color: "var(--muted)" }}>{props.label}</div>
      <div className="mt-0.5 flex min-w-0 items-center justify-between gap-1">
        <button
          type="button"
          aria-label={`Diminuir ${props.label}`}
          disabled={props.disabled || props.value <= props.min}
          onClick={() => props.onChange(props.value - 1)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg font-black disabled:opacity-25 min-[420px]:h-9 min-[420px]:w-9 min-[420px]:text-xl"
          style={{ background: "var(--panel)", border: "2.5px solid var(--ink-line)" }}
        >
          −
        </button>
        <span className="font-display min-w-0 text-xl min-[420px]:text-2xl">{props.value}</span>
        <button
          type="button"
          aria-label={`Aumentar ${props.label}`}
          disabled={props.disabled || props.value >= props.max}
          onClick={() => props.onChange(props.value + 1)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg font-black disabled:opacity-25 min-[420px]:h-9 min-[420px]:w-9 min-[420px]:text-xl"
          style={{ background: "var(--panel)", border: "2.5px solid var(--ink-line)" }}
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * Opções do campeonato: quantas partidas vai ser e como se ganha —
 * por rounds (quem vencer mais partidas) ou somatória de pontos.
 * Aparece sempre que o campeonato é o modo escolhido (início, lobby
 * e tela final), com os valores que valem pra ele.
 */
function ChampionshipPicker(props: {
  title?: string;
  matches: number;
  winMode: ChampWinMode;
  /** Menor total aceito (campeonato em andamento não encolhe). */
  minMatches?: number;
  disabled?: boolean;
  /** Com moldura própria (fora de painel); dentro de painel vai sem. */
  panel?: boolean;
  onMatches: (v: number) => void;
  onWinMode: (v: ChampWinMode) => void;
}) {
  const options: { value: ChampWinMode; label: string; desc: string }[] = [
    { value: "rounds", label: "Por rounds", desc: "quem vencer mais partidas" },
    { value: "points", label: "Somatória de pontos", desc: "soma os pontos de todas as partidas" },
  ];
  return (
    <div
      className={props.panel ? "comic-panel anim-pop-in mt-2 min-w-0 p-3.5 min-[420px]:p-4" : "mt-3 min-w-0"}
      aria-label="Configuração do campeonato"
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h3 className="font-display min-w-0 break-words text-base uppercase tracking-wide">
          {props.title ?? "Campeonato da sala"}
        </h3>
        <TrophyArt size={28} />
      </div>
      <div className="mt-2 grid min-w-0 items-stretch gap-2 min-[560px]:grid-cols-[minmax(0,220px)_minmax(0,1fr)] min-[560px]:gap-3">
        <Stepper
          label="Partidas"
          value={props.matches}
          min={props.minMatches ?? 2}
          max={10}
          disabled={props.disabled}
          onChange={props.onMatches}
        />
        <p className="flex items-center break-words text-sm font-bold leading-snug" role="status">
          {props.matches} partidas seguidas ·{" "}
          {props.winMode === "rounds"
            ? "campeão é quem vencer mais rounds."
            : "campeão é quem somar mais pontos no total."}
        </p>
      </div>
      <div className="mt-2.5 text-xs font-black uppercase tracking-wide" style={{ color: "var(--muted)" }}>
        Como ganha o campeonato
      </div>
      <div
        className="mt-1.5 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-1.5 min-[420px]:gap-2"
        role="radiogroup"
        aria-label="Como ganha o campeonato"
      >
        {options.map((o) => {
          const selected = props.winMode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${o.label}: ${o.desc}`}
              disabled={props.disabled}
              onClick={() => props.onWinMode(o.value)}
              className="min-w-0 break-words rounded-2xl px-2.5 py-2.5 text-left leading-tight transition-transform active:scale-[0.98] disabled:cursor-default min-[420px]:px-3.5"
              style={{
                border: "2.5px solid var(--ink-line)",
                background: selected ? "var(--ink-line)" : "#ffffff",
                color: selected ? "var(--on-ink)" : "var(--panel-ink)",
                boxShadow: selected ? "3px 3px 0 rgba(10,10,10,0.85)" : "none",
                opacity: props.disabled && !selected ? 0.55 : 1,
              }}
            >
              <span className="font-display flex items-center gap-1.5 text-sm uppercase leading-tight min-[420px]:text-base">
                {o.label}
                {selected && <Icon name="check" size={15} />}
              </span>
              <span className="mt-0.5 block text-[11px] font-semibold leading-snug opacity-80 min-[420px]:text-xs">
                {o.desc}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- Estilos ---------------- */

function DeckPreview({ theme, width }: { theme: ThemeId; width: number }) {
  return (
    <CardThemeProvider theme={theme}>
    <div data-theme={theme} aria-hidden className="flex items-end justify-center">
      <div style={{ marginRight: -width * 0.28 }}>
        <SizedCard width={width}>
          <CardBack />
        </SizedCard>
      </div>
      <div>
        <SizedCard width={width}>
          <CardFace card={{ id: "prev-k", suit: "hearts", rank: 13 }} />
        </SizedCard>
      </div>
    </div>
    </CardThemeProvider>
  );
}

function ThemeModal(props: {
  current: ThemeId;
  preview: ThemeId | null;
  onPreview: (t: ThemeId | null) => void;
  inRoom: boolean;
  isHost: boolean;
  followingRoom: boolean;
  onPick: (t: ThemeId) => void;
  onFollowRoom: () => void;
  onClose: () => void;
}) {
  const shown = props.preview ?? props.current;
  return (
    <Modal title="Estilo do jogo" onClose={props.onClose}>
      {/* prévia ao vivo: mini-mesa no estilo em foco */}
      <div
        data-theme={shown}
        aria-hidden
        className="mb-3 overflow-hidden rounded-2xl"
        style={{ border: "3px solid var(--ink-line)", background: "var(--page)", transition: "background 0.2s ease" }}
      >
        <div className="flex items-center justify-between px-3 pt-2">
          <span className="font-display title-pop text-lg">{THEME_META.find((t) => t.id === shown)?.name}</span>
          <CoinMark size={32} />
        </div>
        <CardThemeProvider theme={shown}>
        <div className="table-felt mx-2 mb-3 mt-1 flex flex-wrap items-end justify-center gap-1.5 rounded-2xl px-2 py-2.5 min-[420px]:mx-3 min-[420px]:gap-2 min-[420px]:px-3">
          <SizedCard width={44}><CardBack /></SizedCard>
          <SizedCard width={52}><CardFace card={{ id: "prev-k", suit: "spades", rank: 13 }} /></SizedCard>
          <SizedCard width={48}><CardFace card={{ id: "prev-ace", suit: "hearts", rank: 14 }} /></SizedCard>
          <SizedCard width={44}><CardFace card={{ id: "prev-joker", suit: null, rank: 15 }} /></SizedCard>
          <span
            className="font-display ml-1 rounded-full px-3 py-1.5 text-sm uppercase"
            style={{ background: "var(--accent)", color: "var(--accent-ink)", border: "2.5px solid var(--ink-line)" }}
          >
            Jogar
          </span>
        </div>
        </CardThemeProvider>
      </div>
      {props.inRoom && !props.isHost && (
        <button
          type="button"
          onClick={props.onFollowRoom}
          className="mb-3 flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left font-bold"
          style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
        >
          Seguir o estilo da sala
          {props.followingRoom && <Icon name="check" size={18} />}
        </button>
      )}
      <div className="grid grid-cols-2 gap-2 min-[420px]:gap-3">
        {THEME_META.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => props.onPick(t.id)}
            onMouseEnter={() => props.onPreview(t.id)}
            onMouseLeave={() => props.onPreview(null)}
            onFocus={() => props.onPreview(t.id)}
            onBlur={() => props.onPreview(null)}
            aria-label={`Estilo ${t.name} (passe sobre ele para pré-visualizar)`}
            aria-pressed={props.current === t.id}
            className="relative min-w-0 rounded-2xl p-2.5 text-left transition-transform active:scale-[0.98] min-[420px]:p-3"
            style={{
              border: "2.5px solid var(--ink-line)",
              background: "#ffffff",
              boxShadow: props.current === t.id ? "inset 0 0 0 3px var(--ink-line)" : "none",
            }}
          >
            <DeckPreview theme={t.id} width={44} />
            <div className="font-display mt-2 text-sm">{t.name}</div>
            <div className="text-xs font-medium" style={{ color: "var(--muted)" }}>{t.desc}</div>
            {props.current === t.id && (
              <span
                aria-hidden
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full"
                style={{ background: "var(--accent)", border: "2.5px solid var(--ink-line)", color: "var(--accent-ink)" }}
              >
                <Icon name="check" size={14} />
              </span>
            )}
          </button>
        ))}
      </div>
    </Modal>
  );
}

/* ---------------- Lobby ---------------- */

function Lobby(props: {
  room: Room;
  onConfigure: (args: {
    maxPlayers?: number;
    decks?: number;
    turnSeconds?: TurnSeconds;
    mode?: GameMode;
    champMatches?: number;
    champWinMode?: ChampWinMode;
    resetChampionship?: boolean;
  }) => void;
  onAddBot: () => void;
  onRemove: (id: string) => void;
  onStart: () => void;
  onLeave: () => void;
  onThemes: () => void;
  onRules: () => void;
  showToast: (m: string) => void;
  onShare: () => void;
}) {
  const { room } = props;
  const isHost = room.you.isHost;
  const meta = modeMeta(room.mode);
  const duplasReady = room.mode !== "duplas" || room.players.length === 4;
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      props.showToast(`Código ${room.code} copiado! Manda pros amigos.`);
    } catch {
      props.showToast(`Código da sala: ${room.code}`);
    }
  };
  return (
    <main className="anim-screen-in relative z-[1] mx-auto w-full min-w-0 max-w-xl px-3 pb-10 pt-5 min-[420px]:px-4 sm:pt-6 lg:max-w-3xl">
      <div className="flex flex-col items-center text-center">
        <CoinMark size={68} />
        <h1 className="font-display title-pop mt-2 -rotate-1 break-words text-[clamp(30px,9vw,36px)] leading-tight lg:text-5xl">Sala de espera</h1>
        <p className="mt-2 text-sm font-bold" role="status" style={{ color: "var(--page-dim)" }}>
          {meta.name}
          {room.mode === "campeonato" &&
            ` · ${room.champMatchesDone}/${room.championshipMatches} partidas · ${champWinModeLabel(room.champWinMode)}`}
        </p>
        <button
          type="button"
          onClick={copyCode}
          aria-label={`Copiar código da sala ${room.code}`}
          className="comic-btn font-display mt-4 max-w-full rounded-3xl px-5 py-3 text-[clamp(28px,9vw,36px)] tracking-[0.28em] min-[420px]:px-8 min-[420px]:tracking-[0.35em]"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          {room.code}
        </button>
        <button
          type="button"
          data-nav-primary="true"
          onClick={props.onShare}
          aria-label={`Compartilhar sala ${room.code}: manda link e código pros amigos`}
          className="comic-btn font-display mt-3 inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl px-4 py-3 text-base uppercase leading-tight tracking-wide min-[420px]:px-6 min-[420px]:text-lg"
          style={{ background: "var(--accent2)", color: "#ffffff" }}
        >
          <Icon name="share" size={20} />
          Compartilhar sala
        </button>
      </div>

      <section className="comic-panel mt-6 min-w-0 p-3.5 min-[420px]:p-4" aria-label="Jogadores na sala">
        <h2 className="font-display text-base uppercase tracking-wide">
          Na mesa ({room.players.length}/{room.maxPlayers})
          {room.mode === "duplas" && " · parceiros frente a frente"}
        </h2>
        <ul className="mt-3 space-y-2">
          {room.players.map((p, idx) => (
            <li
              key={p.id}
              className="flex min-h-[60px] min-w-0 flex-nowrap items-center gap-x-2.5 rounded-2xl px-2.5 py-2.5 min-[420px]:gap-3 min-[420px]:px-3"
              style={{
                border: "2.5px solid var(--ink-line)",
                background: "#ffffff",
                boxShadow: `inset 6px 0 0 ${avatarColor(p)}`,
              }}
            >
              <Avatar player={p} size={38} />
              <span className="min-w-0 flex-1 truncate font-bold">
                {p.name}
                {p.id === room.you.playerId ? " (você)" : ""}
                {room.mode === "duplas" && (
                  <span
                    className="ml-2 inline-flex rounded-full px-2 py-0.5 align-middle text-[10px] font-black uppercase tracking-wide"
                    style={{
                      background: idx % 2 === 0 ? "var(--accent)" : "var(--accent2)",
                      color: idx % 2 === 0 ? "var(--accent-ink)" : "#ffffff",
                      border: "2px solid var(--ink-line)",
                    }}
                  >
                    Dupla {idx % 2 === 0 ? "A" : "B"}
                  </span>
                )}
                {room.mode === "campeonato" && (p.champPoints > 0 || room.champMatchesDone > 0) && (
                  <span className="ml-2 text-xs font-black" style={{ color: "var(--muted)" }}>
                    {room.champWinMode === "rounds"
                      ? `${p.champWins} ${p.champWins === 1 ? "round" : "rounds"} · ${p.champPoints} pts`
                      : `${p.champPoints} pts · ${p.champWins} ${p.champWins === 1 ? "round" : "rounds"}`}
                  </span>
                )}
              </span>
              {p.isHost && (
                <span className="text-xs font-black uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                  Dono da sala
                </span>
              )}
              {p.isBot && (
                <span className="text-xs font-bold" style={{ color: "var(--muted)" }}>
                  robô
                </span>
              )}
              {isHost && p.id !== room.you.playerId && (
                <button
                  type="button"
                  onClick={() => props.onRemove(p.id)}
                  aria-label={`Remover ${p.name}`}
                  className="rounded-full px-3 py-1.5 text-xs font-black"
                  style={{ border: "2px solid var(--ink-line)", color: "var(--danger)", background: "#ffffff" }}
                >
                  Remover
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: Math.max(0, room.maxPlayers - room.players.length) }).map((_, i) => (
            <li
              key={i}
              className="rounded-2xl px-3 py-3 text-sm font-semibold"
              style={{ border: "2.5px dashed rgba(20,20,20,0.35)", color: "var(--muted)" }}
            >
              Lugar vazio — esperando jogador…
            </li>
          ))}
        </ul>
        {isHost && room.players.length < room.maxPlayers && (
          <button
            type="button"
            onClick={props.onAddBot}
            className="mt-3 w-full rounded-2xl py-3 font-black"
            style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
          >
            + Adicionar robô pra completar
          </button>
        )}
      </section>

      {room.mode === "campeonato" && room.champMatchesDone > 0 && (
        <section className="comic-panel mt-4 min-w-0 p-3.5 min-[420px]:p-4" aria-label="Tabela do campeonato">
          <h2 className="font-display text-base uppercase tracking-wide">
            Tabela do campeonato · {room.champMatchesDone}/{room.championshipMatches} partidas ·{" "}
            {champWinModeLabel(room.champWinMode)}
          </h2>
          <ol className="mt-2 space-y-1.5">
            {[...room.players]
              .sort((a, b) => champSort(a, b, room.champWinMode))
              .map((p, i) => (
                <li key={p.id} className="flex items-center gap-2 text-sm font-bold">
                  <span className="font-display w-6 text-center">{i + 1}º</span>
                  <span className="min-w-0 flex-1 truncate">
                    {p.name}
                    {p.id === room.you.playerId ? " (você)" : ""}
                  </span>
                  <span>
                    {room.champWinMode === "rounds"
                      ? `${p.champWins} ${p.champWins === 1 ? "round" : "rounds"} · ${p.champPoints} pontos`
                      : `${p.champPoints} pontos · ${p.champWins} ${p.champWins === 1 ? "round" : "rounds"}`}
                  </span>
                </li>
              ))}
          </ol>
          {isHost && (
            <button
              type="button"
              onClick={() => props.onConfigure({ resetChampionship: true })}
              className="mt-3 rounded-full px-4 py-2 text-xs font-black"
              style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
            >
              Zerar tabela do campeonato
            </button>
          )}
        </section>
      )}

      {isHost ? (
        <section className="comic-panel mt-4 min-w-0 p-3.5 min-[420px]:p-4" aria-label="Configuração da partida">
          <h2 className="font-display text-base uppercase tracking-wide">Modo de jogo</h2>
          <div className="mt-1">
            <ModeCards value={room.mode} onChange={(m) => props.onConfigure({ mode: m })} label="Modo de jogo da sala" />
          </div>
          {room.mode === "campeonato" &&
            (() => {
              const champClosed = room.champMatchesDone > 0 && room.champMatchesDone >= room.championshipMatches;
              return (
                <ChampionshipPicker
                  title={champClosed ? "Próximo campeonato" : "Campeonato da sala"}
                  matches={champClosed ? room.nextChampionshipMatches : room.championshipMatches}
                  winMode={champClosed ? room.nextChampWinMode : room.champWinMode}
                  minMatches={champClosed || room.champMatchesDone === 0 ? 2 : room.champMatchesDone + 1}
                  onMatches={(v) => props.onConfigure({ champMatches: v })}
                  onWinMode={(v) => props.onConfigure({ champWinMode: v })}
                />
              );
            })()}
          <div className="mt-2 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 min-[420px]:gap-3">
            <Stepper
              label="Jogadores"
              value={room.maxPlayers}
              min={Math.max(2, room.players.length)}
              max={6}
              disabled={room.mode === "duplas"}
              onChange={(v) => props.onConfigure({ maxPlayers: v })}
            />
            <Stepper
              label="Baralhos"
              value={room.decks}
              min={1}
              max={4}
              disabled={room.mode === "curta"}
              onChange={(v) => props.onConfigure({ decks: v })}
            />
          </div>
          <RitmoPicker
            value={room.turnMs === 7000 ? 7 : 15}
            onChange={(v) => props.onConfigure({ turnSeconds: v })}
          />
          <button
            type="button"
            disabled={room.players.length < 2 || !duplasReady}
            onClick={props.onStart}
            className="comic-btn font-display mt-4 w-full min-w-0 break-words rounded-2xl px-3 py-4 text-lg uppercase leading-tight tracking-wide disabled:opacity-40 min-[420px]:text-xl"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            {room.players.length < 2
              ? "Esperando pelo menos 2 jogadores"
              : !duplasReady
                ? `Duplas precisa de 4 jogadores (agora ${room.players.length})`
                : room.mode === "campeonato" && room.champMatchesDone >= room.championshipMatches
                  ? "Começar novo campeonato"
                  : room.mode === "campeonato" && room.champMatchesDone > 0
                    ? `Começar partida ${room.champMatchesDone + 1} do campeonato`
                    : "Começar a partida"}
          </button>
        </section>
      ) : (
        <p className="comic-panel mt-4 break-words p-3.5 text-center text-sm font-semibold min-[420px]:p-4">
          Modo {meta.name}
          {room.mode === "campeonato" &&
            ` · ${room.championshipMatches} partidas · ${champWinModeLabel(room.champWinMode)}`}{" "}
          · {room.decks} {room.decks === 1 ? "baralho" : "baralhos"} · até {room.maxPlayers} jogadores ·{" "}
          {room.turnMs / 1000}s por jogada
          {room.turnMs === 7000 ? " (relâmpago)" : ""} · esperando começar…
        </p>
      )}

      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <button type="button" onClick={props.onThemes} className="comic-chip rounded-full px-4 py-2 text-sm font-black">
          Estilo
        </button>
        <button type="button" onClick={props.onRules} className="comic-chip rounded-full px-4 py-2 text-sm font-black">
          Como jogar
        </button>
        <button
          type="button"
          data-sfx="back"
          onClick={props.onLeave}
          className="comic-chip rounded-full px-4 py-2 text-sm font-black"
          style={{ color: "var(--danger)" }}
        >
          Sair da sala
        </button>
      </div>
    </main>
  );
}

/** Cor do jogador na sala (escolhida ou automática, nunca repetida). */
function avatarColor(player: Player): string {
  return colorMeta(player.color).hex;
}

function Avatar({ player, size, fill }: { player: Player; size: number; fill?: boolean }) {
  const meta = colorMeta(player.color);
  return (
    <span
      aria-hidden
      className="font-display flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: fill ? "100%" : size,
        height: fill ? "100%" : size,
        fontSize: fill ? "1.35rem" : size * 0.42,
        background: meta.hex,
        color: meta.ink,
        border: "2.5px solid var(--ink-line)",
        boxShadow: "0 2px 0 rgba(10,10,10,0.8)",
      }}
    >
      {player.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/* ---------------- Mesa ---------------- */

function Table(props: {
  room: Room;
  lastDrawnId: string | null;
  onPlay: (id: string) => void;
  onDraw: () => void;
  drawing: boolean;
  onCollect: () => void;
  /** Engrenagem: placar, estilo, som, fonte, contraste, modo noturno, ajuda e sair. */
  onSettings: () => void;
  onLeave: () => void;
  onRematch: () => void;
  onPickNextMode: (mode: GameMode) => void;
  onConfigureChamp: (args: { champMatches?: number; champWinMode?: ChampWinMode }) => void;
  onConfigureDecks: (decks: number) => void;
  finishedBusy: boolean;
  showToast: (m: string) => void;
}) {
  const { room } = props;
  const me = room.players.find((p) => p.id === room.you.playerId);
  const myIdx = room.players.findIndex((p) => p.id === room.you.playerId);
  const opponents = room.players
    .map((_, i) => room.players[(myIdx + 1 + i) % room.players.length])
    .filter((p): p is Player => !!p && p.id !== room.you.playerId);
  const turnPlayer = room.players.find((p) => p.id === room.turnId);
  const myTurn = room.turnId === room.you.playerId && room.status === "playing";
  const playableJoker = room.you.hand.find((c) => c.suit === null && room.you.playableIds.includes(c.id));
  const maxPile = Math.max(0, ...room.players.map((p) => p.pile));
  // Tom do líder: quem está sozinho no topo tinge a mesa de leve. Nas
  // duplas vale o total da dupla; na sobrevivência, quem tem mais cartas.
  const teamTotals: [number, number] = [0, 0];
  for (const p of room.players) if (p.team === 0 || p.team === 1) teamTotals[p.team] += p.pile;
  const maxTeamTotal = Math.max(...teamTotals);
  const isLeaderPlayer = (p: Player): boolean => {
    if (p.spectating) return false;
    if (room.mode === "duplas") return maxTeamTotal > 0 && (p.team === 0 || p.team === 1) && teamTotals[p.team] === maxTeamTotal;
    if (room.mode === "sobrevivencia") {
      const maxHand = Math.max(0, ...room.players.filter((x) => !x.spectating).map((x) => x.handCount));
      return room.deckCount === 0 && maxHand > 0 && p.handCount === maxHand && !p.eliminated;
    }
    return maxPile > 0 && p.pile === maxPile;
  };
  const leaders = room.players.filter(isLeaderPlayer);
  const soleLeader = leaders.length === 1 ? leaders[0] : undefined;
  const myTeamTotal = me && (me.team === 0 || me.team === 1) ? teamTotals[me.team] : null;

  const hand = useMemo(() => {
    const suitOrder: Record<string, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
    return [...room.you.hand].sort((a, b) => {
      const sa = a.suit === null ? 4 : (suitOrder[a.suit] ?? 0);
      const sb = b.suit === null ? 4 : (suitOrder[b.suit] ?? 0);
      return sa - sb || a.rank - b.rank;
    });
  }, [room.you.hand]);

  // Sem faixa de instrução na tela: o jogo é intuitivo e o texto só
  // ocupava espaço — a explicação contextual vive no botão de ajuda.

  // Relógio da jogada (15s, ou 7s no relâmpago): conta local a partir do prazo do servidor.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (room.status !== "playing") return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [room.status]);
  // Diferença relógio do aparelho x servidor, medida a cada estado novo.
  const clockOffset = useRef(room.serverNow - Date.now());
  useEffect(() => {
    clockOffset.current = room.serverNow - Date.now();
  }, [room.version, room.serverNow]);
  const remainingMs =
    room.status === "playing" && room.turnDeadlineAt
      ? Math.max(0, room.turnDeadlineAt - (now + clockOffset.current))
      : null;
  const remainingS = remainingMs === null ? null : Math.min(room.turnMs / 1000, Math.ceil(remainingMs / 1000));
  const urgent =
    remainingMs !== null && remainingMs < (room.turnMs <= 7000 ? 3000 : 5000);
  // Timer é só visual: nenhum som de relógio, tic-tac ou sino.

  // Cartas do momento: quem está no topo da vaza agora. Duas ou mais no
  // topo = empate a caminho: a vaza acumula no pote em vez de ser entregue.
  const topPlays = (() => {
    if (room.trick.length === 0) return [];
    const jokers = room.trick.filter((t) => t.card.suit === null);
    if (jokers.length > 0) return jokers;
    const suited = room.trick.filter((t) => t.card.suit === room.ledSuit);
    const pool = suited.length > 0 ? suited : room.trick;
    const top = Math.max(...pool.map((t) => t.card.rank));
    return pool.filter((t) => t.card.rank === top);
  })();
  const topIds = new Set(topPlays.map((t) => t.card.id));
  const tiedTop = topPlays.length > 1;
  const potCount = room.potCount;
  const lastTrickWinnerAny = room.lastTrick
    ? room.players.find((x) => x.id === room.lastTrick?.winnerId)
    : undefined;
  // Pote grande: empate acumulando chama atenção com o total em jogo.
  const bigPot = potCount >= Math.max(8, room.players.filter((p) => !p.spectating).length * 2);
  // Última vaza: alguém zerou a mão e a partida encerra ao resolvê-la.
  const zeroedPlayer = room.zeroedById
    ? room.players.find((p) => p.id === room.zeroedById)
    : undefined;
  const finalTrick = room.status === "playing" && !!zeroedPlayer;
  // Quem passou sem o naipe e recolhe no fim se ninguém depois tiver.
  const pendingCollector = room.pendingCollectorId
    ? room.players.find((x) => x.id === room.pendingCollectorId)
    : undefined;
  // Com 4+ jogadores na partida, sem naipe e sem baralho recolhe NA
  // HORA e abre outra vaza pra todos jogarem; com 2-3 (ou na última
  // vaza) passa e a rodada termina. Recolher nunca dá ponto.
  const activeCount = room.players.filter((x) => !x.spectating).length;
  const collectNow = activeCount >= 4 && !finalTrick;
  // Quantos ainda devem carta nesta vaza depois de mim (pra saber se
  // passar continua a vaza ou se recolho na hora, sendo o último).
  const owingAfterMe = room.players.filter(
    (x) =>
      !x.spectating &&
      x.id !== room.you.playerId &&
      x.handCount > 0 &&
      !room.trick.some((t) => t.playerId === x.id) &&
      !room.passedIds.includes(x.id),
  ).length;

  /* Transição do naipe gigante: ao trocar de vaza/naipe, o naipe antigo
     gira pra fora enquanto o novo gira pra dentro (rápido, sem travar). */
  const suitGlyph =
    room.status === "playing" && room.trick.length > 0
      ? room.ledSuit
        ? SUIT_GLYPH[room.ledSuit]
        : "★"
      : null;
  const suitKey = suitGlyph ? `${room.trickNumber}:${suitGlyph}` : null;
  const [suitFx, setSuitFx] = useState<{
    key: string | null;
    glyph: string | null;
    prevKey: string | null;
    prevGlyph: string | null;
  }>({ key: null, glyph: null, prevKey: null, prevGlyph: null });
  useEffect(() => {
    if (suitKey === suitFx.key) return;
    setSuitFx((prev) => ({ key: suitKey, glyph: suitGlyph, prevKey: prev.key, prevGlyph: prev.glyph }));
    const t = window.setTimeout(
      () => setSuitFx((prev) => ({ ...prev, prevKey: null, prevGlyph: null })),
      720,
    );
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suitKey]);

  /* ---- Animação da vaza indo até o ganhador (ou pro pote, no empate) ---- */
  const rootRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const trickCardEls = useRef(new Map<string, HTMLElement>());
  const trickRects = useRef(new Map<string, { x: number; y: number; w: number }>());
  // Guarda onde cada carta da vaza está na tela, pra voar dali quando resolver.
  const trickMeasureKey = room.trick.map((t) => t.card.id).join(",");
  useLayoutEffect(() => {
    for (const [id, el] of trickCardEls.current) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) trickRects.current.set(id, { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width });
    }
  }, [trickMeasureKey]);
  interface FlyCard {
    key: string;
    card: CardData | null; // null = verso (carta do pote acumulado)
    fromX: number;
    fromY: number;
    fromW: number;
    toX: number;
    toY: number;
    delay: number;
    tilt: number;
  }
  const [trickFly, setTrickFly] = useState<{ cards: FlyCard[]; label: { x: number; y: number; text: string } | null; winnerId: string | null } | null>(null);
  const [flyActive, setFlyActive] = useState(false);
  const seenTrickKey = useRef<string | null>(null);
  const lastTrickKey = room.lastTrick
    ? `${room.lastTrick.number}|${room.lastTrick.winnerId ?? ""}|${room.lastTrick.tied ? 1 : 0}|${room.lastTrick.plays.map((p) => p.card.id).join(",")}`
    : "";
  useEffect(() => {
    if (seenTrickKey.current === null) {
      seenTrickKey.current = lastTrickKey;
      return;
    }
    if (!lastTrickKey || lastTrickKey === seenTrickKey.current) return;
    seenTrickKey.current = lastTrickKey;
    const lt = room.lastTrick;
    if (!lt || reducedMotion()) return;
    const tableRect = tableRef.current?.getBoundingClientRect();
    const targetEl = lt.winnerId
      ? rootRef.current?.querySelector<HTMLElement>(`[data-seat="${lt.winnerId}"]`)
      : rootRef.current?.querySelector<HTMLElement>("[data-pot]");
    const tRect = targetEl?.getBoundingClientRect();
    const to = tRect
      ? { x: tRect.left + tRect.width / 2, y: tRect.top + tRect.height / 2 }
      : tableRect
        ? { x: tableRect.right - 44, y: tableRect.top + 52 }
        : { x: window.innerWidth / 2, y: 120 };
    const slotFallback = (i: number, total: number) => {
      if (!tableRect) return { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 72 };
      const w = total >= 5 ? 54 : total >= 4 ? 62 : 72;
      const rowW = total * w + (total - 1) * 8;
      return {
        x: tableRect.left + (tableRect.width - rowW) / 2 + i * (w + 8) + w / 2,
        y: tableRect.top + tableRect.height / 2 - 8,
        w,
      };
    };
    const cards: FlyCard[] = lt.plays.map((play, i) => {
      const from = trickRects.current.get(play.card.id) ?? slotFallback(i, lt.plays.length);
      return {
        key: play.card.id,
        card: play.card,
        fromX: from.x,
        fromY: from.y,
        fromW: from.w,
        toX: to.x,
        toY: to.y,
        delay: i * 45,
        tilt: (i % 2 === 0 ? -1 : 1) * (6 + i * 2),
      };
    });
    // Cartas do pote acumulado voam junto, como versos saindo da pilha do pote.
    const extra = Math.max(0, (lt.potCardCount ?? lt.potCards) - lt.plays.length);
    for (let i = 0; i < Math.min(extra, 8); i++) {
      cards.push({
        key: `pot-${i}`,
        card: null,
        fromX: tableRect ? tableRect.right - 44 : to.x,
        fromY: tableRect ? tableRect.top + 52 : to.y,
        fromW: 48,
        toX: to.x,
        toY: to.y,
        delay: lt.plays.length * 45 + i * 35,
        tilt: (i % 2 === 0 ? 1 : -1) * 9,
      });
    }
    setTrickFly({
      cards,
      label: lt.winnerId
        ? {
            x: to.x,
            y: to.y - 6,
            text: lt.collected
              ? lt.toHandCount > 0
                ? `${lt.toHandCount} pra mão · sem ponto`
                : "saiu de jogo · sem ponto"
              : `+${lt.potCards} pts`,
          }
        : null,
      winnerId: lt.winnerId,
    });
    setFlyActive(false);
    // Empate voa pro pote com o som do empate; vaza ganha, o recolhida.
    if (lt.tied) sfx.tie();
    else sfx.collect();
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setFlyActive(true)));
    const t = window.setTimeout(() => {
      setTrickFly(null);
      setFlyActive(false);
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastTrickKey]);

  // Fim de partida espera a última vaza chegar no vencedor antes do placar.
  const [finishedShown, setFinishedShown] = useState(false);
  useEffect(() => {
    if (room.status !== "finished") {
      setFinishedShown(false);
      return;
    }
    const t = window.setTimeout(() => setFinishedShown(true), reducedMotion() ? 0 : 780);
    return () => window.clearTimeout(t);
  }, [room.status]);

  // Distribuição animada: no começo da partida (e da revanche) as cartas
  // saem do baralho uma a uma até cada jogador, em rodadas a partir de
  // quem abre. Não trava o jogo: é só o voo dos versos por cima da mesa.
  const dealKey =
    room.status === "playing" &&
    room.trickNumber === 1 &&
    room.trick.length === 0 &&
    !room.lastTrick &&
    room.players.every((pl) => pl.pile === 0)
      ? `${room.code}|${room.leaderId ?? ""}|${room.you.hand.map((c) => c.id).join(",")}|${room.players
          .map((pl) => pl.handCount)
          .join("-")}`
      : "";
  const [dealFly, setDealFly] = useState<{
    cards: { key: string; toX: number; toY: number; delay: number; tilt: number }[];
    fromX: number;
    fromY: number;
  } | null>(null);
  const [dealActive, setDealActive] = useState(false);
  const seenDealKey = useRef("");
  const dealTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (dealTimer.current) window.clearTimeout(dealTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!dealKey || dealKey === seenDealKey.current) return;
    seenDealKey.current = dealKey;
    if (reducedMotion()) return;
    const tableRect = tableRef.current?.getBoundingClientRect();
    if (!tableRect) return;
    const active = room.players.filter((pl) => !pl.spectating && pl.handCount > 0);
    if (active.length === 0) return;
    const leaderIdx = Math.max(0, active.findIndex((pl) => pl.id === room.leaderId));
    const order = active
      .map((_, i) => active[(leaderIdx + i) % active.length])
      .filter((pl): pl is Player => !!pl);
    const rounds = Math.max(...active.map((pl) => pl.handCount));
    const cards: { key: string; toX: number; toY: number; delay: number; tilt: number }[] = [];
    let idx = 0;
    for (let r = 0; r < rounds; r++) {
      for (const pl of order) {
        if (r >= pl.handCount) continue;
        const seat = rootRef.current
          ?.querySelector<HTMLElement>(`[data-seat="${pl.id}"]`)
          ?.getBoundingClientRect();
        cards.push({
          key: `${pl.id}-${r}`,
          toX: seat ? seat.left + seat.width / 2 : window.innerWidth / 2,
          toY: seat ? seat.top + seat.height / 2 : window.innerHeight - 140,
          delay: idx * 60,
          tilt: ((idx % 3) - 1) * 7,
        });
        idx += 1;
      }
    }
    setDealFly({ cards, fromX: tableRect.left + 44, fromY: tableRect.top + 56 });
    setDealActive(false);
    // Distribuindo: um som por carta, no ritmo do voo de cada uma.
    sfx.deal(cards.length);
    requestAnimationFrame(() => requestAnimationFrame(() => setDealActive(true)));
    if (dealTimer.current) window.clearTimeout(dealTimer.current);
    dealTimer.current = window.setTimeout(() => setDealFly(null), cards.length * 60 + 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealKey]);

  // Adversários em volta da mesa em telas largas (PC/TV), como mesa real:
  // você embaixo, os outros ao redor no sentido da vez. No celular, a
  // fileira de chips de sempre.
  const seatPosByCount: Record<number, string[]> = {
    1: ["lg:left-1/2 lg:top-0 lg:-translate-x-1/2"],
    2: [
      "lg:left-[24%] lg:top-0 lg:-translate-x-1/2",
      "lg:left-[76%] lg:top-0 lg:-translate-x-1/2",
    ],
    3: [
      "lg:left-0 lg:top-1/2 lg:-translate-y-1/2",
      "lg:left-1/2 lg:top-0 lg:-translate-x-1/2",
      "lg:right-0 lg:top-1/2 lg:-translate-y-1/2",
    ],
    4: [
      "lg:left-0 lg:top-1/2 lg:-translate-y-1/2",
      "lg:left-[24%] lg:top-0 lg:-translate-x-1/2",
      "lg:left-[76%] lg:top-0 lg:-translate-x-1/2",
      "lg:right-0 lg:top-1/2 lg:-translate-y-1/2",
    ],
    5: [
      "lg:left-0 lg:top-1/2 lg:-translate-y-1/2",
      "lg:left-[24%] lg:top-0 lg:-translate-x-1/2",
      "lg:left-1/2 lg:top-0 lg:-translate-x-1/2",
      "lg:left-[76%] lg:top-0 lg:-translate-x-1/2",
      "lg:right-0 lg:top-1/2 lg:-translate-y-1/2",
    ],
  };
  const seatPos = seatPosByCount[opponents.length] ?? seatPosByCount[5] ?? [];
  // Placar do cantinho: sempre visível, ordenado pelos pontos da partida.
  const scoreRanked = room.players
    .filter((pl) => !pl.spectating)
    .sort((a, b) => b.pile - a.pile || b.champPoints - a.champPoints);

  // Arraste da mão: mesa destaca como alvo enquanto a carta está no ar.
  const [dragState, setDragState] = useState<{ active: boolean; over: boolean }>({ active: false, over: false });
  const onHandDragChange = useCallback((active: boolean, over: boolean) => {
    setDragState((prev) => (prev.active === active && prev.over === over ? prev : { active, over }));
  }, []);

  /* ---- Carta dos outros voando até a mesa ----
     Quando um adversário (humano ou robô) joga — inclusive compra
     forçada e coringa — a carta sai do lugar dele (chip do jogador),
     vira no ar e pousa no lugar dela na vaza. Rápida (380ms) pra não
     atrasar o ritmo; a carta real fica escondida até o pouso. */
  interface OppFly {
    key: string;
    card: CardData;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    w: number;
    delay: number;
    tilt: number;
  }
  const [oppFly, setOppFly] = useState<OppFly[]>([]);
  const [oppFlyActive, setOppFlyActive] = useState(false);
  const seenPlayIds = useRef<Set<string> | null>(null);
  const oppFlyTimers = useRef<number[]>([]);
  useEffect(() => () => oppFlyTimers.current.forEach((t) => window.clearTimeout(t)), []);
  const trickIdsKey = room.trick.map((t) => t.card.id).join(",");
  useLayoutEffect(() => {
    const currentIds = new Set(room.trick.map((t) => t.card.id));
    if (seenPlayIds.current === null) {
      seenPlayIds.current = currentIds;
      return;
    }
    const fresh = room.trick.filter(
      (t) => !seenPlayIds.current?.has(t.card.id) && t.playerId !== room.you.playerId,
    );
    seenPlayIds.current = currentIds;
    if (fresh.length === 0 || room.status !== "playing") return;
    if (reducedMotion()) {
      fresh.forEach((_, i) => sfx.flip(i * 0.07));
      return;
    }
    const flies: OppFly[] = [];
    fresh.forEach((play, i) => {
      const seat = rootRef.current
        ?.querySelector<HTMLElement>(`[data-seat="${play.playerId}"]`)
        ?.getBoundingClientRect();
      const target = trickCardEls.current.get(play.card.id)?.getBoundingClientRect();
      if (!seat || !target || target.width === 0) return;
      flies.push({
        key: play.card.id,
        card: play.card,
        fromX: seat.left + seat.width / 2,
        fromY: seat.top + seat.height / 2,
        toX: target.left + target.width / 2,
        toY: target.top + target.height / 2,
        w: target.width,
        delay: i * 70,
        tilt: i % 2 === 0 ? -7 : 7,
      });
    });
    if (flies.length === 0) {
      fresh.forEach((_, i) => sfx.flip(i * 0.07));
      return;
    }
    setOppFly((prev) => [...prev.filter((f) => !flies.some((n) => n.key === f.key)), ...flies]);
    setOppFlyActive(false);
    // Pouso sincronizado: o voo dura 420ms; o som chega com a carta.
    flies.forEach((f) => sfx.flip(0.34 + f.delay / 1000));
    requestAnimationFrame(() => requestAnimationFrame(() => setOppFlyActive(true)));
    const t = window.setTimeout(() => {
      setOppFly((prev) => prev.filter((f) => !flies.some((n) => n.key === f.key)));
    }, 500 + flies.length * 70);
    oppFlyTimers.current.push(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trickIdsKey]);
  const flyingIds = new Set(oppFly.map((f) => f.key));

  return (
    <div ref={rootRef} className="anim-screen-in relative z-[1] mx-auto flex h-full min-h-0 w-full min-w-0 max-w-5xl flex-col px-1.5 pb-safe min-[420px]:px-2 sm:px-4 lg:max-w-6xl lg:px-6 xl:max-w-[88rem]">
      {/* topo */}
      <header className="flex min-w-0 items-center gap-[3px] pb-1 pt-2.5 min-[420px]:gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={() => void shareRoom(room.code, props.showToast)}
          aria-label={`Compartilhar sala ${room.code}`}
          title="Compartilhar sala"
          className="comic-chip font-display flex h-8 shrink-0 items-center gap-1 rounded-full px-1.5 text-xs min-[420px]:h-9 min-[420px]:gap-1.5 min-[420px]:px-2.5 min-[420px]:text-sm min-[420px]:tracking-widest sm:px-3"
        >
          {room.code}
          <Icon name="share" size={15} />
        </button>
        {/* nome do modo sempre inteiro (ex.: "Coringa Maluco"), sem truncar */}
        <span className="comic-chip flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-1.5 text-[10px] font-black min-[420px]:h-9 min-[420px]:px-2.5 min-[420px]:text-xs sm:px-3">
          {modeMeta(room.mode).short}
          {room.mode === "campeonato" && (
            <>
              {" · "}
              <span className="hidden min-[420px]:inline">partida </span>
              {Math.min(room.champMatchesDone + (room.status === "playing" ? 1 : 0), room.championshipMatches)}/{room.championshipMatches}
            </>
          )}
          <span className="hidden md:inline"> · Vaza {Math.max(1, room.trickNumber)}</span>
          <span className="hidden lg:inline"> · {room.decks} {room.decks === 1 ? "baralho" : "baralhos"}</span>
        </span>
        <span className="min-w-0 flex-1" />
        {/* tudo de configuração reunido na engrenagem: placar, estilo,
            som, fonte, contraste, modo noturno, ajuda, compartilhar e sair */}
        <IconBtn label="Configurações" onClick={props.onSettings}>
          <Icon name="gear" size={22} />
        </IconBtn>
      </header>

      {/* jogadores: uma fileira só de bolinhas (letra + cor escolhida e
          selo com as cartas na mão de cada um; quem lidera aparece no
          placar, na cor dele) — o nome inteiro saiu da mesa pra sobrar
          tela pra vaza e pra mão. No PC/TV, em volta da mesa. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="relative z-20 flex items-center justify-center gap-1.5 px-2 pb-3.5 pt-3 min-[420px]:gap-2.5 sm:gap-3 lg:pointer-events-none lg:absolute lg:inset-0 lg:z-30 lg:block lg:p-0">
        {opponents.map((p, i) => (
          <div key={p.id} className={`shrink-0 lg:absolute ${seatPos[i] ?? ""}`}>
            <SeatBall
              player={p}
              isMe={false}
              isTurn={room.turnId === p.id && room.status === "playing"}
              passed={room.passedIds.includes(p.id)}
              teamMode={room.mode === "duplas"}
              isLeader={isLeaderPlayer(p)}
              remainingS={room.turnId === p.id ? remainingS : null}
              remainingMs={room.turnId === p.id ? remainingMs : null}
              turnMs={room.turnMs}
              deadlineKey={room.turnId === p.id ? `${p.id}:${room.turnDeadlineAt ?? 0}` : ""}
              urgent={room.turnId === p.id && urgent}
              receiving={trickFly?.winnerId === p.id}
            />
          </div>
        ))}
        {me && (
          <div className="shrink-0 lg:absolute lg:bottom-0 lg:left-1/2 lg:-translate-x-1/2">
            <SeatBall
              player={me}
              isMe
              isTurn={room.turnId === me.id && room.status === "playing"}
              passed={room.passedIds.includes(me.id)}
              teamMode={room.mode === "duplas"}
              isLeader={isLeaderPlayer(me)}
              remainingS={room.turnId === me.id ? remainingS : null}
              remainingMs={room.turnId === me.id ? remainingMs : null}
              turnMs={room.turnMs}
              deadlineKey={room.turnId === me.id ? `${me.id}:${room.turnDeadlineAt ?? 0}` : ""}
              urgent={room.turnId === me.id && urgent}
              receiving={trickFly?.winnerId === me.id}
            />
          </div>
        )}
      </div>

      {/* mesa */}
      <div
        ref={tableRef}
        className="table-felt relative mx-1 min-h-0 flex-1 overflow-hidden rounded-[1.6rem] lg:mx-24 lg:mb-12 lg:mt-14 xl:mx-32"
        style={{
          minHeight: 150,
          boxShadow: dragState.active
            ? dragState.over
              ? "0 0 0 4px var(--accent), 3px 3px 0 rgba(10,10,10,0.8), inset 0 0 0 3px var(--accent)"
              : "0 0 0 3px rgba(255,255,255,0.65), 3px 3px 0 rgba(10,10,10,0.8), inset 0 0 0 2px rgba(255,255,255,0.3)"
            : undefined,
          transition: "box-shadow 0.15s ease",
        }}
      >
        {/* tom do líder: a mesa ganha um tom sutil da cor de quem lidera */}
        <div
          key={soleLeader?.id ?? "sem-lider"}
          aria-hidden
          className="anim-tint-in pointer-events-none absolute inset-0"
          style={{
            background: soleLeader
              ? `radial-gradient(ellipse 90% 65% at 50% 0%, ${avatarColor(soleLeader)}59 0%, transparent 70%)`
              : "transparent",
          }}
        />
        {dragState.active && (
          <span
            role="status"
            className="anim-drop-hint font-display absolute left-1/2 top-2.5 z-20 whitespace-nowrap rounded-full px-3.5 py-1 text-sm uppercase tracking-wide"
            style={{
              background: dragState.over ? "var(--accent)" : "#ffffff",
              color: dragState.over ? "var(--accent-ink)" : "#141414",
              border: "2.5px solid var(--ink-line)",
              boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
            }}
          >
            {dragState.over ? "Solte para jogar!" : "Arraste até a mesa"}
          </span>
        )}
        {room.status === "playing" && bigPot && !finalTrick && !dragState.active && (
          <span
            role="alert"
            aria-label={`Pote grande: ${potCount} cartas em jogo no empate acumulado. Quem levar a próxima vaza fica com tudo.`}
            className="anim-pot-alert font-display absolute left-1/2 top-2.5 z-20 w-[92%] max-w-[420px] truncate whitespace-nowrap rounded-full px-3.5 py-1 text-center text-sm uppercase tracking-wide"
            style={{
              background: "var(--accent2)",
              color: "#ffffff",
              border: "2.5px solid var(--ink-line)",
              boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
              transform: "translateX(-50%)",
            }}
          >
            Pote grande · {potCount} cartas em jogo!
          </span>
        )}
        {finalTrick && zeroedPlayer && !dragState.active && (
          <span
            role="alert"
            aria-label={`Última vaza: ${zeroedPlayer.id === room.you.playerId ? "você zerou" : `${zeroedPlayer.name} zerou`} a mão. Quem ainda deve carta joga, a vaza é resolvida e a partida encerra.`}
            className="anim-pot-alert font-display absolute left-1/2 top-2.5 z-20 w-[92%] max-w-[420px] truncate whitespace-nowrap rounded-full px-3.5 py-1 text-center text-[13px] uppercase tracking-wide sm:text-sm"
            style={{
              background: "var(--accent)",
              color: "var(--accent-ink)",
              border: "2.5px solid var(--ink-line)",
              boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
              transform: "translateX(-50%)",
            }}
          >
            Última vaza · {zeroedPlayer.id === room.you.playerId ? "você" : zeroedPlayer.name} zerou a mão!
          </span>
        )}
        {room.status === "playing" && pendingCollector && !finalTrick && !bigPot && !dragState.active && (
          <span
            role="status"
            aria-label={`${pendingCollector.id === room.you.playerId ? "Você passou" : `${pendingCollector.name} passou`} sem o naipe e o baralho acabou. A vaza continua: se ninguém mais tiver ${room.ledSuit ? SUIT_NAME[room.ledSuit] : "o naipe"}, ${pendingCollector.id === room.you.playerId ? "você recolhe" : `${pendingCollector.name} recolhe`} as cartas pra mão, sem ponto.`}
            className="font-display absolute left-1/2 top-2.5 z-20 w-[92%] max-w-[420px] truncate whitespace-nowrap rounded-full px-3.5 py-1 text-center text-[13px] uppercase tracking-wide sm:text-sm"
            style={{
              background: "#ffffff",
              color: "#141414",
              border: "2.5px solid var(--ink-line)",
              boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
              transform: "translateX(-50%)",
            }}
          >
            Sem o naipe: {pendingCollector.id === room.you.playerId ? "você" : pendingCollector.name} recolhe se ninguém tiver {room.ledSuit ? SUIT_GLYPH[room.ledSuit] : ""}
          </span>
        )}
        {/* baralho de compra */}
        <div className="absolute left-3 top-3 flex flex-col items-center gap-1.5 sm:left-5 sm:top-5 lg:origin-top-left lg:scale-110">
          <button
            type="button"
            data-sfx="none"
            onClick={() => myTurn && room.you.canDraw && props.onDraw()}
            disabled={!myTurn || !room.you.canDraw || props.drawing}
            aria-label={room.you.canDraw && myTurn ? `Comprar até achar o naipe (${room.deckCount} cartas no baralho)` : `Baralho com ${room.deckCount} cartas`}
            style={{
              position: "relative",
              width: 48,
              background: "transparent",
              border: "none",
              padding: 0,
              borderRadius: 8,
              display: "block",
              lineHeight: 0,
              boxShadow: myTurn && room.you.canDraw ? "0 0 0 3px var(--accent)" : undefined,
            }}
          >
            {room.deckCount > 0 ? (
              <SizedCard width={48}>
                <CardBack />
              </SizedCard>
            ) : (
              <div
                className="flex items-center justify-center rounded-xl text-xs font-black"
                style={{ width: 48, aspectRatio: "5/7", border: "2.5px dashed var(--felt-ink)", color: "var(--felt-ink)", opacity: 0.75 }}
              >
                fim
              </div>
            )}
          </button>
          <span className="comic-chip rounded-full px-2 py-0.5 text-xs font-black">{room.deckCount}</span>
        </div>

        {/* naipe gigante no centro da mesa: gira ao trocar de vaza/naipe */}
        {suitFx.prevGlyph && (
          <span
            key={`out-${suitFx.prevKey}`}
            aria-hidden
            className="anim-suit-out suit-glyph font-display pointer-events-none absolute left-1/2 top-1/2 z-0 select-none leading-none"
            style={{
              fontSize: "clamp(205px, 55vmin, 410px)",
              color: "var(--deck-bolt)",
              opacity: 0.34,
              textShadow: "4px 4px 0 rgba(20,20,20,0.55)",
              transform: "translate(-50%, -50%)",
            }}
          >
            {suitFx.prevGlyph}
          </span>
        )}
        {suitFx.glyph && (
          <span
            key={`in-${suitFx.key}`}
            aria-hidden
            className="anim-suit-in suit-glyph font-display pointer-events-none absolute left-1/2 top-1/2 z-0 select-none leading-none"
            style={{
              fontSize: "clamp(205px, 55vmin, 410px)",
              color: "var(--deck-bolt)",
              opacity: 0.34,
              textShadow: "4px 4px 0 rgba(20,20,20,0.55)",
              transform: "translate(-50%, -50%)",
            }}
          >
            {suitFx.glyph}
          </span>
        )}
        {/* cartas da vaza */}
        <div className="absolute inset-0 z-[5] flex items-center justify-center px-12 pb-4 pt-4 min-[420px]:px-14">
          {room.trick.length === 0 ? (
            <div className="flex flex-col items-center text-center">
              {/* Sem moeda no centro: o líder aparece no placar, na cor dele. */}
              <span className="comic-chip font-display rounded-full px-3 py-1 text-sm">
                {room.status === "finished"
                  ? "Fim da partida"
                  : potCount > 0
                    ? `Empate! Pote com ${potCount} cartas`
                    : "Nova vaza"}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-center gap-2 sm:gap-3 lg:scale-125">
              {room.trick.map((play) => {
                const p = room.players.find((x) => x.id === play.playerId);
                const winning = topIds.has(play.card.id);
                const w = room.trick.length >= 5 ? 54 : room.trick.length >= 4 ? 62 : 72;
                return (
                  <figure
                    key={play.card.id}
                    className="anim-card-in flex flex-col items-center gap-1"
                    style={{ width: w, visibility: flyingIds.has(play.card.id) ? "hidden" : undefined }}
                  >
                    <div
                      ref={(el) => {
                        if (el) trickCardEls.current.set(play.card.id, el);
                        else trickCardEls.current.delete(play.card.id);
                      }}
                      className={winning ? "anim-winning" : undefined}
                      style={{
                        width: w,
                        borderRadius: Math.round(w * 0.09),
                        lineHeight: 0,
                      }}
                    >
                      <SizedCard width={w}>
                        <CardFace card={play.card} />
                      </SizedCard>
                    </div>
                    <figcaption
                      className="flex items-center justify-center gap-1"
                      title={p?.id === room.you.playerId ? "Você" : p?.name}
                      aria-label={`${p?.id === room.you.playerId ? "Você" : p?.name ?? "Jogador"}${winning ? (tiedTop ? ", empatado na maior carta" : ", maior carta da vaza") : ""}`}
                    >
                      {p && (
                        <span
                          className="rounded-full"
                          style={
                            winning
                              ? { boxShadow: "0 0 0 2.5px var(--accent), 0 0 0 4px var(--ink-line)" }
                              : undefined
                          }
                        >
                          <Avatar player={p} size={22} />
                        </span>
                      )}
                      {winning && (
                        <span
                          aria-hidden
                          className="font-display rounded-full px-1.5 py-0.5 text-[10px] leading-none"
                          style={{
                            background: "var(--accent)",
                            color: "var(--accent-ink)",
                            border: "2px solid var(--ink-line)",
                          }}
                        >
                          {tiedTop ? "=" : "1º"}
                        </span>
                      )}
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          )}
        </div>

        {/* pote acumulado do empate: pilha de cartas + quantas estão em jogo */}
        {room.status === "playing" && potCount > 0 && (
          <div
            data-pot=""
            role="status"
            aria-label={`Pote acumulado do empate: ${potCount} cartas em jogo. Quem levar ${finalTrick ? "esta última vaza" : "a próxima vaza"} fica com todas.`}
            className="absolute right-3 top-3 z-10 flex flex-col items-center gap-1.5 sm:right-5 sm:top-5"
          >
            <div style={{ position: "relative", width: 48, lineHeight: 0 }}>
              <div aria-hidden style={{ position: "absolute", inset: 0, transform: "rotate(-7deg) translate(-3px, 2px)", opacity: 0.75 }}>
                <SizedCard width={48}>
                  <CardBack />
                </SizedCard>
              </div>
              <div style={{ position: "relative", transform: "rotate(4deg)" }}>
                <SizedCard width={48}>
                  <CardBack />
                </SizedCard>
              </div>
            </div>
            <span
              className="comic-chip whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-black"
              style={{ background: "var(--accent2)", color: "#ffffff" }}
            >
              Pote · {potCount}
            </span>
          </div>
        )}

        {/* placar sempre visível no cantinho, sem abrir nada: painel
            sólido de quadrinhos (branco, tinta grossa, sombra dura —
            igual ao do site ao vivo, sem liquid glass) em duas colunas
            baixinhas, com o nome inteiro de cada jogador. Ordem pelos
            pontos (desce a 1ª coluna, depois a 2ª). Quem está em 1º
            lugar fica com a linha inteira na cor dele (a mesma da
            bolinha) — é aqui que o líder aparece, sem moeda na
            bolinha atrapalhando. Quem está só na vez ganha um amarelo
            clarinho, pra não confundir com o 1º lugar. */}
        <div
          aria-label={`Placar: ${scoreRanked
            .map(
              (p) =>
                `${p.id === room.you.playerId ? "Você" : p.name} ${p.pile} pontos${
                  room.mode === "campeonato"
                    ? room.champWinMode === "rounds"
                      ? `, ${p.champWins} rounds no campeonato`
                      : `, ${p.champPoints + (room.status === "finished" ? 0 : p.pile)} na somatória do campeonato`
                    : ""
                }`,
            )
            .join(", ")}`}
          className="comic-panel absolute bottom-2 left-2 z-10 w-[min(208px,57%)] px-2.5 py-1.5 sm:w-[232px]"
        >
          <div className="font-display text-[9px] uppercase leading-[1.5] tracking-widest opacity-70">
            Placar
          </div>
          <ol
            className="grid grid-flow-col grid-cols-2 gap-x-2.5"
            style={{ gridTemplateRows: `repeat(${Math.max(1, Math.ceil(scoreRanked.length / 2))}, minmax(0, auto))` }}
          >
            {scoreRanked.map((p) => {
              const leader = isLeaderPlayer(p);
              const onTurn = room.turnId === p.id && room.status === "playing";
              const meta = colorMeta(p.color);
              return (
              <li
                key={p.id}
                title={`${p.id === room.you.playerId ? "Você" : p.name}${room.mode === "duplas" && p.team !== null ? ` · dupla ${p.team === 0 ? "A" : "B"}` : ""}${leader ? " · líder nos pontos" : ""}`}
                className="flex min-w-0 items-center gap-1 rounded-md px-1 text-[11px] font-black leading-[19px]"
                style={
                  leader
                    ? {
                        // 1º lugar na cor do jogador, com a tinta que
                        // combina com ela; se também está na vez, a
                        // moldura de tinta engrossa um fio.
                        background: meta.hex,
                        color: meta.ink,
                        boxShadow: `inset 0 0 0 ${onTurn ? 2 : 1.5}px var(--ink-line)`,
                      }
                    : onTurn
                      ? {
                          background: "color-mix(in srgb, var(--accent) 42%, transparent)",
                          boxShadow: "inset 0 0 0 1.5px var(--ink-line)",
                        }
                      : undefined
                }
              >
                <span
                  aria-hidden
                  className="block h-[9px] w-[9px] shrink-0 rounded-full"
                  style={{
                    // Na linha do líder o fundo já é a cor dele: a
                    // bolinha vira a tinta pra continuar aparecendo.
                    background: leader ? meta.ink : meta.hex,
                    border: "1.5px solid var(--ink-line)",
                  }}
                />
                <span className="min-w-0 flex-1 truncate">
                  {p.id === room.you.playerId ? "Você" : p.name}
                  {room.mode === "duplas" && p.team !== null && (
                    <span aria-hidden className="opacity-60"> {p.team === 0 ? "A" : "B"}</span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums">
                  {p.pile}
                  {room.mode === "campeonato" && (
                    <span className="opacity-60">
                      {" "}
                      {room.champWinMode === "rounds"
                        ? `(${p.champWins} ${p.champWins === 1 ? "round" : "rounds"})`
                        : `(${p.champPoints + (room.status === "finished" ? 0 : p.pile)})`}
                    </span>
                  )}
                </span>
              </li>
              );
            })}
          </ol>
        </div>

      </div>
      </div>

      {/* ações da vez numa linha só; os pontos ficam no placar da mesa,
          sem repetir o mesmo número em outro lugar. A altura mínima
          reserva o lugar do selo da última vaza (abaixo) pra mesa não
          encolher quando ele aparece depois da primeira vaza. */}
      <div
        className="flex w-full flex-wrap items-center justify-center gap-2 px-1 pt-2 text-center"
        style={room.status === "playing" ? { minHeight: 36 } : undefined}
      >
        {/* última vaza: quem ganhou e quantos pontos levou — EMBAIXO da
            mesa, fora da box, alinhado à direita dela, pra nunca cobrir
            a tabela do placar (que fica no canto de dentro). */}
        {room.status === "playing" && room.lastTrick && (room.lastTrick.tied || lastTrickWinnerAny) && (
          <div className="flex basis-full justify-end px-0 lg:px-24 xl:px-32">
            <span
              key={`${room.lastTrick.number}|${room.lastTrick.winnerId ?? ""}|${room.lastTrick.tied ? 1 : 0}`}
              role="status"
              aria-label={
                room.lastTrick.tied
                  ? `Vaza anterior empatou na maior carta: pote acumulado com ${room.lastTrick.potCards} cartas em jogo`
                  : room.lastTrick.collected
                    ? `Vaza anterior: ${lastTrickWinnerAny?.id === room.you.playerId ? "você recolheu" : `${lastTrickWinnerAny?.name} recolheu`}${room.lastTrick.toHandCount > 0 ? ` ${room.lastTrick.toHandCount} pra mão` : " e a carta saiu de jogo"}, sem ponto`
                    : `Vaza anterior: ${lastTrickWinnerAny?.id === room.you.playerId ? "você" : lastTrickWinnerAny?.name} ganhou e somou ${room.lastTrick.potCards} pontos`
              }
              className="anim-pop-in comic-chip inline-flex max-w-full items-center gap-1.5 truncate rounded-full py-1 pl-1.5 pr-2.5 text-xs font-black leading-tight"
            >
              <CoinMark size={16} />
              {!room.lastTrick.tied && lastTrickWinnerAny && (
                <span
                  aria-hidden
                  className="h-[9px] w-[9px] shrink-0 rounded-full"
                  style={{ background: avatarColor(lastTrickWinnerAny), border: "1.5px solid var(--ink-line)" }}
                />
              )}
              <span className="truncate">
                {room.lastTrick.tied
                  ? `Empate · pote de ${room.lastTrick.potCards}`
                  : room.lastTrick.collected
                    ? `${lastTrickWinnerAny?.id === room.you.playerId ? "Você" : lastTrickWinnerAny?.name} recolheu${room.lastTrick.toHandCount > 0 ? ` ${room.lastTrick.toHandCount}` : ""} · sem ponto`
                    : `${lastTrickWinnerAny?.id === room.you.playerId ? "Você" : lastTrickWinnerAny?.name} +${room.lastTrick.potCards} pts`}
              </span>
            </span>
          </div>
        )}
        {room.mode === "duplas" && myTeamTotal !== null && (
          <span className="comic-chip inline-flex basis-full items-center justify-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold sm:basis-auto">
            <strong>Dupla {me && me.team === 0 ? "A" : "B"} · {myTeamTotal} pontos</strong>
          </span>
        )}
        {room.status === "playing" && potCount > 0 && (
          <span
            role="status"
            aria-label={`Pote acumulado: ${potCount} cartas em jogo, além das cartas da vaza atual`}
            className="comic-chip basis-full whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-black sm:basis-auto"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            Pote: {potCount} cartas{room.mode === "coringa-maluco" ? ` · ${room.potPoints} pontos` : ""} em jogo
          </span>
        )}
        {myTurn && room.you.canDraw && (
          <button
            type="button"
            data-sfx="none"
            onClick={props.onDraw}
            disabled={props.drawing}
            className="comic-btn font-display min-h-[54px] max-w-md flex-[1_1_200px] whitespace-nowrap rounded-xl px-3 py-3 text-center text-[clamp(13px,4vw,18px)] uppercase leading-tight tracking-wide disabled:opacity-50"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            Comprar até achar · {room.deckCount}
          </button>
        )}
        {myTurn && room.you.canCollect && (
          <button
            type="button"
            data-sfx="none"
            onClick={props.onCollect}
            aria-label={
              collectNow
                ? `Recolher as cartas da mesa${potCount > 0 ? " e o pote acumulado" : ""} pra sua mão agora, sem ponto, mesmo sem a rodada ter passado por todos — e abrir outra vaza pra todos jogarem.`
                : owingAfterMe > 0
                  ? `Passar a vez sem o naipe: a vaza continua até todos jogarem. Se alguém depois tiver ${room.ledSuit ? SUIT_NAME[room.ledSuit] : "o naipe"}, a maior carta fica com a vaza; se ninguém mais tiver, você recolhe as cartas${potCount > 0 ? " e o pote acumulado" : ""} pra sua mão, sem ponto.`
                  : `Recolher a vaza${potCount > 0 ? " e o pote acumulado" : ""} pra sua mão, sem ponto${finalTrick ? ", encerrando a partida" : ", abrindo outra"}`
            }
            className="comic-btn font-display min-h-[54px] max-w-md flex-[1_1_200px] whitespace-nowrap rounded-xl px-3 py-3 text-center text-[clamp(12px,3.6vw,18px)] uppercase leading-tight tracking-wide"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            {!collectNow && owingAfterMe > 0 ? (
              <>Sem o naipe · passar a vez</>
            ) : (
              <>Recolher vaza pra mão</>
            )}
          </button>
        )}
        {myTurn && playableJoker && (
          <button
            type="button"
            data-sfx="none"
            onClick={() => props.onPlay(playableJoker.id)}
            aria-label="Usar o coringa agora"
            className="comic-btn font-display min-h-[54px] max-w-md flex-[1_1_200px] whitespace-nowrap rounded-xl px-3 py-3 text-center text-[clamp(12px,3.6vw,18px)] uppercase leading-tight tracking-wide"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            Usar coringa
          </button>
        )}
      </div>

      {/* mão com scrub + arraste: passar o dedo eleva, arrastar pra mesa joga */}
      <Hand
        spectating={room.you.spectating}
        hand={hand}
        myTurn={myTurn}
        playableIds={room.you.playableIds}
        forcedCardId={room.you.forcedCardId}
        lastDrawnId={props.lastDrawnId}
        dealing={!!dealFly}
        playing={room.status === "playing"}
        onPlay={props.onPlay}
        tableRef={tableRef}
        trickCount={room.trick.length}
        onDragChange={onHandDragChange}
      />

      {room.status === "finished" && finishedShown && (
        <FinishedPanel
          room={room}
          onRematch={props.onRematch}
          onPickNextMode={props.onPickNextMode}
          onConfigureChamp={props.onConfigureChamp}
          onConfigureDecks={props.onConfigureDecks}
          onLeave={props.onLeave}
          busy={props.finishedBusy}
        />
      )}

      {/* cartas dos outros voando do lugar deles até a mesa, virando no ar */}
      {oppFly.length > 0 && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[63]" style={{ perspective: 750 }}>
          {oppFly.map((f) => (
            <div
              key={f.key}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: f.w,
                lineHeight: 0,
                transformStyle: "preserve-3d",
                borderRadius: Math.round(f.w * 0.09),
                boxShadow: "0 10px 18px rgba(10,10,10,0.35)",
                willChange: "transform, opacity",
                transform: oppFlyActive
                  ? `translate3d(${f.toX - f.w / 2}px, ${f.toY - (f.w * 1.4) / 2}px, 0) rotate(0deg) rotateY(0deg) scale(1)`
                  : `translate3d(${f.fromX - f.w / 2}px, ${f.fromY - (f.w * 1.4) / 2}px, 0) rotate(${f.tilt}deg) rotateY(82deg) scale(0.55)`,
                opacity: oppFlyActive ? 1 : 0.9,
                transition: `transform 0.42s cubic-bezier(0.22, 1, 0.36, 1) ${f.delay}ms, opacity 0.2s ease ${f.delay}ms`,
              }}
            >
              <SizedCard width={f.w}>
                <CardFace card={f.card} />
              </SizedCard>
            </div>
          ))}
        </div>
      )}

      {/* cartas da vaza voando até o ganhador (ou pro pote, no empate) */}
      {trickFly && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[65]">
          {trickFly.cards.map((c) => (
            <div
              key={c.key}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: c.fromW,
                lineHeight: 0,
                borderRadius: Math.round(c.fromW * 0.09),
                boxShadow: "0 8px 16px rgba(10,10,10,0.32)",
                willChange: "transform, opacity",
                transform: flyActive
                  ? `translate3d(${c.toX - c.fromW / 2}px, ${c.toY - (c.fromW * 1.4) / 2}px, 0) rotate(${c.tilt}deg) scale(0.3)`
                  : `translate3d(${c.fromX - c.fromW / 2}px, ${c.fromY - (c.fromW * 1.4) / 2}px, 0) rotate(0deg) scale(1)`,
                opacity: flyActive ? 0.92 : 1,
                transition: `transform 0.6s cubic-bezier(0.3, 0.9, 0.3, 1) ${c.delay}ms, opacity 0.6s ease ${c.delay}ms`,
              }}
            >
              <SizedCard width={c.fromW}>{c.card ? <CardFace card={c.card} /> : <CardBack />}</SizedCard>
            </div>
          ))}
          {trickFly.label && (
            <span
              className="anim-pts-rise font-display absolute whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm"
              style={{
                left: trickFly.label.x,
                top: trickFly.label.y,
                background: "var(--accent)",
                color: "var(--accent-ink)",
                border: "2.5px solid var(--ink-line)",
                boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
              }}
            >
              {trickFly.label.text}
            </span>
          )}
        </div>
      )}

      {/* distribuição: versos saindo do baralho, um a um, até cada jogador */}
      {dealFly && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[64]">
          {dealFly.cards.map((c) => (
            <div
              key={c.key}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 42,
                lineHeight: 0,
                borderRadius: 4,
                boxShadow: "0 8px 14px rgba(10,10,10,0.3)",
                willChange: "transform, opacity",
                transform: dealActive
                  ? `translate3d(${c.toX - 21}px, ${c.toY - 29}px, 0) rotate(${c.tilt}deg) scale(0.82)`
                  : `translate3d(${dealFly.fromX - 21}px, ${dealFly.fromY - 29}px, 0) rotate(0deg) scale(1)`,
                opacity: dealActive ? 0.95 : 0,
                transition: `transform 0.48s cubic-bezier(0.22, 1, 0.36, 1) ${c.delay}ms, opacity 0.15s ease ${c.delay}ms`,
              }}
            >
              <SizedCard width={42}>
                <CardBack />
              </SizedCard>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Mão: scrub + arraste ----------------
   - Passar o dedo/mouse de lado (scrub) eleva e amplia a carta sob o dedo
     pra ver melhor; soltar não joga.
   - Arrastar pra cima/mesa (dedo ou mouse) pega a carta jogável: ela segue
     o dedo com leve inclinação, a mesa destaca como alvo e soltar na mesa
     joga com a carta voando até o lugar dela na vaza. Soltar fora devolve
     a carta pra mão.
   - Toque/clique curto continua jogando, com o mesmo voo até a mesa.
   A mão já chega organizada: agrupada por naipe, ordenada por valor,
   coringas no fim. Na sua vez, as jogáveis ficam acesas e o resto apaga. */

type HandCard = Room["you"]["hand"][number];

interface DragVisual {
  card: HandCard;
  x: number;
  y: number;
  w: number;
  tilt: number;
  over: boolean;
  phase: "drag" | "fly" | "return";
  tx: number;
  ty: number;
  tw: number;
}

const Hand = memo(function Hand(props: {
  spectating?: boolean;
  hand: HandCard[];
  myTurn: boolean;
  playableIds: string[];
  forcedCardId: string | null;
  lastDrawnId: string | null;
  /** Distribuição animada em andamento: a mão entra carta a carta. */
  dealing?: boolean;
  playing: boolean;
  onPlay: (id: string) => void;
  tableRef: React.RefObject<HTMLDivElement | null>;
  trickCount: number;
  onDragChange: (active: boolean, over: boolean) => void;
}) {
  const { hand } = props;
  const n = hand.length;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [wrapW, setWrapW] = useState(360);
  const [focus, setFocus] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragVisual | null>(null);
  const dragRef = useRef<DragVisual | null>(null);
  const gesture = useRef<{
    id: number;
    startX: number;
    startY: number;
    startIdx: number;
    startAt: number;
    type: string;
    mode: "pending" | "scrub" | "drag";
    cardId: string | null;
    origin: { x: number; y: number; w: number } | null;
    travel: number;
    lastX: number;
    lastY: number;
  } | null>(null);
  const timers = useRef<number[]>([]);

  const setDragBoth = (d: DragVisual | null) => {
    dragRef.current = d;
    setDrag(d);
    props.onDragChange(!!d && d.phase === "drag", !!d && d.phase === "drag" && d.over);
  };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWrapW(el.clientWidth || 360);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cartas novas na mão (compradas) entram virando: verso -> frente.
  const [flipping, setFlipping] = useState<Set<string>>(new Set());
  const prevIds = useRef<Set<string> | null>(null);
  const handKey = hand.map((c) => c.id).join(",");
  useEffect(() => {
    const ids = new Set(hand.map((c) => c.id));
    if (prevIds.current === null) {
      prevIds.current = ids;
      return;
    }
    const added = hand.filter((c) => !prevIds.current?.has(c.id)).map((c) => c.id);
    prevIds.current = ids;
    if (added.length > 0 && !reducedMotion()) {
      setFlipping(new Set(added));
      const t = window.setTimeout(() => setFlipping(new Set()), 1100);
      timers.current.push(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey]);

  // Mão mudou (jogou/comprou): nenhum destaque pendurado.
  useEffect(() => {
    setFocus(null);
    if (!dragRef.current || dragRef.current.phase !== "drag") gesture.current = null;
  }, [handKey]);

  const w = n <= 5 ? 82 : n <= 7 ? 74 : n <= 10 ? 64 : 54;
  const avail = Math.min(Math.max(wrapW - 76, 220), 620);
  const step = n > 1 ? Math.min(w * 0.72, (avail - w) / (n - 1)) : w;
  const totalW = n > 0 ? w + step * (n - 1) : 0;
  /* Leque meio circular de verdade, mesmo com 20+ cartas: o ângulo das
     pontas e a queda do arco crescem com a mão (em vez de achatar), o
     centro fica alto e as pontas descem numa curva. O espaço de baixo
     acompanha a queda pra ponta nunca cortar na legenda/borda. */
  const halfAngle = n <= 1 ? 0 : n < 8 ? ((n - 1) / 2) * Math.min(5, 26 / n) : Math.min(27, 13 + (n - 8) * 1.05);
  const arcDropMax = n <= 1 ? 0 : n < 8 ? ((n - 1) / 2) * 1.6 : Math.min(46, 18 + (n - 8) * 1.7);
  const playableLift = Math.max(8, 16 - Math.max(0, n - 10) * 0.8);

  const indexFromX = (clientX: number, clamp: boolean): number | null => {
    const el = wrapRef.current;
    if (!el || n === 0) return null;
    const rect = el.getBoundingClientRect();
    const left = (rect.width - totalW) / 2;
    const local = clientX - rect.left;
    if (!clamp && (local < left - 14 || local > left + totalW + 14)) return null;
    if (n === 1) return 0;
    const idx = Math.round((local - left - w / 2) / step);
    return Math.min(n - 1, Math.max(0, idx));
  };

  const isPlayable = (card: HandCard | undefined): card is HandCard =>
    !!card && props.myTurn && props.playableIds.includes(card.id);

  const cardOrigin = (cardId: string): { x: number; y: number; w: number } | null => {
    const el = wrapRef.current?.querySelector<HTMLElement>(`[data-hand-card="${cardId}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  };

  /** Lugar onde a carta vai pousar na vaza (próxima posição da fileira). */
  const trickSlot = (): { x: number; y: number; w: number } => {
    const rect = props.tableRef.current?.getBoundingClientRect();
    if (!rect) return { x: window.innerWidth / 2, y: window.innerHeight / 3, w: 72 };
    const total = props.trickCount + 1;
    const tw = total >= 5 ? 54 : total >= 4 ? 62 : 72;
    const rowW = total * tw + (total - 1) * 8;
    return {
      x: rect.left + (rect.width - rowW) / 2 + props.trickCount * (tw + 8) + tw / 2,
      y: rect.top + rect.height / 2 - 10,
      w: tw,
    };
  };

  const overTable = (x: number, y: number): boolean => {
    const rect = props.tableRef.current?.getBoundingClientRect();
    if (!rect) return false;
    return x >= rect.left - 6 && x <= rect.right + 6 && y >= rect.top - 6 && y <= rect.bottom + 10;
  };

  /** Carta voa da posição atual até o lugar dela na vaza e então joga. */
  const flyToTable = (card: HandCard, fromX: number, fromY: number, fromW: number) => {
    if (reducedMotion()) {
      setDragBoth(null);
      props.onPlay(card.id);
      return;
    }
    const slot = trickSlot();
    // Primeiro quadro na posição de partida, depois voa até o lugar na vaza.
    setDragBoth({ card, x: fromX, y: fromY, w: fromW, tilt: 0, over: true, phase: "fly", tx: fromX, ty: fromY, tw: fromW });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const d = dragRef.current;
        if (d && d.card.id === card.id && d.phase === "fly") {
          setDragBoth({ ...d, tx: slot.x, ty: slot.y, tw: slot.w });
        }
      }),
    );
    const t = window.setTimeout(() => {
      sfx.drop();
      props.onPlay(card.id);
      const t2 = window.setTimeout(() => setDragBoth(null), 60);
      timers.current.push(t2);
    }, 250);
    timers.current.push(t);
  };

  const returnToHand = (d: DragVisual, origin: { x: number; y: number; w: number }) => {
    sfx.slide();
    setDragBoth({ ...d, phase: "return", tx: origin.x, ty: origin.y, tw: origin.w, tilt: 0 });
    const t = window.setTimeout(() => setDragBoth(null), 250);
    timers.current.push(t);
  };

  const focusedCard = focus !== null ? hand[focus] : undefined;
  const focusedPlayable = isPlayable(focusedCard);

  return (
    <div>
      <div
        ref={wrapRef}
        role="group"
        aria-label="Sua mão. Arraste uma carta jogável até a mesa ou toque nela para jogar."
        className="relative flex items-end justify-center px-1"
        style={{
          minHeight: n === 0 ? 72 : w * 1.4 + 44 + arcDropMax,
          paddingTop: 42,
          paddingBottom: 4 + arcDropMax,
          transition: "min-height 0.25s ease, padding-bottom 0.25s ease",
          touchAction: "none",
          userSelect: "none",
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
        }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button > 0 || dragRef.current) return;
          const idx = indexFromX(e.clientX, false);
          if (idx === null) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* captura é só um reforço pro mouse sair da mão */
          }
          gesture.current = {
            id: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            startIdx: idx,
            startAt: Date.now(),
            type: e.pointerType,
            mode: "pending",
            cardId: null,
            origin: null,
            travel: 0,
            lastX: e.clientX,
            lastY: e.clientY,
          };
          setFocus(idx);
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g || g.id !== e.pointerId) {
            if (e.pointerType === "mouse" && !dragRef.current) {
              const idx = indexFromX(e.clientX, false);
              if (idx !== null && idx !== focus) sfx.select();
              setFocus(idx);
            }
            return;
          }
          const dx = e.clientX - g.startX;
          const dy = e.clientY - g.startY;
          if (g.mode === "drag") {
            const d = dragRef.current;
            if (!d) return;
            g.travel += Math.hypot(e.clientX - g.lastX, e.clientY - g.lastY);
            if (g.travel > 120) {
              g.travel = 0;
              sfx.slide();
            }
            g.lastX = e.clientX;
            g.lastY = e.clientY;
            setDragBoth({
              ...d,
              x: e.clientX,
              y: e.clientY - d.w * 0.28,
              tilt: Math.max(-11, Math.min(11, dx * 0.055)),
              over: overTable(e.clientX, e.clientY),
            });
            return;
          }
          // Arrastar pra cima pega a carta (se jogável); de lado é scrub.
          const card = hand[focus ?? g.startIdx] ?? hand[g.startIdx];
          if (dy < -26 && -dy > Math.abs(dx) * 0.85 && isPlayable(card)) {
            const origin = cardOrigin(card.id) ?? { x: g.startX, y: g.startY, w };
            g.mode = "drag";
            g.cardId = card.id;
            g.origin = origin;
            g.lastX = e.clientX;
            g.lastY = e.clientY;
            sfx.lift();
            setDragBoth({
              card,
              x: e.clientX,
              y: e.clientY - origin.w * 0.28,
              w: origin.w,
              tilt: Math.max(-11, Math.min(11, dx * 0.055)),
              over: overTable(e.clientX, e.clientY),
              phase: "drag",
              tx: e.clientX,
              ty: e.clientY,
              tw: origin.w,
            });
            return;
          }
          if (Math.abs(dx) > 10) g.mode = "scrub";
          if (g.mode === "scrub" || g.type === "mouse") {
            const idx = indexFromX(e.clientX, true);
            if (idx !== null && idx !== focus) sfx.select();
            if (idx !== null) setFocus(idx);
          }
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g || g.id !== e.pointerId) return;
          gesture.current = null;
          const d = dragRef.current;
          if (g.mode === "drag" && d && d.phase === "drag") {
            if (d.over) {
              flyToTable(d.card, d.x, d.y, d.w);
            } else if (g.origin) {
              returnToHand(d, g.origin);
            } else {
              setDragBoth(null);
            }
            if (e.pointerType !== "mouse") setFocus(null);
            return;
          }
          const quick = Date.now() - g.startAt < 450 && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 12;
          if (g.mode === "pending" && quick) {
            const card = hand[g.startIdx];
            if (card && props.myTurn && !isPlayable(card)) sfx.invalid();
            if (isPlayable(card)) {
              const origin = cardOrigin(card.id) ?? { x: e.clientX, y: e.clientY, w };
              sfx.lift();
              flyToTable(card, origin.x, origin.y, origin.w);
              if (e.pointerType !== "mouse") setFocus(null);
              return;
            }
          }
          if (e.pointerType !== "mouse") setFocus(null);
        }}
        onPointerCancel={() => {
          const g = gesture.current;
          gesture.current = null;
          const d = dragRef.current;
          if (d && d.phase === "drag") {
            if (g?.origin) returnToHand(d, g.origin);
            else setDragBoth(null);
          }
          setFocus(null);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !gesture.current) setFocus(null);
        }}
      >
        {n === 0 && props.playing && (
          <p className="pb-6 text-sm font-bold" style={{ color: "var(--page-dim)" }}>
            {props.spectating ? "Assistindo à partida — sua vez chega na revanche." : "Você zerou a mão — última vaza em andamento!"}
          </p>
        )}
        {hand.map((card, i) => {
          const playable = props.myTurn && props.playableIds.includes(card.id);
          const forced = props.forcedCardId === card.id;
          const dist = focus === null ? 99 : Math.abs(i - focus);
          const isFocus = dist === 0;
          // t: -1 na ponta esquerda, 0 no centro, 1 na ponta direita.
          const t = n > 1 ? (i - (n - 1) / 2) / ((n - 1) / 2) : 0;
          const baseAngle = t * halfAngle;
          const angle = isFocus ? 0 : dist === 1 ? baseAngle * 0.55 : baseAngle;
          // Queda do arco (parábola): centro alto, pontas descem. Jogável
          // sobe só um pouco por cima da curva, sem achatar o leque.
          const arcDrop = arcDropMax * t * t;
          const baseLift = arcDrop - (playable ? playableLift : 0);
          const lift = isFocus
            ? arcDrop - 48
            : dist === 1
              ? baseLift - 18
              : dist === 2
                ? baseLift - 8
                : baseLift;
          const scale = isFocus ? (n <= 5 ? 1.1 : 1.2) : dist === 1 ? 1.04 : 1;
          const shiftX = focus === null || isFocus ? 0 : (i < focus ? -1 : 1) * (dist === 1 ? 13 : dist === 2 ? 6 : 0);
          const isDragged = drag?.card.id === card.id;
          const isFlipping = flipping.has(card.id);
          const flipDelay = isFlipping ? [...flipping].indexOf(card.id) * 70 : 0;
          return (
            <button
              key={card.id}
              type="button"
              data-hand-card={card.id}
              tabIndex={playable ? 0 : -1}
              aria-disabled={!playable}
              aria-label={playable ? `Jogar ${cardName(card)}${forced ? " (carta da vez)" : ""}${card.collectedOnce ? " (carta recolhida: na mão não vale ponto; recolhida de novo sai de jogo)" : ""}. Toque ou arraste até a mesa.` : `${cardName(card)}${card.collectedOnce ? " (carta recolhida)" : ""}`}
              onFocus={() => {
                // Teclado/controle selecionando; toque/clique já tem gesto.
                if (i !== focus && !gesture.current) sfx.select();
                setFocus(i);
              }}
              onBlur={() => setFocus((f) => (f === i ? null : f))}
              onClick={(e) => {
                // Toque/clique do dedo e do mouse já foram tratados no gesto;
                // aqui só o teclado (Enter/Espaço, detail 0).
                if (e.detail !== 0) return;
                if (playable && !dragRef.current) {
                  const origin = cardOrigin(card.id) ?? { x: window.innerWidth / 2, y: window.innerHeight - 120, w };
                  flyToTable(card, origin.x, origin.y, origin.w);
                }
              }}
              style={{
                marginLeft: i === 0 ? 0 : -(w - step),
                transform: `translate3d(${shiftX}px, ${lift}px, 0) rotate(${angle}deg) scale(${scale})`,
                transformOrigin: "50% 115%",
                transition: "transform 0.16s cubic-bezier(0.22, 1.15, 0.36, 1), opacity 0.14s ease-out, filter 0.18s ease-out",
                // Na sua vez, a carta que não pode ser jogada fica
                // levemente apagada (dessaturada e um pouco mais escura,
                // sem transparência — nada de ver a carta de trás através
                // dela), pra jogável acesa saltar aos olhos. Ao passar o
                // dedo por cima ela clareia um pouco pra dar pra ler.
                // Fora da sua vez a mão inteira volta ao normal, e só o
                // lugar da carta arrastada apaga enquanto ela voa.
                opacity: isDragged ? 0.16 : 1,
                filter:
                  props.myTurn && !playable && !isDragged
                    ? isFocus
                      ? "saturate(0.65) brightness(0.95)"
                      : "saturate(0.4) brightness(0.85)"
                    : undefined,
                zIndex: isFocus ? 60 : dist === 1 ? 40 : playable ? 20 + i : i,
                background: "transparent",
                border: "none",
                padding: 0,
                cursor: playable ? "grab" : "default",
                borderRadius: Math.round(w * 0.09),
                touchAction: "none",
                display: "block",
                lineHeight: 0,
                outline: "none",
              }}
            >
              <div
                className={props.dealing ? "anim-deal-in" : undefined}
                style={{
                  position: "relative",
                  width: w,
                  animationDelay: props.dealing ? `${120 + i * 90}ms` : undefined,
                  borderRadius: Math.round(w * 0.09),
                  lineHeight: 0,
                  perspective: 700,
                  // Anel exatamente sobre o contorno da carta, sem deslocamento.
                  boxShadow: isFocus
                    ? "0 0 0 3px var(--accent2)"
                    : forced
                      ? "0 0 0 3px var(--accent2)"
                      : playable
                        ? "0 0 0 3px var(--accent), 0 0 14px 1px var(--accent)"
                        : undefined,
                }}
              >
                {isFlipping ? (
                  <div className="flip3d" style={{ animationDelay: `${flipDelay}ms` }}>
                    <div className="flip-back">
                      <SizedCard width={w}>
                        <CardBack />
                      </SizedCard>
                    </div>
                    <div className="flip-face">
                      <SizedCard width={w}>
                        <CardFace card={card} />
                      </SizedCard>
                    </div>
                  </div>
                ) : (
                  <SizedCard width={w}>
                    <CardFace card={card} />
                  </SizedCard>
                )}
                {isFocus && !isDragged && (
                  <span
                    aria-hidden
                    className="anim-pop-in font-display pointer-events-none absolute left-1/2 z-[70] flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1 leading-none"
                    style={{
                      bottom: "calc(100% + 10px)",
                      // Nas pontas do leque o valor puxa pra dentro da tela.
                      marginLeft: Math.round(t * -22),
                      fontSize: card.suit === null ? 22 : 36,
                      background: card.suit === null ? "var(--accent2)" : "#ffffff",
                      color:
                        card.suit === null
                          ? "#ffffff"
                          : card.suit === "hearts" || card.suit === "diamonds"
                            ? "var(--deck-red)"
                            : "#141414",
                      border: "3px solid var(--ink-line)",
                      boxShadow: "3px 3px 0 rgba(10,10,10,0.85)",
                    }}
                  >
                    {card.suit === null ? "★ CORINGA" : `${rankLabel(card.rank)}${SUIT_GLYPH[card.suit]}`}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
      {/* legenda da carta em foco / estado do arraste */}
      <div className="flex h-6 items-center justify-center px-2" aria-live="polite">
        {drag && drag.phase === "drag" ? (
          <span
            className="comic-chip whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-black"
            style={drag.over ? { background: "var(--accent)" } : undefined}
          >
            {cardName(drag.card)} · {drag.over ? "solte para jogar!" : "arraste até a mesa"}
          </span>
        ) : focusedCard ? (
          <span className="comic-chip whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-black">
            {cardName(focusedCard)}
            {focusedPlayable ? " · toque ou arraste pra mesa" : props.myTurn ? " · não jogável agora" : ""}
          </span>
        ) : null}
      </div>

      {/* sombra da carta seguindo o dedo: elipse macia sob a carta no ar,
          deslocada contra a inclinação e mais fechada sobre a mesa */}
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed left-0 top-0 z-[69]"
          style={{
            width: drag.w * 0.98,
            height: drag.w * 0.34,
            borderRadius: "50%",
            background:
              "radial-gradient(ellipse at center, rgba(10,10,10,0.5) 0%, rgba(10,10,10,0.28) 55%, rgba(10,10,10,0) 78%)",
            opacity: drag.phase === "drag" ? (drag.over ? 0.95 : 0.75) : 0.45,
            transform:
              drag.phase === "drag"
                ? `translate3d(${drag.x - drag.w * 0.49 - drag.tilt * 1.6}px, ${drag.y + drag.w * 0.58}px, 0) rotate(${drag.tilt * 0.45}deg) scale(${drag.over ? 0.92 : 1.08}, 1)`
                : `translate3d(${drag.tx - drag.w * 0.49}px, ${drag.ty + drag.w * 0.42}px, 0) scale(0.7, 0.8)`,
            transition:
              drag.phase === "drag"
                ? "opacity 0.12s ease"
                : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease",
            willChange: "transform, opacity",
          }}
        />
      )}
      {/* carta no ar: segue o dedo/mouse e voa até a mesa ao soltar */}
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed left-0 top-0 z-[70]"
          style={{
            width: drag.w,
            lineHeight: 0,
            borderRadius: Math.round(drag.w * 0.09),
            boxShadow: "0 18px 26px rgba(10,10,10,0.42)",
            transform:
              drag.phase === "drag"
                ? `translate3d(${drag.x - drag.w / 2}px, ${drag.y - (drag.w * 1.4) / 2}px, 0) rotate(${drag.tilt}deg) scale(1.07)`
                : `translate3d(${drag.tx - drag.w / 2}px, ${drag.ty - (drag.w * 1.4) / 2}px, 0) rotate(0deg) scale(${drag.tw / drag.w})`,
            transition: drag.phase === "drag" ? "none" : "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "transform",
          }}
        >
          <SizedCard width={drag.w}>
            <CardFace card={drag.card} />
          </SizedCard>
          {drag.phase === "drag" && (
            <span
              aria-hidden
              className="font-display pointer-events-none absolute left-1/2 z-[71] flex -translate-x-1/2 items-center whitespace-nowrap rounded-full px-3.5 py-1 leading-none"
              style={{
                bottom: "calc(100% + 10px)",
                fontSize: drag.card.suit === null ? 22 : 36,
                background: drag.card.suit === null ? "var(--accent2)" : "#ffffff",
                color:
                  drag.card.suit === null
                    ? "#ffffff"
                    : drag.card.suit === "hearts" || drag.card.suit === "diamonds"
                      ? "var(--deck-red)"
                      : "#141414",
                border: "3px solid var(--ink-line)",
                boxShadow: "3px 3px 0 rgba(10,10,10,0.85)",
              }}
            >
              {drag.card.suit === null ? "★ CORINGA" : `${rankLabel(drag.card.rank)}${SUIT_GLYPH[drag.card.suit]}`}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

function statusText(room: Room, myTurn: boolean, turnPlayer: Player | undefined): string {
  const finalTrick = room.status === "playing" && !!room.zeroedById && room.mode !== "sobrevivencia";
  const mePlayer = room.players.find((p) => p.id === room.you.playerId);
  if (room.mode === "sobrevivencia" && room.status === "playing" && mePlayer?.eliminated) {
    return "Você ficou sem cartas e saiu da sobrevivência — assista quem fica por último!";
  }
  if (room.you.spectating && room.status === "playing") {
    return finalTrick
      ? "Última vaza — você está assistindo e entra jogando na próxima partida."
      : "Você está assistindo — entra jogando na próxima partida.";
  }
  if (room.status === "finished") {
    const names = room.players.filter((p) => room.winners.includes(p.id)).map((p) => (p.id === room.you.playerId ? "Você" : p.name));
    if (room.mode === "sobrevivencia") {
      return room.winners.includes(room.you.playerId)
        ? room.winners.length > 1
          ? `Todos zeraram juntos — ${names.join(" e ")} dividem a coroa no desempate por pontos!`
          : "Você sobreviveu por último — Rei do Monte!"
        : `${names.join(" e ")} ${room.winners.length > 1 ? "dividem a coroa" : "sobreviveu por último e fica com a coroa"}.`;
    }
    if (room.mode === "duplas") {
      return room.winners.includes(room.you.playerId)
        ? `Sua dupla venceu — ${names.join(" e ")} são os Reis do Monte!`
        : `A dupla ${names.join(" e ")} fica com a coroa.`;
    }
    return room.winners.includes(room.you.playerId)
      ? room.winners.length > 1
        ? `Empate no topo — ${names.join(" e ")} dividem a coroa!`
        : "Você é o Rei do Monte!"
      : `${names.join(" e ")} ${room.winners.length > 1 ? "dividem" : "fica com"} a coroa.`;
  }
  if (!myTurn) {
    if (!turnPlayer) return "…";
    if (room.trick.length === 0 && room.potCount > 0)
      return `Empate! Pote de ${room.potCount} cartas.`;
    if (turnPlayer.isBot) return `${finalTrick ? "Última vaza: " : ""}${turnPlayer.name} jogando…`;
    return room.trick.length === 0
      ? `${turnPlayer.name} abre a vaza.`
      : `${finalTrick ? "Última vaza: vez" : "Vez"} de ${turnPlayer.name}.`;
  }
  if (room.you.forcedCardId) return "Você comprou o naipe — jogue a carta destacada!";
  if (room.trick.length === 0 && room.potCount > 0)
    return `Abra a vaza — pote de ${room.potCount} cartas.`;
  if (room.trick.length === 0) return "Abra a vaza: jogue qualquer carta.";
  if (room.ledSuit === null) return "Coringa na mesa! Sua carta define o naipe da vaza.";
  const suit = SUIT_NAME[room.ledSuit];
  if (room.you.mustDraw) return `Você não tem ${suit}! Compre até achar uma.`;
  if (room.you.canDraw) return `Sem ${suit} na mão: compre até achar — ou gaste o coringa.`;
  if (room.you.canCollect) {
    const activeCount = room.players.filter((x) => !x.spectating).length;
    if (activeCount >= 4 && !finalTrick)
      return `Sem ${suit} e sem baralho: recolha as cartas da mesa pra mão, sem ponto, e abra outra vaza${room.you.playableIds.length > 0 ? " — ou gaste o coringa" : ""}.`;
    const owing = room.players.filter(
      (x) =>
        !x.spectating &&
        x.id !== room.you.playerId &&
        x.handCount > 0 &&
        !room.trick.some((t) => t.playerId === x.id) &&
        !room.passedIds.includes(x.id),
    ).length;
    if (owing > 0)
      return `Sem ${suit} e sem baralho: passe a vez${room.you.playableIds.length > 0 ? " ou use o coringa" : ""}.`;
    return finalTrick
      ? `Última vaza: baralho acabou e você não tem ${suit}: recolha a vaza sem ponto pra encerrar a partida${room.you.playableIds.length > 0 ? " — ou gaste o coringa" : ""}.`
      : `Baralho acabou e você não tem ${suit}: recolha a vaza pra mão, sem ponto, e abra outra${room.you.playableIds.length > 0 ? " — ou gaste o coringa" : ""}.`;
  }
  return `${finalTrick ? "Última vaza — jogue" : "Jogue"} ${suit} ${SUIT_GLYPH[room.ledSuit]} — ou um coringa, se quiser.`;
}

/**
 * Cronômetro da vez em volta da bolinha de quem está jogando: anel
 * amarelo com contorno de tinta (legível sobre qualquer cor de
 * jogador) que encolhe em animação CSS contínua — sem depender dos
 * ticks de relógio do React, então nunca trava nem anda pra trás —
 * e fica vermelho no fim (menos de 5s, ou 3s no Relâmpago). Os
 * segundos vão numa cápsula de vidro embaixo da bolinha: o tempo se
 * lê no número, o anel é o relance.
 */
function TurnRing({
  remainingMs,
  turnMs,
  urgent,
}: {
  remainingMs: number;
  turnMs: number;
  urgent: boolean;
}) {
  // Fotografa o ponto de partida na montagem (a chave muda a cada vez
  // nova, remontando o anel): a animação CSS corre sozinha até zerar
  // exatamente no prazo do servidor.
  const start = useRef<{ from: number; dur: number } | null>(null);
  if (start.current === null) {
    const pct = Math.max(0, Math.min(100, (remainingMs / turnMs) * 100));
    start.current = { from: 100 - pct, dur: Math.max(0, remainingMs) };
  }
  const nowPct = Math.max(0, Math.min(100, (remainingMs / turnMs) * 100));
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 z-20"
      viewBox="0 0 64 64"
      style={{
        // Concêntrico com a bolinha da letra: centro no centro da caixa,
        // tamanho proporcional (116,7% da caixa) em qualquer tela/fonte,
        // anel abraçando a circunferência da bolinha sem flutuar fora.
        width: "116.7%",
        height: "116.7%",
        transform: "translate(-50%, -50%)",
        overflow: "visible",
      }}
    >
      {/* contorno de tinta: separa o anel da cor da bolinha */}
      <circle cx={32} cy={32} r={29} fill="none" stroke="var(--ink-line)" strokeWidth={5} />
      <circle cx={32} cy={32} r={29} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={3.6} />
      <circle
        className="turn-ring-arc"
        cx={32}
        cy={32}
        r={29}
        fill="none"
        stroke={urgent ? "var(--danger)" : "var(--accent)"}
        strokeWidth={3.6}
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={100}
        strokeDashoffset={100 - nowPct}
        transform="rotate(-90 32 32)"
        style={
          {
            "--ring-from": start.current.from,
            animationDuration: `${start.current.dur}ms`,
            transition: "stroke 0.3s ease",
          } as CSSProperties
        }
      />
    </svg>
  );
}

/**
 * Jogador na mesa = bolinha só: a letra do nome na cor que ele escolheu.
 * Nome inteiro, robô, dupla e estado vivem no title/aria (e no placar,
 * no lobby e na tela final). Sem moeda de líder aqui — ela atrapalhava
 * e o placar já mostra quem está em 1º, na cor do jogador. No canto
 * superior esquerdo, em selo sobre a bolinha, fica quantas cartas o
 * jogador tem na mão (mini-carta + número) — dá pra ler a mão de todo
 * mundo de relance, sem abrir placar nenhum. Quem está jogando ganha o
 * anel do cronômetro concêntrico com a caixa da letra e os segundos em
 * cápsula de vidro centrada na borda de baixo da bolinha; quem passou
 * apaga; você tem anel branco duplo pra se achar de relance.
 */
const SeatBall = memo(function SeatBall({
  player,
  isMe,
  isTurn,
  passed,
  teamMode,
  isLeader,
  remainingS,
  remainingMs,
  turnMs,
  deadlineKey,
  urgent,
  receiving,
}: {
  player: Player;
  isMe: boolean;
  isTurn: boolean;
  passed: boolean;
  teamMode: boolean;
  isLeader: boolean;
  remainingS: number | null;
  remainingMs: number | null;
  turnMs: number;
  deadlineKey: string;
  urgent: boolean;
  receiving?: boolean;
}) {
  const dimmed = passed || player.eliminated || player.spectating;
  return (
    <div
      data-seat={player.id}
      title={`${isMe ? "Você" : player.name}${player.isBot ? " · robô" : ""}${teamMode && player.team !== null ? ` · dupla ${player.team === 0 ? "A" : "B"}` : ""}${player.spectating ? " · assistindo" : ` · ${player.handCount} ${player.handCount === 1 ? "carta" : "cartas"} na mão`}${isLeader ? " · líder nos pontos" : ""}${passed ? " · passou sem o naipe" : ""}`}
      className={`seat-ball relative shrink-0 rounded-full${receiving ? " anim-seat-pop" : ""}`}
      style={{
        // Caixa fixa: a bolinha não cresce na vez (senão o anel do
        // cronômetro desalinha da letra e empurra as vizinhas) — quem
        // marca a vez é o anel concêntrico + a cápsula de segundos,
        // acima das vizinhas pra nunca ficar atrás de selo nenhum.
        zIndex: isTurn ? 30 : undefined,
        opacity: dimmed && !isTurn ? 0.45 : 1,
        filter: player.eliminated || player.spectating ? "grayscale(0.8)" : undefined,
        boxShadow: isMe
          ? "0 0 0 3px #ffffff, 0 0 0 5.5px var(--ink-line), 0 3px 0 rgba(10,10,10,0.8)"
          : "0 3px 0 rgba(10,10,10,0.8)",
        transition: "transform 0.28s cubic-bezier(0.22, 1.3, 0.36, 1), opacity 0.25s ease",
      }}
      role={isTurn ? "status" : undefined}
      aria-label={`${isMe ? "Você" : player.name}${player.isBot ? ", robô" : ""}${teamMode && player.team !== null ? `, dupla ${player.team === 0 ? "A" : "B"}` : ""}${player.spectating ? ", assistindo" : `, ${player.handCount} ${player.handCount === 1 ? "carta" : "cartas"} na mão`}${player.eliminated ? ", fora da sobrevivência" : ""}${passed ? ", passou esta vaza sem o naipe" : ""}${isLeader ? ", líder nos pontos" : ""}${isTurn ? `, jogando agora${remainingS !== null ? `, ${remainingS} segundos restantes` : ""}` : ""}`}
    >
      {isTurn && remainingMs !== null && (
        <TurnRing key={deadlineKey} remainingMs={remainingMs} turnMs={turnMs} urgent={urgent} />
      )}
      <Avatar player={player} size={48} fill />
      {isTurn && remainingS !== null && (
        <span
          aria-hidden
          className={`timer-pill font-display absolute -bottom-2 left-1/2 z-30 flex min-w-[32px] -translate-x-1/2 items-center justify-center rounded-full px-1.5 py-[1px] text-[12px] leading-[1.25] tabular-nums${urgent ? " timer-pill-urgent" : ""}`}
        >
          {remainingS}s
        </span>
      )}
      {!player.spectating && (
        <span
          role="img"
          aria-label={`${player.handCount} ${player.handCount === 1 ? "carta" : "cartas"} na mão`}
          className="font-display absolute -left-0.5 -top-2 z-30 inline-flex h-[23px] min-w-[23px] items-center justify-center gap-[3px] rounded-full px-1 text-[12px] leading-none tabular-nums"
          style={{
            background: "#ffffff",
            color: "#141414",
            border: "2.5px solid var(--ink-line)",
            boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
          }}
        >
          {/* mini-carta inclinada: o número é cartas na mão, não pontos */}
          <span
            aria-hidden
            className="block h-[11px] w-[8px] shrink-0 rounded-[2px]"
            style={{
              background: "var(--deck-back)",
              border: "1.5px solid var(--ink-line)",
              boxShadow: "inset 0 0 0 1.5px #ffffff",
              transform: "rotate(-9deg)",
            }}
          />
          {player.handCount}
        </span>
      )}
      {teamMode && player.team !== null && (
        <span
          aria-hidden
          className="font-display absolute -bottom-1 -left-1.5 z-30 flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] leading-none"
          style={{
            background: player.team === 0 ? "var(--accent)" : "var(--accent2)",
            color: player.team === 0 ? "var(--accent-ink)" : "#ffffff",
            border: "2px solid var(--ink-line)",
          }}
        >
          {player.team === 0 ? "A" : "B"}
        </span>
      )}
    </div>
  );
});

/* ---------------- Tela final: tela única do vitorioso ----------------
   Coroa, nome de quem venceu, placar limpo e a pergunta direta:
   revanche ou encerrar. Na revanche, quem criou a sala escolhe o modo
   nos cards; os demais veem a escolha e aguardam (ou encerram). */

function FinishedPanel(props: {
  room: Room;
  onRematch: () => void;
  onPickNextMode: (mode: GameMode) => void;
  onConfigureChamp: (args: { champMatches?: number; champWinMode?: ChampWinMode }) => void;
  onConfigureDecks: (decks: number) => void;
  onLeave: () => void;
  busy: boolean;
}) {
  const { room } = props;
  const isHost = room.you.isHost;
  const host = room.players.find((p) => p.id === room.hostId);
  const hostName = host ? (host.id === room.you.playerId ? "você" : host.name) : "quem criou a sala";
  const champ = room.mode === "campeonato";
  const champDone = champ && room.champMatchesDone >= room.championshipMatches;
  const byRounds = room.champWinMode === "rounds";
  const champScore = (p: Player) => (byRounds ? p.champWins : p.champPoints);
  const champMax = Math.max(0, ...room.players.filter((p) => !p.spectating).map(champScore));
  const champions = room.players.filter((p) => !p.spectating && champScore(p) === champMax);
  const winners = room.players.filter((p) => room.winners.includes(p.id));
  const iWon = room.winners.includes(room.you.playerId);
  const spectators = room.players.filter((p) => p.spectating);
  const teamTotals: [number, number] = [0, 0];
  for (const p of room.players) if (p.team === 0 || p.team === 1) teamTotals[p.team] += p.pile;
  const ranked = room.players
    .filter((p) => !p.spectating)
    .sort((a, b) =>
      champDone
        ? champSort(a, b, room.champWinMode) || b.pile - a.pile
        : b.pile - a.pile || champSort(a, b, room.champWinMode),
    );
  const displayName = (p: Player) => (p.id === room.you.playerId ? "Você" : p.name);
  const joinNames = (list: Player[]) =>
    list.map(displayName).join(list.length > 2 ? ", " : " e ").replace(/, ([^,]*)$/, " e $1");

  let title: string;
  let subtitle = `Modo ${modeMeta(room.mode).name}`;
  if (champ)
    subtitle += ` · partida ${room.champMatchesDone} de ${room.championshipMatches} · ${champWinModeLabel(room.champWinMode)}`;
  if (champDone) {
    title =
      champions.length > 1
        ? `Campeonato dividido: ${joinNames(champions)}`
        : champions[0]?.id === room.you.playerId
          ? "Você é o campeão da sala!"
          : `${champions[0]?.name ?? "Alguém"} é o campeão da sala!`;
  } else if (room.mode === "duplas") {
    const team = winners[0]?.team;
    const members = room.players.filter((p) => p.team === team);
    title = iWon ? "Sua dupla é Rei do Monte!" : `Dupla ${team === 0 ? "A" : "B"} é Rei do Monte!`;
    if (team === 0 || team === 1) subtitle += ` · ${joinNames(members)} · ${teamTotals[team]} pontos`;
  } else if (winners.length > 1) {
    title = `Coroa dividida: ${joinNames(winners)}`;
  } else if (room.mode === "sobrevivencia") {
    title = iWon ? "Você sobreviveu!" : `${winners[0]?.name ?? "Alguém"} sobreviveu!`;
  } else {
    title = iWon ? "Você é o Rei do Monte!" : `${winners[0]?.name ?? "Alguém"} é o Rei do Monte!`;
  }

  const nextMode = room.nextMode;
  const duplasBlocked = nextMode === "duplas" && room.players.length !== 4;
  const tooFew = room.players.length < 2;
  const newChamp = nextMode === "campeonato" && (!champ || champDone);
  const rematchLabel =
    nextMode === "campeonato"
      ? newChamp
        ? "Revanche · novo campeonato"
        : `Revanche · partida ${room.champMatchesDone + 1}/${room.championshipMatches}`
      : "Revanche";

  return (
    <div
      className="anim-screen-in modal-overlay fixed inset-x-0 top-0 z-[80] flex flex-col overflow-hidden"
      role="dialog"
      aria-label="Fim da partida"
      style={{
        // Sem a classe pop-page aqui: ela força position:relative e a
        // tela final vazava sobre a mesa (bug da foto no PC). Fundo
        // opaco do tema, cobrindo a tela inteira.
        backgroundColor: "var(--page)",
        backgroundImage: `${
          winners.length === 1 && winners[0]
            ? `radial-gradient(ellipse 90% 55% at 50% 0%, ${avatarColor(winners[0])}66 0%, transparent 70%), `
            : ""
        }radial-gradient(circle, var(--dot) 1.3px, transparent 1.8px)`,
        backgroundSize: "14px 14px",
        color: "var(--page-ink)",
      }}
    >
      <LivingBackground />
      <div className="modal-scroll relative z-[1] flex min-h-0 min-w-0 flex-1 px-3 pb-3 pt-4 min-[420px]:px-4">
        <div className="m-auto flex w-full min-w-0 max-w-xl flex-col lg:max-w-3xl">
          <div className="relative mx-auto w-fit">
            <div aria-hidden className="absolute -left-8 top-1">
              <Lightning size={20} />
            </div>
            <div aria-hidden className="absolute -right-8 top-1">
              <Lightning size={20} />
            </div>
            <CoinMark size={68} />
          </div>
          <h2 className="font-display title-pop mt-1.5 break-words text-center text-[clamp(26px,5.2vw,42px)] uppercase leading-[1.05]">
            {title}
          </h2>
          <p className="mt-1 text-center text-sm font-bold" style={{ color: "var(--page-dim)" }}>
            {subtitle}
          </p>

          <ol
            className="comic-panel mt-3 divide-y divide-black/10 overflow-hidden text-left"
            aria-label={champ ? "Placar da partida e tabela do campeonato" : "Placar final"}
          >
            {ranked.map((p, i) => {
              const highlighted = champDone
                ? champions.some((c) => c.id === p.id)
                : room.winners.includes(p.id);
              const mainPoints = champDone ? champScore(p) : p.pile;
              const mainLabel =
                champDone && byRounds
                  ? `${mainPoints} ${mainPoints === 1 ? "round" : "rounds"}`
                  : `${mainPoints} ${mainPoints === 1 ? "ponto" : "pontos"}`;
              return (
                <li
                  key={p.id}
                  className="flex min-w-0 items-center gap-2 px-2.5 py-1.5 min-[420px]:gap-2.5 min-[420px]:px-3.5"
                  style={{
                    ...(highlighted ? { background: "#ffffff" } : undefined),
                    boxShadow: `inset 6px 0 0 ${avatarColor(p)}`,
                  }}
                >
                  <span className="font-display w-7 shrink-0 text-center text-lg">{i + 1}º</span>
                  <Avatar player={p} size={26} />
                  <span className="min-w-0 flex-1 truncate text-base font-bold leading-tight" title={p.name}>
                    {p.name}
                    {p.id === room.you.playerId ? " (você)" : ""}
                    {highlighted && (
                      <span role="img" aria-label="Vencedor" className="ml-1.5 inline-flex align-middle">
                        <CoinMark size={19} />
                      </span>
                    )}
                    {room.mode === "duplas" && p.team !== null && (
                      <span
                        className="ml-1.5 inline-flex rounded-full px-2 py-0.5 align-middle text-[10px] font-black uppercase tracking-wide"
                        style={{
                          background: p.team === 0 ? "var(--accent)" : "var(--accent2)",
                          color: p.team === 0 ? "var(--accent-ink)" : "#ffffff",
                          border: "2px solid var(--ink-line)",
                        }}
                      >
                        Dupla {p.team === 0 ? "A" : "B"}
                      </span>
                    )}
                    {p.eliminated && room.mode === "sobrevivencia" && (
                      <span className="ml-1.5 text-xs font-bold" style={{ color: "var(--muted)" }}>
                        fora
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right leading-tight">
                    <span className="font-display block text-lg">{mainLabel}</span>
                    {champ && (
                      <span className="block text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                        {champDone
                          ? byRounds
                            ? `partida ${p.pile} pts · tabela ${p.champPoints} pts`
                            : `partida ${p.pile} pts · ${p.champWins} ${p.champWins === 1 ? "round" : "rounds"}`
                          : byRounds
                            ? `tabela ${p.champWins} ${p.champWins === 1 ? "round" : "rounds"} · ${p.champPoints} pts`
                            : `tabela ${p.champPoints} pts · ${p.champWins} ${p.champWins === 1 ? "round" : "rounds"}`}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          {spectators.length > 0 && (
            <p className="mt-2 text-center text-xs font-bold" style={{ color: "var(--page-dim)" }}>
              {joinNames(spectators)} {spectators.length > 1 ? "entram" : "entra"} na revanche
            </p>
          )}

          <section aria-label="Revanche ou encerrar" className="mt-3">
            <h3 className="font-display break-words text-center text-[clamp(20px,6vw,24px)] uppercase leading-tight">Revanche ou encerrar?</h3>
            <p className="mt-1 text-center text-sm font-bold" style={{ color: "var(--page-dim)" }}>
              {isHost ? "Modo da revanche:" : `Modo da revanche: ${hostName} escolhe.`}
            </p>
            <div className="mt-2">
              <ModeCards
                compact
                disabled={!isHost || props.busy}
                value={nextMode}
                onChange={props.onPickNextMode}
                label={isHost ? "Modo da revanche" : "Modo da revanche escolhido pelo criador da sala"}
              />
            </div>
            {/* Baralhos da revanche: 1 pra partida rápida, até 4 pra
                longa. Na curta fica travado em 1 (é a regra do modo). */}
            <div className="mx-auto mt-2.5 w-full max-w-[220px]">
              <Stepper
                label="Baralhos da revanche"
                value={nextMode === "curta" ? 1 : room.decks}
                min={1}
                max={4}
                disabled={!isHost || props.busy || nextMode === "curta"}
                onChange={props.onConfigureDecks}
              />
            </div>
            {nextMode === "campeonato" && (
              <ChampionshipPicker
                panel
                title={newChamp ? (champDone ? "Novo campeonato" : "Campeonato da revanche") : "Campeonato continua"}
                matches={newChamp ? room.nextChampionshipMatches : room.championshipMatches}
                winMode={newChamp ? room.nextChampWinMode : room.champWinMode}
                minMatches={newChamp ? 2 : room.champMatchesDone + 1}
                disabled={!isHost || props.busy}
                onMatches={(v) => props.onConfigureChamp({ champMatches: v })}
                onWinMode={(v) => props.onConfigureChamp({ champWinMode: v })}
              />
            )}
            {isHost && duplasBlocked && (
              <p role="alert" className="mt-2 text-center text-sm font-black">
                Duplas precisa de 4 jogadores (agora {room.players.length}).
              </p>
            )}
            {isHost && tooFew && (
              <p role="alert" className="mt-2 text-center text-sm font-black">
                Só você na sala.
              </p>
            )}
            {!isHost && (
              <p role="status" className="mt-2 text-center text-sm font-black">
                Aguardando {hostName}…
              </p>
            )}
          </section>
        </div>
      </div>
      <div
        className="relative z-[2] shrink-0 px-3 pb-safe pt-2.5 min-[420px]:px-4"
        style={{ background: "var(--page)", boxShadow: "0 -10px 18px -12px rgba(10,10,10,0.55)" }}
      >
        <div className="mx-auto flex w-full max-w-xl gap-2.5 lg:max-w-3xl">
          <button
            type="button"
            data-nav-primary="true"
            disabled={!isHost || props.busy || duplasBlocked || tooFew}
            onClick={props.onRematch}
            aria-label={
              isHost
                ? `${rematchLabel} no modo ${modeMeta(nextMode).name}`
                : `Revanche no modo ${modeMeta(nextMode).name} — aguardando o criador da sala`
            }
            className="comic-btn font-display min-w-0 flex-1 break-words rounded-2xl px-2 py-3.5 text-base uppercase leading-tight disabled:opacity-60 min-[420px]:px-3 min-[420px]:text-lg sm:text-xl"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            {rematchLabel}
          </button>
          <button
            type="button"
            data-sfx="back"
            disabled={props.busy}
            onClick={props.onLeave}
            aria-label="Encerrar e voltar ao início"
            className="comic-btn font-display min-w-0 flex-1 break-words rounded-2xl px-2 py-3.5 text-base uppercase leading-tight disabled:opacity-60 min-[420px]:px-3 min-[420px]:text-lg sm:text-xl"
            style={{ background: "#ffffff", color: "#141414" }}
          >
            Encerrar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modais ---------------- */

function Modal(props: { title: string; onClose: () => void; centered?: boolean; children: React.ReactNode }) {
  // Altura SEMPRE pela medida real da tela (--rdm-vh), nunca
  // dvh/vh/%: no celular essas medidas podem ficar presas numa
  // altura antiga, o painel passava da tela e as opções de baixo
  // não rolavam. Título fixo no topo; só o corpo rola (dedo, roda
  // e controle).
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Ao girar a tela com o painel aberto, o Android pode deixar a
    // área rolável "congelada" no tamanho antigo. Recalcular a
    // altura e forçar o navegador a remontar a rolagem destrava —
    // mantendo onde o jogador estava.
    const timers: number[] = [];
    const unstick = () => {
      measureViewportHeight();
      const el = scrollRef.current;
      if (!el) return;
      const top = el.scrollTop;
      el.style.overflowY = "hidden";
      void el.offsetHeight; // força o recálculo de layout
      el.style.overflowY = "auto";
      el.scrollTop = Math.min(top, Math.max(0, el.scrollHeight - el.clientHeight));
    };
    const unstickSoon = () => {
      window.requestAnimationFrame(unstick);
      timers.push(window.setTimeout(unstick, 140));
      timers.push(window.setTimeout(unstick, 420));
    };
    window.addEventListener("orientationchange", unstickSoon);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("orientationchange", unstickSoon);
    };
  }, []);
  return (
    <div
      className={
        props.centered
          ? "modal-overlay fixed inset-x-0 top-0 z-40 flex items-center justify-center p-4 min-[420px]:p-6"
          : "modal-overlay fixed inset-x-0 top-0 z-40 flex items-end justify-center sm:items-center sm:p-6"
      }
      style={{ background: "rgba(10,10,10,0.55)" }}
      role="dialog"
      aria-label={props.title}
    >
      <div
        className={
          props.centered
            ? "comic-panel modal-panel modal-panel-centered anim-pop-in flex min-h-0 w-full min-w-0 max-w-md flex-col p-4 min-[420px]:p-5"
            : "comic-panel modal-panel anim-pop-in flex min-h-0 w-full min-w-0 max-w-2xl flex-col rounded-b-none p-3.5 pb-safe min-[420px]:p-5 sm:rounded-b-[18px]"
        }
        // Sem fill "both": transform retido da animação congela a
        // rolagem do corpo em alguns Androids.
        style={{ maxWidth: props.centered ? 448 : 672, animationFillMode: "backwards" }}
      >
        <div className="mb-3 flex min-w-0 shrink-0 items-center justify-between gap-2">
          <h2 className="font-display min-w-0 break-words text-xl uppercase leading-tight min-[420px]:text-2xl">{props.title}</h2>
          <IconBtn label="Fechar" sfx="back" onClick={props.onClose}>
            <Icon name="x" />
          </IconBtn>
        </div>
        <div ref={scrollRef} data-modal-scroll className="modal-scroll min-h-0 flex-1">
          {props.children}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Ajuda contextual ----------------
   Explica, com a mesa atual, o que dá pra fazer agora: sua vez ou não,
   cartas jogáveis, comprar, recolher, coringa, pote e última vaza. */

function HelpModal(props: { room: Room; onRules: () => void; onA11y: () => void; onClose: () => void }) {
  const { room } = props;
  const myTurn = room.turnId === room.you.playerId && room.status === "playing";
  const turnPlayer = room.players.find((p) => p.id === room.turnId);
  const status = statusText(room, myTurn, turnPlayer);
  const options: string[] = [];
  const playableCards = room.you.hand.filter((c) => room.you.playableIds.includes(c.id));
  const jokerPlayable = playableCards.some((c) => c.suit === null);
  const finalTrick = room.status === "playing" && !!room.zeroedById && room.mode !== "sobrevivencia";

  if (room.status === "finished") {
    options.push("Fim da partida: revanche ou encerrar.");
  } else if (room.you.spectating) {
    options.push("Assistindo — você joga na próxima.");
  } else if (!myTurn) {
    options.push(
      turnPlayer
        ? `Vez de ${turnPlayer.name}${turnPlayer.isBot ? " (robô)" : ""}.`
        : "Aguardando a próxima jogada.",
    );
    if (room.pendingCollectorId) {
      const passer = room.players.find((x) => x.id === room.pendingCollectorId);
      if (passer)
        options.push(`${passer.id === room.you.playerId ? "Você passou" : `${passer.name} passou`} sem o naipe.`);
    }
    if (room.ledSuit) options.push(`Naipe da vaza: ${SUIT_NAME[room.ledSuit]} ${SUIT_GLYPH[room.ledSuit]}.`);
    if (room.potCount > 0) options.push(`Pote: ${room.potCount} cartas.`);
  } else {
    if (room.you.forcedCardId) {
      const forced = room.you.hand.find((c) => c.id === room.you.forcedCardId);
      options.push(`Jogue a carta destacada${forced ? ` (${cardName(forced)})` : ""}.`);
    } else if (room.trick.length === 0) {
      options.push(
        room.potCount > 0
          ? `Você abre. Pote: ${room.potCount} cartas.`
          : "Você abre: sua carta define o naipe.",
      );
      if (playableCards.length > 0) options.push(`Na sua mão: ${playableCards.map(cardName).join(", ")}.`);
    } else if (room.ledSuit === null) {
      options.push("Coringa abriu: a próxima carta define o naipe.");
      if (playableCards.length > 0) options.push(`Você pode jogar: ${playableCards.map(cardName).join(", ")}.`);
    } else {
      const suit = SUIT_NAME[room.ledSuit];
      if (room.you.canCollect) {
        const activeCount = room.players.filter((x) => !x.spectating).length;
        const owing = room.players.filter(
          (x) =>
            !x.spectating &&
            x.id !== room.you.playerId &&
            x.handCount > 0 &&
            !room.trick.some((t) => t.playerId === x.id) &&
            !room.passedIds.includes(x.id),
        ).length;
        options.push(
          activeCount >= 4 && !finalTrick
            ? `Sem ${suit} e sem baralho: recolha as cartas da mesa pra mão agora, sem ponto, e abra outra vaza pra todos jogarem.`
            : owing > 0
              ? `Sem ${suit} e sem baralho: passe a vez. Se ninguém depois tiver ${suit}, você recolhe pra mão, sem ponto.`
              : `Sem ${suit}: recolha a vaza pra mão, sem ponto.`,
        );
      }
      if (room.you.canDraw) {
        options.push(`Sem ${suit}: compre até achar e jogue essa carta.`);
      }
      const suitCards = playableCards.filter((c) => c.suit === room.ledSuit);
      if (suitCards.length > 0) {
        options.push(`Jogue ${suit}: ${suitCards.map(cardName).join(", ")}.`);
      }
      if (jokerPlayable) {
        options.push("Coringa: opcional, vence tudo.");
      }
      if (room.mode === "duplas") {
        const partner = room.players.find((p) => p.id !== room.you.playerId && p.team !== null && p.team === room.players.find((x) => x.id === room.you.playerId)?.team);
        const partnerPlay = partner ? room.trick.find((t) => t.playerId === partner.id) : undefined;
        const topRank = Math.max(0, ...room.trick.filter((t) => t.card.suit === room.ledSuit || t.card.suit === null).map((t) => t.card.rank));
        if (partner && partnerPlay && partnerPlay.card.rank >= topRank) {
          options.push(`${partner.name} já ganha: jogue a menor.`);
        } else if (partner) {
          options.push("Pontos são da dupla.");
        }
      }
      if (room.potCount > 0) options.push(`Pote: ${room.potCount} cartas.`);
    }
    if (finalTrick) options.push("Última vaza.");
    options.push(`${room.turnMs / 1000}s por jogada.`);
  }

  return (
    <Modal title="Ajuda" onClose={props.onClose}>
      <p
        role="status"
        className="font-display rounded-2xl px-4 py-3 text-center text-base leading-snug"
        style={{ background: myTurn ? "var(--accent)" : "#ffffff", color: myTurn ? "var(--accent-ink)" : "#141414", border: "2.5px solid var(--ink-line)" }}
      >
        {status}
      </p>
      <ul className="mt-3 space-y-2">
        {options.map((text, i) => (
          <li key={i} className="rounded-2xl p-3.5 text-sm font-medium leading-relaxed" style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff", color: "var(--ink-soft)" }}>
            {text}
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 min-[420px]:gap-2.5">
        <button
          type="button"
          onClick={props.onRules}
          className="comic-btn font-display min-w-0 break-words rounded-2xl px-2.5 py-3 text-sm uppercase leading-tight min-[420px]:px-4 min-[420px]:text-base"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          Regras
        </button>
        <button
          type="button"
          onClick={props.onA11y}
          className="comic-btn font-display min-w-0 break-words rounded-2xl px-2.5 py-3 text-sm uppercase leading-tight min-[420px]:px-4 min-[420px]:text-base"
          style={{ background: "#ffffff", color: "#141414" }}
        >
          Configurações
        </button>
      </div>
    </Modal>
  );
}

/* ---------------- Acessibilidade e configurações ----------------
   Fonte em três tamanhos e contraste reforçado (texto em negrito, bem
   mais visível) valem no jogo todo e ficam guardados no aparelho. Na
   partida, tudo se reúne no menu da engrenagem. */

function ToggleRow(props: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.value}
      aria-label={`${props.label}: ${props.value ? "ligado" : "desligado"}`}
      onClick={() => props.onChange(!props.value)}
      className="flex w-full items-center gap-3 rounded-2xl p-4 text-left"
      style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
    >
      <span className="min-w-0 flex-1">
        <span className="font-display block text-base">{props.label}</span>
      </span>
      <span
        aria-hidden
        className="relative h-8 w-14 shrink-0 rounded-full"
        style={{ background: props.value ? "var(--accent)" : "#e7e0cf", border: "2.5px solid var(--ink-line)" }}
      >
        <span
          className="absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full"
          style={{
            left: props.value ? 28 : 4,
            background: props.value ? "var(--accent-ink)" : "#ffffff",
            border: "2.5px solid var(--ink-line)",
            transition: "left 0.15s ease",
          }}
        />
      </span>
    </button>
  );
}

function FontScalePicker(props: { value: FontScale; onChange: (v: FontScale) => void }) {
  const options: { id: FontScale; label: string }[] = [
    { id: "normal", label: "Normal" },
    { id: "grande", label: "Grande" },
    { id: "muito-grande", label: "Muito grande" },
  ];
  return (
    <div
      className="rounded-2xl p-4"
      style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
      role="group"
      aria-label="Tamanho da fonte do jogo"
    >
      <span className="font-display block text-base">Tamanho da fonte</span>
      <div className="mt-3 grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2">
        {options.map((opt, i) => {
          const selected = props.value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={selected}
              aria-label={`Fonte ${opt.label.toLowerCase()}${selected ? " (atual)" : ""}`}
              onClick={() => props.onChange(opt.id)}
              className="comic-btn flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2.5"
              style={{
                background: selected ? "var(--accent)" : "#ffffff",
                color: selected ? "var(--accent-ink)" : "#141414",
              }}
            >
              <span aria-hidden className="font-display leading-none" style={{ fontSize: 17 + i * 6 }}>
                Aa
              </span>
              <span className="text-center text-xs font-black leading-tight">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Menu de volumes: botões, interface e efeitos do jogo, cada um com
 *  seu slider. Aplica na hora (com amostra ao arrastar) e fica salvo
 *  neste aparelho. */
function VolumeSliders({ soundOn }: { soundOn: boolean }) {
  const [volumes, setVolumes] = useState(getVolumes);
  const lastPreview = useRef(0);
  const rows: { id: VolumeCategory; label: string }[] = [
    { id: "botoes", label: "Botões" },
    { id: "interface", label: "Interface" },
    { id: "efeitos", label: "Efeitos do jogo" },
  ];
  const change = (cat: VolumeCategory, pct: number) => {
    const v = pct / 100;
    setVolume(cat, v);
    setVolumes((prev) => ({ ...prev, [cat]: v }));
    const now = performance.now();
    if (soundOn && now - lastPreview.current > 220) {
      lastPreview.current = now;
      previewVolume(cat);
    }
  };
  return (
    <div
      className="rounded-2xl p-4"
      style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
      role="group"
      aria-label="Volumes do jogo"
    >
      <span className="font-display block text-base">Volumes</span>
      <div className="mt-2 space-y-3">
        {rows.map((r) => {
          const pct = Math.round(volumes[r.id] * 100);
          return (
            <div key={r.id}>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={`vol-${r.id}`} className="text-sm font-black">
                  {r.label}
                </label>
                <span className="text-sm font-black tabular-nums" aria-hidden>
                  {pct}%
                </span>
              </div>
              <input
                id={`vol-${r.id}`}
                type="range"
                min={0}
                max={100}
                step={1}
                value={pct}
                aria-label={`Volume: ${r.label.toLowerCase()}`}
                onChange={(e) => change(r.id, Number(e.target.value))}
                className="vol-slider mt-1 w-full"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function A11yModal(props: {
  soundOn: boolean;
  contrastHigh: boolean;
  fontScale: FontScale;
  nightMode: boolean;
  onContrast: (v: boolean) => void;
  onFontScale: (v: FontScale) => void;
  onNightMode: (v: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Configurações" onClose={props.onClose}>
      <div className="space-y-2.5">
        <VolumeSliders soundOn={props.soundOn} />
        <FontScalePicker value={props.fontScale} onChange={props.onFontScale} />
        <ToggleRow
          label="Contraste reforçado"
          value={props.contrastHigh}
          onChange={props.onContrast}
        />
        <ToggleRow
          label="Modo noturno (leitura)"
          value={props.nightMode}
          onChange={props.onNightMode}
        />
      </div>
    </Modal>
  );
}

/* Menu da engrenagem na partida: placar, estilo, som, fonte, contraste, modo noturno,
   ajuda, compartilhar e sair — tudo num lugar só, topo da mesa limpo. */
function SettingsModal(props: {
  room: Room;
  soundOn: boolean;
  onToggleSound: () => void;
  contrastHigh: boolean;
  onContrast: (v: boolean) => void;
  fontScale: FontScale;
  onFontScale: (v: FontScale) => void;
  nightMode: boolean;
  onNightMode: (v: boolean) => void;
  onScore: () => void;
  onThemes: () => void;
  onHelp: () => void;
  onShare: () => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const row = (label: string, icon: React.ReactNode, onClick: () => void, danger = false) => (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl p-3.5 text-left"
      style={{
        border: "2.5px solid var(--ink-line)",
        background: danger ? "#d92b3a" : "#ffffff",
        color: danger ? "#ffffff" : "#141414",
      }}
    >
      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span className="font-display min-w-0 flex-1 text-base leading-tight">{label}</span>
    </button>
  );
  return (
    <Modal title="Configurações" onClose={props.onClose}>
      <div className="space-y-2.5">
        {row("Placar e histórico", <TrophyArt size={34} />, props.onScore)}
        {row("Estilo do jogo", <Icon name="layers" size={24} />, props.onThemes)}
        <ToggleRow
          label="Sons do jogo"
          value={props.soundOn}
          onChange={() => props.onToggleSound()}
        />
        <VolumeSliders soundOn={props.soundOn} />
        <FontScalePicker value={props.fontScale} onChange={props.onFontScale} />
        <ToggleRow
          label="Contraste reforçado"
          value={props.contrastHigh}
          onChange={props.onContrast}
        />
        <ToggleRow
          label="Modo noturno (leitura)"
          value={props.nightMode}
          onChange={props.onNightMode}
        />
        {row("Ajuda e regras", <Icon name="help" size={24} />, props.onHelp)}
        {row(`Compartilhar sala · ${props.room.code}`, <Icon name="share" size={24} />, props.onShare)}
        {row(
          props.room.status === "playing" ? "Sair da partida" : "Encerrar e sair",
          <Icon name="x" size={24} />,
          props.onLeave,
          true,
        )}
      </div>
    </Modal>
  );
}

/* ---------------- Confirmar saída no meio da partida ---------------- */

function ConfirmLeaveModal(props: {
  spectating: boolean;
  otherHumans: number;
  isHost: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const solo = props.otherHumans === 0;
  return (
    <Modal title={props.spectating ? "Parar de assistir?" : "Sair da partida?"} onClose={props.onCancel} centered>
      <p className="mb-4 text-base font-semibold leading-snug">
        {solo ? "A sala será apagada." : "Um robô assume o seu lugar."}
      </p>
      <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3">
        <button
          type="button"
          data-sfx="back"
          data-nav-primary="true"
          onClick={props.onCancel}
          className="comic-btn font-display min-h-16 min-w-0 break-words rounded-2xl px-3 py-4 text-lg uppercase leading-tight min-[420px]:px-4 min-[420px]:text-xl"
          style={{ background: "#ffffff", color: "#141414" }}
        >
          Cancelar
        </button>
        <button
          type="button"
          data-sfx="back"
          disabled={props.busy}
          onClick={props.onConfirm}
          aria-label="Confirmar: sair da partida"
          className="comic-btn font-display min-h-16 min-w-0 break-words rounded-2xl px-3 py-4 text-lg uppercase leading-tight disabled:opacity-50 min-[420px]:px-4 min-[420px]:text-xl"
          style={{ background: "#d92b3a", color: "#ffffff" }}
        >
          {props.busy ? "Saindo…" : "Sair"}
        </button>
      </div>
    </Modal>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  const rules: string[] = [
    "Siga o naipe. A maior carta leva a vaza.",
    "Cada carta vale 1 ponto. Quem somar mais, vence.",
    "Sem o naipe? Compre até achar — e jogue essa carta.",
    "Coringa: opcional e vence qualquer carta.",
    "Empate na maior carta: tudo acumula no pote.",
    "Depois de cada vaza, todos compram 1 carta.",
    "Zerou a mão? Última vaza e a partida acaba.",
    "Sem baralho/sem naipe: recolher não dá ponto — as cartas vão pra sua mão (pontinho dourado). Carta do pontinho recolhida de novo sai de jogo, também sem ponto.",
    "Com 4+ jogadores, recolhe na hora e abre outra vaza pra todos jogarem. Com 2–3, passa e só recolhe se ninguém depois tiver o naipe.",
    "15s por jogada (7s no relâmpago). Estourou, joga automático.",
    "Baralhos: de 1 a 4 em qualquer modo — com 1 baralho a partida acaba bem mais rápido.",
  ];
  const modes: [string, string][] = [
    ["Duplas 2×2", "parceiros frente a frente, pontos da dupla."],
    ["Sem coringa", "sem coringas no baralho."],
    ["Coringa Maluco", "coringa levado vale 2 pontos."],
    ["Partida curta", "1 baralho, mão de 5."],
    ["Sobrevivência", "zerar elimina; último com cartas vence."],
    ["Campeonato", "você escolhe quantas partidas e se ganha por rounds (mais partidas vencidas) ou somatória de pontos."],
  ];
  return (
    <Modal title="Como jogar" onClose={onClose}>
      <ul className="space-y-1.5">
        {rules.map((line) => (
          <li
            key={line}
            className="rounded-2xl px-3.5 py-2.5 text-[15px] font-bold leading-snug"
            style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
          >
            {line}
          </li>
        ))}
      </ul>
      <h3 className="font-display mt-4 text-base uppercase tracking-wide">Modos</h3>
      <ul className="mt-1.5 space-y-1 text-[15px] font-semibold leading-snug">
        {modes.map(([name, line]) => (
          <li key={name}>
            <span className="font-black">{name}:</span> {line}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function ScoreModal(props: { room: Room; onConvert: (id: string) => void; onClose: () => void }) {
  const { room } = props;
  const ranked = [...room.players].sort((a, b) => b.pile - a.pile);
  const lastWinner = room.lastTrick ? room.players.find((p) => p.id === room.lastTrick?.winnerId) : undefined;
  const teamTotals: [number, number] = [0, 0];
  for (const p of room.players) if (p.team === 0 || p.team === 1) teamTotals[p.team] += p.pile;
  return (
    <Modal title={`Placar · ${modeMeta(room.mode).name}`} onClose={props.onClose}>
      {room.mode === "duplas" && (
        <div className="mb-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 min-[420px]:gap-2.5" aria-label="Placar das duplas">
          {[0, 1].map((team) => (
            <div
              key={team}
              className="rounded-2xl px-3 py-2 text-center"
              style={{ border: "2.5px solid var(--ink-line)", background: team === 0 ? "var(--accent)" : "var(--accent2)", color: team === 0 ? "var(--accent-ink)" : "#ffffff" }}
            >
              <div className="font-display text-sm uppercase">Dupla {team === 0 ? "A" : "B"}</div>
              <div className="text-xs font-bold">
                {room.players.filter((p) => p.team === team).map((p) => p.name).join(" + ")}
              </div>
              <div className="font-display text-xl">{teamTotals[team]} pontos</div>
            </div>
          ))}
        </div>
      )}
      {room.mode === "campeonato" && (
        <section className="mb-3 rounded-2xl p-3" aria-label="Tabela do campeonato" style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}>
          <h3 className="font-display text-sm uppercase tracking-wide">
            Campeonato · {room.champMatchesDone}/{room.championshipMatches} partidas somadas ·{" "}
            {champWinModeLabel(room.champWinMode)}
          </h3>
          <ol className="mt-1.5 space-y-1 text-sm font-bold">
            {[...room.players]
              .sort((a, b) => champSort(a, b, room.champWinMode))
              .map((p, i) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="font-display w-6 text-center">{i + 1}º</span>
                  <Avatar player={p} size={22} />
                  <span className="min-w-0 flex-1 truncate">
                    {p.name}
                    {p.id === room.you.playerId ? " (você)" : ""}
                  </span>
                  <span>
                    {room.champWinMode === "rounds"
                      ? `${p.champWins} ${p.champWins === 1 ? "round" : "rounds"} · ${p.champPoints} pontos`
                      : `${p.champPoints} pontos · ${p.champWins} ${p.champWins === 1 ? "round" : "rounds"}`}
                  </span>
                </li>
              ))}
          </ol>
        </section>
      )}
      {room.mode === "sobrevivencia" && room.status === "playing" && (
        <p className="mb-3 rounded-2xl px-3 py-2 text-sm font-bold" role="status" style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}>
          Ainda com cartas:{" "}
          {room.players.filter((p) => !p.spectating && !p.eliminated && p.handCount > 0).map((p) => p.name).join(", ") || "ninguém"}
          {room.players.some((p) => p.eliminated) &&
            ` · fora: ${room.players.filter((p) => p.eliminated).map((p) => p.name).join(", ")}`}
        </p>
      )}
      <ol className="space-y-1.5">
        {ranked.map((p, i) => (
          <li
            key={p.id}
            className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl px-2.5 py-2 min-[420px]:gap-2.5 min-[420px]:px-3"
            style={{
              border: "2.5px solid var(--ink-line)",
              background: "#ffffff",
              boxShadow: `inset 6px 0 0 ${avatarColor(p)}`,
            }}
          >
            <span className="font-display w-6 text-center">{i + 1}º</span>
            <Avatar player={p} size={32} />
            <span className="min-w-0 flex-1 truncate font-bold">
              {p.name}
              {p.id === room.you.playerId ? " (você)" : ""}
              {p.isBot ? " · robô" : ""}
              {p.spectating ? " · assistindo" : ""}
              {room.mode === "duplas" && p.team !== null ? ` · dupla ${p.team === 0 ? "A" : "B"}` : ""}
              {p.eliminated ? " · fora" : ""}
            </span>
            <span className="shrink-0 text-sm font-black">{p.pile} pontos</span>
            <span className="hidden shrink-0 text-xs font-semibold sm:inline" style={{ color: "var(--muted)" }}>
              mão {p.handCount}
            </span>
            {room.you.isHost && !p.isBot && p.id !== room.you.playerId && room.status === "playing" && (
              <button
                type="button"
                onClick={() => props.onConvert(p.id)}
                aria-label={`Transformar ${p.name} em robô`}
                className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black"
                style={{ border: "2px solid var(--ink-line)", background: "#ffffff", color: "var(--muted)" }}
              >
                virar robô
              </button>
            )}
          </li>
        ))}
      </ol>

      {room.lastTrick && (
        <section className="mt-5">
          <h3 className="font-display">
            {room.lastTrick.tied
              ? lastWinner
                ? room.endSummary?.tiedFinalTrick && room.endSummary.finalTrickPoints > 0
                  ? `Última vaza (${room.lastTrick.number}) — empate na maior carta; ela (${room.endSummary.finalTrickPoints})${room.endSummary.potPoints > 0 ? ` + o pote (${room.endSummary.potPoints})` : ""} ficou com ${lastWinner.name}, que jogou a maior primeiro`
                  : `Última vaza (${room.lastTrick.number}) — empate na maior carta; o pote de ${room.lastTrick.potCardCount} cartas ficou com ${lastWinner.name}, que jogou a maior primeiro`
                : `Última vaza (${room.lastTrick.number}) — empate na maior carta: pote de ${room.lastTrick.potCardCount} cartas em jogo`
              : room.lastTrick.collected
                ? `Última vaza (${room.lastTrick.number}) — ${lastWinner?.name} recolheu${room.lastTrick.toHandCount > 0 ? ` ${room.lastTrick.toHandCount} pra mão` : " e a carta saiu de jogo"}, sem ponto`
                : `Última vaza (${room.lastTrick.number}) — ${lastWinner?.name} levou (+${room.lastTrick.potCards} pontos)`}
          </h3>
          <div className="mt-2 flex flex-wrap gap-2.5">
            {room.lastTrick.plays.map((play) => {
              const p = room.players.find((x) => x.id === play.playerId);
              return (
                <figure key={play.card.id} className="flex flex-col items-center gap-1">
                  <SizedCard width={46}>
                    <CardFace card={play.card} />
                  </SizedCard>
                  <figcaption
                    className="whitespace-nowrap text-[11px] font-black"
                    style={{ color: play.playerId === room.lastTrick?.winnerId ? "var(--danger)" : "var(--muted)" }}
                  >
                    {p?.name}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      <section className="mt-5">
        <h3 className="font-display">Histórico da mesa</h3>
        <ul className="mt-2 space-y-1.5 text-sm font-medium" style={{ color: "var(--ink-soft)" }}>
          {[...room.events].reverse().slice(0, 18).map((ev) => (
            <li key={ev.id} className="rounded-xl px-3 py-1.5" style={{ border: "2px solid rgba(20,20,20,0.25)", background: "#ffffff" }}>
              {cleanEventText(ev.text)}
            </li>
          ))}
        </ul>
      </section>
    </Modal>
  );
}
