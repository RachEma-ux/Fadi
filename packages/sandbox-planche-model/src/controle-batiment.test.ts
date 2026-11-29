/**
 * Cas 4, suite du lot C1, point 1 (D4-F5-039) : contrôle de la maquette bâtiment. Relevé sans modification, cinq
 * rubriques, tolérances gardées avec la Planche.
 */
import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { batimentPresent, compterBatiment, graviteBatiment, idsDeRubrique, releverBatiment } from "./controle-batiment.js";
import { changerReglagesControle, reglagesControle } from "./controle-l3.js";
import { poserDalle } from "./dalles.js";
import { poserEscalier } from "./escaliers.js";
import { type Modele, contexte, grouperVide, modeleVide, modifierAnnotations, peindreFaces, pousserTirer, rattacherOccurrencesNiveau, verrouillerOccurrences } from "./geometrie-libre.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { ajouterNiveau, modifierNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
const fenetre: SaisieBaie = { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" };

describe("contrôle de la maquette bâtiment", () => {
  it("Planche sans objet du bâtiment : section masquée, aucun point", () => {
    const m = grouperVide(modeleVide(), { nom: "Boîte" }).modele;
    expect(batimentPresent(m)).toBe(false);
    expect(releverBatiment(m)).toEqual([]);
  });

  it("tolérances d'origine : 0,10 m (raccord) et 0,02 m (escalier), modifiables et gardées avec la Planche", () => {
    const m = modeleVide();
    expect(reglagesControle(m).raccord).toBe(0.1);
    expect(reglagesControle(m).escalier).toBe(0.02);
    const m2 = changerReglagesControle(m, { raccord: 0.5 }).modele;
    expect(reglagesControle(m2).raccord).toBe(0.5);
    expect(() => changerReglagesControle(m, { escalier: 0 })).toThrow(RangeError);
  });

  it("murs non raccordés : extrémité à 0,05 m d'un autre mur relevée ; jointe en T ou à 0,30 m : rien ; tolérance relevée", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P)).modele;
    // Jointe en T sur l'axe : raccordée.
    m = ok(poserMurs(m, [[v3(2, 0, 0), v3(2, 3, 0)]], P)).modele;
    expect(releverBatiment(m).filter((p) => p.rubrique === "mursNonRaccordes")).toEqual([]);
    // S'arrête à 0,05 m de l'axe du premier mur.
    const court = ok(poserMurs(m, [[v3(3.2, 0.05, 0), v3(3.2, 2, 0)]], P));
    m = court.modele;
    const points = releverBatiment(m).filter((p) => p.rubrique === "mursNonRaccordes");
    expect(points).toHaveLength(1);
    expect(points[0]!.motif).toBe("ecart");
    expect(points[0]!.valeur).toBeCloseTo(0.05, 9);
    expect(points[0]!.mur).toBe(court.ids[0]);
    expect(points[0]!.position).toMatchObject({ x: 3.2, y: 0.05 });
    // À 0,30 m : hors tolérance, relevé quand la tolérance passe à 0,50 m.
    const loin = ok(poserMurs(m, [[v3(1, -0.3, 0), v3(1, -2, 0)]], P)).modele;
    expect(releverBatiment(loin).filter((p) => p.rubrique === "mursNonRaccordes")).toHaveLength(1);
    const large = changerReglagesControle(loin, { raccord: 0.5 }).modele;
    expect(releverBatiment(large).filter((p) => p.rubrique === "mursNonRaccordes")).toHaveLength(2);
    // Un mur d'un autre étage ne compte pas.
    const haut = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P)).modele;
    const etage = ok(poserMurs(haut, [[v3(2, 0.05, 3), v3(2, 2, 3)]], P)).modele;
    expect(releverBatiment(etage).filter((p) => p.rubrique === "mursNonRaccordes")).toEqual([]);
  });

  it("murs non raccordés : nœud de trois murs non alignés relevé avec son motif", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(2, 0, 0)]], P)).modele;
    m = ok(poserMurs(m, [[v3(0, 0, 0), v3(1, 2, 0)]], P)).modele;
    m = ok(poserMurs(m, [[v3(0, 0, 0), v3(-1, 1.5, 0)]], P)).modele;
    const points = releverBatiment(m).filter((p) => p.rubrique === "mursNonRaccordes");
    expect(points.some((p) => p.motif === "noeud")).toBe(true);
    expect(graviteBatiment("mursNonRaccordes")).toBe("maquette");
  });

  it("baies sans mur hôte : baie hors de l'axe, mur modifié à la main ; baie portée : rien", () => {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P));
    const id = r.ids[0]!;
    const b = ok(poserBaie(r.modele, id, fenetre));
    expect(releverBatiment(b.modele).filter((p) => p.rubrique === "baiesSansHote")).toEqual([]);
    // Baie déplacée hors de l'axe (mur raccourci depuis un autre poste, par exemple).
    const hors = modifierAnnotations(b.modele, (a) => {
      const w = a.murs[id]!;
      a.murs[id] = { ...w, baies: w.baies!.map((x) => ({ ...x, distance: 3.5 })) };
    }).modele;
    const p = releverBatiment(hors).filter((x) => x.rubrique === "baiesSansHote");
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ motif: "distance", baie: b.id, mur: id });
    // Mur modifié à la main : sa baie n'est plus percée par lui.
    const w = mursDuModele(b.modele)[0]!;
    const dessus = Object.values(contexte(b.modele, w.occurrence).faces).find((f) => f.normale.z > 0.5)!;
    const modifie = pousserTirer(b.modele, dessus.id, 0.5, { dans: w.occurrence }).modele;
    expect(releverBatiment(modifie).find((x) => x.rubrique === "baiesSansHote")?.motif).toBe("mur-modifie");
    // Mur seulement verrouillé ou peint : ses baies restent percées, rien n'est relevé (codex PR #582).
    const verrouille = verrouillerOccurrences(b.modele, [w.occurrence], true).modele;
    expect(releverBatiment(verrouille).filter((x) => x.rubrique === "baiesSansHote")).toEqual([]);
    const peint = peindreFaces(b.modele, [Object.values(contexte(b.modele, w.occurrence).faces)[0]!.id], "brique", { dans: w.occurrence }).modele;
    expect(releverBatiment(peint).filter((x) => x.rubrique === "baiesSansHote")).toEqual([]);
  });

  it("niveaux : dalle, objet et escalier hors niveau ; sans niveau dans la Planche, rien n'est attendu", () => {
    const sansNiveau = grouperVide(ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P)).modele, { nom: "Armoire" }).modele;
    expect(releverBatiment(sansNiveau).filter((p) => p.rubrique === "objetsHorsNiveau")).toEqual([]);

    const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.85 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 2.85, hauteur: 2.85 }));
    let m: Modele = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0.05)).modele, b.id, 0.05)).modele;
    // Dalle posée sans niveau ; dalle posée sur R+1 (rattachée).
    const libre = ok(poserDalle(m, [v3(6, 0, 0), v3(9, 0, 0), v3(9, 3, 0), v3(6, 3, 0)], [], { epaisseur: 0.2, usage: null, decalage: 0 }, null));
    m = libre.modele;
    m = ok(poserDalle(m, [v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(0, 4, 0)], [], { epaisseur: 0.2, usage: null, decalage: 0 }, m.annotations!.niveaux![b.id]!)).modele;
    // Mur rattaché au RDC, objet libre.
    const mur = ok(poserMurs(m, [[v3(0, -1, 0), v3(4, -1, 0)]], P));
    m = rattacherOccurrencesNiveau(mur.modele, [mur.modele.annotations!.murs![mur.ids[0]!]!.occurrence], a.id).modele;
    const g = grouperVide(m, { nom: "Armoire" });
    m = g.modele;
    // Escalier du RDC au R+1, juste à la pose.
    const e = ok(poserEscalier(m, v3(1, 1, 0), v3(4.5, 1, 0), { depart: a.id, arrivee: b.id, largeur: 1, contremarches: 16, paillasse: 0.18 }));
    m = e.modele;
    let points = releverBatiment(m);
    const c = compterBatiment(points);
    expect(c).toMatchObject({ dallesSansNiveau: 1, objetsHorsNiveau: 0, escaliersHorsNiveau: 0, mursNonRaccordes: 0, baiesSansHote: 0 });
    // Un groupe vide n'a pas de boîte : pas de marque possible, il n'est pas relevé.
    expect(points.find((p) => p.rubrique === "dallesSansNiveau")!.ids).toEqual([libre.modele.annotations!.dalles![libre.id]!.occurrence]);
    // Objet avec géométrie, hors niveau.
    const plein = ok(poserMurs(m, [[v3(10, 0, 0), v3(12, 0, 0)]], P));
    m = plein.modele;
    points = releverBatiment(m);
    expect(compterBatiment(points).objetsHorsNiveau).toBe(1);
    expect(idsDeRubrique(points, "objetsHorsNiveau")).toEqual([plein.modele.annotations!.murs![plein.ids[0]!]!.occurrence]);
    expect(graviteBatiment("objetsHorsNiveau")).toBe("niveau");
    // R+1 relevé de 0,30 m : l'escalier (rattaché au RDC) n'arrive plus au niveau fini du R+1.
    m = ok(modifierNiveau(m, b.id, { nom: "R+1", altitude: 3.15, hauteur: 2.85 })).modele;
    const esc = releverBatiment(m).filter((p) => p.rubrique === "escaliersHorsNiveau");
    expect(esc).toHaveLength(1);
    expect(esc[0]!.motif).toBe("arrivee");
    expect(esc[0]!.valeur).toBeCloseTo(0.3, 6);
    // Tolérance de 0,50 m : plus relevé.
    expect(releverBatiment(changerReglagesControle(m, { escalier: 0.5 }).modele).filter((p) => p.rubrique === "escaliersHorsNiveau")).toEqual([]);
    // L'ordre suit les rubriques du panneau.
    const ordre = releverBatiment(m).map((p) => p.rubrique);
    expect(ordre).toEqual([...ordre].sort((x, y) => ["mursNonRaccordes", "baiesSansHote", "dallesSansNiveau", "objetsHorsNiveau", "escaliersHorsNiveau"].indexOf(x) - ["mursNonRaccordes", "baiesSansHote", "dallesSansNiveau", "objetsHorsNiveau", "escaliersHorsNiveau"].indexOf(y)));
  });

  it("le relevé ne modifie pas la Planche", () => {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P));
    const m = ok(poserMurs(r.modele, [[v3(3, 0.05, 0), v3(3, 2, 0)]], P)).modele;
    const avant = JSON.stringify(m);
    releverBatiment(m);
    expect(JSON.stringify(m)).toBe(avant);
  });
});
