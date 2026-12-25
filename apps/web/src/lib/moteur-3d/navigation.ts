/**
 * Navigation configurable (D-157, ergonomie SketchUp pour le Web) : interprétation des molettes, trackpads et gestes
 * selon les réglages de l'utilisateur (préférence locale, jamais une donnée de projet). Pur : aucun DOM, aucun React.
 */
export interface ReglagesNavigation {
  peripherique: "souris" | "trackpad";
  /** Geste à deux doigts (tactile et trackpad) en 3D : orbite ou panoramique (le pincement zoome toujours). */
  deuxDoigts: "orbite" | "pan";
  inverserZoom: boolean;
  inverserPan: boolean;
  inverserOrbite: boolean;
  /** Facteurs de sensibilité (0,25 à 4 ; 1 = normal). */
  sensibiliteZoom: number;
  sensibilitePan: number;
  sensibiliteOrbite: number;
}

export const SENSIBILITE_MIN = 0.25;
export const SENSIBILITE_MAX = 4;

/** Sensibilité bornée (une valeur illisible vaut 1). */
export function borneSensibilite(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 1;
  return Math.min(SENSIBILITE_MAX, Math.max(SENSIBILITE_MIN, n));
}

/** Événement molette réduit à ce qui compte pour la navigation (pas de dépendance au DOM). */
export interface Molette {
  deltaX: number;
  deltaY: number;
  /** 0 = pixels, 1 = lignes, 2 = pages (WheelEvent.deltaMode). */
  deltaMode?: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey?: boolean;
}

export type GesteMolette = { type: "zoom"; facteur: number } | { type: "pan"; dx: number; dy: number } | { type: "orbite"; dx: number; dy: number };

const enPixels = (d: number, mode = 0) => (mode === 1 ? d * 16 : mode === 2 ? d * 400 : d);

/**
 * Molette ou trackpad.
 * - Souris : molette = zoom ancré ; Maj + molette = panoramique horizontal.
 * - Trackpad : pincement (navigateurs : `ctrlKey`) = zoom ; deux doigts = panoramique en plan, orbite en 3D
 *   (`troisD`), Maj + deux doigts = panoramique en 3D.
 * Le facteur de zoom est > 1 pour rapprocher. Les déplacements sont en pixels d'écran.
 */
export function interpreterMolette(m: Molette, r: ReglagesNavigation, troisD = false): GesteMolette {
  const dx = enPixels(m.deltaX, m.deltaMode);
  const dy = enPixels(m.deltaY, m.deltaMode);
  const zoom = (d: number, k: number): GesteMolette => {
    const signe = r.inverserZoom ? -1 : 1;
    return { type: "zoom", facteur: Math.exp(-d * k * borneSensibilite(r.sensibiliteZoom) * signe) };
  };
  const pan = (x: number, y: number): GesteMolette => {
    const s = borneSensibilite(r.sensibilitePan) * (r.inverserPan ? -1 : 1);
    return { type: "pan", dx: x * s, dy: y * s };
  };
  if (r.peripherique === "trackpad") {
    if (m.ctrlKey || m.metaKey) return zoom(dy, 0.01);
    if (troisD && !m.shiftKey) {
      const s = borneSensibilite(r.sensibiliteOrbite) * (r.inverserOrbite ? -1 : 1);
      return { type: "orbite", dx: dx * s, dy: dy * s };
    }
    return pan(-dx, -dy);
  }
  if (m.shiftKey && !troisD) return pan(-(dx || dy), 0);
  return zoom(dy || dx, 0.0015);
}

/** Facteur appliqué à un glissement de panoramique (inversion et sensibilité). */
export function facteurPan(r: ReglagesNavigation): number {
  return borneSensibilite(r.sensibilitePan) * (r.inverserPan ? -1 : 1);
}

/** Réglages d'OrbitControls (three.js) dérivés des préférences ; valeurs négatives = sens inversé. */
export interface ReglagesOrbite {
  vitesseZoom: number;
  vitessePan: number;
  vitesseOrbite: number;
  /** Bouton du milieu : orbite (SketchUp) ; Maj + bouton du milieu = panoramique. */
  boutonMilieu: "orbite";
  /** Geste à deux doigts au toucher : pincement + orbite, ou pincement + panoramique. */
  deuxDoigts: "orbite" | "pan";
}

export function reglagesOrbite(r: ReglagesNavigation): ReglagesOrbite {
  return {
    vitesseZoom: borneSensibilite(r.sensibiliteZoom) * (r.inverserZoom ? -1 : 1),
    vitessePan: borneSensibilite(r.sensibilitePan) * (r.inverserPan ? -1 : 1),
    vitesseOrbite: borneSensibilite(r.sensibiliteOrbite) * (r.inverserOrbite ? -1 : 1),
    boutonMilieu: "orbite",
    deuxDoigts: r.deuxDoigts,
  };
}

/** Lecture tolérante de réglages enregistrés (clés inconnues ignorées, valeurs hors bornes ramenées). */
export function lireReglagesNavigation(brut: unknown, defaut: ReglagesNavigation): ReglagesNavigation {
  const b = brut && typeof brut === "object" ? (brut as Record<string, unknown>) : {};
  return {
    peripherique: b.peripherique === "trackpad" ? "trackpad" : b.peripherique === "souris" ? "souris" : defaut.peripherique,
    deuxDoigts: b.deuxDoigts === "pan" ? "pan" : b.deuxDoigts === "orbite" ? "orbite" : defaut.deuxDoigts,
    inverserZoom: typeof b.inverserZoom === "boolean" ? b.inverserZoom : defaut.inverserZoom,
    inverserPan: typeof b.inverserPan === "boolean" ? b.inverserPan : defaut.inverserPan,
    inverserOrbite: typeof b.inverserOrbite === "boolean" ? b.inverserOrbite : defaut.inverserOrbite,
    sensibiliteZoom: b.sensibiliteZoom === undefined ? defaut.sensibiliteZoom : borneSensibilite(b.sensibiliteZoom),
    sensibilitePan: b.sensibilitePan === undefined ? defaut.sensibilitePan : borneSensibilite(b.sensibilitePan),
    sensibiliteOrbite: b.sensibiliteOrbite === undefined ? defaut.sensibiliteOrbite : borneSensibilite(b.sensibiliteOrbite),
  };
}

/**
 * Réglage de navigation unique pour l'Atelier et la Planche (D-157, visa du 25.12.2026) : une clé commune de l'appareil.
 * À la première lecture (clé commune absente), le réglage déjà personnalisé est repris s'il n'y en a qu'un ; si les deux
 * écrans en ont un, celui de l'écran ouvert. Les anciennes clés ne sont jamais effacées. Logique pure + accès au
 * stockage séparé (aucune dépendance à React ni au DOM hors `localStorage`).
 */

export const CLE_NAVIGATION_COMMUNE = "fadi.navigation";
export const CLE_PREFS_ATELIER = "fadi.atelier.prefs";
export const CLE_PREFS_PLANCHE = "fadi.sandbox.prefs";

const egal = (a: ReglagesNavigation, b: ReglagesNavigation) => (Object.keys(a) as (keyof ReglagesNavigation)[]).every((k) => a[k] === b[k]);
const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";

/**
 * Réglage de départ d'un écran. `commune` : contenu de la clé commune (ou `undefined`) ; `ecran` / `autre` : le champ
 * `navigation` des préférences de l'écran ouvert et de l'autre écran (ou `undefined`).
 */
export function navigationInitiale(commune: unknown, ecran: unknown, autre: unknown, defaut: ReglagesNavigation): ReglagesNavigation {
  if (objet(commune)) return lireReglagesNavigation(commune, defaut);
  const e = objet(ecran) ? lireReglagesNavigation(ecran, defaut) : null;
  const a = objet(autre) ? lireReglagesNavigation(autre, defaut) : null;
  const ePerso = !!e && !egal(e, defaut);
  const aPerso = !!a && !egal(a, defaut);
  if (ePerso) return e!;
  if (aPerso) return a!;
  return { ...defaut };
}

function lireJson(cle: string): unknown {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(cle) : null;
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Magasin unique du réglage commun pour la page : les deux écrans le lisent et s'y abonnent, si bien qu'un changement
 * fait dans l'un vaut aussitôt dans l'autre déjà ouvert (relecture du 25.12.2026) ; l'événement « storage » apporte
 * aussi le changement fait dans un autre onglet.
 */
let courant: ReglagesNavigation | null = null;
/** Valeurs de repli d'une lecture venue d'un autre onglet (les mêmes que celles des deux écrans). */
const DEFAUT_STOCKAGE: ReglagesNavigation = { peripherique: "souris", deuxDoigts: "pan", inverserZoom: false, inverserPan: false, inverserOrbite: false, sensibiliteZoom: 1, sensibilitePan: 1, sensibiliteOrbite: 1 };
const abonnes = new Set<(n: ReglagesNavigation) => void>();
let ecouteStockage = false;

function diffuser(n: ReglagesNavigation): void {
  for (const f of [...abonnes]) f(n);
}

/** Les deux écrans s'abonnent ; la fonction rendue désabonne. */
export function abonnerNavigationCommune(f: (n: ReglagesNavigation) => void): () => void {
  abonnes.add(f);
  if (!ecouteStockage && typeof window !== "undefined" && typeof window.addEventListener === "function") {
    ecouteStockage = true;
    window.addEventListener("storage", (e) => {
      if (e.key !== CLE_NAVIGATION_COMMUNE || !e.newValue) return;
      try {
        const n = lireReglagesNavigation(JSON.parse(e.newValue), courant ?? DEFAUT_STOCKAGE);
        if (courant && egal(courant, n)) return;
        courant = n;
        diffuser(n);
      } catch {
        /* valeur illisible d'un autre onglet : ignorée */
      }
    });
  }
  return () => void abonnes.delete(f);
}

/** Lecture au démarrage d'un écran : `cleEcran` = préférences de l'écran ouvert, `cleAutre` = celles de l'autre. */
export function lireNavigationAppareil(cleEcran: string, cleAutre: string, defaut: ReglagesNavigation): ReglagesNavigation {
  // L'autre écran est déjà ouvert dans la page : son réglage courant fait foi.
  if (courant) return { ...courant };
  const prefsEcran = lireJson(cleEcran);
  const prefsAutre = lireJson(cleAutre);
  const n = navigationInitiale(lireJson(CLE_NAVIGATION_COMMUNE), objet(prefsEcran) ? prefsEcran["navigation"] : undefined, objet(prefsAutre) ? prefsAutre["navigation"] : undefined, defaut);
  ecrireNavigationCommune(n);
  return n;
}

/** Écrit le réglage commun (à chaque changement, dans l'un ou l'autre écran) et le diffuse aux écrans abonnés. */
export function ecrireNavigationCommune(n: ReglagesNavigation): void {
  const change = !courant || !egal(courant, n);
  courant = { ...n };
  try {
    localStorage?.setItem(CLE_NAVIGATION_COMMUNE, JSON.stringify(n));
  } catch {
    /* stockage indisponible : réglage non conservé */
  }
  if (change) diffuser(courant);
}
