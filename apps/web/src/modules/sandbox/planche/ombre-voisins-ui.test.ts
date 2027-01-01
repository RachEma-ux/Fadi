import { type Id, type Modele, PALETTE_ANALYSE, classeAnalyse, classesAnalyse, ajouterRectangle, facesAnalyse, grouper, maillagesPlanche, modeleVide, pousserTirer, v3 } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { disponibiliteSoleil } from "./commandes-objets";
import { calculerOmbreVoisinsHorsFil } from "./ensoleillement-hors-fil";
import { designationFaces } from "./heures-ensoleillement-ui";
import { composerSuperposition } from "../../../lib/moteur-3d/superpositions";
import { entreeVoisins } from "./legende-analyse";
import { type CarteVoisins, COULEUR_SANS_OMBRE, designationProjet, facesVoisinsDesignees, phaseVoisins, valeursCarteVoisins } from "./ombre-voisins-ui";

/** Boîte groupée (x0, y0, largeur, profondeur, hauteur) : modèle et occurrence. */
function boite(m: Modele, x0: number, y0: number, a: number, b: number, h: number, nom: string): { modele: Modele; objet: Id } {
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  const r = ajouterRectangle(m, v3(x0, y0, 0), v3(a, 0, 0), v3(0, b, 0)).modele;
  const f = Object.keys(r.racine.faces).find((k) => !avant.has(k)) as Id;
  const p = pousserTirer(r, f, h).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((k) => !avant.has(k)) as Id[], { nom });
  return { modele: g.modele, objet: g.occurrence };
}
const v = boite(modeleVide(), 0, 20, 10, 4, 6, "Voisin");
const p = boite(v.modele, 0, 10, 10, 4, 30, "Projet");
const m = p.modele;

describe("ombre sur les voisins : désignation, carte, commande (F17, lot 5)", () => {
  it("voisin désigné par objet : ses faces sauf celle tournée vers le bas ; projet = objet de premier niveau", () => {
    const d = designationFaces(m, [], undefined, [v.objet]);
    const fs = facesVoisinsDesignees(facesAnalyse(m), d);
    expect(fs).toHaveLength(5);
    expect(fs.every((f) => f.normale.z > -0.999)).toBe(true);
    expect(designationProjet(m, [], undefined, [p.objet])).toEqual([p.objet]);
    // Dans l'objet ouvert, c'est l'objet ouvert qui compte ; une face seule n'est pas un objet de projet.
    expect(designationProjet(m, [], undefined, [Object.keys(m.racine.faces)[0] ?? "x"])).toEqual([]);
  });

  it("calcul hors fil (direct sans travailleur) ; carte de l'ombre ajoutée : points sans ombre en gris neutre", async () => {
    const voisins = facesVoisinsDesignees(facesAnalyse(m), designationFaces(m, [], undefined, [v.objet]));
    const issue = await calculerOmbreVoisinsHorsFil({ voisins, projet: new Set([p.objet]), maillages: maillagesPlanche(m), pas: 2, periodes: [{ du: { mois: 12, jour: 21 }, au: { mois: 12, jour: 21 }, pasJours: 1, de: 0, a: 24, pasMinutes: 30 }], lieu: { annee: 2026, latitude: 46.2, nord: 0 } }).issue;
    expect(issue?.genre).toBe("fini");
    if (issue?.genre !== "fini") return;
    const per = issue.resultat.periodes[0]!;
    const revision = {};
    const carte = (c: CarteVoisins) => composerSuperposition(entreeVoisins(issue.resultat.grille, per, c, voisins, revision), revision).valeur!;
    // Ombre ajoutée : les mêmes couleurs que les classes natives, le gris neutre où rien ne change.
    const ajoutee = per.ajoutee.flat(), classes = classesAnalyse(ajoutee.filter((x) => x > 1e-9))!;
    expect(ajoutee.some((x) => x <= 1e-9) && ajoutee.some((x) => x > 0)).toBe(true);
    expect(carte("ajoutee").points.map((q) => q.couleur)).toEqual(ajoutee.map((x) => (x > 1e-9 ? PALETTE_ANALYSE[classeAnalyse(x, classes.min, classes.pas)] : COULEUR_SANS_OMBRE)));
    expect(carte("ajoutee").points[ajoutee.indexOf(classes.max)]!.couleur).toBe(PALETTE_ANALYSE.at(-1));
    // Avant et après : une seule légende pour les deux états, dont la plage couvre les deux.
    expect(carte("avant").classes).toEqual(carte("apres").classes);
    expect(valeursCarteVoisins(per, "avant").plage).toEqual({ min: Math.min(...per.apres.valeurs.flat()), max: Math.max(...per.avant.valeurs.flat()) });
    const refus = await calculerOmbreVoisinsHorsFil({ voisins, projet: new Set(), maillages: maillagesPlanche(m), pas: 2, periodes: [], lieu: { annee: 2026, latitude: 46.2 } }).issue;
    expect(refus).toEqual({ genre: "refus", refus: "projet" });
  });

  it("commande : refusée sans Emplacement, sans voisin, sans projet ou pendant un calcul ; permise en consultation", () => {
    expect(disponibiliteSoleil("ombre-voisins", { voisins: 1, projet: 1 }).motif).toBe("planche.f17.heures.refus.emplacement");
    expect(disponibiliteSoleil("ombre-voisins", { emplacement: true, projet: 1 }).motif).toBe("planche.f17.voisins.refus.voisins");
    expect(disponibiliteSoleil("ombre-voisins", { emplacement: true, voisins: 1 }).motif).toBe("planche.f17.voisins.refus.projet");
    expect(disponibiliteSoleil("ombre-voisins", { emplacement: true, voisins: 1, projet: 1, calculEnCours: true }).disponible).toBe(false);
    expect(disponibiliteSoleil("ombre-voisins", { emplacement: true, voisins: 1, projet: 1, lecture: true }).disponible).toBe(true);
  });
});

describe("avancement de l'ombre sur les voisins", () => {
  it("nomme la date et la passe de la demande, jamais au-delà de la dernière", () => {
    const dates = ["mars", "juin", "décembre"];
    const lu = (faits: number) => { const p = phaseVoisins({ faits, total: 600, dates }); return `${p.date} ${p.apres ? "après" : "avant"}`; };
    expect([0, 100, 101, 200, 201, 301, 401, 501, 600, 900].map(lu)).toEqual([
      "mars avant", "mars avant", "mars après", "mars après", "juin avant", "juin après", "décembre avant", "décembre après", "décembre après", "décembre après"]);
    expect(phaseVoisins({ faits: 5, total: 0, dates: [] })).toEqual({ date: null, apres: false });
  });
});
