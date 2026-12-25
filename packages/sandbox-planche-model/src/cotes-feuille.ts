/**
 * (C2, volet D, lot D4a : D7-F11-154, -179, D7-R-015, D7-F11-074, -145) Cotation sur la feuille.
 *
 * - Cotes du modèle reprises (154) : une cote parallèle au plan de la vue est reprise avec sa valeur réelle ; une cote vue
 *   en raccourci est listée « non reprise », jamais redessinée faussée.
 * - Cotes posées dans la fenêtre (179) : deux sommets du modèle, distance mesurée dans le plan de la vue ; elles suivent le
 *   modèle et deviennent orphelines si un sommet disparaît. Elles n'existent que sur la feuille.
 * - Chaîne des niveaux (R-015) : une ligne verticale choisie sur une coupe ; cotes entre les lignes horizontales coupées ou
 *   vues qu'elle traverse et les niveaux déclarés, cote totale, cotes de niveau. Rien n'est coté sans géométrie.
 * - Hauteur depuis le terrain naturel (074) : du point bas du TN désigné à l'égout et au faîtage lus sur la géométrie ;
 *   sans terrain ou sans toit, « non évaluée ».
 * - Cotes de contrôle (145) : deux sommets, une formule et sa source saisies ; Fadi ne fournit et n'évalue aucune règle.
 *
 * Tout est en mètres dans le repère de la vue (x à droite, y vers le haut) ; logique pure, sans DOM.
 */
import { altitudeLue, type ZeroProjet } from "./altitude-zero.js";
import type { Feuille, FenetreVue } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import type { P2, PlanProjete } from "./plan-vectoriel.js";
import { analyserToiture } from "./vues-profils-toiture.js";

/** Cote posée dans une fenêtre : deux sommets du modèle et un décalage (m, repère de la vue, à gauche de a → b). */
export interface CoteFeuille {
  readonly id: string;
  readonly a: Id;
  readonly b: Id;
  readonly decalage: number;
}

/** Cote de contrôle d'une feuille : deux sommets, une formule et une source saisies ; aucune règle fournie par Fadi. */
export interface CoteControle {
  readonly id: string;
  readonly nom: string;
  readonly a: Id;
  readonly b: Id;
  readonly formule: string;
  readonly source: string;
}

export const COTES_FEUILLE_MAX = 200;
export const CHAINES_NIVEAUX_MAX = 20;
export const CONTROLES_MAX = 50;
const TEXTE_MAX = 200;

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const texte = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const idSommet = (v: unknown): v is Id => typeof v === "string" && v.length > 0 && v.length <= 40;

export function estCoteFeuille(v: unknown): v is CoteFeuille {
  if (typeof v !== "object" || v === null) return false;
  const c = v as Record<string, unknown>;
  return typeof c["id"] === "string" && /^c[0-9]+$/.test(c["id"]) && idSommet(c["a"]) && idSommet(c["b"]) && c["a"] !== c["b"] && fini(c["decalage"]) && Math.abs(c["decalage"]) < 1e4 && Object.keys(c).length === 4;
}

export function estCotesFeuille(v: unknown): v is readonly CoteFeuille[] {
  return Array.isArray(v) && v.length <= COTES_FEUILLE_MAX && v.every(estCoteFeuille) && new Set(v.map((c: CoteFeuille) => c.id)).size === v.length;
}

/** Abscisses (m, repère de la vue) des lignes verticales des chaînes de niveaux. */
export function estChainesNiveaux(v: unknown): v is readonly number[] {
  return Array.isArray(v) && v.length <= CHAINES_NIVEAUX_MAX && v.every((x) => fini(x) && Math.abs(x) < 1e6);
}

export function estCoteControle(v: unknown): v is CoteControle {
  if (typeof v !== "object" || v === null) return false;
  const c = v as Record<string, unknown>;
  return typeof c["id"] === "string" && /^q[0-9]+$/.test(c["id"]) && texte(c["nom"], 80) && idSommet(c["a"]) && idSommet(c["b"]) && c["a"] !== c["b"] && texte(c["formule"], TEXTE_MAX) && texte(c["source"], TEXTE_MAX) && Object.keys(c).length === 6;
}

export function estControles(v: unknown): v is readonly CoteControle[] {
  return Array.isArray(v) && v.length <= CONTROLES_MAX && v.every(estCoteControle) && new Set(v.map((c: CoteControle) => c.id)).size === v.length;
}

/** Cote dessinée dans le repère d'une vue (même forme que les cotes du modèle reprises). */
export interface CoteDessinee {
  readonly lignes: readonly (readonly P2[])[];
  readonly etiquette: P2;
  readonly texte: string;
}

export const nombreCote = (v: number, precision: number, sep: "." | ","): string => v.toFixed(precision).replace(".", sep);
/** Cote de niveau signée : « ±0,00 », « +2,50 », « −0,40 ». */
export const texteNiveau = (z: number, precision: number, sep: "." | ","): string => (Math.abs(z) < 0.5 * 10 ** -precision ? `±${nombreCote(0, precision, sep)}` : `${z > 0 ? "+" : "−"}${nombreCote(Math.abs(z), precision, sep)}`);

/**
 * Cote alignée entre a et b, ligne décalée de `decalage` (m, à gauche du sens a → b), extrémités en traits obliques de
 * `pas` × 8. Texte au milieu de la ligne de cote.
 */
export function cote2D(a: P2, b: P2, decalage: number, texteCote: string, pas: number): CoteDessinee | null {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l < 1e-9) return null;
  const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  const n = { x: -u.y, y: u.x };
  const A = { x: a.x + n.x * decalage, y: a.y + n.y * decalage };
  const B = { x: b.x + n.x * decalage, y: b.y + n.y * decalage };
  const s = Math.sign(decalage) || 1;
  const t = 8 * pas;
  const deborde = (p: P2) => ({ x: p.x + n.x * s * t * 0.25, y: p.y + n.y * s * t * 0.25 });
  const oblique = (p: P2): P2[] => [{ x: p.x - (u.x + n.x) * t * 0.35, y: p.y - (u.y + n.y) * t * 0.35 }, { x: p.x + (u.x + n.x) * t * 0.35, y: p.y + (u.y + n.y) * t * 0.35 }];
  return {
    lignes: [[a, deborde(A)], [b, deborde(B)], [A, B], oblique(A), oblique(B)],
    etiquette: { x: (A.x + B.x) / 2 + n.x * s * t * 0.4, y: (A.y + B.y) / 2 + n.y * s * t * 0.4 },
    texte: texteCote,
  };
}

/** Une cote posée dans la fenêtre, mesurée dans le plan de la vue ; null = orpheline (sommet disparu). */
export function dessinerCoteFeuille(m: Modele, c: CoteFeuille, versVue: (p: { x: number; y: number; z: number }) => P2, pas: number, precision: number, sep: "." | ","): CoteDessinee | null {
  const sa = m.racine.sommets[c.a];
  const sb = m.racine.sommets[c.b];
  if (!sa || !sb) return null;
  const a = versVue(sa.position);
  const b = versVue(sb.position);
  return cote2D(a, b, c.decalage, nombreCote(Math.hypot(b.x - a.x, b.y - a.y), precision, sep), pas);
}

/** Nombre de cotes posées dans la fenêtre devenues orphelines. */
export function orphelinesFeuille(m: Modele, w: FenetreVue): number {
  return (w.cotesFeuille ?? []).filter((c) => !m.racine.sommets[c.a] || !m.racine.sommets[c.b]).length;
}

/** Tolérance de la verticale d'une chaîne des niveaux (m) : elle est enregistrée au millimètre. */
const TOLERANCE_VERTICALE = 1.5e-3;

/**
 * Chaîne des niveaux le long de la verticale x d'une coupe (repère de la vue, y = z) : arrêts aux traits horizontaux
 * coupés ou vus qui la traversent et aux niveaux déclarés compris dans leur étendue ; cotes partielles, cote totale
 * décalée, cotes de niveau (repère et nom du niveau) à gauche. Moins de deux arrêts : rien.
 */
export function chaineNiveaux(m: Modele, plan: PlanProjete, x: number, pas: number, precision: number, sep: "." | ","): CoteDessinee[] {
  const ys: number[] = [];
  for (const t of plan.traits) {
    if (t.classe === "cache") continue;
    if (Math.abs(t.a.y - t.b.y) > 1e-6) continue;
    // Tolérance d'un millimètre et demi : la verticale est enregistrée au millimètre, souvent sur l'about d'un trait (mur).
    if (x < Math.min(t.a.x, t.b.x) - TOLERANCE_VERTICALE || x > Math.max(t.a.x, t.b.x) + TOLERANCE_VERTICALE) continue;
    ys.push(t.a.y);
  }
  if (ys.length === 0) return [];
  const bas = Math.min(...ys);
  const haut = Math.max(...ys);
  const niveaux = Object.values(m.annotations?.niveaux ?? {}).filter((n) => n.altitude >= bas - 1e-6 && n.altitude <= haut + 1e-6);
  for (const n of niveaux) ys.push(n.altitude);
  const arrets = [...ys].sort((a, b) => a - b).filter((y, i, t) => i === 0 || y - t[i - 1]! > 1e-3);
  if (arrets.length < 2) return [];
  const out: CoteDessinee[] = [];
  const d1 = 10 * pas;
  for (let i = 1; i < arrets.length; i++) {
    const c = cote2D({ x, y: arrets[i - 1]! }, { x, y: arrets[i]! }, d1, nombreCote(arrets[i]! - arrets[i - 1]!, precision, sep), pas);
    if (c) out.push(c);
  }
  if (arrets.length > 2) {
    const c = cote2D({ x, y: arrets[0]! }, { x, y: arrets[arrets.length - 1]! }, 2.2 * d1, nombreCote(arrets[arrets.length - 1]! - arrets[0]!, precision, sep), pas);
    if (c) out.push(c);
  }
  // Cotes de niveau des niveaux déclarés : triangle pointe en bas, posé sur le niveau, valeur signée et nom.
  const t = 4 * pas;
  const xn = x - 4 * d1;
  for (const n of niveaux) {
    const y = n.altitude;
    out.push({ lignes: [[{ x: xn - t, y: y + t }, { x: xn + t, y: y + t }, { x: xn, y }, { x: xn - t, y: y + t }], [{ x: xn - 2 * t, y }, { x: x - d1 * 0.2, y }]], etiquette: { x: xn - t * 6, y: y + t * 1.2 }, texte: `${texteNiveau(y, precision, sep)} ${n.nom}` });
  }
  return out;
}

/** Libellés des cotes de hauteur depuis le TN (dictionnaire de l'interface). */
export interface LibellesHauteurTN {
  readonly egout: string;
  readonly faitage: string;
  readonly regle: string;
  readonly nonEvaluee: string;
}
export const LIBELLES_HAUTEUR_TN: LibellesHauteurTN = { egout: "TN – égout {v}", faitage: "TN – faîtage {v}", regle: "règle : depuis le point bas du TN", nonEvaluee: "Hauteur depuis le TN : non évaluée" };

/**
 * Hauteur de la construction depuis le terrain naturel, sur une coupe (y = z) : point bas des traits du TN désigné,
 * égout (plus bas) et faîtage (plus haut) lus sur la géométrie du toit ; cotes verticales à droite du dessin et règle de
 * mesure écrite. Sans TN ou sans toit : une seule mention « non évaluée ».
 */
export function hauteurDepuisTN(m: Modele, plan: PlanProjete, tn: Id | undefined, pas: number, precision: number, sep: "." | ",", l: LibellesHauteurTN = LIBELLES_HAUTEUR_TN): CoteDessinee[] {
  const cadre = plan.cadre;
  if (!cadre) return [];
  const xd = cadre.max.x + 12 * pas;
  const nonEvaluee: CoteDessinee[] = [{ lignes: [], etiquette: { x: xd, y: cadre.max.y }, texte: l.nonEvaluee }];
  if (!tn) return nonEvaluee;
  const ysTN = plan.traits.filter((t) => t.balise === tn).flatMap((t) => [t.a.y, t.b.y]);
  if (!ysTN.length) return nonEvaluee;
  const { aretes } = analyserToiture(m);
  const egouts = aretes.filter((a) => a.genre === "egout").flatMap((a) => [a.a.z, a.b.z]);
  const faitages = aretes.filter((a) => a.genre === "faitage").flatMap((a) => [a.a.z, a.b.z]);
  if (!egouts.length && !faitages.length) return nonEvaluee;
  const z0 = Math.min(...ysTN);
  const out: CoteDessinee[] = [];
  const mesures = [
    ...(egouts.length ? [{ z: Math.min(...egouts), gabarit: l.egout }] : []),
    ...(faitages.length ? [{ z: Math.max(...faitages), gabarit: l.faitage }] : []),
  ];
  mesures.forEach((me, i) => {
    const c = cote2D({ x: xd + i * 10 * pas, y: z0 }, { x: xd + i * 10 * pas, y: me.z }, 0, "", pas);
    if (!c) return;
    out.push({ ...c, etiquette: { x: xd + 22 * pas, y: z0 + (cadre.max.y - z0) * 0.6 - i * 6 * pas }, texte: me.gabarit.replace("{v}", nombreCote(me.z - z0, precision, sep)) });
  });
  out.push({ lignes: [], etiquette: { x: xd + 22 * pas, y: z0 + (cadre.max.y - z0) * 0.6 - mesures.length * 6 * pas }, texte: l.regle });
  return out;
}

/** Valeur d'une cote de contrôle : distance horizontale (plan de masse) entre ses deux sommets ; null = non renseignée. */
export function valeurControle(m: Modele, c: CoteControle): number | null {
  const a = m.racine.sommets[c.a]?.position;
  const b = m.racine.sommets[c.b]?.position;
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : null;
}

/** Référence altimétrique d'une cote de contrôle : ±0,00 = z 0 ; altitude du ±0,00 du projet si elle est déclarée. */
export function referenceControle(m: Modele, zero?: ZeroProjet): { readonly altitude: number | null } {
  return { altitude: altitudeLue(zero, m.annotations?.reglages?.emplacement?.altitude)?.altitude ?? null };
}

/** Cotes de contrôle dessinées sur une vue de dessus : nom et valeur ; un sommet disparu n'est pas dessiné. */
export function dessinerControles(m: Modele, f: Feuille, versVue: (p: { x: number; y: number; z: number }) => P2, pas: number, precision: number, sep: "." | ","): CoteDessinee[] {
  const out: CoteDessinee[] = [];
  for (const c of f.controles ?? []) {
    const v = valeurControle(m, c);
    const sa = m.racine.sommets[c.a];
    const sb = m.racine.sommets[c.b];
    if (v === null || !sa || !sb) continue;
    const d = cote2D(versVue(sa.position), versVue(sb.position), -12 * pas, `${c.nom} : ${nombreCote(v, precision, sep)}`, pas);
    if (d) out.push(d);
  }
  return out;
}
