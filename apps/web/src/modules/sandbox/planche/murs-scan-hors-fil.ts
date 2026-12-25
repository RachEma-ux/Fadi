/**
 * Murs depuis un plan scanné hors du fil principal (cas 4, lot C1, suite point 5b : D4-F23-036) : lecture de l'image du
 * fond en niveaux de gris (navigateur) et client du travailleur `murs-scan.worker.ts`. Un calcul à la fois ; au-delà de
 * `DELAI_SCAN_MS` le travailleur est arrêté et le calcul rendu « trop long » : la Planche ne reste jamais figée.
 *
 * Compute Engine, lot B3-b (ADR-COMPUTE-01, suite du pilote B3) : le cycle du travailleur (création, délai, annulation,
 * erreur, exécution directe sans Worker) est celui de l'hôte commun `lib/calcul/hote-worker.ts`, comme pour la réduction
 * du maillage. Un hôte par calcul, arrêté à l'issue : chaque calcul a son propre travailleur, rendu à la fin. Contrat
 * inchangé pour la Planche (essais de caractérisation `hors-fil-b3b.test.ts`).
 */
import { detecterMursScan, type ImageGrise, type PixelFond, type PropositionScan, type ReglagesScan } from "@parcours/sandbox-planche-model";
import { HoteWorker } from "../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../lib/calcul/protocole-worker";
import { NATURE_SCAN, TRAITEMENTS_SCAN, type DemandeScan, type ReponseScan } from "./murs-scan-traitements";
import { issueDepuisErreur } from "./reduction-hors-fil";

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

export function calculerMursScan(image: ImageGrise, echelle: number, reglages: ReglagesScan): CalculScan {
  const hote = new HoteWorker({
    creer: () => new Worker(new URL("./murs-scan.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-murs-scan" }),
    delaiMs: DELAI_SCAN_MS,
    // Sans Worker (essais, navigateur ancien) : la même détection, directement, comme avant. Avec Worker, jamais de repli
    // silencieux sur le fil principal (revue de Dot sur #756) : un travailleur qui ne se construit pas rend une erreur.
    ...(typeof Worker === "undefined" ? { direct: executerDirectement(TRAITEMENTS_SCAN) } : {}),
  });
  const arret = new AbortController();
  // L'image est copiée (elle reste lisible ici pour une nouvelle détection) : l'hôte ne transfère jamais une charge.
  const demande: DemandeScan = { image, echelle, reglages };
  const issue = hote.demander<ReponseScan>(NATURE_SCAN, demande, { signal: arret.signal, chargeImmuable: true })
    .then((r): IssueScan => ({ genre: "fini", resultat: r.resultat, ms: r.ms }), (e): IssueScan | null => issueDepuisErreur(e) as Exclude<IssueScan, { readonly genre: "fini" }> | null)
    .finally(() => hote.arreter());
  return { issue, annuler: () => arret.abort() };
}

export type { PixelFond, PropositionScan };
