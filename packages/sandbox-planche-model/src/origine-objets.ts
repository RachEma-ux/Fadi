/**
 * Origine d'un objet venu d'un fichier IFC ou du site : elle suit l'objet quand on l'éclate, qu'on regroupe ses faces ou
 * qu'on le range ailleurs. Sans elle, un terrain importé éclaté puis regroupé deviendrait une forme quelconque.
 *
 * Deux places, jamais montrées ni exportées :
 * - sur l'objet (donnée `origine-objets`, clé `objet`) : ce dont il vient ;
 * - sur un contexte (la définition, ou les données du projet pour la racine, clé `libre`) : ce dont viennent les faces et
 *   arêtes nues qu'il contient, qui ne portent rien elles-mêmes. Elle s'efface quand il n'y reste plus de géométrie nue.
 */
import type { Definition, DonneesExtensions, Id, Modele, Occurrence } from "./geometrie-libre.js";
import { CLE_CONTEXTE_SITE } from "./contexte-site.js";
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import { CLE_PROVENANCE_SOL } from "./etude-solaire.js";
import { CLE_TERRAIN_SITE } from "./terrain-site.js";

export const CLE_ORIGINE_OBJETS = "origine-objets";

export interface OrigineSuivie {
  /** Objet du site, du voisinage ou de la parcelle, reconnu par sa marque ou sa classe. */
  readonly site?: true;
  /** Classes IFC lues dans le fichier. */
  readonly classes?: readonly string[];
  /** Classes des contenants lues dans le fichier ; absentes : import qui ne les enregistrait pas. */
  readonly parents?: readonly string[];
  /** Les contenants mènent à un bâtiment. */
  readonly batiment?: true;
}

/** Classes IFC du terrain, du sous-sol, des abords et des ouvrages linéaires. */
export const CLASSE_IFC_SITE = /^IFC(SITE|GEO|BOREHOLE|EARTHWORKS|REINFORCEDSOIL|ALIGNMENT|LINEAR|REFERENT|ROAD|RAILWAY|BRIDGE|MARINE|FACILITY|PAVEMENT|COURSE|KERB|TRACK)/i;
/** Marques des objets qui décrivent le site, son voisinage ou la parcelle. */
export const estMarqueSite = (cle: string): boolean =>
  [CLE_TERRAIN_SITE, CLE_CONTEXTE_SITE, "limite-cadastrale", CLE_PROVENANCE_SOL, "site", "contexte-analyses", "gabarits-servitudes"].includes(cle);
/** Objets du site désignés depuis les données du projet de l'extension, sans marque sur l'objet. */
const OBJETS_DESIGNES: Readonly<Record<string, readonly string[]>> = { "contexte-analyses": ["contexte.objet"], "gabarits-servitudes": ["gabarit.objet", "servitudes.zones"] };

const objetDe = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const textesDe = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textesDe) : []);

export function objetsDuSiteDesignes(m: Modele): ReadonlySet<string> {
  const projet = m.annotations?.reglages?.donneesExtensions ?? {};
  return new Set(Object.entries(OBJETS_DESIGNES).flatMap(([ext, cles]) => cles.flatMap((c) => textesDe(projet[ext]?.[c]))));
}

const liste = (donnees: DonneesExtensions | undefined, cle: "objet" | "libre"): readonly OrigineSuivie[] => {
  const v = objetDe(donnees?.[CLE_ORIGINE_OBJETS])[cle];
  return Array.isArray(v) ? (v as readonly OrigineSuivie[]) : [];
};

export function unirOrigines(...listes: readonly (readonly OrigineSuivie[])[]): readonly OrigineSuivie[] {
  const r = new Map<string, OrigineSuivie>();
  for (const o of listes.flat()) r.set(JSON.stringify([o.site, o.classes, o.parents, o.batiment]), o);
  return [...r.values()];
}

type Porteur = Pick<Definition, "donnees" | "classeIfc">;

/** Ce dont vient l'objet : ses données IFC, ses marques et celles reçues d'un objet éclaté ; vide : dessiné dans la Planche. */
export function originesObjet(o: Occurrence, d: Porteur | undefined, designes: ReadonlySet<string>): readonly OrigineSuivie[] {
  const r: OrigineSuivie[] = [...liste(o.donnees, "objet"), ...liste(d?.donnees, "objet")];
  const choisie = objetDe(d?.classeIfc)["classe"];
  if (designes.has(o.id) || [...Object.keys(o.donnees ?? {}), ...Object.keys(d?.donnees ?? {})].some(estMarqueSite) || (typeof choisie === "string" && CLASSE_IFC_SITE.test(choisie))) r.push({ site: true });
  const ifc = d?.donnees?.[CLE_DONNEES_IFC], lue = objetDe(objetDe(ifc)["origine"]);
  if (o.ifc || o.donnees?.[CLE_DONNEES_IFC] || ifc) {
    const classes = [o.ifc, ifc, lue].map(objetDe).flatMap((x) => (typeof x["classe"] === "string" ? [x["classe"]] : []));
    r.push({ classes: [...new Set(classes)], ...(Array.isArray(lue["parents"]) ? { parents: lue["parents"].map(String) } : {}), ...(lue["batiment"] === true ? { batiment: true as const } : {}) });
  }
  return unirOrigines(r);
}

/** Ce dont viennent les faces et arêtes nues d'un contexte (`null` : la racine). */
export const originesLibres = (m: Modele, d: Pick<Definition, "donnees"> | null | undefined): readonly OrigineSuivie[] =>
  liste(d === null ? m.annotations?.reglages?.donneesExtensions : d?.donnees, "libre");

/** Données avec l'origine posée sous `cle` ; une liste vide l'efface. */
export function avecOrigines(donnees: DonneesExtensions | undefined, cle: "objet" | "libre", origines: readonly OrigineSuivie[]): DonneesExtensions | undefined {
  const { [CLE_ORIGINE_OBJETS]: mienne, ...autres } = donnees ?? {};
  const { [cle]: _avant, ...reste } = objetDe(mienne);
  const suite = origines.length ? { ...reste, [cle]: origines } : reste;
  const r = Object.keys(suite).length ? { ...autres, [CLE_ORIGINE_OBJETS]: suite } : autres;
  return Object.keys(r).length ? r : undefined;
}

/** Origines de tous les contenants d'un chemin d'occurrences, racine vers feuille. */
export function originesChemin(m: Modele, chemin: readonly Id[]): readonly OrigineSuivie[] {
  const designes = objetsDuSiteDesignes(m), r: (readonly OrigineSuivie[])[] = [];
  let c = m.racine;
  for (const id of chemin) {
    const o = c.occurrences[id], d = o && m.definitions[o.definition];
    if (!o || !d) break;
    r.push(originesObjet(o, d, designes));
    c = d.contenu;
  }
  return unirOrigines(...r);
}
