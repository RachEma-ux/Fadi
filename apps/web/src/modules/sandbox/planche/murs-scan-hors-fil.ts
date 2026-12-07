/**
 * Murs depuis un plan scanné hors du fil principal (cas 4, lot C1, suite point 5b : D4-F23-036) : lecture de l'image du
 * fond en niveaux de gris (navigateur) et client du travailleur `murs-scan.worker.ts`. Un calcul à la fois ; au-delà de
 * `DELAI_SCAN_MS` le travailleur est arrêté et le calcul rendu « trop long » : la Planche ne reste jamais figée.
 */
import { detecterMursScan, type ImageGrise, type PixelFond, type PropositionScan, type ReglagesScan } from "@parcours/sandbox-planche-model";
import type { DemandeScan, ReponseScan } from "./murs-scan.worker";

/** Même borne que les autres calculs hors du fil principal de la suite C1 (« au plus 5 s »). */
export const DELAI_SCAN_MS = 5000;

export type IssueScan = { readonly genre: "fini"; readonly resultat: ReturnType<typeof detecterMursScan>; readonly ms: number } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };

export interface CalculScan {
  readonly issue: Promise<IssueScan | null>;
  annuler(): void;
}

/**
 * Image d'un fond (data URL) en niveaux de gris, ramenée aux pixels du fond (`largeurPx`) : la détection travaille dans le
 * repère où la pose du fond est donnée. `null` si l'image ne se lit pas.
 */
export async function imageGriseDuFond(source: string, largeurPx: number, hauteurPx: number): Promise<ImageGrise | null> {
  try {
    const img = new Image();
    img.src = source;
    await img.decode();
    const L = Math.max(1, Math.round(largeurPx));
    const H = Math.max(1, Math.round(hauteurPx));
    const c = document.createElement("canvas");
    c.width = L;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, L, H);
    g.drawImage(img, 0, 0, L, H);
    const d = g.getImageData(0, 0, L, H).data;
    const gris = new Uint8Array(L * H);
    // Luminance (Rec. 601) ; un pixel transparent compte comme papier (fond blanc posé dessous).
    for (let i = 0; i < gris.length; i++) gris[i] = Math.round(0.299 * d[4 * i]! + 0.587 * d[4 * i + 1]! + 0.114 * d[4 * i + 2]!);
    return { largeur: L, hauteur: H, gris };
  } catch {
    return null;
  }
}

export function calculerMursScan(image: ImageGrise, echelle: number, reglages: ReglagesScan, avecReleve = false): CalculScan {
  if (typeof Worker === "undefined") {
    const t0 = performance.now();
    const resultat = detecterMursScan(image, echelle, reglages, avecReleve);
    return { issue: Promise.resolve({ genre: "fini", resultat, ms: Math.round(performance.now() - t0) }), annuler: () => {} };
  }
  const w = new Worker(new URL("./murs-scan.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-murs-scan" });
  let finir: (x: IssueScan | null) => void = () => {};
  const issue = new Promise<IssueScan | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: IssueScan | null) => {
    if (fini) return;
    fini = true;
    clearTimeout(minuterie);
    w.terminate();
    finir(x);
  };
  const minuterie = setTimeout(() => clore({ genre: "trop-long" }), DELAI_SCAN_MS);
  w.onmessage = (e: MessageEvent<ReponseScan>) => clore({ genre: "fini", resultat: e.data.resultat, ms: e.data.ms });
  w.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) });
  // L'image est copiée (elle reste lisible ici pour une nouvelle détection).
  w.postMessage({ image, echelle, reglages, avecReleve } satisfies DemandeScan);
  return { issue, annuler: () => clore(null) };
}

export type { PixelFond, PropositionScan };
