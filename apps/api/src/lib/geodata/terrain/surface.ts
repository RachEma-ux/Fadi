/**
 * Surface de terrain attestée (SRC-4e, contrat surfacique v1.0, lot E2) : lecture des cellules natives de la version
 * imposée, avec la même procédure que le reçu de profil (droits et empreinte contrôlés avant, pendant et après la lecture).
 * Le serveur lit ce qui est demandé ou refuse : aucune autre version, aucun autre produit, aucun autre facteur.
 */
import type { GeoTIFF } from "geotiff";
import {
  cleSurface, facteurMinimal, FORMAT_SURFACE_TERRAIN, PLAFOND_POINTS_SURFACE, sansValeur, type DemandeSurface, type RecuSurface,
} from "@parcours/geodata-model";
import {
  georef, lireDeriveVerifie, LIMITES_SERVICES, metadonnees, ServiceRefuse, transformer, verifierVersionProfil, type Executeur, type SourceTerrain,
} from "./services.js";
import type { StockageTerrain } from "./stockage.js";

/** Cellules décodées en une fois : la mémoire suit cette borne, pas la taille de la zone. */
const CELLULES_PAR_BANDE = 1_000_000;
/** Points par côté pour borner l'emprise WGS 84 dans le repère natif, dont les parallèles sont des courbes. */
const POINTS_PAR_COTE = 16;

/** Fenêtre décimée : la première cellule de chaque pas de `facteur`, sans moyenne. */
async function lireCellules(t: GeoTIFF, nodata: number | null, rect: readonly [number, number, number, number], facteur: number) {
  const g = await georef(t, 0);
  // Les dérivés de Fadi sont rangés d'ouest en est et du nord au sud ; un autre ordre retournerait le relief en silence.
  if (!(g.rx > 0 && g.ry < 0)) throw new ServiceRefuse(422, "grille_non_orientee", "Ce fichier d’altitude n’est pas rangé du nord au sud : relief non évalué.");
  const cols = [(rect[0] - g.ox) / g.rx, (rect[2] - g.ox) / g.rx], ligs = [(rect[1] - g.oy) / g.ry, (rect[3] - g.oy) / g.ry];
  const c0 = Math.max(0, Math.floor(Math.min(...cols))), c1 = Math.min(g.largeur, Math.ceil(Math.max(...cols)));
  const l0 = Math.max(0, Math.floor(Math.min(...ligs))), l1 = Math.min(g.hauteur, Math.ceil(Math.max(...ligs)));
  if (c1 <= c0 || l1 <= l0) throw new ServiceRefuse(422, "surface_sans_donnee", "Le relief ne donne aucune altitude dans cette zone.");
  const natifs = { largeur: c1 - c0, hauteur: l1 - l0 };
  if (natifs.largeur * natifs.hauteur > LIMITES_SERVICES.cellulesFenetre) {
    throw new ServiceRefuse(413, "trop_grand", `Zone de ${natifs.largeur * natifs.hauteur} cellules : au-delà de la limite de ${LIMITES_SERVICES.cellulesFenetre}.`);
  }
  const largeur = Math.ceil(natifs.largeur / facteur), hauteur = Math.ceil(natifs.hauteur / facteur);
  if (largeur * hauteur > PLAFOND_POINTS_SURFACE) {
    throw new ServiceRefuse(413, "facteur_insuffisant", `Surface de ${largeur * hauteur} points : au-delà de la limite de ${PLAFOND_POINTS_SURFACE}.`,
      { facteurMinimal: facteurMinimal(natifs.largeur, natifs.hauteur) });
  }
  const valeurs: (number | null)[] = [];
  let valides = 0;
  const rangsParBande = Math.max(1, Math.floor(CELLULES_PAR_BANDE / natifs.largeur / facteur));
  for (let rang = 0; rang < hauteur; rang += rangsParBande) {
    const rangs = Math.min(rangsParBande, hauteur - rang);
    const haut = l0 + rang * facteur;
    const [bande] = (await g.image.readRasters({ window: [c0, haut, c1, haut + (rangs - 1) * facteur + 1], samples: [0] })) as unknown as [ArrayLike<number>];
    for (let r = 0; r < rangs; r++) for (let c = 0; c < largeur; c++) {
      const v = bande[r * facteur * natifs.largeur + c * facteur]!;
      if (sansValeur(v, nodata)) valeurs.push(null);
      else { valeurs.push(v); valides++; }
    }
  }
  if (!valides) throw new ServiceRefuse(422, "surface_sans_donnee", "Le relief ne donne aucune altitude dans cette zone.");
  return {
    valeurs, couverture: { valides, lues: valeurs.length },
    grille: { largeur, hauteur, origine: [g.ox + c0 * g.rx, g.oy + l0 * g.ry] as const, pas: [Math.abs(g.rx), Math.abs(g.ry)] as const, facteur },
  };
}

/** Rectangle natif qui contient l'emprise WGS 84. */
async function rectangleNatif(ex: Executeur, s: SourceTerrain, [o, su, e, n]: DemandeSurface["emprise"]): Promise<[number, number, number, number]> {
  const contour: [number, number][] = [];
  for (let i = 0; i <= POINTS_PAR_COTE; i++) {
    const t = i / POINTS_PAR_COTE, x = o + t * (e - o), y = su + t * (n - su);
    contour.push([x, su], [x, n], [o, y], [e, y]);
  }
  const natifs = s.srid === 4326 ? contour : await transformer(ex, contour, 4326, s.srid);
  const xs = natifs.map((p) => p[0]), ys = natifs.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export async function surfaceTerrain(ex: Executeur, stockage: StockageTerrain | null, demande: DemandeSurface): Promise<RecuSurface> {
  const s = await verifierVersionProfil(ex, demande, demande.produit);
  const rect = await rectangleNatif(ex, s, demande.emprise);
  const lecture = await lireDeriveVerifie(stockage, s, demande.empreinte, (t) => lireCellules(t, s.nodata, rect, demande.facteur));
  // La version, ses droits et son empreinte sont relus : c'est cette confirmation qui figure au reçu.
  const c = await verifierVersionProfil(ex, demande, demande.produit);
  const m = metadonnees(c);
  return {
    format: FORMAT_SURFACE_TERRAIN, versionId: c.id, empreinte: demande.empreinte, produit: demande.produit, droits: c.droits,
    srid: c.srid, geographique: c.geographique, referenceVerticale: c.referenceVerticale, unite: "m", ...lecture,
    pas: m.pas, precision: { declareeM: c.precisionDeclaree?.verticaleM ?? null, mesureeM: c.precisionMesuree },
    provenance: { titre: c.titre, attribution: c.attribution, licence: c.licence.nom, date: c.date, doi: c.doi, publieeLe: c.publieeLe, etiquette: c.etiquette },
    cle: cleSurface(demande, c.srid, c.droits),
  };
}
