import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleMaptilerFadi, definirCompteOnglet, oublierCleMaptilerFadi, verifierIdentiteOnglet } from "./maptiler";
import { lireFondsFournis } from "./fonds-fournis";

/**
 * #914 : un refus dont le corps n'est jamais lu reste, pour le navigateur, une requête en cours. La page ne revient pas
 * au repos réseau (recette appels-doublons : parcours étape 1 et projets-sources en délai dépassé, réponse 404
 * « non_fournie » de GET /geodata/api/cle-maptiler?usage=parcelle). Chaque refus est donc lu jusqu'au bout.
 */
const servies: Response[] = [];
const refus = (status: number) => {
  const r = new Response(JSON.stringify({ error: "refus" }), { status, headers: { "content-type": "application/json" } });
  servies.push(r);
  return r;
};

afterEach(() => {
  servies.length = 0;
  definirCompteOnglet(null);
  oublierCleMaptilerFadi();
  vi.unstubAllGlobals();
});

describe("#914 — le corps d'une réponse refusée est toujours lu", () => {
  it.each([404, 403, 500])("clé MapTiler fournie : refus %i lu, clé vide", async (status) => {
    vi.stubGlobal("fetch", vi.fn(async () => refus(status)));
    expect(await cleMaptilerFadi("parcelle")).toBe("");
    expect(servies.map((r) => r.bodyUsed)).toEqual([true]);
  });
  it.each([[401, "changee"], [500, "inconnue"]] as const)("identité de l'onglet : refus %i lu", async (status, attendu) => {
    definirCompteOnglet("compte-a");
    vi.stubGlobal("fetch", vi.fn(async () => refus(status)));
    expect(await verifierIdentiteOnglet()).toBe(attendu);
    expect(servies.map((r) => r.bodyUsed)).toEqual([true]);
  });
  it("fonds fournis : refus lu, liste vide", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => refus(403)));
    expect(await lireFondsFournis()).toEqual([]);
    expect(servies.map((r) => r.bodyUsed)).toEqual([true]);
  });
  it("outil Parcelle : aucune lecture ne laisse le corps d'un refus de côté", () => {
    const page = readFileSync(new URL("../../public/parcelle/index.html", import.meta.url), "utf8");
    // Forme fautive : « r.ok ? r.json() : null » (ou undefined), le refus n'étant jamais lu.
    expect(page.match(/r\.ok\?\(?(?:await )?r\.json\(\)\)?(?:\.id)?:(?:null|undefined)\b/g) ?? []).toEqual([]);
    expect(page).toContain("r.ok?r.json():r.text().then(()=>null)");
  });
});
