// Tutorial jogável de ~1 minuto: partida guiada curta contra o Barão,
// ensinando na prática seguir o naipe, abrir a vaza, comprar até achar
// (carta obrigatória), coringa opcional (escolha de verdade), empate
// com pote e a recolhida (cartas pra mão com pontinho dourado, nunca
// ponto — nem recolhendo de novo). Pouco texto, seta e destaque
// na carta/ação certa, pular a qualquer hora. É treino local: não cria
// sala, não toca no servidor e usa só os sons que já existem no jogo.
import { useEffect, useRef, useState } from "react";
import {
  CardBack,
  CardFace,
  CoinMark,
  TrophyArt,
  cardName,
  type CardData,
  type Suit,
} from "./Card";
import { sfx } from "./sound";

const c = (id: string, suit: Suit | null, rank: number, collectedOnce = false): CardData => ({
  id,
  suit,
  rank,
  collectedOnce: collectedOnce || undefined,
});

const LESSONS = [
  "Siga o naipe",
  "Abra a vaza",
  "Compre até achar",
  "Coringa opcional",
  "Empate e pote",
  "Leve o pote",
  "Recolhida: pra mão",
  "Recolhida: sem ponto",
];

interface Scene {
  /** Carta que o Barão já jogou na mesa (null = você abre). */
  botCard: CardData | null;
  hand: CardData[];
  /** Cartas que a lição aceita (destaque + seta). */
  targets: string[];
  deck: number;
  instruction: string;
  wrongHint: string;
}

export function Tutorial({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [hint, setHint] = useState("");
  const [scoreYou, setScoreYou] = useState(0);
  const [scoreBot, setScoreBot] = useState(0);
  const [pot, setPot] = useState(0);
  const [jokerKept, setJokerKept] = useState<boolean | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [played, setPlayed] = useState<CardData | null>(null);
  const [botResponse, setBotResponse] = useState<CardData | null>(null);
  const [shakeId, setShakeId] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    sfx.shuffle();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const pending = timers.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      pending.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const kept = jokerKept === true;
  const jokerInHand = kept ? [c("tut-joker", null, 15)] : [];

  const scene: Scene = (() => {
    switch (step) {
      case 0:
        return {
          botCard: c("tut-b-7h", "hearts", 7),
          hand: [c("tut-9h", "hearts", 9), c("tut-4c", "clubs", 4), c("tut-kd", "diamonds", 13)],
          targets: ["tut-9h"],
          deck: 18,
          instruction: "Barão abriu copas ♥. Toque na sua carta de copas.",
          wrongHint: "Tem que seguir o naipe: copas ♥.",
        };
      case 1:
        return {
          botCard: null,
          hand: [c("tut-4c", "clubs", 4), c("tut-kd", "diamonds", 13), c("tut-5h", "hearts", 5)],
          targets: ["tut-kd"],
          deck: 16,
          instruction: "Você venceu, você abre a próxima. Toque no K♦.",
          wrongHint: "Nesta lição, abra com o K♦.",
        };
      case 2:
        return drawn
          ? {
              botCard: c("tut-b-qs", "spades", 12),
              hand: [
                c("tut-4c", "clubs", 4),
                c("tut-5h", "hearts", 5),
                c("tut-8d", "diamonds", 8),
                c("tut-6d", "diamonds", 6),
                c("tut-10s", "spades", 10),
              ],
              targets: ["tut-10s"],
              deck: 12,
              instruction: "Achou o 10♠: a carta comprada é a da vez. Toque nela.",
              wrongHint: "A carta que você achou comprando tem que ser jogada.",
            }
          : {
              botCard: c("tut-b-qs", "spades", 12),
              hand: [c("tut-4c", "clubs", 4), c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8)],
              targets: [],
              deck: 14,
              instruction: "Sem espadas ♠ na mão: toque no monte e compre até achar.",
              wrongHint: "Sem o naipe, primeiro compra no monte.",
            };
      case 3:
        return {
          botCard: c("tut-b-8c", "clubs", 8),
          hand: [
            c("tut-4c", "clubs", 4),
            c("tut-5h", "hearts", 5),
            c("tut-8d", "diamonds", 8),
            c("tut-6d", "diamonds", 6),
            c("tut-joker", null, 15),
          ],
          targets: ["tut-4c", "tut-joker"],
          deck: 10,
          instruction: "Coringa é opcional: guarde com o 4♣ ou vença agora com ele. Você escolhe.",
          wrongHint: "Siga paus ♣ com o 4♣ — ou gaste o coringa.",
        };
      case 4:
        // Quem venceu a lição do coringa abre; o outro empata com o 10♦.
        return kept
          ? {
              botCard: c("tut-b-10d", "diamonds", 10),
              hand: [c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8), c("tut-6d", "diamonds", 6), c("tut-joker", null, 15), c("tut-10d", "diamonds", 10)],
              targets: ["tut-10d"],
              deck: 8,
              instruction: "Barão abriu 10♦. Você tem outro 10♦: toque nele.",
              wrongHint: "Nesta lição, jogue o 10♦ pra ver o empate.",
            }
          : {
              botCard: null,
              hand: [c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8), c("tut-6d", "diamonds", 6), c("tut-10d", "diamonds", 10)],
              targets: ["tut-10d"],
              deck: 8,
              instruction: "Você abre com o 10♦. Toque nele — olha o que o Barão tem…",
              wrongHint: "Nesta lição, abra com o 10♦.",
            };
      case 5:
        // Abre quem jogou a maior empatada primeiro.
        return kept
          ? {
              botCard: c("tut-b-6h", "hearts", 6),
              hand: [c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8), c("tut-6d", "diamonds", 6), c("tut-joker", null, 15), c("tut-ah", "hearts", 14)],
              targets: ["tut-ah"],
              deck: 4,
              instruction: "Pote de 2 na mesa. Barão abriu copas: toque no A♥ e leve tudo.",
              wrongHint: "Siga copas ♥ com o A♥ pra levar o pote.",
            }
          : {
              botCard: null,
              hand: [c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8), c("tut-6d", "diamonds", 6), c("tut-ah", "hearts", 14)],
              targets: ["tut-ah"],
              deck: 4,
              instruction: "Pote de 2 na mesa. Você abre de novo: toque no A♥.",
              wrongHint: "Nesta lição, abra com o A♥ pra levar o pote.",
            };
      case 6:
        return {
          botCard: null,
          hand: [c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8), c("tut-6d", "diamonds", 6), ...jokerInHand, c("tut-7s", "spades", 7)],
          targets: ["tut-7s"],
          deck: 0,
          instruction: "O monte acabou. Você abre com o 7♠ — o Barão não tem espadas…",
          wrongHint: "Nesta lição, abra com o 7♠.",
        };
      default:
        return {
          botCard: c("tut-b-7s", "spades", 7, true),
          hand: [c("tut-5h", "hearts", 5), c("tut-8d", "diamonds", 8), c("tut-6d", "diamonds", 6), ...jokerInHand],
          targets: [],
          deck: 0,
          instruction: kept
            ? "Barão abriu o 7♠ do pontinho. Sem espadas e sem monte: toque em Passar. (O coringa também serviria.)"
            : "Barão abriu o 7♠ do pontinho. Sem espadas e sem monte: toque em Passar.",
          wrongHint: "Sem o naipe e sem monte, a saída é passar.",
        };
    }
  })();

  const awaitingDeck = step === 2 && !drawn && !feedback;
  const awaitingPass = step === 7 && !feedback;
  const handShown = played ? scene.hand.filter((card) => card.id !== played.id) : scene.hand;
  const tableBot = botResponse ?? scene.botCard;

  const wrong = (id: string) => {
    if (feedback) return;
    sfx.invalid();
    setHint(scene.wrongHint);
    setShakeId(id);
    later(() => setShakeId(null), 420);
  };

  const finish = (text: string) => {
    setHint("");
    setFeedback(text);
  };

  const playCard = (card: CardData) => {
    if (feedback) return;
    if (!scene.targets.includes(card.id)) {
      wrong(card.id);
      return;
    }
    setPlayed(card);
    sfx.play();
    switch (step) {
      case 0:
        setScoreYou((v) => v + 2);
        later(() => sfx.trickWin(), 380);
        finish("9 maior que 7: a maior carta do naipe leva a vaza. +2 pra você.");
        break;
      case 1:
        setBotResponse(c("tut-b-ad", "diamonds", 14));
        setScoreBot((v) => v + 2);
        later(() => sfx.collect(), 380);
        finish("Barão seguiu com o A♦, maior que o K: vaza dele, +2 pro Barão.");
        break;
      case 2:
        setScoreBot((v) => v + 2);
        later(() => sfx.collect(), 380);
        finish("Q maior que 10: vaza do Barão. E comprar encheu sua mão.");
        break;
      case 3:
        if (card.suit === null) {
          setJokerKept(false);
          setScoreYou((v) => v + 2);
          later(() => sfx.trickWin(), 380);
          finish("Coringa vence qualquer carta: +2 pra você. Gastou, mas levou.");
        } else {
          setJokerKept(true);
          setScoreBot((v) => v + 2);
          later(() => sfx.collect(), 380);
          finish("Guardou o coringa: 8 maior que 4, vaza do Barão. Ele fica pra depois.");
        }
        break;
      case 4:
        if (!kept) setBotResponse(c("tut-b-10d", "diamonds", 10));
        setPot(2);
        later(() => sfx.tie(), 320);
        finish("Empate na maior carta! Ninguém leva: as duas acumulam no pote.");
        break;
      case 5:
        if (!kept) setBotResponse(c("tut-b-6h", "hearts", 6));
        setPot(0);
        setScoreYou((v) => v + 4);
        later(() => sfx.trickWin(), 380);
        finish("+4 pra você: a vaza de agora + o pote acumulado. E o monte acabou…");
        break;
      case 6:
        later(() => sfx.collect(), 420);
        finish("Barão sem espadas e sem monte: recolheu a carta pra mão dele, com pontinho dourado — recolher não dá ponto.");
        break;
      default:
        break;
    }
  };

  const tapDeck = () => {
    if (feedback) return;
    if (!awaitingDeck) {
      wrong("deck");
      setHint(scene.deck === 0 ? "Monte vazio: não dá pra comprar." : "Agora não precisa comprar.");
      return;
    }
    setDrawn(true);
    setHint("");
    sfx.draw(2);
  };

  const tapPass = () => {
    if (!awaitingPass) return;
    // Recolher de novo continua sem ponto: placar não mexe.
    sfx.collect();
    finish("Recolheu de novo e continua sem ponto: a carta do pontinho sai de jogo. Ponto só vencendo vaza!");
  };

  const advance = () => {
    if (step >= LESSONS.length - 1) {
      setDone(true);
      sfx.fanfare();
      return;
    }
    setStep((v) => v + 1);
    setFeedback(null);
    setHint("");
    setPlayed(null);
    setBotResponse(null);
    setDrawn(false);
    sfx.passTurn();
  };

  const restart = () => {
    setStep(0);
    setFeedback(null);
    setHint("");
    setScoreYou(0);
    setScoreBot(0);
    setPot(0);
    setJokerKept(null);
    setDrawn(false);
    setPlayed(null);
    setBotResponse(null);
    setDone(false);
    sfx.shuffle();
  };

  return (
    <main
      className="anim-screen-in relative z-[1] mx-auto flex w-full min-w-0 max-w-[640px] flex-col px-3 pb-safe pt-3 min-[420px]:px-4"
      style={{ height: "var(--rdm-vh, 100dvh)" }}
      aria-label="Tutorial jogável do Rei do Monte"
    >
      {/* topo: lição, progresso e pular (sempre visível) */}
      <div className="flex items-center gap-2">
        <span className="comic-chip font-display rounded-full px-3 py-1 text-sm uppercase tracking-wide">
          Tutorial
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-black" aria-live="polite">
          {done ? "Pronto!" : `${step + 1}/${LESSONS.length} · ${LESSONS[step]}`}
        </span>
        <button
          type="button"
          data-sfx="back"
          onClick={onClose}
          className="comic-chip font-display shrink-0 rounded-full px-3.5 py-1.5 text-sm uppercase tracking-wide"
          aria-label="Pular o tutorial e voltar ao início"
        >
          Pular
        </button>
      </div>
      <div
        className="mt-2 h-2.5 overflow-hidden rounded-full"
        style={{ border: "2px solid var(--ink-line)", background: "rgba(255,255,255,0.55)" }}
        role="progressbar"
        aria-label="Progresso do tutorial"
        aria-valuemin={0}
        aria-valuemax={LESSONS.length}
        aria-valuenow={done ? LESSONS.length : step}
      >
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${((done ? LESSONS.length : step) / LESSONS.length) * 100}%`,
            background: "var(--accent)",
          }}
        />
      </div>

      {done ? (
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-center">
          <TrophyArt size={92} />
          <h2 className="font-display title-pop text-3xl uppercase leading-tight min-[420px]:text-4xl">
            Você já sabe jogar!
          </h2>
          <p className="comic-chip font-display rounded-full px-4 py-1.5 text-lg" role="status">
            Você {scoreYou} × {scoreBot} Barão
          </p>
          <ul className="flex max-w-[440px] flex-wrap justify-center gap-1.5" aria-label="Resumo do que você aprendeu">
            {["Siga o naipe", "Compre até achar", "Coringa opcional", "Empate vira pote", "Recolhida não dá ponto"].map(
              (line) => (
                <li key={line} className="comic-chip rounded-full px-3 py-1 text-[13px] font-black">
                  {line}
                </li>
              ),
            )}
          </ul>
          <div className="mt-2 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              data-sfx="back"
              onClick={onClose}
              className="comic-btn font-display rounded-2xl px-7 py-3 text-xl uppercase tracking-wide"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Jogar de verdade
            </button>
            <button
              type="button"
              onClick={restart}
              className="comic-btn font-display rounded-2xl px-5 py-3 text-lg uppercase tracking-wide"
              style={{ background: "#ffffff", color: "#141414" }}
            >
              Repetir
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* placar curto */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5" aria-label={`Placar do treino: você ${scoreYou}, Barão ${scoreBot}${pot > 0 ? `, pote com ${pot} cartas` : ""}`}>
            <span className="comic-chip flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-black">
              {scoreYou > scoreBot && <CoinMark size={16} />} Você {scoreYou}
            </span>
            <span className="comic-chip flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-black">
              {scoreBot > scoreYou && <CoinMark size={16} />} Barão {scoreBot}
            </span>
            {pot > 0 && (
              <span
                className="comic-chip anim-pop-in font-display rounded-full px-3 py-1 text-sm uppercase"
                style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
                role="status"
              >
                Pote: {pot} cartas
              </span>
            )}
          </div>

          {/* instrução / resultado: uma frase por vez */}
          <div className="mt-2.5 flex min-h-[64px] items-center justify-center">
            <p
              key={feedback ?? scene.instruction}
              className="speech anim-pop-in w-full max-w-[520px] px-4 py-2.5 text-center text-[15px] font-bold leading-snug min-[420px]:text-base"
              aria-live="polite"
            >
              {feedback ?? scene.instruction}
            </p>
          </div>

          {/* mesa */}
          <section className="table-felt relative mt-2 flex min-h-0 flex-1 flex-col rounded-3xl px-3 py-3" aria-label="Mesa do treino">
            <div className="flex items-start justify-between gap-2">
              {/* monte */}
              <div className="flex flex-col items-center gap-1">
                <div className="relative pt-5">
                  {awaitingDeck && <span aria-hidden className="tut-arrow">▼</span>}
                  <button
                    type="button"
                    data-sfx="none"
                    onClick={tapDeck}
                    aria-label={
                      awaitingDeck
                        ? `Comprar no monte até achar espadas (${scene.deck} cartas)`
                        : scene.deck === 0
                          ? "Monte vazio"
                          : `Monte com ${scene.deck} cartas`
                    }
                    className={awaitingDeck ? "tut-highlight block rounded-xl" : "block rounded-xl"}
                    style={{ opacity: scene.deck === 0 ? 0.45 : 1 }}
                  >
                    <TutCard width="clamp(44px, 13vw, 56px)">
                      <CardBack />
                    </TutCard>
                  </button>
                </div>
                <span className="comic-chip rounded-full px-2 py-0.5 text-[11px] font-black">
                  Monte {scene.deck}
                </span>
              </div>

              {/* Barão */}
              <div className="flex flex-col items-center gap-1">
                <span className="comic-chip flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-sm font-black">
                  <span
                    aria-hidden
                    className="font-display flex h-6 w-6 items-center justify-center rounded-full text-[13px]"
                    style={{ background: "var(--ink-line)", color: "var(--on-ink)" }}
                  >
                    B
                  </span>
                  Barão
                </span>
                <div aria-hidden className="flex">
                  {[0, 1, 2].map((i) => (
                    <div key={i} style={{ marginLeft: i === 0 ? 0 : -14 }}>
                      <TutCard width="30px">
                        <CardBack />
                      </TutCard>
                    </div>
                  ))}
                </div>
              </div>

              <span aria-hidden className="w-[52px] shrink-0" />
            </div>

            {/* cartas da vaza */}
            <div className="flex min-h-0 flex-1 items-center justify-center gap-3 min-[420px]:gap-5">
              {tableBot ? (
                <figure className="anim-card-in m-0 text-center">
                  <TutCard width="clamp(66px, 20vw, 86px)">
                    <CardFace card={tableBot} />
                  </TutCard>
                  <figcaption className="mt-1 text-[11px] font-black uppercase tracking-wide" style={{ color: "var(--felt-ink)", textShadow: "1px 1px 0 rgba(10,10,10,0.3)" }}>
                    Barão
                  </figcaption>
                </figure>
              ) : (
                <span className="comic-chip rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide">
                  Sua vez de abrir
                </span>
              )}
              {played && (
                <figure className="anim-card-in m-0 text-center">
                  <TutCard width="clamp(66px, 20vw, 86px)">
                    <CardFace card={played} />
                  </TutCard>
                  <figcaption className="mt-1 text-[11px] font-black uppercase tracking-wide" style={{ color: "var(--felt-ink)", textShadow: "1px 1px 0 rgba(10,10,10,0.3)" }}>
                    Você
                  </figcaption>
                </figure>
              )}
              {step === 6 && feedback && (
                <span className="comic-chip anim-pop-in max-w-[130px] rounded-2xl px-2.5 py-1.5 text-center text-[12px] font-black leading-tight" role="status">
                  7♠ recolhido → mão do Barão
                </span>
              )}
            </div>
          </section>

          {/* sua mão */}
          <section className="shrink-0 pt-1" aria-label="Sua mão no treino">
            <div className="flex items-end justify-center gap-1.5 min-[420px]:gap-2.5">
              {handShown.map((card) => {
                const target = !feedback && scene.targets.includes(card.id);
                return (
                  <div key={card.id} className="relative pt-5">
                    {target && <span aria-hidden className="tut-arrow">▼</span>}
                    <button
                      type="button"
                      data-hand-card=""
                      data-sfx="none"
                      onClick={() => playCard(card)}
                      aria-label={target ? `Jogar ${cardName(card)} (toque nesta)` : `Jogar ${cardName(card)}`}
                      className={`${target ? "tut-highlight" : ""} ${shakeId === card.id ? "tut-shake" : ""} block rounded-xl transition-transform active:scale-95`}
                      style={{
                        opacity: feedback || target ? 1 : 0.55,
                        transform: target ? "translateY(-6px)" : undefined,
                      }}
                    >
                      <TutCard width="clamp(56px, 16.5vw, 78px)">
                        <CardFace card={card} />
                      </TutCard>
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mt-1 text-center text-[11px] font-black uppercase tracking-wide" style={{ color: "var(--page-dim)" }}>
              Sua mão
            </p>
          </section>

          {/* ação / dica / continuar */}
          <div className="flex min-h-[58px] shrink-0 flex-col items-center justify-start gap-1 pb-1 pt-1.5">
            {feedback ? (
              <button
                type="button"
                onClick={advance}
                className="comic-btn font-display w-full max-w-[420px] rounded-2xl px-6 py-3 text-xl uppercase tracking-wide"
                style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
              >
                {step >= LESSONS.length - 1 ? "Terminar" : "Continuar"}
              </button>
            ) : awaitingPass ? (
              <div className="relative pt-4">
                <span aria-hidden className="tut-arrow">▼</span>
                <button
                  type="button"
                  data-sfx="none"
                  onClick={tapPass}
                  aria-label="Passar a vez e recolher a carta do pontinho dourado"
                  className="comic-btn tut-highlight font-display min-w-[220px] rounded-2xl px-6 py-3 text-xl uppercase tracking-wide"
                  style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
                >
                  Passar · recolher
                </button>
              </div>
            ) : hint ? (
              <p className="anim-pop-in text-center text-sm font-black" role="alert">
                {hint}
              </p>
            ) : (
              <span aria-hidden className="text-sm font-black" style={{ color: "var(--page-dim)" }}>
                {awaitingDeck ? "Toque no monte, no canto da mesa" : "Toque na carta destacada"}
              </span>
            )}
          </div>
        </>
      )}
    </main>
  );
}

/** Carta com largura fluida (container-query units, igual ao SizedCard). */
function TutCard({ width, children }: { width: string; children: React.ReactNode }) {
  return <div style={{ width, flexShrink: 0, containerType: "inline-size" }}>{children}</div>;
}
