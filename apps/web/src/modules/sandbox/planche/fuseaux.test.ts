import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fuseauxDuNavigateur } from "./fuseaux";
import { decalageServeur } from "./use-fuseau-solaire";

/** Tables telles que le serveur les sert (tzdata 2026e) ; `fuseau-solaire.test.ts`, côté API, tient ces mêmes instants sur la source réelle. */
const utc = (iso: string) => Date.parse(`${iso}:00Z`);
const TABLES: Readonly<Record<string, { readonly initial: number; readonly transitions: readonly { readonly utc: number; readonly minutes: number }[] }>> = {
  "Europe/Zurich": { initial: 60, transitions: [{ utc: utc("2026-03-29T01:00"), minutes: 120 }, { utc: utc("2026-10-25T01:00"), minutes: 60 }] },
  "Africa/Casablanca": { initial: 60, transitions: [{ utc: utc("2026-02-15T02:00"), minutes: 0 }, { utc: utc("2026-03-22T02:00"), minutes: 60 }, { utc: utc("2026-09-20T01:00"), minutes: 0 }] },
  UTC: { initial: 0, transitions: [] },
};
const decalage = (zone: string, mois: number, jour: number, heure: number) => decalageServeur(zone, 2026, mois, jour, heure);

describe("Heure légale : décalage lu dans la table du serveur", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (adresse: string) => {
      const zone = new URL(adresse, "http://localhost").searchParams.get("zone") ?? "";
      const table = TABLES[zone];
      return Response.json(table
        ? { format: "fuseau-solaire/1", etat: "qualifie", zone, tzdata: "2026e", deUtc: utc("2025-12-31T00:00"), aUtc: utc("2027-01-02T00:00"), ...table }
        : { format: "fuseau-solaire/1", etat: "non-evalue", motif: "zone-inconnue" });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("Europe/Zurich : UTC+1 en hiver, UTC+2 en été ; UTC : 0 ; fuseau inconnu ou ambigu : le motif, jamais un décalage", async () => {
    expect(await decalage("Europe/Zurich", 1, 15, 12)).toBe(60);
    expect(await decalage("Europe/Zurich", 6, 21, 14.5)).toBe(120);
    expect(await decalage("UTC", 6, 21, 12)).toBe(0);
    expect(await decalage("Pas/UnFuseau", 6, 21, 12)).toBe("non-lue");
    expect(await decalage("CST", 6, 21, 12)).toBe("ambigu");
  });
  it("F17, lot R : dernier dimanche de mars 2026 à Zurich, UTC+1 avant 2 h, heure sautée de 2 h à 3 h, UTC+2 ensuite", async () => {
    expect(await decalage("Europe/Zurich", 3, 29, 1)).toBe(60);
    expect(await decalage("Europe/Zurich", 3, 29, 1 + 59 / 60)).toBe(60);
    expect(await decalage("Europe/Zurich", 3, 29, 2)).toBe("sautee");
    expect(await decalage("Europe/Zurich", 3, 29, 2 + 59 / 60)).toBe("sautee");
    expect(await decalage("Europe/Zurich", 3, 29, 3)).toBe(120);
    expect(await decalage("Europe/Zurich", 3, 29, 12)).toBe(120);
  });
  it("dernier dimanche d'octobre 2026 à Zurich : UTC+2 avant 2 h, heure répétée de 2 h à 3 h, UTC+1 ensuite", async () => {
    expect(await decalage("Europe/Zurich", 10, 25, 1)).toBe(120);
    expect(await decalage("Europe/Zurich", 10, 25, 2)).toBe("repetee");
    expect(await decalage("Europe/Zurich", 10, 25, 2 + 59 / 60)).toBe("repetee");
    expect(await decalage("Europe/Zurich", 10, 25, 3)).toBe(60);
    expect(await decalage("Europe/Zurich", 10, 25, 12)).toBe(60);
  });
  it("Maroc 2026 : UTC pendant le ramadan, UTC+1 jusqu'au 20 septembre, UTC ensuite", async () => {
    expect(await decalage("Africa/Casablanca", 1, 15, 12)).toBe(60);
    expect(await decalage("Africa/Casablanca", 2, 15, 2.5)).toBe("repetee");
    expect(await decalage("Africa/Casablanca", 3, 1, 12)).toBe(0);
    expect(await decalage("Africa/Casablanca", 3, 22, 2.5)).toBe("sautee");
    expect(await decalage("Africa/Casablanca", 6, 21, 12)).toBe(60);
    expect(await decalage("Africa/Casablanca", 9, 20, 1.5)).toBe("repetee");
    expect(await decalage("Africa/Casablanca", 12, 21, 12)).toBe(0);
  });
});

describe("Cas 2, lot 5 — fuseaux lus dans la base du navigateur", () => {
  it("liste des fuseaux : celle du navigateur", () => {
    const l = fuseauxDuNavigateur();
    expect(Array.isArray(l)).toBe(true);
    if (l.length) expect(l).toContain("Europe/Zurich");
  });
});
