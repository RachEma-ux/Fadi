/**
 * Acquisition contrôlée (SU-5) — sans base ni réseau : fiches approuvées relues dans le dépôt, adaptateurs avec des doubles
 * (aucun téléchargement), garde de confidentialité, et gardes de structure (l'API n'exécute rien, aucune adresse reçue).
 * La partie en base (plans, activations, file d'exécution) est couverte par la suite DB-3 `routes/geodata-acquisitions.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { validerDeclarationTerrain, type DeclarationTerrain } from "@parcours/geodata-model";
import { StockageTerrain } from "../terrain/stockage.js";
import { ficheSynthetique } from "../terrain/fixtures-synthetiques.js";
import { ficheDistanteTest } from "../terrain/fixtures-distantes.js";
import { resoudreFiche, resoudreFicheQualifiee, resoudreFicheTerrain, type FicheResolue } from "./fiches.js";
import { dansContexteConfidentiel } from "../confidentialite.js";
import { serviceConnecteurs, transportConnecteur } from "./connecteur-service.js";
import { adaptateurFicheQualifiee, adaptateurTerrain, gardePorteePrivee, rendreBail, traiterUneExecution, versionDeLaSortie, type ContexteAdaptateur, type DependancesTerrain } from "./execution.js";
import type { LignePlan } from "./plans.js";

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const CLIENT = {} as PoolClient;

const plan = (p: Partial<LignePlan> = {}): LignePlan => ({
  id: "gdacq_essai", source_id: "MA-ESSAI", activation_id: "gdact_essai", espace_id: null, cible_type: "terrain", cible_fiche: "jeu-essai", version_visee: null,
  modalite: "permanent", a_la_demande: false, portee: "commune", usage: "consultation", budget_octets: 1_000_000, budget_requetes: 5, duree_cache_s: null,
  etat: "en-cours", motifs: [], evalue_le: null, cree_par: "usr_a", cree_le: "", autorise_par: "usr_b", autorise_le: "", annule_par: null, annule_le: null, maj_le: "", ...p,
});

const declaration = (acq: Record<string, unknown>): DeclarationTerrain => {
  const r = validerDeclarationTerrain(ficheSynthetique({ acquisition: acq, fichier: { nom: "essai.tif", format: "GeoTIFF" } }));
  if (!r.ok) throw new Error(r.erreurs.join("; "));
  return r.declaration;
};
const ficheTerrain = (d: DeclarationTerrain): FicheResolue => ({
  trouvee: true, versionRef: "terrain:jeu-essai@" + "a".repeat(64), methode: d.acquisition.methode, droits: d.droits, empreinteFiche: "a".repeat(64),
  adresse: "https://exemple.test/essai.tif", declarationTerrain: d, fichiersLivres: [],
});
const ficheTerrainVide = { trouvee: false, versionRef: null, methode: null, empreinteFiche: null, adresse: null, declarationTerrain: null, fichiersLivres: [] } as unknown as FicheResolue;
const ctx = (p: LignePlan, f: FicheResolue): ContexteAdaptateur => ({ client: CLIENT, plan: p, execution: { id: "gdexe_essai", tentative: 1 }, fiche: f, lanceur: { id: "usr_a", courriel: "gest@example.test" } });

describe("SU-5 — fiches approuvées relues dans le dépôt", () => {
  it("fiche de terrain livrée : méthode, adresse construite depuis la fiche, version = empreinte de la fiche", () => {
    const f = resoudreFicheTerrain("gedtm30-v1-2-benslimane");
    expect(f).toMatchObject({ trouvee: true, methode: "fenetre", droits: expect.objectContaining({ commercial: expect.any(String) }) });
    expect(f.adresse).toMatch(/^https:\/\//);
    const octets = readFileSync(new URL("../../../../../../docs/geodata/terrain/gedtm30-v1-2-benslimane.json", import.meta.url));
    expect(f.versionRef).toBe(`terrain:gedtm30-v1-2-benslimane@${sha(octets)}`);
    expect(resoudreFicheTerrain("gedtm30-v1-2-mondial")).toMatchObject({ trouvee: true, methode: "distant" });
  });
  it("fiche qualifiée livrée avec ses données : aucune adresse (aucun réseau)", () => {
    const f = resoudreFicheQualifiee("hcp-rgph2024-population-regions");
    expect(f).toMatchObject({ trouvee: true, methode: "livree", adresse: null });
    expect(f.fichiersLivres.length).toBeGreaterThan(0);
  });
  it("fiche qualifiée : les annexes lues par la chaîne d'import comptent dans les fichiers livrés (budget d'octets)", () => {
    const f = resoudreFicheQualifiee("hcp-rgph2024-royaume");
    const noms = f.fichiersLivres.map((x) => x.replace(/\\/g, "/").split("/").slice(-2).join("/"));
    expect(noms).toEqual(expect.arrayContaining([
      "donnees/hcp-rgph2024-royaume.geojson", "donnees/hcp-rgph2024-royaume.csv",
      "donnees/hcp-rgph2024-concepts.json", "donnees/hcp-rgph2024-tableau-de-bord.json",
    ]));
  });
  it("liste fermée : un nom inconnu, un chemin ou une adresse ne désignent rien", () => {
    for (const n of ["inconnue-xyz", "../terrain/x", "https://exemple.test/a", "A-MAJ"]) {
      expect(resoudreFiche({ type: "terrain", fiche: n }).trouvee).toBe(false);
      expect(resoudreFiche({ type: "fiche-qualifiee", fiche: n }).trouvee).toBe(false);
    }
  });
  it("une fiche modifiée change de référence de version", () => {
    const d = mkdtempSync(join(tmpdir(), "su5-fiches-"));
    try {
      const fiche = { ...ficheSynthetique({ cle: "jeu-essai", acquisition: { methode: "telechargement", url: "https://exemple.test/a.tif", empreinte: "b".repeat(64) } }) };
      writeFileSync(join(d, "jeu-essai.json"), JSON.stringify(fiche));
      const a = resoudreFicheTerrain("jeu-essai", d);
      writeFileSync(join(d, "jeu-essai.json"), JSON.stringify({ ...fiche, titre: "Autre titre" }));
      const b = resoudreFicheTerrain("jeu-essai", d);
      expect(a.trouvee && b.trouvee).toBe(true);
      expect(a.versionRef).not.toBe(b.versionRef);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
});

describe("SU-5 — adaptateur terrain (doubles, aucun réseau)", () => {
  let racine: string;
  let stockage: StockageTerrain;
  beforeEach(async () => { racine = mkdtempSync(join(tmpdir(), "su5-terrain-")); stockage = new StockageTerrain(racine); await stockage.preparer(); });
  afterEach(() => rmSync(racine, { recursive: true, force: true }));

  const deps = (o: Partial<DependancesTerrain> = {}): DependancesTerrain => ({
    stockage, quotaOctets: 1e9, ttlServiceSecondes: 3600, litSansCopie: vi.fn(async () => true),
    acquerir: vi.fn(async () => ({ empreinte: "c".repeat(64), taille: 1234 })),
    importer: vi.fn(async () => ({ versionId: "gdtv_essai", etat: "traitement", empreinte: "c".repeat(64), deja: false })),
    dejaImporte: vi.fn(async () => null),
    importerDistant: vi.fn(async () => ({ versionId: "gdtv_distant", etat: "revue", empreinte: "d".repeat(64), deja: false })),
    ...o,
  });

  it("permanent : téléchargement borné par le budget, puis import ; stockage = versions publiées", async () => {
    const d = declaration({ methode: "telechargement", url: "https://exemple.test/essai.tif", empreinte: "c".repeat(64) });
    const dep = deps();
    const r = await adaptateurTerrain(dep).executer(ctx(plan({ budget_octets: 5000 }), ficheTerrain(d)));
    expect(dep.acquerir).toHaveBeenCalledWith(stockage, d, { maxOctets: 5000 });
    expect(r).toMatchObject({ stockage: "versions-publiees", octets: 1234, requetes: 1, ressource: "gdtv_essai", empreinte: "c".repeat(64) });
  });
  it("reprise : original déjà importé → ni téléchargement ni import ; fichier déjà déposé avec la bonne empreinte → pas de téléchargement", async () => {
    const contenu = Buffer.from("original déjà reçu");
    const d = declaration({ methode: "telechargement", url: "https://exemple.test/essai.tif", empreinte: sha(contenu) });
    const deja = deps({ dejaImporte: vi.fn(async () => ({ versionId: "gdtv_deja", etat: "publie", empreinte: sha(contenu) })) });
    expect(await adaptateurTerrain(deja).executer(ctx(plan(), ficheTerrain(d)))).toMatchObject({ octets: 0, requetes: 0, ressource: "gdtv_deja" });
    expect(deja.acquerir).not.toHaveBeenCalled();
    expect(deja.importer).not.toHaveBeenCalled();
    writeFileSync(stockage.cheminDepot("essai.tif"), contenu);
    writeFileSync(`${stockage.cheminDepot("essai.tif")}.part`, "reste d'une tentative");
    const depose = deps();
    expect(await adaptateurTerrain(depose).executer(ctx(plan(), ficheTerrain(d)))).toMatchObject({ octets: 0, requetes: 0, empreinte: sha(contenu) });
    expect(depose.acquerir).not.toHaveBeenCalled();
    expect(depose.importer).toHaveBeenCalledOnce();
  });
  it("fichier déposé d'une autre empreinte : écarté puis retéléchargé", async () => {
    const d = declaration({ methode: "telechargement", url: "https://exemple.test/essai.tif", empreinte: "c".repeat(64) });
    writeFileSync(stockage.cheminDepot("essai.tif"), "autre contenu");
    const dep = deps();
    await adaptateurTerrain(dep).executer(ctx(plan(), ficheTerrain(d)));
    expect(dep.acquerir).toHaveBeenCalledOnce();
  });
  it("budget de requêtes nul : rien n'est téléchargé", async () => {
    const d = declaration({ methode: "telechargement", url: "https://exemple.test/essai.tif", empreinte: "c".repeat(64) });
    const dep = deps();
    await expect(adaptateurTerrain(dep).executer(ctx(plan({ budget_requetes: 0 }), ficheTerrain(d)))).rejects.toThrow(/requêtes/);
    expect(dep.acquerir).not.toHaveBeenCalled();
  });
  it("hybride : version distante (en-tête seulement), cache borné ; refus si le service n'a pas de durée de vie ou une durée plus longue que le plan", async () => {
    const d = ficheDistanteTest();
    const f = { ...ficheTerrain(d), methode: "distant" as const };
    const h = plan({ modalite: "hybride", duree_cache_s: 7200 });
    const dep = deps();
    expect(await adaptateurTerrain(dep).executer(ctx(h, f))).toMatchObject({ stockage: "cache-borne", ressource: "gdtv_distant", octets: null, requetes: null });
    expect(dep.acquerir).not.toHaveBeenCalled();
    await expect(adaptateurTerrain(deps({ ttlServiceSecondes: null })).executer(ctx(h, f))).rejects.toThrow(/durée de vie/);
    await expect(adaptateurTerrain(deps({ ttlServiceSecondes: 9000 })).executer(ctx(h, f))).rejects.toThrow(/supérieure/);
    await expect(adaptateurTerrain(deps()).executer(ctx(plan({ modalite: "hybride", duree_cache_s: 7200 }), ficheTerrain(declaration({ methode: "telechargement", url: "https://exemple.test/a.tif", empreinte: "c".repeat(64) }))))).rejects.toThrow(/distante attendue/);
  });
  it("distant sans copie (GWS-517) : en-tête seulement, aucune copie ; refusé si le service ne l'applique pas ou ne répond pas", async () => {
    const d = ficheDistanteTest(), f = { ...ficheTerrain(d), methode: "distant" as const }, p = plan({ modalite: "distant" });
    const dep = deps({ ttlServiceSecondes: null });
    expect(await adaptateurTerrain(dep).executer(ctx(p, f))).toMatchObject({ stockage: "aucune-copie", ressource: "gdtv_distant", octets: null, requetes: null });
    expect(dep.litSansCopie).toHaveBeenCalledWith(d.cle);
    expect(dep.acquerir).not.toHaveBeenCalled();
    for (const litSansCopie of [vi.fn(async () => false), vi.fn(async () => { throw new Error("Service de lecture distante injoignable"); })]) {
      const refus = deps({ litSansCopie });
      await expect(adaptateurTerrain(refus).executer(ctx(p, f))).rejects.toThrow(/sans copie|injoignable/);
      expect(refus.importerDistant).not.toHaveBeenCalled();
    }
    await expect(adaptateurTerrain(deps()).executer(ctx(p, ficheTerrain(declaration({ methode: "telechargement", url: "https://exemple.test/a.tif", empreinte: "c".repeat(64) }))))).rejects.toThrow(/distante attendue/);
  });
});

describe("SU-5 — adaptateur « fiche qualifiée » (chaîne d'import, double)", () => {
  const livree = resoudreFicheQualifiee("hcp-rgph2024-population-regions");
  const p = plan({ cible_type: "fiche-qualifiee", cible_fiche: "hcp-rgph2024-population-regions", budget_octets: 1e10 });
  it("délègue à la chaîne d'import avec le préparateur ; version préparée lue dans sa sortie", async () => {
    const lancer = vi.fn(async () => ({ code: 0, sortie: "Archive…\nVersion préparée : gdv_123 (couche gdc_1, 12 objets, 0 géométrie réparée, 3 indicateurs).\n", erreurs: "" }));
    const r = await adaptateurFicheQualifiee({ lancer }).executer(ctx(p, livree));
    expect(lancer).toHaveBeenCalledWith("hcp-rgph2024-population-regions", "gest@example.test");
    expect(r).toMatchObject({ stockage: "versions-publiees", ressource: "gdv_123", requetes: 0 });
    expect(r.octets).toBeGreaterThan(0);
  });
  it("budget d'octets plus petit que les fichiers livrés, fiche sans fichier livré, lanceur inconnu, chaîne en échec : refus", async () => {
    const lancer = vi.fn(async () => ({ code: 1, sortie: "", erreurs: "Empreinte différente" }));
    await expect(adaptateurFicheQualifiee({ lancer }).executer(ctx({ ...p, budget_octets: 10 }, livree))).rejects.toThrow(/Budget/);
    await expect(adaptateurFicheQualifiee({ lancer }).executer(ctx(p, { ...livree, methode: "adresse", fichiersLivres: [] }))).rejects.toThrow(/sans fichier/);
    await expect(adaptateurFicheQualifiee({ lancer }).executer({ ...ctx(p, livree), lanceur: { id: null, courriel: null } })).rejects.toThrow(/préparateur/);
    await expect(adaptateurFicheQualifiee({ lancer }).executer(ctx(p, livree))).rejects.toThrow(/Empreinte différente/);
  });
  it("sortie de la chaîne : version préparée ou déjà présente", () => {
    expect(versionDeLaSortie("Version déjà présente (même source, empreinte identique) : gdv_9 (publiee) ; aucune nouvelle version.")).toEqual({ versionId: "gdv_9", deja: true });
    expect(versionDeLaSortie("rien")).toBeNull();
  });
});

describe("SU-5 — garde de confidentialité et structure", () => {
  it("portée privée : aucune requête externe ; un fichier livré ne sort pas", () => {
    const f = ficheTerrain(declaration({ methode: "telechargement", url: "https://exemple.test/a.tif", empreinte: "c".repeat(64) }));
    expect(gardePorteePrivee(plan({ portee: "privee", espace_id: "gdesp_x" }), f)).toMatch(/aucune requête externe/);
    expect(gardePorteePrivee(plan(), f)).toBeNull();
    expect(dansContexteConfidentiel(true, () => gardePorteePrivee(plan(), f))).toMatch(/Site privé actif/);
    expect(dansContexteConfidentiel(false, () => gardePorteePrivee(plan(), f))).toBeNull();
    expect(gardePorteePrivee(plan({ portee: "privee", espace_id: "gdesp_x" }), { ...f, methode: "livree" })).toBeNull();
  });
  it("l'API n'importe pas le travailleur et ne sort vers aucun fournisseur ; aucune colonne d'adresse dans un plan", () => {
    const route = readFileSync(new URL("../../../routes/geodata/acquisitions.ts", import.meta.url), "utf8");
    const plans = readFileSync(new URL("./plans.ts", import.meta.url), "utf8");
    for (const s of [route, plans]) {
      expect(s).not.toMatch(/acquisitions\/execution/);
      expect(s).not.toMatch(/\bfetch\(/);
    }
    const sql = readFileSync(new URL("../../../db/migrations/0027_geodata_acquisitions.sql", import.meta.url), "utf8");
    const tablePlans = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS geodata_acquisitions_plans"), sql.indexOf("CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_source_idx"));
    expect(tablePlans).not.toMatch(/\b(url|adresse)\b\s+text/);
  });
});

describe("G03 — raccord du travailleur SU-5", () => {
  it("refuse sans service, puis archive avant de préparer et reprend sans second appel fournisseur", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "fiche-g03-"));
    try {
      const contenu = Buffer.from("essai");
      const droits = { commercial: "autorise", consultation: "autorise", stockage: "autorise", telechargement: "autorise" };
      const connecteur = { protocole: "fichier", dureeMs: 10000,
        ressources: [{ url: "https://exemple.test/fichier", empreinte: sha(contenu), taille: contenu.length }] };
      writeFileSync(join(dossier, "essai-g03.json"), JSON.stringify({ cle: "essai-g03", version: { droits, connecteur } }));
      const resoudre = () => resoudreFicheQualifiee("essai-g03", dossier);
      const fiche = resoudre();
      expect(fiche.methode).toBe("connecteur");
      const p = plan({ cible_type: "fiche-qualifiee", cible_fiche: "essai-g03" });
      const traces: string[] = [];
      let dernier: unknown;
      let suspendue = false;
      const client = { query: async (sql: string, args: unknown[]) => {
        if (sql.includes("SELECT details FROM")) return { rows: dernier ? [{ details: dernier }] : [] };
        if (sql.includes("FROM geodata_registre_sources")) return { rows: suspendue ? [] : [{
          activation_id: "activation", activation_droits: droits, qualite_evaluee: true, version_ref: fiche.versionRef,
        }] };
        if (sql.includes("FROM geodata_acquisitions_plans")) return { rows: [p] };
        if (sql.includes("INSERT INTO geodata_fichiers")) {
          expect(args[3]).toEqual(contenu);
          traces.push("archive");
        }
        if (sql.includes("INSERT INTO geodata_acquisitions_provenance")) dernier = JSON.parse(String(args.at(-1)));
        return { rows: [], rowCount: 1 };
      } } as unknown as PoolClient;
      const contexte = { ...ctx(p, fiche), client, execution: { id: "ex", tentative: 1, jeton: "bail" } };
      const lancer = vi.fn();
      await expect(adaptateurFicheQualifiee({ lancer }).executer(contexte)).rejects.toThrow("transport qualifié");
      const transport = vi.fn(async () => ({ statut: 200, contenu }));
      const preparer = vi.fn(async () => { traces.push("préparation"); return "version-essai"; });
      const a = adaptateurFicheQualifiee({ lancer, service: { transport, resoudre, preparer } });
      await expect(a.executer(contexte)).resolves.toMatchObject({ requetes: 1, octets: 5, ressource: "version-essai" });
      expect(traces).toEqual(["archive", "préparation"]);
      await a.executer(contexte);
      suspendue = true;
      await expect(a.executer(contexte)).rejects.toThrow("Conditions");
      expect(transport).toHaveBeenCalledTimes(1);
      expect(preparer).toHaveBeenCalledTimes(2);
      expect(lancer).not.toHaveBeenCalled();
    } finally { rmSync(dossier, { recursive: true, force: true }); }
  });
});

describe("travailleur arrêté (GWS-516)", () => {
  it("connaît l'exécution prise, l'oublie une fois finie, et ne rend que le bail de cette instance", async () => {
    const prises: unknown[] = [];
    const client = { query: vi.fn(async (sql: string) => (sql.includes("FOR UPDATE SKIP LOCKED") ? { rows: [{ id: "ex", plan_id: "p", tentative: 1, lance_par: null }] } : { rows: [], rowCount: 1 })) };
    expect(await traiterUneExecution(client as unknown as PoolClient, { adaptateurs: [], resoudre: resoudreFiche, surPrise: (p) => prises.push(p) })).toBe("annulee");
    expect(prises).toEqual([{ id: "ex", jeton: expect.stringMatching(/^[0-9a-f-]{36}$/) }, null]);
    client.query.mockClear();
    await rendreBail(client as never, { id: "ex", jeton: "j" });
    expect(client.query.mock.calls).toEqual([[expect.stringMatching(/SET bail_expire_le = now\(\) WHERE id = \$1 AND etat = 'en-cours' AND bail_jeton = \$2/), ["ex", "j"]]]);
  });
});

describe("G04 — service des connecteurs branché au travailleur (PLA-094)", () => {
  let dossier: string;
  const contenu = Buffer.from(JSON.stringify({ type: "FeatureCollection", features: [], links: [] }));
  const fiche = (version: Record<string, unknown> = {}, reste: Record<string, unknown> = {}) => ({
    cle: "essai-g04", titre: "Essai", producteur: "Producteur fictif", theme: "essai", couverture: "Fictive", description: "Synthétique",
    version: { libelle: "Essai", licence: "Licence fictive", attribution: "Producteur fictif", droits: {}, synthetique: true, normalisation: { crs: "EPSG:4326", axes: "xy", unites: { distance: "km" } },
      connecteur: { protocole: "fichier", dureeMs: 1000, ressources: [{ url: "https://exemple.test/a", empreinte: sha(contenu), taille: contenu.length }] }, ...version },
    couche: { titre: "Essai", description: "Synthétique", champCode: "id", proprietesExposees: ["id"], styleDefaut: { type: "uni" } }, ...reste,
  });
  const ecrire = (f: unknown) => writeFileSync(join(dossier, "essai-g04.json"), JSON.stringify(f));
  const preparer = () => {
    const service = serviceConnecteurs({ dossier });
    const f = service.resoudre({ type: "fiche-qualifiee", fiche: "essai-g04" });
    return async (autre: Partial<FicheResolue> = {}) => service.preparer(ctx(plan({ cible_type: "fiche-qualifiee", cible_fiche: "essai-g04" }), { ...f, ...autre }), []);
  };
  beforeEach(() => { dossier = mkdtempSync(join(tmpdir(), "fiche-g04-")); });
  afterEach(() => { rmSync(dossier, { recursive: true, force: true }); vi.unstubAllGlobals(); });

  it("rien n'est deviné : coordonnées non déclarées, champ absent, fiche changée ou partie non prise en charge arrêtent tout", async () => {
    ecrire(fiche({ normalisation: undefined }));
    await expect(preparer()()).rejects.toThrow("sans déclaration « normalisation »");
    ecrire(fiche({ licence: " " }));
    await expect(preparer()()).rejects.toThrow("version.licence attendu");
    ecrire(fiche({}, { indicateurs: [{ propriete: "x" }], superficie: true }));
    await expect(preparer()()).rejects.toThrow("indicateurs, superficie non pris en charge");
    ecrire(fiche());
    await expect(preparer()({ empreinteFiche: "0".repeat(64) })).rejects.toThrow("modifiée depuis l'acquisition");
    expect(() => serviceConnecteurs({ dossier: null }).preparer(ctx(plan(), ficheTerrainVide), [])).toThrow("introuvable");
  });

  it("transport : une seule lecture, sans suivre de redirection, coupée au plafond", async () => {
    const appels: RequestInit[] = [];
    const repondre = (r: Response) => vi.stubGlobal("fetch", async (_u: string, i: RequestInit) => { appels.push(i); return r; });
    repondre(new Response(null, { status: 302, headers: { location: "https://ailleurs.test/" } }));
    expect(await transportConnecteur("https://exemple.test/a", 10, AbortSignal.timeout(1000))).toEqual({ statut: 302, redirection: true, contenu: Buffer.alloc(0) });
    repondre(new Response("corps ignoré", { status: 429, headers: { "retry-after": "5" } }));
    expect(await transportConnecteur("https://exemple.test/a", 10, AbortSignal.timeout(1000))).toEqual({ statut: 429, retryAfter: "5", contenu: Buffer.alloc(0) });
    let lus = 0;
    repondre(new Response(new ReadableStream({ pull(c) { lus++; c.enqueue(new Uint8Array(8)); if (lus > 50) c.close(); } })));
    const long = await transportConnecteur("https://exemple.test/a", 10, AbortSignal.timeout(1000));
    expect(long.contenu.length).toBeGreaterThan(10);
    expect(lus).toBeLessThan(6);
    expect(appels.every((i) => i.redirect === "manual")).toBe(true);
  });

  it("le travailleur livré branche ce service", () => {
    const source = readFileSync(new URL("../../../db/geodata-terrain.ts", import.meta.url), "utf8");
    expect(source).toContain("adaptateurFicheQualifiee({ lancer: lancerChaineImport(), service: serviceConnecteurs() })");
  });
});
