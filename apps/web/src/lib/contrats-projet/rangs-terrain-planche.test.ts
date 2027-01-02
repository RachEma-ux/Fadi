import { afterEach, describe, expect, it, vi } from "vitest";
import { controleProfilA10 as controle } from "./terrain-scene-a10";
import { lireRangs } from "../../modules/sandbox/planche/terrain-geodata";

const lignes = [[[1, 45], [2, 45]], [[1, 46], [2, 46]]] as const;
const empreinte = "a".repeat(64);

/** Zones demandées au catalogue. */
const zones: unknown[] = [];

/** Serveur simulé : catalogue donné, profil à une altitude, reçu joint seulement si une version est imposée. */
function serveur(jeux: unknown[], recuFaux = false, latCouverte = Infinity) {
  const demandes: Record<string, unknown>[] = [];
  zones.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (adresse: string, init?: RequestInit) => {
    // La zone part dans le corps, jamais dans l'adresse : elle couvre les deux rangs.
    if (adresse.endsWith("/jeux")) { zones.push(JSON.parse(String(init?.body))); return Response.json({ jeux }); }
    const d = JSON.parse(String(init?.body)) as Record<string, unknown> & { ligne: number[][]; versionId?: string };
    demandes.push(d);
    const source = d.versionId ?? "mondial";
    const points = d.ligne.map(([lon, lat]) => ({ lon, lat, 
      ...(lat! < latCouverte ? { altitude: 0, source } : { altitude: null, source: null }), interpolee: false }));
    return Response.json({ points, sources: [{ versionId: source, produit: "MNT" }],
      ...(d.versionId ? { recu: { versionId: d.versionId, empreinte: recuFaux ? "b".repeat(64) : empreinte,
        droits: { consultation: "autorise", calcul: "autorise" }, echantillons: points.filter(p => p.altitude !== null) } } : {}) });
  }));
  return demandes;
}

describe("Terrain GeoData lu par rangs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("impose à chaque rang la version locale affichée et son empreinte", async () => {
    const demandes = serveur([{ versionId: "fine", empreinte, pas: { metres: 1 } }, { versionId: "affichee", empreinte, pas: { metres: 5 } }]);
    const { rangs } = await lireRangs(controle, lignes, 10, "MNT", undefined, "affichee");
    expect(rangs).toHaveLength(2);
    expect(zones).toEqual([{ produit: "MNT", ouest: 1, sud: 45, est: 2, nord: 46 }]);
    expect(demandes.map(d => [d["versionId"], d["empreinte"]])).toEqual([["affichee", empreinte], ["affichee", empreinte]]);
  });

  it("refuse un reçu qui ne correspond pas à la version imposée", async () => {
    serveur([{ versionId: "affichee", empreinte, pas: { metres: 5 } }], true);
    await expect(lireRangs(controle, lignes, 10, "MNT")).rejects.toThrow("non attestée");
  });

  it("rend des lacunes pour un rang hors couverture, sans perdre les rangs couverts", async () => {
    serveur([{ versionId: "affichee", empreinte, pas: { metres: 5 } }], false, 46);
    const { rangs, sources } = await lireRangs(controle, lignes, 10, "MNT");
    expect(rangs.map(r => r.map(p => p.altitude))).toEqual([[0, 0], [null, null]]);
    expect(sources.map(s => s.versionId)).toEqual(["affichee"]);
  });

  it("garde la lecture du fond mondial, sans version ni reçu", async () => {
    const demandes = serveur([{ versionId: "mondial", empreinte: null, pas: { metres: 30 } }]);
    const { sources } = await lireRangs(controle, lignes, 10, "MNT", undefined, "mondial");
    expect(sources.map(s => s.versionId)).toEqual(["mondial"]);
    expect(demandes.every(d => !("versionId" in d) && !("empreinte" in d))).toBe(true);
  });
});
