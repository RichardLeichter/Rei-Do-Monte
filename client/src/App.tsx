import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  CardBack,
  CardFace,
  CrownMark,
  Lightning,
  SizedCard,
  SUIT_GLYPH,
  SUIT_NAME,
  cardName,
  type CardData
} from "./Card";
import { setSoundEnabled, sfx, soundEnabled } from "./sound";
import { storageGet, storageRemove, storageSet } from "./storage";

const FIELDS = { createRoom: { name: {} } };

type Room = ApiResponse<typeof api, "getRoom">["room"];
type Player = Room["players"][number];
type ThemeId = Room["theme"];

const THEME_META: { id: ThemeId; name: string; short: string; desc: string }[] = [
  { id: "monte", name: "Tubarão Pop", short: "Pop", desc: "Azul vivo, rosa chiclete e raio amarelo" },
  { id: "marmore", name: "Rosa Elétrico", short: "Rosa", desc: "Rosa chapado com azul e amarelo" },
  { id: "taverna", name: "Raio Amarelo", short: "Raio", desc: "Amarelo chapado, rosa e tinta preta" },
  { id: "neon", name: "Noite Pop", short: "Noite", desc: "Azul-marinho, rosa e amarelo" },
  { id: "pergaminho", name: "Papel Pop", short: "Papel", desc: "Creme de papel com azul e rosa" },
];
/** Textos antigos salvos com emoji viram texto limpo na tela. */
function cleanEventText(text: string): string {
  const cleaned = text.replace(/[\u{1F000}-\u{1FAFF}\u{2764}\u{FE0F}\u{265B}\u{265E}]/gu, "").trim();
  return cleaned || "Boa!";
}

interface Session {
  code: string;
  token: string;
}

function loadSession(): Session | null {
  try {
    const raw = storageGet("rei-sessao");
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

type TurnSeconds = 7 | 15;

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

export function App() {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [name, setName] = useState(() => storageGet("rei-nome") ?? "");
  const [homeTheme, setHomeTheme] = useState<ThemeId>("monte");
  const [themePref, setThemePref] = useState<string>(() => storageGet("rei-tema") ?? "sala");
  const [toast, setToast] = useState("");
  const [showRules, setShowRules] = useState(false);
  const [showThemes, setShowThemes] = useState(false);
  const [showScore, setShowScore] = useState(false);
  const [soundOn, setSoundOn] = useState(soundEnabled());
  const toastTimer = useRef<number | undefined>(undefined);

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
    retry: false,
  });
  const room = roomQuery.data?.room;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["room", session?.code] });

  const enterRoom = (code: string, token: string) => {
    const s = { code, token };
    storageSet("rei-sessao", JSON.stringify(s));
    storageSet("rei-nome", name.trim());
    setSession(s);
  };
  const exitToHome = () => {
    storageRemove("rei-sessao");
    setSession(null);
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
    mutationFn: (args: { maxPlayers: number; decks: number; quickBots: number; turnSeconds: TurnSeconds }) =>
      api.createRoom({ name: name.trim(), theme: homeTheme, ...args }),
    onSuccess: (r) => {
      sfx.shuffle();
      enterRoom(r.code, r.token);
    },
    onError: mutationError,
  });
  const joinRoom = useMutation({
    mutationFn: (code: string) => api.joinRoom({ code: code.trim().toUpperCase(), name: name.trim() }),
    onSuccess: (r) => {
      showToast(r.spectating ? "Você entrou assistindo — joga na próxima partida!" : r.rejoined ? "Bem-vindo de volta à mesa!" : "Você entrou na sala!");
      enterRoom(r.code, r.token);
    },
    onError: mutationError,
  });

  const roomArgs = { code: session?.code ?? "", token: session?.token ?? "" };
  const configure = useMutation({
    mutationFn: (args: { maxPlayers?: number; decks?: number; theme?: ThemeId; turnSeconds?: TurnSeconds }) =>
      api.configureRoom({ ...roomArgs, ...args }),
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
  const backToLobby = useMutation({ mutationFn: () => api.backToLobby(roomArgs), onSuccess: okOrToast, onError: mutationError });
  const convertToBot = useMutation({
    mutationFn: (playerId: string) => api.convertToBot({ ...roomArgs, playerId }),
    onSuccess: okOrToast,
    onError: mutationError,
  });
  const leaveRoom = useMutation({
    mutationFn: () => api.leaveRoom(roomArgs),
    onSuccess: exitToHome,
    onError: () => exitToHome(),
  });
  const moveInFlight = useRef(false);
  const playCard = useMutation({
    mutationFn: (cardId: string) => {
      const actionId = newActionId();
      return withRetry(() => api.playCard({ ...roomArgs, cardId, actionId }));
    },
    onSuccess: (r) => {
      if (r.ok) sfx.play();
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
        sfx.draw();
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
      if (r.ok) sfx.trickWin();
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
    if (turnIsBot) {
      const t = window.setTimeout(fire, 180);
      return () => window.clearTimeout(t);
    }
    if (deadlineAt !== null) {
      const wait = Math.max(0, deadlineAt - Date.now()) + 60;
      const t = window.setTimeout(fire, wait);
      return () => window.clearTimeout(t);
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
    prevStatus.current = room.status;
    for (const ev of room.events) {
      if (ev.id <= lastEventId.current) continue;
      lastEventId.current = ev.id;
      if (ev.kind === "joker") {
        sfx.joker();
      } else if (ev.kind === "tie") {
        sfx.joker();
      } else if (ev.kind === "trick") {
        if (ev.playerId === room.you.playerId) sfx.trickWin();
        else sfx.flip();
      } else if (ev.kind === "win") {
        if (room.winners.includes(room.you.playerId)) sfx.fanfare();
      } else if (ev.kind === "play" && ev.playerId !== room.you.playerId) sfx.flip();
    }
  }, [room]);

  const effectiveTheme: ThemeId =
    session && room
      ? themePref !== "sala"
        ? (themePref as ThemeId)
        : room.theme
      : homeTheme;

  const pickTheme = (theme: ThemeId) => {
    sfx.click();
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
    setThemePref("sala");
    storageSet("rei-tema", "sala");
    setShowThemes(false);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) sfx.click();
  };

  // Na mesa o jogo é preso à tela: nada de rolagem vazia embaixo.
  const inGame = !!session && !!room && room.status !== "lobby";
  return (
    <div
      data-theme={effectiveTheme}
      className={inGame ? "pop-page overflow-hidden" : "pop-page min-h-screen"}
      style={inGame ? { height: "100dvh", overscrollBehavior: "none" } : undefined}
    >
      <div aria-hidden style={{ height: "env(safe-area-inset-top)", background: "var(--page)" }} />
      {!session && (
        <Home
          name={name}
          setName={setName}
          theme={homeTheme}
          onPickTheme={pickTheme}
          onQuick={(bots, decks, turnSeconds) =>
            createRoom.mutate({ maxPlayers: bots + 1, decks, quickBots: bots, turnSeconds })
          }
          onCreate={(maxPlayers, decks, turnSeconds) =>
            createRoom.mutate({ maxPlayers, decks, quickBots: 0, turnSeconds })
          }
          onJoin={(code) => joinRoom.mutate(code)}
          busy={createRoom.isPending || joinRoom.isPending}
          onRules={() => setShowRules(true)}
          soundOn={soundOn}
          onToggleSound={toggleSound}
        />
      )}

      {session && roomQuery.isPending && (
        <main className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-6 text-center">
          <div>
            <Lightning size={40} />
          </div>
          <p className="font-display text-lg">Entrando na sala {session.code}…</p>
        </main>
      )}

      {session && roomQuery.isError && !room && (
        <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
          <CrownMark size={72} />
          <p className="font-semibold">{roomQuery.error instanceof Error ? roomQuery.error.message : "Não deu pra entrar na sala."}</p>
          <button
            type="button"
            onClick={exitToHome}
            className="comic-btn font-display rounded-2xl px-6 py-3 text-lg"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            Voltar ao início
          </button>
        </main>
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
          onScore={() => setShowScore(true)}
          onThemes={() => setShowThemes(true)}
          onRules={() => setShowRules(true)}
          onLeave={() => leaveRoom.mutate()}
          onRematch={() => startGame.mutate()}
          onLobby={() => backToLobby.mutate()}
          soundOn={soundOn}
          onToggleSound={toggleSound}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showThemes && (
        <ThemeModal
          current={effectiveTheme}
          inRoom={!!session}
          isHost={room?.you.isHost ?? false}
          followingRoom={themePref === "sala"}
          onPick={pickTheme}
          onFollowRoom={followRoomTheme}
          onClose={() => setShowThemes(false)}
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
  );
}

/* ---------------- Ícones ---------------- */

type IconName = "trophy" | "layers" | "volume" | "volume-x" | "help" | "x" | "check";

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
    case "trophy":
      return (
        <svg {...common}>
          <path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0V4Z" />
          <path d="M7 6H4a1 1 0 0 0-1 1c0 2 1.8 3.5 4 3.5M17 6h3a1 1 0 0 1 1 1c0 2-1.8 3.5-4 3.5" />
        </svg>
      );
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
    case "check":
      return (
        <svg {...common}>
          <path d="m4.5 12.5 5 5 10-11" />
        </svg>
      );
  }
}

function IconBtn(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className="comic-chip flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10"
    >
      {props.children}
    </button>
  );
}

/* ---------------- Home: menu simples e direto ---------------- */

type HomeMode = "quick" | "create" | "join";

function Home(props: {
  name: string;
  setName: (n: string) => void;
  theme: ThemeId;
  onPickTheme: (t: ThemeId) => void;
  onQuick: (bots: number, decks: number, turnSeconds: TurnSeconds) => void;
  onCreate: (maxPlayers: number, decks: number, turnSeconds: TurnSeconds) => void;
  onJoin: (code: string) => void;
  busy: boolean;
  onRules: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}) {
  const [mode, setMode] = useState<HomeMode>("quick");
  const [bots, setBots] = useState(3);
  const [quickDecks, setQuickDecks] = useState(2);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [decks, setDecks] = useState(2);
  const [code, setCode] = useState("");
  const [nameError, setNameError] = useState("");
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(15);

  const withName = (fn: () => void) => {
    if (!props.name.trim()) {
      setNameError("Escolha um nome para jogar.");
      return;
    }
    setNameError("");
    fn();
  };

  const modes: { id: HomeMode; label: string }[] = [
    { id: "quick", label: "Jogar agora" },
    { id: "create", label: "Criar sala" },
    { id: "join", label: "Entrar" },
  ];

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-safe pt-3">
      {/* topo */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display title-pop text-[30px] leading-none sm:text-5xl">
            Rei do Monte
          </h1>
          <p className="mt-1.5 max-w-[300px] text-[13px] font-semibold leading-snug" style={{ color: "var(--page-dim)" }}>
            Siga o naipe, guarde o coringa e some mais pontos — cada carta vale 1 ponto. Quem zerar a mão encerra a partida. De 2 a 6 jogadores.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex gap-2">
            <IconBtn label="Como jogar" onClick={props.onRules}>
              <Icon name="help" />
            </IconBtn>
            <IconBtn label={props.soundOn ? "Desligar sons" : "Ligar sons"} onClick={props.onToggleSound}>
              <Icon name={props.soundOn ? "volume" : "volume-x"} />
            </IconBtn>
          </div>
          <div aria-hidden className="mt-1 flex items-end pr-1">
            <div style={{ marginRight: -10 }}>
              <SizedCard width={32}>
                <CardBack />
              </SizedCard>
            </div>
            <div>
              <SizedCard width={37}>
                <CardFace card={{ id: "hero-a", suit: "spades", rank: 14 }} />
              </SizedCard>
            </div>
          </div>
        </div>
      </div>

      {/* nome */}
      <div className="mt-2">
        <span className="font-display block text-sm uppercase tracking-wide">Seu nome na mesa</span>
        <input
          {...FIELDS.createRoom.name}
          aria-label="Seu nome na mesa"
          value={props.name}
          onChange={(e) => {
            props.setName(e.target.value);
            if (e.target.value.trim()) setNameError("");
          }}
          placeholder="Ex.: Richard"
          className="comic-input mt-1 w-full px-4 py-2 text-lg font-semibold"
        />
        {nameError && (
          <span role="alert" className="mt-1.5 block text-sm font-bold" style={{ color: "var(--page-ink)" }}>
            {nameError}
          </span>
        )}
      </div>

      {/* modos */}
      <div className="comic-panel mt-2 p-1.5" role="tablist" aria-label="Modo de jogo">
        <div className="grid grid-cols-3 gap-1.5">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className="font-display rounded-xl px-2 py-2 text-[15px] transition-colors"
              style={
                mode === m.id
                  ? { background: "var(--ink-line)", color: "var(--accent)" }
                  : { background: "transparent", color: "var(--panel-ink)" }
              }
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <section key={mode} className="comic-panel anim-pop-in mt-2 p-3 sm:p-5" aria-label={modes.find((m) => m.id === mode)?.label}>
        {mode === "quick" && (
          <>
            <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
              Partida rápida contra robôs.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Stepper label="Robôs" value={bots} min={1} max={5} onChange={setBots} />
              <Stepper label="Baralhos" value={quickDecks} min={2} max={4} onChange={setQuickDecks} />
            </div>
            <RitmoPicker value={turnSeconds} onChange={setTurnSeconds} />
            <button
              type="button"
              disabled={props.busy}
              onClick={() => withName(() => props.onQuick(bots, quickDecks, turnSeconds))}
              className="comic-btn font-display mt-3 w-full rounded-2xl py-2.5 text-xl uppercase tracking-wide disabled:opacity-50"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              {props.busy ? "Abrindo…" : "Jogar agora"}
            </button>
          </>
        )}
        {mode === "create" && (
          <>
            <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
              Você recebe um código curto pra mandar pros amigos. Robôs podem completar a mesa.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Stepper label="Jogadores" value={maxPlayers} min={2} max={6} onChange={setMaxPlayers} />
              <Stepper label="Baralhos" value={decks} min={2} max={4} onChange={setDecks} />
            </div>
            <RitmoPicker value={turnSeconds} onChange={setTurnSeconds} />
            <button
              type="button"
              disabled={props.busy}
              onClick={() => withName(() => props.onCreate(maxPlayers, decks, turnSeconds))}
              className="comic-btn font-display mt-3 w-full rounded-2xl py-2.5 text-xl uppercase tracking-wide disabled:opacity-50"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              {props.busy ? "Criando…" : "Criar sala"}
            </button>
          </>
        )}
        {mode === "join" && (
          <>
            <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
              Digite o código que seu amigo mandou.
            </p>
            <div className="mt-3 flex gap-2.5">
              <input
                aria-label="Código da sala"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
                placeholder="ABC12"
                className="comic-input font-display min-w-0 flex-1 px-4 py-3 text-center text-2xl tracking-[0.3em]"
              />
              <button
                type="button"
                disabled={props.busy || code.length < 4}
                onClick={() => withName(() => props.onJoin(code))}
                className="comic-btn font-display rounded-2xl px-6 py-3 text-lg uppercase disabled:opacity-50"
                style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
              >
                Entrar
              </button>
            </div>
            <p className="mt-3 text-xs font-medium leading-relaxed" style={{ color: "var(--muted)" }}>
              Caiu da partida? Reabra o jogo no mesmo aparelho pra voltar ao seu lugar. A partida já começou? Você entra assistindo e joga na próxima.
            </p>
          </>
        )}
      </section>

      {/* estilo */}
      <section className="mt-2" aria-label="Estilo do jogo">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-base uppercase tracking-wide">Estilo</h2>
          <span className="text-sm font-bold" style={{ color: "var(--page-dim)" }}>
            {THEME_META.find((t) => t.id === props.theme)?.name}
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-5 gap-2">
          {THEME_META.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => props.onPickTheme(t.id)}
              aria-label={`Estilo ${t.name}`}
              aria-pressed={props.theme === t.id}
              className="comic-panel relative flex flex-col items-center px-1 pb-1.5 pt-2 transition-transform active:scale-[0.97]"
              style={
                props.theme === t.id
                  ? { boxShadow: "inset 0 0 0 3px var(--ink-line), 2px 2px 0 rgba(10,10,10,0.8)", background: "#ffffff" }
                  : undefined
              }
            >
              <DeckPreview theme={t.id} width={23} />
              <span className="font-display mt-1.5 text-xs">{t.short}</span>
              {props.theme === t.id && (
                <span
                  aria-hidden
                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full"
                  style={{ background: "var(--accent)", border: "2.5px solid var(--ink-line)", color: "#141414" }}
                >
                  <Icon name="check" size={12} />
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      <footer className="mb-1 mt-2 text-center text-xs font-semibold" style={{ color: "var(--page-dim)" }}>
        Feito por{" "}
        <a href="https://github.com/RichardLeichter" target="_blank" rel="noreferrer" className="font-black underline">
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
      <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="group" aria-label="Tempo por jogada">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={props.value === o.value}
            onClick={() => props.onChange(o.value)}
            className="font-display rounded-xl px-2 py-1.5 text-sm"
            style={{
              border: "2.5px solid var(--ink-line)",
              background: props.value === o.value ? "var(--ink-line)" : "#ffffff",
              color: props.value === o.value ? "var(--accent)" : "var(--panel-ink)",
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stepper(props: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="rounded-2xl px-3 py-2" style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}>
      <div className="text-xs font-black uppercase tracking-wide" style={{ color: "var(--muted)" }}>{props.label}</div>
      <div className="mt-0.5 flex items-center justify-between">
        <button
          type="button"
          aria-label={`Diminuir ${props.label}`}
          disabled={props.value <= props.min}
          onClick={() => props.onChange(props.value - 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full text-xl font-black disabled:opacity-25"
          style={{ background: "var(--panel)", border: "2.5px solid var(--ink-line)" }}
        >
          −
        </button>
        <span className="font-display text-2xl">{props.value}</span>
        <button
          type="button"
          aria-label={`Aumentar ${props.label}`}
          disabled={props.value >= props.max}
          onClick={() => props.onChange(props.value + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full text-xl font-black disabled:opacity-25"
          style={{ background: "var(--panel)", border: "2.5px solid var(--ink-line)" }}
        >
          +
        </button>
      </div>
    </div>
  );
}

/* ---------------- Estilos ---------------- */

function DeckPreview({ theme, width }: { theme: ThemeId; width: number }) {
  return (
    <div data-theme={theme} aria-hidden className="flex items-end justify-center">
      <div style={{ marginRight: -width * 0.28 }}>
        <SizedCard width={width}>
          <CardBack />
        </SizedCard>
      </div>
      <div>
        <SizedCard width={width}>
          <CardFace card={{ id: "prev-a", suit: "hearts", rank: 14 }} />
        </SizedCard>
      </div>
    </div>
  );
}

function ThemeModal(props: {
  current: ThemeId;
  inRoom: boolean;
  isHost: boolean;
  followingRoom: boolean;
  onPick: (t: ThemeId) => void;
  onFollowRoom: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Estilo do jogo" onClose={props.onClose}>
      <p className="mb-3 text-sm font-medium" style={{ color: "var(--muted)" }}>
        {props.inRoom
          ? props.isHost
            ? "Como dono da sala, seu estilo vale pra mesa toda. Cada amigo ainda pode escolher o próprio."
            : "Escolha o seu estilo — só muda na sua tela."
          : "Escolha o estilo da sua próxima partida."}
      </p>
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {THEME_META.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => props.onPick(t.id)}
            aria-label={`Estilo ${t.name}`}
            aria-pressed={props.current === t.id}
            className="relative rounded-2xl p-3 text-left transition-transform active:scale-[0.98]"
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
                style={{ background: "var(--accent)", border: "2.5px solid var(--ink-line)", color: "#141414" }}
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
  onConfigure: (args: { maxPlayers?: number; decks?: number; turnSeconds?: TurnSeconds }) => void;
  onAddBot: () => void;
  onRemove: (id: string) => void;
  onStart: () => void;
  onLeave: () => void;
  onThemes: () => void;
  onRules: () => void;
  showToast: (m: string) => void;
}) {
  const { room } = props;
  const isHost = room.you.isHost;
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      props.showToast(`Código ${room.code} copiado! Manda pros amigos.`);
    } catch {
      props.showToast(`Código da sala: ${room.code}`);
    }
  };
  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10 pt-6">
      <div className="flex flex-col items-center text-center">
        <CrownMark size={64} />
        <h1 className="font-display title-pop mt-2 -rotate-1 text-4xl">Sala de espera</h1>
        <button
          type="button"
          onClick={copyCode}
          aria-label={`Copiar código da sala ${room.code}`}
          className="comic-btn font-display mt-4 rounded-3xl px-8 py-3 text-4xl tracking-[0.35em]"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          {room.code}
        </button>
        <p className="mt-2 text-sm font-semibold" style={{ color: "var(--page-dim)" }}>
          Toque no código pra copiar e mandar pros amigos.
        </p>
      </div>

      <section className="comic-panel mt-6 p-4" aria-label="Jogadores na sala">
        <h2 className="font-display text-base uppercase tracking-wide">
          Na mesa ({room.players.length}/{room.maxPlayers})
        </h2>
        <ul className="mt-3 space-y-2">
          {room.players.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-2xl px-3 py-2.5"
              style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
            >
              <Avatar player={p} size={38} />
              <span className="min-w-0 flex-1 truncate font-bold">
                {p.name}
                {p.id === room.you.playerId ? " (você)" : ""}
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
          {Array.from({ length: room.maxPlayers - room.players.length }).map((_, i) => (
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

      {isHost ? (
        <section className="comic-panel mt-4 p-4" aria-label="Configuração da partida">
          <div className="grid grid-cols-2 gap-3">
            <Stepper label="Jogadores" value={room.maxPlayers} min={Math.max(2, room.players.length)} max={6} onChange={(v) => props.onConfigure({ maxPlayers: v })} />
            <Stepper label="Baralhos" value={room.decks} min={2} max={4} onChange={(v) => props.onConfigure({ decks: v })} />
          </div>
          <RitmoPicker
            value={room.turnMs === 7000 ? 7 : 15}
            onChange={(v) => props.onConfigure({ turnSeconds: v })}
          />
          <button
            type="button"
            disabled={room.players.length < 2}
            onClick={props.onStart}
            className="comic-btn font-display mt-4 w-full rounded-2xl py-4 text-xl uppercase tracking-wide disabled:opacity-40"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            {room.players.length < 2 ? "Esperando pelo menos 2 jogadores" : "Começar a partida"}
          </button>
        </section>
      ) : (
        <p className="comic-panel mt-4 p-4 text-center text-sm font-semibold">
          {room.decks} baralhos · até {room.maxPlayers} jogadores · {room.turnMs / 1000}s por jogada
          {room.turnMs === 7000 ? " (relâmpago)" : ""}. Esperando o dono da sala começar…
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

const AVATAR_COLORS = ["#1296e0", "#ff6fa5", "#ffd21f", "#22b573", "#ff8a3d", "#7c5cff"];

function avatarColor(player: Player): string {
  if (player.isBot) return "#3a4152";
  let h = 0;
  for (const ch of player.name) h = (h * 31 + ch.charCodeAt(0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h] ?? "#1296e0";
}

function Avatar({ player, size }: { player: Player; size: number }) {
  const color = useMemo(() => avatarColor(player), [player]);
  return (
    <span
      aria-hidden
      className="font-display flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: player.isBot ? "#3a4152" : color,
        color: player.isBot ? "#ffffff" : color === "#ffd21f" ? "#141414" : "#ffffff",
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
  onScore: () => void;
  onThemes: () => void;
  onRules: () => void;
  onLeave: () => void;
  onRematch: () => void;
  onLobby: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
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
  // Coroa viva: quem está sozinho no topo dos pontos tinge a mesa de leve.
  const leaders = room.players.filter((p) => !p.spectating && maxPile > 0 && p.pile === maxPile);
  const soleLeader = leaders.length === 1 ? leaders[0] : undefined;

  const suitOrder: Record<string, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
  const hand = [...room.you.hand].sort((a, b) => {
    const sa = a.suit === null ? 4 : (suitOrder[a.suit] ?? 0);
    const sb = b.suit === null ? 4 : (suitOrder[b.suit] ?? 0);
    return sa - sb || a.rank - b.rank;
  });

  const status = statusText(room, myTurn, turnPlayer);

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
  const timePct = remainingMs === null ? 0 : Math.min(100, (remainingMs / room.turnMs) * 100);
  const urgent = remainingS !== null && remainingS <= 5;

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

  /* ---- Animação da vaza indo até o ganhador (ou pro pote, no empate) ---- */
  const rootRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const trickCardEls = useRef(new Map<string, HTMLElement>());
  const trickRects = useRef(new Map<string, { x: number; y: number; w: number }>());
  // Guarda onde cada carta da vaza está na tela, pra voar dali quando resolver.
  useLayoutEffect(() => {
    for (const [id, el] of trickCardEls.current) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) trickRects.current.set(id, { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width });
    }
  });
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
    const extra = Math.max(0, lt.potCards - lt.plays.length);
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
      label: lt.winnerId ? { x: to.x, y: to.y - 6, text: `+${lt.potCards} pts` } : null,
      winnerId: lt.winnerId,
    });
    setFlyActive(false);
    sfx.collect();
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

  // Arraste da mão: mesa destaca como alvo enquanto a carta está no ar.
  const [dragState, setDragState] = useState<{ active: boolean; over: boolean }>({ active: false, over: false });

  return (
    <div ref={rootRef} className="mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col px-2 pb-safe sm:px-4">
      {/* topo */}
      <header className="flex items-center gap-1.5 pb-1 pt-2.5">
        <span className="comic-chip font-display flex h-9 items-center rounded-full px-3 text-sm tracking-widest">{room.code}</span>
        <span className="comic-chip flex h-9 items-center whitespace-nowrap rounded-full px-3 text-xs font-black">
          Vaza {Math.max(1, room.trickNumber)}
          <span className="hidden sm:inline"> · {room.decks} baralhos</span>
        </span>
        <span className="flex-1" />
        <IconBtn label="Placar e histórico" onClick={props.onScore}>
          <Icon name="trophy" />
        </IconBtn>
        <IconBtn label="Estilo do jogo" onClick={props.onThemes}>
          <Icon name="layers" />
        </IconBtn>
        <IconBtn label={props.soundOn ? "Desligar sons" : "Ligar sons"} onClick={props.onToggleSound}>
          <Icon name={props.soundOn ? "volume" : "volume-x"} />
        </IconBtn>
        <IconBtn label="Como jogar" onClick={props.onRules}>
          <Icon name="help" />
        </IconBtn>
        <IconBtn label="Sair da partida" onClick={props.onLeave}>
          <Icon name="x" />
        </IconBtn>
      </header>

      {/* jogadores: o círculo do relógio fica sobre quem está jogando */}
      <div className="flex flex-wrap items-center justify-center gap-1 px-1 pb-1 pt-5">
        {opponents.map((p) => (
          <SeatChip
            key={p.id}
            player={p}
            room={room}
            isLeader={maxPile > 0 && p.pile === maxPile}
            remainingS={remainingS}
            timePct={timePct}
            urgent={urgent}
            receiving={trickFly?.winnerId === p.id}
          />
        ))}
        {me && (
          <SeatChip
            player={me}
            room={room}
            isLeader={maxPile > 0 && me.pile === maxPile}
            remainingS={remainingS}
            timePct={timePct}
            urgent={urgent}
            receiving={trickFly?.winnerId === me.id}
          />
        )}
      </div>

      {/* mesa */}
      <div
        ref={tableRef}
        className="table-felt relative mx-1 min-h-0 flex-1 overflow-hidden rounded-[1.6rem]"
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
        {/* coroa viva: a mesa ganha um tom sutil da cor de quem lidera */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background: soleLeader
              ? `radial-gradient(ellipse 90% 65% at 50% 0%, ${avatarColor(soleLeader)}40 0%, transparent 70%)`
              : "transparent",
            transition: "background 0.8s ease",
          }}
        />
        {dragState.active && (
          <span
            role="status"
            className="anim-drop-hint font-display absolute left-1/2 top-2.5 z-20 whitespace-nowrap rounded-full px-3.5 py-1 text-sm uppercase tracking-wide"
            style={{
              background: dragState.over ? "var(--accent)" : "#ffffff",
              color: "#141414",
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
            className="anim-pot-alert font-display absolute left-1/2 top-2.5 z-20 whitespace-nowrap rounded-full px-3.5 py-1 text-sm uppercase tracking-wide"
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
            className="anim-pot-alert font-display absolute left-1/2 top-2.5 z-20 max-w-[92%] truncate whitespace-nowrap rounded-full px-3.5 py-1 text-[13px] uppercase tracking-wide sm:text-sm"
            style={{
              background: "var(--accent)",
              color: "#141414",
              border: "2.5px solid var(--ink-line)",
              boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
              transform: "translateX(-50%)",
            }}
          >
            Última vaza · {zeroedPlayer.id === room.you.playerId ? "você" : zeroedPlayer.name} zerou a mão!
          </span>
        )}
        {/* baralho de compra */}
        <div className="absolute left-3 top-3 flex flex-col items-center gap-1.5 sm:left-5 sm:top-5">
          <button
            type="button"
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
                style={{ width: 48, aspectRatio: "5/7", border: "2.5px dashed rgba(255,255,255,0.7)", color: "#ffffff" }}
              >
                fim
              </div>
            )}
          </button>
          <span className="comic-chip rounded-full px-2 py-0.5 text-xs font-black">{room.deckCount}</span>
        </div>

        {/* cartas da vaza */}
        <div className="absolute inset-0 flex items-center justify-center px-14 pb-4 pt-4">
          {room.trick.length === 0 ? (
            <div className="flex flex-col items-center text-center">
              <CrownMark size={52} />
              <span className="comic-chip font-display mt-2 rounded-full px-3 py-1 text-sm">
                {room.status === "finished"
                  ? "Fim da partida"
                  : potCount > 0
                    ? `Empate! Pote com ${potCount} cartas`
                    : "Nova vaza"}
              </span>
              {room.status === "playing" && turnPlayer && (
                <span className="mt-1.5 max-w-[260px] text-sm font-bold leading-snug" style={{ color: "#ffffff" }}>
                  {potCount > 0
                    ? myTurn
                      ? "Você abre e pode trocar o naipe — quem levar a vaza fica com o pote todo"
                      : `${turnPlayer.name} abre e pode trocar o naipe — quem levar fica com o pote todo`
                    : myTurn
                      ? "Você abre: jogue qualquer carta"
                      : `${turnPlayer.name} abre a vaza`}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-center gap-2 sm:gap-3">
              {room.trick.map((play) => {
                const p = room.players.find((x) => x.id === play.playerId);
                const winning = topIds.has(play.card.id);
                const w = room.trick.length >= 5 ? 54 : room.trick.length >= 4 ? 62 : 72;
                return (
                  <figure key={play.card.id} className="anim-card-in flex flex-col items-center gap-1" style={{ width: w }}>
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
                        boxShadow: winning ? "0 0 0 3px var(--accent)" : undefined,
                      }}
                    >
                      <SizedCard width={w}>
                        <CardFace card={play.card} />
                      </SizedCard>
                    </div>
                    <figcaption
                      className="truncate whitespace-nowrap rounded-full px-1.5 py-0.5 text-center font-black leading-tight"
                      style={{
                        width: "calc(100% + 10px)",
                        fontSize: winning && tiedTop ? 9 : 11,
                        background: winning ? "var(--accent)" : "#ffffff",
                        color: "#141414",
                        border: "2px solid var(--ink-line)",
                      }}
                    >
                      {winning ? (tiedTop ? "empate · " : "1º ") : ""}
                      {p?.id === room.you.playerId ? "Você" : p?.name}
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

        {/* cantinho discreto: quem ganhou a vaza anterior e quantos pontos levou */}
        {room.status === "playing" && room.lastTrick && (room.lastTrick.tied || lastTrickWinnerAny) && (
          <span
            role="status"
            aria-label={
              room.lastTrick.tied
                ? `Vaza anterior empatou na maior carta: pote acumulado com ${room.lastTrick.potCards} cartas em jogo`
                : `Vaza anterior: ${lastTrickWinnerAny?.id === room.you.playerId ? "você" : lastTrickWinnerAny?.name} ganhou e somou ${room.lastTrick.potCards} pontos`
            }
            className="absolute bottom-2 right-2 z-10 inline-flex max-w-[62%] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10px] font-bold leading-tight"
            style={{ background: "rgba(255,255,255,0.92)", color: "#141414", border: "2px solid var(--ink-line)" }}
          >
            <CrownMark size={12} />
            <span className="truncate">
              {room.lastTrick.tied
                ? `Última vaza: empate — pote de ${room.lastTrick.potCards} cartas`
                : `Última vaza: ${lastTrickWinnerAny?.id === room.you.playerId ? "você" : lastTrickWinnerAny?.name} +${room.lastTrick.potCards} pts`}
            </span>
          </span>
        )}
      </div>

      {/* instrução curta + pontos + comprar, numa linha só */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 px-1 pt-2 text-center">
        <p
          className="font-display rounded-full px-3 py-1.5 text-sm leading-tight"
          role="status"
          style={{
            background: myTurn ? "var(--accent)" : "#ffffff",
            color: "#141414",
            border: "2.5px solid var(--ink-line)",
            boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
          }}
        >
          {status}
        </p>
        <span className="comic-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold">
          <strong>{me?.pile ?? 0} pontos</strong>
          {me && maxPile > 0 && me.pile === maxPile && (
            <span role="img" aria-label="Você lidera nos pontos" className="anim-crown-live">
              <CrownMark size={16} />
            </span>
          )}
        </span>
        {room.status === "playing" && potCount > 0 && (
          <span
            role="status"
            aria-label={`Pote acumulado: ${potCount} cartas em jogo, além das cartas da vaza atual`}
            className="comic-chip whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-black"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            Pote: {potCount} cartas em jogo
          </span>
        )}
        {myTurn && room.you.canDraw && (
          <button
            type="button"
            onClick={props.onDraw}
            disabled={props.drawing}
            className="comic-btn font-display whitespace-nowrap rounded-full px-4 py-1.5 text-sm uppercase tracking-wide disabled:opacity-50"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            Comprar até achar · {room.deckCount}
          </button>
        )}
        {myTurn && room.you.canCollect && (
          <button
            type="button"
            onClick={props.onCollect}
            aria-label={`Recolher a vaza${potCount > 0 ? " e o pote acumulado" : ""} e somar ${room.trick.length + potCount} pontos${finalTrick ? ", encerrando a partida" : ", abrindo outra"}`}
            className="comic-btn font-display whitespace-nowrap rounded-full px-4 py-1.5 text-sm uppercase tracking-wide"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            Recolher vaza · +{room.trick.length + potCount} pts
          </button>
        )}
        {myTurn && playableJoker && (
          <button
            type="button"
            onClick={() => props.onPlay(playableJoker.id)}
            aria-label="Usar o coringa agora"
            className="comic-btn font-display whitespace-nowrap rounded-full px-4 py-1.5 text-sm uppercase tracking-wide"
            style={{ background: "var(--accent2)", color: "#ffffff" }}
          >
            Usar coringa
          </button>
        )}
      </div>

      {room.status === "playing" && room.deckCount === 0 && (
        <p className="px-2 pt-1 text-center text-[11px] font-bold leading-tight" style={{ color: "var(--page-dim)" }}>
          Baralho acabou: sem o naipe, recolhe a vaza e abre outra. Quem zerar a mão encerra a partida depois da vaza resolvida; cartas restantes nas mãos valem 1 ponto cada pro dono.
        </p>
      )}

      {/* mão com scrub + arraste: passar o dedo eleva, arrastar pra mesa joga */}
      <Hand
        spectating={room.you.spectating}
        hand={hand}
        myTurn={myTurn}
        playableIds={room.you.playableIds}
        forcedCardId={room.you.forcedCardId}
        lastDrawnId={props.lastDrawnId}
        playing={room.status === "playing"}
        onPlay={props.onPlay}
        tableRef={tableRef}
        trickCount={room.trick.length}
        onDragChange={(active, over) =>
          setDragState((prev) => (prev.active === active && prev.over === over ? prev : { active, over }))
        }
      />

      {room.status === "finished" && finishedShown && (
        <FinishedPanel room={room} onRematch={props.onRematch} onLobby={props.onLobby} onLeave={props.onLeave} />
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
                filter: "drop-shadow(0 6px 8px rgba(10,10,10,0.35))",
                transform: flyActive
                  ? `translate(${c.toX - c.fromW / 2}px, ${c.toY - (c.fromW * 1.4) / 2}px) rotate(${c.tilt}deg) scale(0.3)`
                  : `translate(${c.fromX - c.fromW / 2}px, ${c.fromY - (c.fromW * 1.4) / 2}px) rotate(0deg) scale(1)`,
                opacity: flyActive ? 0.92 : 1,
                transition: `transform 0.55s cubic-bezier(0.3, 0.7, 0.3, 1) ${c.delay}ms, opacity 0.55s ease ${c.delay}ms`,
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
                color: "#141414",
                border: "2.5px solid var(--ink-line)",
                boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
              }}
            >
              {trickFly.label.text}
            </span>
          )}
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

function Hand(props: {
  spectating?: boolean;
  hand: HandCard[];
  myTurn: boolean;
  playableIds: string[];
  forcedCardId: string | null;
  lastDrawnId: string | null;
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
  const avail = Math.min(Math.max(wrapW - 68, 220), 620);
  const step = n > 1 ? Math.min(w * 0.72, (avail - w) / (n - 1)) : w;
  const totalW = n > 0 ? w + step * (n - 1) : 0;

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
    }, 210);
    timers.current.push(t);
  };

  const returnToHand = (d: DragVisual, origin: { x: number; y: number; w: number }) => {
    sfx.slide();
    setDragBoth({ ...d, phase: "return", tx: origin.x, ty: origin.y, tw: origin.w, tilt: 0 });
    const t = window.setTimeout(() => setDragBoth(null), 215);
    timers.current.push(t);
  };

  const focusedCard = focus !== null ? hand[focus] : undefined;
  const focusedPlayable = isPlayable(focusedCard);

  return (
    <div>
      <div
        ref={wrapRef}
        role="group"
        aria-label="Sua mão. Passe o dedo de lado para ver cada carta; arraste uma carta jogável até a mesa ou toque nela para jogar."
        className="relative flex items-end justify-center px-1 pb-1"
        style={{
          minHeight: n === 0 ? 72 : w * 1.4 + 44,
          paddingTop: 42,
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
            if (e.pointerType === "mouse" && !dragRef.current) setFocus(indexFromX(e.clientX, false));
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
          const baseAngle = (i - (n - 1) / 2) * Math.min(5, 26 / Math.max(n, 1));
          const angle = isFocus ? 0 : dist === 1 ? baseAngle * 0.55 : baseAngle;
          const baseLift = playable ? -16 : Math.abs(i - (n - 1) / 2) * 1.6;
          const lift = isFocus ? -42 : dist === 1 ? Math.min(baseLift, -18) : dist === 2 ? Math.min(baseLift, -6) : baseLift;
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
              aria-label={playable ? `Jogar ${cardName(card)}${forced ? " (obrigatória)" : ""}. Toque ou arraste até a mesa.` : cardName(card)}
              onFocus={() => setFocus(i)}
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
                transform: `translateX(${shiftX}px) rotate(${angle}deg) translateY(${lift}px) scale(${scale})`,
                transformOrigin: "50% 115%",
                transition: "transform 0.12s ease-out, filter 0.12s ease-out, opacity 0.12s ease-out",
                // Na sua vez: jogáveis acesas, o resto bem apagado.
                filter:
                  props.myTurn && !playable && !isFocus
                    ? "brightness(0.55) saturate(0.6)"
                    : playable && props.myTurn
                      ? "brightness(1.06) saturate(1.08)"
                      : undefined,
                opacity: isDragged ? 0.16 : 1,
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
                style={{
                  position: "relative",
                  width: w,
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
                {forced && (
                  <span
                    className="absolute inset-x-1 bottom-1 rounded-full px-1 py-0.5 text-center text-[9px] font-black uppercase tracking-wide"
                    style={{ background: "var(--accent2)", color: "#ffffff", border: "2px solid var(--ink-line)", lineHeight: 1.2 }}
                  >
                    obrigatória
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
        ) : n > 7 ? (
          <span className="text-[11px] font-bold" style={{ color: "var(--page-dim)" }}>
            Passe o dedo de lado para ver melhor
          </span>
        ) : null}
      </div>

      {/* carta no ar: segue o dedo/mouse e voa até a mesa ao soltar */}
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed left-0 top-0 z-[70]"
          style={{
            width: drag.w,
            lineHeight: 0,
            filter: "drop-shadow(0 14px 14px rgba(10,10,10,0.4))",
            transform:
              drag.phase === "drag"
                ? `translate(${drag.x - drag.w / 2}px, ${drag.y - (drag.w * 1.4) / 2}px) rotate(${drag.tilt}deg) scale(1.07)`
                : `translate(${drag.tx - drag.w / 2}px, ${drag.ty - (drag.w * 1.4) / 2}px) rotate(0deg) scale(${drag.tw / drag.w})`,
            transition: drag.phase === "drag" ? "none" : "transform 0.21s cubic-bezier(0.3, 0.7, 0.3, 1)",
            willChange: "transform",
          }}
        >
          <SizedCard width={drag.w}>
            <CardFace card={drag.card} />
          </SizedCard>
        </div>
      )}
    </div>
  );
}

function statusText(room: Room, myTurn: boolean, turnPlayer: Player | undefined): string {
  const finalTrick = room.status === "playing" && !!room.zeroedById;
  if (room.you.spectating && room.status === "playing") {
    return finalTrick
      ? "Última vaza — você está assistindo e entra jogando na próxima partida."
      : "Você está assistindo — entra jogando na próxima partida.";
  }
  if (room.status === "finished") {
    const names = room.players.filter((p) => room.winners.includes(p.id)).map((p) => (p.id === room.you.playerId ? "Você" : p.name));
    return room.winners.includes(room.you.playerId)
      ? room.winners.length > 1
        ? `Empate no topo — ${names.join(" e ")} dividem a coroa!`
        : "Você é o Rei do Monte!"
      : `${names.join(" e ")} ${room.winners.length > 1 ? "dividem" : "fica com"} a coroa.`;
  }
  if (!myTurn) {
    if (!turnPlayer) return "…";
    if (room.trick.length === 0 && room.potCount > 0)
      return `Empate acumulado! ${turnPlayer.name} abre a próxima — pote de ${room.potCount} cartas em jogo.`;
    if (turnPlayer.isBot) return `${finalTrick ? "Última vaza: " : ""}${turnPlayer.name} jogando…`;
    return room.trick.length === 0
      ? `${turnPlayer.name} abre a vaza.`
      : `${finalTrick ? "Última vaza: vez" : "Vez"} de ${turnPlayer.name}.`;
  }
  if (room.you.forcedCardId) return "Você comprou o naipe — jogue a carta destacada!";
  if (room.trick.length === 0 && room.potCount > 0)
    return `Empate acumulado: abra com qualquer naipe — quem levar fica com o pote de ${room.potCount} cartas + a vaza.`;
  if (room.trick.length === 0) return "Abra a vaza: jogue qualquer carta.";
  if (room.ledSuit === null) return "Coringa na mesa! Sua carta define o naipe da vaza.";
  const suit = SUIT_NAME[room.ledSuit];
  if (room.you.mustDraw) return `Você não tem ${suit}! Compre até achar uma.`;
  if (room.you.canDraw) return `Sem ${suit} na mão: compre até achar — ou gaste o coringa.`;
  if (room.you.canCollect)
    return finalTrick
      ? `Última vaza: baralho acabou e você não tem ${suit}: recolha a vaza e some os pontos pra encerrar a partida${room.you.playableIds.length > 0 ? " — ou gaste o coringa" : ""}.`
      : `Baralho acabou e você não tem ${suit}: recolha a vaza, some os pontos e abra outra com outro naipe${room.you.playableIds.length > 0 ? " — ou gaste o coringa" : ""}.`;
  return `${finalTrick ? "Última vaza — jogue" : "Jogue"} ${suit} ${SUIT_GLYPH[room.ledSuit]} — ou um coringa, se quiser.`;
}

/** Círculo do relógio: tempo em destaque, anel esvaziando, sobre o jogador da vez. */
function TurnCircle({ remainingS, timePct, urgent, mine }: { remainingS: number | null; timePct: number; urgent: boolean; mine: boolean }) {
  const r = 19;
  const circ = 2 * Math.PI * r;
  return (
    <span
      aria-hidden
      className="absolute -top-6 right-0 z-20 flex translate-x-1/3 items-center justify-center rounded-full"
      style={{
        width: 46,
        height: 46,
        background: urgent ? "var(--danger)" : mine ? "var(--accent)" : "#ffffff",
        color: urgent ? "#ffffff" : "#141414",
        border: "3px solid var(--ink-line)",
        boxShadow: "2px 2px 0 rgba(10,10,10,0.8)",
      }}
    >
      <svg viewBox="0 0 46 46" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="23" cy="23" r={r} fill="none" stroke="rgba(20,20,20,0.18)" strokeWidth="4" />
        <circle
          cx="23"
          cy="23"
          r={r}
          fill="none"
          stroke={urgent ? "#ffffff" : "var(--ink-line)"}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - Math.max(0, Math.min(100, timePct)) / 100)}
          style={{ transition: "stroke-dashoffset 0.25s linear" }}
        />
      </svg>
      <span className="font-display relative text-lg leading-none">{remainingS ?? "–"}</span>
    </span>
  );
}

function SeatChip({
  player,
  room,
  isLeader,
  remainingS,
  timePct,
  urgent,
  receiving,
}: {
  player: Player;
  room: Room;
  isLeader: boolean;
  remainingS: number | null;
  timePct: number;
  urgent: boolean;
  receiving?: boolean;
}) {
  const isTurn = room.turnId === player.id && room.status === "playing";
  const isMe = player.id === room.you.playerId;
  return (
    <div
      data-seat={player.id}
      className={`relative flex shrink-0 items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2${receiving ? " anim-seat-pop" : ""}`}
      style={{
        background: isTurn ? "var(--accent)" : "#ffffff",
        color: "#141414",
        border: "2.5px solid var(--ink-line)",
        boxShadow: isTurn ? "0 0 0 2px var(--ink-line), 2px 2px 0 rgba(10,10,10,0.8)" : "2px 2px 0 rgba(10,10,10,0.8)",
      }}
      role={isTurn ? "status" : undefined}
      aria-label={`${isMe ? "Você" : player.name}${player.isBot ? ", robô" : ""}: ${player.handCount} cartas na mão, ${player.pile} pontos${isTurn ? `, jogando agora${remainingS !== null ? `, ${remainingS} segundos restantes` : ""}` : ""}`}
    >
      {isTurn && <TurnCircle remainingS={remainingS} timePct={timePct} urgent={urgent} mine={isMe} />}
      <Avatar player={player} size={24} />
      <span className="min-w-0 leading-none">
        <span className="flex items-center gap-1">
          <span className="max-w-[72px] truncate text-xs font-black">{isMe ? "Você" : player.name}</span>
          {isLeader && (
            <span role="img" aria-label="Líder nos pontos" className="anim-crown-live shrink-0">
              <CrownMark size={15} />
            </span>
          )}
        </span>
        <span className="mt-0.5 block whitespace-nowrap text-[9px] font-bold" style={{ color: "rgba(20,20,20,0.62)" }}>
          {player.spectating ? "assistindo" : `mão ${player.handCount} · ${player.pile} pts`}
        </span>
      </span>
    </div>
  );
}

function FinishedPanel(props: { room: Room; onRematch: () => void; onLobby: () => void; onLeave: () => void }) {
  const { room } = props;
  const ranked = room.players.filter((p) => !p.spectating).sort((a, b) => b.pile - a.pile);
  const spectators = room.players.filter((p) => p.spectating);
  const iWon = room.winners.includes(room.you.playerId);
  // Fechamento declarado: quem zerou, última vaza + pote, mãos restantes.
  const summary = room.endSummary;
  const nameOf = (id: string | null | undefined) =>
    id === room.you.playerId ? "Você" : room.players.find((p) => p.id === id)?.name ?? "";
  const zeroedId = summary?.zeroedById ?? room.zeroedById;
  const handScored = summary?.handPoints.filter((h) => h.points > 0) ?? [];
  const handPointsOf = new Map((summary?.handPoints ?? []).map((h) => [h.playerId, h.points]));
  const closingLines: string[] = [];
  if (summary) {
    if (zeroedId) closingLines.push(`${nameOf(zeroedId)} zerou a mão primeiro e encerrou a partida.`);
    if (summary.finalTrickWinnerId) {
      const winner = nameOf(summary.finalTrickWinnerId);
      const potText = summary.potPoints > 0 ? ` + ${summary.potPoints} do pote acumulado` : "";
      if (summary.tiedFinalTrick && summary.finalTrickPoints > 0) {
        closingLines.push(
          `A última vaza empatou na maior carta: ela (${summary.finalTrickPoints})${potText} ficou com ${winner}, que jogou a maior primeiro.`,
        );
      } else if (summary.collectedFinalTrick) {
        closingLines.push(`${winner} recolheu a última vaza: +${summary.finalTrickPoints} da vaza${potText}.`);
      } else if (summary.finalTrickPoints > 0) {
        closingLines.push(`${winner} levou a última vaza: +${summary.finalTrickPoints} da vaza${potText}.`);
      } else if (summary.potPoints > 0) {
        closingLines.push(`O pote acumulado (+${summary.potPoints}) ficou com ${winner}, que jogou a maior carta empatada primeiro.`);
      }
    }
    closingLines.push(
      handScored.length > 0
        ? `Cartas restantes nas mãos viraram pontos pro dono (1 ponto cada): ${handScored
            .map((h) => `${nameOf(h.playerId)} +${h.points}`)
            .join(", ")}.`
        : "Ninguém ficou com cartas na mão.",
    );
    if (summary.deckLeft > 0) {
      closingLines.push(`As ${summary.deckLeft} cartas ainda no baralho não valeram pontos.`);
    }
    closingLines.push("Zerar a mão encerra a partida; a coroa é de quem somou mais pontos.");
  }
  return (
    <div
      className="pop-page fixed inset-0 z-40 flex flex-col"
      role="dialog"
      aria-label="Fim da partida"
      style={{ height: "100dvh" }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-6">
        <div className="mx-auto w-full max-w-xl">
          <div className="relative mx-auto w-fit">
            <div aria-hidden className="absolute -left-9 top-1">
              <Lightning size={22} />
            </div>
            <div aria-hidden className="absolute -right-9 top-1">
              <Lightning size={22} />
            </div>
            <CrownMark size={84} />
          </div>
          <h2 className="font-display title-pop mt-3 text-center text-4xl uppercase leading-tight">
            {iWon ? (room.winners.length > 1 ? "Coroa dividida!" : "Você é o Rei do Monte!") : "Fim da partida"}
          </h2>
          {iWon && (
            <p className="mt-1 text-center text-sm font-bold" style={{ color: "var(--page-dim)" }}>
              Maior pontuação da mesa — cada carta valeu 1 ponto.
            </p>
          )}
          {closingLines.length > 0 ? (
            <section aria-label="Como a partida fechou" className="comic-panel mt-4 p-4 text-left">
              <h3 className="font-display text-sm uppercase tracking-wide">Como fechou</h3>
              <ul className="mt-1.5 space-y-1 text-sm font-bold leading-snug">
                {closingLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ) : (
            room.lastTrick?.tied &&
            room.lastTrick.winnerId && (
              <p className="mt-1 text-center text-sm font-bold" style={{ color: "var(--page-dim)" }}>
                A última vaza empatou na maior carta e não sobraram cartas pra disputar o pote de{" "}
                {room.lastTrick.potCards} cartas — ele ficou com{" "}
                {room.players.find((p) => p.id === room.lastTrick?.winnerId)?.name}, que jogou a maior primeiro.
              </p>
            )
          )}
          <ol className="mt-5 space-y-2 text-left">
            {ranked.map((p, i) => (
              <li
                key={p.id}
                className="comic-panel flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
                style={room.winners.includes(p.id) ? { background: "#ffffff" } : undefined}
              >
                <span className="font-display w-8 shrink-0 text-center text-xl">{i + 1}º</span>
                <Avatar player={p} size={36} />
                <span className="min-w-[110px] flex-1 break-words text-lg font-bold leading-tight">
                  {p.name}
                  {p.id === room.you.playerId ? " (você)" : ""}
                  {room.winners.includes(p.id) && (
                    <span role="img" aria-label="Vencedor" className="ml-1.5 inline-flex align-middle">
                      <CrownMark size={19} />
                    </span>
                  )}
                  {p.id === zeroedId && (
                    <span
                      className="ml-1.5 inline-flex rounded-full px-2 py-0.5 align-middle text-[10px] font-black uppercase tracking-wide"
                      style={{ background: "var(--accent)", color: "#141414", border: "2px solid var(--ink-line)" }}
                    >
                      zerou a mão
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right leading-tight">
                  <span className="font-display block text-lg">{p.pile} pontos</span>
                  {(handPointsOf.get(p.id) ?? 0) > 0 && (
                    <span className="block text-xs font-bold" style={{ color: "var(--muted)" }}>
                      +{handPointsOf.get(p.id)} da mão restante
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-center text-xs font-bold leading-relaxed" style={{ color: "var(--page-dim)" }}>
            {spectators.length > 0
              ? `${spectators.map((p) => (p.id === room.you.playerId ? "Você entra" : `${p.name} entra`)).join(", ")} na revanche · `
              : "Mesma sala, mesmos jogadores · "}
            {room.decks} baralhos · {room.turnMs / 1000}s por jogada
            {room.turnMs === 7000 ? " (relâmpago)" : ""}
          </p>
        </div>
      </div>
      <div className="px-4 pb-safe pt-2">
        <div className="mx-auto flex w-full max-w-xl gap-2.5">
          <button
            type="button"
            onClick={props.onRematch}
            className="comic-btn font-display flex-1 rounded-2xl py-3.5 text-xl uppercase"
            style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
          >
            Revanche
          </button>
          {room.you.isHost && (
            <button
              type="button"
              onClick={props.onLobby}
              className="comic-btn flex-1 rounded-2xl py-3.5 font-black"
              style={{ background: "#ffffff", color: "#141414" }}
            >
              Voltar ao lobby
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={props.onLeave}
          className="mx-auto mt-2 block px-4 py-1.5 text-sm font-black"
          style={{ color: "var(--page-ink)", textDecoration: "underline" }}
        >
          Sair da sala
        </button>
      </div>
    </div>
  );
}

/* ---------------- Modais ---------------- */

function Modal(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6"
      style={{ background: "rgba(10,10,10,0.55)" }}
      role="dialog"
      aria-label={props.title}
    >
      <div className="comic-panel anim-pop-in max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-b-none p-5 pb-safe sm:rounded-b-[18px]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-2xl uppercase">{props.title}</h2>
          <IconBtn label="Fechar" onClick={props.onClose}>
            <Icon name="x" />
          </IconBtn>
        </div>
        {props.children}
      </div>
    </div>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  const rules: [string, string][] = [
    ["Suas cartas", "Sua mão fica organizada sozinha, agrupada por naipe e ordenada por valor, com os coringas no fim. Na sua vez, as cartas jogáveis ficam acesas e o resto apaga. Passe o dedo de lado sobre a mão para ver cada carta melhor; arraste uma carta jogável até a mesa (dedo ou mouse) e solte para jogar — ou toque nela. Carta comprada entra virando na mão. Quem está no topo dos pontos ganha a coroa animada no nome e tinge a mesa com a cor dele."],
    ["A mesa", "De 2 a 6 jogadores, com 2, 3 ou 4 baralhos completos misturados (cada baralho tem 52 cartas + 2 coringas). Todo mundo começa com 3 cartas."],
    ["A vaza", "Quem abre a rodada joga qualquer carta e define o naipe. Os outros são obrigados a jogar carta do mesmo naipe. A maior carta do naipe vence a vaza e leva todas as cartas jogadas. Quem venceu abre a próxima rodada."],
    ["Pontuação", "Não conta o número de vazas vencidas, e sim os pontos: cada carta vale 1 ponto. Ganhou uma vaza de 4 cartas? Soma 4 pontos. Levar o pote acumulado de um empate soma todas as cartas dele também. Recolher a vaza vale 1 ponto por carta, e as cartas que sobrarem nas mãos no fim também viram 1 ponto cada pro dono. Vence quem somar mais pontos."],
    ["Comprar", "Depois de cada vaza — inclusive uma empatada — cada jogador compra 1 carta, enquanto houver baralho. Só não há compra depois da última vaza (veja “Zerou a mão, acabou”)."],
    ["Sem o naipe?", "Toque em Comprar até achar: você compra de uma vez até vir uma carta do naipe — e ao achá-la, é obrigado a jogá-la. As outras cartas compradas ficam na sua mão."],
    ["O coringa", "É a carta mais forte da vaza e a única opcional: pode ser jogado em qualquer naipe. Tem o naipe na mão? Pode jogar o coringa no lugar. Não tem? Pode gastar o coringa em vez de comprar. Se quem abre jogar um coringa, a próxima carta com naipe define o naipe da vaza."],
    ["Empate na maior carta", "Com vários baralhos, a maior carta da vaza pode ser jogada duas ou mais vezes (inclusive dois coringas). Nesse caso ninguém leva a vaza: as cartas ficam acumuladas no pote da mesa e o jogo continua. Quem jogou a maior carta primeiro abre a rodada seguinte, podendo jogar carta de outro naipe. Quem vencer essa rodada fica com todas as cartas — as da vaza empatada que acumulou e as da nova rodada. Se empatar de novo, acumula outra vez, sem limite, até alguém fazer. O pote aparece na mesa com a quantidade de cartas em jogo. Se o empate acontecer justamente na última vaza, não há rodada seguinte: a vaza e o pote ficam com quem jogou a maior carta primeiro."],
    ["Fim do baralho", "Se todas as cartas do baralho forem compradas e, na sua vez, você não tiver o naipe da vaza, você recolhe as cartas da vaza — e o pote acumulado de empates, se houver — somando 1 ponto por carta, e abre outra vaza com uma carta de outro naipe. Vale também quando o baralho acaba no meio da sua compra sem vir o naipe. Se tiver coringa, pode gastar o coringa em vez de recolher. Se alguém já zerou a mão nesta vaza, recolher resolve a última vaza e encerra a partida, sem abrir outra."],
    ["Zerou a mão, acabou", "Assim que o primeiro jogador jogar a última carta da mão, aquela vira a última vaza da partida: quem ainda deve carta nela joga normalmente (comprando até o naipe, gastando coringa ou recolhendo, se for o caso), a vaza é resolvida e o pote acumulado vai pra quem vencer essa última vaza. Depois disso a partida encerra na hora — ninguém compra a carta pós-vaza nem abre outra rodada. As cartas que sobrarem nas mãos dos outros viram 1 ponto cada pro dono, e cartas ainda no baralho não valem pontos. A tela final mostra quem zerou a mão e como os pontos fecharam."],
    ["Relógio da jogada", "Cada jogada tem no máximo 15 segundos (7 no modo relâmpago, escolhido ao criar a sala). O círculo sobre o jogador da vez mostra o tempo restante. Você pode jogar, comprar ou recolher a qualquer momento da sua vez — o relógio é só o limite. Se o tempo estourar, a jogada é automática: quem tem o naipe joga a maior carta do naipe; quem não tem compra automaticamente até vir o naipe e joga; sem baralho e sem o naipe, recolhe a vaza e abre outra. Na última vaza vale o mesmo: o relógio e os robôs jogam a carta devida e a partida encerra — nada continua depois do fim."],
    ["Entrar no meio", "Amigo que entrar com o código durante a partida assiste como espectador e entra jogando na próxima partida ou revanche."],
    ["Vitória", "Zerar a mão encerra a partida, mas não garante a coroa: depois da última vaza resolvida e das mãos restantes contadas, quem tiver mais pontos é o Rei do Monte. Empate nos pontos divide a coroa."],
  ];
  return (
    <Modal title="Como jogar" onClose={onClose}>
      <div className="space-y-2.5">
        {rules.map(([title, body]) => (
          <section key={title} className="rounded-2xl p-3.5" style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}>
            <h3 className="font-display">{title}</h3>
            <p className="mt-1 text-sm font-medium leading-relaxed" style={{ color: "#3d372c" }}>{body}</p>
          </section>
        ))}
      </div>
    </Modal>
  );
}

function ScoreModal(props: { room: Room; onConvert: (id: string) => void; onClose: () => void }) {
  const { room } = props;
  const ranked = [...room.players].sort((a, b) => b.pile - a.pile);
  const lastWinner = room.lastTrick ? room.players.find((p) => p.id === room.lastTrick?.winnerId) : undefined;
  return (
    <Modal title="Placar da mesa" onClose={props.onClose}>
      <ol className="space-y-1.5">
        {ranked.map((p, i) => (
          <li
            key={p.id}
            className="flex items-center gap-2.5 rounded-2xl px-3 py-2"
            style={{ border: "2.5px solid var(--ink-line)", background: "#ffffff" }}
          >
            <span className="font-display w-6 text-center">{i + 1}º</span>
            <Avatar player={p} size={32} />
            <span className="min-w-0 flex-1 truncate font-bold">
              {p.name}
              {p.id === room.you.playerId ? " (você)" : ""}
              {p.isBot ? " · robô" : ""}
              {p.spectating ? " · assistindo" : ""}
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
                  : `Última vaza (${room.lastTrick.number}) — empate na maior carta; o pote de ${room.lastTrick.potCards} cartas ficou com ${lastWinner.name}, que jogou a maior primeiro`
                : `Última vaza (${room.lastTrick.number}) — empate na maior carta: pote de ${room.lastTrick.potCards} cartas em jogo`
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
                    className="max-w-[60px] truncate text-[11px] font-black"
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
        <ul className="mt-2 space-y-1.5 text-sm font-medium" style={{ color: "#3d372c" }}>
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
