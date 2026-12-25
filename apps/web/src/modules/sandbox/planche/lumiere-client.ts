/**
 * Lumière des pièces de la présentation (X-357) : calcul réparti sur les fils du navigateur, à la préparation, sans serveur
 * ni carte graphique ; puis écriture dans les deux versions de la scène. Le résultat ne dépend pas du nombre de fils.
 */
import {
  type CarteLumiere, type DestinationLumiere, type EclairageCalcul, type GltfDecompose, type ReglagesLumiere, type ScenePresentation, type SurfaceLumiere,
  pasDeLumiere, pixelsDeLumiere, poserLumiere, surfacesDeLumiere, vuesDeLumiere,
} from "@parcours/sandbox-planche-model";
import { budgetNavigateur } from "../../../lib/calcul/budget";
import { HoteWorker } from "../../../lib/calcul/hote-worker";
import type { DemandePasse } from "./lumiere-traitements";

/** Rayons par case à la dernière passe, et nombre de rebonds. */
const RAYONS = 64;
const REBONDS = 4;
const FILS_MAX = 4;
/** Tranches par fil : les cases du dehors se calculent plus vite que celles des pièces. */
const TRANCHES = 12;
/** Sans réponse d'un fil au bout de ce délai, la lumière est abandonnée. */
const DELAI_MS = 120_000;

/** Pas plus de fils que de places de calcul : à chaque passe, un fil sans place ferait attendre les autres. */
const filsDisponibles = () => Math.min(FILS_MAX, budgetNavigateur.places);

export interface OptionsLumiere {
  readonly signal?: AbortSignal;
  /** Part faite, de 0 à 1. */
  readonly avancer?: (part: number) => void;
  readonly fils?: number;
  /** Injectable pour les essais. */
  readonly creer?: () => Worker;
}

export async function calculerCarte(surfaces: readonly SurfaceLumiere[], reglages: ReglagesLumiere, o: OptionsLumiere = {}): Promise<CarteLumiere> {
  const arret = new AbortController();
  const arreter = () => arret.abort();
  o.signal?.addEventListener("abort", arreter);
  if (o.signal?.aborted) arreter();
  const creer = o.creer ?? (() => new Worker(new URL("./lumiere-scene.worker.ts", import.meta.url), { type: "module", name: "fadi-lumiere" }));
  const hotes = Array.from({ length: o.fils ?? filsDisponibles() }, () => new HoteWorker({ creer, delaiMs: DELAI_MS, echecsMax: 1 }));
  const demander = <T>(h: HoteWorker, nature: string, charge: unknown) => h.demander<T>(nature, charge, { signal: arret.signal, chargeImmuable: true });
  try {
    const [{ cases, passes }] = (await Promise.all(hotes.map((h) => demander(h, "preparer", { surfaces, reglages })))) as [{ cases: number; passes: number }];
    const taille = Math.ceil(cases / (hotes.length * TRANCHES));
    const tranches = hotes.map((_, f) => Array.from({ length: TRANCHES }, (_, k) => (k * hotes.length + f) * taille).filter((de) => de < cases).map((de) => [de, Math.min(cases, de + taille)] as const));
    const repartir = async (nature: string, charge: Omit<DemandePasse, "tranches"> | object): Promise<Float32Array> => {
      const valeurs = new Float32Array(3 * cases);
      await Promise.all(hotes.map(async (h, f) => {
        const parts = await demander<Float32Array[]>(h, nature, { ...charge, tranches: tranches[f] });
        parts.forEach((p, k) => valeurs.set(p, 3 * tranches[f]![k]![0]));
      }));
      return demander<Float32Array>(hotes[0]!, "reunir", { valeurs });
    };
    // La dernière passe tire quatre fois plus de rayons que les autres.
    const total = passes - 1 + 4;
    o.avancer?.(0.02);
    const soleil = await repartir("direct", {});
    let avant: Float32Array = new Float32Array(3 * cases);
    for (let numero = 0; numero < passes; numero++) {
      avant = await repartir("passe", { numero, avant, soleil });
      o.avancer?.(numero === passes - 1 ? 1 : (numero + 1) / total);
    }
    return await demander<CarteLumiere>(hotes[0]!, "terminer", { valeurs: avant, soleil });
  } finally {
    // Arrête tous les fils : aboutie, annulée ou en échec, rien ne tourne après.
    arreter();
    hotes.forEach((h) => h.arreter());
    o.signal?.removeEventListener("abort", arreter);
  }
}

async function imageDe(c: CarteLumiere) {
  const t = document.createElement("canvas");
  t.width = c.largeur;
  t.height = c.hauteur;
  t.getContext("2d")!.putImageData(new ImageData(pixelsDeLumiere(c), c.largeur, c.hauteur), 0, 0);
  const blob = await new Promise<Blob | null>((ok) => t.toBlob(ok, "image/png"));
  if (!blob) throw new Error("canvas");
  return { octets: new Uint8Array(await blob.arrayBuffer()), type: "image/png" as const };
}

/** Les deux versions de la scène, éclairées pour leur auteur ou pour la copie sans la position du terrain. La version allégée n'est recalculée que si sa géométrie a été réduite. */
export async function eclairerScene(s: ScenePresentation, e: EclairageCalcul, o: OptionsLumiere = {}, destination: DestinationLumiere = "auteur"): Promise<Pick<ScenePresentation, "complete" | "allegee">> {
  const calculer = async (x: GltfDecompose, avancer: (p: number) => void) => {
    const surfaces = surfacesDeLumiere(x, s.moyennes, destination);
    const carte = await calculerCarte(surfaces, { pas: pasDeLumiere(surfaces), rayons: RAYONS, rebonds: REBONDS, ciel: e.ciel, soleil: e.soleil, vues: vuesDeLumiere(x) }, { ...o, avancer });
    return { carte, image: await imageDe(carte) };
  };
  const reduite = s.rapport.trianglesAllegee !== s.rapport.trianglesComplete;
  const a = await calculer(s.complete, (p) => o.avancer?.(reduite ? p / 2 : p));
  const b = reduite ? await calculer(s.allegee, (p) => o.avancer?.(0.5 + p / 2)) : a;
  return { complete: poserLumiere(s.complete, a.carte, a.image, e.cle, destination), allegee: poserLumiere(s.allegee, b.carte, b.image, e.cle, destination) };
}
