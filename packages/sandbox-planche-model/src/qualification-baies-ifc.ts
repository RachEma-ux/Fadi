import { candidatGlobalIdStep, enumDe, lireStep, refDe, refsDe, texteDe, type EntiteIfcStep, type FichierStep } from "./ifc-step.js";
import type { Modele } from "./geometrie-libre.js";

/** Identités STEP conservées par valeur. Aucun numéro de ligne ne traverse un export. */
export interface LienBaieIfc {
  readonly ouverture: string;
  readonly remplissage: string;
  readonly percement: string;
  readonly mur: string;
}
export interface BaieLueIfc {
  readonly globalId: string;
  readonly classe: "IfcDoor" | "IfcWindow";
  readonly niveau: string | null;
  readonly altitude: number | null;
  readonly largeur: number | null;
  readonly hauteur: number | null;
  readonly lien: LienBaieIfc | null;
  readonly motif: string | null;
}

const guid = (v: unknown): v is string => typeof v === "string" && /^[0-3][0-9A-Za-z_$]{21}$/.test(v);
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Seules les unités SI explicitement rattachées au projet font foi. */
function echelleDeclaree(entites: EntiteIfcStep[], f: FichierStep): number | null {
  const projets = entites.filter(e => e.type === "IFCPROJECT");
  if (projets.length !== 1) return null;
  const unite = f.entites.get(refDe(projets[0]?.args[8]) ?? -1);
  if (unite?.type !== "IFCUNITASSIGNMENT") return null;
  const longueurs = refsDe(unite.args[0]).map(i => f.entites.get(i)).filter(u => enumDe(u?.args[1]) === "LENGTHUNIT");
  const u = longueurs[0];
  if (longueurs.length !== 1 || u?.type !== "IFCSIUNIT" || enumDe(u.args[3]) !== "METRE") return null;
  if (u.args[2] === null) return 1;
  return new Map([["MILLI", 0.001], ["CENTI", 0.01], ["DECI", 0.1]]).get(enumDe(u.args[2]) ?? "") ?? null;
}

export function releverBaiesIfc(f: FichierStep): Map<number, BaieLueIfc> {
  const resultat = new Map<number, BaieLueIfc>();
  const entites = [...f.entites.values()];
  const baies = entites.filter(e => e.type === "IFCDOOR" || e.type === "IFCWINDOW");
  if (!baies.length) return resultat;
  const facteur = echelleDeclaree(entites, f);
  const gids = new Set<string>();
  const doubles = new Set(f.ambiguites?.globalIds);
  const niveaux = new Map<number, EntiteIfcStep>();
  const remplissages = new Map<number, EntiteIfcStep>();
  const ouvertures = new Map<number, EntiteIfcStep>();
  const percements = new Map<number, EntiteIfcStep>();
  const ambigus = new Set<number>();
  function indexer(index: Map<number, EntiteIfcStep>, id: number | null, r: EntiteIfcStep) {
    if (id === null) return;
    if (index.has(id)) ambigus.add(id);
    index.set(id, r);
  }
  for (const e of entites) {
    const g = candidatGlobalIdStep(e);
    if (g && gids.has(g)) doubles.add(g);
    if (g) gids.add(g);
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      for (const id of refsDe(e.args[4])) indexer(niveaux, id, e);
    } else if (e.type === "IFCRELFILLSELEMENT") {
      indexer(remplissages, refDe(e.args[5]), e);
      indexer(ouvertures, refDe(e.args[4]), e);
    } else if (e.type === "IFCRELVOIDSELEMENT") indexer(percements, refDe(e.args[5]), e);
  }
  const cible = (r: EntiteIfcStep | undefined, i: number) => f.entites.get(refDe(r?.args[i]) ?? -1);
  const identite = (e?: EntiteIfcStep) => {
    const g = texteDe(e?.args[0]);
    return guid(g) && !doubles.has(g) ? g : null;
  };
  const mesure = (x: unknown) => facteur && positive(x) && positive(x * facteur) ? x * facteur : null;
  for (const b of baies) {
    const r = remplissages.get(b.id);
    const o = cible(r, 4);
    const v = o && percements.get(o.id);
    const m = cible(v, 4);
    const n = cible(niveaux.get(b.id), 5);
    const z = n?.args[9];
    const altitude = facteur && typeof z === "number" && Number.isFinite(z * facteur) ? z * facteur : null;
    const niveau = n?.type === "IFCBUILDINGSTOREY" ? identite(n) : null;
    const ouverture = identite(o), remplissage = identite(r), percement = identite(v), mur = identite(m);
    let motif: string | null = null;
    if (f.definitionsRepetees?.size || [b, o, m].some(e => e && ambigus.has(e.id))) motif = "lien-ambigu";
    else if (!identite(b)) motif = "identite-baie-invalide";
    else if (!remplissage || !ouverture || o?.type !== "IFCOPENINGELEMENT") motif = "ouverture-non-attestee";
    else if (!percement || !mur || !m || !["IFCWALL", "IFCWALLSTANDARDCASE"].includes(m.type)) motif = "mur-non-atteste";
    else if (!niveau || altitude === null || cible(niveaux.get(m.id), 5) !== n) motif = "niveau-non-concordant";
    resultat.set(b.id, {
      globalId: texteDe(b.args[0]) ?? "", classe: b.type === "IFCDOOR" ? "IfcDoor" : "IfcWindow",
      niveau, altitude, hauteur: mesure(b.args[8]), largeur: mesure(b.args[9]), motif,
      lien: !motif && ouverture && remplissage && percement && mur ? { ouverture, remplissage, percement, mur } : null,
    });
  }
  return resultat;
}

/** Comparaison indépendante du fichier réémis avec le relevé source. */
export function qualifierBaiesIfc(contenu: string, attendues: readonly BaieLueIfc[]) {
  const lues = [...releverBaiesIfc(lireStep(contenu)).values()];
  const ids = new Set<string>();
  const doubles = new Set<string>();
  for (const b of attendues) {
    if (ids.has(b.globalId)) doubles.add(b.globalId);
    ids.add(b.globalId);
  }
  const parId = new Map<string, BaieLueIfc>();
  const surplus: BaieLueIfc[] = [];
  for (const b of lues) {
    if (parId.has(b.globalId)) doubles.add(b.globalId);
    if (!ids.has(b.globalId) || parId.has(b.globalId)) surplus.push(b);
    parId.set(b.globalId, b);
  }
  const lignes = attendues.map(source => {
    const b = parId.get(source.globalId);
    const a = source.lien, l = b?.lien;
    let motif = source.motif;
    if (!b) motif = "baie-absente";
    else if (doubles.has(source.globalId)) motif = "baie-dupliquee";
    else if (b.motif) motif = b.motif;
    else if (source.classe !== b.classe) motif = "classe-discordante";
    else if (!a || !l || a.mur !== l.mur || a.ouverture !== l.ouverture || a.remplissage !== l.remplissage
      || a.percement !== l.percement) motif = "hote-discordant";
    else if (b.altitude !== source.altitude || b.niveau !== source.niveau) motif = "niveau-discordant";
    return { globalId: source.globalId, classe: source.classe, motif,
      largeur: !motif && b?.largeur === source.largeur ? source.largeur : null,
      hauteur: !motif && b?.hauteur === source.hauteur ? source.hauteur : null };
  });
  return { lignes, surplus };
}

/** Un hôte doit être unique, encore présent et à l’étage de la baie. */
export function baiesAReemettre(m: Modele, classes: (id: string) => { classe: string }) {
  const resultat = new Map<string, { baie: BaieLueIfc; hote: string }>();
  const occurrences = Object.values(m.racine.occurrences);
  const ids = new Map<string, string>();
  const doubles = new Set<string>();
  const relations = new Set<string>();
  for (const o of occurrences) {
    const lien = o.ifc?.baie?.lien;
    if (lien) for (const id of [lien.ouverture, lien.remplissage, lien.percement]) {
      if (relations.has(id)) doubles.add(id);
      relations.add(id);
    }
    if (!o.ifc) continue;
    const g = o.ifc.globalId;
    if (ids.has(g)) doubles.add(g);
    ids.set(g, o.id);
  }
  for (const o of occurrences) {
    const b = o.ifc?.baie;
    if (!b?.lien || b.motif !== null || !guid(b.globalId) || b.globalId !== o.ifc?.globalId || classes(o.id).classe !== b.classe
      || !["IfcDoor", "IfcWindow"].includes(b.classe) || doubles.has(b.globalId)) continue;
    const { mur, ouverture, remplissage, percement } = b.lien;
    const hote = ids.get(mur);
    if (!hote || doubles.has(mur) || classes(hote).classe !== "IfcWall" || !o.niveau
      || m.racine.occurrences[hote]?.niveau !== o.niveau || m.annotations?.niveaux?.[o.niveau]?.altitude !== b.altitude) continue;
    const liens = [ouverture, remplissage, percement];
    if (new Set(liens).size !== 3 || liens.some(g => !guid(g) || ids.has(g) || doubles.has(g))) continue;
    resultat.set(o.id, { baie: b, hote });
  }
  return resultat;
}
