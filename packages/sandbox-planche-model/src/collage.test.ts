import { describe, expect, it } from "vitest";
import * as P from "./index.js";
import { ajouterRectangle, contexte, copier, effacerEntites, grouper, modeleVide, pousserTirer, type Id, type Modele } from "./geometrie-libre.js";
import { collerCopie } from "./collage.js";
import { lireModelePlanche } from "./delta.js";
import { v3 } from "./vecteur.js";

const PAS = v3(1, 0, 0);
function boite(m: Modele, x: number, hauteur: number, nom: string): { modele: Modele; occurrence: Id } {
  const plan = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const face = Object.keys(plan.racine.faces).find((f) => !m.racine.faces[f])!;
  const corps = pousserTirer(plan, face, hauteur).modele;
  return grouper(corps, Object.keys(corps.racine.faces), { nom });
}
const hauteur = (m: Modele, occ: Id) => Math.max(...Object.values(contexte(m, occ).sommets).map((s) => s.position.z));
const relu = (m: Modele) => lireModelePlanche(JSON.parse(JSON.stringify(m)));

describe("coller : ce qui a été copié, jamais l'objet qui a repris son identifiant (X-149)", () => {
  it("copier, annuler, créer un autre groupe, coller : c'est le groupe copié qui est posé", () => {
    const avant = modeleVide();
    const copie = boite(avant, 0, 3, "Trois mètres"), autre = boite(avant, 0, 1, "Un mètre");
    // L'annulation rend les identifiants : les deux groupes portent les mêmes.
    expect(autre.occurrence).toBe(copie.occurrence);
    const def = autre.modele.racine.occurrences[autre.occurrence]!.definition;
    expect(copie.modele.racine.occurrences[copie.occurrence]!.definition).toBe(def);
    const r = collerCopie(autre.modele, copie.modele, [copie.occurrence], PAS);
    expect(r.selection).toHaveLength(1);
    expect(hauteur(r.modele, r.selection[0]!)).toBeCloseTo(3, 9);
    expect(r.modele.racine.occurrences[r.selection[0]!]!.definition).not.toBe(def);
    // Le groupe du dessin n'est pas touché, et la Planche se relit.
    expect(r.modele.definitions[def]).toBe(autre.modele.definitions[def]);
    expect(r.modele.racine.occurrences[autre.occurrence]).toBe(autre.modele.racine.occurrences[autre.occurrence]);
    expect(JSON.stringify(relu(r.modele))).toBe(JSON.stringify(r.modele));
    // Un second collage reprend la définition posée, sans en créer une troisième.
    const s = collerCopie(r.modele, r.source, [copie.occurrence], v3(2, 0, 0));
    expect(s.modele.racine.occurrences[s.selection[0]!]!.definition).toBe(r.modele.racine.occurrences[r.selection[0]!]!.definition);
    expect(Object.keys(s.modele.definitions)).toHaveLength(2);
  });

  it("un groupe imbriqué remplacé dans un parent resté le même : le parent copié garde sa pièce", () => {
    const parent = (h: number) => { const b = boite(modeleVide(), 0, h, "Pièce"); return grouper(b.modele, [b.occurrence], { nom: "Parent" }); };
    const copie = parent(3), autre = parent(1);
    expect(autre.occurrence).toBe(copie.occurrence);
    const r = collerCopie(autre.modele, copie.modele, [copie.occurrence], PAS);
    const pose = (m: Modele, occ: Id) => { const o = Object.values(contexte(m, occ).occurrences)[0]!; return Math.max(...Object.values(m.definitions[o.definition]!.contenu.sommets).map((s) => s.position.z)); };
    expect(pose(r.modele, r.selection[0]!)).toBeCloseTo(3, 9);
    expect(pose(r.modele, autre.occurrence)).toBeCloseTo(1, 9);
    expect(JSON.stringify(relu(r.modele))).toBe(JSON.stringify(r.modele));
  });

  it("dans un groupe ouvert, et pour une face tracée : même règle", () => {
    const hote = boite(modeleVide(), 0, 1, "Hôte"), dans = { dans: hote.occurrence };
    const carre = (cote: number) => ajouterRectangle(hote.modele, v3(5, 0, 0), v3(cote, 0, 0), v3(0, cote, 0), dans).modele;
    const copie = carre(2), autre = carre(1);
    const face = Object.keys(contexte(copie, hote.occurrence).faces).find((f) => !contexte(hote.modele, hote.occurrence).faces[f])!;
    expect(contexte(autre, hote.occurrence).faces[face]).toBeDefined();
    const r = collerCopie(autre, copie, [face], v3(10, 0, 0), dans), c = contexte(r.modele, hote.occurrence);
    const f = c.faces[r.selection.find((id) => c.faces[id])!]!, xs = f.exterieur.map((s) => c.sommets[s]!.position.x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([15, 17]);
  });

  it("sans changement, la copie partage la définition ; après une coupe aussi", () => {
    const b = boite(modeleVide(), 0, 3, "Boîte"), r = collerCopie(b.modele, b.modele, [b.occurrence], PAS);
    expect(r.modele).toEqual(copier(b.modele, [b.occurrence], PAS).modele);
    const coupe = effacerEntites(b.modele, [b.occurrence]).modele, c = collerCopie(coupe, b.modele, [b.occurrence], PAS);
    expect(hauteur(c.modele, c.selection[0]!)).toBeCloseTo(3, 9);
    expect(Object.keys(c.modele.definitions)).toHaveLength(1);
  });

  it("un mur copié, puis un autre mur sous le même identifiant : la copie reste un mur, à sa longueur", () => {
    const mur = (l: number) => { const r = P.poserMurs(modeleVide(), [[v3(0, 0, 0), v3(l, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, position: "axe" } as never); if (!r.ok) throw new Error("mur"); return r.modele; };
    const copie = mur(8), autre = mur(5), occ = Object.keys(copie.racine.occurrences)[0]!;
    expect(autre.racine.occurrences[occ]).toBeDefined();
    const r = collerCopie(autre, copie, [occ], v3(0, 20, 0)), s = P.suivreCopiesEtMurs(autre, r.modele, r.source).modele;
    const longueurs = Object.values(s.annotations!.murs!).map((w) => Math.hypot(w.axe.at(-1)!.x - w.axe[0]!.x, w.axe.at(-1)!.y - w.axe[0]!.y));
    expect(longueurs.sort()).toEqual([5, 8]);
  });
});
