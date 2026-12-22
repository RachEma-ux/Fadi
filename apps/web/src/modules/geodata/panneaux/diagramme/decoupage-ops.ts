import { definitionDecoupage, lireDroits, motifsPlan, spatialDecoupage, verifierUsage, type Composition, type CoucheComposee,
  type DecoupageRendu, type DefinitionDiagramme, type EntreeDecoupage, type MotifGabaritPlan } from "@parcours/geodata-model";
import { ErreurGeoData, type CarteRecue, type CoucheRecue, type ZoneRecue } from "../../client";
import { sourcesDiagramme, type Etat } from "../../etat/revisions-diagramme";

/** B8 : découper les couches d'un diagramme à sa zone. Règles pures : ce qui empêche le calcul, ce qu'il a gardé. */
export type CarteOrigine = Pick<CarteRecue, "id" | "revision" | "composition">;
type ZoneDecoupee = Pick<ZoneRecue, "id" | "revision" | "geometrieReparee" | "provenanceDetail">;
type CoucheLue = Pick<CoucheRecue, "typeGeometrie" | "nombreObjets"> & {
  version: Pick<CoucheRecue["version"], "id" | "empreinte" | "droits" | "crsSource" | "qualification"> };
export type VerdictGabarit = { readonly ok: true } | { readonly ok: false; readonly motif: MotifGabaritPlan };

/** Motif qui empêche de découper ; `couche` désigne la couche en cause quand il n'y en a qu'une. */
export type Empechement = { readonly motif: string; readonly couche?: CoucheComposee };
export type Preparation = { readonly ok: true; readonly entree: EntreeDecoupage } | ({ readonly ok: false } & Empechement);

export const SANS_SURFACE = "Aucune couche de surfaces : ce découpage ne peut pas être gardé dans un diagramme.";

/** Flèche admise d'une zone circulaire, lue dans sa provenance ; 0 pour un contour. */
export function toleranceZone(detail: string | null | undefined): number {
  const prefixe = "gde-cercle/1:";
  if (!detail?.startsWith(prefixe)) return 0;
  try {
    const { toleranceM } = JSON.parse(detail.slice(prefixe.length)) as { toleranceM?: unknown };
    return typeof toleranceM === "number" && toleranceM > 0 ? toleranceM : 0;
  } catch { return 0; }
}

function motifCouche(k: CoucheComposee, c: CoucheLue): string | null {
  if (k.filtre) return "Retirez le filtre de cette couche : le découpage porte sur tous ses objets.";
  if (c.typeGeometrie === "raster") return "Couche image : seules les couches d'objets se découpent.";
  if (c.nombreObjets === 0) return "Cette couche ne contient aucun objet.";
  if (c.version.qualification?.etat !== "qualifiee") return "La source de cette couche n'est pas qualifiée.";
  if (!spatialDecoupage(c.version.crsSource)) return "Le système de coordonnées de cette couche n'est pas pris en charge.";
  const droits = lireDroits(c.version.droits);
  for (const usage of ["consultation", "calcul", "stockage", "telechargement"] as const) {
    const verdict = verifierUsage(droits, usage);
    if (!verdict.ok) return verdict.motif;
  }
  return null;
}

/** Tout ce que la page sait déjà est dit avant l'appel ; le serveur garde le dernier mot. */
export function preparerDecoupage({ zone, carte, origine, couches, gabarit }: {
  zone: ZoneDecoupee; carte: Composition; origine: CarteOrigine | undefined;
  couches: ReadonlyMap<string, CoucheLue>; gabarit: VerdictGabarit;
}): Preparation {
  const non = (motif: string, couche?: CoucheComposee): Preparation => ({ ok: false, motif, ...(couche ? { couche } : {}) });
  if (!origine) return non("Le découpage part d'une carte enregistrée : enregistrez la carte, puis ouvrez le diagramme depuis Études.");
  if (sourcesDiagramme(origine.composition) !== sourcesDiagramme(carte)) {
    return non("Les couches du diagramme diffèrent de la carte enregistrée. Enregistrez la carte, puis recommencez.");
  }
  if (zone.geometrieReparee) return non("Le contour de cette zone a été réparé à l'enregistrement : dessinez une nouvelle zone pour découper.");
  if (carte.couches.length < 2) return non("Le découpage demande au moins deux couches sur la carte.");
  const sources: EntreeDecoupage["sources"][number][] = [];
  for (const k of carte.couches) {
    if (!k.visible) return non("Affichez cette couche, ou retirez-la de la carte : toutes les couches sont découpées.", k);
    const c = couches.get(k.coucheId);
    if (!c) return non("Cette couche n'est pas lisible.", k);
    const motif = motifCouche(k, c);
    if (motif) return non(motif, k);
    sources.push({ coucheId: k.coucheId, versionId: k.versionId, empreinte: c.version.empreinte, crs: c.version.crsSource });
  }
  if (![...couches.values()].some(c => c.typeGeometrie === "polygone" || c.typeGeometrie === "mixte")) return non(SANS_SURFACE);
  if (!gabarit.ok) return non(motifsPlan[gabarit.motif]);
  return { ok: true, entree: { zone: { id: zone.id, revision: zone.revision }, origine: { id: origine.id, revision: origine.revision },
    carte: origine.composition, masque: null, sources, toleranceM: toleranceZone(zone.provenanceDetail) } };
}

const REFUS: Readonly<Record<string, string>> = {
  indisponible: "La carte, la zone ou une couche n'est plus disponible pour ce découpage. Rouvrez la carte, puis recommencez.",
  crs: "Le système de coordonnées d'une couche n'est pas pris en charge.",
  couche_vide: "Une des couches ne contient aucun objet.",
  geometrie: "Découpage refusé : contour non valide, zone de plus de 2 degrés, ou objet qui dépasse la zone de plus de 5 degrés.",
  budget: "Trop d'objets ou de détails dans cette zone. Choisissez une zone plus petite ou moins de couches.",
  delai: "Le calcul a dépassé le délai permis. Choisissez une zone plus petite ou moins de couches.",
};
export function motifRefus(e: unknown): string {
  if (e instanceof ErreurGeoData) {
    if (e.statut === 0) return "Réseau indisponible. Le diagramme n'a pas changé.";
    const motif = Object.hasOwn(REFUS, e.code) ? REFUS[e.code] : undefined;
    if (motif) return motif;
  }
  return "Le découpage n'a pas abouti. Le diagramme n'a pas changé.";
}

export interface BilanCouche {
  readonly coucheId: string;
  /** Objets présents dans la zone, entiers ou en partie. */
  readonly gardes: number;
  /** Parmi eux, ceux dont seule la partie intérieure est gardée. */
  readonly coupes: number;
  /** Objets qui touchent seulement le bord : aucune partie d'eux n'est dans la zone. */
  readonly contacts: number;
}
/** Compte par couche, dans l'ordre demandé, et ce qui empêche de garder le résultat dans le diagramme. */
export function bilanDecoupage(rendu: DecoupageRendu, ordre: readonly string[]): { couches: BilanCouche[]; empeche: string | null } {
  const couches = ordre.map(coucheId => {
    const objets = rendu.resultat.objets.filter(o => o.coucheId === coucheId);
    const contacts = objets.filter(o => o.contact).length;
    return { coucheId, gardes: objets.length - contacts, coupes: rendu.coupes[coucheId] ?? 0, contacts };
  });
  const empeche = couches.every(c => !c.gardes) ? "Zone vide : aucun objet de ces couches ne s'y trouve."
    : couches.some(c => !c.gardes) ? "Une couche n'a aucun objet dans la zone : retirez-la de la carte, enregistrez la carte, puis recommencez."
    : rendu.resultat.aireCouverteM2 === null ? SANS_SURFACE : null;
  return { couches, empeche };
}

/** Le diagramme découpé, en gabarit « Superposition » : seul gabarit dont le serveur garde un découpage. */
export function appliquerDecoupage(etat: Etat, definition: DefinitionDiagramme): Etat {
  const { preuveInvalidee: _motif, ...base } = etat;
  return { ...base, definition, feuille: { gabarit: "superposition", version: "1", terrain: null,
    orientation: etat.feuille?.orientation ?? "paysage", legende: etat.feuille?.legende ?? "droite" } };
}
export const definitionGardee = (entree: EntreeDecoupage, rendu: DecoupageRendu) => definitionDecoupage(entree, rendu.reference);

const pluriel = (n: number, un: string, plusieurs: string) => n > 1 ? plusieurs : un;
/** Phrases d'une couche, déjà accordées. */
export function phrasesBilan(b: BilanCouche, total: number | undefined, nombre: (n: number) => string): string[] {
  const phrases = [b.gardes === 0 ? "Aucun objet dans la zone"
    : total === undefined ? pluriel(b.gardes, "1 objet dans la zone", `${nombre(b.gardes)} objets dans la zone`)
    : pluriel(b.gardes, `1 objet dans la zone, sur ${nombre(total)} dans la couche`, `${nombre(b.gardes)} objets dans la zone, sur ${nombre(total)} dans la couche`)];
  if (b.coupes) phrases.push(pluriel(b.coupes, "1 objet coupé : seule sa partie dans la zone est gardée",
    `${nombre(b.coupes)} objets coupés : seule leur partie dans la zone est gardée`));
  else if (b.gardes) phrases.push("Aucun objet coupé");
  if (b.contacts) phrases.push(pluriel(b.contacts, "1 objet touche seulement le bord de la zone",
    `${nombre(b.contacts)} objets touchent seulement le bord de la zone`));
  return phrases;
}
