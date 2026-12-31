import {
  canonique, gabaritsPlan, lireDefinitionDiagramme, verifierUsage,
  type Composition, type CoucheComposee, type DefinitionDiagramme, type SourceDiagramme,
} from "@parcours/geodata-model";
import { ErreurGeoData, type CarteRecue, type CoucheRecue, type ZoneRecue } from "../client";
import { cercleDeZone } from "./zone-cercle";

/**
 * Vue 3D préparée depuis l'écran (GDE-L06) : ce qui peut être découpé dans la zone, la carte de référence du calcul et la
 * demande envoyée. Le serveur garde seul le verdict sur les droits, la zone et le calcul.
 */
export type MotifCalque = "masque" | "raster" | "filtre" | "qualification" | "droits" | "repere" | "vide" | "hors-zone";
export interface CalqueADecouper { readonly coucheId: string; readonly motif: MotifCalque | null }

const CRS84: ReadonlySet<string> = new Set(["OGC:CRS84", "CRS84", "WGS 84 (CRS84)", "WGS 84 (CRS84, RFC 7946)"]);

/** Repère déclaré par la source, ramené au plan local de la zone ; un autre système n'est pas découpé. */
export function spatial(crs: string): SourceDiagramme["spatial"] | null {
  const geographique = crs === "EPSG:4326";
  if (!geographique && !CRS84.has(crs)) return null;
  return {
    crsSource: geographique ? crs : "OGC:CRS84", unite: "deg",
    ...(geographique ? { transformationZone: { id: "axes-rfc7946", version: "1" } } : {}),
    vertical: { etat: "sans objet" },
    repereLocal: { id: "laea-zone", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } },
  };
}

function motif(k: CoucheComposee, c: CoucheRecue | undefined): MotifCalque | null {
  if (!k.visible || !c) return "masque";
  if (c.typeGeometrie === "raster") return "raster";
  if (k.filtre) return "filtre";
  if (c.version.qualification?.etat !== "qualifiee") return "qualification";
  if (!verifierUsage(c.version.droits, "stockage").ok || !verifierUsage(c.version.droits, "telechargement").ok) return "droits";
  if (!spatial(c.version.crsSource)) return "repere";
  return c.nombreObjets > 0 ? null : "vide";
}

/** Un calque écarté est nommé avec son motif, jamais retiré en silence. */
export function calquesADecouper(carte: Composition, couches: ReadonlyMap<string, CoucheRecue>, horsZone: ReadonlySet<string> = new Set()): CalqueADecouper[] {
  return [...carte.couches].reverse().map(k => ({ coucheId: k.coucheId,
    motif: motif(k, couches.get(k.coucheId)) ?? (horsZone.has(k.coucheId) ? "hors-zone" : null) }));
}

/** Calques demandés par la mise en page Superposition, seule admise pour la vue 3D : règle du gabarit, relue ici avant le geste. */
export const CALQUES_MINIMUM = gabaritsPlan.find(g => g.id === "superposition")!.contexte;

const SUFFIXE = ", vue 3D", LONGUEUR_NOM = 120;
/** Seule une carte créée pour une vue 3D est révisée : une carte de travail de la personne ne l'est jamais. */
export const estCarteVue3D = (nom: string) => /, vue 3D(?: \(\d+\))?$/.test(nom);

/** « Diagramme, vue 3D », numéroté si ce nom est déjà pris par la carte d'un autre diagramme. */
export function nomCarteVue3D(nom: string, pris: ReadonlySet<string>): string {
  for (let n = 1; ; n++) {
    const fin = n === 1 ? SUFFIXE : `${SUFFIXE} (${n})`;
    const propose = nom.trim().slice(0, LONGUEUR_NOM - fin.length).trimEnd() + fin;
    if (!pris.has(propose)) return propose;
  }
}

export interface AccesCartes {
  carte(id: string): Promise<CarteRecue>;
  cartes(etat: "active" | "archivee"): Promise<{ cartes: readonly { id: string; nom: string }[] }>;
  creerCarte(nom: string, composition: Composition, collectionId: null): Promise<CarteRecue>;
  reviserCarte(id: string, corps: { revisionAttendue: number; composition: Composition }): Promise<CarteRecue>;
}

/** Création sans réponse : la carte `nom` existe peut-être ; l'essai suivant la cherche avant d'en créer une autre. */
export class CarteIncertaine extends Error {
  constructor(readonly nom: string, readonly origine: unknown) { super("Création de carte sans réponse"); }
}
const PAR_NOM = "nom:";
export const reprendreParNom = (nom: string) => PAR_NOM + nom;

/**
 * Carte de référence du calcul : neuve à chaque préparation. `connue` est la carte d'un essai qui n'a rien enregistré,
 * jamais celle d'un diagramme : elle est reprise telle quelle, ou révisée si la composition a changé ; supprimée, archivée
 * ou devenue une carte de travail, elle est remplacée.
 */
export async function carteDeReference(api: AccesCartes, nom: string, composition: Composition, connue: string | undefined,
  introuvable: (e: unknown) => boolean): Promise<CarteRecue> {
  // Ce nom était libre au moment de la création restée sans réponse : la carte qui le porte vient de cet essai.
  const id = connue?.startsWith(PAR_NOM) ? (await api.cartes("active")).cartes.find(c => c.nom === connue.slice(PAR_NOM.length))?.id : connue;
  if (id) {
    const carte = await api.carte(id).catch(e => { if (introuvable(e)) return null; throw e; });
    if (carte && carte.etat === "active" && estCarteVue3D(carte.nom)) {
      return canonique(carte.composition) === canonique(composition) ? carte
        : api.reviserCarte(carte.id, { revisionAttendue: carte.revision, composition });
    }
  }
  const listes = await Promise.all([api.cartes("active"), api.cartes("archivee")]);
  const libre = nomCarteVue3D(nom, new Set(listes.flatMap(l => l.cartes.map(c => c.nom))));
  return api.creerCarte(libre, composition, null).catch(e => {
    if (e instanceof ErreurGeoData && e.statut > 0 && e.statut < 500) throw e;
    throw new CarteIncertaine(libre, e);
  });
}

/** Demande de découpage : `null` si un calque ne peut pas être découpé. */
export function demandeDecoupage(zone: Pick<ZoneRecue, "id" | "revision" | "provenanceDetail">, carte: Composition,
  couches: ReadonlyMap<string, CoucheRecue>, reference: { id: string; revision: number }): DefinitionDiagramme | null {
  if (carte.couches.length < CALQUES_MINIMUM || calquesADecouper(carte, couches).some(c => c.motif)) return null;
  return lireDefinitionDiagramme({
    format: "geospatial-diagram/1", id: "vue-3d", revision: 1, gabarit: { id: "superposition", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
      composition: { carteId: reference.id, revision: reference.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
    sources: carte.couches.map(k => {
      const { version } = couches.get(k.coucheId)!;
      return { coucheId: k.coucheId, versionId: k.versionId, empreinte: version.empreinte, analytique: true, spatial: spatial(version.crsSource) };
    }),
    // Un cercle se découpe à son écart déclaré : le serveur refuse un écart nul.
    decoupage: { mode: "zone", tolerance: cercleDeZone(zone)?.toleranceM ?? 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  });
}

/** Calques sans aucun objet dans le résultat : le serveur refuserait la vue 3D, l'écran les nomme avant d'enregistrer. */
export const calquesHorsZone = (carte: Composition, objets: readonly { coucheId: string }[]): string[] =>
  carte.couches.map(k => k.coucheId).filter(id => !objets.some(o => o.coucheId === id));

/** Annonce de fin : les objets que le découpage n'a pas examinés sont dits (F7R-015), jamais écartés en silence. */
export const annonceVue3D = (nonExamines: number | undefined): string => !nonExamines ? "Vue 3D préparée, brouillon enregistré"
  : nonExamines === 1 ? "Vue 3D préparée, brouillon enregistré. 1 objet très étendu (segment de plus de 10°) n'a pas été examiné."
  : `Vue 3D préparée, brouillon enregistré. ${nonExamines} objets très étendus (segments de plus de 10°) n'ont pas été examinés.`;

export type MotifPreparation = "calques" | "delai" | "budget" | "feuille" | "indisponible" | "conflit" | "panne";
/** `carte` : carte de référence déjà enregistrée quand l'essai s'arrête ; `incertaine` : création sans réponse ; sinon rien n'a été enregistré. */
export type PreparationVue3D =
  | { readonly etat: "calcul" }
  /** Enregistrement resté sans réponse : le diagramme est peut-être enregistré, l'essai suivant le retrouve. */
  | { readonly etat: "inconnu" }
  | { readonly etat: "hors-zone"; readonly calques: ReadonlySet<string>; readonly carte: string }
  | { readonly etat: "echec"; readonly motif: MotifPreparation; readonly carte?: string; readonly incertaine?: string };

export function echecPreparation(e: unknown): MotifPreparation {
  if (!(e instanceof ErreurGeoData)) return "panne";
  if (e.code === "delai") return "delai";
  if (e.statut === 422 && e.corps["motif"] === "budget") return "budget";
  if (e.code === "feuille_indisponible") return "feuille";
  if (e.statut === 409) return "conflit";
  return e.statut >= 400 && e.statut < 500 ? "indisponible" : "panne";
}
