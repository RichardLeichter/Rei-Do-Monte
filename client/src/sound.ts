// Sons de carta sintetizados via WebAudio — sem arquivos de áudio.
// Refinados para serem suaves e bonitos: ruído "rosado" (sem estalo
// áspero), envelopes com ataque macio, volume equilibrado por um ganho
// mestre com compressor, e tons quentes com harmônico discreto.
// O mudo (rei-som) é respeitado em todas as chamadas.
import { storageGet, storageSet } from "./storage";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = storageGet("rei-som") !== "off";
let lastSlideAt = 0;

export function soundEnabled(): boolean {
  return enabled;
}
export function setSoundEnabled(on: boolean): void {
  enabled = on;
  storageSet("rei-som", on ? "on" : "off");
  if (master && ctx) {
    // Fecha/abre o mestre com rampa curta: nada de clique ao mutar.
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.02);
  }
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      // Cadeia mestre: ganho equilibrado -> compressor suave -> saída.
      // Segura picos quando vários sons tocam juntos (vaza + vitória).
      master = ctx.createGain();
      master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 24;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      const warmth = ctx.createBiquadFilter();
      warmth.type = "lowpass";
      warmth.frequency.value = 7200;
      warmth.Q.value = 0.4;
      master.connect(warmth).connect(comp).connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function out(): GainNode | null {
  return ac() && master ? master : null;
}

/**
 * Ruído de papel/carta: buffer rosado (filtro passa-baixas de um polo
 * na geração tira o chiado áspero), envelope com ataque e queda suaves
 * e varredura de frequência opcional — o "swish" da carta deslizando.
 */
function paperNoise(opts: {
  duration: number;
  freq: number;
  freqEnd?: number;
  gain: number;
  type?: BiquadFilterType;
  delay?: number;
  q?: number;
}) {
  const audio = ac();
  const dest = out();
  if (!audio || !dest) return;
  const { duration, freq, freqEnd, gain, type = "bandpass", delay = 0, q = 0.8 } = opts;
  const t = audio.currentTime + delay;
  const len = Math.max(1, Math.floor(audio.sampleRate * duration));
  const buffer = audio.createBuffer(1, len, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // rosado: menos agudo, mais papel
    const pos = i / len;
    const env = Math.sin(Math.PI * Math.min(1, pos * 1.15)) ** 1.4; // entra e sai macio
    data[i] = last * env * 2.4;
  }
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
  const g = audio.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, duration * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
  src.connect(filter).connect(g).connect(dest);
  src.start(t);
  src.stop(t + duration + 0.05);
}

/** Tom quente: fundamental senoidal + harmônico discreto, ataque macio. */
function tone(freq: number, start: number, duration: number, gain = 0.06, type: OscillatorType = "sine") {
  const audio = ac();
  const dest = out();
  if (!audio || !dest) return;
  const t = audio.currentTime + start;
  const g = audio.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
  g.connect(dest);
  const osc = audio.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.connect(g);
  osc.start(t);
  osc.stop(t + duration + 0.05);
  // Harmônico uma oitava acima, bem baixinho: brilho sem aspereza.
  const harm = audio.createOscillator();
  const hg = audio.createGain();
  harm.type = "sine";
  harm.frequency.setValueAtTime(freq * 2, t);
  hg.gain.setValueAtTime(0, t);
  hg.gain.linearRampToValueAtTime(gain * 0.22, t + 0.025);
  hg.gain.exponentialRampToValueAtTime(0.0008, t + duration * 0.8);
  harm.connect(hg).connect(dest);
  harm.start(t);
  harm.stop(t + duration + 0.05);
}

/** Toque macio de carta pousando na mesa (corpo grave curto). */
function softThud(delay = 0, gain = 0.05) {
  const audio = ac();
  const dest = out();
  if (!audio || !dest) return;
  const t = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(190, t);
  osc.frequency.exponentialRampToValueAtTime(105, t + 0.11);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
  osc.connect(g).connect(dest);
  osc.start(t);
  osc.stop(t + 0.2);
}

export const sfx = {
  /** Carta virando (comprada entrando na mão, jogada dos outros). */
  flip() {
    paperNoise({ duration: 0.16, freq: 1500, freqEnd: 2900, gain: 0.075 });
  },
  /** Carta jogada: desliza e pousa na mesa. */
  play() {
    paperNoise({ duration: 0.15, freq: 2400, freqEnd: 950, gain: 0.08 });
    softThud(0.07, 0.045);
  },
  /** Compra: puxar a carta do baralho. */
  draw() {
    paperNoise({ duration: 0.2, freq: 1900, freqEnd: 3100, gain: 0.06 });
    paperNoise({ duration: 0.12, freq: 1100, freqEnd: 700, gain: 0.03, delay: 0.1 });
  },
  /** Embaralhar/distribuir: três riffles suaves. */
  shuffle() {
    paperNoise({ duration: 0.3, freq: 1300, freqEnd: 2100, gain: 0.055 });
    paperNoise({ duration: 0.26, freq: 1700, freqEnd: 1100, gain: 0.045, delay: 0.16 });
    paperNoise({ duration: 0.22, freq: 1500, freqEnd: 2300, gain: 0.04, delay: 0.34 });
  },
  /** Coringa: arpejo brilhante com cintilância de papel. */
  joker() {
    tone(880, 0, 0.22, 0.05, "triangle");
    tone(1174.66, 0.09, 0.24, 0.05, "triangle");
    tone(1567.98, 0.18, 0.38, 0.055, "triangle");
    paperNoise({ duration: 0.3, freq: 3200, freqEnd: 4200, gain: 0.018, delay: 0.05 });
  },
  /** Vaza ganha: duas notas quentes + cartas deslizando pra você. */
  trickWin() {
    tone(659.25, 0, 0.24, 0.05, "triangle");
    tone(987.77, 0.11, 0.4, 0.055, "triangle");
    paperNoise({ duration: 0.28, freq: 1000, freqEnd: 1900, gain: 0.04, delay: 0.04 });
  },
  /** Vitória: fanfarra curta e redonda, com acorde final. */
  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.15, 0.5, 0.06, "triangle"));
    tone(1318.51, 0.62, 0.85, 0.06, "triangle");
    tone(783.99, 0.62, 0.85, 0.035, "sine");
    tone(523.25, 0.62, 0.85, 0.03, "sine");
    paperNoise({ duration: 0.5, freq: 1400, freqEnd: 2600, gain: 0.025, delay: 0.1 });
  },
  /** Toque de botão: clique macio, quase um "toc" de madeira. */
  click() {
    tone(620, 0, 0.07, 0.022, "triangle");
    paperNoise({ duration: 0.05, freq: 1800, gain: 0.012 });
  },
  /** Carta saindo da mão ao começar o arraste: swish curto e macio. */
  lift() {
    paperNoise({ duration: 0.18, freq: 1300, freqEnd: 2600, gain: 0.04 });
  },
  /** Deslize enquanto arrasta (limitado pra não empilhar). */
  slide() {
    const now = performance.now();
    if (now - lastSlideAt < 90) return;
    lastSlideAt = now;
    paperNoise({ duration: 0.1, freq: 2000, freqEnd: 1400, gain: 0.014 });
  },
  /** Carta pousando na mesa ao soltar: deslize + toque macio. */
  drop() {
    paperNoise({ duration: 0.16, freq: 2300, freqEnd: 850, gain: 0.055 });
    softThud(0.08, 0.05);
  },
  /** Vaza recolhida: várias cartas deslizando juntas pro vencedor. */
  collect() {
    paperNoise({ duration: 0.36, freq: 950, freqEnd: 2000, gain: 0.05 });
    paperNoise({ duration: 0.28, freq: 1500, freqEnd: 900, gain: 0.038, delay: 0.13 });
    softThud(0.34, 0.04);
  },
};
