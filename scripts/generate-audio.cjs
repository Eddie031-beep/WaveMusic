const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "public", "audio");
fs.mkdirSync(OUT, { recursive: true });

const SR = 22050;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

function writeWav(filename, samples) {
  const dataLength = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLength);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataLength, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataLength, 40);
  for (let i = 0; i < samples.length; i++) {
    let s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE((s * 32767) | 0, 44 + i * 2);
  }
  fs.writeFileSync(path.join(OUT, filename), buf);
}

function synth({ seed, bpm, bars, root, scale, style, duration }) {
  const rand = mulberry32(seed);
  const beat = 60 / bpm;
  const total = duration;
  const n = Math.floor(total * SR);
  const out = new Float32Array(n);
  const chords = [];
  const degrees = style === "minor" ? [0, 5, 3, 4] : [0, 4, 5, 3];
  for (let b = 0; b < bars; b++) {
    const deg = degrees[b % degrees.length];
    const oct = b % 8 >= 4 ? 12 : 0;
    const base = root + deg + oct;
    chords.push([base, base + (scale === "minor" ? 3 : 4), base + 7, base + 12]);
  }

  const noteAt = (t) => {
    const b = Math.floor(t / (beat * 4));
    const chord = chords[Math.min(b, chords.length - 1)];
    return chord;
  };

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const barIdx = Math.floor(t / (beat * 4));
    const chord = chords[barIdx % chords.length];
    const beatPos = (t % (beat * 4)) / (beat * 4);
    let v = 0;

    for (let k = 0; k < 3; k++) {
      const f = NOTE(chord[k]);
      const env = Math.min(1, t * 4) * (0.55 + 0.45 * Math.cos(beatPos * Math.PI * 2));
      v += Math.sin(2 * Math.PI * f * t + k) * 0.05 * env;
      v += Math.sin(2 * Math.PI * f * 2 * t) * 0.012 * env;
    }

    const step = Math.floor(t / (beat / 2));
    const stepT = (t % (beat / 2)) / (beat / 2);
    const arp = chord[step % chord.length] + 12;
    const arpEnv = Math.exp(-stepT * 5.5);
    const arpF = NOTE(arp);
    v += Math.sin(2 * Math.PI * arpF * t) * 0.07 * arpEnv;
    v += Math.sin(2 * Math.PI * arpF * 2.005 * t) * 0.02 * arpEnv;

    const bassEnv = Math.exp(-((t % beat) / beat) * 3.2);
    v += Math.sin(2 * Math.PI * NOTE(chord[0] - 24) * t) * 0.16 * bassEnv;

    const hatPos = (t % (beat / 2)) / (beat / 2);
    const hatEnv = Math.exp(-hatPos * 45);
    v += (rand() * 2 - 1) * 0.045 * hatEnv;
    if (Math.floor(t / beat) % 2 === 0) {
      const kickPos = (t % beat) / beat;
      const kickEnv = Math.exp(-kickPos * 18);
      v += Math.sin(2 * Math.PI * (55 + 60 * kickEnv) * t) * 0.22 * kickEnv;
    }

    const fadeIn = Math.min(1, t / 2);
    const fadeOut = Math.min(1, (total - t) / 3);
    out[i] = v * fadeIn * Math.max(0, fadeOut);
  }

  const peak = out.reduce((m, s) => Math.max(m, Math.abs(s)), 0) || 1;
  for (let i = 0; i < n; i++) out[i] = (out[i] / peak) * 0.82;
  return out;
}

const tracks = [
  { file: "midnight-drive.wav", seed: 11, bpm: 112, bars: 16, root: 57, scale: "minor", style: "minor", duration: 188 },
  { file: "neon-skyline.wav", seed: 23, bpm: 120, bars: 16, root: 60, scale: "minor", style: "minor", duration: 162 },
  { file: "velvet-hours.wav", seed: 37, bpm: 96, bars: 16, root: 53, scale: "major", style: "major", duration: 175 },
  { file: "paper-planes.wav", seed: 41, bpm: 104, bars: 16, root: 55, scale: "major", style: "major", duration: 146 },
  { file: "afterglow.wav", seed: 53, bpm: 88, bars: 16, root: 50, scale: "minor", style: "minor", duration: 193 },
  { file: "golden-hour.wav", seed: 67, bpm: 100, bars: 16, root: 58, scale: "major", style: "major", duration: 168 },
  { file: "static-hearts.wav", seed: 79, bpm: 128, bars: 16, root: 52, scale: "minor", style: "minor", duration: 154 },
  { file: "slow-burn.wav", seed: 83, bpm: 92, bars: 16, root: 48, scale: "minor", style: "minor", duration: 201 },
  { file: "sunroom.wav", seed: 97, bpm: 108, bars: 16, root: 62, scale: "major", style: "major", duration: 158 },
  { file: "glass-ocean.wav", seed: 101, bpm: 116, bars: 16, root: 56, scale: "minor", style: "minor", duration: 184 },
  { file: "honeycomb.wav", seed: 113, bpm: 84, bars: 16, root: 60, scale: "major", style: "major", duration: 149 },
  { file: "last-train-home.wav", seed: 127, bpm: 124, bars: 16, root: 51, scale: "minor", style: "minor", duration: 171 },
];

for (const t of tracks) {
  const samples = synth(t);
  writeWav(t.file, samples);
  console.log(t.file, (samples.length / SR).toFixed(1) + "s");
}
