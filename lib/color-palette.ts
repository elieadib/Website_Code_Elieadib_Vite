import type React from "react";
import { isVideoAssetUrl } from "./media-display";

export interface ColorPalette {
  primary: string;
  secondary: string;
  accent: string;
  border: string;
  glow: string;
  heroSubtitleColor: string;
  gradientStyle: React.CSSProperties;
  captionPanelStyle: React.CSSProperties;
  cardStyle: React.CSSProperties;
  textGradientStyle: React.CSSProperties;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hn < 60) {
    rn = c; gn = x; bn = 0;
  } else if (hn < 120) {
    rn = x; gn = c; bn = 0;
  } else if (hn < 180) {
    rn = 0; gn = c; bn = x;
  } else if (hn < 240) {
    rn = 0; gn = x; bn = c;
  } else if (hn < 300) {
    rn = x; gn = 0; bn = c;
  } else {
    rn = c; gn = 0; bn = x;
  }
  return [
    Math.round((rn + m) * 255),
    Math.round((gn + m) * 255),
    Math.round((bn + m) * 255),
  ];
}

function buildPaletteFromHues(
  h1: number,
  s1: number,
  h2: number,
  s2: number
): ColorPalette {
  // Ensure joyful, warm, vibrant saturation (never dull gray or black)
  const sat1 = Math.max(0.56, Math.min(0.82, s1 * 1.35 + 0.18));
  const sat2 = Math.max(0.52, Math.min(0.78, s2 * 1.3 + 0.15));

  // Rich joyful mid-tone for frosted glass caption panels (readable white text, zero black sadness)
  const [capR1, capG1, capB1] = hslToRgb(h1, sat1, 0.30);
  const [capR2, capG2, capB2] = hslToRgb(h2, sat2, 0.27);

  // Vibrant primary & secondary for highlights & borders
  const [priR, priG, priB] = hslToRgb(h1, Math.min(0.88, sat1 + 0.1), 0.58);
  const [secR, secG, secB] = hslToRgb(h2, Math.min(0.85, sat2 + 0.08), 0.56);

  // Luminous sunlit pastel tones for hero headline & subtitle in tune with background photo
  const [txtR1, txtG1, txtB1] = hslToRgb(h1, Math.min(0.85, sat1 + 0.05), 0.87);
  const [txtR2, txtG2, txtB2] = hslToRgb(h2, Math.min(0.82, sat2 + 0.05), 0.82);
  const [subR, subG, subB] = hslToRgb(h1, Math.min(0.55, sat1 * 0.65), 0.93);
  const [accR, accG, accB] = hslToRgb(h1, Math.min(0.92, sat1 + 0.12), 0.72);

  return {
    primary: `rgb(${priR}, ${priG}, ${priB})`,
    secondary: `rgb(${secR}, ${secG}, ${secB})`,
    accent: `rgb(${accR}, ${accG}, ${accB})`,
    border: `rgba(${txtR1}, ${txtG1}, ${txtB1}, 0.34)`,
    glow: `rgba(${priR}, ${priG}, ${priB}, 0.28)`,
    heroSubtitleColor: `rgb(${subR}, ${subG}, ${subB})`,
    gradientStyle: {
      background: `linear-gradient(135deg, rgba(${capR1}, ${capG1}, ${capB1}, 0.58) 0%, rgba(${capR2}, ${capG2}, ${capB2}, 0.50) 100%)`,
      borderColor: `rgba(${txtR1}, ${txtG1}, ${txtB1}, 0.32)`,
      boxShadow: `0 20px 50px -12px rgba(${capR1}, ${capG1}, ${capB1}, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.24)`,
      transition: "background 900ms ease-out, border-color 900ms ease-out, box-shadow 900ms ease-out",
    },
    cardStyle: {
      borderColor: `rgba(${txtR1}, ${txtG1}, ${txtB1}, 0.68)`,
      boxShadow: `0 24px 60px -14px rgba(${capR1}, ${capG1}, ${capB1}, 0.45), 0 8px 24px rgba(0, 0, 0, 0.28)`,
      transition: "transform 200ms cubic-bezier(0.22,1,0.36,1), border-color 900ms ease-out, box-shadow 900ms ease-out",
    },
    captionPanelStyle: {
      background: `linear-gradient(135deg, rgba(${capR1}, ${capG1}, ${capB1}, 0.64) 0%, rgba(${capR2}, ${capG2}, ${capB2}, 0.56) 100%)`,
      borderTopColor: `rgba(${txtR1}, ${txtG1}, ${txtB1}, 0.30)`,
      backdropFilter: "blur(22px) saturate(165%)",
      WebkitBackdropFilter: "blur(22px) saturate(165%)",
      transition: "background 900ms ease-out, border-color 900ms ease-out",
    },
    textGradientStyle: {
      backgroundImage: `linear-gradient(125deg, #ffffff 0%, rgb(${txtR1}, ${txtG1}, ${txtB1}) 48%, rgb(${txtR2}, ${txtG2}, ${txtB2}) 100%)`,
      WebkitBackgroundClip: "text",
      WebkitTextFillColor: "transparent",
      transition: "background-image 900ms ease-out",
    },
  };
}

// Warm joyful sunset coral + sunlit marigold fallback (never sad black)
export const DEFAULT_PALETTE: ColorPalette = buildPaletteFromHues(24, 0.72, 348, 0.65);

// Cache extracted palettes to avoid recalculating for the same image
const MAX_PALETTE_CACHE = 200;
const paletteCache = new Map<string, ColorPalette>();

function setCachedPalette(key: string, value: ColorPalette) {
  if (paletteCache.size >= MAX_PALETTE_CACHE && !paletteCache.has(key)) {
    const oldestKey = paletteCache.keys().next().value;
    if (oldestKey !== undefined) paletteCache.delete(oldestKey);
  }
  paletteCache.set(key, value);
}

export function extractPaletteFromImage(src: string): Promise<ColorPalette> {
  if (!src || isVideoAssetUrl(src)) return Promise.resolve(DEFAULT_PALETTE);
  if (paletteCache.has(src)) {
    return Promise.resolve(paletteCache.get(src)!);
  }

  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      return resolve(DEFAULT_PALETTE);
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;

    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          setCachedPalette(src, DEFAULT_PALETTE);
          return resolve(DEFAULT_PALETTE);
        }

        canvas.width = 36;
        canvas.height = 36;
        ctx.drawImage(img, 0, 0, 36, 36);

        const imgData = ctx.getImageData(0, 0, 36, 36).data;

        // Bucket pixels into 12 hue slices (30° each) weighted by saturation & pleasant luminance
        const NUM_BINS = 12;
        const binWeight = new Array<number>(NUM_BINS).fill(0);
        const binHueSin = new Array<number>(NUM_BINS).fill(0);
        const binHueCos = new Array<number>(NUM_BINS).fill(0);
        const binSat = new Array<number>(NUM_BINS).fill(0);

        const totalPixels = imgData.length / 4;
        for (let i = 0; i < totalPixels; i++) {
          const r = imgData[i * 4];
          const g = imgData[i * 4 + 1];
          const b = imgData[i * 4 + 2];

          const [h, s, l] = rgbToHsl(r, g, b);
          // Skip near-black, pure white, or nearly colorless pixels
          if (l < 0.12 || l > 0.90 || s < 0.14) continue;

          // Strongly favor vibrant, joyful colors
          const lumBoost = 1 - Math.abs(l - 0.52) * 1.1;
          const weight = Math.pow(s, 1.65) * Math.max(0.25, lumBoost);
          const bin = Math.min(NUM_BINS - 1, Math.floor(h / 30));

          const rad = (h * Math.PI) / 180;
          binWeight[bin] += weight;
          binHueSin[bin] += Math.sin(rad) * weight;
          binHueCos[bin] += Math.cos(rad) * weight;
          binSat[bin] += s * weight;
        }

        // Rank hue bins by vibrant weight
        const rankedBins = Array.from({ length: NUM_BINS }, (_, idx) => idx)
          .filter((idx) => binWeight[idx] > 0.4)
          .sort((a, b) => binWeight[b] - binWeight[a]);

        if (rankedBins.length === 0) {
          setCachedPalette(src, DEFAULT_PALETTE);
          return resolve(DEFAULT_PALETTE);
        }

        const primaryBin = rankedBins[0];
        const primaryHue =
          ((Math.atan2(binHueSin[primaryBin], binHueCos[primaryBin]) * 180) / Math.PI + 360) % 360;
        const primarySat = binSat[primaryBin] / binWeight[primaryBin];

        // Pick a harmonious distinct secondary hue (at least 45° away if available, else analogous +38°)
        let secondaryHue = (primaryHue + 38) % 360;
        let secondarySat = Math.max(0.55, primarySat * 0.92);

        for (let k = 1; k < rankedBins.length; k++) {
          const candBin = rankedBins[k];
          const candHue =
            ((Math.atan2(binHueSin[candBin], binHueCos[candBin]) * 180) / Math.PI + 360) % 360;
          const diff = Math.min(
            Math.abs(candHue - primaryHue),
            360 - Math.abs(candHue - primaryHue)
          );
          if (diff >= 35 && diff <= 165) {
            secondaryHue = candHue;
            secondarySat = binSat[candBin] / binWeight[candBin];
            break;
          }
        }

        const palette = buildPaletteFromHues(
          primaryHue,
          primarySat,
          secondaryHue,
          secondarySat
        );

        setCachedPalette(src, palette);
        resolve(palette);
      } catch {
        setCachedPalette(src, DEFAULT_PALETTE);
        resolve(DEFAULT_PALETTE);
      }
    };

    img.onerror = () => {
      setCachedPalette(src, DEFAULT_PALETTE);
      resolve(DEFAULT_PALETTE);
    };
  });
}
