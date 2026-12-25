/** PLA-130 : refus motivés et jeux publiés. La base est remplacée par des lignes d'essai ; le SQL est joué par `geodata-demographie.test.ts`. */
import { describe, expect, it } from "vitest";
import type { Executeur } from "./acces.js";
import { chercherPopulation, jeuxPopulation, motifRefus, populationAuPoint, rapprochementPopulation, UNITES_MAX, type LigneJeu } from "./demographie-publication.js";

const droits = { consultation: "autorise", calcul: "autorise", stockage: "autorise" };
const ligne = (cle: string, x: Partial<LigneJeu> = {}): LigneJeu => ({
  cle, titre: "Jeu témoin", producteur: "Producteur témoin", version: `v-${cle}`, empreinte: "e".repeat(64), libelle: "Édition témoin", periode: "Témoin",
  licence: "Licence témoin", attribution: "Attribution témoin", droits, qualification: "qualifiee", synthetique: false,
  controles_ok: true, donnees_archivees: true, tableau_archive: true, admissible: true, ...x,
});
const NIVEAUX = { royaume: "hcp-rgph2024-royaume", regions: "hcp-rgph2024-population-regions", provinces: "hcp-rgph2024-population-provinces", communes: "hcp-rgph2024-population-communes" };
const WORLDPOP = "worldpop-mar-population-2020";
const toutes = () => [...Object.values(NIVEAUX), WORLDPOP].map((c) => ligne(c));

/** Exécuteur d'essai : une réponse par requête reconnue à un mot de son texte, et la liste des appels. */
function base(reponses: [string, unknown[]][]) {
  const appels: { sql: string; valeurs: unknown[] }[] = [];
  const query = async (sql: string, valeurs: unknown[]) => {
    appels.push({ sql, valeurs });
    const r = reponses.find(([mot]) => sql.includes(mot));
    if (!r) throw new Error("requête inattendue");
    return { rows: r[1] };
  };
  return { ex: { query } as unknown as Executeur, appels };
}
const REGISTRE: [string, unknown[]] = ["geodata_registre_sources", [{ id: "GL-GHSL", niveau_preuve: "documentaire", statut: "candidat", couverture_effective: "", verification_connecteur: "" }]];
const JEUX = (l: LigneJeu[]): [string, unknown[]] => ["LEFT JOIN LATERAL (\n    SELECT * FROM geodata_versions", l];

describe("motif de refus d'un jeu", () => {
  it("dit la première condition qui manque, jamais une publication par défaut", () => {
    const cas: [Partial<LigneJeu>, string, string | null][] = [
      [{ version: null }, "non-publiee", null],
      [{ qualification: "provisoire" }, "qualification-provisoire", null],
      [{ synthetique: true }, "donnees-synthetiques", null],
      [{ droits: { ...droits, calcul: "inconnu" } }, "usage-non-autorise", "calcul"],
      [{ droits: { ...droits, stockage: "refuse" } }, "usage-non-autorise", "stockage"],
      [{ droits: null }, "usage-non-autorise", "consultation"],
      [{ licence: "  " }, "licence-absente", null],
      [{ attribution: "" }, "licence-absente", null],
      [{ controles_ok: false }, "controles-refuses", null],
      [{ donnees_archivees: false }, "fichier-absent", null],
      [{ tableau_archive: false }, "fichier-absent", null],
      [{ admissible: false }, "controles-refuses", null],
    ];
    for (const [x, motif, usage] of cas) expect(motifRefus(ligne("temoin", x), true), motif).toEqual({ motif, usage });
    expect(motifRefus(undefined, true)).toEqual({ motif: "source-absente", usage: null });
    expect(motifRefus(ligne("temoin"), true)).toBeNull();
    // Une grille n'a pas de tableau : son absence ne la refuse pas.
    expect(motifRefus(ligne("temoin", { tableau_archive: false }), false)).toBeNull();
  });
});

describe("jeux publiés", () => {
  it("porte la source des jeux publiés et refuse GHSL avec sa fiche de registre", async () => {
    const { ex } = base([REGISTRE, JEUX(toutes().slice(0, 4))]);
    const jeux = await jeuxPopulation(ex);
    expect(jeux.map((j) => [j.niveau, j.etat, j.motif])).toEqual([
      ["royaume", "publie", null], ["regions", "publie", null], ["provinces", "publie", null], ["communes", "publie", null],
      [null, "refuse", "source-absente"], [null, "refuse", "qualification-requise"],
    ]);
    for (const j of jeux) expect(j.source !== null).toBe(j.etat === "publie");
    expect(jeux[0]!.source).toMatchObject({ id: `v-${NIVEAUX.royaume}`, revision: "e".repeat(64), licence: "Licence témoin", attribution: "Attribution témoin" });
    expect(jeux[5]!.registre).toEqual({ id: "GL-GHSL", statut: "candidat", niveauPreuve: "documentaire" });
  });

  it("compare les quatre niveaux, ou dit pourquoi elle ne le fait pas", async () => {
    const serie = (niveau: keyof typeof NIVEAUX, ...populations: number[]) => ({
      niveau, cle: NIVEAUX[niveau], version: `v-${NIVEAUX[niveau]}`, periode: "RGPH 2024", lignes: populations.map((population, i) => ({ code: `0${i}`, population })),
    });
    const bonnes = [serie("royaume", 100), serie("regions", 40, 60), serie("provinces", 30, 70), serie("communes", 82)];
    const lire = async (lignes: unknown[], publiees = toutes()) => {
      const { ex, appels } = base([REGISTRE, JEUX(publiees), ["AS lignes", lignes]]);
      return { r: await rapprochementPopulation(ex, await jeuxPopulation(ex)), appels };
    };
    const { r, appels } = await lire(bonnes);
    expect(r).toMatchObject({ etat: "publie", concordance: true, ecartCommunes: 18, niveaux: { royaume: { effectif: 100 }, communes: { effectif: 82 } } });
    expect(appels.at(-1)!.valeurs[0]).toContain(`v-${NIVEAUX.communes}`);
    expect((await lire(bonnes.slice(1))).r).toEqual({ etat: "refuse", motif: "lecture-incomplete" });
    expect((await lire([serie("royaume", 1, 2), ...bonnes.slice(1)])).r).toEqual({ etat: "refuse", motif: "donnees-incoherentes" });
    const manquant = await lire(bonnes, toutes().filter((l) => l.cle !== NIVEAUX.provinces));
    expect(manquant.r).toEqual({ etat: "refuse", motif: "niveau-manquant" });
    expect(manquant.appels).toHaveLength(2);
  });

  it("une panne de lecture reste une erreur, pas un refus motivé", async () => {
    const { ex } = base([REGISTRE, JEUX(toutes())]);
    const jeux = await jeuxPopulation(ex);
    await expect(rapprochementPopulation(ex, jeux)).rejects.toThrow("requête inattendue");
  });

  it("cherche dans les seuls jeux publiés du recensement et dit une liste tronquée", async () => {
    const unites = Array.from({ length: UNITES_MAX + 1 }, (_, i) => ({ code: String(i) }));
    const { ex, appels } = base([REGISTRE, JEUX(toutes().filter((l) => l.cle !== NIVEAUX.regions)), ["AS ancetres", unites],
      ["AS nombre", [{ nombre: 16 }]], ["geodata_entites_administratives", [{ code: "9", nom: "Commune témoin sans contour", parent: "Province témoin" }]]]);
    const r = await chercherPopulation(ex, await jeuxPopulation(ex), "témoin");
    expect(r.tronque).toBe(true);
    expect(r.unites).toHaveLength(UNITES_MAX);
    // Communes sans contour : nombre lu dans le jeu des provinces, celles du nom cherché hors du jeu des communes.
    expect(r.couverture).toEqual({ sansContour: 16, trouvees: [{ code: "9", nom: "Commune témoin sans contour", parent: "Province témoin" }] });
    const sansContour = appels.find((a) => a.sql.includes("geodata_entites_administratives"))!;
    expect(sansContour.valeurs.slice(1)).toEqual(["témoin", 10]);
    const { valeurs } = appels.find((a) => a.sql.includes("AS ancetres"))!;
    expect((JSON.parse(String(valeurs[0])) as { niveau: string }[]).map((c) => c.niveau)).toEqual(["royaume", "provinces", "communes"]);
    expect(valeurs[1]).toBe("témoin");
  });

  it("au point, garde les unités quand l'estimation est refusée", async () => {
    const { ex, appels } = base([REGISTRE, JEUX(toutes().map((l) => (l.cle === WORLDPOP ? { ...l, droits: { ...droits, calcul: "inconnu" } } : l))), ["AS ancetres", [{ code: "1" }]],
      ["AS nombre", [{ nombre: null }]]]);
    const r = await populationAuPoint(ex, await jeuxPopulation(ex), 0, 0);
    expect(r).toEqual({ unites: [{ code: "1" }], couverture: { sansContour: null, trouvees: [] }, estimation: { etat: "refuse", motif: "usage-non-autorise" } });
    expect(appels.some((a) => a.sql.includes("geodata_entites_administratives"))).toBe(false);
  });
});
