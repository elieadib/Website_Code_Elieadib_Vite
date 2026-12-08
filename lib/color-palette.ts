export interface ColorPalette {
  primary: string;
  secondary: string;
  border: string;
  glow: string;
  gradientStyle: React.CSSProperties;
  textGradientStyle: React.CSSProperties;
}

function boostVibrancy(
  r: number,
  g: number,
  b: number,
  factor = 1.45,
  minBrightness = 95
): [number, number, number] {
  let br = r * factor;
  let bg = g * factor;
  let bb = b * factor;

  const currentBrightness = (br + bg + bb) / 3;
  if (currentBrightness < minBrightness) {
    const boost = minBrightness - currentBrightness;
    br += boost * 1.1;
    bg += boost * 1.1;
    bb += boost * 1.1;
  }

  return [
    Math.min(255, Math.max(0, Math.round(br))),
    Math.min(255, Math.max(0, Math.round(bg))),
    Math.min(255, Math.max(0, Math.round(bb))),
  ];
}

export const DEFAULT_PALETTE: ColorPalette = {
  primary: "rgb(99, 102, 241)",
  secondary: "rgb(236, 72, 153)",
  border: "rgba(255, 255, 255, 0.18)",
  glow: "rgba(99, 102, 241, 0.15)",
  gradientStyle: {
    background:
      "linear-gradient(135deg, rgba(79, 70, 229, 0.25) 0%, rgba(219, 39, 119, 0.16) 50%, rgba(15, 23, 42, 0.25) 100%)",
    borderColor: "rgba(255, 255, 255, 0.18)",
    boxShadow:
      "0 14px 40px -10px rgba(99, 102, 241, 0.18), 0 4px 18px 0 rgba(0, 0, 0, 0.08), inset 0 1px 1px rgba(255, 255, 255, 0.15)",
  },
  textGradientStyle: {
    backgroundImage:
      "linear-gradient(135deg, #ffffff 0%, rgb(253, 186, 116) 50%, rgb(249, 115, 22) 100%)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
    transition: "all 1000ms ease-out",
  },
};

import { isVideoAssetUrl } from "./media-display";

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

        canvas.width = 32;
        canvas.height = 32;
        ctx.drawImage(img, 0, 0, 32, 32);

        const imgData = ctx.getImageData(0, 0, 32, 32).data;
        let r1 = 0, g1 = 0, b1 = 0, c1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, c2 = 0;

        const totalPixels = imgData.length / 4;
        for (let i = 0; i < totalPixels; i++) {
          const r = imgData[i * 4];
          const g = imgData[i * 4 + 1];
          const b = imgData[i * 4 + 2];

          // Skip near-black or completely washed white
          const brightness = (r + g + b) / 3;
          if (brightness < 20 || brightness > 245) continue;

          if (i < totalPixels / 2) {
            r1 += r;
            g1 += g;
            b1 += b;
            c1++;
          } else {
            r2 += r;
            g2 += g;
            b2 += b;
            c2++;
          }
        }

        if (c1 === 0) { r1 = 70; g1 = 90; b1 = 140; c1 = 1; }
        if (c2 === 0) { r2 = 90; g2 = 60; b2 = 120; c2 = 1; }

        const rawAvgR1 = Math.round(r1 / c1);
        const rawAvgG1 = Math.round(g1 / c1);
        const rawAvgB1 = Math.round(b1 / c1);

        const rawAvgR2 = Math.round(r2 / c2);
        const rawAvgG2 = Math.round(g2 / c2);
        const rawAvgB2 = Math.round(b2 / c2);

        // Boost colors to be joyful, luminous and vibrant
        const [brightR1, brightG1, brightB1] = boostVibrancy(rawAvgR1, rawAvgG1, rawAvgB1, 1.45, 100);
        const [brightR2, brightG2, brightB2] = boostVibrancy(rawAvgR2, rawAvgG2, rawAvgB2, 1.35, 85);

        // Luminous high-contrast text tones
        const [textR1, textG1, textB1] = boostVibrancy(rawAvgR1, rawAvgG1, rawAvgB1, 1.6, 180);
        const [textR2, textG2, textB2] = boostVibrancy(rawAvgR2, rawAvgG2, rawAvgB2, 1.6, 170);

        const palette: ColorPalette = {
          primary: `rgb(${brightR1}, ${brightG1}, ${brightB1})`,
          secondary: `rgb(${brightR2}, ${brightG2}, ${brightB2})`,
          border: `rgba(${brightR1}, ${brightG1}, ${brightB1}, 0.22)`,
          glow: `rgba(${brightR1}, ${brightG1}, ${brightB1}, 0.15)`,
          gradientStyle: {
            background: `linear-gradient(135deg, rgba(${brightR1}, ${brightG1}, ${brightB1}, 0.25) 0%, rgba(${brightR2}, ${brightG2}, ${brightB2}, 0.16) 50%, rgba(15, 23, 42, 0.25) 100%)`,
            borderColor: `rgba(${Math.min(255, brightR1 + 50)}, ${Math.min(255, brightG1 + 50)}, ${Math.min(255, brightB1 + 50)}, 0.20)`,
            boxShadow: `0 16px 45px -10px rgba(${brightR1}, ${brightG1}, ${brightB1}, 0.18), 0 4px 20px 0 rgba(0, 0, 0, 0.08), inset 0 1px 1px rgba(255, 255, 255, 0.15)`,
          },
          textGradientStyle: {
            backgroundImage: `linear-gradient(135deg, #ffffff 0%, rgb(${textR1}, ${textG1}, ${textB1}) 45%, rgb(${textR2}, ${textG2}, ${textB2}) 100%)`,
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            transition: "all 1000ms ease-out",
          },
        };

        setCachedPalette(src, palette);
        resolve(palette);
      } catch (err) {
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
