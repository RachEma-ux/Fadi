import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USAGES, type DroitsVersion } from "../droits.js";
import {
  CorrespondancesInvalides, ETATS_DISPONIBILITE, LIBELLES_ETATS_DISPONIBILITE, calculerMatriceDisponibilite, etatPublication, etatSourceRegistre,
  exploitationCommerciale, lireCorrespondancesDisponibilite, lireTerritoireDemande, type EntreeMatriceDisponibilite, type PublicationPourMatrice,
  type SourceRegistrePourMatrice,
} from "./matrice-disponibilite.js";
import { lireRegistreSources } from "./registre-sources.js";

const DOSSIER = new URL("../../../../docs/geodata/sources/", import.meta.url);
const inconnus = Object.fromEntries(USAGES.map((u) => [u, "inconnu"])) as DroitsVersion;
const autorises = Object.fromEntries(USAGES.map((u) => [u, "autorise"])) as DroitsVersion;

/** Données synthétiques (aucune donnée réelle) : pays « AA », autre pays « BB ». */
const source = (id: string, territoireDeclare: string, extra: Partial<SourceRegistrePourMatrice> = {}): SourceRegistrePourMatrice => ({
  id, producteur: `P-${id}`, jeuOuService: `J-${id}`, territoireDeclare, licenceIndicative: "À qualifier", niveauPreuve: "D",
  couvertureEffective: "inconnue", urlDocumentaire: null, droits: inconnus, ...extra,
});
const publication = (fiche: string, extra: Partial<PublicationPourMatrice> = {}): PublicationPourMatrice => ({
  fiche, versionId: `v-${fiche}`, coucheId: `c-${fiche}`, titre: `Titre ${fiche}`, producteur: "Prod", libelleVersion: "L", millesime: "2024",
  licence: "Licence X", attribution: "A", droits: autorises, qualification: "qualifiee", raster: false, objetsDansTerritoire: true, empriseIntersecte: true, ...extra,
});
const territoires = [
  { valeur: "AA", portee: "pays" as const, pays: ["AA"], justification: "j" },
  { valeur: "BB", portee: "pays" as const, pays: ["BB"], justification: "j" },
  { valeur: "Monde", portee: "mondial" as const, pays: [], justification: "j" },
  { valeur: "Selon produit", portee: "indeterminee" as const, pays: [], justification: "j" },
];
const entree = (extra: Partial<EntreeMatriceDisponibilite> = {}): EntreeMatriceDisponibilite => ({
  territoire: { pays: "AA", code: "U1", rang: 2, nom: "Unité 1" },
  domaines: [{ code: "A", nom: "Domaine A" }, { code: "B", nom: "Domaine B" }],
  familles: [{ code: "A01", domaine: "A", nom: "F A01" }, { code: "B01", domaine: "B", nom: "F B01" }],
  sousFamilles: [
    { code: "A01.01", famille: "A01", nom: "SF1" }, { code: "A01.02", famille: "A01", nom: "SF2" }, { code: "A01.03", famille: "A01", nom: "SF3" },
    { code: "A01.04", famille: "A01", nom: "SF4" }, { code: "B01.01", famille: "B01", nom: "SF5" },
  ],
  liens: [
    { sousFamille: "A01.01", source: "S-AA", ordre: 1 }, { sousFamille: "A01.02", source: "S-MONDE", ordre: 1 }, { sousFamille: "A01.02", source: "S-IND", ordre: 2 },
    { sousFamille: "A01.03", source: "S-IND", ordre: 1 }, { sousFamille: "B01.01", source: "S-BB", ordre: 1 }, { sousFamille: "A01.01", source: "S-RETIREE", ordre: 2 },
  ],
  sources: [source("S-AA", "AA"), source("S-MONDE", "Monde"), source("S-IND", "Selon produit"), source("S-BB", "BB")],
  publications: [publication("fiche-1")],
  liensFiches: [{ fiche: "fiche-1", sousFamille: "A01.01", justification: "Titre évident" }],
  territoiresDeclares: territoires,
  ...extra,
});

describe("matrice de disponibilité (SU-4)", () => {
  it("chaque sous-famille prend l'état le plus fort prouvé ; « aucun » quand rien n'est répertorié", () => {
    const m = calculerMatriceDisponibilite(entree());
    const c = new Map(m.domaines.flatMap((d) => d.familles.flatMap((f) => f.cellules)).map((x) => [x.code, x]));
    expect(c.get("A01.01")!.etat).toBe("publie");
    expect(c.get("A01.01")!.sources).toEqual({ publie: 1, verifie: 0, declare: 1, candidat: 0 });
    expect(c.get("A01.01")!.entrees.map((e) => e.ref)).toEqual(["v-fiche-1", "S-AA"]); // source retirée ignorée
    expect(c.get("A01.02")!.etat).toBe("declare");
    expect(c.get("A01.03")!.etat).toBe("candidat");
    expect(c.get("A01.04")!.etat).toBe("aucun");
    // Source d'un autre pays : listée « hors du territoire », ne compte pas.
    expect(c.get("B01.01")!.etat).toBe("aucun");
    expect(c.get("B01.01")!.entrees).toEqual([{ type: "registre", ref: "S-BB", etat: "hors-territoire", motif: "territoire-autre-pays", justification: null }]);
  });

  it("agrégation : comptes de sous-familles par état, par famille, domaine et total (aucun pourcentage)", () => {
    const m = calculerMatriceDisponibilite(entree());
    expect(m.domaines[0]!.comptes).toEqual({ publie: 1, verifie: 0, declare: 1, candidat: 1, aucun: 1 });
    expect(m.domaines[0]!.familles[0]!.comptes).toEqual(m.domaines[0]!.comptes);
    expect(m.domaines[1]!.comptes).toEqual({ publie: 0, verifie: 0, declare: 0, candidat: 0, aucun: 1 });
    expect(m.totaux).toEqual({ publie: 1, verifie: 0, declare: 1, candidat: 1, aucun: 2 });
    expect(Object.values(m.totaux).reduce((a, b) => a + b, 0)).toBe(5);
    const nombres = [...m.domaines.flatMap((d) => [d.comptes, ...d.familles.map((f) => f.comptes)]), m.totaux].flatMap((c) => Object.values(c));
    expect(nombres.every((n) => Number.isInteger(n))).toBe(true);
    expect(JSON.stringify(m)).not.toMatch(/pourcent|ratio/i);
  });

  it("aucune déduction de couverture depuis le territoire déclaré : jamais « publié » ni « vérifié » sans preuve", () => {
    // Registre seul, territoire déclaré = le pays : « déclaré, non vérifié », pas plus.
    const m = calculerMatriceDisponibilite(entree({ publications: [], liensFiches: [] }));
    const etats = m.domaines.flatMap((d) => d.familles.flatMap((f) => f.cellules.map((c) => c.etat)));
    expect(etats).not.toContain("publie");
    expect(etats).not.toContain("verifie");
    expect(LIBELLES_ETATS_DISPONIBILITE.declare).toBe("Déclaré, non vérifié");
    // Couverture « vérifiée » d'une source mondiale : reste déclarée (la vérification n'est pas celle de ce pays).
    expect(etatSourceRegistre(source("X", "Monde", { couvertureEffective: "verifiee" }), "AA", territoires).etat).toBe("declare");
    expect(etatSourceRegistre(source("X", "AA", { couvertureEffective: "verifiee" }), "AA", territoires).etat).toBe("verifie");
    // Valeur absente de la table de lecture : indéterminée (candidat), jamais interprétée.
    expect(etatSourceRegistre(source("X", "AA, BB et autres"), "AA", territoires)).toEqual({ etat: "candidat", motif: "territoire-indetermine" });
  });

  it("publication : présence dans le territoire exigée (objets pour un vecteur, emprise de grille pour un raster)", () => {
    expect(etatPublication(publication("f", { objetsDansTerritoire: false, empriseIntersecte: true }))).toEqual({ etat: "candidat", motif: "emprise-sans-objet" });
    expect(etatPublication(publication("f", { objetsDansTerritoire: false, empriseIntersecte: false })).etat).toBe("hors-territoire");
    expect(etatPublication(publication("f", { objetsDansTerritoire: null, empriseIntersecte: null }))).toEqual({ etat: "candidat", motif: "couverture-non-evaluee" });
    expect(etatPublication(publication("f", { raster: true, objetsDansTerritoire: null, empriseIntersecte: true }))).toEqual({ etat: "publie", motif: "grille-intersecte" });
    expect(etatPublication(publication("f", { raster: true, objetsDansTerritoire: null, empriseIntersecte: null })).etat).toBe("candidat");
  });

  it("cas absents : aucune source, aucune publication, aucune table de lecture → tout « aucun » ou « candidat »", () => {
    const vide = calculerMatriceDisponibilite(entree({ sources: [], publications: [], liens: [], liensFiches: [] }));
    expect(vide.totaux).toEqual({ publie: 0, verifie: 0, declare: 0, candidat: 0, aucun: 5 });
    const sansTable = calculerMatriceDisponibilite(entree({ publications: [], territoiresDeclares: [] }));
    expect(sansTable.totaux.declare).toBe(0);
    expect(sansTable.sources["S-AA"]!.lecture).toBe("indeterminee");
  });

  it("exploitation commerciale : licence non commerciale refusée, droit inconnu non évalué (bloquant)", () => {
    expect(exploitationCommerciale(autorises, "CC BY-NC 4.0")).toEqual({ etat: "refusee", motif: "licence-non-commerciale" });
    expect(exploitationCommerciale(autorises, "Usage non commercial seulement")).toEqual({ etat: "refusee", motif: "licence-non-commerciale" });
    expect(exploitationCommerciale(autorises, "ODbL 1.0")).toEqual({ etat: "autorisee", motif: "droit-autorise" });
    expect(exploitationCommerciale({ ...autorises, commercial: "refuse" }, "X")).toEqual({ etat: "refusee", motif: "droit-refuse" });
    expect(exploitationCommerciale(inconnus, "Licence à qualifier ; usage commercial non présumé")).toEqual({ etat: "non-evaluee", motif: "droit-inconnu" });
    const m = calculerMatriceDisponibilite(entree({ publications: [publication("fiche-1", { licence: "CC BY-NC-SA 4.0" })] }));
    expect(m.publications["v-fiche-1"]!.commercial.etat).toBe("refusee");
  });

  it("ordre de préséance des états", () => {
    expect(ETATS_DISPONIBILITE).toEqual(["publie", "verifie", "declare", "candidat", "aucun"]);
  });

  it("paramètres de la route : pays obligatoire, unité et rang contrôlés", () => {
    expect(lireTerritoireDemande({ pays: "MA" })).toEqual({ ok: true, pays: "MA", code: null, rang: null });
    expect(lireTerritoireDemande({ pays: "MA", code: "01.02", rang: "2" })).toEqual({ ok: true, pays: "MA", code: "01.02", rang: 2 });
    expect(lireTerritoireDemande({})).toEqual({ ok: false, champ: "pays" });
    expect(lireTerritoireDemande({ pays: "MA", code: "x' OR 1=1" })).toEqual({ ok: false, champ: "code" });
    expect(lireTerritoireDemande({ pays: "MA", rang: "0" })).toEqual({ ok: false, champ: "rang" });
  });
});

describe("fichier de correspondances", () => {
  const base = () => ({
    schema: "fadi-geodata/disponibilite-correspondances/1",
    territoires_declares: [{ valeur: "AA", portee: "pays", pays: ["AA"], justification: "j" }, { valeur: "Monde", portee: "mondial", pays: [], justification: "j" }],
    fiches: [{ fiche: "fiche-1", sous_familles: ["A01.01", "A01.02"], justification: "j" }],
    fiches_non_rattachees: [{ fiche: "fiche-2", motif: "m" }],
    comptages: { fiches: 1, liens: 2, territoires_declares: 2 },
  });
  it("lit les liens aplatis et refuse toute incohérence", () => {
    const c = lireCorrespondancesDisponibilite(base(), new Set(["A01.01", "A01.02"]));
    expect(c.liens).toEqual([{ fiche: "fiche-1", sousFamille: "A01.01", justification: "j" }, { fiche: "fiche-1", sousFamille: "A01.02", justification: "j" }]);
    expect(c.nonRattachees).toHaveLength(1);
    const refus = (f: (x: ReturnType<typeof base>) => void, sf?: Set<string>) => { const x = base(); f(x); expect(() => lireCorrespondancesDisponibilite(x, sf)).toThrow(CorrespondancesInvalides); };
    refus((x) => { x.schema = "autre"; });
    refus(() => undefined, new Set(["A01.01"])); // sous-famille absente du registre
    refus((x) => { x.territoires_declares[1]!.pays = ["AA"]; }); // mondial avec pays
    refus((x) => { x.territoires_declares[0]!.pays = []; }); // pays sans pays
    refus((x) => { x.territoires_declares.push({ ...x.territoires_declares[0]! }); });
    refus((x) => { x.fiches[0]!.justification = ""; });
    refus((x) => { x.fiches[0]!.sous_familles = ["A01.01", "A01.01"]; });
    refus((x) => { x.fiches_non_rattachees[0]!.fiche = "fiche-1"; });
    refus((x) => { x.comptages.liens = 3; });
  });

  it("fichier livré : valide contre le registre livré, chaque fiche livrée rattachée ou motivée, chaque territoire déclaré lu", () => {
    const registre = lireRegistreSources(JSON.parse(readFileSync(new URL("registre/registre-universel-v2.json", DOSSIER), "utf8")));
    const c = lireCorrespondancesDisponibilite(JSON.parse(readFileSync(new URL("registre/disponibilite-correspondances.json", DOSSIER), "utf8")), new Set(registre.sousFamilles.map((s) => s.code)));
    const livrees = readdirSync(DOSSIER).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
    expect([...new Set([...c.liens.map((l) => l.fiche), ...c.nonRattachees.map((n) => n.fiche)])].sort()).toEqual(livrees);
    const valeurs = new Set(c.territoires.map((t) => t.valeur));
    for (const s of registre.sources) expect(valeurs.has(s.territoireDeclare)).toBe(true);
  });
});
