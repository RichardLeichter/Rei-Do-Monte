import { useEffect, useMemo, useRef, useState } from "react";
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
  cardName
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

  return (
    <div data-theme={effectiveTheme} className="pop-page min-h-screen">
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
            Siga o naipe, guarde o coringa e some mais pontos — cada carta vale 1 ponto. De 2 a 6 jogadores.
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

function Avatar({ player, size }: { player: Player; size: number }) {
  const color = useMemo(() => {
    let h = 0;
    for (const ch of player.name) h = (h * 31 + ch.charCodeAt(0)) % AVATAR_COLORS.length;
    return AVATAR_COLORS[h] ?? "#1296e0";
  }, [player.name]);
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

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col px-2 pb-safe sm:px-4" style={{ height: "100dvh" }}>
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
          />
        )}
      </div>

      {/* mesa */}
      <div className="table-felt relative mx-1 flex-1 overflow-hidden rounded-[1.6rem]" style={{ minHeight: 190 }}>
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
            role="status"
            aria-label={`Pote acumulado do empate: ${potCount} cartas em jogo. Quem levar a próxima vaza fica com todas.`}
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
            <span role="img" aria-label="Você lidera nos pontos" className="inline-flex">
              <CrownMark size={14} />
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
            aria-label={`Recolher a vaza${potCount > 0 ? " e o pote acumulado" : ""} e somar ${room.trick.length + potCount} pontos, abrindo outra`}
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

      {room.status === "playing" && room.deckCount === 0 && room.players.filter((p) => !p.spectating).length > 2 && (
        <p className="px-2 pt-1 text-center text-[11px] font-bold leading-tight" style={{ color: "var(--page-dim)" }}>
          Baralho acabou: sem o naipe, recolhe a vaza e abre outra. Se sobrarem menos cartas nas mãos do que jogadores, cada mão vira pontos pro dono (1 ponto por carta).
        </p>
      )}

      {/* mão com scrub: passar o dedo/mouse eleva a carta sob o dedo */}
      <Hand
        spectating={room.you.spectating}
        hand={hand}
        myTurn={myTurn}
        playableIds={room.you.playableIds}
        forcedCardId={room.you.forcedCardId}
        lastDrawnId={props.lastDrawnId}
        playing={room.status === "playing"}
        onPlay={props.onPlay}
      />

      {room.status === "finished" && (
        <FinishedPanel room={room} onRematch={props.onRematch} onLobby={props.onLobby} onLeave={props.onLeave} />
      )}
    </div>
  );
}

/* ---------------- Mão com scrub ----------------
   Passar o dedo (arrastando) ou o mouse por cima da mão eleva e amplia
   a carta sob o dedo, afastando as vizinhas, pra ver melhor quando a
   mão está cheia. Soltar volta ao normal e NÃO joga; toque/clique
   curto continua jogando a carta pelas regras. */

type HandCard = Room["you"]["hand"][number];

function Hand(props: {
  spectating?: boolean;
  hand: HandCard[];
  myTurn: boolean;
  playableIds: string[];
  forcedCardId: string | null;
  lastDrawnId: string | null;
  playing: boolean;
  onPlay: (id: string) => void;
}) {
  const { hand } = props;
  const n = hand.length;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [wrapW, setWrapW] = useState(360);
  const [focus, setFocus] = useState<number | null>(null);
  const scrub = useRef<{ id: number; startX: number; startY: number; moved: boolean; type: string } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWrapW(el.clientWidth || 360);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Mão mudou (jogou/comprou): nenhum destaque pendurado.
  const handKey = hand.map((c) => c.id).join(",");
  useEffect(() => {
    setFocus(null);
    scrub.current = null;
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

  const focusedCard = focus !== null ? hand[focus] : undefined;
  const focusedPlayable = !!focusedCard && props.myTurn && props.playableIds.includes(focusedCard.id);

  return (
    <div>
      <div
        ref={wrapRef}
        role="group"
        aria-label={n > 7 ? "Sua mão. Passe o dedo sobre as cartas para ver cada uma melhor; toque curto joga a carta." : "Sua mão"}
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
          if (e.button > 0) return;
          scrub.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, type: e.pointerType };
          const idx = indexFromX(e.clientX, false);
          if (idx !== null) setFocus(idx);
        }}
        onPointerMove={(e) => {
          const active = scrub.current;
          if (active && active.id === e.pointerId) {
            if (Math.abs(e.clientX - active.startX) > 10 || Math.abs(e.clientY - active.startY) > 14) {
              active.moved = true;
            }
            if (active.moved || active.type === "mouse") {
              const idx = indexFromX(e.clientX, true);
              if (idx !== null) setFocus(idx);
            }
          } else if (e.pointerType === "mouse") {
            setFocus(indexFromX(e.clientX, false));
          }
        }}
        onPointerUp={(e) => {
          const active = scrub.current;
          if (active && active.id === e.pointerId) {
            if (active.moved) {
              // Arrastou pra inspecionar: soltar não joga a carta.
              suppressClick.current = true;
              window.setTimeout(() => {
                suppressClick.current = false;
              }, 400);
            }
            scrub.current = null;
            if (e.pointerType !== "mouse") setFocus(null);
          }
        }}
        onPointerCancel={() => {
          scrub.current = null;
          setFocus(null);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !scrub.current) setFocus(null);
        }}
      >
        {n === 0 && props.playing && (
          <p className="pb-6 text-sm font-bold" style={{ color: "var(--page-dim)" }}>
            {props.spectating ? "Assistindo à partida — sua vez chega na revanche." : "Sua mão acabou — torcendo pelos seus pontos!"}
          </p>
        )}
        {hand.map((card, i) => {
          const playable = props.myTurn && props.playableIds.includes(card.id);
          const forced = props.forcedCardId === card.id;
          const dist = focus === null ? 99 : Math.abs(i - focus);
          const isFocus = dist === 0;
          const baseAngle = (i - (n - 1) / 2) * Math.min(5, 26 / Math.max(n, 1));
          const angle = isFocus ? 0 : dist === 1 ? baseAngle * 0.55 : baseAngle;
          const baseLift = playable ? -14 : Math.abs(i - (n - 1) / 2) * 1.6;
          const lift = isFocus ? -42 : dist === 1 ? Math.min(baseLift, -18) : dist === 2 ? Math.min(baseLift, -6) : baseLift;
          const scale = isFocus ? (n <= 5 ? 1.1 : 1.2) : dist === 1 ? 1.04 : 1;
          const shiftX = focus === null || isFocus ? 0 : (i < focus ? -1 : 1) * (dist === 1 ? 13 : dist === 2 ? 6 : 0);
          return (
            <button
              key={card.id}
              type="button"
              tabIndex={playable ? 0 : -1}
              aria-disabled={!playable}
              aria-label={playable ? `Jogar ${cardName(card)}${forced ? " (obrigatória)" : ""}` : cardName(card)}
              className={card.id === props.lastDrawnId ? "anim-deal-in" : ""}
              onFocus={() => setFocus(i)}
              onBlur={() => setFocus((f) => (f === i ? null : f))}
              onClick={() => {
                if (suppressClick.current) {
                  suppressClick.current = false;
                  return;
                }
                if (playable) props.onPlay(card.id);
              }}
              style={{
                marginLeft: i === 0 ? 0 : -(w - step),
                transform: `translateX(${shiftX}px) rotate(${angle}deg) translateY(${lift}px) scale(${scale})`,
                transformOrigin: "50% 115%",
                transition: "transform 0.12s ease-out, filter 0.12s ease-out",
                filter: props.myTurn && !playable && !isFocus ? "brightness(0.68) saturate(0.75)" : undefined,
                zIndex: isFocus ? 60 : dist === 1 ? 40 : playable ? 20 + i : i,
                background: "transparent",
                border: "none",
                padding: 0,
                cursor: playable ? "pointer" : "default",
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
                  // Anel exatamente sobre o contorno da carta, sem deslocamento.
                  boxShadow: isFocus
                    ? "0 0 0 3px var(--accent2)"
                    : forced
                      ? "0 0 0 3px var(--accent2)"
                      : playable
                        ? "0 0 0 3px var(--accent)"
                        : undefined,
                }}
              >
                <SizedCard width={w}>
                  <CardFace card={card} />
                </SizedCard>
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
      {/* legenda da carta em foco / dica do gesto */}
      <div className="flex h-6 items-center justify-center px-2" aria-live="polite">
        {focusedCard ? (
          <span className="comic-chip whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-black">
            {cardName(focusedCard)}
            {focusedPlayable ? " · toque para jogar" : props.myTurn ? " · não jogável agora" : ""}
          </span>
        ) : n > 7 ? (
          <span className="text-[11px] font-bold" style={{ color: "var(--page-dim)" }}>
            Passe o dedo sobre as cartas para ver melhor
          </span>
        ) : null}
      </div>
    </div>
  );
}

function statusText(room: Room, myTurn: boolean, turnPlayer: Player | undefined): string {
  if (room.you.spectating && room.status === "playing") {
    return "Você está assistindo — entra jogando na próxima partida.";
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
    if (turnPlayer.isBot) return `${turnPlayer.name} jogando…`;
    return room.trick.length === 0 ? `${turnPlayer.name} abre a vaza.` : `Vez de ${turnPlayer.name}.`;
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
    return `Baralho acabou e você não tem ${suit}: recolha a vaza, some os pontos e abra outra com outro naipe${room.you.playableIds.length > 0 ? " — ou gaste o coringa" : ""}.`;
  return `Jogue ${suit} ${SUIT_GLYPH[room.ledSuit]} — ou um coringa, se quiser.`;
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
}: {
  player: Player;
  room: Room;
  isLeader: boolean;
  remainingS: number | null;
  timePct: number;
  urgent: boolean;
}) {
  const isTurn = room.turnId === player.id && room.status === "playing";
  const isMe = player.id === room.you.playerId;
  return (
    <div
      className="relative flex shrink-0 items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2"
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
            <span role="img" aria-label="Líder nos pontos" className="inline-flex shrink-0">
              <CrownMark size={13} />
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
          {room.lastTrick?.tied && room.lastTrick.winnerId && (
            <p className="mt-1 text-center text-sm font-bold" style={{ color: "var(--page-dim)" }}>
              A última vaza empatou na maior carta e não sobraram cartas pra disputar o pote de{" "}
              {room.lastTrick.potCards} cartas — ele ficou com{" "}
              {room.players.find((p) => p.id === room.lastTrick?.winnerId)?.name}, que jogou a maior primeiro.
            </p>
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
                </span>
                <span className="shrink-0 text-right leading-tight">
                  <span className="font-display block text-lg">{p.pile} pontos</span>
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
    ["A mesa", "De 2 a 6 jogadores, com 2, 3 ou 4 baralhos completos misturados (cada baralho tem 52 cartas + 2 coringas). Todo mundo começa com 3 cartas."],
    ["A vaza", "Quem abre a rodada joga qualquer carta e define o naipe. Os outros são obrigados a jogar carta do mesmo naipe. A maior carta do naipe vence a vaza e leva todas as cartas jogadas. Quem venceu abre a próxima rodada."],
    ["Pontuação", "Não conta o número de vazas vencidas, e sim os pontos: cada carta vale 1 ponto. Ganhou uma vaza de 4 cartas? Soma 4 pontos. Levar o pote acumulado de um empate soma todas as cartas dele também. Recolher a vaza e as cartas da reta final também valem 1 ponto por carta. Vence quem somar mais pontos no fim."],
    ["Comprar", "Depois de cada vaza — inclusive uma empatada — cada jogador compra 1 carta, enquanto houver baralho."],
    ["Sem o naipe?", "Toque em Comprar até achar: você compra de uma vez até vir uma carta do naipe — e ao achá-la, é obrigado a jogá-la. As outras cartas compradas ficam na sua mão."],
    ["O coringa", "É a carta mais forte da vaza e a única opcional: pode ser jogado em qualquer naipe. Tem o naipe na mão? Pode jogar o coringa no lugar. Não tem? Pode gastar o coringa em vez de comprar. Se quem abre jogar um coringa, a próxima carta com naipe define o naipe da vaza."],
    ["Empate na maior carta", "Com vários baralhos, a maior carta da vaza pode ser jogada duas ou mais vezes (inclusive dois coringas). Nesse caso ninguém leva a vaza: as cartas ficam acumuladas no pote da mesa e o jogo continua. Quem jogou a maior carta primeiro abre a rodada seguinte, podendo jogar carta de outro naipe. Quem vencer essa rodada fica com todas as cartas — as da vaza empatada que acumulou e as da nova rodada. Se empatar de novo, acumula outra vez, sem limite, até alguém fazer. O pote aparece na mesa com a quantidade de cartas em jogo."],
    ["Fim do baralho", "Se todas as cartas do baralho forem compradas e, na sua vez, você não tiver o naipe da vaza, você recolhe as cartas da vaza — e o pote acumulado de empates, se houver — somando 1 ponto por carta, e abre outra vaza com uma carta de outro naipe. Vale também quando o baralho acaba no meio da sua compra sem vir o naipe. Se tiver coringa, pode gastar o coringa em vez de recolher."],
    ["Reta final (anti-infinito)", "Com mais de 2 jogadores, quando o baralho acabou e sobrarem menos cartas nas mãos do que jogadores na mesa — cartas de menos pra fechar outra vaza completa — a partida encerra na hora: quem ainda tem cartas soma a mão aos seus pontos, 1 ponto por carta. Se só um jogador tiver cartas, elas também viram pontos pra ele. Se a partida encerrar com um pote de empate ainda pendente, sem cartas pra disputá-lo, o pote fica com quem jogou primeiro a maior carta da última vaza empatada."],
    ["Relógio da jogada", "Cada jogada tem no máximo 15 segundos (7 no modo relâmpago, escolhido ao criar a sala). O círculo sobre o jogador da vez mostra o tempo restante. Você pode jogar, comprar ou recolher a qualquer momento da sua vez — o relógio é só o limite. Se o tempo estourar, a jogada é automática: quem tem o naipe joga a maior carta do naipe; quem não tem compra automaticamente até vir o naipe e joga; sem baralho e sem o naipe, recolhe a vaza e abre outra."],
    ["Entrar no meio", "Amigo que entrar com o código durante a partida assiste como espectador e entra jogando na próxima partida ou revanche."],
    ["Vitória", "Quando baralho e mãos acabarem, quem tiver mais pontos é o Rei do Monte. Empate nos pontos divide a coroa."],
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
                ? `Última vaza (${room.lastTrick.number}) — empate na maior carta; o pote de ${room.lastTrick.potCards} cartas ficou com ${lastWinner.name}, que jogou a maior primeiro`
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
