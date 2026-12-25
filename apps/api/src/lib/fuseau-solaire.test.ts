import { describe, expect, it } from "vitest";
import { tableFuseauSolaire } from "./fuseau-solaire.js";

const casa = "Africa/Casablanca";
const bascule = Date.UTC(2026,8,20,2);
const offset = (z: string) => z === casa ? (instant: number) => instant < bascule ? 60 : 0 : null;
describe("F17 : autorité du serveur, version vérifiée", () => {
  it("ne crée aucune table sans version qualifiée ni si le canari diverge", () => {
    expect(tableFuseauSolaire(casa, 2026, { version: undefined, offset })).toMatchObject({ etat:"non-evalue", motif:"version-absente" });
    expect(tableFuseauSolaire(casa, 2026, { version:"2026b", offset })).toMatchObject({ etat:"non-evalue", motif:"version-perimee" });
    expect(tableFuseauSolaire(casa, 2026, { version:"2026c", offset:() => () => 60 })).toMatchObject({ etat:"non-evalue", motif:"source-incoherente" });
  });
  it("qualifie la période bornée, localise à la minute UTC et refuse zone/année non supportées", () => {
    const source = { version:"2026c", offset };
    const r = tableFuseauSolaire(casa, 2026, source);
    expect(r).toMatchObject({ etat:"qualifie", zone:casa, tzdata:"2026c", initial:60, transitions:[{ utc:bascule, minutes:0 }] });
    expect(tableFuseauSolaire("Fausse/Zone", 2026, source)).toMatchObject({ etat:"non-evalue", motif:"zone-inconnue" });
    expect(tableFuseauSolaire(casa, 2101, source)).toMatchObject({ etat:"non-evalue", motif:"periode-invalide" });
  });
  it("refuse une abréviation ou un décalage signé, même si la source les connaît", () => {
    const source = { version:"2026c", offset: (z: string) => offset(z) ?? (() => 60) };
    for (const z of ["CST", "IST", "EST5EDT", "GMT+1", "+0530", "Etc/GMT-1"])
      expect(tableFuseauSolaire(z, 2026, source), z).toMatchObject({ etat:"non-evalue", motif:"zone-ambigue" });
    for (const z of ["UTC", "America/Port-au-Prince", "America/Argentina/Buenos_Aires", "Asia/Kolkata"])
      expect(tableFuseauSolaire(z, 2026, source), z).toMatchObject({ etat:"qualifie" });
  });
  it("relève deux transitions espacées de moins de six heures", () => {
    const aller = Date.UTC(2026,3,5,1), retour = Date.UTC(2026,3,5,4);
    const proche = (z: string) => z === casa ? offset(z) : z === "Test/Proche"
      ? (instant: number) => instant >= aller && instant < retour ? 120 : 60 : null;
    const r = tableFuseauSolaire("Test/Proche", 2026, { version:"2026c", offset:proche });
    expect(r).toMatchObject({ etat:"qualifie", initial:60, transitions:[{ utc:aller, minutes:120 }, { utc:retour, minutes:60 }] });
  });
  it("qualifie la source réelle ou s'abstient explicitement ; le résultat n'est jamais inventé", () => {
    const r = tableFuseauSolaire(casa, 2026);
    if (r.etat === "qualifie") {
      expect(r.tzdata).toBe(process.versions.tz);
      expect(r.transitions.some((x) => x.minutes === 0 && new Date(x.utc).toISOString().startsWith("2026-09-20"))).toBe(true);
    } else expect(["version-absente", "version-perimee", "source-incoherente"]).toContain(r.motif);
  });
  // Mêmes instants que la table servie dans `apps/web/src/modules/sandbox/planche/fuseaux.test.ts`.
  it("changements d'heure de 2026 lus dans la source réelle : Zurich et le Maroc", () => {
    const lus = (zone: string) => {
      const r = tableFuseauSolaire(zone, 2026);
      if (r.etat !== "qualifie") return r.motif;
      return [r.initial, ...r.transitions.filter((x) => x.utc < Date.UTC(2027, 0, 1)).map((x) => `${new Date(x.utc).toISOString().slice(0, 16)} ${x.minutes}`)];
    };
    expect(lus("Europe/Zurich")).toEqual([60, "2026-03-29T01:00 120", "2026-10-25T01:00 60"]);
    expect(lus(casa)).toEqual([60, "2026-02-15T02:00 0", "2026-03-22T02:00 60", "2026-09-20T01:00 0"]);
  });
});
