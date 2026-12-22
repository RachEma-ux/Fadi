import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, modeleVide, poserJalon, registreCompte, registreVide, v3, type RegistreVersions } from "@parcours/sandbox-planche-model";

const local = vi.hoisted(() => new Map<string, string>());
vi.mock("../../../lib/local-store", () => ({ localStore: {
  getValueChecked: async (k: string) => local.get(k) ?? null,
  setValueChecked: async (k: string, v: string) => void local.set(k, v),
  removeValue: async (k: string) => void local.delete(k),
} }));
import { creerSuiviVersionsCompte } from "./versions-compte";
import { enregistrerContenuJalon, enregistrerRegistre } from "./versions-stockage";
import type { SortJalon } from "./planches-client";

const dessin = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
const pose = (r: RegistreVersions, id: string) => poserJalon(r, dessin, { nom: id, date: "2026-12-22T15:00:00.000Z", id });

describe("jalons d'une Planche sur le compte", () => {
  let ranges: string[], jalon: number | null, versions: boolean, envois: string[];
  const sorts: Record<string, SortJalon>[] = [];
  let registre: RegistreVersions;
  const suivi = () => creerSuiviVersionsCompte({ info: () => ({ id: "p", nom: "P", altitudeRef: null }) as never, registreChange: () => undefined, sorts: (_id, s) => sorts.push(Object.fromEntries(s)), delai: 0 });
  const dernier = async (n: number) => { await vi.waitFor(() => expect(sorts.length).toBe(n)); return sorts[n - 1]; };

  beforeEach(async () => {
    local.clear(); sorts.length = 0; ranges = []; jalon = 201; versions = true; envois = [];
    const a = pose(registreVide(), "a"), b = pose(a.registre, "b");
    registre = b.registre;
    await enregistrerRegistre("p", registre);
    await enregistrerContenuJalon("p", "a", a.contenu);
    await enregistrerContenuJalon("p", "b", b.contenu);
    vi.stubGlobal("fetch", async (adresse: string) => {
      if (/\/versions$/.test(adresse)) return versions ? Response.json({ infos: null, registre: registreCompte(registre), jalons: ranges }) : new Response(null, { status: 503 });
      const id = adresse.split("/").at(-1)!;
      envois.push(id);
      if (jalon === null) throw new TypeError("hors ligne");
      if (jalon === 201) ranges.push(id);
      return Response.json({}, { status: jalon });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("chaque issue de l'envoi se dit ; un jalon rangé n'est plus envoyé", async () => {
    const s = suivi();
    for (const [statut, sort] of [[413, "taille"], [400, "refus"], [503, "attente"], [null, "attente"], [201, "range"]] as const) {
      jalon = statut;
      s.signaler("p");
      expect(await dernier(sorts.length + 1)).toEqual({ a: sort, b: sort });
    }
    envois = [];
    s.signaler("p");
    expect(await dernier(sorts.length + 1)).toEqual({ a: "range", b: "range" });
    expect(envois).toEqual([]);
  });
  it("compte injoignable : rien n'est confirmé, ce qui l'était le reste", async () => {
    const s = suivi();
    versions = false;
    s.signaler("p");
    expect(await dernier(1)).toEqual({ a: "attente", b: "attente" });
    versions = true;
    s.signaler("p");
    await dernier(2);
    versions = false;
    s.signaler("p");
    expect(await dernier(3)).toEqual({ a: "range", b: "range" });
  });
  it("à l'ouverture, un jalon jamais arrivé repart ; sans contenu ici, il est dit resté ailleurs", async () => {
    ranges = ["a"];
    await suivi().tirer("p");
    expect(await dernier(1)).toEqual({ a: "range", b: "range" });
    expect(envois).toEqual(["b"]);
    ranges = ["a"];
    local.delete("sandbox-planche-jalon/p/b");
    await suivi().tirer("p");
    expect(await dernier(2)).toEqual({ a: "range", b: "ailleurs" });
  });
  it("à l'ouverture, rien ne part quand le compte a déjà les mêmes informations et le même registre", async () => {
    const ecrits: string[] = [];
    let infos: unknown = { altitudeRef: null }, compte = registre;
    vi.stubGlobal("fetch", async (_adresse: string, o?: RequestInit) => {
      ecrits.push(o?.method ?? "GET");
      return Response.json({ infos, registre: registreCompte(compte), jalons: ["a", "b"] });
    });
    const s = suivi();
    // L'écran et la reprise lisent ensemble : une seule lecture.
    await Promise.all([s.tirer("p"), s.reprendre("p")]);
    await new Promise((r) => setTimeout(r, 20));
    expect(ecrits).toEqual(["GET"]);
    // Informations jamais reçues ou différentes, registre en retard : l'envoi part.
    for (const [i, r] of [[null, registre], [{ altitudeRef: 12 }, registre], [{ altitudeRef: null }, { ...registre, jalons: registre.jalons.slice(0, 1) }]] as const) {
      ecrits.length = 0; infos = i; compte = r;
      await s.reprendre("p");
      await vi.waitFor(() => expect(ecrits).toEqual(["GET", "PUT"]));
    }
    // Un vrai changement part toujours, sans lecture préalable.
    infos = { altitudeRef: null }; compte = registre; ecrits.length = 0;
    s.signaler("p");
    await vi.waitFor(() => expect(ecrits).toEqual(["PUT"]));
  });
});
