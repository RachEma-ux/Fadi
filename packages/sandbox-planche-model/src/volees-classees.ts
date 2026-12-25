/**
 * Escaliers dessinés librement puis classés (« Classer l'objet » : IfcStairFlight, IfcSlab LANDING), ou importés d'un IFC
 * avec ces classes. La classe est la déclaration de la personne ; les marches, la pente et l'enchaînement des volées et
 * des paliers sont lus dans les faces réelles. Une volée qui ne rejoint ni un sol ni un palier n'est pas complétée.
 */
import type { Id, Modele } from "./geometrie-libre.js";
import type { FaceVisible } from "./inference.js";
import { add, scale, sub, v3, type Vec3 } from "./vecteur.js";

export interface VoleeClassee {
  readonly occurrence: Id;
  /** Centres des marches, de bas en haut. */
  readonly marches: readonly Vec3[];
  /** Altitude du sol de départ : une hauteur de marche sous la première. */
  readonly bas: number;
  readonly haut: number;
  /** Plus petite hauteur de marche : l'écart toléré pour reconnaître un même sol en vaut la moitié. */
  readonly marche: number;
  /** Un giron avant la première marche, un giron après la dernière. */
  readonly pied: Vec3;
  readonly tete: Vec3;
}

export interface PalierClasse {
  readonly occurrence: Id;
  readonly altitude: number;
  readonly contour: readonly Vec3[];
}

export interface MonteeClassee {
  readonly volees: readonly VoleeClassee[];
  /** Du pied de la première volée à la tête de la dernière. */
  readonly chemin: readonly Vec3[];
}

const estHorizontale = (f: FaceVisible): boolean => f.normale.z > 0.999;

function centreFace(points: readonly Vec3[]): { readonly aire: number; readonly centre: Vec3 } {
  const o = points[0]!;
  let aire = 0, x = 0, y = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    const k = (a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y);
    aire += k; x += k * (a.x - o.x + b.x - o.x); y += k * (a.y - o.y + b.y - o.y);
  });
  return { aire: Math.abs(aire) / 2, centre: aire ? v3(o.x + x / (3 * aire), o.y + y / (3 * aire), o.z) : o };
}

/** Lit les volées et paliers visibles. `faces` doit porter `cheminOccurrence`. */
export function lireVoleesClassees(m: Modele, faces: readonly FaceVisible[]): { readonly volees: readonly VoleeClassee[]; readonly paliers: readonly PalierClasse[]; readonly illisibles: readonly Id[] } {
  const parOccurrence = new Map<string, { occurrence: Id; genre: "volee" | "palier"; faces: FaceVisible[] }>();
  for (const f of faces) {
    const chemin = f.cheminOccurrence;
    if (!chemin?.length) continue;
    let contenu = m.racine;
    chemin.forEach((id, i) => {
      const definition = m.definitions[contenu.occurrences[id]?.definition ?? ""];
      if (!definition) return;
      contenu = definition.contenu;
      const c = definition.classeIfc;
      const genre = c?.classe === "IfcStairFlight" ? "volee" : c?.classe === "IfcSlab" && "predefini" in c && c.predefini === "LANDING" ? "palier" : null;
      if (!genre) return;
      const cle = chemin.slice(0, i + 1).join("/");
      const deja = parOccurrence.get(cle);
      if (deja) deja.faces.push(f);
      else parOccurrence.set(cle, { occurrence: id, genre, faces: [f] });
    });
  }
  const volees: VoleeClassee[] = [], paliers: PalierClasse[] = [], illisibles: Id[] = [];
  for (const { occurrence, genre, faces: siennes } of parOccurrence.values()) {
    const plates = siennes.filter(estHorizontale);
    if (genre === "palier") {
      for (const f of plates) paliers.push({ occurrence, altitude: f.exterieur[0]!.z, contour: f.exterieur });
      continue;
    }
    // Une marche peut être faite de plusieurs faces : même altitude, une seule marche.
    const groupes: { z: number; aire: number; somme: Vec3 }[] = [];
    for (const f of plates) {
      const { aire, centre } = centreFace(f.exterieur);
      const g = groupes.find((x) => Math.abs(x.z - centre.z) <= 1e-4);
      if (g) { g.aire += aire; g.somme = add(g.somme, scale(centre, aire)); }
      else groupes.push({ z: centre.z, aire, somme: scale(centre, aire) });
    }
    const marches = groupes.filter((g) => g.aire > 0).sort((a, b) => a.z - b.z).map((g) => ({ ...scale(g.somme, 1 / g.aire), z: g.z }));
    if (marches.length < 2) { illisibles.push(occurrence); continue; }
    const hauteurs = marches.slice(1).map((p, i) => p.z - marches[i]!.z);
    const marche = Math.min(...hauteurs);
    const plat = (p: Vec3): Vec3 => ({ ...p, z: 0 });
    const premier = marches[0]!, dernier = marches.at(-1)!;
    volees.push({
      occurrence, marches, marche, bas: premier.z - hauteurs[0]!, haut: dernier.z,
      pied: { ...sub(premier, plat(sub(marches[1]!, premier))), z: premier.z - hauteurs[0]! },
      tete: { ...add(dernier, plat(sub(dernier, marches.at(-2)!))), z: dernier.z },
    });
  }
  return { volees, paliers, illisibles };
}

function dansContour(p: Vec3, contour: readonly Vec3[]): boolean {
  let dedans = false;
  contour.forEach((a, i) => {
    const b = contour[(i + 1) % contour.length]!;
    if (a.y <= p.y !== b.y <= p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) dedans = !dedans;
  });
  return dedans;
}

/** Enchaîne les volées par les paliers qui portent la tête de l'une et le pied de la suivante. */
export function monteesClassees(volees: readonly VoleeClassee[], paliers: readonly PalierClasse[]): MonteeClassee[] {
  const suivantes = new Map<VoleeClassee, VoleeClassee[]>();
  for (const v of volees) {
    suivantes.set(v, volees.filter((w) => w !== v && paliers.some((p) => {
      const tolerance = Math.min(v.marche, w.marche) / 2;
      return Math.abs(p.altitude - v.haut) < tolerance && Math.abs(p.altitude - w.bas) < tolerance
        && dansContour(v.tete, p.contour) && dansContour(w.pied, p.contour);
    })));
  }
  const arrivees = new Set([...suivantes.values()].flat());
  const montees: MonteeClassee[] = [];
  const suivre = (chaine: readonly VoleeClassee[]) => {
    const suite = suivantes.get(chaine.at(-1)!)!.filter((v) => !chaine.includes(v));
    if (suite.length) { for (const v of suite) suivre([...chaine, v]); return; }
    montees.push({ volees: chaine, chemin: chaine.flatMap((v) => [v.pied, ...v.marches, v.tete]) });
  };
  for (const v of volees) if (!arrivees.has(v)) suivre([v]);
  return montees;
}
