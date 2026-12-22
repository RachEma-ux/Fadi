/** B4 : statistiques de la fiche et route de lecture, sur une base simulée et des données fictives. */
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: { query: base.query, connect: async () => ({ query: base.query, release: () => undefined }) }, db: {} }));
import { statistiquesTerritorialesRouter } from "../../routes/geodata/statistiques-territoriales.js";

const DROITS = { consultation: "autorise", calcul: "autorise", stockage: "autorise", export: "autorise" };
type Niveau = "royaume" | "regions" | "provinces" | "communes";
const cles = { royaume: "hcp-rgph2024-royaume", regions: "hcp-rgph2024-population-regions", provinces: "hcp-rgph2024-population-provinces", communes: "hcp-rgph2024-population-communes" };
const lignes = (...x: (number | null)[]) => x.map((population, i) => ({ code: `0${i}`, population }));

/** Réponses de la base, par lecture ; chaque essai n'en change qu'une. */
interface Temoin {
  couche: Record<string, unknown> | null; objet: boolean;
  population: { valeur: number | null; motif: string | null; periode: string | null } | null;
  niveaux: Partial<Record<Niveau, (ReturnType<typeof lignes>)>>;
  zone: Record<string, unknown> | null; reference: Record<string, unknown> | null; recensements: number;
}
let t: Temoin;
beforeEach(() => {
  t = {
    couche: { couche_id: "c", version_id: "v-regions", source_id: "s", privee: false, qualification: "qualifiee", droits: DROITS, attribution: "Témoin", licence: "CC BY 4.0" },
    objet: true, population: { valeur: 40, motif: null, periode: "RGPH 2024" },
    niveaux: { royaume: lignes(100), regions: lignes(40, 60), provinces: lignes(10, 30, 60), communes: lignes(0, 82, null) },
    zone: { empreinte: "e", aire: 2_000_000, definition: "d", unite: "personnes", periode: "RGPH 2024", valeur: 40, motif: null, incomplet: false, meme_emprise: true },
    reference: null, recensements: 1,
  };
  base.query.mockReset().mockImplementation(async (sql: string, p: unknown[] = []) => {
    const rendre = (rows: unknown[]) => ({ rows, rowCount: rows.length });
    if (/FROM geodata_espaces/.test(sql)) return rendre([{ id: "e", type: "personnel", cree_le: "" }]);
    if (/SELECT 1 AS ok/.test(sql)) return rendre(t.objet ? [{ ok: 1 }] : []);
    if (/couche_titre/.test(sql)) return rendre(t.couche ? [t.couche] : []);
    if (/DISTINCT ON/.test(sql)) return rendre((Object.keys(t.niveaux) as Niveau[]).map((n) => ({ cle: cles[n], version: `v-${n}` })));
    if (/jsonb_agg/.test(sql)) return rendre((JSON.parse(p[0] as string) as { niveau: Niveau; cle: string; version: string }[]).map((d) => (
      { niveau: d.niveau, cle: d.cle, version: d.version, empreinte: "e", attribution: "Témoin", licence: "CC BY 4.0 ; contours ODbL", periode: "RGPH 2024", indicateur: "i", lignes: t.niveaux[d.niveau] })));
    if (/WITH lectures/.test(sql)) return rendre(!t.zone ? [] : (JSON.parse(p[1] as string) as unknown[]).map((_, i) => (i ? { ...t.zone, periode: "RGPH 2014", valeur: 32 } : t.zone)));
    if (/count\(DISTINCT i.periode\)/.test(sql)) return rendre([{ recensements: t.recensements }]);
    if (/AS "indicateurId"/.test(sql)) return rendre(t.reference ? [t.reference] : []);
    if (/AS indicateur, i.unite/.test(sql)) return rendre(t.population ? [{ indicateur: "i", unite: "personnes", ...t.population }] : []);
    if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)/.test(sql)) return rendre([]);
    throw new Error(`Lecture non prévue : ${sql.slice(0, 80)}`);
  });
});

const app = express().use((req, _res, next) => { (req as unknown as { user: object }).user = { id: "compte" }; next(); }).use(statistiquesTerritorialesRouter);
const lire = () => request(app).get("/couches/c/objets/00/statistiques");

describe("GET /couches/:id/objets/:code/statistiques", () => {
  it("rend densité, part, évolution non évaluée et contrôle des totaux", async () => {
    const r = await lire();
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      periode: "RGPH 2024", population: { valeur: 40 },
      densite: { mesure: { valeur: 20 }, raison: null }, part: { mesure: { valeur: 40 }, raison: null },
      evolution: { mesure: { valeur: null, motifAbsence: "non-evaluee" }, raison: "un-seul-recensement", depuis: null },
      controle: { pays: 100, niveaux: [
        { niveau: "regions", etat: "concordant", ecart: 0 }, { niveau: "provinces", etat: "concordant", ecart: 0 },
        { niveau: "communes", etat: "incomplet", unites: 3, sansValeur: 1, population: 82, ecart: 18 },
      ] },
      sources: [{ attribution: "Témoin", periode: "RGPH 2024", licences: ["CC BY 4.0", "CC BY 4.0 ; contours ODbL"] }],
    });
    // Aucun identifiant de version, de couche ni de source dans la réponse.
    expect(JSON.stringify(r.body)).not.toMatch(/v-regions|versionId|coucheId|sourceId/);
    expect(base.query.mock.calls[1]![0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  });
  it("mêmes droits que les lectures voisines", async () => {
    t.objet = false;
    expect((await lire()).status).toBe(404);
    t.objet = true;
    t.couche = { ...t.couche, droits: { ...DROITS, calcul: "refuse" } };
    expect((await lire()).body).toMatchObject({ error: "usage_refuse" });
    t.couche = { ...t.couche, droits: DROITS, qualification: "provisoire" };
    expect((await lire()).status).toBe(422);
    t.couche = { ...t.couche, qualification: "qualifiee" };
    t.population = null;
    expect((await lire()).status).toBe(422);
    t.couche = null;
    expect((await lire()).body).toMatchObject({ error: "not_found", message: "Ressource introuvable." });
  });
  it("contour incomplet ou absent : densité non évaluée, part gardée", async () => {
    t.zone = { ...t.zone, incomplet: true };
    expect((await lire()).body).toMatchObject({ densite: { mesure: { valeur: null }, raison: "contour-incomplet" }, part: { mesure: { valeur: 40 } } });
    t.zone = null;
    expect((await lire()).body.densite).toMatchObject({ mesure: { valeur: null }, raison: "sans-contour" });
  });
  it("sans le niveau du pays : ni part ni contrôle ; sans les communes : la part reste", async () => {
    delete t.niveaux.communes;
    expect((await lire()).body).toMatchObject({ part: { mesure: { valeur: 40 } }, controle: null });
    delete t.niveaux.royaume;
    expect((await lire()).body).toMatchObject({ part: { mesure: { valeur: null }, raison: "sans-total" }, controle: null });
  });
  it("séries incohérentes : aucun contrôle ; donnée privée : aucune part du pays", async () => {
    t.niveaux.regions = [{ code: "00", population: 40 }, { code: "00", population: 60 }];
    expect((await lire()).body.controle).toBeNull();
    t.couche = { ...t.couche, privee: true };
    expect((await lire()).body.part).toMatchObject({ mesure: { valeur: null }, raison: "sans-total" });
  });
  it("valeur absente : motif gardé, jamais zéro", async () => {
    t.population = { valeur: null, motif: "non-publiee", periode: "RGPH 2024" };
    t.zone = { ...t.zone, valeur: null, motif: "non-publiee" };
    expect((await lire()).body).toMatchObject({ population: { valeur: null, motifAbsence: "non-publiee" }, densite: { raison: "sans-valeur" }, part: { raison: "sans-valeur" } });
  });
  it("évolution : calculée dès qu'un recensement antérieur comparable existe", async () => {
    t.recensements = 2;
    expect((await lire()).body.evolution).toMatchObject({ raison: "sans-reference" });
    t.reference = { versionId: "v0", coucheId: "c0", code: "00", indicateurId: "i0", periode: "RGPH 2014" };
    expect((await lire()).body.evolution).toEqual({ mesure: { valeur: 25, motifAbsence: null }, raison: null, depuis: "RGPH 2014" });
    t.zone = { ...t.zone, meme_emprise: false };
    expect((await lire()).body.evolution).toMatchObject({ mesure: { valeur: null }, raison: "non-comparable" });
  });
});
