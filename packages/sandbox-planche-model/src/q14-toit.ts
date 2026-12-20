/**
 * Q14 · Toit dans la Planche (série LOD-0), étape a : admission des toits IFC. Pur : ni DOM, ni React, ni réseau.
 *
 * Chaque `IfcRoof` du fichier est lu pour ce qu'il prouve, rien de plus :
 * - identité : GlobalId du toit, identifiant métier lu dans le jeu `Fadi_Identite` (export Atelier) ou `Fadi_Toiture`
 *   (export Planche), propriété « Identifiant » ;
 * - composition : soit décomposée (`IfcRelAggregates` du toit vers des `IfcSlab`, relation et pans gardés par GlobalId),
 *   soit directe (le toit porte son propre corps) ; l'appariement suit les relations IFC, jamais une position ni un nom ;
 * - niveau : l'étage qui contient le toit (`IfcRelContainedInSpatialStructure`) ;
 * - type, pente et épaisseur de couverture : seulement s'ils sont déclarés dans `Fadi_Toiture`. Un corps extrudé ne prouve
 *   ni une pente ni une épaisseur de couverture : la valeur reste « non évaluée ».
 *
 * Promotion en toiture native : refusée avec un motif quand le corps est un anneau (profil avec vide : une toiture native
 * n'a pas de vide) ou quand l'épaisseur n'est pas déclarée. Rien n'est complété, aucun pan n'est inventé.
 */
import { enumDe, ErreurStep, lireStep, nombreDe, refDe, refsDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";
import { TYPES_TOITURE, type TypeToiture } from "./toitures.js";

export const NON_EVALUE_Q14 = "non évaluée" as const;
export type NonEvalueQ14 = typeof NON_EVALUE_Q14;

export type MotifRefusToitQ14 =
  | "relation-absente"
  | "pan-non-dalle"
  | "identifiant-absent"
  | "identifiant-double"
  | "globalid-double"
  | "niveau-absent"
  | "niveau-multiple";

export type MotifPromotionQ14 = "anneau-non-representable" | "epaisseur-non-prouvee";

export interface NiveauToitQ14 {
  readonly globalId: string;
  readonly nom: string | null;
  readonly altitude: number | null;
}

export interface PanToitQ14 {
  readonly globalId: string;
  readonly nom: string | null;
  /** Le corps du pan est un anneau (profil extrudé avec vide). */
  readonly anneau: boolean;
}

export interface ToitAdmisQ14 {
  readonly etat: "admis";
  readonly idMetier: string;
  readonly globalId: string;
  readonly nom: string | null;
  /** `PredefinedType` de l'IfcRoof (FLAT_ROOF, SHED_ROOF…), tel qu'écrit ; `null` s'il manque. */
  readonly typeIfc: string | null;
  readonly composition: { readonly forme: "decomposee"; readonly relation: string; readonly pans: readonly PanToitQ14[] } | { readonly forme: "directe"; readonly anneau: boolean };
  readonly niveau: NiveauToitQ14;
  /** Occurrence Planche déclarée dans `Fadi_Toiture` (export Planche), sinon `null`. */
  readonly occurrence: string | null;
  readonly type: TypeToiture | NonEvalueQ14;
  /** Degrés ; `null` = toiture plate déclarée. */
  readonly pente: number | null | NonEvalueQ14;
  readonly epaisseur: number | NonEvalueQ14;
  readonly promotion: { readonly etat: "refusee"; readonly motif: MotifPromotionQ14 } | { readonly etat: "possible" };
}

export interface ToitRefuseQ14 {
  readonly etat: "refuse";
  readonly globalId: string | null;
  readonly idMetier: string | null;
  readonly motif: MotifRefusToitQ14;
}

export type ToitQ14 = ToitAdmisQ14 | ToitRefuseQ14;

export type AdmissionToitsQ14 = { readonly ok: true; readonly toits: readonly ToitQ14[] } | { readonly ok: false; readonly erreur: string };

/** Jeu de propriétés déclaré par la Planche sur ses toitures (lu par l'admission, écrit par l'export). */
export const JEU_TOITURE_Q14 = "Fadi_Toiture";
const JEUX_IDENTITE = new Set(["Fadi_Identite", JEU_TOITURE_Q14]);

type Valeur = string | number | null;

/** Propriétés simples (nom → valeur) des jeux `Fadi_*` d'un produit, par nom de jeu. */
function jeuxDe(entites: ReadonlyMap<number, EntiteIfcStep>, definitions: ReadonlyMap<number, number[]>, produit: number): Map<string, Map<string, Valeur>> {
  const out = new Map<string, Map<string, Valeur>>();
  for (const j of definitions.get(produit) ?? []) {
    const jeu = entites.get(j);
    if (!jeu || jeu.type !== "IFCPROPERTYSET") continue;
    const nom = texteDe(jeu.args[2]);
    if (nom === null) continue;
    const proprietes = out.get(nom) ?? new Map<string, Valeur>();
    for (const r of refsDe(jeu.args[4])) {
      const p = entites.get(r);
      if (!p || p.type !== "IFCPROPERTYSINGLEVALUE") continue;
      const cle = texteDe(p.args[0]);
      if (cle === null) continue;
      const v = p.args[2];
      proprietes.set(cle, nombreDe(v) ?? texteDe(v));
    }
    out.set(nom, proprietes);
  }
  return out;
}

/** Le corps d'un produit est-il un profil extrudé avec vide (anneau) ? */
function corpsAnneau(entites: ReadonlyMap<number, EntiteIfcStep>, produit: EntiteIfcStep): boolean {
  const forme = entites.get(refDe(produit.args[6]) ?? -1);
  if (!forme) return false;
  for (const rep of refsDe(forme.args[2])) {
    for (const item of refsDe(entites.get(rep)?.args[3])) {
      const solide = entites.get(item);
      if (solide?.type !== "IFCEXTRUDEDAREASOLID") continue;
      if (entites.get(refDe(solide.args[0]) ?? -1)?.type === "IFCARBITRARYPROFILEDEFWITHVOIDS") return true;
    }
  }
  return false;
}

const aUnCorps = (produit: EntiteIfcStep) => refDe(produit.args[6]) !== null;
const texte = texteDe;

/** Admet les toits d'un fichier IFC (texte STEP). Un fichier illisible est refusé en entier, jamais à moitié lu. */
export function admettreToitsQ14(contenu: string): AdmissionToitsQ14 {
  let entites: ReadonlyMap<number, EntiteIfcStep>;
  try {
    entites = lireStep(contenu).entites;
  } catch (e) {
    return { ok: false, erreur: e instanceof ErreurStep ? e.message : "fichier illisible" };
  }
  const tous = [...entites.values()];
  // GlobalId vus plus d'une fois parmi les objets enracinés (premier argument texte d'une entité IfcRoot).
  const compteGid = new Map<string, number>();
  for (const x of tous) {
    const g = typeof x.args[0] === "object" && x.args[0] !== null && "texte" in x.args[0] ? x.args[0].texte : null;
    if (g !== null && /^[0-9A-Za-z_$]{22}$/.test(g)) compteGid.set(g, (compteGid.get(g) ?? 0) + 1);
  }
  const agregats = new Map<number, EntiteIfcStep[]>();
  const contenants = new Map<number, number[]>();
  const definitions = new Map<number, number[]>();
  for (const x of tous) {
    if (x.type === "IFCRELAGGREGATES") {
      const parent = refDe(x.args[4]);
      if (parent !== null) agregats.set(parent, [...(agregats.get(parent) ?? []), x]);
    } else if (x.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      const s = refDe(x.args[5]);
      if (s !== null) for (const p of refsDe(x.args[4])) contenants.set(p, [...(contenants.get(p) ?? []), s]);
    } else if (x.type === "IFCRELDEFINESBYPROPERTIES") {
      const j = refDe(x.args[5]);
      if (j !== null) for (const p of refsDe(x.args[4])) definitions.set(p, [...(definitions.get(p) ?? []), j]);
    }
  }
  const brut: (ToitAdmisQ14 | ToitRefuseQ14)[] = [];
  for (const toit of tous.filter((x) => x.type === "IFCROOF")) {
    const globalId = texte(toit.args[0]);
    const jeux = jeuxDe(entites, definitions, toit.id);
    // Fadi_Identite et le jeu toiture peuvent porter tous deux « Identifiant » : deux valeurs distinctes = refus, jamais la première en silence.
    const identites = [...new Set([...jeux].filter(([nom]) => JEUX_IDENTITE.has(nom)).map(([, p]) => p.get("Identifiant")).filter((v): v is string => typeof v === "string" && v.length > 0))];
    const idMetier = identites[0] ?? null;
    const refus = (motif: MotifRefusToitQ14): ToitRefuseQ14 => ({ etat: "refuse", globalId, idMetier, motif });
    if (globalId === null || idMetier === null) { brut.push(refus("identifiant-absent")); continue; }
    if (identites.length > 1) { brut.push(refus("identifiant-double")); continue; }
    // Composition : relation d'agrégation attestée, ou corps propre.
    const rels = agregats.get(toit.id) ?? [];
    let composition: ToitAdmisQ14["composition"];
    if (rels.length > 0) {
      const enfants = rels.flatMap((r) => refsDe(r.args[5]));
      const relation = texte(rels[0]!.args[0]);
      if (rels.length > 1 || relation === null || enfants.length === 0) { brut.push(refus("relation-absente")); continue; }
      const pans = enfants.map((k) => entites.get(k));
      if (pans.some((p) => p?.type !== "IFCSLAB")) { brut.push(refus("pan-non-dalle")); continue; }
      composition = { forme: "decomposee", relation, pans: pans.map((p) => ({ globalId: texte(p!.args[0]) ?? "", nom: texte(p!.args[2]), anneau: corpsAnneau(entites, p!) })) };
      if (composition.pans.some((p) => p.globalId === "")) { brut.push(refus("identifiant-absent")); continue; }
    } else if (aUnCorps(toit)) {
      composition = { forme: "directe", anneau: corpsAnneau(entites, toit) };
    } else {
      brut.push(refus("relation-absente"));
      continue;
    }
    const gids = [globalId, ...(composition.forme === "decomposee" ? [composition.relation, ...composition.pans.map((p) => p.globalId)] : [])];
    if (gids.some((g) => (compteGid.get(g) ?? 0) > 1)) { brut.push(refus("globalid-double")); continue; }
    // Niveau : un seul étage contenant le toit.
    const etages = [...new Set(contenants.get(toit.id) ?? [])].map((s) => entites.get(s)).filter((s) => s?.type === "IFCBUILDINGSTOREY");
    if (etages.length === 0) { brut.push(refus("niveau-absent")); continue; }
    if (etages.length > 1) { brut.push(refus("niveau-multiple")); continue; }
    const etage = etages[0]!;
    const niveau: NiveauToitQ14 = { globalId: texte(etage.args[0]) ?? "", nom: texte(etage.args[2]), altitude: nombreDe(etage.args[9]) };
    // Valeurs déclarées par la Planche, sinon non évaluées.
    const declare = jeux.get(JEU_TOITURE_Q14);
    const typeLu = declare?.get("Type");
    const type: TypeToiture | NonEvalueQ14 = (TYPES_TOITURE as readonly unknown[]).includes(typeLu) ? (typeLu as TypeToiture) : NON_EVALUE_Q14;
    const penteLue = declare?.get("PenteDegres");
    const pente: number | null | NonEvalueQ14 = type === "plate" ? null : typeof penteLue === "number" && penteLue > 0 && penteLue < 89 ? penteLue : NON_EVALUE_Q14;
    const epLue = declare?.get("Epaisseur");
    const epaisseur: number | NonEvalueQ14 = typeof epLue === "number" && Number.isFinite(epLue) && epLue > 0 ? epLue : NON_EVALUE_Q14;
    const occLue = declare?.get("Occurrence");
    const anneau = composition.forme === "decomposee" ? composition.pans.some((p) => p.anneau) : composition.anneau;
    const promotion: ToitAdmisQ14["promotion"] = anneau
      ? { etat: "refusee", motif: "anneau-non-representable" }
      : epaisseur === NON_EVALUE_Q14 || type === NON_EVALUE_Q14 || pente === NON_EVALUE_Q14
        ? { etat: "refusee", motif: "epaisseur-non-prouvee" }
        : { etat: "possible" };
    brut.push({
      etat: "admis", idMetier, globalId, nom: texte(toit.args[2]), typeIfc: enumDe(toit.args[8]), composition, niveau,
      occurrence: typeof occLue === "string" ? occLue : null, type, pente, epaisseur, promotion,
    });
  }
  // Un identifiant métier porté par deux toits ne désigne personne : les deux sont refusés.
  const parId = new Map<string, number>();
  for (const t of brut) if (t.idMetier !== null) parId.set(t.idMetier, (parId.get(t.idMetier) ?? 0) + 1);
  const toits = brut.map((t): ToitQ14 => (t.idMetier !== null && (parId.get(t.idMetier) ?? 0) > 1 ? { etat: "refuse", globalId: t.globalId, idMetier: t.idMetier, motif: "identifiant-double" } : t));
  return { ok: true, toits };
}
