import type { Hex, MoodParameters } from "./types.js";

const byte = (value: number): string => Math.round(value).toString(16).padStart(2, "0").toUpperCase();
const percent = (value: number): number => Math.min(100, Math.max(0, value)) / 100;

/**
 * La source de hasard est injectée par l'appelant. Ses valeurs sont ramenées dans [0, 1] : le résultat est
 * toujours un HEX canonique pour des paramètres finis. La commande d'édition refuse un hasard non fini.
 */
export function generateColorgramHex(parameters: MoodParameters, index: number, random: () => number): Hex {
  const { hue, saturation, lightness } = parameters;
  const draw = (): number => Math.min(1, Math.max(0, random()));
  const h = ((hue + (draw() - 0.5) * 90 + index * 11) % 360 + 360) % 360;
  const shift = (draw() - 0.5) * 25;
  const s = saturation === 0 ? 0 : percent(saturation + shift);
  const l = percent(lightness + (draw() - 0.5) * 38 + (index === 0 ? 13 : 0));
  const amplitude = s * Math.min(l, 1 - l);
  const channel = (offset: number): string => {
    const k = (offset + h / 30) % 12;
    return byte(255 * (l - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Onze nuances, la couleur de référence au centre (indice 5) sans conversion ; liste vide pour un HEX invalide. */
export function colorgramShades(hex: Hex): readonly Hex[] {
  const reference = typeof hex === "string" ? hex.toUpperCase() : "";
  if (!/^#[0-9A-F]{6}$/.test(reference)) return [];
  return Array.from({ length: 11 }, (_, index): Hex => {
    const amount = Math.abs(index - 5) / 5;
    const endpoint = index < 5 ? 0 : 255;
    const channels = [1, 3, 5].map(offset => {
      const value = Number.parseInt(reference.slice(offset, offset + 2), 16);
      return byte(value + (endpoint - value) * amount);
    });
    return `#${channels.join("")}`;
  });
}
