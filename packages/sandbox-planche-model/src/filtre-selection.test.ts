/** F05, lot 1 : Filtrer la sélection — comptes par type, état, matière et balise ; garder et retirer ; faces retournées. */
import { describe, expect, it } from "vitest";
import { compterPourFiltre, facesRetournees, filtrerSelection, typesDeLaSelection } from "./filtre-selection.js";
import { type Modele, adoucirAretes, ajouterRectangle, appliquer, contexte, copier, grouper, inverserFaces, masquerEntites, modeleVide, modifierAnnotations, peindreFaces, pousserTirer, rotation, verrouillerOccurrences } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

/** Pavé fermé de 1 × 1 × 1 m posé en `x` (6 faces, 12 arêtes), à la racine. */
function pave(m: Modele, x: number): Modele {
  const avant = new Set(Object.keys(m.racine.faces));
  m = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const face = Object.keys(m.racine.faces).find((k) => !avant.has(k))!;
  return pousserTirer(m, face, 1).modele;
}
const nouveaux = (m: Modele, avant: Set<string>) => [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)].filter((k) => !avant.has(k));
const tout = (m: Modele) => [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes), ...Object.keys(m.racine.occurrences)];

/** Un pavé libre, un groupe « Table » et un composant posé deux fois ; balise « Mobilier » sur les objets. */
function scene(): { m: Modele; groupe: string; composants: string[] } {
  let m = modifierAnnotations(modeleVide(), (a) => {
    a.balises["b1"] = { id: "b1", nom: "Mobilier", couleur: "#c0392b", visible: true };
    a.materiaux["m1"] = { id: "m1", nom: "Chêne", couleur: "#b5835a" };
  }).modele;
  m = pave(m, 0);
  let avant = new Set(tout(m));
  m = pave(m, 3);
  const g = grouper(m, nouveaux(m, avant), { nom: "Table" });
  m = g.modele;
  avant = new Set(tout(m));
  m = pave(m, 6);
  const k = grouper(m, nouveaux(m, avant), { nom: "Chaise", genre: "composant" });
  m = copier(k.modele, [k.occurrence], v3(0, 3, 0)).modele;
  const composants = Object.keys(m.racine.occurrences).filter((id) => id !== g.occurrence);
  return { m, groupe: g.occurrence, composants };
}

describe("Filtrer la sélection (F05, lot 1)", () => {
  it("n’inverse pas le diagnostic d’une petite coque géoréférencée", () => {
    const a = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(0.01, 0, 0), v3(0, 0.01, 0)).modele;
    const m = pousserTirer(a, Object.keys(a.racine.faces)[0]!, 0.01).modele;
    const selection = Object.keys(m.racine.faces);
    expect(selection).toHaveLength(6);
    const face = selection[2]!;
    const inversee = inverserFaces(m, [face]).modele;
    // Coordonnées locales à la racine d’une géométrie importée, et non un simple décalage d’affichage.
    const tourner = rotation(v3(0, 0, 0), v3(1, 2, 3), 0.713);
    const sommets = Object.fromEntries(Object.entries(inversee.racine.sommets).map(([id, s]) => {
      const p = appliquer(tourner, s.position);
      return [id, { ...s, position: v3(p.x + 4_500_000, p.y + 3_600_000, p.z + 700) }];
    }));
    const lointaine = { ...inversee, racine: { ...inversee.racine, sommets } };
    const critere = { genre: "etat", etat: "retournees" } as const;
    expect(filtrerSelection(inversee, selection, critere, true)).toEqual([face]);
    expect(filtrerSelection(lointaine, selection, critere, true)).toEqual([face]);
    expect(filtrerSelection(lointaine, selection, critere, false)).toEqual(selection.filter((id) => id !== face));
    expect(compterPourFiltre(lointaine, selection).etats.retournees).toBe(1);
  });

  it("compte la sélection par type, sans compter deux fois ni les identifiants inconnus", () => {
    const { m } = scene();
    const sel = [...tout(m), "inconnu", Object.keys(m.racine.faces)[0]!];
    const c = compterPourFiltre(m, sel);
    expect(c.types).toMatchObject({ faces: 6, aretes: 12, groupes: 1, composants: 2, cotes: 0, textes: 0, guides: 0, plans: 0 });
    expect(c.total).toBe(21);
    expect(typesDeLaSelection(m, sel)).toBe(4);
    expect(typesDeLaSelection(m, Object.keys(m.racine.faces))).toBe(1);
  });

  it("garde ou retire un type d'un geste, dans l'ordre de la sélection", () => {
    const { m, groupe, composants } = scene();
    const sel = tout(m);
    expect(filtrerSelection(m, sel, { genre: "type", type: "composants" }, true)).toEqual(composants);
    const sans = filtrerSelection(m, sel, { genre: "type", type: "aretes" }, false);
    expect(sans).toEqual([...Object.keys(m.racine.faces), groupe, ...composants]);
  });

  it("compte et filtre par matière (par défaut comprise) et par balise (sans balise comprise)", () => {
    const { m: m0, groupe, composants } = scene();
    const faces = Object.keys(m0.racine.faces);
    const m = peindreFaces(m0, faces.slice(0, 2), "m1").modele;
    const sel = [...faces, groupe, ...composants];
    const c = compterPourFiltre(m, sel);
    expect(c.materiaux).toEqual([
      { id: "m1", elements: 2, faces: 2, objets: 0 },
      { id: null, elements: 7, faces: 4, objets: 3 },
    ]);
    expect(c.balises).toEqual([{ id: null, elements: 9, faces: 6, objets: 3 }]);
    expect(filtrerSelection(m, sel, { genre: "materiau", materiau: "m1" }, true)).toEqual(faces.slice(0, 2));
    expect(filtrerSelection(m, sel, { genre: "materiau", materiau: null }, false)).toEqual(faces.slice(0, 2));
    expect(filtrerSelection(m, sel, { genre: "balise", balise: null }, false)).toEqual([]);
  });

  it("compte les états : masqués, verrouillés, adoucis", () => {
    const { m: m0, groupe, composants } = scene();
    const aretes = Object.keys(m0.racine.aretes);
    let m = verrouillerOccurrences(m0, [groupe], true).modele;
    m = adoucirAretes(m, aretes.slice(0, 3), true).modele;
    m = masquerEntites(m, [composants[0]!]).modele;
    const c = compterPourFiltre(m, tout(m));
    expect(c.etats).toMatchObject({ masques: 1, verrouilles: 1, adoucis: 3, retournees: 0 });
    expect(filtrerSelection(m, tout(m), { genre: "etat", etat: "adoucis" }, true)).toEqual(aretes.slice(0, 3));
  });

  it("repère les faces retournées d'une coque fermée, jamais celles d'une coque ouverte", () => {
    let m = pave(modeleVide(), 0);
    const faces = Object.keys(m.racine.faces);
    expect(facesRetournees(contexte(m)).size).toBe(0);
    m = inverserFaces(m, [faces[2]!]).modele;
    expect([...facesRetournees(contexte(m))]).toEqual([faces[2]]);
    expect(compterPourFiltre(m, faces).etats.retournees).toBe(1);
    expect(filtrerSelection(m, faces, { genre: "etat", etat: "retournees" }, false)).toEqual(faces.filter((f) => f !== faces[2]));
    // Toutes retournées : la coque entière regarde vers l'intérieur.
    m = inverserFaces(m, faces).modele;
    expect(facesRetournees(contexte(m)).size).toBe(5);
    // Un rectangle seul (coque ouverte) n'a pas d'extérieur.
    const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    expect(facesRetournees(contexte(r)).size).toBe(0);
  });

  it("garde le même diagnostic pour une coque géoréférencée sans modifier la sélection", () => {
    let m = pave(modeleVide(), 0);
    const faces = Object.keys(m.racine.faces);
    const retournee = faces[2]!;
    m = inverserFaces(m, [retournee]).modele;
    const sommets = Object.fromEntries(Object.entries(m.racine.sommets).map(([id, sommet]) => {
      const { x, y, z } = sommet.position;
      return [id, { ...sommet, position: v3(x + 700_000_000, y - 400_000_000, z + 300_000_000) }];
    }));
    const decale: Modele = { ...m, racine: { ...m.racine, sommets } };
    const critere = { genre: "etat", etat: "retournees" } as const;
    expect([...facesRetournees(contexte(decale))]).toEqual([...facesRetournees(contexte(m))]);
    expect(compterPourFiltre(decale, faces).etats.retournees).toBe(1);
    expect(filtrerSelection(decale, faces, critere, true)).toEqual([retournee]);
    expect(filtrerSelection(decale, faces, critere, false)).toEqual(faces.filter((f) => f !== retournee));
  });

  it("travaille dans le contexte ouvert (groupe)", () => {
    const { m, groupe } = scene();
    const c = compterPourFiltre(m, Object.keys(contexte(m, groupe).faces), groupe);
    expect(c.types.faces).toBe(6);
    expect(c.etats.retournees).toBe(0);
  });
});
