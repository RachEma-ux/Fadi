/** Raccord à la scène native. Une commande produit un modèle complet, sans écriture intermédiaire. */
import { poserFacadesNatives, type ParametresFacadesNatives } from "./facades-caisson-natif.js";
import { definirDynamique } from "./composants-dynamiques.js";
import { ajouterSegments, appliquer, contexte, definirDonneesDefinition, effacerEntites, grouperVide, inverserMatrice, remplacerContenuDefinition, remplacerFaces, transformer, type FaceExplicite, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { analyserBoite, poserPanneau } from "./panneaux-bois.js";
import { add, cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";
import { planCaisson, type CotesCaisson, type PanneauCaisson, type ReservationCaisson } from "./caissons-bois.js";

export interface RepereCaisson {
  readonly origine: Vec3;
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
}
export interface MatiereCaisson {
  readonly id: Id;
  readonly catalogueId?: string;
  readonly reference: string;
  readonly source: string;
  readonly version: number;
}
export type PoseCaisson =
  | { readonly ok: true; readonly modele: Modele; readonly occurrence: Id; readonly definition: Id }
  | { readonly ok: false; readonly motif: "cotes" | "fond" | "repartition" | "assise" | "amenagement" | "repere" | "matiere" | "selection" | "assemblage" | "percages"; readonly colonne?: number };

const NOMS: Readonly<Record<PanneauCaisson["role"], string>> = {
  "joue-gauche": "Joue gauche", "joue-droite": "Joue droite", bas: "Dessous", haut: "Dessus", fond: "Fond", etagere: "Étagère", separation: "Séparation", socle: "Socle", pied: "Pied",
  "facade-tiroir": "Façade de tiroir", "cote-tiroir": "Côté de tiroir", "arriere-tiroir": "Arrière de tiroir", "fond-tiroir": "Fond de tiroir",
};
/** Format des groupes de réservation (Skrine, M2) : quincaillerie non évaluée, comptée à part du débit. */
export const FORMAT_RESERVATION_BOIS = "reservation-bois/1";
const NOMS_RESERVATION: Readonly<Record<ReservationCaisson["genre"], string>> = {
  tringle: "Réservation : tringle (non évaluée)", coulisses: "Réservation : coulisses (non évaluées)",
};
/** Arêtes d'une boîte, sans face : une réservation se voit sans masquer les pièces. */
function aretesBoite(o: readonly [number, number, number], c: readonly [number, number, number]): [Vec3, Vec3][] {
  const P = (i: number, j: number, k: number) => v3(o[0] + i * c[0], o[1] + j * c[1], o[2] + k * c[2]);
  const r: [Vec3, Vec3][] = [];
  for (const a of [0, 1]) for (const b of [0, 1]) {
    r.push([P(0, a, b), P(1, a, b)], [P(a, 0, b), P(a, 1, b)], [P(a, b, 0), P(a, b, 1)]);
  }
  return r;
}
const AXES = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)] as const;
const QUALIFIE = (x: string, max: number): boolean => x.trim().length > 0 && x.length <= max && !/[\u0000-\u001f\u007f]/.test(x);

function matiereConnue(m: Modele, x: MatiereCaisson): boolean {
  return !!m.annotations?.materiaux[x.id] && QUALIFIE(x.reference, 64) && QUALIFIE(x.source, 500) && Number.isSafeInteger(x.version) && x.version >= 1;
}
function direct(r: RepereCaisson): boolean {
  const V = [r.x, r.y, r.z];
  return [r.origine, ...V].every(p => [p.x, p.y, p.z].every(Number.isFinite))
    && V.every(v => Math.abs(len(v) - 1) <= 1e-7) && Math.abs(dot(r.x, r.y)) <= 1e-7
    && len(add(cross(r.x, r.y), scale(r.z, -1))) <= 1e-7;
}
function matrice(r: RepereCaisson): Matrice4 {
  return [r.x.x, r.y.x, r.z.x, r.origine.x, r.x.y, r.y.y, r.z.y, r.origine.y, r.x.z, r.y.z, r.z.z, r.origine.z, 0, 0, 0, 1];
}

/** Retire une rainure ouverte sur la face intérieure, dans le repère local du panneau. */
function creuserFond(m: Modele, occ: Id, p: PanneauCaisson, fond: Extract<CotesCaisson["fond"], { mode: "rainure" }>): Modele {
  const bas = p.role === "joue-gauche" || p.role === "bas";
  const mince = p.axeEpaisseur;
  if (mince === 1) return m;
  const avance = mince === 0 ? 2 : 0;
  const e = p.cotes[mince], profondeur = p.cotes[1];
  const a = profondeur - fond.recul - fond.epaisseur, b = profondeur - fond.recul;
  // Polygone direct dans le plan (profondeur, axe mince). Le retrait traversant a deux bouchons concaves.
  const coupe = bas
    ? [[0, 0], [profondeur, 0], [profondeur, e], [b, e], [b, e - fond.profondeurRainure], [a, e - fond.profondeurRainure], [a, e], [0, e]]
    : [[0, 0], [a, 0], [a, fond.profondeurRainure], [b, fond.profondeurRainure], [b, 0], [profondeur, 0], [profondeur, e], [0, e]];
  const l = (mince + 1) % 3;
  const w = (mince + 2) % 3;
  const x = AXES[l]!, y = AXES[w]!, z = AXES[mince];
  const I = inverserMatrice(matrice({ origine: v3(0, 0, 0), x, y, z }));
  if (!I) throw new Error("Repère de panneau non inversible");
  const anneau = (L: number) => coupe.map(([d, n]) => {
    const q = [0, d!, 0];
    q[mince] = n!;
    q[avance] = L;
    return appliquer(I, v3(q[0]!, q[1]!, q[2]!));
  });
  let c0 = anneau(0), c1 = anneau(p.cotes[avance]);
  if (mince === 0) { c0 = c0.reverse(); c1 = c1.reverse(); }
  const face = (bords: readonly Vec3[]): FaceExplicite => ({
    boucles: [bords], normale: normalize(cross(sub(bords[1]!, bords[0]!), sub(bords[2]!, bords[1]!))),
  });
  // Normales de bouchons calculées à partir de l'axe d'extrusion, indépendamment de la concavité.
  const axe = normalize(sub(c1[0]!, c0[0]!));
  const faces: FaceExplicite[] = [{ boucles: [[...c0].reverse()], normale: scale(axe, -1) }, { boucles: [c1], normale: axe }];
  for (let i = 0; i < c0.length; i++) {
    const j = (i + 1) % c0.length;
    faces.push(face([c0[i]!, c0[j]!, c1[j]!, c1[i]!]));
  }
  return remplacerFaces(m, Object.keys(contexte(m, occ).faces), faces, [], { dans: occ }).modele;
}

export function poserCaissonNatif(
  m: Modele, r: RepereCaisson, c: CotesCaisson, matiere: MatiereCaisson, dans?: Id,
): PoseCaisson {
  const plan = planCaisson(c);
  if (!plan.ok) return plan;
  if (!direct(r)) return { ok: false, motif: "repere" };
  if (!matiereConnue(m, matiere)) return { ok: false, motif: "matiere" };
  const o = dans === undefined ? {} : { dans };
  const caisson = grouperVide(m, { ...o, genre: "composant", nom: c.amenagements ? "Armoire" : "Caisson" });
  let modele = caisson.modele;
  for (const p of plan.panneaux) {
    const e = p.axeEpaisseur;
    const l = (e + 1) % 3 as 0 | 1 | 2;
    const w = (e + 2) % 3 as 0 | 1 | 2;
    const piece = poserPanneau(modele, { origine: v3(...p.origine), x: AXES[l], y: AXES[w], z: AXES[e] },
      { longueur: p.cotes[l], largeur: p.cotes[w], epaisseur: p.cotes[e] }, { dans: caisson.occurrence, materiau: matiere.id, nom: NOMS[p.role] });
    if (!piece.ok) return { ok: false, motif: "assemblage" };
    modele = piece.modele;
    if (c.fond.mode === "rainure" && (p.role === "joue-gauche" || p.role === "joue-droite" || p.role === "bas" || p.role === "haut")) {
      modele = creuserFond(modele, piece.occurrence, p, c.fond);
    }
  }
  for (const r of plan.reservations) {
    const g = grouperVide(modele, { dans: caisson.occurrence, genre: "groupe", nom: NOMS_RESERVATION[r.genre] });
    modele = ajouterSegments(g.modele, r.boites.flatMap((b) => aretesBoite(b.origine, b.cotes)), { dans: g.occurrence, sansFaces: true }).modele;
    modele = definirDonneesDefinition(modele, g.definition, { bois: { format: FORMAT_RESERVATION_BOIS, genre: r.genre, colonne: r.colonne } }).modele;
  }
  const dyn = definirDynamique(modele, caisson.definition, { regles: [], parametres: [
    { nom: "CaissonLargeur", valeur: `${c.largeur} m` }, { nom: "CaissonHauteur", valeur: `${c.hauteur} m` },
    { nom: "CaissonProfondeur", valeur: `${c.profondeur} m` }, { nom: "CaissonEpaisseur", valeur: `${c.epaisseur} m` },
    { nom: "MatiereVersion", valeur: String(matiere.version) },
  ] });
  if (dyn.erreurs.length) return { ok: false, motif: "assemblage" };
  modele = definirDonneesDefinition(dyn.modele, caisson.definition, {
    bois: { format: "caisson/1", cotes: c, matiere },
  }).modele;
  modele = transformer(modele, [caisson.occurrence], matrice(r), o).modele;
  return { ok: true, modele, occurrence: caisson.occurrence, definition: caisson.definition };
}


/** Édition de la définition commune. Les occurrences, leurs repères et leurs balises restent en place. */
export function modifierCaissonNatif(
  m: Modele, id: Id, c: CotesCaisson, matiere: MatiereCaisson, dans?: Id,
): PoseCaisson {
  const o = dans === undefined ? {} : { dans };
  const occ = contexte(m, dans).occurrences[id];
  const definition = occ ? m.definitions[occ.definition] : undefined;
  if (!occ || occ.verrouille || definition?.donnees?.bois?.format !== "caisson/1") return { ok: false, motif: "selection" };
  // N'efface jamais des perçages ou des assemblages (F08.10) déjà posés lorsqu'on régénère le corps.
  const vus=new Set<Id>();
  const perces=(id:Id):boolean=>{
    if(vus.has(id))return false;
    vus.add(id);
    const x=m.definitions[id];
    if(!x)return false;
    return x.donnees?.["bois-percages"]?.format==="bois-percages/1" || !!x.donnees?.["bois-assemblages"] || Object.values(x.contenu.occurrences).some(o=>perces(o.definition));
  };
  if(perces(occ.definition))return {ok:false,motif:"percages"};
  // Une façade ou poignée versionnée doit suivre la nouvelle emprise ; un refus ne laisse pas un meuble incomplet.
  const facades=Object.values(definition.contenu.occurrences).filter(o=>m.definitions[o.definition]?.donnees?.bois?.format==="facades/1");
  if(facades.length>1 || facades[0]?.verrouille)return {ok:false,motif:"assemblage"};
  const facade=facades[0];
  const parametresFacade=facade?m.definitions[facade.definition]?.donnees?.bois?.parametres:undefined;
  if(facade && (!parametresFacade || typeof parametresFacade!=="object"))return {ok:false,motif:"assemblage"};
  const repere = { origine: v3(0, 0, 0), x: AXES[0], y: AXES[1], z: AXES[2] };
  // Générer d'abord : un refus ne modifie ni la cible ni ses sœurs.
  const nouveau = poserCaissonNatif(m, repere, c, matiere, dans);
  if (!nouveau.ok) return nouveau;
  const candidat = nouveau.modele.definitions[nouveau.definition]!;
  const repereLocal = definition.donnees?.bois?.repereLocal;
  const M = Array.isArray(repereLocal) && repereLocal.length === 16 && repereLocal.every(Number.isFinite) ? repereLocal as Matrice4 : null;
  const preparation = M ? transformer(nouveau.modele, Object.keys(candidat.contenu.occurrences), M, { dans: nouveau.occurrence }).modele : nouveau.modele;
  let modele = remplacerContenuDefinition(preparation, id, preparation.definitions[nouveau.definition]!.contenu, o).modele;
  const dyn = definirDynamique(modele, occ.definition, candidat.dynamique ?? null);
  if (dyn.erreurs.length) return { ok: false, motif: "assemblage" };
  modele = definirDonneesDefinition(dyn.modele, occ.definition, {
    ...(definition?.donnees ?? {}), bois: { format: "caisson/1", cotes: c, matiere, ...(M ? { repereLocal: M } : {}) },
  }).modele;
  modele = effacerEntites(modele, [nouveau.occurrence], o).modele;
  if(parametresFacade){
    try {
      const a=poserFacadesNatives(modele,id,parametresFacade as ParametresFacadesNatives,dans);
      if(!a.ok)return {ok:false,motif:"assemblage"};
      modele=a.modele;
    } catch {
      return {ok:false,motif:"assemblage"};
    }
  }

  return { ok: true, modele, occurrence: id, definition: occ.definition };
}


export type OptionsBoiteCaisson = Omit<CotesCaisson, "largeur" | "hauteur" | "profondeur">;
export interface AxesBoiteCaisson { readonly x: Vec3; readonly y: Vec3; readonly z: Vec3 }

/**
 * Mesure une boîte fermée et orthogonale, dans la définition, avec un repère saisi (choix de la face avant).
 * Aucune rotation implicite fondée sur les dimensions de la boîte ou l'ordre des sommets.
 */
export function mesurerBoitePourCaisson(
  m: Modele, id: Id, axes: AxesBoiteCaisson, dans?: Id,
): { readonly repere: RepereCaisson; readonly largeur: number; readonly hauteur: number; readonly profondeur: number } | null {
  const occ = contexte(m, dans).occurrences[id];
  const def = occ ? m.definitions[occ.definition] : undefined;
  if (!occ || occ.verrouille || !def || def.panneau || def.piece || !direct({ origine: v3(0, 0, 0), ...axes })) return null;
  const col = (i: number) => v3(occ.transformation[i]!, occ.transformation[4 + i]!, occ.transformation[8 + i]!);
  if (!direct({ origine: col(3), x: col(0), y: col(1), z: col(2) })) return null;
  const boite = analyserBoite(def.contenu);
  if (!boite) return null;
  let origine = boite.coin;
  const donnees: number[] = [];
  for (const u of [axes.x, axes.y, axes.z]) {
    const a = boite.aretes.find(a => Math.abs(Math.abs(dot(normalize(a), u)) - 1) <= 1e-7);
    if (!a) return null;
    if (dot(a, u) < 0) origine = add(origine, a);
    donnees.push(len(a));
  }
  return { repere: { origine, ...axes }, largeur: donnees[0]!, profondeur: donnees[1]!, hauteur: donnees[2]! };
}

/** Convertit le contenu de la définition sans effacer l’identifiant de la boîte ni déplacer ses occurrences. */
export function convertirBoiteEnCaisson(
  m: Modele, id: Id, axes: AxesBoiteCaisson, options: OptionsBoiteCaisson, matiere: MatiereCaisson, dans?: Id,
): PoseCaisson {
  const mesure = mesurerBoitePourCaisson(m, id, axes, dans);
  if (!mesure) return { ok: false, motif: "selection" };
  const o = dans === undefined ? {} : { dans };
  const occ = contexte(m, dans).occurrences[id]!;
  const definition = m.definitions[occ.definition]!;
  const { repere, ...cotes } = mesure;
  const c = { ...options, ...cotes };
  const identity = { origine: v3(0, 0, 0), x: AXES[0], y: AXES[1], z: AXES[2] };
  const candidat = poserCaissonNatif(m, identity, c, matiere, dans);
  if (!candidat.ok) return candidat;
  const repereLocal = matrice(repere);
  const d = candidat.modele.definitions[candidat.definition]!;
  const place = transformer(candidat.modele, Object.keys(d.contenu.occurrences), repereLocal, { dans: candidat.occurrence }).modele;
  const refait = remplacerContenuDefinition(place, id, place.definitions[candidat.definition]!.contenu, o).modele;
  const dyn = definirDynamique(refait, occ.definition, d.dynamique ?? null);
  if (dyn.erreurs.length) return { ok: false, motif: "assemblage" };
  const avecDonnees = definirDonneesDefinition(dyn.modele, occ.definition, {
    ...(definition.donnees ?? {}), bois: { format: "caisson/1", cotes: c, matiere, repereLocal },
  }).modele;
  return { ok: true, modele: effacerEntites(avecDonnees, [candidat.occurrence], o).modele, occurrence: id, definition: occ.definition };
}
