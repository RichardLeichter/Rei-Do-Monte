// Soft synthesized card sounds via WebAudio — no audio files needed.
import { storageGet, storageSet } from "./storage";
let ctx: AudioContext | null = null;
let enabled = storageGet("rei-som") !== "off";

export function soundEnabled(): boolean {
  return enabled;
}
export function setSoundEnabled(on: boolean): void {
  enabled = on;
  storageSet("rei-som", on ? "on" : "off");
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noiseBurst(duration: number, freq: number, gain: number, type: BiquadFilterType = "bandpass") {
  const audio = ac();
  if (!audio) return;
  const len = Math.floor(audio.sampleRate * duration);
  const buffer = audio.createBuffer(1, len, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = 0.9;
  const g = audio.createGain();
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
  src.connect(filter).connect(g).connect(audio.destination);
  src.start();
}

function tone(freq: number, start: number, duration: number, gain = 0.08, type: OscillatorType = "sine") {
  const audio = ac();
  if (!audio) return;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  const t = audio.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(g).connect(audio.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

export const sfx = {
  flip() {
    noiseBurst(0.12, 2400, 0.12);
  },
  play() {
    noiseBurst(0.09, 900, 0.16, "lowpass");
    tone(180, 0, 0.09, 0.05, "triangle");
  },
  draw() {
    noiseBurst(0.16, 3200, 0.09);
  },
  shuffle() {
    noiseBurst(0.35, 1800, 0.1);
    setTimeout(() => noiseBurst(0.3, 2200, 0.08), 140);
  },
  joker() {
    tone(880, 0, 0.16, 0.07, "triangle");
    tone(1174, 0.09, 0.18, 0.07, "triangle");
    tone(1568, 0.18, 0.28, 0.08, "triangle");
  },
  trickWin() {
    tone(659, 0, 0.18, 0.07, "triangle");
    tone(988, 0.11, 0.3, 0.08, "triangle");
    noiseBurst(0.2, 1400, 0.06);
  },
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.14, 0.42, 0.09, "triangle"));
    tone(1318, 0.58, 0.7, 0.09, "triangle");
  },
  click() {
    tone(660, 0, 0.05, 0.03, "triangle");
  },
};
