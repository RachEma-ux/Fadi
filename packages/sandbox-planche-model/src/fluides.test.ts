import { controleFluides } from "./controle-fluides.js";
import { appliquerCommandeFluide, preparerEquipementFluide } from "./commandes-fluides.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { csvNomenclatureElectrique } from "./nomenclature-electrique.js";
import { describe, expect, it } from "vitest";
import { axeFluide, bilanFluides, lignesCsvFluides, nomPortFluide, piquerConduit, rangsFluides, type Fluides, type ConduitFluide, type PortFluide } from "./fluides.js";

const section = { forme: "tuyau", diametre: 42 } as const;
const port = (id: string, x: number, y: number): PortFluide => ({ id, x, y, section: null });
const bout = (port: string) => ({ equipement: "A", port });
const conduit: ConduitFluide = {
  id: "c", reseau: "r", section, depart: bout("a"), arrivee: bout("b"), coins: [], altitude: 0, pente: 0,
};
const modele: Fluides = {
  reseaux: [{ id: "r", nom: "R", nature: "Essai", couleur: "#123456", ecoulement: true }],
  equipements: [{ id: "A", origine: { genre: "composant", instance: "i" }, ports: [port("a", 0, 0), port("b", 4, 0), port("c", 2, 3)] }],
  piquages: [], conduits: [conduit],
};
const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }];

describe("F21.5 · fluides", () => {
  it("dérive uniquement les changements de direction et utilise l'abscisse cumulée", () => {
    const a = axeFluide(points, 0, -10);
    expect(a.coudes).toBe(1);
    expect(a.chemin.at(-1)?.z).toBeCloseTo(-0.7);
    expect(a.longueur).toBeCloseTo(Math.hypot(7, 0.7));
  });
  it("distingue zéro et absence de mesures", () => {
    expect(axeFluide(points, null, 0)).toMatchObject({ longueur: 7 });
    expect(axeFluide(points, null, 0).chemin.every(p => p.z === null)).toBe(true);
    expect(axeFluide(points, 0, null).chemin.map(p => p.z)).toEqual([0, null, null, null]);
    expect(axeFluide(points, 0, null).longueur).toBeNull();
  });
  it("ne modifie pas le modèle et sépare absence de contrôle et absence de collision", () => {
    const avant = JSON.stringify(modele);
    const bilan = bilanFluides(modele, null);
    expect(bilan.coordinationEvaluee).toBe(false);
    expect(bilan.constats).toEqual([{ genre: "port-libre", ...bout("c") }]);
    expect(bilanFluides(modele, []).coordinationEvaluee).toBe(true);
    expect(bilanFluides(modele, [{ conduit: "c", porteur: "P" }]).constats).toContainEqual({ genre: "traversee", conduit: "c", porteur: "P" });
    expect(JSON.stringify(modele)).toEqual(avant);
  });
  it("signale la montée dans le sens du tracé seulement pour un écoulement déclaré", () => {
    const f = { ...modele, conduits: [{ ...conduit, pente: 1 }] };
    expect(bilanFluides(f, null).constats).toContainEqual({ genre: "contre-pente", conduit: "c" });
    expect(bilanFluides({ ...f, reseaux: f.reseaux.map(r => ({ ...r, ecoulement: false })) }, null).constats).toHaveLength(1);
  });
  it("compte un té par piquage, conserve le total incomplet et signale un écart de section une fois", () => {
    const t = { piquage: "t" };
    const f = { ...modele, piquages: [{ id: "t", x: 2, y: 0 }], conduits: [
      { ...conduit, arrivee: t }, { ...conduit, id: "d", depart: t, pente: null },
      { ...conduit, id: "e", depart: t, arrivee: bout("c"), section: { ...section, diametre: 56 } },
    ] };
    const b = bilanFluides(f, null);
    expect(b.tes.get("r")).toBe(1);
    expect(lignesCsvFluides(f)).toContain('"Fluides";"R";"Té";"Raccord 1";1;;"piquage"');
    const fluides = {...f, conduits:f.conduits.map(c => c.id === "d" ? {...c,section:{...section,diametre:null}} : c)};
    const m = modifierAnnotations(modeleVide(), a => { a.fluides = fluides; }).modele;
    expect(controleFluides(m).filter(c => "bout" in c && "piquage" in c.bout).map(c => c.genre))
      .toEqual(["sections-differentes","section-inconnue"]);
    expect(b.lignes).toMatchObject([{ nombre: 2, longueur: null }, { nombre: 1, longueur: 3 }]);
    expect(b.constats).toEqual([{ genre: "sections-differentes", bout: t }]);
    expect(bilanFluides({ ...f, conduits: f.conduits.map(c => c.id === "e" ? { ...c, section: { ...section, diametre: null } } : c) }, null).constats).toEqual([]);
  });
  it("refuse les segments nuls, les ports perdus et les sections invalides", () => {
    expect(() => axeFluide([{ x: 0, y: 0 }, { x: 0, y: 0 }], null, null)).toThrow();
    for (const c of [{ ...conduit, arrivee: bout("absent") }, { ...conduit, section: { ...section, diametre: -1 } }]) {
      expect(() => bilanFluides({ ...modele, conduits: [c] }, null)).toThrow();
    }
  });
});

it("exporte sept colonnes, protège les noms saisis et garde les valeurs absentes", () => {
  const f = { ...modele, reseaux: modele.reseaux.map(r => ({ ...r, nom: '=A;"B"' })),
    conduits: [{ ...conduit, pente: null, section: { ...section, diametre: null } }] };
  expect(lignesCsvFluides(f)).toEqual(['"Fluides";"\'=A;""B""";"Tuyau Ø non évaluée";"Conduit 1";1;"non évaluée";"tracé"']);
});

it("scinde au piquage explicite sans déplacer la conduite ni inventer l’altitude de la branche", () => {
  const f = { ...modele, conduits: [{ ...conduit, altitude: 0, pente: -5 }] };
  const branche = { id: "d", arrivee: bout("c"), coins: [], section, altitude: null, pente: null };
  const g = piquerConduit(f, "c", 0, 0.5, "t", "suite", branche);
  expect(g.conduits.map(c => c.altitude)).toEqual([0, -0.1, null]);
  expect(g.piquages).toEqual([{ id: "t", x: 2, y: 0 }]);
  expect(bilanFluides(g, null).tes.get("r")).toBe(1);
  expect(f.conduits).toHaveLength(1);
  expect(() => piquerConduit(f, "c", 0, 1, "t", "suite", branche)).toThrow();
});

it("relit la Planche, rejoue et annule le delta sans modifier les anciens CSV", () => {
  const a = modeleVide();
  const b = modifierAnnotations(a, an => { an.fluides = modele; }).modele;
  expect(lireModelePlanche(JSON.parse(JSON.stringify(b)))?.annotations?.fluides).toEqual(modele);
  const delta = differencePlanche(a, b)!;
  expect(estDeltaPlanche(delta)).toBe(true);
  expect(appliquerDeltaPlanche(a, delta).annotations?.fluides).toEqual(modele);
  expect(appliquerDeltaPlanche(b, differencePlanche(b, a)!).annotations?.fluides).toBeUndefined();
  expect(csvNomenclatureElectrique(b)).toContain(csvNomenclatureElectrique(a) + '"Fluides"');
  const invalide = { fluides: { ...modele, equipements: [] } };
  expect(lireModelePlanche({ ...b, annotations: { ...b.annotations, ...invalide } })).toBeNull();
  expect(estDeltaPlanche({ annotations: invalide })).toBe(false);
});

it("garde le modèle d’origine en cas de refus et rend chaque commande réversible", () => {
  const vide = modeleVide();
  const refus = appliquerCommandeFluide(vide, { action: "conduit", valeur: conduit });
  expect(refus.ok).toBe(false);
  expect(refus.modele).toBe(vide);
  const r = appliquerCommandeFluide(vide, { action: "reseau", valeur: modele.reseaux[0]! });
  expect(appliquerCommandeFluide(r.modele, { action: "equipement", valeur: modele.equipements[0]! }).ok).toBe(false);
  const e = appliquerCommandeFluide(r.modele, { action: "equipement", valeur: {
    origine: { genre: "equipement", element: "fixture", version: 1, source: "fichier d’essai" },
    ports: modele.equipements[0]!.ports,
  } });
  if (!r.ok || !e.ok) throw new Error("création refusée");
  const c = appliquerCommandeFluide(e.modele, { action: "conduit", valeur: {
    ...conduit, reseau: r.id, depart: { equipement: e.id, port: "a" }, arrivee: { equipement: e.id, port: "b" },
  } });
  if (!c.ok) throw new Error("tracé refusé");
  const t = appliquerCommandeFluide(c.modele, { action: "piquage", cible: c.id, segment: 0, fraction: 0.5,
    valeur: { section, altitude: null, pente: null, coins: [], arrivee: { equipement: e.id, port: "c" } } });
  expect(t.ok).toBe(true);
  expect(t.modele.annotations?.fluides?.conduits).toHaveLength(3);
  const retour = appliquerDeltaPlanche(t.modele, differencePlanche(t.modele, c.modele)!);
  // Le lecteur générique matérialise la table facultative des scènes vides.
  expect(retour.annotations?.fluides).toEqual(c.modele.annotations?.fluides);
  expect(retour.prochainId).toEqual(c.modele.prochainId);
  expect(differencePlanche(retour, c.modele)).toBeNull();
});

it("conserve les ports sourcés après rotation et laisse une altitude absente non évaluée", () => {
  const element = {
    genre: "equipement" as const, id: "eq", source: "Fichier test", nom: "Essai", version: 2,
    parametres: { largeur: 1, profondeur: 1, hauteur: 1, ports: [{ id: "p", x: 1, y: 0, z: 0.5 }] },
  };
  const e = preparerEquipementFluide(element, { x: 2, y: 3, z: null }, Math.PI / 2);
  expect(e.ports).toEqual([{ id: "p", x: 2, y: 4, z: null, section: null }]);
  expect(e.origine).toMatchObject({ element: "eq", source: "Fichier test", version: 2 });
  expect(preparerEquipementFluide(element, { x: 2, y: 3, z: 0 }, 0).ports[0]?.z).toBe(0.5);
});

it("distingue les réseaux homonymes et ne cite que les conduits coudés sur la ligne des coudes", () => {
  const lignes = lignesCsvFluides({...modele, reseaux:[...modele.reseaux,{...modele.reseaux[0]!,id:"bis"}],
    conduits:[conduit,{...conduit,id:"d",coins:[{x:2,y:1}]},{...conduit,id:"e",reseau:"bis"}]});
  expect(lignes[0]).toContain('"R (1)";"Tuyau Ø 42 mm";"Conduit 1, Conduit 2";2;');
  expect(lignes[1]).toContain('"R (1)";"Coude Tuyau Ø 42 mm";"Conduit 2";1;');
  expect(lignes[2]).toContain('"R (2)";"Tuyau Ø 42 mm";"Conduit 3";1;');
});

it("numérote dans l'ordre de création, quel que soit le rangement, et garde un port distinct d'un autre", () => {
  const f = { ...modele, conduits: ["fluide12", "fluide3", "fluide9"].map(id => ({ ...conduit, id })),
    equipements: [{ ...modele.equipements[0]!, ports: [port("a", 0, 0), port("b", 4, 0), port("B", 2, 3), port("eau", 1, 1)] }] };
  expect([...rangsFluides(f).conduits]).toEqual([["fluide3", 1], ["fluide9", 2], ["fluide12", 3]]);
  expect(["a", "b", "B", "eau"].map(p => nomPortFluide(f, "A", p))).toEqual(["A", "b", "B", "eau"]);
});
