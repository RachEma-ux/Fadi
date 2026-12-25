import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DOMAINES_CORRESPONDANCE, ENTETES_CORRESPONDANCES, SOURCE_CHOIX_FADI, correspondancesFeenway, lireFichierCorrespondances, tableauxDouars, typesDouar,
} from "./correspondances.js";

const DOSSIER = new URL("../../../docs/geodata/sources/correspondances/", import.meta.url);
const lire = (nom: string) => readFileSync(new URL(nom, DOSSIER), "utf8");
const ENTETE = ENTETES_CORRESPONDANCES.join(",");

describe("tables de correspondance (CPT-328 / CPT-329)", () => {
  it("fichier FeenWay du dépôt : valable, toutes les lignes « choix de Fadi », tables complètes", () => {
    const r = lireFichierCorrespondances(lire("feenway-barometre-correspondances.csv"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.domaines).toEqual(["feenway.type_bien", "feenway.transaction", "feenway.niveau", "feenway.unite"]);
    // Les correspondances sont arrêtées par Fadi : jamais attribuées à l'éditeur dont elles lisent les termes.
    expect(new Set(r.lignes.map((l) => l.source))).toEqual(new Set([SOURCE_CHOIX_FADI]));
    const c = correspondancesFeenway(r.lignes);
    expect(c?.transactions).toEqual({ SALE: "vente", RENT: "location" });
    expect(c?.niveaux).toEqual({ city: "ville", neighborhood: "quartier-commercial" });
    expect(c?.typesBien["locaux commerciaux"]).toBe("local-commercial");
    expect(c?.unites.location).toEqual({ unite: "MAD/mois", uniteM2: "MAD/m2/mois" });
  });

  it("fichier des douars du dépôt : trois tableaux dans l'ordre du fichier, source de chaque ligne déclarée", () => {
    const r = lireFichierCorrespondances(lire("hcp-rgph2024-douars-colonnes.csv"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.domaines).toEqual(["hcp.douars.colonne", "hcp.douars.type"]);
    const t = tableauxDouars(r.lignes);
    expect(t.map((x) => x.colonnes.length)).toEqual([8, 8, 6]);
    expect(t[0]!.colonnes[3]).toEqual({ cle: "pop_15_plus", libelle: "Population de 15 ans et plus", unite: "nombre" });
    expect(t[2]!.colonnes.every((c) => c.unite === "km")).toBe(true);
    // Un libellé abrégé par Fadi n'est pas attribué au HCP.
    expect(r.lignes.find((l) => l.cle === "etat_civil")?.source).toBe(SOURCE_CHOIX_FADI);
    expect(r.lignes.find((l) => l.cle === "marocaine")?.source).toMatch(/^HCP/);
    // X-392 : types de douar, libellés repris du fichier d'origine du HCP ; ils ne forment pas un tableau de compléments.
    expect(typesDouar(r.lignes)).toEqual({ "groupé": "Douar groupé", "éclaté": "Douar éclaté", "dispersé": "Douar dispersé" });
    expect(r.lignes.filter((l) => l.domaine === "hcp.douars.type").every((l) => /^HCP/.test(l.source))).toBe(true);
    expect(t.flatMap((x) => x.colonnes.map((c) => c.cle))).not.toContain("groupé");
  });
  it("type de douar sans libellé : refusé ; table absente : aucun libellé", () => {
    const r = lireFichierCorrespondances([ENTETE, "hcp.douars.type,groupé,,,,,1,HCP"].join("\n"));
    expect(r.ok).toBe(false);
    expect(typesDouar([])).toEqual({});
  });

  it("tout ou rien : chaque ligne fautive est citée, aucune ligne n'est rendue", () => {
    const r = lireFichierCorrespondances([
      ENTETE,
      "feenway.inconnu,x,,v,,,1,choix de Fadi",
      "feenway.type_bien,villa,,chateau,,,2,choix de Fadi",
      "feenway.type_bien,villa,,villa,,,3,",
      "feenway.unite,vente,unite-xx,MAD,,,4,choix de Fadi",
      "hcp.douars.colonne,veuf,,,,metres,5,HCP",
      "feenway.niveau,city,,ville,,,six,choix de Fadi",
      "feenway.niveau,city,,ville,,,7,choix de Fadi",
      "feenway.niveau,city,,ville,,,8,choix de Fadi",
    ].join("\n"));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.refus.map((x) => x.ligne)).toEqual([2, 3, 4, 5, 6, 7, 9]);
    expect(r.refus[0]!.motif).toMatch(/domaine inconnu/);
    expect(r.refus[1]!.motif).toMatch(/type de bien inconnu/);
    expect(r.refus[2]!.motif).toMatch(/source absente/);
    expect(r.refus[3]!.motif).toMatch(/tableau d'unités inconnu/);
    expect(r.refus[4]!.motif).toMatch(/tableau absent.*libellé absent.*unité d'affichage inconnue/);
    expect(r.refus[5]!.motif).toMatch(/ordre non entier/);
    expect(r.refus[6]!.motif).toMatch(/en double/);
  });

  it("en-tête incomplet ou fichier vide : refusé", () => {
    expect(lireFichierCorrespondances("domaine,cle\nfeenway.niveau,city")).toMatchObject({ ok: false, refus: [{ motif: expect.stringMatching(/colonne\(s\) manquante\(s\)/) }] });
    expect(lireFichierCorrespondances(ENTETE)).toMatchObject({ ok: false, refus: [{ motif: "fichier vide" }] });
  });

  it("table absente ou incomplète : rien n'est deviné (null), aucun tableau de douars", () => {
    expect(correspondancesFeenway([])).toBeNull();
    const sansUniteLocation = [
      { domaine: "feenway.type_bien", cle: "villa", tableau: "", valeur: "villa" },
      { domaine: "feenway.transaction", cle: "SALE", tableau: "", valeur: "vente" },
      { domaine: "feenway.niveau", cle: "city", tableau: "", valeur: "ville" },
      { domaine: "feenway.unite", cle: "vente", tableau: "unite", valeur: "MAD" },
      { domaine: "feenway.unite", cle: "vente", tableau: "unite-m2", valeur: "MAD/m2" },
    ] as const;
    expect(correspondancesFeenway(sansUniteLocation)).toBeNull();
    expect(tableauxDouars([])).toEqual([]);
  });

  it("aucune correspondance codée dans le modèle (D-GD-29)", () => {
    const code = readFileSync(new URL("./prix/agregats-publies.ts", import.meta.url), "utf8");
    expect(code).not.toMatch(/CORRESPONDANCE_(TYPES|TRANSACTIONS|NIVEAUX)_FEENWAY|UNITES_ATTENDUES|"SALE"|"MAD\/m2"/);
    expect(DOMAINES_CORRESPONDANCE).toHaveLength(6);
    // X-392 : les types de douar ne sont plus codés dans la fiche territoriale.
    const fiche = readFileSync(new URL("../../../apps/web/src/modules/geodata/panneaux/FicheTerritoriale.tsx", import.meta.url), "utf8");
    expect(fiche).not.toMatch(/TYPES_DOUAR|"Douar (groupé|éclaté|dispersé)"/);
  });
});
