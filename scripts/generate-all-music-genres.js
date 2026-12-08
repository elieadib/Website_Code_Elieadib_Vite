const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const SAMPLE_RATE = 44100;
const audioDir = path.join(__dirname, "..", "public", "audio");
if (!fs.existsSync(audioDir)) {
  fs.mkdirSync(audioDir, { recursive: true });
}

// Helpers
function createWavBuffer(leftChannel, rightChannel) {
  const numSamples = leftChannel.length;
  const numChannels = 2;
  const byteRate = SAMPLE_RATE * numChannels * 2;
  const blockAlign = numChannels * 2;
  const dataLength = numSamples * numChannels * 2;
  const buffer = Buffer.alloc(44 + dataLength);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataLength, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.floor(Math.max(-1, Math.min(1, Math.tanh(leftChannel[i] * 1.1) * 0.95)) * 32767);
    const r = Math.floor(Math.max(-1, Math.min(1, Math.tanh(rightChannel[i] * 1.1) * 0.95)) * 32767);
    buffer.writeInt16LE(l, offset);
    buffer.writeInt16LE(r, offset + 2);
    offset += 4;
  }
  return buffer;
}

function saveTrack(filename, left, right) {
  const wavPath = path.join(audioDir, `${filename}.wav`);
  const mp3Path = path.join(audioDir, `${filename}.mp3`);
  const buf = createWavBuffer(left, right);
  fs.writeFileSync(wavPath, buf);

  try {
    execSync(`ffmpeg -y -i "${wavPath}" -b:a 192k "${mp3Path}" 2>/dev/null`);
    fs.unlinkSync(wavPath); // keep lightweight mp3
    console.log(`Generated: ${mp3Path}`);
  } catch (e) {
    console.log(`Saved WAV: ${wavPath}`);
  }
}

// -------------------------------------------------------------
// TRACK 1: Sunset Porch Blues (Bluesy)
// -------------------------------------------------------------
function generateSunsetPorchBlues() {
  const duration = 28;
  const numSamples = SAMPLE_RATE * duration;
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);
  const bpm = 92;
  const beatSec = 60 / bpm;

  const chords = [
    [110, 138.59, 164.81, 196.00], // A7
    [146.83, 174.61, 220.00, 261.63], // D7
    [110, 138.59, 164.81, 196.00], // A7
    [164.81, 207.65, 246.94, 293.66], // E7
  ];

  const totalBeats = Math.floor(duration / beatSec);
  for (let b = 0; b < totalBeats; b++) {
    const chord = chords[Math.floor(b / 4) % chords.length];
    const t = b * beatSec;
    const startSample = Math.floor(t * SAMPLE_RATE);

    // Brush snare on 2 & 4, soft kick on 1 & 3
    if (b % 2 === 1) {
      for (let i = 0; i < SAMPLE_RATE * 0.15; i++) {
        const decay = Math.exp(-i / (SAMPLE_RATE * 0.04));
        const noise = (Math.random() * 2 - 1) * decay * 0.22;
        const idx = (startSample + i) % numSamples;
        left[idx] += noise; right[idx] += noise;
      }
    } else {
      for (let i = 0; i < SAMPLE_RATE * 0.12; i++) {
        const ti = i / SAMPLE_RATE;
        const kick = Math.sin(2 * Math.PI * (60 * Math.exp(-ti * 20) + 40) * ti) * Math.exp(-ti * 10) * 0.4;
        const idx = (startSample + i) % numSamples;
        left[idx] += kick; right[idx] += kick;
      }
    }

    // Acoustic guitar fingerpicking
    chord.forEach((freq, idx) => {
      const offset = Math.floor(idx * 0.015 * SAMPLE_RATE);
      for (let i = 0; i < SAMPLE_RATE * beatSec * 1.5; i++) {
        const ti = i / SAMPLE_RATE;
        const decay = Math.exp(-ti * 2.8);
        const val = (Math.sin(2 * Math.PI * freq * ti) + 0.4 * Math.sin(4 * Math.PI * freq * ti)) * decay * 0.28;
        const sIdx = (startSample + offset + i) % numSamples;
        left[sIdx] += val * 0.7; right[sIdx] += val * 0.3;
      }
    });

    // Blues bassline
    const bassFreq = chord[0] * 0.5;
    for (let i = 0; i < SAMPLE_RATE * beatSec * 0.9; i++) {
      const ti = i / SAMPLE_RATE;
      const bass = Math.sin(2 * Math.PI * bassFreq * ti) * Math.exp(-ti * 2.2) * 0.45;
      const sIdx = (startSample + i) % numSamples;
      left[sIdx] += bass * 0.5; right[sIdx] += bass * 0.5;
    }
  }

  saveTrack("01-sunset-porch-blues", left, right);
}

// -------------------------------------------------------------
// TRACK 2: Nashville Highway Country (Country)
// -------------------------------------------------------------
function generateNashvilleCountry() {
  const duration = 26;
  const numSamples = SAMPLE_RATE * duration;
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);
  const bpm = 112;
  const beatSec = 60 / bpm;

  const chords = [
    [196.00, 246.94, 293.66, 392.00], // G
    [130.81, 164.81, 196.00, 261.63], // C
    [146.83, 185.00, 220.00, 293.66], // D
    [196.00, 246.94, 293.66, 392.00], // G
  ];

  const totalBeats = Math.floor(duration / beatSec);
  for (let b = 0; b < totalBeats; b++) {
    const chord = chords[Math.floor(b / 4) % chords.length];
    const t = b * beatSec;
    const startSample = Math.floor(t * SAMPLE_RATE);

    // Country train beat snare
    for (let i = 0; i < SAMPLE_RATE * 0.08; i++) {
      const decay = Math.exp(-i / (SAMPLE_RATE * 0.025));
      const n = (Math.random() * 2 - 1) * decay * (b % 2 === 1 ? 0.28 : 0.14);
      const idx = (startSample + i) % numSamples;
      left[idx] += n * 0.4; right[idx] += n * 0.6;
    }

    // Strummed acoustic country guitar
    chord.forEach((freq, idx) => {
      for (let i = 0; i < SAMPLE_RATE * beatSec * 0.85; i++) {
        const ti = i / SAMPLE_RATE;
        const decay = Math.exp(-ti * 4.2);
        const strum = (Math.sin(2 * Math.PI * freq * ti) + 0.5 * Math.sin(4 * Math.PI * freq * ti) + 0.25 * Math.sin(6 * Math.PI * freq * ti)) * decay * 0.24;
        const sIdx = (startSample + i) % numSamples;
        left[sIdx] += strum * 0.35; right[sIdx] += strum * 0.65;
      }
    });

    // Country alternating bass (Root - Fifth)
    const root = chord[0] * 0.5;
    const fifth = chord[2] * 0.5;
    const bassNote = b % 2 === 0 ? root : fifth;
    for (let i = 0; i < SAMPLE_RATE * beatSec * 0.8; i++) {
      const ti = i / SAMPLE_RATE;
      const bVal = (Math.sin(2 * Math.PI * bassNote * ti) + 0.3 * Math.sin(4 * Math.PI * bassNote * ti)) * Math.exp(-ti * 3.5) * 0.42;
      const sIdx = (startSample + i) % numSamples;
      left[sIdx] += bVal * 0.5; right[sIdx] += bVal * 0.5;
    }
  }

  saveTrack("02-nashville-highway-country", left, right);
}

// -------------------------------------------------------------
// TRACK 3: Vintage Classic Rock Riff (Classic Rock)
// -------------------------------------------------------------
function generateClassicRock() {
  const duration = 24;
  const numSamples = SAMPLE_RATE * duration;
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);
  const bpm = 120;
  const beatSec = 60 / bpm;

  const riffNotes = [82.41, 82.41, 110.00, 123.47, 146.83, 123.47, 110.00, 98.00]; // E power rock riff

  const totalBeats = Math.floor(duration / beatSec);
  for (let b = 0; b < totalBeats; b++) {
    const t = b * beatSec;
    const startSample = Math.floor(t * SAMPLE_RATE);

    // Driving rock drums: Kick on 1 & 3, Snare on 2 & 4, Ride Cymbal
    if (b % 2 === 0) {
      for (let i = 0; i < SAMPLE_RATE * 0.16; i++) {
        const ti = i / SAMPLE_RATE;
        const kick = Math.sin(2 * Math.PI * (80 * Math.exp(-ti * 30) + 42) * ti) * Math.exp(-ti * 12) * 0.55;
        const idx = (startSample + i) % numSamples;
        left[idx] += kick; right[idx] += kick;
      }
    } else {
      for (let i = 0; i < SAMPLE_RATE * 0.2; i++) {
        const decay = Math.exp(-i / (SAMPLE_RATE * 0.05));
        const snare = (Math.random() * 2 - 1) * decay * 0.35 + Math.sin(2 * Math.PI * 180 * (i / SAMPLE_RATE)) * decay * 0.25;
        const idx = (startSample + i) % numSamples;
        left[idx] += snare; right[idx] += snare;
      }
    }

    // Overdrive classic rock guitar chord/riff
    const note = riffNotes[b % riffNotes.length];
    const fifth = note * 1.5;
    for (let i = 0; i < SAMPLE_RATE * beatSec * 0.9; i++) {
      const ti = i / SAMPLE_RATE;
      const decay = Math.exp(-ti * 2.2);
      // Soft overdrive clipping
      let wave = Math.sin(2 * Math.PI * note * ti) + 0.7 * Math.sin(2 * Math.PI * fifth * ti);
      wave = Math.tanh(wave * 2.2) * 0.32 * decay;
      const sIdx = (startSample + i) % numSamples;
      left[sIdx] += wave * 0.7; right[sIdx] += wave * 0.3;
    }
  }

  saveTrack("03-vintage-classic-rock-riff", left, right);
}

// -------------------------------------------------------------
// TRACK 4: Midnight Delta Blues (Blues)
// -------------------------------------------------------------
function generateDeltaBlues() {
  const duration = 30;
  const numSamples = SAMPLE_RATE * duration;
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);
  const bpm = 80;
  const beatSec = 60 / bpm;

  const chords = [
    [146.83, 174.61, 220.00, 261.63], // D7
    [196.00, 233.08, 293.66, 349.23], // G7
    [146.83, 174.61, 220.00, 261.63], // D7
    [220.00, 261.63, 329.63, 392.00], // A7
  ];

  const totalBeats = Math.floor(duration / beatSec);
  for (let b = 0; b < totalBeats; b++) {
    const chord = chords[Math.floor(b / 4) % chords.length];
    const t = b * beatSec;
    const startSample = Math.floor(t * SAMPLE_RATE);

    // Warm blues Rhodes & Slide Guitar
    chord.forEach((freq, idx) => {
      const slide = 1 + 0.02 * Math.sin(2 * Math.PI * 4 * (b / 4));
      for (let i = 0; i < SAMPLE_RATE * beatSec * 2.0; i++) {
        const ti = i / SAMPLE_RATE;
        const decay = Math.exp(-ti * 1.6);
        const tremolo = 1 + 0.2 * Math.sin(2 * Math.PI * 5 * ti);
        const val = Math.sin(2 * Math.PI * (freq * slide) * ti) * decay * tremolo * 0.22;
        const sIdx = (startSample + i) % numSamples;
        left[sIdx] += val * 0.4; right[sIdx] += val * 0.6;
      }
    });

    // Deep plucked blues bass
    const bass = chord[0] * 0.5;
    for (let i = 0; i < SAMPLE_RATE * beatSec * 0.95; i++) {
      const ti = i / SAMPLE_RATE;
      const bVal = Math.sin(2 * Math.PI * bass * ti) * Math.exp(-ti * 1.8) * 0.45;
      const sIdx = (startSample + i) % numSamples;
      left[sIdx] += bVal * 0.5; right[sIdx] += bVal * 0.5;
    }
  }

  saveTrack("04-midnight-delta-blues", left, right);
}

// -------------------------------------------------------------
// TRACK 5: Serene Mountain Ambient (Ambient)
// -------------------------------------------------------------
function generateMountainAmbient() {
  const duration = 32;
  const numSamples = SAMPLE_RATE * duration;
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  // Ethereal chord pads in C Major (Cmaj9 -> Fmaj9 -> Am7 -> Gsus4)
  const pads = [
    [130.81, 164.81, 196.00, 246.94, 293.66], // Cmaj9
    [174.61, 220.00, 261.63, 329.63, 392.00], // Fmaj9
    [110.00, 164.81, 220.00, 261.63, 329.63], // Am7
    [196.00, 246.94, 293.66, 349.23, 392.00], // Gsus4
  ];

  const padDuration = 8;
  const totalPads = Math.floor(duration / padDuration);

  for (let p = 0; p < totalPads; p++) {
    const chord = pads[p % pads.length];
    const startSample = p * padDuration * SAMPLE_RATE;
    const samples = padDuration * SAMPLE_RATE;

    chord.forEach((freq, idx) => {
      const pan = idx / chord.length;
      for (let i = 0; i < samples; i++) {
        const ti = i / SAMPLE_RATE;
        // Slow swelling envelope (fade in 2s, hold, fade out 2s)
        let env = 1;
        if (ti < 2.5) env = ti / 2.5;
        else if (ti > padDuration - 2.5) env = (padDuration - ti) / 2.5;

        // Rich lush harmonic chorus
        const f1 = Math.sin(2 * Math.PI * freq * ti);
        const f2 = 0.5 * Math.sin(2 * Math.PI * (freq * 1.003) * ti);
        const f3 = 0.3 * Math.sin(2 * Math.PI * (freq * 0.997) * ti);
        const shimmer = (f1 + f2 + f3) * env * 0.16;

        const sIdx = (startSample + i) % numSamples;
        left[sIdx] += shimmer * (1 - pan);
        right[sIdx] += shimmer * pan;
      }
    });

    // Gentle acoustic bell chime on each chord change
    const chimeFreq = chord[chord.length - 1] * 2;
    for (let i = 0; i < SAMPLE_RATE * 4.0; i++) {
      const ti = i / SAMPLE_RATE;
      const chime = Math.sin(2 * Math.PI * chimeFreq * ti) * Math.exp(-ti * 1.2) * 0.18;
      const sIdx = (startSample + i) % numSamples;
      left[sIdx] += chime * 0.6; right[sIdx] += chime * 0.4;
    }
  }

  saveTrack("05-serene-mountain-ambient", left, right);
}

console.log("=== Generating Multi-Genre AI Audio Tracks ===");
generateSunsetPorchBlues();
generateNashvilleCountry();
generateClassicRock();
generateDeltaBlues();
generateMountainAmbient();
console.log("=== Multi-Genre Audio Generation Complete ===");
