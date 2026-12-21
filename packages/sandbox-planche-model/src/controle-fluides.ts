/** F21.5.3 · même calcul face contre face que la commande de Coordination.
 * Seule une qualification explicite du porteur autorise le contrôle.
 */
import { type Modele } from "./geometrie-libre.js";
import { scene } from "./outils/selection.js";
import { collisionsEntreObjets, normaleNewell, type FacePlacee } from "./intersections-extensions.js";
import { add, sub, scale, cross, normalize, AXE_Z, type Vec3 } from "./vecteur.js";
import { bilanFluides, type SectionFluide, type Fluides, type BoutFluide } from "./fluides.js";

import { positionBout, traceConduit } from "./trace-conduits.js";
import { fluidesDuModele } from "./commandes-fluides.js";

function facesFluides(f: Fluides) {
  const faces: FacePlacee[] = [];
  const nonEvalues: string[] = [];
  for (const c of f.conduits) {
    const points = traceConduit(f, c).chemin;
    const s = c.section;
    const l = s.forme === "tuyau" ? s.diametre : s.largeur;
    const h = s.forme === "tuyau" ? s.diametre : s.hauteur;
    if (!l || !h || points.some(p => p.z === null)) {
      nonEvalues.push(c.id);
      continue;
    }
    const face = (exterieur: Vec3[]) => faces.push({
      id: c.id + "/" + faces.length, chemin: [c.id], exterieur, trous: [], normale: normaleNewell(exterieur),
    });
    for (let i = 1; i < points.length; ++i) {
      const a = points[i - 1]!, b = points[i]!;
      if (a.z === null || b.z === null) continue;
      const debut = { ...a, z: a.z }, fin = { ...b, z: b.z };
      const axe = normalize(sub(fin, debut));
      const largeur = normalize(cross(AXE_Z, axe)), hauteur = normalize(cross(axe, largeur));
      // Tessellation du cercle pour le noyau polygonal. Les dimensions viennent exclusivement de la saisie.
      const contour = s.forme === "tuyau"
        ? Array.from({length: 48}, (_, j) => [Math.cos(j * Math.PI / 24), Math.sin(j * Math.PI / 24)] as const)
        : [[1,1], [-1,1], [-1,-1], [1,-1]] as const;
      const section = (point: Vec3) => contour.map(([x,y]) => add(point, add(scale(largeur,x*l/2000), scale(hauteur,y*h/2000))));
      const u = section(debut), v = section(fin);
      face([...u].reverse());
      face(v);
      for (let j = 0; j < u.length; ++j) {
        const k = (j + 1) % u.length;
        face([u[j]!, u[k]!, v[k]!, v[j]!]);
      }
    }
  }
  return { faces, nonEvalues };
}

export function coordinationFluides(m: Modele, porteurs: ReadonlySet<string>) {
  const f = m.annotations?.fluides;
  if (!f || !porteurs.size) return null;
  const { faces, nonEvalues } = facesFluides(f);
  const conduits = new Set(faces);
  for (const el of scene(m)) {
    if (el.genre === "face" && el.chemin.some(id => porteurs.has(id))) {
      faces.push({ id:el.id, chemin:el.chemin, exterieur:el.exterieur, trous:el.trous, normale:el.normale });
    }
  }
  if (conduits.size === faces.length) return null;
  const r = collisionsEntreObjets(faces, x => conduits.has(x) ? "conduit/" + x.chemin[0]! : null,
    x => conduits.has(x) ? null : x.chemin.find(id => porteurs.has(id)) ?? null);
  return { traversees: r.collisions.map(c => ({conduit:c.a.slice("conduit/".length),porteur:c.b})), nonEvalues, tronque:r.tronque };
}

/** Seuls les composants explicitement déclarés porteurs sont retenus.
 * Aucune déduction à partir du nom, de la forme ou de la famille. */
export function porteursDeclares(m: Modele): Set<string> {
  const ids = new Set<string>();
  for (const contexte of [m.racine, ...Object.values(m.definitions).map(d => d.contenu)]) {
    for (const o of Object.values(contexte.occurrences)) {
      const jeux = m.definitions[o.definition]?.proprietesIfc;
      if (jeux?.some(j => j.proprietes.some(p => p.nom === "LoadBearing" && p.genre === "booleen" && p.valeur === true))) ids.add(o.id);
    }
  }
  return ids;
}

type Controle =
  | { genre: "port-libre"; bout: BoutFluide }
  | { genre: "sections-differentes" | "section-inconnue"; bout: BoutFluide; sections: SectionFluide[] }
  | { genre: "contre-pente" | "pente-inconnue" | "geometrie-incomplete"; conduit: string }
  | { genre: "traversee"; conduit: string; porteur: string }
  | { genre: "coordination-absente" | "coordination-tronquee" };

function dimensionsConnues(s: SectionFluide) {
  return s.forme === "tuyau" ? s.diametre !== null : s.largeur !== null && s.hauteur !== null;
}

/** Les contrôles portent seulement sur les raccords explicites, jamais sur les croisements en plan. */
export function controleFluides(m: Modele) {
  const f = fluidesDuModele(m);
  const coordination = f.conduits.length ? coordinationFluides(m, porteursDeclares(m)) : null;
  const bilan = bilanFluides(f, coordination?.traversees ?? null);
  const constats: Controle[] = [];
  const raccords = new Map<string, { bout: BoutFluide; sections: SectionFluide[] }>();
  const cle = (b: BoutFluide) => "port" in b ? JSON.stringify([b.equipement,b.port]) : JSON.stringify([b.piquage]);
  const ecoulement = new Set(f.reseaux.filter(r => r.ecoulement).map(r => r.id));
  for (const c of f.conduits) {
    for (const bout of [c.depart, c.arrivee]) {
      const id = cle(bout);
      if (!raccords.has(id)) {
        const p = positionBout(f, bout);
        raccords.set(id, { bout, sections: p && "section" in p && p.section ? [p.section] : [] });
      }
      raccords.get(id)!.sections.push(c.section);
    }
    if (ecoulement.has(c.reseau) && c.pente === null) constats.push({ genre: "pente-inconnue", conduit: c.id });
  }
  const ecarts = new Set<string>();
  for (const constat of bilan.constats) {
    if (constat.genre === "port-libre") constats.push({ genre: constat.genre, bout: constat });
    else if (constat.genre === "sections-differentes") {
      const id = cle(constat.bout);
      ecarts.add(id);
      constats.push({ ...constat, sections: raccords.get(id)!.sections.filter(dimensionsConnues) });
    } else constats.push(constat);
  }
  for (const [id, { bout, sections }] of raccords) {
    if (!ecarts.has(id) && (sections.length < 2 || !sections.every(dimensionsConnues))) {
      constats.push({ genre: "section-inconnue", bout, sections });
    }
  }
  if (!coordination && f.conduits.length) constats.push({ genre: "coordination-absente" });
  if (coordination?.tronque) constats.push({ genre: "coordination-tronquee" });
  for (const conduit of coordination?.nonEvalues ?? []) constats.push({ genre: "geometrie-incomplete", conduit });
  return constats;
}
