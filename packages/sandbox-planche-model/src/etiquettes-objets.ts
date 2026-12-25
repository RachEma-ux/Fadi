/**
 * Étiquettes d'objets du lecteur de présentation (F4-010 ; maquettes `familles/C2-Presentation/maquettes/p3/`, vues 2a et
 * 2b) : la porte d'entrée du plan de vol, avec sa façade, et les baies vitrées de chaque local, avec leurs dimensions. Pur.
 *
 * Tout est lu dans le modèle. Le nom d'une façade n'est donné que si le nord est déclaré (Emplacement du dessin) ; sinon
 * l'étiquette dit le niveau du mur. Une baie se rattache à un local quand l'intérieur du mur, à son droit, tombe dedans.
 * Le point est au centre de l'ouverture, au milieu de l'épaisseur du mur.
 */
import type { GenreBaie, Mur } from "./annotations.js";
import { directionNord, estEmplacement } from "./emplacement.js";
import type { FacadeId } from "./facades-communes.js";
import { type Id, type Modele, positionsFace } from "./geometrie-libre.js";
import { locauxTries, mesurerLocal } from "./locaux.js";
import { baseDesBaies, decalages, mursDuModele, segmentDeBaie } from "./murs.js";
import { boiteDuDessin, centrePorte, dansPolygone, planDeVolDe } from "./plan-de-vol.js";
import { type Vec3, v3 } from "./vecteur.js";

export interface ObjetEtiquete {
  readonly nature: "entree" | "baie";
  /** Repère de la baie dans la Planche (P1, F2…). */
  readonly repere: Id;
  readonly genre: GenreBaie;
  /** Mètres. */
  readonly largeur: number;
  readonly hauteur: number;
  readonly niveau: string | null;
  /** « entree » : façade ; `null` sans nord déclaré. */
  readonly facade?: FacadeId | null;
  /** « baie » : le local d'où elle se voit. */
  readonly local?: Id;
}

export interface ObjetPose {
  readonly objet: ObjetEtiquete;
  /** Centre de l'ouverture. */
  readonly point: Vec3;
  /** Direction du mur (unitaire, à plat) : largeur de l'ouverture. */
  readonly axe: Vec3;
}

/** Devant la paroi (m) : à quel local elle donne. */
const DEVANT = 0.1;
/** Un sol de local et le pied des baies de ses murs diffèrent de moins d'un étage (sol fini, seuil). */
const ECART_SOL = 1;
/** De part et d'autre du milieu du mur (m) : la menuiserie d'une ouverture ne cache pas son étiquette. */
const PROFONDEUR_OUVERTURE = 0.6;

function facadeDe(m: Modele, normale: Vec3): FacadeId | null {
  const e = m.annotations?.reglages?.emplacement;
  if (!estEmplacement(e)) return null;
  const n = directionNord(e.nord);
  const nord = normale.x * n.x + normale.y * n.y;
  const est = normale.x * n.y - normale.y * n.x;
  if (Math.abs(nord) >= Math.abs(est)) return nord >= 0 ? "nord" : "sud";
  return est >= 0 ? "est" : "ouest";
}

/** L'ouverture touche-t-elle encore le rayon à cet endroit ? Repère de l'ouverture : x le long du mur, y à travers, z vers le haut. */
export function dansOuverture(o: Pick<ObjetEtiquete, "largeur" | "hauteur">, q: Vec3): boolean {
  return Math.abs(q.x) <= o.largeur / 2 && Math.abs(q.z) <= o.hauteur / 2 && Math.abs(q.y) <= PROFONDEUR_OUVERTURE;
}

function centreOuverture(m: Modele, w: Mur, b: { distance: number; largeur: number; hauteur: number; allege: number }): { point: Vec3; axe: Vec3 } | null {
  const s = segmentDeBaie(w, b.distance, b.largeur);
  if (!s) return null;
  const { g, d } = decalages(w);
  const t = (s.s0 + s.s1) / 2, c = (g + d) / 2;
  return { point: v3(s.a.x + s.u.x * t - s.u.y * c, s.a.y + s.u.y * t + s.u.x * c, baseDesBaies(m, w).z + b.allege + b.hauteur / 2), axe: v3(s.u.x, s.u.y, 0) };
}

export function objetsDeLaScene(m: Modele): ObjetPose[] {
  const r: ObjetPose[] = [];
  const murs = mursDuModele(m);
  const niveauDe = (w: Mur) => {
    const id = m.racine.occurrences[w.occurrence]?.niveau;
    return (id ? m.annotations?.niveaux?.[id]?.nom : undefined) ?? null;
  };
  const boite = boiteDuDessin(m);
  const entree = planDeVolDe(m)?.plans.find((p) => p.nature === "entree")?.entree;
  const mur = entree && murs.find((w) => w.id === entree.mur);
  const porte = mur?.baies?.find((b) => b.id === entree!.baie);
  const pose = entree && boite && centrePorte(m, entree, v3((boite.min.x + boite.max.x) / 2, (boite.min.y + boite.max.y) / 2, 0));
  const ouverture = mur && porte && centreOuverture(m, mur, porte);
  if (mur && porte && pose && ouverture) {
    r.push({
      objet: { nature: "entree", repere: porte.id, genre: porte.genre, largeur: porte.largeur, hauteur: porte.hauteur, niveau: niveauDe(mur), facade: facadeDe(m, pose.normale) },
      ...ouverture,
    });
  }
  const locaux = locauxTries(m).flatMap((l) => {
    const me = mesurerLocal(m, l);
    const f = m.racine.faces[l.face];
    return me.etat === "ferme" && me.altitude !== null && f ? [{ id: l.id, altitude: me.altitude, contour: positionsFace(m.racine, f) }] : [];
  });
  if (locaux.length === 0) return r;
  for (const w of murs)
    for (const b of w.baies ?? []) {
      if (b.genre !== "fenetre" && b.genre !== "porte-fenetre") continue;
      const s = segmentDeBaie(w, b.distance, b.largeur);
      const ouverture = centreOuverture(m, w, b);
      if (!s || !ouverture) continue;
      const t = (s.s0 + s.s1) / 2;
      const base = baseDesBaies(m, w).z;
      const { g, d } = decalages(w);
      for (const cote of [g + DEVANT, d - DEVANT]) {
        const x = s.a.x + s.u.x * t - s.u.y * cote;
        const y = s.a.y + s.u.y * t + s.u.x * cote;
        const l = locaux.find((q) => Math.abs(q.altitude - base) < ECART_SOL && dansPolygone(x, y, q.contour.exterieur) && !q.contour.trous.some((h) => dansPolygone(x, y, h)));
        if (l) r.push({ objet: { nature: "baie", repere: b.id, genre: b.genre, largeur: b.largeur, hauteur: b.hauteur, niveau: niveauDe(w), local: l.id }, ...ouverture });
      }
    }
  return r;
}
