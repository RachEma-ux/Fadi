/**
 * Menuiserie générée depuis la baie (famille F07, lot 5 ; maquettes `analyses/familles/F07-Architecture/maquettes/
 * f07-lot5a-pose.png` et `f07-lot5b-rouverte.png`). Pur : ni React, ni DOM.
 *
 * Une menuiserie (`annotations.menuiseriesGenerees`, préfixe « m ») est un groupe ordinaire de la racine, rattaché au
 * niveau du mur de sa baie, qui porte le repère de la baie. Elle lit tout de sa baie (largeur, hauteur, allège, vantaux,
 * main, côté de poussée, genre) et de son mur (axe, épaisseur, référence, couches, sol fini) ; l'utilisateur saisit le
 * reste : dormant (largeur × profondeur), ouvrant (largeur), vitrage (épaisseur), seuil (hauteur ; portes et
 * portes-fenêtres), pose et petits-bois. Aucune valeur n'est fournie par Fadi.
 *
 * Lien : la baie porte l'identifiant de sa menuiserie (`BaieMur.menuiserie`) ; il la suit quand le mur est scindé, joint ou
 * retourné, et quand la baie change de genre (son repère change). La menuiserie note la baie et le mur où elle a été lue
 * en dernier, et l'empreinte de ce qu'elle a lu : `suivreMenuiseries` régénère, dans le même pas d'historique, chaque
 * menuiserie dont l'empreinte a changé, et retire celle dont la baie a disparu. Une menuiserie modifiée à la main
 * (signature) n'est plus suivie ni régénérée.
 *
 * Géométrie, dans le repère de la baie : s le long de l'axe du mur, n dans l'épaisseur depuis le nu du côté de poussée
 * (nu intérieur), z vertical. Pose en tableau : la menuiserie occupe la bande n ∈ [retrait, retrait + profondeur] dans
 * le tableau. Pose en applique : elle est contre le nu intérieur, n ∈ [− profondeur, 0], et son dormant déborde du tableau
 * du recouvrement saisi (sur les côtés, en haut et, pour une fenêtre, en bas). Dormant : deux montants, une traverse haute
 * et, pour une fenêtre, une traverse basse ; le seuil d'une porte ou d'une porte-fenêtre traverse toute l'épaisseur du
 * mur sous la menuiserie. Chaque vantail : ouvrant en cadre de la largeur saisie, puis petits-bois (colonnes × rangées de
 * carreaux, largeur constante, jamais étirés) et un vitrage par carreau, centré dans la bande ; une porte a un ouvrant
 * plein, sans vitrage ni petits-bois. Une ouverture ne reçoit pas de menuiserie.
 */
import type { BaieMur, Mur } from "./annotations.js";
import { type FacesPolygonales, type Id, type Modele, creerGroupeDepuisFaces, effacerEntites, modifierAnnotations, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { baseDesBaies, decalages, reprendreAttributs, segmentDeBaie, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

export const POSES_MENUISERIE = ["tableau", "applique"] as const;
export type PoseMenuiserie = (typeof POSES_MENUISERIE)[number];

export interface ParametresMenuiserie {
  /** Largeur vue du dormant (m). */
  readonly dormant: number;
  /** Profondeur de la menuiserie dans l'épaisseur du mur (m). */
  readonly profondeur: number;
  /** Largeur vue de l'ouvrant (m) ; sans objet pour une porte (ouvrant plein). */
  readonly ouvrant: number;
  /** Épaisseur du vitrage (m) ; sans objet pour une porte. */
  readonly vitrage: number;
  /** Hauteur du seuil (m) ; portes et portes-fenêtres seulement, 0 = aucun. */
  readonly seuil: number;
  readonly pose: PoseMenuiserie;
  /** Tableau : retrait depuis le nu intérieur ; applique : recouvrement du tableau (m). */
  readonly decalage: number;
  /** Petits-bois : carreaux par vantail, en largeur et en hauteur (1 × 1 = aucun). */
  readonly colonnes: number;
  readonly rangees: number;
  /** Largeur vue d'un petit-bois (m) ; sans objet sans petits-bois. */
  readonly petitBois: number;
}

export interface MenuiserieGeneree extends ParametresMenuiserie {
  readonly id: Id;
  /** Mur et baie où la menuiserie a été lue en dernier (la baie porte le lien `menuiserie`). */
  readonly mur: Id;
  readonly baie: Id;
  /** Empreinte de ce qui a été lu sur la baie et le mur à la dernière génération. */
  readonly empreinte: string;
  readonly occurrence: Id;
  readonly signature: string;
}

export type ErreurMenuiserie =
  | "dormant"
  | "profondeur"
  | "ouvrant"
  | "vitrage"
  | "seuil"
  | "decalage"
  | "carreaux"
  | "petit-bois"
  | "genre"
  | "trop-petite"
  | "trop-profonde"
  | "mur-absent"
  | "baie-absente"
  | "construction"
  | "absent";
export type ResultatMenuiserie = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurMenuiserie };

/** Carreaux au plus par vantail, en largeur comme en hauteur (plafond de faces). */
export const MAX_CARREAUX = 20;
const TOL = 1e-6;

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const positif = (x: unknown): x is number => fini(x) && x > 0;
const entier = (x: unknown): x is number => fini(x) && Number.isInteger(x) && x >= 1 && x <= MAX_CARREAUX;
const vitree = (genre: BaieMur["genre"]) => genre === "fenetre" || genre === "porte-fenetre";
const aSeuil = (genre: BaieMur["genre"]) => genre === "porte" || genre === "porte-fenetre";

/**
 * Valeurs saisies, pour un genre de baie (sans genre : toutes celles qui servent à au moins un genre). Ce qui est sans
 * objet pour le genre n'est pas contrôlé.
 */
export function erreurParametresMenuiserie(p: ParametresMenuiserie, genre?: BaieMur["genre"]): ErreurMenuiserie | null {
  if (genre === "ouverture") return "genre";
  const v = genre === undefined || vitree(genre);
  if (!positif(p.dormant)) return "dormant";
  if (!positif(p.profondeur)) return "profondeur";
  if (v && !positif(p.ouvrant)) return "ouvrant";
  if (v && !(positif(p.vitrage) && p.vitrage < p.profondeur)) return "vitrage";
  if ((genre === undefined || aSeuil(genre)) && !(fini(p.seuil) && p.seuil >= 0)) return "seuil";
  if (!(POSES_MENUISERIE as readonly unknown[]).includes(p.pose) || !(fini(p.decalage) && p.decalage >= 0)) return "decalage";
  if (v && !(entier(p.colonnes) && entier(p.rangees))) return "carreaux";
  if (v && p.colonnes * p.rangees > 1 && !positif(p.petitBois)) return "petit-bois";
  return null;
}

/** Repère local de la baie : (s le long du mur, n depuis le nu intérieur vers l'extérieur, z) vers le monde. */
interface RepereBaie {
  readonly vers: (s: number, n: number, z: number) => Vec3;
  readonly s0: number;
  readonly s1: number;
  readonly z0: number;
  readonly epaisseur: number;
}

function repereBaie(m: Modele, w: Mur, b: BaieMur): RepereBaie | null {
  const seg = segmentDeBaie(w, b.distance, b.largeur);
  if (!seg) return null;
  const { g, d } = decalages(w);
  const L = { x: -seg.u.y, y: seg.u.x };
  // Nu intérieur = face du côté de poussée ; n croît vers l'autre face.
  const face = b.cote === "gauche" ? g : d;
  const sens = b.cote === "gauche" ? -1 : 1;
  const vers = (s: number, n: number, z: number): Vec3 => {
    const off = face + sens * n;
    return { x: seg.a.x + seg.u.x * s + L.x * off, y: seg.a.y + seg.u.y * s + L.y * off, z };
  };
  return { vers, s0: seg.s0, s1: seg.s1, z0: baseDesBaies(m, w).z + b.allege, epaisseur: w.epaisseur };
}

/** Pavé [s0, s1] × [n0, n1] × [z0, z1] du repère de la baie : six faces orientées vers l'extérieur. */
type Pave = readonly [number, number, number, number, number, number];

function facesPave(r: RepereBaie, [s0, s1, n0, n1, z0, z1]: Pave): Vec3[][] {
  const c = (s: number, n: number, z: number) => r.vers(s, n, z);
  const quads: Vec3[][] = [
    [c(s0, n0, z0), c(s1, n0, z0), c(s1, n1, z0), c(s0, n1, z0)],
    [c(s0, n0, z1), c(s0, n1, z1), c(s1, n1, z1), c(s1, n0, z1)],
    [c(s0, n0, z0), c(s0, n0, z1), c(s1, n0, z1), c(s1, n0, z0)],
    [c(s0, n1, z0), c(s1, n1, z0), c(s1, n1, z1), c(s0, n1, z1)],
    [c(s0, n0, z0), c(s0, n1, z0), c(s0, n1, z1), c(s0, n0, z1)],
    [c(s1, n0, z0), c(s1, n0, z1), c(s1, n1, z1), c(s1, n1, z0)],
  ];
  const centre = c((s0 + s1) / 2, (n0 + n1) / 2, (z0 + z1) / 2);
  return quads.map((q) => {
    // Normale de Newell comparée à la direction centre du pavé vers centre de la face : retournée si elle rentre.
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i]!, b = q[(i + 1) % 4]!;
      nx += (a.y - b.y) * (a.z + b.z);
      ny += (a.z - b.z) * (a.x + b.x);
      nz += (a.x - b.x) * (a.y + b.y);
    }
    const f = { x: (q[0]!.x + q[2]!.x) / 2 - centre.x, y: (q[0]!.y + q[2]!.y) / 2 - centre.y, z: (q[0]!.z + q[2]!.z) / 2 - centre.z };
    return nx * f.x + ny * f.y + nz * f.z < 0 ? [...q].reverse() : q;
  });
}

/** Morceaux nommés de la menuiserie, dans le repère de la baie (pour les faces et pour les tests). */
export interface CalculMenuiserie {
  readonly dormant: readonly Pave[];
  readonly seuil: Pave | null;
  /** Par vantail : cadre de l'ouvrant (ou panneau plein d'une porte), petits-bois, vitrages. */
  readonly vantaux: readonly { readonly ouvrant: readonly Pave[]; readonly petitsBois: readonly Pave[]; readonly vitrages: readonly Pave[] }[];
}

/** Calcul pur des pavés, sans le monde : `s` part du bord de la baie, `z` de son appui (allège). */
export function calculMenuiserie(
  b: Pick<BaieMur, "genre" | "largeur" | "hauteur" | "vantaux">,
  epaisseur: number,
  p: ParametresMenuiserie,
): { readonly ok: true; readonly calcul: CalculMenuiserie } | { readonly ok: false; readonly erreur: ErreurMenuiserie } {
  const e = erreurParametresMenuiserie(p, b.genre);
  if (e) return { ok: false, erreur: e };
  const v = vitree(b.genre);
  // Bande dans l'épaisseur.
  const [n0, n1] = p.pose === "tableau" ? [p.decalage, p.decalage + p.profondeur] : [-p.profondeur, 0];
  if (p.pose === "tableau" && n1 > epaisseur + TOL) return { ok: false, erreur: "trop-profonde" };
  // Contour extérieur du dormant (applique : élargi du recouvrement ; le bas d'une porte reste au sol).
  const r = p.pose === "applique" ? p.decalage : 0;
  const seuil = aSeuil(b.genre) && p.seuil > 0 ? p.seuil : 0;
  if (seuil >= b.hauteur - TOL) return { ok: false, erreur: "trop-petite" };
  const S0 = -r, S1 = b.largeur + r;
  const Zb = aSeuil(b.genre) ? seuil : -r;
  const Z1 = b.hauteur + r;
  const d = p.dormant;
  const basDormant = b.genre === "fenetre";
  // Jour du dormant.
  const I0 = S0 + d, I1 = S1 - d, J0 = basDormant ? Zb + d : Zb, J1 = Z1 - d;
  if (I1 - I0 < TOL || J1 - J0 < TOL) return { ok: false, erreur: "trop-petite" };
  const dormant: Pave[] = [
    [S0, S0 + d, n0, n1, Zb, Z1],
    [S1 - d, S1, n0, n1, Zb, Z1],
    [S0 + d, S1 - d, n0, n1, Z1 - d, Z1],
    ...(basDormant ? ([[S0 + d, S1 - d, n0, n1, Zb, Zb + d]] as Pave[]) : []),
  ];
  const lv = (I1 - I0) / b.vantaux;
  const vantaux: CalculMenuiserie["vantaux"][number][] = [];
  const nv0 = (n0 + n1) / 2 - p.vitrage / 2, nv1 = (n0 + n1) / 2 + p.vitrage / 2;
  for (let k = 0; k < b.vantaux; k++) {
    const a = I0 + k * lv, c = a + lv;
    if (!v) {
      vantaux.push({ ouvrant: [[a, c, n0, n1, J0, J1]], petitsBois: [], vitrages: [] });
      continue;
    }
    const o = p.ouvrant;
    const g0 = a + o, g1 = c - o, h0 = J0 + o, h1 = J1 - o;
    const pb = p.colonnes * p.rangees > 1 ? p.petitBois : 0;
    const lc = (g1 - g0 - (p.colonnes - 1) * pb) / p.colonnes;
    const hc = (h1 - h0 - (p.rangees - 1) * pb) / p.rangees;
    if (lc < TOL || hc < TOL) return { ok: false, erreur: "trop-petite" };
    const ouvrant: Pave[] = [
      [a, a + o, n0, n1, J0, J1],
      [c - o, c, n0, n1, J0, J1],
      [a + o, c - o, n0, n1, J1 - o, J1],
      [a + o, c - o, n0, n1, J0, J0 + o],
    ];
    // Petits-bois : montants sur toute la hauteur du jour, traverses coupées entre les montants (aucun croisement).
    const xs = (i: number) => g0 + i * (lc + pb);
    const zs = (j: number) => h0 + j * (hc + pb);
    const petitsBois: Pave[] = [];
    for (let i = 1; i < p.colonnes; i++) petitsBois.push([xs(i) - pb, xs(i), n0, n1, h0, h1]);
    for (let j = 1; j < p.rangees; j++) for (let i = 0; i < p.colonnes; i++) petitsBois.push([xs(i), xs(i) + lc, n0, n1, zs(j) - pb, zs(j)]);
    const vitrages: Pave[] = [];
    for (let j = 0; j < p.rangees; j++) for (let i = 0; i < p.colonnes; i++) vitrages.push([xs(i), xs(i) + lc, nv0, nv1, zs(j), zs(j) + hc]);
    vantaux.push({ ouvrant, petitsBois, vitrages });
  }
  return { ok: true, calcul: { dormant, seuil: seuil > 0 ? [0, b.largeur, 0, epaisseur, 0, seuil] : null, vantaux } };
}

/** Faces (monde) d'une menuiserie calculée, posée dans sa baie. */
function facesMenuiserie(r: RepereBaie, k: CalculMenuiserie): FacesPolygonales {
  const paves: Pave[] = [...k.dormant, ...(k.seuil ? [k.seuil] : []), ...k.vantaux.flatMap((v) => [...v.ouvrant, ...v.petitsBois, ...v.vitrages])];
  const enMonde = (q: Pave): Pave => [r.s0 + q[0], r.s0 + q[1], q[2], q[3], r.z0 + q[4], r.z0 + q[5]];
  return paves.flatMap((q) => facesPave(r, enMonde(q))).map((f) => [f]);
}

/** Baie liée à une menuiserie : celle qui porte son identifiant, sur le mur noté d'abord, sinon sur un autre mur. */
export function baieDeMenuiserie(m: Modele, g: Pick<MenuiserieGeneree, "id" | "mur" | "baie">): { readonly mur: Mur; readonly baie: BaieMur } | null {
  const murs = m.annotations?.murs ?? {};
  const note = murs[g.mur];
  const ici = note?.baies?.find((b) => b.menuiserie === g.id);
  if (note && ici) return { mur: note, baie: ici };
  for (const w of Object.values(murs)) {
    const b = w.baies?.find((x) => x.menuiserie === g.id);
    if (b) return { mur: w, baie: b };
  }
  return null;
}

/** Empreinte de ce que la menuiserie lit : baie, mur, sol fini et niveau du mur. */
export function empreinteMenuiserie(m: Modele, w: Mur, b: BaieMur): string {
  const { repere: _r, menuiserie: _m, ...baie } = b;
  const oc = m.racine.occurrences[w.occurrence];
  return JSON.stringify({ baie, mur: { id: w.id, axe: w.axe, ferme: w.ferme, epaisseur: w.epaisseur, reference: w.reference }, base: baseDesBaies(m, w), niveau: oc?.niveau ?? null });
}

/** Génère la menuiserie dans un modèle (sans annotation ni lien) : groupe rattaché au niveau du mur. */
function generer(m: Modele, w: Mur, b: BaieMur, p: ParametresMenuiserie): { readonly ok: true; readonly modele: Modele; readonly occurrence: Id } | { readonly ok: false; readonly erreur: ErreurMenuiserie } {
  const k = calculMenuiserie(b, w.epaisseur, p);
  if (!k.ok) return k;
  const r = repereBaie(m, w, b);
  if (!r) return { ok: false, erreur: "baie-absente" };
  let g;
  try {
    g = creerGroupeDepuisFaces(m, facesMenuiserie(r, k.calcul), { nom: "Menuiserie", tolerance: 1e-7 });
  } catch {
    return { ok: false, erreur: "construction" };
  }
  const niveau = m.racine.occurrences[w.occurrence]?.niveau ?? null;
  const modele = niveau && m.annotations?.niveaux?.[niveau] ? rattacherOccurrencesNiveau(g.modele, [g.occurrence], niveau).modele : g.modele;
  return { ok: true, modele, occurrence: g.occurrence };
}

/**
 * Valeurs enregistrées : celles saisies, gardées même sans objet pour le genre actuel (le seuil reparaît si la fenêtre
 * devient porte-fenêtre) ; une valeur sans objet laissée vide est enregistrée à 0 (1 carreau) : rien d'invalide n'est écrit.
 */
function normaliser(p: ParametresMenuiserie): ParametresMenuiserie {
  const zero = (x: number) => (fini(x) && x >= 0 ? x : 0);
  return {
    ...parametresDe(p),
    ouvrant: zero(p.ouvrant),
    vitrage: zero(p.vitrage),
    seuil: zero(p.seuil),
    colonnes: entier(p.colonnes) ? p.colonnes : 1,
    rangees: entier(p.rangees) ? p.rangees : 1,
    petitBois: zero(p.petitBois),
  };
}

const parametresDe = (g: ParametresMenuiserie): ParametresMenuiserie => ({
  dormant: g.dormant,
  profondeur: g.profondeur,
  ouvrant: g.ouvrant,
  vitrage: g.vitrage,
  seuil: g.seuil,
  pose: g.pose,
  decalage: g.decalage,
  colonnes: g.colonnes,
  rangees: g.rangees,
  petitBois: g.petitBois,
});

/** Écrit le lien sur la baie (sans reconstruire le mur : sa géométrie ne change pas). */
function lier(an: { murs: Record<Id, Mur> }, murId: Id, baieId: Id, menuiserie: Id | null): void {
  const w = an.murs[murId];
  if (!w?.baies) return;
  an.murs[murId] = {
    ...w,
    baies: w.baies.map((b) => {
      if (b.id !== baieId) return b;
      const { menuiserie: _m, ...reste } = b;
      return menuiserie ? { ...reste, menuiserie } : reste;
    }),
  };
}

/**
 * Génère la menuiserie d'une baie (un pas d'historique à l'appelant). Si la baie en a déjà une, elle est remplacée
 * (même identifiant, attributs du groupe repris), même modifiée à la main : c'est une nouvelle génération demandée.
 */
export function poserMenuiserie(m: Modele, murId: Id, baieId: Id, p: ParametresMenuiserie): ResultatMenuiserie {
  const w = m.annotations?.murs?.[murId];
  if (!w || !m.racine.occurrences[w.occurrence]) return { ok: false, erreur: "mur-absent" };
  const b = w.baies?.find((x) => x.id === baieId);
  if (!b) return { ok: false, erreur: "baie-absente" };
  const ancienne = b.menuiserie ? m.annotations?.menuiseriesGenerees?.[b.menuiserie] : undefined;
  const garder = ancienne && baieDeMenuiserie(m, ancienne)?.baie.id === baieId ? ancienne : undefined;
  const occAvant = garder ? m.racine.occurrences[garder.occurrence] : undefined;
  const defAvant = occAvant ? m.definitions[occAvant.definition] : undefined;
  const base = occAvant ? effacerEntites(m, [occAvant.id]).modele : m;
  const r = generer(base, w, b, p);
  if (!r.ok) return r;
  const repris = occAvant ? reprendreAttributs(r.modele, r.occurrence, occAvant, defAvant) : r.modele;
  const signature = signatureGroupe(repris, r.occurrence) ?? "";
  const empreinte = empreinteMenuiserie(repris, repris.annotations!.murs![murId]!, b);
  let id = garder?.id ?? "";
  const modele = modifierAnnotations(repris, (an, nouvelId) => {
    if (!id) id = nouvelId("m");
    an.menuiseriesGenerees[id] = { id, mur: murId, baie: baieId, empreinte, occurrence: r.occurrence, signature, ...normaliser(p) };
    lier(an, murId, baieId, id);
  }).modele;
  return { ok: true, modele, id };
}

export function menuiserieIntacte(m: Modele, g: Pick<MenuiserieGeneree, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, g.occurrence) === g.signature;
}

/** Régénère une menuiserie avec ses valeurs changées (sans changement : relit sa baie). Refusé si modifiée à la main. */
export function modifierMenuiserie(m: Modele, id: Id, changement: Partial<ParametresMenuiserie> = {}): ResultatMenuiserie {
  const g = m.annotations?.menuiseriesGenerees?.[id];
  if (!g || !m.racine.occurrences[g.occurrence]) return { ok: false, erreur: "absent" };
  if (!menuiserieIntacte(m, g)) return { ok: false, erreur: "construction" };
  const lu = baieDeMenuiserie(m, g);
  if (!lu) return { ok: false, erreur: "baie-absente" };
  return poserMenuiserie(m, lu.mur.id, lu.baie.id, { ...parametresDe(g), ...changement });
}

/** Retire une menuiserie : son groupe, son annotation et le lien de sa baie (un pas d'historique à l'appelant). */
export function retirerMenuiserie(m: Modele, id: Id): ResultatMenuiserie {
  const g = m.annotations?.menuiseriesGenerees?.[id];
  if (!g) return { ok: false, erreur: "absent" };
  const lu = baieDeMenuiserie(m, g);
  const sans = m.racine.occurrences[g.occurrence] ? effacerEntites(m, [g.occurrence]).modele : m;
  const modele = modifierAnnotations(sans, (an) => {
    delete an.menuiseriesGenerees[id];
    if (lu) lier(an, lu.mur.id, lu.baie.id, null);
  }).modele;
  return { ok: true, modele, id };
}

/**
 * Suivi (à appeler après chaque opération, dans le même pas d'historique) : une menuiserie dont le groupe a été effacé est
 * oubliée ; celle dont la baie a disparu (ou est devenue une ouverture) est retirée ; celle dont la baie ou le mur a changé
 * est régénérée, si elle est intacte. Rend le modèle tel quel si rien ne change.
 */
export function suivreMenuiseries(m: Modele): Modele {
  const table = m.annotations?.menuiseriesGenerees;
  if (!table || Object.keys(table).length === 0) return m;
  let r = m;
  for (const id of Object.keys(table).sort()) {
    const g = r.annotations?.menuiseriesGenerees?.[id];
    if (!g) continue;
    const lu = baieDeMenuiserie(r, g);
    if (!r.racine.occurrences[g.occurrence] || !lu || lu.baie.genre === "ouverture") {
      const x = retirerMenuiserie(r, id);
      if (x.ok) r = x.modele;
      continue;
    }
    const empreinte = empreinteMenuiserie(r, lu.mur, lu.baie);
    if (empreinte === g.empreinte && lu.mur.id === g.mur && lu.baie.id === g.baie) continue;
    if (!menuiserieIntacte(r, g)) continue;
    const x = poserMenuiserie(r, lu.mur.id, lu.baie.id, parametresDe(g));
    // Une menuiserie qui ne tient plus dans sa baie changée est retirée (jamais une géométrie fausse laissée en place).
    const y = x.ok ? x : retirerMenuiserie(r, id);
    if (y.ok) r = y.modele;
  }
  return r;
}

const numero = (id: Id) => Number(id.replace(/\D/g, "")) || 0;

/** Menuiseries du modèle dont le groupe existe encore, dans l'ordre de génération. */
export function menuiseriesDuModele(m: Modele): MenuiserieGeneree[] {
  return Object.values(m.annotations?.menuiseriesGenerees ?? {})
    .filter((g) => m.racine.occurrences[g.occurrence])
    .sort((a, b) => numero(a.id) - numero(b.id));
}

export function menuiserieDeOccurrence(m: Modele, occurrence: Id): MenuiserieGeneree | null {
  return Object.values(m.annotations?.menuiseriesGenerees ?? {}).find((g) => g.occurrence === occurrence && m.racine.occurrences[occurrence]) ?? null;
}

/** Menuiserie générée d'une baie (celle dont la baie liée est bien celle-ci). */
export function menuiserieDeBaie(m: Modele, murId: Id, baieId: Id): MenuiserieGeneree | null {
  const b = m.annotations?.murs?.[murId]?.baies?.find((x) => x.id === baieId);
  const g = b?.menuiserie ? m.annotations?.menuiseriesGenerees?.[b.menuiserie] : undefined;
  if (!g || !m.racine.occurrences[g.occurrence]) return null;
  const lu = baieDeMenuiserie(m, g);
  return lu && lu.mur.id === murId && lu.baie.id === baieId ? g : null;
}

/** Repère affiché : celui de la baie (saisi, sinon son identifiant), « ? » sans baie. */
export function repereMenuiserie(m: Modele, g: Pick<MenuiserieGeneree, "id" | "mur" | "baie">): string {
  const lu = baieDeMenuiserie(m, g);
  return lu ? (lu.baie.repere ?? lu.baie.id) : "?";
}

/**
 * Nus entre les couches du mur, comptés depuis le nu intérieur (côté de poussée de la baie) : retraits proposés par
 * « Aligner sur une couche ». Vide si le mur n'a pas de couches.
 */
export function nusDesCouches(w: Pick<Mur, "couches">, cote: BaieMur["cote"]): { readonly avant: string | null; readonly apres: string | null; readonly retrait: number }[] {
  const couches = cote === "gauche" ? [...(w.couches ?? [])] : [...(w.couches ?? [])].reverse();
  const r: { avant: string | null; apres: string | null; retrait: number }[] = [];
  let cumul = 0;
  for (let i = 0; i < couches.length - 1; i++) {
    cumul += couches[i]!.epaisseur;
    r.push({ avant: couches[i]!.nom, apres: couches[i + 1]!.nom, retrait: cumul });
  }
  return r;
}

/** Menuiserie reçue (document, delta) : jamais crue sur parole. */
export function estMenuiserieGeneree(id: Id, v: unknown): v is MenuiserieGeneree {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  return (
    d["id"] === id &&
    typeof d["mur"] === "string" &&
    typeof d["baie"] === "string" &&
    typeof d["empreinte"] === "string" &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string" &&
    fini(d["ouvrant"]) &&
    fini(d["vitrage"]) &&
    fini(d["seuil"]) &&
    entier(d["colonnes"]) &&
    entier(d["rangees"]) &&
    fini(d["petitBois"]) &&
    erreurParametresMenuiserie(d as unknown as ParametresMenuiserie, "porte") === null
  );
}
