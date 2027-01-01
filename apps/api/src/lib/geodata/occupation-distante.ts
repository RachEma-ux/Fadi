/**
 * Occupation du sol à 10 m autour d'une zone : les seules cellules de la fenêtre sont lues, par plages, à travers le service
 * `terrain-distant` (liste fermée d'hôtes, budget, cache sur disque borné). Rien n'est rééchantillonné. Une tuile que le
 * producteur ne publie pas laisse ses cellules sans donnée ; toute autre difficulté est une erreur, jamais une valeur.
 */
import { createHash } from "node:crypto";
import { fromCustomClient } from "geotiff";
import { dallesEmprise, empriseDalle, fenetreOccupation, OCCUPATION_DISTANTE, type EpinglageDistant } from "@parcours/geodata-model";
import type { GrilleRaster } from "./raster.js";
import { adresseServiceDistant, ClientServiceDistant, ErreurDistante, TAILLE_BLOC } from "./terrain/distant.js";
import { georef, lireFenetreTuilee } from "./terrain/services.js";

export type Emprise = readonly [number, number, number, number];
export interface OccupationLue {
  readonly grille: GrilleRaster;
  /** Tuiles du producteur lues pour cette fenêtre. */
  readonly tuiles: readonly string[];
  /** SHA-256 de la fenêtre : sa place dans la grille, les tuiles et leur version, puis les classes. */
  readonly empreinte: string;
}

/** La zone peut-elle être lue à 10 m ici ? Faux sans service configuré, ou au-delà du plafond. */
export function occupationLisible(emprise: Emprise): boolean {
  const { largeur, hauteur } = fenetreOccupation(emprise);
  return adresseServiceDistant() !== null && largeur * hauteur <= OCCUPATION_DISTANTE.cellulesMax;
}

/** Classes de la tuile `nom` recopiées à leur place dans la fenêtre ; `null` si le producteur ne publie pas cette tuile. */
async function lireTuile(base: string, nom: string, f: ReturnType<typeof fenetreOccupation>, classes: Uint8Array): Promise<EpinglageDistant | null> {
  let epinglage: EpinglageDistant | null = null;
  const client = new ClientServiceDistant(base, OCCUPATION_DISTANTE.cle, nom, async (_url, e) => { epinglage = e; });
  try {
    const tiff = await fromCustomClient(client, { blockSize: TAILLE_BLOC, cacheSize: 64 } as Parameters<typeof fromCustomClient>[1]);
    const g = await georef(tiff);
    const n = OCCUPATION_DISTANTE.cellulesParDegre, [ouest, , , nord] = empriseDalle(nom, 3);
    const attendue = Math.abs(g.rx * n - 1) < 1e-6 && Math.abs(g.ry * n + 1) < 1e-6 && Math.abs(g.ox - ouest) * n < 0.01 && Math.abs(g.oy - nord) * n < 0.01
      && g.largeur === 3 * n && g.hauteur === 3 * n && g.image.getGDALNoData() === OCCUPATION_DISTANTE.sansDonnee;
    if (!attendue) throw new ErreurDistante("source-modifiee", "La grille de la tuile n’est pas celle qui est déclarée.");
    // Place de la fenêtre dans la tuile, en cellules.
    const dc = f.col0 - (ouest + 180) * n, dl = f.lig0 - (90 - nord) * n;
    const lu = await lireFenetreTuilee(tiff, `${OCCUPATION_DISTANTE.cle}|${nom}`, 0, dc, dl, dc + f.largeur, dl + f.hauteur, OCCUPATION_DISTANTE.cellulesMax);
    if (lu) for (let l = 0; l < lu.hauteur; l++) for (let c = 0; c < lu.largeur; c++) classes[(lu.l0 - dl + l) * f.largeur + lu.c0 - dc + c] = lu.valeurs[l * lu.largeur + c]!;
    return epinglage;
  } catch (e) {
    // geotiff remplace l'erreur d'une plage par la sienne : l'état réel du refus est relu sur le client.
    const vraie = client.derniereErreur ?? (e instanceof ErreurDistante ? e : new ErreurDistante("indisponible", (e as Error).message));
    if (vraie.etat === "hors-couverture") return null;
    throw vraie;
  }
}

/** Fenêtre de l'occupation du sol à 10 m qui couvre l'emprise. À appeler seulement si `occupationLisible`. */
export async function lireOccupation(emprise: Emprise): Promise<OccupationLue> {
  const base = adresseServiceDistant();
  if (!base) throw new ErreurDistante("indisponible", "Lecture distante non configurée.");
  const f = fenetreOccupation(emprise), n = OCCUPATION_DISTANTE.cellulesParDegre;
  if (f.largeur * f.hauteur > OCCUPATION_DISTANTE.cellulesMax) throw new ErreurDistante("refuse", "Fenêtre au-delà du plafond.");
  const exacte: [number, number, number, number] = [f.col0 / n - 180, 90 - (f.lig0 + f.hauteur) / n, (f.col0 + f.largeur) / n - 180, 90 - f.lig0 / n];
  const classes = new Uint8Array(f.largeur * f.hauteur).fill(OCCUPATION_DISTANTE.sansDonnee);
  const tuiles: { nom: string; version: EpinglageDistant }[] = [];
  // Sous le plafond, une fenêtre touche au plus quatre tuiles, sauf un ruban très long.
  for (const nom of dallesEmprise(OCCUPATION_DISTANTE.acquisition, exacte, 4)) {
    const version = await lireTuile(base, nom!, f, classes);
    if (version) tuiles.push({ nom: nom!, version });
  }
  return {
    grille: { largeur: f.largeur, hauteur: f.hauteur, emprise: exacte, nodata: OCCUPATION_DISTANTE.sansDonnee, valeurs: Float32Array.from(classes) },
    tuiles: tuiles.map((t) => t.nom),
    empreinte: createHash("sha256").update(JSON.stringify({ source: OCCUPATION_DISTANTE.cle, fenetre: f, tuiles })).update(classes).digest("hex"),
  };
}
