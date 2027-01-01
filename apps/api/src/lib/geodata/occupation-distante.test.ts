// Occupation du sol à 10 m lue à la source : fenêtre exacte, cache, refus. Le service de lecture distante tourne en vrai
// (HTTP) ; l'origine est simulée et sert des tuiles synthétiques. Ni base ni réseau.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adresseDistante, OCCUPATION_DISTANTE } from "@parcours/geodata-model";
import { dansContexteConfidentiel } from "./confidentialite.js";
import { tuileOccupationSynthetique } from "./fixture-occupation.js";
import { lireOccupation } from "./occupation-distante.js";
import type { Lecture } from "./producteurs/contrat.js";
import { analysesDeLaZone } from "./producteurs/index.js";
import { motifRepli, MOTIFS_OCCUPATION, occupationSol, oublierComptages } from "./producteurs/territoire.js";
import { BUDGET_DISTANT_DEFAUT, ServiceDistant, type Transport } from "./terrain/distant.js";
import { oublierTuilesDecodees } from "./terrain/services.js";

vi.mock("../../db/client.js", () => ({ pool: {} }));
const grilles = vi.hoisted(() => ({ lue: vi.fn() }));
vi.mock("./grilles-lues.js", () => ({ grilleLue: grilles.lue }));

const N = OCCUPATION_DISTANTE.cellulesParDegre;
const adresse = (dalle: string) => adresseDistante(OCCUPATION_DISTANTE.acquisition, dalle)!;
const tuile = tuileOccupationSynthetique(-9, 36);
const origine = { requetes: 0, panne: false, refus: false, redirige: false, fichiers: new Map<string, Buffer>() };
const transport: Transport = async (url, init) => {
  origine.requetes++;
  if (origine.refus) return new Response("AccessDenied", { status: 403 });
  if (origine.redirige) return new Response(null, { status: 302, headers: { location: "https://exemple.test/" } });
  if (origine.panne) return new Response("erreur", { status: 500 });
  const f = origine.fichiers.get(url);
  if (!f) return new Response("NoSuchKey", { status: 404 });
  const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(init.headers["Range"]!)!.map(Number) as [number, number, number];
  const fin = Math.min(b, f.length - 1);
  return new Response(new Uint8Array(f.subarray(a, fin + 1)), { status: 206, headers: { "content-range": `bytes ${a}-${fin}/${f.length}`, etag: "\"v1\"" } });
};

let racine: string, serveur: Server;
beforeEach(async () => {
  racine = mkdtempSync(join(tmpdir(), "fadi-occupation-"));
  Object.assign(origine, { requetes: 0, panne: false, refus: false, redirige: false, fichiers: new Map([[adresse("N33W009"), tuile]]) });
  oublierTuilesDecodees();
  oublierComptages();
  const service = new ServiceDistant({ racine, sources: [OCCUPATION_DISTANTE], quotaCache: 1e8, quotaVolume: 1e9, budget: BUDGET_DISTANT_DEFAUT, transport });
  await service.demarrer();
  serveur = service.serveur();
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  process.env["GEODATA_TERRAIN_DISTANT_URL"] = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
afterEach(async () => {
  delete process.env["GEODATA_TERRAIN_DISTANT_URL"];
  serveur.closeAllConnections();
  await new Promise<void>((ok) => serveur.close(() => ok()));
  rmSync(racine, { recursive: true, force: true });
});

/** Emprise de `c` colonnes et `l` lignes, à partir de la cellule (col, lig) de la tuile N33W009, rognée d'un quart de cellule. */
const emprise = (col: number, lig: number, c: number, l: number) =>
  [-9 + (col + 0.25) / N, 36 - (lig + l - 0.25) / N, -9 + (col + c - 0.25) / N, 36 - (lig + 0.25) / N] as const;

describe("fenêtre de l'occupation du sol à 10 m", () => {
  it("lit les seules cellules demandées, à leur place, et relit ensuite le cache sans retourner à la source", async () => {
    const lue = await lireOccupation(emprise(1023, 5, 4, 2)); // à cheval sur deux tuiles internes
    expect([lue.grille.largeur, lue.grille.hauteur, lue.grille.nodata]).toEqual([4, 2, 0]);
    expect([...lue.grille.valeurs]).toEqual([50, 10, 50, 10, 50, 10, 50, 10]);
    expect(lue.grille.emprise[0]).toBeCloseTo(-9 + 1023 / N, 10);
    expect(lue.grille.emprise[3]).toBeCloseTo(36 - 5 / N, 10);
    expect(lue.tuiles).toEqual(["N33W009"]);
    const avant = origine.requetes;
    oublierTuilesDecodees();
    expect((await lireOccupation(emprise(1023, 5, 4, 2))).empreinte).toBe(lue.empreinte);
    expect(origine.requetes).toBe(avant);
    expect((await lireOccupation(emprise(1023, 5, 4, 3))).empreinte).not.toBe(lue.empreinte);
  });

  it("laisse sans donnée les cellules d'une tuile que le producteur ne publie pas", async () => {
    const lue = await lireOccupation(emprise(35_998, 0, 4, 1)); // deux cellules dans N33W009, deux dans N33W006, absente
    expect([...lue.grille.valeurs]).toEqual([10, 50, 0, 0]);
    expect(lue.tuiles).toEqual(["N33W009"]);
  });

  it("refuse une source en panne ou dont la grille n'est pas celle déclarée", async () => {
    origine.panne = true;
    await expect(lireOccupation(emprise(0, 0, 2, 2))).rejects.toMatchObject({ etat: "indisponible" });
    origine.panne = false;
    origine.fichiers.set(adresse("N33W009"), tuileOccupationSynthetique(-9, 36, 1 / 6000));
    await expect(lireOccupation(emprise(0, 0, 2, 2))).rejects.toMatchObject({ etat: "source-modifiee" });
  });
});

describe("fiche « occupation du sol » à 10 m (E17)", () => {
  const edition = { version: "gdv_1", couche: "c", nom: "Occupation du sol (essai)", edition: "Grille de 1,1 km", publiee_le: "2026-12-01T00:00:00Z", empreinte: "a".repeat(64),
    periode: "2021", licence: "CC BY 4.0", attribution: "Attribution", classes: [{ valeur: 10, libelle: "Couvert arboré" }, { valeur: 50, libelle: "Bâti" }] };
  const lecture = ([o, s, e, n]: readonly [number, number, number, number], editions: unknown[] = [edition]) => {
    const anneaux = [[[o, s], [e, s], [e, n], [o, n], [o, s]] as [number, number][]];
    return { stockage: null, zone: { id: "z", revision: 1, anneaux, geo: JSON.stringify({ type: "Polygon", coordinates: anneaux }) },
      ex: { query: vi.fn(async (sql: string) => ({ rows: sql.includes("ST_MakeEnvelope") ? [{ part: 1 }] : sql.includes("ST_Distance") ? [{ m: 9.28 }] : editions })) } } as unknown as Lecture;
  };
  const lire = async (l: Lecture) => (await analysesDeLaZone(l, [occupationSol]))[0]!;
  const valeur = (r: Awaited<ReturnType<typeof lire>>, id: string) => r.rubriques.find((x) => x.id === id)?.valeur;
  /** Grille publiée fictive : quatre cellules, toutes « Bâti », dont les centres sont dans l'emprise donnée. */
  const publiee = (e: readonly [number, number, number, number]) => grilles.lue.mockResolvedValue({ grille: { largeur: 2, hauteur: 2, emprise: e, nodata: -1, valeurs: Float32Array.of(50, 50, 50, 50) }, description: {} });
  beforeEach(() => { grilles.lue.mockReset(); grilles.lue.mockResolvedValue(null); });

  it("compte les cellules de 10 m, avec licence, millésime, tuile et empreinte, sans lire la grille publiée", async () => {
    const r = await lire(lecture(emprise(100, 100, 7, 4)));
    // Sept colonnes de 100 à 106 sur quatre lignes : quatre paires (10), trois impaires (50) ; 28 cellules, au-dessus du seuil de 25.
    expect(r.rubriques.filter((x) => x.id === "part-classe").map((x) => [x.lieu, Math.round(x.valeur as number)])).toEqual([["Couvert arboré", 57], ["Bâti", 43]]);
    expect([valeur(r, "cellules-comptees"), valeur(r, "part-couverte"), valeur(r, "pas-de-la-grille"), valeur(r, "pas-de-la-grille-metres")]).toEqual([28, 100, 0.3, 9.28]);
    expect(r.rubriques[0]!.sources[0]).toMatchObject({ edition: OCCUPATION_DISTANTE.edition, periode: "2021", licence: OCCUPATION_DISTANTE.licence, version: "gdv_1 ESA_WorldCover_10m_2021_v200 N33W009",
      publieeLe: "2026-12-01T00:00:00.000Z" });
    expect(r.rubriques[0]!.sources[0]!.empreinte).toMatch(/^(?!a{64})[0-9a-f]{64}$/);
    expect(grilles.lue).not.toHaveBeenCalled();
  });

  it("refus passager de la source (403) : « n'a pas répondu », jamais retenu ; la zone se relit dès que la source répond", async () => {
    const z = emprise(12_000, 12_000, 7, 4);
    origine.refus = true;
    const pendant = await lire(lecture(z));
    expect(pendant).toMatchObject({ rubriques: [{ etat: "non évalué", valeur: null, motif: MOTIFS_OCCUPATION.muette }] });
    origine.refus = false;
    const apres = await lire(lecture(z));
    expect(valeur(apres, "cellules-comptees")).toBe(28);
    expect(grilles.lue).not.toHaveBeenCalled();
  });

  it("service resté sur l'ancienne version après un déploiement : la grille publiée sert ; relancé, la zone se lit à 10 m", async () => {
    const z = emprise(100, 100, 7, 4), actuel = process.env["GEODATA_TERRAIN_DISTANT_URL"];
    publiee(z);
    const dossier = mkdtempSync(join(tmpdir(), "fadi-occupation-ancien-"));
    const ancien = new ServiceDistant({ racine: dossier, sources: [], quotaCache: 1e8, quotaVolume: 1e9, budget: BUDGET_DISTANT_DEFAUT, transport });
    await ancien.demarrer();
    const ecoute = ancien.serveur();
    await new Promise<void>((ok) => ecoute.listen(0, "127.0.0.1", ok));
    try {
      process.env["GEODATA_TERRAIN_DISTANT_URL"] = `http://127.0.0.1:${(ecoute.address() as AddressInfo).port}`;
      // Mots exacts du service déjà en ligne : le reconnaître dépend d'eux.
      await expect(lireOccupation(z)).rejects.toMatchObject({ etat: "refuse", message: `Source distante inconnue : ${OCCUPATION_DISTANTE.cle} (liste fermée des fiches livrées).` });
      const avant = await lire(lecture(z));
      expect(valeur(avant, "cellules-comptees")).toBe(4);
      expect(avant.rubriques.find((x) => x.id === "cellules-comptees")!.sources[0]).toMatchObject({ edition: "Grille de 1,1 km", version: "gdv_1" });
      expect(avant.rubriques.find((x) => x.id === "cellules-comptees")!.manques).toEqual([motifRepli(9.28)]);
      expect(origine.requetes).toBe(0);
    } finally {
      process.env["GEODATA_TERRAIN_DISTANT_URL"] = actuel;
      ecoute.closeAllConnections();
      await new Promise<void>((ok) => ecoute.close(() => ok()));
      rmSync(dossier, { recursive: true, force: true });
    }
    const apres = await lire(lecture(z));
    expect(valeur(apres, "cellules-comptees")).toBe(28);
    expect(apres.rubriques.flatMap((x) => x.manques)).toEqual([]);
  });

  it("un autre refus du service (redirection de la source) reste « non évalué » : la grille publiée ne le masque pas", async () => {
    const z = emprise(100, 100, 7, 4);
    publiee(z);
    origine.redirige = true;
    await expect(lireOccupation(z)).rejects.toMatchObject({ etat: "refuse" });
    expect((await lire(lecture(z))).rubriques[0]!.motif).toBe(MOTIFS_OCCUPATION.muette);
    expect(grilles.lue).not.toHaveBeenCalled();
  });

  it("source muette : non évalué avec son motif, sans passer à la grille publiée ; une zone déjà comptée reste lisible", async () => {
    // L'autre zone est dans une tuile voisine, jamais demandée : rien du cache du service ne peut y répondre.
    const deja = emprise(100, 100, 7, 4), autre = emprise(36_100, 100, 7, 4);
    publiee(autre);
    await lire(lecture(deja));
    origine.panne = true;
    expect(valeur(await lire(lecture(deja)), "cellules-comptees")).toBe(28);
    const r = await lire(lecture(autre));
    expect(r).toMatchObject({ methode: null, portee: null, rubriques: [{ etat: "non évalué", valeur: null, motif: MOTIFS_OCCUPATION.muette }] });
    expect(grilles.lue).not.toHaveBeenCalled();
  });

  it("service arrêté : la grille publiée sert et le dit, avec son pas, son édition et sa source ; une zone déjà comptée reste à 10 m", async () => {
    const deja = emprise(100, 100, 7, 4), z = emprise(9000, 9000, 7, 4);
    await lire(lecture(deja));
    const avant = origine.requetes;
    await new Promise<void>((ok) => { serveur.closeAllConnections(); serveur.close(() => ok()); });
    grilles.lue.mockResolvedValue({ grille: { largeur: 6, hauteur: 6, emprise: z, nodata: -1, valeurs: new Float32Array(36).fill(50) }, description: {} });
    const r = await lire(lecture(z)), part = r.rubriques.find((x) => x.id === "part-classe")!;
    expect([part.lieu, part.valeur, valeur(r, "cellules-comptees"), valeur(r, "pas-de-la-grille-metres")]).toEqual(["Bâti", 100, 36, 9.28]);
    expect(part.sources[0]).toMatchObject({ nom: "Occupation du sol (essai)", edition: "Grille de 1,1 km", version: "gdv_1", empreinte: "a".repeat(64) });
    expect(part.manques).toEqual([motifRepli(9.28)]);
    expect(motifRepli(1113.2)).toBe(`Lecture à 10 m indisponible : valeurs lues sur la grille publiée, plus grossière (cellules d’environ ${(1113).toLocaleString("fr-FR")} m).`);
    const gardee = await lire(lecture(deja));
    expect([valeur(gardee, "cellules-comptees"), gardee.rubriques.flatMap((x) => x.manques)]).toEqual([28, []]);
    expect(origine.requetes).toBe(avant);
  });

  it("l'édition publiée commande : retirée, rien n'est lu, même pour une zone déjà comptée", async () => {
    const z = emprise(100, 100, 7, 4);
    await lire(lecture(z));
    const avant = origine.requetes;
    expect((await lire(lecture(z, []))).rubriques[0]!.motif).toBe(MOTIFS_OCCUPATION.aucune);
    expect((await lire(lecture(emprise(20_000, 100, 7, 3), []))).rubriques[0]!.motif).toBe(MOTIFS_OCCUPATION.aucune);
    expect(origine.requetes).toBe(avant);
  });

  it("site privé actif : rien ne sort ; la grille publiée sert si elle a des cellules dans la zone, sinon le motif est dit", async () => {
    const z = emprise(100, 100, 7, 4);
    const prive = () => dansContexteConfidentiel(true, () => lire(lecture(z)));
    expect((await prive()).rubriques[0]!.motif).toBe(MOTIFS_OCCUPATION.privee);
    publiee(z);
    expect(valeur(await prive(), "cellules-comptees")).toBe(4);
    expect(origine.requetes).toBe(0);
  });

  it("garde la grille publiée pour une zone au-delà du plafond, un autre millésime ou un serveur sans lecture distante", async () => {
    const grande = emprise(100, 100, 2001, 2000), petite = emprise(100, 100, 7, 4);
    publiee(grande);
    expect(valeur(await lire(lecture(grande)), "cellules-comptees")).toBe(4);
    publiee(petite);
    expect(valeur(await lire(lecture(petite, [{ ...edition, periode: "2020" }])), "cellules-comptees")).toBe(4);
    delete process.env["GEODATA_TERRAIN_DISTANT_URL"];
    expect(valeur(await lire(lecture(petite)), "cellules-comptees")).toBe(4);
    expect(origine.requetes).toBe(0);
  });
});
