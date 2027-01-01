import { ErreurCommande, type Effets } from "./commandes/base.js";
import type { ModeleAtelier, Occurrence, OccurrenceQuelconque } from "./modele.js";
import type { Point2 } from "./unites.js";

/**
 * Altitudes propres à chaque sommet d'un solide (rampe, rive, garde-corps de rampe, main courante) : la source les donne
 * par rapport à la base du solide, sous la face basse (`vertexOffsets`) et, parfois, pour la face haute (`topOffsets`).
 * Sans face haute déclarée, la hauteur du solide se porte à la verticale de chaque sommet.
 */
const BAS = "natif:vertexOffsets", HAUT = "natif:topOffsets";
const EPS = 1e-6;

export interface AltitudesSommets {
  /** Face basse et face haute, sommet par sommet, depuis le niveau (décalage de base compris). */
  readonly bas: readonly number[];
  readonly haut: readonly number[];
}

const nombres = (v: unknown, n: number): number[] | null => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as number[]) : null);

/** `null` : la source ne donne pas d'altitude par sommet ; `"non-evaluees"` : elle en donne, mais elles ne décrivent plus ce contour. */
export function altitudesSommets(o: Pick<Occurrence<"solide">, "params" | "proprietes">): AltitudesSommets | null | "non-evaluees" {
  const pBas = o.proprietes[BAS], pHaut = o.proprietes[HAUT];
  if (!pBas && !pHaut) return null;
  const p = o.params, n = p.contour.length, base = p.decalageBase.value;
  if (!p.ferme || p.trous.length || p.depouille || p.inclinaison || p.profilVertical) return "non-evaluees";
  const bas = nombres(pBas?.valeur, n), h = p.hauteur?.value;
  const haut = pHaut ? nombres(pHaut.valeur, n) : bas && h ? bas.map((z) => z + h) : null;
  if (!bas || !haut || haut.some((z, i) => !(z > bas[i]!))) return "non-evaluees";
  return { bas: bas.map((z) => z + base), haut: haut.map((z) => z + base) };
}

interface Plan { readonly a: number; readonly b: number; readonly c: number }

/** Plan z = a·x + b·y + c passant par tous les sommets, ou `null` s'ils ne sont pas dans un même plan. */
function planDe(pts: readonly Point2[], z: readonly number[]): Plan | null {
  const o = pts[0], zo = z[0];
  if (!o || zo === undefined) return null;
  let i = 0, j = 0, aire = 0;
  for (let k = 1; k < pts.length; k++) for (let l = k + 1; l < pts.length; l++) {
    const d = (pts[k]!.x - o.x) * (pts[l]!.y - o.y) - (pts[k]!.y - o.y) * (pts[l]!.x - o.x);
    if (Math.abs(d) > Math.abs(aire)) [i, j, aire] = [k, l, d];
  }
  if (Math.abs(aire) < 1e-9) return null;
  const [ux, uy, uz] = [pts[i]!.x - o.x, pts[i]!.y - o.y, z[i]! - zo], [vx, vy, vz] = [pts[j]!.x - o.x, pts[j]!.y - o.y, z[j]! - zo];
  const a = (uz * vy - vz * uy) / aire, b = (ux * vz - vx * uz) / aire, plan = { a, b, c: zo - a * o.x - b * o.y };
  return pts.every((q, k) => Math.abs(plan.a * q.x + plan.b * q.y + plan.c - z[k]!) < EPS) ? plan : null;
}

/** Pente de la face basse en pourcentage : 0 pour un palier, `null` si elle n'est pas plane. Valeur dérivée, jamais une exigence. */
export function penteSommets(contour: readonly Point2[], a: AltitudesSommets): number | null {
  const p = planDe(contour, a.bas);
  if (!p) return null;
  const pente = 100 * Math.hypot(p.a, p.b);
  return pente < EPS ? 0 : pente;
}

/** Même contour déplacé, tourné, retourné ou agrandi d'un seul facteur : les altitudes restent attachées aux sommets. */
function semblables(a: readonly Point2[], b: readonly Point2[]): boolean {
  if (a.length !== b.length) return false;
  let k: number | null = null;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const la = Math.hypot(a[i]!.x - a[j]!.x, a[i]!.y - a[j]!.y), lb = Math.hypot(b[i]!.x - b[j]!.x, b[i]!.y - b[j]!.y);
    if (la < 1e-9) { if (lb > EPS) return false; continue; }
    k ??= lb / la;
    if (Math.abs(lb - k * la) > EPS * Math.max(1, la)) return false;
  }
  return true;
}

/** Le solide porte-t-il des altitudes par sommet, lisibles ou non ? */
export const aAltitudesSommets = (o: Pick<OccurrenceQuelconque, "proprietes">): boolean => !!(o.proprietes[BAS] || o.proprietes[HAUT]);

/** Altitudes de `source` relues sur le plan de ses faces aux sommets d'un autre contour ; non évaluées si une face n'était pas plane. */
export function altitudesRelues(source: Occurrence<"solide">, contour: readonly Point2[]): Occurrence<"solide">["proprietes"] {
  const proprietes = { ...source.proprietes };
  for (const cle of [BAS, HAUT]) {
    const p = source.proprietes[cle];
    if (!p) continue;
    const z = nombres(p.valeur, source.params.contour.length), plan = z && planDe(source.params.contour, z);
    proprietes[cle] = { ...p, valeur: plan ? contour.map((q) => plan.a * q.x + plan.b * q.y + plan.c) : null };
  }
  return proprietes;
}

/**
 * Après une commande qui a changé le contour d'un solide à altitudes (couper, étirer, ajouter un sommet), ces altitudes sont
 * relues sur les faces du même objet, avant. Un objet créé n'est jamais rapproché d'un autre par ressemblance : la commande
 * qui le crée avec un autre contour (décaler) relit elle-même sa source. Une échelle, uniforme ou non, ne passe pas ici : elle
 * ne change que le plan, chaque sommet garde son altitude.
 */
export function suivreAltitudes(avant: ModeleAtelier, apres: ModeleAtelier, effets: Effets): { etat: ModeleAtelier; effets: Effets } {
  const objets: Record<string, OccurrenceQuelconque> = {};
  for (const id of effets.modifies) {
    const o = apres.objets[id], source = avant.objets[id];
    if (o?.classe !== "solide" || source?.classe !== "solide" || source === o || !aAltitudesSommets(o)) continue;
    // Face haute déclarée sommet par sommet : la hauteur ne la porte pas, la modifier serait sans effet.
    if (o.proprietes[HAUT] && o.params.hauteur?.value !== source.params.hauteur?.value) throw new ErreurCommande("precondition", "hauteur", `${id} : la face haute a ses propres altitudes à chaque sommet, la hauteur ne la change pas`);
    if (source.params.contour === o.params.contour || semblables(source.params.contour, o.params.contour)) continue;
    objets[id] = { ...o, proprietes: { ...o.proprietes, ...altitudesRelues(source, o.params.contour) } };
  }
  return Object.keys(objets).length ? { etat: { ...apres, objets: { ...apres.objets, ...objets } }, effets } : { etat: apres, effets };
}
