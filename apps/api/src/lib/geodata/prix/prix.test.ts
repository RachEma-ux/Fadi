/**
 * Prix immobiliers — logique de l'API sans base (lots P2 à P6) : annexe des agrégats publiés FeenWay (fichier réel livré,
 * lecture CSV à guillemets, validation, rattachement PRX06), registre des sources (fichier réel), lecture et
 * normalisation des fichiers d'observations, rattachement borné par la précision, capacités par rôle (PRX10).
 * Les observations ci-dessous sont SYNTHÉTIQUES (sources « synthetique-* ») : elles n'existent que dans ce test.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { trierObservations } from "@parcours/geodata-model";
import { lirePrixPublies, rattacherAgregats } from "./agregats.js";
import { capacitesPrixDe } from "./droits.js";
import { cleIdempotence, ErreurPrix, liensBiensObservations, lireFichierObservations, normaliserLigne, rattacher, VERSION_ANALYSEUR_PRIX } from "./pipeline.js";
import { celluleCsv, csv as versCsv } from "./csv.js";
import { correspondancesFeenwayDuDossier } from "../correspondances.js";
import { ligneBilanRegistre, lireRegistrePrix } from "./registre.js";

const DOSSIER = fileURLToPath(new URL("../../../../../../docs/geodata/sources/", import.meta.url));
const fiche = JSON.parse(readFileSync(`${DOSSIER}feenway-barometre-casablanca.json`, "utf8"));
const csv = readFileSync(`${DOSSIER}${fiche.version.annexes.prixPublies.fichier}`, "utf8");
const geojson = JSON.parse(readFileSync(`${DOSSIER}${fiche.version.fichier}`, "utf8"));
const objets = geojson.features.map((f: { properties: Record<string, unknown> }) => ({ code: String(f.properties["code"]), villeSource: f.properties["ville_source"] as string }));

describe("agrégats publiés FeenWay (annexe prixPublies, fichier réel)", () => {
  const lecture = lirePrixPublies(csv, fiche.version.libelle, correspondancesFeenwayDuDossier(DOSSIER)!);
  const lignes = rattacherAgregats(lecture.agregats, objets);

  it("66 lignes lues et retenues, aucune erreur ; CSV à guillemets (« 3,3M DH ») et BOM lus", () => {
    expect(lecture.erreurs).toEqual([]);
    expect(lecture.lignesLues).toBe(66);
    expect(lecture.agregats).toHaveLength(66);
    expect(lignes[0]).toMatchObject({ ordre: 1, libelleGeo: "Racine", typeBien: "appartement", transaction: "vente", prixMedian: "3300000.00", prixMedianApproximatif: true, prixMedianTexte: "3,3M DH", prixM2: "18548.00", tendance90j: -4.8, unite: "MAD", uniteM2: "MAD/m2" });
  });

  it("PRX06 : les 16 lignes de la ville sont rattachées à la commune 6141010 (9 ventes, 7 locations) ; les 50 quartiers commerciaux restent non rattachés, sans code", () => {
    const ville = lignes.filter((l) => l.niveauGeo === "ville");
    expect(ville).toHaveLength(16);
    expect(ville.every((l) => l.etatRattachement === "exact" && l.codeRattache === "6141010")).toBe(true);
    expect(ville.filter((l) => l.transaction === "vente")).toHaveLength(9);
    expect(ville.filter((l) => l.transaction === "location")).toHaveLength(7);
    const quartiers = lignes.filter((l) => l.niveauGeo === "quartier-commercial");
    expect(quartiers).toHaveLength(50);
    expect(quartiers.every((l) => l.etatRattachement === "non-rattache" && l.codeRattache === null)).toBe(true);
  });

  it("valeur absente publiée « — » : null, jamais 0 ; loyers en MAD/mois ; tendance non publiée nulle", () => {
    const immeubles = lignes.find((l) => l.niveauGeo === "ville" && l.typeBien === "immeuble")!;
    expect(immeubles.prixM2).toBeNull();
    expect(immeubles.tendance90j).toBeNull();
    const loyer = lignes.find((l) => l.niveauGeo === "ville" && l.typeBien === "bureau" && l.transaction === "location")!;
    // Lignes ajoutées des appartements de la ville : prix médian ou prix au m² non publié → null, approximatif null.
    const appVente = lignes.find((l) => l.niveauGeo === "ville" && l.typeBien === "appartement" && l.transaction === "vente")!;
    expect(appVente).toMatchObject({ prixMedian: null, prixMedianApproximatif: null, prixM2: "14000.00", tendance90j: -9.8, nombreAnnonces: 16802, codeRattache: "6141010" });
    const appLoc = lignes.find((l) => l.niveauGeo === "ville" && l.typeBien === "appartement" && l.transaction === "location")!;
    expect(appLoc).toMatchObject({ prixMedian: "8500.00", prixM2: null, unite: "MAD/mois" });
    expect(loyer).toMatchObject({ unite: "MAD/mois", uniteM2: "MAD/m2/mois", prixMedian: "13500.00", prixMedianApproximatif: false });
  });

  it("deux objets du même nom de ville : rattachement ambigu, aucun code choisi", () => {
    const r = rattacherAgregats(lecture.agregats.slice(50, 51), [{ code: "A", villeSource: "Casablanca" }, { code: "B", villeSource: "casablanca" }]);
    expect(r[0]).toMatchObject({ etatRattachement: "ambigu", codeRattache: null });
  });
});

describe("registre des sources de prix (fichier réel)", () => {
  const registre = lireRegistrePrix(JSON.parse(readFileSync(`${DOSSIER}prix/prix-sources.json`, "utf8")));

  it("9 sources ; seul le baromètre FeenWay est actif ; aucune source d'observations ni édition officielle autorisée", () => {
    expect(registre.sources).toHaveLength(9);
    expect(registre.sources.filter((s) => s.statut === "active").map((s) => s.cle)).toEqual(["feenway-barometre"]);
    expect(registre.sources.find((s) => s.cle === "feenway-barometre")).toMatchObject({ produit: "agregat-publie", ficheGeodata: "feenway-barometre-casablanca", derivee: true, amont: ["avito", "mubawab", "portails-candidats"] });
    expect(registre.sources.filter((s) => !s.derivee).every((s) => s.amont.length === 0)).toBe(true);
    expect(registre.sources.filter((s) => s.produit === "observations" && ["active", "autorisee"].includes(s.statut))).toEqual([]);
    expect(registre.sources.filter((s) => s.produit === "valeurs-officielles" && ["active", "autorisee"].includes(s.statut))).toEqual([]);
    expect(registre.sources.filter((s) => s.statut !== "active").every((s) => !!s.motif)).toBe(true);
  });

  it("registre invalide refusé en entier : clé en double, couche inconnue, source bloquée sans motif", () => {
    const base = JSON.parse(readFileSync(`${DOSSIER}prix/prix-sources.json`, "utf8"));
    expect(() => lireRegistrePrix({ ...base, sources: [...base.sources, base.sources[0]] })).toThrow(/en double/);
    expect(() => lireRegistrePrix({ ...base, sources: [{ ...base.sources[0], couche: "autre" }] })).toThrow(/couche/);
    expect(() => lireRegistrePrix({ ...base, sources: [{ ...base.sources[1], motif: null }] })).toThrow(/motif/);
    expect(() => lireRegistrePrix({ ...base, sources: [{ ...base.sources[0], amont: ["inconnue"] }] })).toThrow(/amont \(inconnue absente du registre\)/);
    expect(() => lireRegistrePrix({ ...base, sources: [...base.sources, { ...base.sources[2], cle: "autre", ficheGeodata: "feenway-barometre-casablanca" }] })).toThrow(/plusieurs sources/);
  });

  it("bilan lisible", () => {
    expect(ligneBilanRegistre({ etat: "inchange", sources: 9, ajoutees: 0, modifiees: 0, statutsChanges: 0, retirees: 0 })).toBe("Registre des sources de prix : inchangé (9 source(s)).");
  });
});

describe("fichiers d'observations (synthétiques)", () => {
  const CSV = [
    "annonce_id,observe_le,transaction,type_bien,etat_bien,prix,monnaie,periode,surface,base_surface,localite,precision,empreinte",
    'A1,2026-10-01,vente,appartement,neuf,"1 250 000",MAD,total,"82,5",habitable,Commune synthétique,commune,h1',
    "A2,2026-10-02,vente,appartement,inconnu,-5,MAD,total,80,habitable,Commune synthétique,commune,",
    "A3,2026-10-03,location,appartement,,7000,EUR,mois,60,habitable,Commune synthétique,commune,",
    "A4,2026-10-04,location,appartement,,7000,MAD,jour,60,parcelle,Commune synthétique,,",
  ].join("\n");

  it("CSV et JSON donnent les mêmes valeurs ; colonnes obligatoires contrôlées", () => {
    const lignes = lireFichierObservations(CSV, "csv");
    expect(lignes).toHaveLength(4);
    expect(lireFichierObservations(JSON.stringify(lignes.map((l) => l.valeurs)), "json").map((l) => l.valeurs)).toEqual(lignes.map((l) => l.valeurs));
    expect(() => lireFichierObservations("annonce_id,prix\nA,1", "csv")).toThrow(ErreurPrix);
    expect(() => lireFichierObservations("{", "json")).toThrow(/JSON/);
  });

  it("normalisation : montants décimaux exacts, état inconnu signalé (non précisé), validation : prix négatif et monnaie non admise en quarantaine", () => {
    const n = lireFichierObservations(CSV, "csv").map((l) => normaliserLigne(l.valeurs, "synthetique-a", l.ligne));
    expect(n[0]!.observation).toMatchObject({ prix: 1_250_000, surface: 82.5, etat: "neuf", empreinte: "h1" });
    expect(n[1]!.avertissements).toEqual(["etat-bien-inconnu"]);
    const tri = trierObservations(n.map((x) => x.observation));
    expect(tri.admises.map((o) => o.idAnnonce)).toEqual(["A1", "A4"]);
    expect(tri.quarantaine.map((q) => [q.observation.idAnnonce, q.motifs])).toEqual([["A2", ["prix-non-positif"]], ["A3", ["monnaie-non-supportee"]]]);
  });

  it("numéros de ligne : ligne physique du fichier (en-tête, lignes vides comptées) ; rang de l'objet pour un JSON", () => {
    const avecVides = CSV.replace("\nA2,", "\n\nA2,");
    expect(lireFichierObservations(avecVides, "csv").map((l) => [l.ligne, l.valeurs["annonce_id"]])).toEqual([[2, "A1"], [4, "A2"], [5, "A3"], [6, "A4"]]);
    expect(lireFichierObservations(JSON.stringify([{ ...lireFichierObservations(CSV, "csv")[0]!.valeurs }]), "json")[0]!.ligne).toBe(1);
  });

  it("montants : règle unique (« 450.000 » = 450 000) ; écriture illisible en quarantaine avec son motif, distinct de « absent »", () => {
    const entete = CSV.split("\n")[0]!;
    const fichier = [entete,
      "B1,2026-10-01,vente,appartement,,450.000,MAD,total,82,habitable,Commune synthétique,commune,",
      'B2,2026-10-01,vente,appartement,,"1,250,000",MAD,total,82,habitable,Commune synthétique,commune,',
      "B3,2026-10-01,vente,appartement,,,MAD,total,8x2,habitable,Commune synthétique,commune,",
    ].join("\n");
    const n = lireFichierObservations(fichier, "csv").map((l) => normaliserLigne(l.valeurs, "synthetique-a", l.ligne));
    expect(n[0]!.observation.prix).toBe(450_000);
    const tri = trierObservations(n.map((x) => x.observation));
    expect(tri.quarantaine.map((q) => [q.observation.idAnnonce, q.motifs])).toEqual([["B2", ["montant-illisible"]], ["B3", ["prix-absent", "surface-illisible"]]]);
  });

  it("PRX06 : rattachement jamais plus fin que la précision déclarée ; précision absente → non rattachée", () => {
    const c = {
      candidats: [{ code: "C1", nom: "Commune synthétique", niveau: "commune", rang: 3 }, { code: "AR1", nom: "Arrondissement synthétique", niveau: "arrondissement", rang: 5 }],
      rangs: new Map([["commune", 3], ["arrondissement", 5]]),
      decoupage: null,
    };
    expect(rattacher("Commune synthétique", "commune", c)).toMatchObject({ resultat: "exact", territoire: { code: "C1" } });
    expect(rattacher("Arrondissement synthétique", "commune", c)).toEqual({ resultat: "non-rattache", motif: "precision-insuffisante" });
    expect(rattacher("Commune synthétique", null, c)).toEqual({ resultat: "non-rattache", motif: "precision-inconnue" });
  });

  it("clé d'idempotence : empreinte du fichier, version de l'analyseur et source", () => {
    expect(cleIdempotence("a".repeat(64), "synthetique-a")).toBe(`${"a".repeat(64)}.${VERSION_ANALYSEUR_PRIX}.synthetique-a`);
  });
});

describe("PRX10 — capacités des prix portées sur les rôles GeoData", () => {
  it("consultation seule : aucune lecture brute, aucun import, aucune publication, aucun export", () => {
    expect([...capacitesPrixDe([])]).toEqual(["prix-consulter"]);
  });
  it("gestionnaire : import et construction ; responsable : publication ; administrateur : statut des sources", () => {
    expect(capacitesPrixDe(["gestionnaire-donnees"]).has("prix-importer")).toBe(true);
    expect(capacitesPrixDe(["gestionnaire-donnees"]).has("prix-publier")).toBe(false);
    expect(capacitesPrixDe(["responsable-publication"]).has("prix-publier")).toBe(true);
    expect(capacitesPrixDe(["responsable-publication"]).has("prix-importer")).toBe(false);
    expect(capacitesPrixDe(["administrateur"]).has("prix-gerer-sources")).toBe(true);
    expect(capacitesPrixDe(["administrateur"]).has("prix-publier")).toBe(false);
    expect(capacitesPrixDe(["gestionnaire-donnees"]).has("prix-reviser")).toBe(true);
    expect(capacitesPrixDe(["responsable-publication"]).has("prix-reviser")).toBe(false);
  });
});

describe("export CSV : injection de formules neutralisée", () => {
  it("texte commençant par = + - @ préfixé d'une apostrophe ; nombres (négatifs compris) intacts", () => {
    expect(celluleCsv("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celluleCsv("+33 1")).toBe("'+33 1");
    expect(celluleCsv("-Quartier")).toBe("'-Quartier");
    expect(celluleCsv("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(celluleCsv("\tx")).toBe("'\tx");
    expect(celluleCsv("-4.8")).toBe("-4.8");
    expect(celluleCsv(-4.8)).toBe("-4.8");
    expect(celluleCsv("3300000.00")).toBe("3300000.00");
    expect(celluleCsv("Racine")).toBe("Racine");
    expect(celluleCsv(null)).toBe("");
    expect(versCsv([["a", "=1+1"], [1, "-2"]])).toBe("a,'=1+1\r\n1,-2\r\n");
  });
});

describe("liens bien ↔ observation (Plan §4)", () => {
  it("chaque observation liée au bien de son annonce, avec méthode et confiance", () => {
    const o = (source: string, id: string, date: string) => ({ source, idAnnonce: id, dateObservation: date, transaction: "vente" as const, typeBien: "appartement" as const, etat: null,
      prix: 1, monnaie: "MAD", periode: "total" as const, surface: 1, baseSurface: "habitable" as const, libelleLocalite: "x", territoire: null });
    const obs = [o("s-a", "A1", "2026-10-01"), o("s-a", "A1", "2026-10-02"), o("s-b", "B1", "2026-10-01"), o("s-a", "A2", "2026-10-01"), o("s-b", "B2", "2026-10-01")];
    const ids = new Map(obs.map((x, i) => [`${x.source}|${x.idAnnonce}|${x.dateObservation}`, String(i + 10)]));
    const biens = [
      { id: "s-a|A1", annonces: ["s-a|A1", "s-b|B1"], liens: [{ a: "s-a|A1", b: "s-b|B1", origine: "empreinte" as const }] },
      { id: "s-a|A2", annonces: ["s-a|A2", "s-b|B2"], liens: [{ a: "s-a|A2", b: "s-b|B2", origine: "decision" as const }] },
    ];
    expect(liensBiensObservations(biens, obs, ids)).toEqual([
      { bien: "s-a|A1", observation: 10, annonce: "s-a|A1", methode: "empreinte", confiance: "forte" },
      { bien: "s-a|A1", observation: 11, annonce: "s-a|A1", methode: "empreinte", confiance: "forte" },
      { bien: "s-a|A1", observation: 12, annonce: "s-b|B1", methode: "empreinte", confiance: "forte" },
      { bien: "s-a|A2", observation: 13, annonce: "s-a|A2", methode: "decision", confiance: "revue" },
      { bien: "s-a|A2", observation: 14, annonce: "s-b|B2", methode: "decision", confiance: "revue" },
    ]);
    expect(liensBiensObservations([{ id: "s-a|A1", annonces: ["s-a|A1"], liens: [] }], [obs[0]!], ids)[0]).toMatchObject({ methode: "identifiant", confiance: "certaine" });
  });
});
