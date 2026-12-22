import { describe, expect, it } from "vitest";
import { etatCoucheJeu, LIMITES_LECTURE_EMPRISE } from "@parcours/geodata-model";
import {
  anneauBornage, centreChoisi, cleCompte, compteDeReponse, filtreSaisi, libelleBornage, libelleMotif, nombreFr, plafondReleve, refusRelever,
  resumeBornage, resumeCouche, texteDepassement, texteResumeJeu,
} from "./jeu-contexte-ops";

const NB = "\u202f";
const max = LIMITES_LECTURE_EMPRISE.objetsMax;

describe("T12-3 · nombres et résumés", () => {
  it("groupe les milliers par une espace fine insécable", () => {
    expect(nombreFr(5000)).toBe(`5${NB}000`);
    expect(nombreFr(1284)).toBe(`1${NB}284`);
    expect(nombreFr(312)).toBe("312");
    expect(nombreFr(1234567)).toBe(`1${NB}234${NB}567`);
  });
  it("résume une couche : prête, en dépassement (au-delà de la limite sans nombre exact), non évaluée, jamais zéro", () => {
    expect(resumeCouche(etatCoucheJeu({ plafond: 5000 }, { etat: "compte", nombre: 1284, auDela: false })))
      .toEqual({ chiffres: `1${NB}284 disponibles · plafond 5${NB}000`, etat: "Prête" });
    expect(resumeCouche(etatCoucheJeu({ plafond: 2000 }, { etat: "compte", nombre: max, auDela: true })))
      .toEqual({ chiffres: `Plus de 5${NB}000 disponibles · plafond 2${NB}000`, etat: "Dépassement" });
    expect(resumeCouche(etatCoucheJeu({ plafond: 2000 }, { etat: "non-evalue", motif: "maille-non-lue" })))
      .toEqual({ chiffres: "Non évalué", etat: "zones OpenStreetMap non lues" });
    expect(resumeCouche(null)).toEqual({ chiffres: "Non évalué", etat: "compte non encore demandé" });
  });
  it("résumé du jeu accordé, parties nulles omises", () => {
    expect(texteResumeJeu({ pretes: 2, depassement: 1, nonEvaluees: 1 })).toBe("2 prêtes · 1 en dépassement · 1 non évaluée");
    expect(texteResumeJeu({ pretes: 1, depassement: 0, nonEvaluees: 3 })).toBe("1 prête · 3 non évaluées");
    expect(texteResumeJeu({ pretes: 0, depassement: 0, nonEvaluees: 0 })).toBe("Aucune couche retenue");
  });
  it("motif inconnu rendu tel quel ; refus 404 = couche non lisible", () => {
    expect(libelleMotif("motif-nouveau")).toBe("motif-nouveau");
    expect(compteDeReponse({ ok: false, statut: 404 })).toEqual({ etat: "non-evalue", motif: "couche-non-lisible" });
    expect(compteDeReponse({ ok: false, statut: 0 })).toEqual({ etat: "non-evalue", motif: "compte-non-obtenu" });
    expect(libelleBornage("site-supprime")).toMatch(/recentrez/);
    expect(libelleBornage("site-change")).toMatch(/site actif a changé/);
  });
});

describe("T12-3 · dépassement et gestes", () => {
  it("explique l'écart ; relever le plafond jusqu'aux disponibles, jamais au-delà de la limite", () => {
    const e = etatCoucheJeu({ plafond: 2000 }, { etat: "compte", nombre: 3100, auDela: false });
    if (e.etat !== "depassement") throw new Error("dépassement attendu");
    expect(texteDepassement(e)).toBe(`Dépassement : 3${NB}100 objets disponibles pour un plafond de 2${NB}000.`);
    expect(plafondReleve(e)).toBe(3100);
    expect(refusRelever(e)).toBeNull();
  });
  it("au plafond de la limite, ou au-delà de la limite : relever est refusé avec sa raison", () => {
    const a = etatCoucheJeu({ plafond: max }, { etat: "compte", nombre: max, auDela: true });
    if (a.etat !== "depassement") throw new Error("dépassement attendu");
    expect(plafondReleve(a)).toBeNull();
    expect(refusRelever(a)).toBe(`Relever le plafond est impossible : il atteint déjà la limite du serveur, 5${NB}000 objets.`);
    const b = etatCoucheJeu({ plafond: 2000 }, { etat: "compte", nombre: max, auDela: true });
    if (b.etat !== "depassement") throw new Error("dépassement attendu");
    expect(refusRelever(b)).toMatch(/ne suffit pas/);
  });
});

describe("T12-3 · bornage", () => {
  const site = { repere: "geographic" as const, type: "Point" as const, coordinates: [6.6325, 46.5195] as [number, number] };
  it("centre du site ou de la vue ; sans site, l'emplacement du site est inconnu", () => {
    expect(centreChoisi("site", site, { lon: 0, lat: 0 })).toEqual({ repere: "geographic", longitude: 6.6325, latitude: 46.5195 });
    expect(centreChoisi("vue", null, { lon: 7, lat: 46 })).toEqual({ repere: "geographic", longitude: 7, latitude: 46 });
    expect(centreChoisi("site", null, { lon: 7, lat: 46 })).toBeNull();
  });
  it("anneau fermé de l'emprise, ou motif du refus (rien n'est réduit)", () => {
    const b = anneauBornage({ repere: "geographic", longitude: 6.6325, latitude: 46.5195 }, 1000, null);
    if (!("anneau" in b)) throw new Error("bornage attendu");
    expect(b.anneau).toHaveLength(5);
    expect(b.anneau[0]).toEqual(b.anneau[4]);
    expect(anneauBornage({ repere: "geographic", longitude: 6.6, latitude: 46.5 }, 1000, 800)).toEqual({ motif: "cote-au-dela-du-gabarit" });
    expect(anneauBornage(null, 1000, null)).toEqual({ motif: "centre-invalide" });
    expect(resumeBornage("site", 1000)).toBe(`Carré de 1${NB}000 m centré sur le site`);
  });
  it("clé de compte : un autre bornage ou filtre ne réutilise jamais un compte", () => {
    const c = { coucheId: "c", versionId: "v", filtre: null };
    expect(cleCompte(c, [0, 0, 1, 1])).not.toBe(cleCompte(c, [0, 0, 1, 2]));
    expect(cleCompte(c, [0, 0, 1, 1])).not.toBe(cleCompte({ ...c, filtre: { propriete: "highway", valeurs: ["primary"] } }, [0, 0, 1, 1]));
  });
});

describe("T12-3 · filtre saisi", () => {
  it("une valeur par ligne (une virgule reste dans la valeur), bornes du modèle", () => {
    expect(filtreSaisi("", "")).toBeNull();
    expect(filtreSaisi("name", "Rue A, nord\nRue B")).toEqual({ propriete: "name", valeurs: ["Rue A, nord", "Rue B"] });
    expect(filtreSaisi("highway", "")).toBeUndefined();
    expect(filtreSaisi("", "primary")).toBeUndefined();
    expect(filtreSaisi("highway", Array.from({ length: 21 }, (_, i) => `v${i}`).join("\n"))).toBeUndefined();
  });
});
