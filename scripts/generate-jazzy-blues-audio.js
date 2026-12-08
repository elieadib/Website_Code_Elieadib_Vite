const fs = require("fs");
const path = require("path");

// Parameters
const SAMPLE_RATE = 44100;
const DURATION_SECONDS = 32; // Loopable 32-second track
const NUM_SAMPLES = SAMPLE_RATE * DURATION_SECONDS;
const BPM = 96;
const BEAT_DURATION = 60 / BPM;
const SWING = 0.12; // Jazz swing shuffle timing

// Stereo buffers
const leftChannel = new Float32Array(NUM_SAMPLES);
const rightChannel = new Float32Array(NUM_SAMPLES);

// Note frequencies (Hz)
const NOTES = {
  E1: 41.20, G1: 49.00, A1: 55.00, B1: 61.74, C2: 65.41, D2: 73.42,
  E2: 82.41, G2: 98.00, A2: 110.00, B2: 123.47, C3: 130.81, D3: 146.83,
  E3: 164.81, G3: 196.00, A3: 220.00, Bb3: 233.08, B3: 246.94, C4: 261.63,
  D4: 293.66, Eb4: 311.13, E4: 329.63, G4: 392.00, A4: 440.00, Bb4: 466.16,
  B4: 493.88, D5: 587.33, E5: 659.25, G5: 783.99,
};

// 1. Plucked String / Guitar Synthesizer (Karplus-Strong / Additive blend)
function playGuitarNote(noteFreq, startSample, durationSamples, pan = 0.5, velocity = 0.7) {
  const noteSamples = Math.min(durationSamples, NUM_SAMPLES - startSample);
  if (noteSamples <= 0) return;

  for (let i = 0; i < noteSamples; i++) {
    const t = i / SAMPLE_RATE;
    const decay = Math.exp(-t * 3.2);
    
    // Warm acoustic harmonics
    const fundamental = Math.sin(2 * Math.PI * noteFreq * t);
    const h2 = 0.55 * Math.sin(2 * Math.PI * noteFreq * 2 * t);
    const h3 = 0.28 * Math.sin(2 * Math.PI * noteFreq * 3 * t);
    const h4 = 0.15 * Math.sin(2 * Math.PI * noteFreq * 4 * t);
    const h5 = 0.08 * Math.sin(2 * Math.PI * noteFreq * 5 * t);
    
    // Slight country vibrato / slide
    const vibrato = 1 + 0.003 * Math.sin(2 * Math.PI * 5.5 * t);
    const val = (fundamental + h2 + h3 + h4 + h5) * decay * velocity * 0.22 * vibrato;

    const sampleIdx = (startSample + i) % NUM_SAMPLES;
    leftChannel[sampleIdx] += val * (1 - pan);
    rightChannel[sampleIdx] += val * pan;
  }
}

// 2. Upright Jazz Bass Synthesizer
function playBassNote(noteFreq, startSample, durationSamples, velocity = 0.8) {
  const noteSamples = Math.min(durationSamples, NUM_SAMPLES - startSample);
  if (noteSamples <= 0) return;

  for (let i = 0; i < noteSamples; i++) {
    const t = i / SAMPLE_RATE;
    const decay = Math.exp(-t * 2.2);
    
    // Deep warm body + slight woody pluck transient
    const fundamental = Math.sin(2 * Math.PI * noteFreq * t);
    const h2 = 0.35 * Math.sin(2 * Math.PI * noteFreq * 2 * t);
    const pluck = Math.exp(-t * 40) * 0.2 * Math.sin(2 * Math.PI * (noteFreq * 3.5) * t);
    
    const val = (fundamental + h2 + pluck) * decay * velocity * 0.32;
    const sampleIdx = (startSample + i) % NUM_SAMPLES;
    leftChannel[sampleIdx] += val * 0.5;
    rightChannel[sampleIdx] += val * 0.5;
  }
}

// 3. Jazzy Rhodes / Piano Note
function playRhodesNote(noteFreq, startSample, durationSamples, pan = 0.6, velocity = 0.6) {
  const noteSamples = Math.min(durationSamples, NUM_SAMPLES - startSample);
  if (noteSamples <= 0) return;

  for (let i = 0; i < noteSamples; i++) {
    const t = i / SAMPLE_RATE;
    const decay = Math.exp(-t * 1.8);
    const tremolo = 1 + 0.15 * Math.sin(2 * Math.PI * 4.2 * t);
    
    const f1 = Math.sin(2 * Math.PI * noteFreq * t);
    const f2 = 0.35 * Math.sin(2 * Math.PI * noteFreq * 3 * t);
    const f3 = 0.12 * Math.sin(2 * Math.PI * noteFreq * 5 * t);
    
    const val = (f1 + f2 + f3) * decay * velocity * 0.16 * tremolo;
    const sampleIdx = (startSample + i) % NUM_SAMPLES;
    leftChannel[sampleIdx] += val * (1 - pan);
    rightChannel[sampleIdx] += val * pan;
  }
}

// 4. Soft Brush Drums & Hi-Hat Swing
function playBrushSnare(startSample, velocity = 0.35) {
  const samples = Math.floor(SAMPLE_RATE * 0.18);
  for (let i = 0; i < samples; i++) {
    const t = i / SAMPLE_RATE;
    const decay = Math.exp(-t * 18);
    const noise = (Math.random() * 2 - 1) * decay * velocity * 0.14;
    const sampleIdx = (startSample + i) % NUM_SAMPLES;
    leftChannel[sampleIdx] += noise * 0.5;
    rightChannel[sampleIdx] += noise * 0.5;
  }
}

function playHiHat(startSample, velocity = 0.22) {
  const samples = Math.floor(SAMPLE_RATE * 0.08);
  for (let i = 0; i < samples; i++) {
    const t = i / SAMPLE_RATE;
    const decay = Math.exp(-t * 35);
    const noise = (Math.random() * 2 - 1) * decay * velocity * 0.09;
    const sampleIdx = (startSample + i) % NUM_SAMPLES;
    leftChannel[sampleIdx] += noise * 0.3;
    rightChannel[sampleIdx] += noise * 0.7;
  }
}

function playKick(startSample, velocity = 0.5) {
  const samples = Math.floor(SAMPLE_RATE * 0.15);
  for (let i = 0; i < samples; i++) {
    const t = i / SAMPLE_RATE;
    const pitch = 75 * Math.exp(-t * 25) + 35;
    const decay = Math.exp(-t * 12);
    const val = Math.sin(2 * Math.PI * pitch * t) * decay * velocity * 0.28;
    const sampleIdx = (startSample + i) % NUM_SAMPLES;
    leftChannel[sampleIdx] += val * 0.5;
    rightChannel[sampleIdx] += val * 0.5;
  }
}

console.log("Generating Jazzy Blues & Country acoustic composition...");

// 12-Bar Blues & Country Progression in E
// E7 -> A7 -> E7 -> E7 -> A7 -> A7 -> E7 -> E7 -> B7 -> A7 -> E7 -> B7 (turnaround)
const CHORD_PROGRESSION = [
  // Measure 1-4 (E7, A7, E7, E7)
  { chord: [NOTES.E3, NOTES.G3, NOTES.B3, NOTES.D4], bass: [NOTES.E2, NOTES.G2, NOTES.A2, NOTES.Bb2] },
  { chord: [NOTES.A3, NOTES.C4, NOTES.E4, NOTES.G4], bass: [NOTES.A1, NOTES.C2, NOTES.D2, NOTES.Eb2] },
  { chord: [NOTES.E3, NOTES.G3, NOTES.B3, NOTES.D4], bass: [NOTES.E2, NOTES.B1, NOTES.D2, NOTES.Eb2] },
  { chord: [NOTES.E3, NOTES.G3, NOTES.B3, NOTES.D4], bass: [NOTES.E2, NOTES.G2, NOTES.A2, NOTES.Bb2] },
  // Measure 5-8 (A7, A7, E7, E7)
  { chord: [NOTES.A3, NOTES.C4, NOTES.E4, NOTES.G4], bass: [NOTES.A1, NOTES.C2, NOTES.E2, NOTES.G2] },
  { chord: [NOTES.A3, NOTES.C4, NOTES.E4, NOTES.G4], bass: [NOTES.A1, NOTES.G1, NOTES.F1, NOTES.E1] },
  { chord: [NOTES.E3, NOTES.G3, NOTES.B3, NOTES.D4], bass: [NOTES.E2, NOTES.G2, NOTES.B2, NOTES.D3] },
  { chord: [NOTES.E3, NOTES.G3, NOTES.B3, NOTES.D4], bass: [NOTES.E2, NOTES.D2, NOTES.C2, NOTES.B1] },
  // Measure 9-12 (B7, A7, E7, B7 Turnaround)
  { chord: [NOTES.B3, NOTES.D4, NOTES.E4, NOTES.A4], bass: [NOTES.B1, NOTES.D2, NOTES.Eb2, NOTES.E2] },
  { chord: [NOTES.A3, NOTES.C4, NOTES.E4, NOTES.G4], bass: [NOTES.A1, NOTES.C2, NOTES.D2, NOTES.Eb2] },
  { chord: [NOTES.E3, NOTES.G3, NOTES.B3, NOTES.D4], bass: [NOTES.E2, NOTES.G2, NOTES.A2, NOTES.Bb2] },
  { chord: [NOTES.B3, NOTES.D4, NOTES.E4, NOTES.A4], bass: [NOTES.B1, NOTES.Eb2, NOTES.F2, NOTES.G2] },
];

const totalBeats = Math.floor(DURATION_SECONDS / BEAT_DURATION);
const measureBeats = 4;

for (let beat = 0; beat < totalBeats; beat++) {
  const measureIdx = Math.floor(beat / measureBeats) % CHORD_PROGRESSION.length;
  const beatInMeasure = beat % measureBeats;
  const currentHarmonics = CHORD_PROGRESSION[measureIdx];
  
  const baseTime = beat * BEAT_DURATION;
  const startSample = Math.floor(baseTime * SAMPLE_RATE);

  // Drums pattern: Kick on 1 & 3, Soft Brush on 2 & 4, Swung Hi-Hat
  if (beatInMeasure === 0 || beatInMeasure === 2) {
    playKick(startSample, 0.45);
  }
  if (beatInMeasure === 1 || beatInMeasure === 3) {
    playBrushSnare(startSample, 0.38);
  }
  // Swung offbeat Hi-Hat
  playHiHat(startSample, 0.2);
  const swungSample = Math.floor((baseTime + (BEAT_DURATION * (0.5 + SWING))) * SAMPLE_RATE);
  playHiHat(swungSample, 0.28);

  // Upright Walking Bass (on every beat with swing groove)
  const bassNote = currentHarmonics.bass[beatInMeasure] || currentHarmonics.bass[0];
  playBassNote(bassNote, startSample, Math.floor(SAMPLE_RATE * BEAT_DURATION * 0.95), 0.75);

  // Acoustic Guitar Comping Chords (Jazzy / Country syncopation on beats 1 & 2.5 and 4)
  if (beatInMeasure === 0 || beatInMeasure === 3) {
    currentHarmonics.chord.forEach((freq, idx) => {
      const strumOffset = Math.floor(idx * 0.012 * SAMPLE_RATE);
      playGuitarNote(freq, startSample + strumOffset, Math.floor(SAMPLE_RATE * BEAT_DURATION * 1.8), 0.35 + idx * 0.1, 0.55);
    });
  } else if (beatInMeasure === 1) {
    // Swung syncopated acoustic strum
    currentHarmonics.chord.forEach((freq, idx) => {
      const strumOffset = Math.floor(idx * 0.01 * SAMPLE_RATE);
      playGuitarNote(freq, swungSample + strumOffset, Math.floor(SAMPLE_RATE * BEAT_DURATION * 1.2), 0.4 + idx * 0.08, 0.48);
    });
  }

  // Tasteful Blues / Country Melody Licks (Rhodes / Slide Guitar every 2 bars)
  if (measureIdx % 2 === 1 && beatInMeasure === 1) {
    const bluesLick = [NOTES.G4, NOTES.Bb4, NOTES.B4, NOTES.D5, NOTES.E5];
    const pickedNote = bluesLick[(beat * 3) % bluesLick.length];
    playRhodesNote(pickedNote, startSample, Math.floor(SAMPLE_RATE * BEAT_DURATION * 1.5), 0.65, 0.6);
  }
  if (measureIdx % 3 === 2 && beatInMeasure === 3) {
    playRhodesNote(NOTES.E4, swungSample, Math.floor(SAMPLE_RATE * BEAT_DURATION * 2.0), 0.6, 0.55);
  }
}

// Simple Stereo Reverb / Atmosphere
const reverbDelaySamples = Math.floor(SAMPLE_RATE * 0.085);
const reverbDecay = 0.28;
for (let i = reverbDelaySamples; i < NUM_SAMPLES; i++) {
  leftChannel[i] += rightChannel[i - reverbDelaySamples] * reverbDecay;
  rightChannel[i] += leftChannel[i - reverbDelaySamples] * reverbDecay;
}

// Convert Float32 to 16-bit PCM WAV
const numChannels = 2;
const byteRate = SAMPLE_RATE * numChannels * 2;
const blockAlign = numChannels * 2;
const dataLength = NUM_SAMPLES * numChannels * 2;
const buffer = Buffer.alloc(44 + dataLength);

// WAV Header
buffer.write("RIFF", 0);
buffer.writeUInt32LE(36 + dataLength, 4);
buffer.write("WAVE", 8);
buffer.write("fmt ", 12);
buffer.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
buffer.writeUInt16LE(1, 20);  // AudioFormat (1 for PCM)
buffer.writeUInt16LE(numChannels, 22);
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(byteRate, 28);
buffer.writeUInt16LE(blockAlign, 32);
buffer.writeUInt16LE(16, 34); // BitsPerSample
buffer.write("data", 36);
buffer.writeUInt32LE(dataLength, 40);

// Write interleaved samples with soft limiter
let offset = 44;
for (let i = 0; i < NUM_SAMPLES; i++) {
  let left = Math.max(-1, Math.min(1, leftChannel[i]));
  let right = Math.max(-1, Math.min(1, rightChannel[i]));

  // Soft saturation limiter
  left = Math.tanh(left * 1.1) * 0.95;
  right = Math.tanh(right * 1.1) * 0.95;

  const leftInt = Math.floor(left * 32767);
  const rightInt = Math.floor(right * 32767);

  buffer.writeInt16LE(leftInt, offset);
  buffer.writeInt16LE(rightInt, offset + 2);
  offset += 4;
}

const audioDir = path.join(__dirname, "..", "public", "audio");
if (!fs.existsSync(audioDir)) {
  fs.mkdirSync(audioDir, { recursive: true });
}

const outputPath = path.join(audioDir, "jazzy-blues-country.wav");
fs.writeFileSync(outputPath, buffer);
console.log(`Successfully generated AI audio loop: ${outputPath} (${(buffer.length / 1024 / 1024).toFixed(2)} MB)`);
