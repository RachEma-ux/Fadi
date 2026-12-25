import { describe, expect, it } from "vitest";
import { blocAnonymise, empriseMaille, estBlocAnonymise, etatCoucheJeu, LIMITES_LECTURE_EMPRISE, maillesDeEmprise } from "@parcours/geodata-model";
import {
  anneauBornage, resumeZone, texteMesureZone, tracerZone, blocsDesZones, brouillonModifie, centreChoisi, cleCompte, compteDeReponse, etiquetteBornage, filtreSaisi, libelleBornage, libelleMotif, nombreFr, planComptes,
  plafondDuGabarit, plafondReleve, plafondSaisi, refusRelever, resumeBornage, resumeCouche, texteDepassement, texteLimiteCote, texteResumeJeu, texteZones,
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
      .toEqual({ chiffres: `Disponibles : plus de 5${NB}000 · plafond 2${NB}000`, etat: "Dépassement" });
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

describe("T12-3 r1 · comptes, zones, plafond et brouillon", () => {
  it("N couches donnent N requêtes : une réponse ne relance ni n'annule rien", () => {
    const voulues = new Map([["a", 1], ["b", 2], ["c", 3], ["d", 4]]);
    const connus = new Set<string>(), enVol = new Set<string>();
    let lancees = 0;
    const tour = () => {
      const p = planComptes(voulues, (k) => connus.has(k), enVol);
      for (const k of p.annuler) enVol.delete(k);
      for (const [k] of p.lancer) { enVol.add(k); lancees++; }
      return p;
    };
    tour();
    for (const k of ["a", "b", "c", "d"]) { enVol.delete(k); connus.add(k); expect(tour()).toEqual({ lancer: [], annuler: [] }); }
    expect(lancees).toBe(4);
  });
  it("une requête en vol devenue inutile est annulée, la nouvelle clé lancée", () => {
    expect(planComptes(new Map([["b", 0]]), () => false, new Set(["a"]))).toEqual({ lancer: [["b", 0]], annuler: ["a"] });
  });
  it("compte relu par le modèle ; 400 = filtre refusé, 404 = non lisible", () => {
    expect(compteDeReponse({ ok: true, compte: { etat: "compte", nombre: -2, auDela: false } })).toEqual({ etat: "non-evalue", motif: "compte-illisible" });
    expect(compteDeReponse({ ok: false, statut: 400 })).toEqual({ etat: "non-evalue", motif: "filtre-refuse" });
    expect(compteDeReponse({ ok: false, statut: 404 })).toEqual({ etat: "non-evalue", motif: "couche-non-lisible" });
  });
  it("zones non lues comptées, jamais zéro", () => {
    const z = [6.6, 46.5, 6.63, 46.53] as const;
    const e = etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue", zones: [z, z] });
    expect(texteZones(e)).toBe("2 zones non lues");
    expect(resumeCouche(e)).toEqual({ chiffres: "Non évalué", etat: "2 zones non lues" });
    expect(texteZones(etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue", zones: [z] }))).toBe("1 zone non lue");
    expect(texteZones(etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue" }))).toBeNull();
  });
  it("étiquette du bornage et limite en kilomètres", () => {
    expect(etiquetteBornage(1000)).toBe("Bornage · côté 1\u00a0000 m"); // espace insécable pleine, visible sur la carte
    expect(texteLimiteCote(1531)).toBe("Limite du serveur : côté d'environ 2 km au plus.");
    expect(texteLimiteCote(300)).toBe("Limite du serveur : côté d'environ 1 km au plus.");
  });
  it("plafond retenu : saisie invalide refusée (signalée), jamais lue comme zéro ; plafond du gabarit par critère", () => {
    expect(plafondSaisi("2 000")).toBe(2000);
    expect(plafondSaisi("")).toBeNull();
    expect(plafondSaisi("0")).toBeNull();
    expect(plafondSaisi(String(max + 1))).toBeNull();
    expect(plafondSaisi("12,5")).toBeNull();
    const g = { couches: [{ propriete: "highway", geometrie: "ligne" as const, plafond: 3000 }] };
    expect(plafondDuGabarit(g, { geometrie: "ligne", proprietes: ["highway", "name"] })).toBe(3000);
    expect(plafondDuGabarit(g, { geometrie: "polygone", proprietes: ["highway"] })).toBeNull();
    expect(plafondDuGabarit(null, { geometrie: "ligne", proprietes: ["highway"] })).toBeNull();
  });
  it("brouillon modifié détecté ; motif du plafond de jeux en mots", () => {
    expect(brouillonModifie({ nom: "A", couches: [] }, { nom: "A", couches: [] })).toBe(false);
    expect(brouillonModifie({ nom: "A", couches: [] }, { nom: "B", couches: [] })).toBe(true);
    expect(libelleBornage("plafond-de-jeux")).toMatch(/200 jeux de contexte, le maximum/);
  });
});

describe("T12-3 r1 · « Lire les zones » ne fait partir que des blocs entiers de la grille publique", () => {
  it("ni le bornage ni le centre du jeu : seulement les blocs 3 × 3 qui contiennent les zones, chacun une fois", () => {
    const b = anneauBornage({ repere: "geographic", longitude: 6.6325, latitude: 46.5195 }, 1500, null);
    if (!("emprise" in b)) throw new Error("bornage attendu");
    const zones = maillesDeEmprise(b.emprise, 16)!.map(empriseMaille);
    const blocs = blocsDesZones(zones);
    expect(blocs.length).toBeGreaterThanOrEqual(1);
    expect(blocs.length).toBeLessThanOrEqual(4);
    for (const bloc of blocs) {
      expect(bloc).not.toEqual(b.emprise);
      expect(estBlocAnonymise(blocAnonymise(bloc).mailles)).toBe(true);
      expect(blocAnonymise(bloc).emprise).toEqual(bloc);
    }
    for (const z of zones) expect(blocs.some(([o, s, e, n]) => z[0] >= o - 1e-9 && z[1] >= s - 1e-9 && z[2] <= e + 1e-9 && z[3] <= n + 1e-9)).toBe(true);
    expect(blocsDesZones([...zones, ...zones])).toEqual(blocs);
  });
});

describe("GEO-479 · bornage par une zone", () => {
  const contour = { type: "Polygon", coordinates: [[[6.63, 46.51], [6.64, 46.51], [6.64, 46.516], [6.63, 46.516], [6.63, 46.51]], [[6.632, 46.512], [6.634, 46.512], [6.634, 46.514], [6.632, 46.512]]] };
  it("trace le contour et ses trous, étiquette à l'angle nord-ouest, nombres insécables", () => {
    const b = tracerZone(contour, null);
    if (!("emprise" in b)) throw new Error("zone refusée");
    expect(b.anneaux).toHaveLength(1);
    expect(b.coin).toEqual([6.63, 46.516]);
    expect(resumeZone(b.mesure)).toBe("Rectangle de 766\u00a0m sur 668\u00a0m");
    expect(texteMesureZone(b.mesure)).toBe("Rectangle autour de la zone : 766\u00a0m sur 668\u00a0m. Limite : 1\u202f530\u00a0m sur 2\u202f223\u00a0m.");
  });
  it("refus avec mesure quand la zone est trop grande, sans mesure quand elle manque", () => {
    expect(tracerZone(null, null)).toEqual({ motif: "zone-absente", mesure: null });
    expect(tracerZone(contour, 700)).toMatchObject({ motif: "zone-au-dela-du-gabarit", mesure: { hauteurM: expect.any(Number) } });
  });
  it("deux zones de même rectangle ne partagent pas leur compte", () => {
    const c = { coucheId: "c", versionId: "v", filtre: null };
    expect(cleCompte(c, [0, 0, 1, 1], "zone:a:1")).not.toBe(cleCompte(c, [0, 0, 1, 1], "zone:b:1"));
    expect(cleCompte(c, [0, 0, 1, 1], "zone:a:1")).not.toBe(cleCompte(c, [0, 0, 1, 1]));
  });
});
