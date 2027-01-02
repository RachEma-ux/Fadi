import type { VersionLue } from "@parcours/geodata-model";
import { describe, expect, it, vi } from "vitest";
import type { JeuTerrainRecu } from "./client";
import { droitsRelief, versionsParCouche } from "./versions-lues";

const version = (id: string) => ({ id }) as VersionLue;

describe("versions citées par une lecture de site (GWS-475)", () => {
  it("une lecture par couche ; une couche refusée ou passée à une autre version reste absente", async () => {
    const lire = vi.fn(async (id: string) => {
      if (id === "refusee") throw new Error("403");
      return { version: version(id === "remplacee" ? "nouvelle" : `v-${id}`) };
    });
    const r = await versionsParCouche([
      { versionId: "v-a", coucheId: "a" }, { versionId: "v-a", coucheId: "a" }, { versionId: "v-r", coucheId: "refusee" },
      { versionId: "ancienne", coucheId: "remplacee" }, { versionId: "v-x", coucheId: null },
    ], lire);
    expect([...r.keys()]).toEqual(["v-a"]);
    expect(lire).toHaveBeenCalledTimes(3);
  });
  it("relief : droits de la version lue seulement ; rien sinon, ni en cas de panne", async () => {
    const jeu = { versionId: "vt", empreinte: "e", droits: { partage: "autorise" } } as unknown as JeuTerrainRecu;
    const lieu = { lon: 1, lat: 2 };
    expect(await droitsRelief("vt", lieu, async () => ({ jeux: [jeu] }))).toEqual({ empreinte: "e", droits: { partage: "autorise" } });
    expect(await droitsRelief("autre", lieu, async () => ({ jeux: [jeu] }))).toEqual({});
    expect(await droitsRelief("vt", lieu, async () => { throw new Error("panne"); })).toEqual({});
  });
});
