/**
 * Ciel de la présentation selon la hauteur du soleil (F4-011) : lumière du soleil diffusée une fois par l'air (Rayleigh),
 * les poussières (Mie) et filtrée par l'ozone. Coefficients publiés : E. Bruneton et F. Neyret, « Precomputed Atmospheric
 * Scattering », 2008 ; S. Hillaire, « A Scalable and Production Ready Sky and Atmosphere Rendering Technique », 2020.
 * Atmosphère type par temps clair : la météo du jour n'est pas connue, elle n'est pas représentée.
 *
 * Repère de la scène (Y vers le haut), couleurs linéaires.
 */
type V3 = readonly [number, number, number];

/** Rayons de la Terre et du haut de l'atmosphère (m). */
const TERRE = 6_360_000;
const HAUT = 6_460_000;
const RAYLEIGH: V3 = [5.802e-6, 13.558e-6, 33.1e-6];
const MIE_DIFFUSE = 3.996e-6;
const MIE_ETEINTE = 4.44e-6;
const OZONE: V3 = [0.65e-6, 1.881e-6, 0.085e-6];
const G = 0.8;
const PAS_VUE = 24;
const PAS_SOLEIL = 8;
const AZIMUTS = 32;
/** Sous l'horizon : clarté et part de couleur gardées par la brume, et part de la descente où elle s'installe. */
const SOMBRE = 0.55;
const TEINTE = 0.35;
const FONDU = 0.45;

/** Distance jusqu'à la sortie d'une sphère de rayon `r` centrée sur la Terre, depuis `p` vers `d`. */
function sortie(p: V3, d: V3, r: number): number {
  const b = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
  return -b + Math.sqrt(Math.max(0, b * b - (p[0] ** 2 + p[1] ** 2 + p[2] ** 2) + r * r));
}

/** Densités à l'altitude `h` : air, poussières, ozone. */
const densites = (h: number): V3 => [Math.exp(-h / 8000), Math.exp(-h / 1200), Math.max(0, 1 - Math.abs(h - 25_000) / 15_000)];

/** Part de la lumière du soleil qui atteint `p`, par couleur ; nulle dans l'ombre de la Terre. */
function transmise(p: V3, s: V3): V3 {
  const b = p[0] * s[0] + p[1] * s[1] + p[2] * s[2];
  if (b < 0 && p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - b * b < TERRE * TERRE) return [0, 0, 0];
  const pas = sortie(p, s, HAUT) / PAS_SOLEIL, o = [0, 0, 0];
  for (let i = 0; i < PAS_SOLEIL; i++) {
    const t = (i + 0.5) * pas;
    densites(Math.hypot(p[0] + s[0] * t, p[1] + s[1] * t, p[2] + s[2] * t) - TERRE).forEach((x, k) => void (o[k]! += x * pas));
  }
  return [0, 1, 2].map((k) => Math.exp(-(RAYLEIGH[k]! * o[0]! + MIE_ETEINTE * o[1]! + OZONE[k]! * o[2]!))) as unknown as V3;
}

/** Lumière diffusée plusieurs fois, par tranche d'altitude (Hillaire, § 5.5) : sans elle, l'horizon vire au jaune. */
const TRANCHES = 12;
const DIRECTIONS: readonly V3[] = Array.from({ length: 48 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 48, a = i * Math.PI * (3 - Math.sqrt(5)), r = Math.sqrt(1 - y * y);
  return [r * Math.cos(a), y, r * Math.sin(a)];
});
const altitude = (i: number) => 60_000 * (i / (TRANCHES - 1)) ** 2;

function diffusionMultiple(soleil: V3): readonly V3[] {
  return Array.from({ length: TRANCHES }, (_, i) => {
    const p: V3 = [0, TERRE + 2 + altitude(i), 0], seconde = [0, 0, 0], renvoi = [0, 0, 0];
    for (const d of DIRECTIONS) {
      const b = p[1] * d[1], sol = d[1] < 0 && p[1] ** 2 - b * b < TERRE * TERRE;
      const fin = sol ? -b - Math.sqrt(TERRE * TERRE - p[1] ** 2 + b * b) : sortie(p, d, HAUT);
      parcourir(p, d, fin, 12, soleil, (k, poids, l) => {
        seconde[k]! += (poids * l) / (4 * Math.PI) / DIRECTIONS.length;
        renvoi[k]! += poids / DIRECTIONS.length;
      });
    }
    return [0, 1, 2].map((k) => seconde[k]! / (1 - renvoi[k]!)) as unknown as V3;
  });
}

/** Le long d'un rayon : pour chaque pas et chaque couleur, ce que l'air y diffuse vers l'œil et le soleil qui y arrive. */
function parcourir(p: V3, d: V3, longueur: number, nombre: number, soleil: V3,
  recevoir: (couleur: number, diffuse: number, soleil: number, partAir: number, altitude: number) => void): void {
  const pas = longueur / nombre, o = [0, 0, 0];
  for (let i = 0; i < nombre; i++) {
    const t = (i + 0.5) * pas, q: V3 = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t], h = Math.hypot(...q) - TERRE;
    const n = densites(h), l = transmise(q, soleil);
    for (let k = 0; k < 3; k++) {
      const eteint = RAYLEIGH[k]! * n[0] + MIE_ETEINTE * n[1] + OZONE[k]! * n[2];
      const air = RAYLEIGH[k]! * n[0], tout = air + MIE_DIFFUSE * n[1];
      if (tout > 0) recevoir(k, Math.exp(-o[k]! - (eteint * pas) / 2) * tout * pas, l[k]!, air / tout, h);
      o[k]! += eteint * pas;
    }
  }
}

/** Luminance du ciel vers `d` (au-dessus de l'horizon), pour un soleil d'éclairement 1. `d` et `soleil` : unitaires. */
function luminanceCiel(d: V3, soleil: V3, multiple: readonly V3[]): V3 {
  const p: V3 = [0, TERRE + 2, 0], r = [0, 0, 0];
  const mu = d[0] * soleil[0] + d[1] * soleil[1] + d[2] * soleil[2];
  const phaseAir = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const phaseMie = ((3 / (8 * Math.PI)) * (1 - G * G) * (1 + mu * mu)) / ((2 + G * G) * (1 + G * G - 2 * G * mu) ** 1.5);
  parcourir(p, d, sortie(p, d, HAUT), PAS_VUE, soleil, (k, diffuse, l, air, h) => {
    const x = Math.min(TRANCHES - 1.001, Math.sqrt(Math.max(0, h) / 60_000) * (TRANCHES - 1)), i = Math.floor(x);
    const m = multiple[i]![k]! * (1 - x + i) + multiple[i + 1]![k]! * (x - i);
    r[k]! += diffuse * (l * (air * phaseAir + (1 - air) * phaseMie) + m);
  });
  return r as unknown as V3;
}

export interface ImageCiel {
  readonly largeur: number;
  readonly hauteur: number;
  /** RVB linéaires, ligne du bas d'abord (comme une texture), projection équirectangulaire de Three.js. */
  readonly pixels: Float32Array;
  /** Couleur moyenne de l'horizon. */
  readonly horizon: V3;
}

/**
 * Ciel entier, en projection équirectangulaire. `moyenne` : luminance moyenne voulue de la voûte, pondérée comme l'éclairement
 * d'un sol. Sous l'horizon, une brume neutre tirée de sa couleur : aucun sol n'est inventé.
 */
export function imageCiel(soleil: V3, moyenne: number, largeur = 256, hauteur = 128): ImageCiel {
  const l = Math.hypot(...soleil), s: V3 = [soleil[0] / l, soleil[1] / l, soleil[2] / l];
  const pixels = new Float32Array(3 * largeur * hauteur), milieu = hauteur / 2;
  // Le ciel est le même des deux côtés du soleil : une moitié est calculée, à quelques azimuts.
  const multiple = diffusionMultiple(s), capSoleil = Math.atan2(s[2], s[0]), h = Math.hypot(s[0], s[2]);
  const horizon = [0, 0, 0];
  let somme = 0, poids = 0;
  for (let y = milieu; y < hauteur; y++) {
    const e = ((y + 0.5) / hauteur - 0.5) * Math.PI;
    const ligne = Array.from({ length: AZIMUTS + 1 }, (_, i) => {
      const a = (i / AZIMUTS) * Math.PI;
      return luminanceCiel([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], [h, s[1], 0], multiple);
    });
    for (let x = 0; x < largeur; x++) {
      const a = ((x + 0.5) / largeur - 0.5) * 2 * Math.PI;
      const v = (Math.acos(Math.min(1, Math.max(-1, Math.cos(a - capSoleil)))) / Math.PI) * AZIMUTS, i = Math.min(AZIMUTS - 1, Math.floor(v));
      const c = [0, 1, 2].map((k) => ligne[i]![k]! * (1 - v + i) + ligne[i + 1]![k]! * (v - i)) as unknown as V3;
      pixels.set(c, 3 * (y * largeur + x));
      if (y === milieu) c.forEach((v, k) => void (horizon[k]! += v / largeur));
      const p = Math.sin(e) * Math.cos(e);
      somme += p * (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
      poids += p;
    }
  }
  const k = somme > 0 ? (moyenne * poids) / somme : 0;
  for (let i = 3 * milieu * largeur; i < pixels.length; i++) pixels[i]! *= k;
  // Brume : la couleur moyenne de l'horizon, presque grise, rejointe peu à peu depuis l'horizon de chaque côté.
  const gris = 0.2126 * horizon[0]! + 0.7152 * horizon[1]! + 0.0722 * horizon[2]!;
  const brume = horizon.map((v) => k * SOMBRE * (gris + (v - gris) * TEINTE));
  for (let y = 0; y < milieu; y++) {
    const t = Math.min(1, (milieu - 1 - y) / (FONDU * milieu)), f = t * t * (3 - 2 * t);
    for (let i = 0; i < 3 * largeur; i++) pixels[3 * y * largeur + i] = pixels[3 * milieu * largeur + i]! * (1 - f) + brume[i % 3]! * f;
  }
  return { largeur, hauteur, pixels, horizon: [horizon[0]! * k, horizon[1]! * k, horizon[2]! * k] };
}
