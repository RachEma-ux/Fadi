/**
 * Compute Engine, lot B8.4a : caractérisation du graphe de visite avant tout déplacement hors du fil principal (B8.4b,
 * si visé). Un modèle synthétique de deux niveaux (deux rangées de trois locaux par niveau, portes entre voisins, murs
 * rattachés à leur niveau, un escalier attesté) donne un graphe dont les données et les réponses aux requêtes
 * (`contient`, `segmentPraticable`, `trajetLocal`, `obstacle`) sont réduites à une empreinte sha256 qui ne doit pas
 * changer. Même construction que le banc `scripts/bench/planche-visite-bench.mts`, en plus petit.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { poserEscalier } from "./escaliers.js";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { construireGrapheVisite } from "./graphe-visite.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini, rattacherAuNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
function local(m: Modele, numero: string, x: number, y: number, z: number): Modele {
  const sol = ajouterRectangle(m, v3(x, y, z), v3(4, 0, 0), v3(0, 4, 0)).modele;
  const face = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id])!;
  return ok(creerLocal(sol, face, { numero, nom: numero, hauteur: 3 })).modele;
}
function construire(n: number, r: number, c: number): Modele {
  let m = modeleVide();
  const niveaux: string[] = [];
  for (let k = 0; k < n; k++) {
    const nv = ok(ajouterNiveau(m, { nom: `N${k}`, altitude: 3 * k, hauteur: 3 }));
    m = ok(modifierSolFini(nv.modele, nv.id, 0)).modele;
    niveaux.push(nv.id);
  }
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < r; i++) {
      for (let j = 0; j < c; j++) m = local(m, `${k}.${i}.${j}`, 4.2 * j, 6 * i, 3 * k);
      for (let j = 1; j < c; j++) {
        const avant = new Set(Object.keys(m.racine.occurrences));
        const mur = ok(poserMurs(m, [[v3(4.2 * j - 0.1, 6 * i, 3 * k), v3(4.2 * j - 0.1, 6 * i + 4, 3 * k)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
        const rat = rattacherAuNiveau(mur.modele, Object.keys(mur.modele.racine.occurrences).filter((o) => !avant.has(o)), niveaux[k]!);
        if (!("modele" in rat)) throw new Error(rat.erreur);
        m = ok(poserBaie(rat.modele, mur.ids[0]!, { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
      }
    }
  }
  for (let k = 0; k + 1 < n; k++) {
    const y = -10 * (k + 1);
    m = local(m, `E${k}a`, -4, y - 2, 3 * k);
    m = local(m, `E${k}b`, 4, y - 2, 3 * k + 3);
    m = ok(poserEscalier(m, v3(0, y, 3 * k), v3(4, y, 3 * k), { depart: niveaux[k]!, arrivee: niveaux[k + 1]!, largeur: 1, contremarches: 15, paillasse: 0.2 })).modele;
  }
  return m;
}

describe("B8.4a — caractérisation du graphe de visite", () => {
  it("données et réponses aux requêtes identiques (empreinte figée)", () => {
    const g = construireGrapheVisite(construire(2, 2, 3));
    expect(g.locaux).toHaveLength(14);
    expect(g.liaisons.map((l) => l.genre).sort()).toEqual([...Array(8).fill("baie"), "escalier"]);
    expect(g.indisponibilites).toEqual([]);
    const [a, b] = [g.locaux[0]!, g.locaux[1]!];
    const requetes = {
      contient: g.locaux.map((l) => g.contient(l.id, l.centre)),
      segment: g.liaisons.map((l) => g.segmentPraticable([l.de, l.id, l.vers], l.chemin[0]!, l.chemin.at(-1)!)),
      trajet: g.trajetLocal(a.id, a.centre, { ...a.centre, x: a.centre.x + 1.5 }),
      obstacle: [g.obstacle(a.centre, b.centre), g.obstacle(a.centre, { ...a.centre, x: a.centre.x + 0.5 })],
    };
    const donnees = { locaux: g.locaux, liaisons: g.liaisons, indisponibilites: g.indisponibilites, requetes };
    const h = createHash("sha256").update(JSON.stringify(donnees)).digest("hex");
    if (process.env.B84_RELEVER) console.log("EMPREINTE", h, JSON.stringify(requetes).slice(0, 300));
    expect(h).toBe(EMPREINTE);
  });
});

/** Relevée sur main (f6601cbc) avant B8.4. */
const EMPREINTE = "d039e2ea341f3fc78eebb57f82f17996ed97ffef8ca5d6c1c9f871567fafa8ff";

/**
 * Témoin ROUGE d'un constat de B8.4a (21.12.2026), consigné dans la fiche B8 §10 et laissé en attente d'attribution :
 * dans la Planche, un mur posé depuis des arêtes n'est pas rattaché au niveau de travail. Dès que deux niveaux se
 * superposent, chaque porte de ce mur a deux locaux candidats (un par niveau) et la visite la refuse
 * (« raccord-indisponible ») : la porte n'est pas franchissable alors qu'elle est posée au sol du local. Ce témoin
 * passera quand le graphe choisira le local par l'altitude du pied de la baie, ou quand la pose rattachera le mur.
 */
describe("constat B8.4a — porte d'un mur sans niveau entre deux niveaux superposés", () => {
  it.skip("la porte raccorde les deux locaux de son niveau (rouge aujourd'hui : raccord-indisponible)", () => {
    let m = modeleVide();
    const niveaux: string[] = [];
    for (const z of [0, 3]) {
      const nv = ok(ajouterNiveau(m, { nom: `N${z}`, altitude: z, hauteur: 3 }));
      m = ok(modifierSolFini(nv.modele, nv.id, 0)).modele;
      niveaux.push(nv.id);
    }
    for (const z of [0, 3]) { m = local(m, `A${z}`, 0, 0, z); m = local(m, `B${z}`, 4.2, 0, z); }
    const mur = ok(poserMurs(m, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
    const g = construireGrapheVisite(ok(poserBaie(mur.modele, mur.ids[0]!, { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele);
    expect(g.indisponibilites).toEqual([]);
    expect(g.liaisons.map((l) => l.genre)).toEqual(["baie"]);
  });
});

