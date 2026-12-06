import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { execute, journal } = vi.hoisted(() => ({ execute:vi.fn(), journal:vi.fn() }));
vi.mock("../db/client.js", () => ({ db:{ execute, transaction:async (f: (tx:{ execute:typeof execute })=>unknown) => f({execute}) } }));
vi.mock("./audit.js", () => ({ audit:journal }));
import { traiterFichierBois } from "./sandbox-catalogue-bois.js";

const dialecte = new PgDialect();
const entete = "identifiant;version;nom;source;genre;reference;epaisseur\n";
const csv = entete + "p1;2;Panneau;Fiche;matiere-panneau;RP;0,019";
const args = { kind:"catalogue" as const, nom:"essai.csv", compte:"admin-test", ip:null, octets:Buffer.from(csv), apercu:false };
const statements = () => execute.mock.calls.map(([q]) => dialecte.sqlToQuery(q).sql);
describe("import atomique du catalogue bois", () => {
  beforeEach(()=>{ vi.clearAllMocks(); execute.mockReset(); execute.mockResolvedValue({ rows:[] }); });
  it("ne fait que comparer les références en aperçu", async () => {
    expect(await traiterFichierBois({ ...args, apercu:true })).toMatchObject({ ok:true, aAjouter:1, ajoutes:0 });
    expect(statements()).toHaveLength(1);
    expect(statements()[0]).toMatch(/^SELECT/);
    expect(journal).not.toHaveBeenCalled();
  });
  it("refuse un lot mixte avant toute archive", async () => {
    const r = await traiterFichierBois({ ...args, octets:Buffer.from(csv+"\np2;1;Panneau;;matiere-panneau;RP;0,019") });
    expect(r).toMatchObject({ ok:false, motif:"lecture" });
    expect(statements()).toHaveLength(1);
    expect(statements()[0]).toMatch(/^LOCK/);
    expect(journal).not.toHaveBeenCalled();
  });
  it("refuse de réécrire une version et distingue un rejeu identique", async () => {
    execute.mockResolvedValueOnce({ rows:[] }).mockResolvedValueOnce({ rows:[{id:"p1",version:2,identique:false}] });
    expect(await traiterFichierBois(args)).toMatchObject({ ok:false, motif:"versions", conflits:[{id:"p1",version:2}] });
    expect(statements()).toHaveLength(2);
    execute.mockClear();
    execute.mockResolvedValueOnce({ rows:[] }).mockResolvedValueOnce({ rows:[{id:"p1",version:2,identique:true}] });
    expect(await traiterFichierBois(args)).toMatchObject({ ok:true, deja:1, ajoutes:0 });
    expect(statements()).toHaveLength(2);
  });
  it("archive les octets originaux et réutilise une seule insertion bornée et paramétrée", async () => {
    execute.mockResolvedValueOnce({ rows:[] }).mockResolvedValueOnce({ rows:[] }).mockResolvedValueOnce({ rows:[{id:"archive"}] });
    expect(await traiterFichierBois(args)).toMatchObject({ ok:true, ajoutes:1, fichierId:"archive" });
    expect(statements()[2]).toMatch(/INSERT INTO sandbox_bibliotheque_fichiers/);
    expect(dialecte.sqlToQuery(execute.mock.calls[2]![0]).params).toContainEqual(args.octets);
    expect(statements()[3]).toMatch(/INSERT INTO sandbox_catalogue_bois/);
    expect(journal).toHaveBeenCalledTimes(1);
  });
});
