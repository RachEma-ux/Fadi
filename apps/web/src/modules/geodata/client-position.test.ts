/** E79 : la position d'un point ne part jamais dans l'adresse d'une demande ; elle resterait dans les journaux d'accès. */
import { afterEach, expect, it, vi } from "vitest";
import * as client from "./client";

const LON = 7.12345, LAT = 46.54321;
afterEach(() => void vi.unstubAllGlobals());

it("chaque lecture au point envoie sa position dans le corps", async () => {
  const demandes: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    demandes.push({ url: String(url), init });
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  await client.api.paysAuPoint(LON, LAT);
  await client.api.unitesAuPoint("MA", LON, LAT);
  await client.api.proximitePoint(LON, LAT, 500, ["couche"]);
  await client.api.valeurRaster("couche", LON, LAT);
  await client.api.terrainPoint(LON, LAT, "MNT");
  await client.api.terrainHauteur("mnt", "mns", LON, LAT);
  await client.api.populationAuPoint(LON, LAT);
  expect(demandes).toHaveLength(7);
  for (const { url, init } of demandes) {
    expect(url).not.toMatch(/7\.12|46\.54/);
    expect(init?.method, url).toBe("POST");
    const { lon, lat } = JSON.parse(String(init?.body)) as Record<string, string | number>;
    expect([Number(lon), Number(lat)], url).toEqual([LON, LAT]);
  }
});
