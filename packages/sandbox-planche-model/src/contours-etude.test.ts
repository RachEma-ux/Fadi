import { describe, expect, it } from "vitest";
import {
  airePolygone, ajouterSegments, boiteOccurrence, contourDansDessin, contoursEtudePoses, depuisDessin, eclater, estMarqueSite, CLE_CONTOURS_ETUDE, lireModelePlanche, modeleVide,
  placementContours, poserContoursEtude, verrouillerOccurrences, type Emplacement, type Modele,
} from "./index.js";

/** Position fictive, au large ; nord du dessin tourné. */
const E: Emplacement = { latitude: 30.001, longitude: -27.999, nord: 12.5, nordStatut: "estimee" };
const A = [[-27.9992, 30.0008], [-27.9988, 30.0008], [-27.9988, 30.0011], [-27.9992, 30.0011]] as const;
const B = [[-27.9988, 30.0008], [-27.9984, 30.0008], [-27.9984, 30.0012], [-27.9986, 30.0013], [-27.9988, 30.0012]] as const;
const INFO = { etude: "7", revision: 3, placement: "cale", insereLe: "2026-12-25T20:00:00.000Z" } as const;
const variantes = [{ nom: "Variante A", contours: [contourDansDessin(E, A)] }, { nom: "Variante B", contours: [contourDansDessin(E, B)] }];

/** Lecture inverse : la règle de Studio 05 (boucles d'arêtes de la racine, puis `depuisDessin`), pour une seule boucle. */
function relire(m: Modele): [number, number][] {
  const aretes = Object.values(m.racine.aretes), sommets = m.racine.sommets;
  const suite = [aretes[0]!.a];
  for (let vue = null as string | null; suite.length <= aretes.length;) {
    const ici = suite.at(-1)!;
    const a = aretes.find((x) => x.id !== vue && (x.a === ici || x.b === ici))!;
    vue = a.id;
    suite.push(a.a === ici ? a.b : a.a);
  }
  expect(suite.at(-1)).toBe(suite[0]);
  return suite.slice(1).map((id) => { const p = sommets[id]!.position; return [...depuisDessin(E, p.x, p.y)] as [number, number]; });
}

describe("Contours d'une étude de site posés dans la Planche", () => {
  it("ne cale que sur un nord dont le statut est choisi", () => {
    expect([placementContours(E), placementContours({ latitude: 30, longitude: -28, nord: 0 }), placementContours(null)]).toEqual(["cale", "centre", "centre"]);
  });

  it("pose un seul groupe verrouillé, un sous-groupe par variante, sans rien toucher d'autre", () => {
    const avant = ajouterSegments(modeleVide(), [[{ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }]]).modele;
    const r = poserContoursEtude(avant, variantes, "Étude, révision 3", INFO)!;
    expect(r.contours).toBe(2);
    expect(r.modele.racine.aretes).toEqual(avant.racine.aretes);
    const o = r.modele.racine.occurrences[r.occurrence]!;
    expect([Object.keys(r.modele.racine.occurrences).length, o.verrouille]).toEqual([1, true]);
    const d = r.modele.definitions[o.definition]!;
    expect(d.nom).toBe("Étude, révision 3");
    const sous = Object.values(d.contenu.occurrences).map((x) => r.modele.definitions[x.definition]!);
    // Les deux variantes partagent un côté : aucun trait n'est coupé ni confondu.
    expect(sous.map((x) => [x.nom, Object.keys(x.contenu.aretes).length, Object.keys(x.contenu.faces).length]).sort()).toEqual([["Variante A", 4, 0], ["Variante B", 5, 0]]);
    expect(contoursEtudePoses(r.modele)).toEqual([{ occurrence: r.occurrence, info: INFO }]);
    expect(contoursEtudePoses(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!)).toHaveLength(1);
    expect(boiteOccurrence(r.modele, r.occurrence)!.min.z).toBe(0);
  });

  it("ajoute une seconde insertion à côté, sans remplacer la première", () => {
    const un = poserContoursEtude(modeleVide(), variantes, "Révision 3", INFO)!;
    const deux = poserContoursEtude(un.modele, variantes, "Révision 4", { ...INFO, revision: 4 })!;
    expect(contoursEtudePoses(deux.modele).map((x) => x.info.revision).sort()).toEqual([3, 4]);
    expect(deux.modele.racine.occurrences[un.occurrence]).toEqual(un.modele.racine.occurrences[un.occurrence]);
  });

  it("porte la marque du site : ces contours ne partent pas avec un dessin montré sans son site", () => {
    expect(estMarqueSite(CLE_CONTOURS_ETUDE)).toBe(true);
  });

  it("ne pose rien sans contour lisible", () => {
    expect(poserContoursEtude(modeleVide(), [{ nom: "A", contours: [] }, { nom: "B", contours: [[[0, 0], [1, 1]]] }], "Vide", INFO)).toBeNull();
  });

  it("aller et retour : dissocié puis relu dans le même repère, chaque contour revient au même lieu", () => {
    for (const [nom, attendu] of [["Variante A", A], ["Variante B", B]] as const) {
      const r = poserContoursEtude(modeleVide(), variantes, "Étude", INFO)!;
      const ouvert = eclater(verrouillerOccurrences(r.modele, [r.occurrence], false).modele, r.occurrence).modele;
      const o = Object.values(ouvert.racine.occurrences).find((x) => ouvert.definitions[x.definition]!.nom === nom)!;
      const relu = relire(eclater(ouvert, o.id).modele);
      expect(relu).toHaveLength(attendu.length);
      // 1e-8 degré : environ un millimètre.
      for (const [lon, lat] of attendu) expect(relu.some(([x, y]) => Math.abs(x - lon) < 1e-8 && Math.abs(y - lat) < 1e-8)).toBe(true);
    }
  });

  it("mesure un polygone, vides déduits", () => {
    const carre = (n: number) => [[0, 0], [n, 0], [n, n], [0, n]] as const;
    expect(airePolygone([carre(10), carre(2)])).toBe(96);
  });
});
