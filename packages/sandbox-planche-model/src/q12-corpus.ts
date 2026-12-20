import { ANNOTATIONS_VIDES } from "./annotations.js";
import { poserBaie, PREFIXES_BAIE, type SaisieBaie } from "./baies.js";
import { poserDalle } from "./dalles.js";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, type Id, type Modele } from "./geometrie-libre.js";
import { longueurAxe, poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3, type Vec3 } from "./vecteur.js";

const provenance = {
  nativeId: "p118-demo-v819",
  sourceVersion: "8.19.0",
  unite: "m",
  statut: "reconstruit depuis le corpus versionné",
} as const;

type Brut = Readonly<Record<string, unknown>>;
type Famille = "mur" | "porte" | "fenetre" | "dalle";
type MotifRefus = "identifiant-absent" | "identifiant-double" | "champ-invalide" |
  "niveau-refuse" | "hote-absent" | "hote-contradictoire" | "hote-refuse" | "pose-refusee";

interface ContourCorpusQ12 {
  /** Localisateur dans les contours de la dalle. L'identifiant éventuel est celui lu dans le corpus. */
  readonly rang: number;
  readonly sourceId: string | null;
}

type ObjetAdmis = { readonly etat: "admis"; readonly sourceId: string; readonly id: Id; readonly occurrence: Id } & (
  | { readonly famille: "mur"; readonly referenceDeclaree: boolean }
  | { readonly famille: "porte" | "fenetre"; readonly hoteSourceId: string; readonly hoteId: Id;
    readonly pivotement: "non évalué" }
  | { readonly famille: "dalle"; readonly tremies: readonly ContourCorpusQ12[] }
);
type ObjetRefuse = {
  readonly etat: "refuse";
  readonly famille: Famille;
  readonly sourceId: string | null;
  readonly motif: MotifRefus;
  readonly detail?: string;
};
export type ObjetCorpusQ12 = ObjetAdmis | ObjetRefuse;

export interface NiveauCorpusQ12 {
  readonly sourceId: string;
  readonly id: Id | null;
  readonly nom: string | null;
  readonly motif?: string;
  readonly objets: readonly ObjetCorpusQ12[];
  readonly comptes: Readonly<Record<Famille, { readonly admis: number; readonly refuses: number }>>;
}

type ReconstructionCorpusQ12 =
  | { readonly ok: true; readonly provenance: typeof provenance; readonly modele: Modele; readonly niveaux: readonly NiveauCorpusQ12[] }
  | { readonly ok: false; readonly motif: "corpus-inconnu" | "niveaux-incoherents" | "famille-invalide" | "assemblage-refuse"; readonly detail?: string };

interface Candidat {
  readonly famille: Famille;
  readonly nature: string;
  readonly brut: Brut | null;
  readonly sourceId: string | null;
  readonly niveau: string;
}

const objet = (v: unknown): Brut | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Brut : null;
const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const positif = (v: unknown): v is number => nombre(v) && v > 0;
const texte = (v: unknown): string | null => typeof v === "string" && v.length > 0 && v.trim() === v ? v : null;
const point = (v: unknown, z: number): Vec3 | null =>
  Array.isArray(v) && v.length === 2 && nombre(v[0]) && nombre(v[1]) ? v3(v[0], v[1], z) : null;

function contour(v: unknown, z: number): Vec3[] | null {
  if (!Array.isArray(v) || v.length < 3) return null;
  const points = v.map(p => point(p, z));
  return points.every(p => p !== null) ? points : null;
}

function refuser(c: Candidat, motif: MotifRefus, detail?: string): ObjetRefuse {
  return { etat: "refuse", famille: c.famille, sourceId: c.sourceId, motif, ...(detail === undefined ? {} : { detail }) };
}

const groupes = [
  { cle: "walls", famille: "mur", nature: "wall" },
  { cle: "doors", famille: "porte", nature: "door" },
  { cle: "windows", famille: "fenetre", nature: "window" },
  { cle: "paths", famille: "dalle", nature: "path" },
] as const;
type FamilleSource = typeof groupes[number];

function candidats(niveau: string, plan: Brut, groupe: FamilleSource): Candidat[] {
  const lignes = (plan[groupe.cle] as unknown[]).map(objet);
  const lignesDuLot = groupe.famille === "dalle" ? lignes.filter(l => l?.["role"] === "floor-slab") : lignes;
  return lignesDuLot.map(brut => ({ famille: groupe.famille, nature: groupe.nature, brut, sourceId: texte(brut?.["id"]), niveau }));
}

interface ContexteNiveau {
  readonly id: Id;
  readonly altitude: number;
  readonly ids: ReadonlyMap<string, readonly Candidat[]>;
  readonly murs: Map<string, ObjetAdmis & { readonly famille: "mur" }>;
}

function poserMurDuCorpus(m: Modele, c: Candidat, b: Brut, id: string, n: ContexteNiveau): { modele: Modele; objet: ObjetCorpusQ12 } {
  const a = point(b["a"], n.altitude), fin = point(b["b"], n.altitude);
  const epaisseur = b["thickness"], hauteur = b["height"], reference = b["lineRef"];
  if (!a || !fin) return { modele: m, objet: refuser(c, "champ-invalide", "a/b") };
  if (!positif(epaisseur)) return { modele: m, objet: refuser(c, "champ-invalide", "thickness") };
  if (!positif(hauteur)) return { modele: m, objet: refuser(c, "champ-invalide", "height") };
  // Le corpus désigne le segment a–b comme axe, y compris sans lineRef, selon la convention documentée des lecteurs Atelier et Studio.
  if (reference !== undefined && reference !== "axe") return { modele: m, objet: refuser(c, "champ-invalide", "lineRef") };
  const r = poserMurs(m, [[a, fin]], { epaisseur, hauteur, reference: "axe" });
  if (!r.ok) return { modele: m, objet: refuser(c, "pose-refusee", r.erreur) };
  const mur = r.modele.annotations!.murs![r.ids[0]!]!;
  const modele = rattacherOccurrencesNiveau(r.modele, [mur.occurrence], n.id).modele;
  const objet: ObjetAdmis & { famille: "mur" } = {
    etat: "admis", famille: "mur", sourceId: id, id: mur.id, occurrence: mur.occurrence, referenceDeclaree: reference === "axe",
  };
  n.murs.set(id, objet);
  return { modele, objet };
}

function poserBaieDuCorpus(
  m: Modele, c: Candidat, b: Brut, id: string, famille: "porte" | "fenetre", n: ContexteNiveau,
): { modele: Modele; objet: ObjetCorpusQ12 } {
  const hoteSourceId = texte(b["hostWallId"]);
  if (!hoteSourceId) return { modele: m, objet: refuser(c, "hote-absent", "hostWallId") };
  const mur = n.murs.get(hoteSourceId);
  if (!mur) {
    const sources = n.ids.get(hoteSourceId) ?? [];
    if (sources.some(s => s.famille === "mur" && s.niveau === c.niveau)) return { modele: m, objet: refuser(c, "hote-refuse", hoteSourceId) };
    const motif = sources.length ? "hote-contradictoire" : "hote-absent";
    return { modele: m, objet: refuser(c, motif, hoteSourceId) };
  }
  const t = b["t"], largeur = b["width"], hauteur = b["height"], allege = b["sill"];
  if (!nombre(t) || t < 0 || t > 1) return { modele: m, objet: refuser(c, "champ-invalide", "t") };
  if (!positif(largeur)) return { modele: m, objet: refuser(c, "champ-invalide", "width") };
  if (!positif(hauteur)) return { modele: m, objet: refuser(c, "champ-invalide", "height") };
  if (!nombre(allege) || allege < 0) return { modele: m, objet: refuser(c, "champ-invalide", "sill") };
  const axe = longueurAxe(m.annotations!.murs![mur.id]!);
  const bord = t * axe - largeur / 2;
  // Comme le convertisseur Studio, ne corriger que le résidu d'un calcul en virgule flottante au bord de l'axe.
  const distance = bord < 0 && bord > -1e-9 * axe ? 0 : bord;
  // Champs de dessin requis par la baie native. Même représentation initiale que le relevé de fond.
  // Le perçage ne les lit pas. Aucun pivotement, vantail ou corps de menuiserie n'est attesté par le corpus.
  const representation: Pick<SaisieBaie, "vantaux" | "main" | "cote"> = {
    vantaux: famille === "porte" ? 1 : 2, main: "gauche", cote: "gauche",
  };
  const r = poserBaie(m, mur.id, { genre: famille, distance, largeur, hauteur, allege, ...representation });
  if (!r.ok) return { modele: m, objet: refuser(c, "pose-refusee", r.erreur) };
  return { modele: r.modele, objet: {
    etat: "admis", famille, sourceId: id, id: r.id, occurrence: r.modele.annotations!.murs![mur.id]!.occurrence,
    hoteId: mur.id, hoteSourceId, pivotement: "non évalué",
  } };
}

function poserDalleDuCorpus(m: Modele, c: Candidat, b: Brut, id: string, n: ContexteNiveau): { modele: Modele; objet: ObjetCorpusQ12 } {
  const exterieur = contour(b["points"], n.altitude);
  const epaisseur = b["height"], decalageBase = b["baseOffset"];
  if (!exterieur || b["closed"] !== true) return { modele: m, objet: refuser(c, "champ-invalide", "points/closed") };
  if (!positif(epaisseur) || b["cadSolid"] !== true) return { modele: m, objet: refuser(c, "champ-invalide", "height/cadSolid") };
  if (!nombre(decalageBase)) return { modele: m, objet: refuser(c, "champ-invalide", "baseOffset") };
  const trousSource = b["holes"];
  if (!Array.isArray(trousSource)) return { modele: m, objet: refuser(c, "champ-invalide", "holes") };
  const trous: Vec3[][] = [];
  const tremies: ContourCorpusQ12[] = [];
  for (const [rang, valeur] of trousSource.entries()) {
    const trou = objet(valeur);
    const polygone = contour(trou?.["poly"], n.altitude);
    if (!polygone || trou?.["kind"] !== "poly") return { modele: m, objet: refuser(c, "champ-invalide", `holes[${rang}].poly`) };
    trous.push(polygone);
    tremies.push({ rang, sourceId: texte(trou["id"]) });
  }
  // Le corpus extrude vers le haut à partir de baseOffset. La Planche pose le dessus et extrude vers le bas.
  const r = poserDalle(m, exterieur, trous, { epaisseur, decalage: decalageBase + epaisseur, usage: "plancher" }, m.annotations!.niveaux![n.id]!);
  if (!r.ok) return { modele: m, objet: refuser(c, "pose-refusee", r.erreur) };
  return { modele: r.modele, objet: {
    etat: "admis", famille: "dalle", sourceId: id, id: r.id, occurrence: r.modele.annotations!.dalles![r.id]!.occurrence, tremies,
  } };
}

function poserCandidat(m: Modele, c: Candidat, n: ContexteNiveau): { modele: Modele; objet: ObjetCorpusQ12 } {
  const { brut, sourceId } = c;
  if (!brut || !sourceId) return { modele: m, objet: refuser(c, "identifiant-absent") };
  if (n.ids.get(sourceId)!.length !== 1) return { modele: m, objet: refuser(c, "identifiant-double", sourceId) };
  if (brut["kind"] !== c.nature) return { modele: m, objet: refuser(c, "champ-invalide", "kind") };
  if (c.famille === "mur") return poserMurDuCorpus(m, c, brut, sourceId, n);
  if (c.famille === "dalle") return poserDalleDuCorpus(m, c, brut, sourceId, n);
  return poserBaieDuCorpus(m, c, brut, sourceId, c.famille, n);
}

function numeroterBaies(m: Modele, releve: readonly ObjetCorpusQ12[], compteurs: Record<"porte" | "fenetre", number>) {
  // Les poseurs ont numéroté dans chaque niveau isolé. Adopter la numérotation globale de la Planche au rassemblement.
  const nouveauxIds = new Map<Id, Id>();
  const murs = new Set<Id>();
  const objets = releve.map(o => {
    if (o.etat === "refuse" || (o.famille !== "porte" && o.famille !== "fenetre")) return o;
    const id = PREFIXES_BAIE[o.famille] + ++compteurs[o.famille];
    nouveauxIds.set(o.id, id);
    murs.add(o.hoteId);
    return { ...o, id };
  });
  const modele = murs.size ? modifierAnnotations(m, a => {
    for (const id of murs) {
      const mur = a.murs[id]!;
      a.murs[id] = { ...mur, baies: mur.baies!.map(baie => ({ ...baie, id: nouveauxIds.get(baie.id)! })) };
    }
  }).modele : m;
  return { modele, objets };
}

function rapportNiveau(n: Omit<NiveauCorpusQ12, "comptes">, modele: Modele): NiveauCorpusQ12 {
  const comptes = {
    mur: { admis: 0, refuses: 0 }, porte: { admis: 0, refuses: 0 },
    fenetre: { admis: 0, refuses: 0 }, dalle: { admis: 0, refuses: 0 },
  };
  const objets = n.objets.map(o => {
    if (o.etat === "refuse") {
      comptes[o.famille].refuses++;
      return o;
    }
    comptes[o.famille].admis++;
    // Les jonctions des murs et le perçage des baies régénèrent l'occurrence, pas l'identifiant de leur mur.
    const occurrence = o.famille === "dalle" ? o.occurrence :
      modele.annotations!.murs![o.famille === "mur" ? o.id : o.hoteId]!.occurrence;
    return { ...o, occurrence };
  });
  return { ...n, objets, comptes };
}

/**
 * Reconstruit des objets natifs sans consulter un projet. Le lecteur appelant vérifie d'abord les octets
 * de référence du corpus. Les nombres de ce corpus sont des mètres selon ses lecteurs Atelier et Studio.
 */
export function reconstruireCorpusQ12(valeur: unknown): ReconstructionCorpusQ12 {
  const source = objet(valeur);
  if (source?.["nativeId"] !== provenance.nativeId || source["sourceVersion"] !== provenance.sourceVersion ||
      source["exampleId"] !== "p118-exemple-complet") return { ok: false, motif: "corpus-inconnu" };
  const domaines = objet(source["domains"]);
  const registre = domaines?.["levels"];
  const plans = objet(objet(domaines?.["floorDesign"])?.["levels"]);
  if (!Array.isArray(registre) || !plans || !registre.length) return { ok: false, motif: "niveaux-incoherents" };

  const ids = new Map<string, Candidat[]>();
  const lus = new Set<string>();
  const niveauxSource = [];
  for (const valeur of registre) {
    const niveau = objet(valeur);
    const sourceId = texte(niveau?.["id"]);
    const plan = sourceId && Object.hasOwn(plans, sourceId) ? objet(plans[sourceId]) : null;
    if (!niveau || !sourceId || lus.has(sourceId) || plan?.["id"] !== sourceId) return { ok: false, motif: "niveaux-incoherents" };
    lus.add(sourceId);
    const manquante = groupes.find(g => !Array.isArray(plan[g.cle]));
    if (manquante) return { ok: false, motif: "famille-invalide", detail: `${sourceId}.${manquante.cle}` };
    const objets = groupes.flatMap(g => candidats(sourceId, plan, g));
    for (const c of objets) {
      if (!c.sourceId) continue;
      const precedents = ids.get(c.sourceId);
      if (precedents) precedents.push(c);
      else ids.set(c.sourceId, [c]);
    }
    niveauxSource.push({ sourceId, niveau, plan, objets });
  }
  if (lus.size !== Object.keys(plans).length) return { ok: false, motif: "niveaux-incoherents" };

  let modele = modeleVide();
  const niveaux: Omit<NiveauCorpusQ12, "comptes">[] = [];
  const numerotation = { porte: 0, fenetre: 0 };
  for (const { sourceId, niveau, plan, objets } of niveauxSource) {
    const nom = texte(niveau["name"]);
    const altitude = niveau["elevation"], hauteur = niveau["height"];
    if (!nom || !nombre(altitude) || !positif(hauteur) || plan["name"] !== nom || plan["elevation"] !== altitude || plan["height"] !== hauteur) {
      const motif = "nom/altitude/hauteur absents ou incohérents";
      niveaux.push({ sourceId, nom, id: null, motif, objets: objets.map(c => refuser(c, "niveau-refuse", motif)) });
      continue;
    }
    // Travailler sur la géométrie de cet étage uniquement. Les identifiants natifs restent alloués par le même compteur.
    const base: Modele = { ...modeleVide(), prochainId: modele.prochainId, annotations: {
      ...ANNOTATIONS_VIDES, ...(modele.annotations?.niveaux ? { niveaux: modele.annotations.niveaux } : {}),
    } };
    const r = ajouterNiveau(base, { nom, altitude, hauteur });
    if (!r.ok) {
      niveaux.push({ sourceId, nom, id: null, motif: r.erreur, objets: objets.map(c => refuser(c, "niveau-refuse", r.erreur)) });
      continue;
    }
    let modeleNiveau = r.modele;
    const contexte: ContexteNiveau = { id: r.id, altitude, ids, murs: new Map() };
    const releve: ObjetCorpusQ12[] = [];
    for (const c of objets) {
      const pose = poserCandidat(modeleNiveau, c, contexte);
      modeleNiveau = pose.modele;
      releve.push(pose.objet);
    }
    const numerote = numeroterBaies(modeleNiveau, releve, numerotation);
    const delta = differencePlanche(base, numerote.modele);
    const rassemble = delta && appliquerDeltaPlanche(modele, delta);
    if (!rassemble) return { ok: false, motif: "assemblage-refuse", detail: sourceId };
    modele = rassemble;
    niveaux.push({ sourceId, nom, id: r.id, objets: numerote.objets });
  }
  return { ok: true, provenance, modele, niveaux: niveaux.map(n => rapportNiveau(n, modele)) };
}
