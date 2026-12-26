/** Tableaux et fichiers d'une Planche à variantes : la base et la variante active seulement (essais de la relecture du 25.12.2026). */
import {
  PLACEMENT_DEFAUT, activerVariante, assemblerBois, bilanCircuits, creerCircuit, creerVariante, donneesVisionneuse, listeAssemblagesBois, listeDebit, metresParois, modeleVide,
  mursDuModele, nomenclatureAppareils, poserAppareilMur, poserMurs, poserPiece, releverBatiment, suivreVariante, type Modele, type SectionProfil,
} from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";
import { chargerBooleens } from "./booleens-manifold";

const v = (x: number, y: number, z = 0) => ({ x, y, z });
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
const mur = (m: Modele, x: number) => ok(poserMurs(m, [[v(x, 0), v(x + 5, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
/** Le dessin après `geste` dans la variante A, revenu sur la Base. */
const dansA = (m: Modele, geste: (m: Modele) => Modele): { enA: Modele; enBase: Modele } => {
  const a = ok(creerVariante(m, "A")), enA = suivreVariante(a.modele, geste(a.modele));
  return { enA, enBase: ok(activerVariante(enA, null)).modele };
};

it("Métrés, onglets Parois et Enveloppe : la Base ne compte pas les murs de A", () => {
  const base = mur(modeleVide(), 0), { enBase } = dansA(base, (m) => mur(m, 10));
  expect(metresParois(base).parois).toHaveLength(1);
  expect(metresParois(enBase).parois).toHaveLength(1);
});
const rect = (l: number, h: number): SectionProfil => ({ exterieur: [v(0, -l / 2, -h / 2), v(0, l / 2, -h / 2), v(0, l / 2, h / 2), v(0, -l / 2, h / 2)].map(({ y, z }) => ({ y, z })), trous: [] });
/** Un tenon entre un poteau et une traverse, au pied `x`. */
const tenon = async (): Promise<(m: Modele, x: number) => Modele> => {
  const moteur = await chargerBooleens();
  const opt = { designation: "Bois d'essai", source: { genre: "saisie" } as const };
  return (m, x) => {
    const p = poserPiece(m, { a: v(x, 0, 0), b: v(x, 0, 0.9) }, rect(0.06, 0.06), PLACEMENT_DEFAUT, opt);
    const t = poserPiece(p.modele, { a: v(x + 0.03, 0, 0.45), b: v(x + 0.63, 0, 0.45) }, rect(0.04, 0.06), PLACEMENT_DEFAUT, opt);
    return ok(assemblerBois(t.modele, t.occurrence, p.occurrence, "tenon", { epaisseur: 0.012, largeur: 0.048, longueur: 0.04, decalage: 0, jeu: 0.0002, fond: 0.001 }, moteur)).modele;
  };
};
it("Débit, onglet Assemblages : la Base ne compte pas le tenon de A, et chaque assemblage garde son repère", async () => {
  const poser = await tenon();
  const { enA, enBase } = dansA(modeleVide(), (m) => poser(m, 0));
  expect(listeAssemblagesBois(enA)).toHaveLength(1);
  expect(listeDebit(enBase)).toHaveLength(0);
  expect(listeAssemblagesBois(enBase)).toHaveLength(0);
  const enB = suivreVariante(ok(creerVariante(enBase, "B")).modele, poser(ok(creerVariante(enBase, "B")).modele, 5));
  expect(listeAssemblagesBois(enB).map((x) => x.repere)).toEqual(["A2"]);
  expect(listeAssemblagesBois(enB, { portee: "tout", toutes: true }).map((x) => x.repere)).toEqual(["A1", "A2"]);
});
it("Réseaux, onglet Circuits : même compte que la nomenclature", () => {
  const c = ok(creerCircuit(modeleVide(), { nom: "Prises", tableau: "", cable: null }));
  const circuit = Object.keys(c.modele.annotations!.circuits!)[0]!;
  const { enBase } = dansA(c.modele, (m) => {
    const w = mur(m, 0);
    return ok(poserAppareilMur(w, { genre: "prise", element: null, circuit, repere: "P1", mur: mursDuModele(w)[0]!.id, cote: "gauche", distance: 1, hauteur: 0.3 }, "#e0a000")).modele;
  });
  expect(nomenclatureAppareils(enBase)).toEqual([]);
  expect(bilanCircuits(enBase)[0]!.appareils).toBe(0);
});
it("Visionneuse hors ligne : le fichier envoyé ne contient pas les objets de A", () => {
  const { enBase } = dansA(mur(modeleVide(), 0), (m) => mur(m, 10));
  expect(donneesVisionneuse(enBase, { nom: "x", version: "1", date: "x", scenes: [], balises: false } as never).maillages).toHaveLength(1);
});

it("Contrôle du bâtiment : un raccord manqué dans A n'est pas reproché à la Base", () => {
  const { enA, enBase } = dansA(mur(modeleVide(), 0), (m) => ok(poserMurs(m, [[v(5.02, 0), v(5.02, 4)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele);
  expect(releverBatiment(enA).some((p) => p.motif === "ecart")).toBe(true);
  expect(releverBatiment(enBase).some((p) => p.motif === "ecart")).toBe(false);
});
