import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { acquerir, lireConnecteur, type Archive, type Connecteur, type Reprise, type Reponse } from "./connecteurs.js";

const url = (i: number) => "https://exemple.test/" + i;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const json = (x: unknown) => Buffer.from(JSON.stringify(x));
const collection = (liens: string[], features: unknown[] = []) =>
  json({ type: "FeatureCollection", features, links: liens.map(href => ({ rel: "next", href })) });
const quota = { octets: 10000, requetes: 10 };

function banc(protocole: Connecteur["protocole"], fichiers: Buffer[]) {
  const c = lireConnecteur({ protocole, actif: "image", dureeMs: 5000,
    ressources: fichiers.map((f, i) => ({ url: url(i), taille: f.length, empreinte: sha(f) })) });
  const archives = new Map<string, Buffer>();
  const etats: Reprise[] = [];
  const lire = vi.fn(async (adresse: string): Promise<Reponse> => ({
    statut: 200, contenu: fichiers[c.ressources.findIndex(r => r.url === adresse)]!,
  }));
  const verifier = vi.fn(async () => {});
  let heure = 0;
  const sauver = async (e: Reprise, a?: Archive) => {
    if (a) archives.set(a.chemin, a.contenu);
    etats.push(e);
  };
  const lancer = (budget = quota, version = "v1") =>
    acquerir(c, version, budget, { lire, sauver, verifier, maintenant: () => heure }, etats.at(-1));
  return { lancer, archives, lire, verifier, etats, heure: (n: number) => { heure = n; } };
}

describe("G03 — transport simulé, aucun fournisseur", () => {
  it("OGC API Features suit le lien relatif, conserve les originaux et reprend sans double lecture", async () => {
    const pages = [collection(["/1"]), collection([])];
    const b = banc("ogc", pages);
    const e = await b.lancer();
    expect(e).toMatchObject({ archives: [0, 1], attente: [], octets: pages[0]!.length + pages[1]!.length });
    expect([...b.archives.values()]).toEqual(pages);
    expect(await b.lancer()).toEqual(e);
    expect(b.lire).toHaveBeenCalledTimes(2);
  });

  it("STAC ne lit que l'actif spécifié de chaque entité", async () => {
    const f = { type: "Feature", assets: { image: { href: url(1) }, autre: { href: "https://autre.test/" } } };
    const b = banc("stac", [collection([], [f]), Buffer.from([0, 1, 254])]);
    expect((await b.lancer()).archives).toEqual([0, -2]);
    expect(b.lire.mock.calls.map(a => a[0])).toEqual([url(0), url(1)]);
  });

  it("REST reprend après la dernière page archivée, avec ses quotas, après une coupure", async () => {
    const pages = [json({ items: [null, 0], next: url(1) }), json({ items: [] })];
    const b = banc("rest", pages);
    b.lire.mockResolvedValueOnce({ statut: 200, contenu: pages[0]! }).mockRejectedValueOnce(new Error("coupure"));
    await expect(b.lancer()).rejects.toThrow("coupure");
    await expect(b.lancer(quota, "v2")).rejects.toThrow("Version");
    await expect(b.lancer({ ...quota, requetes: 2 })).rejects.toThrow("Quota");
    await expect(b.lancer({ ...quota, octets: pages[0]!.length + pages[1]!.length })).rejects.toThrow("Quota");
    expect(await b.lancer()).toMatchObject({ requetes: 3, reserve: pages[1]!.length, archives: [0, 1] });
    expect(b.lire.mock.calls.map(a => a[0])).toEqual([url(0), url(1), url(1)]);
  });

  it.each([429, 503])("diffère la reprise après %i et compte les tentatives", async statut => {
    const b = banc("fichier", [Buffer.from("abcd")]);
    b.lire.mockResolvedValueOnce({ statut, retryAfter: "2", contenu: Buffer.from("x") });
    await expect(b.lancer()).rejects.toThrow("différée");
    b.heure(1999);
    await expect(b.lancer()).rejects.toThrow("prématurée");
    expect(b.lire).toHaveBeenCalledTimes(1);
    b.heure(2000);
    expect(await b.lancer()).toMatchObject({ octets: 5, requetes: 2, reserve: 0 });
  });

  it.each(["https://autre.test/1", "/inconnu", "/0"])("refuse le lien hors catalogue ou cyclique %s", async href => {
    const b = banc("ogc", [collection([href])]);
    await expect(b.lancer()).rejects.toThrow(/hors|Cycle/);
    expect(b.lire).toHaveBeenCalledTimes(1);
    expect(b.archives.size).toBe(0);
  });

  it.each([{ contenu: Buffer.from("abc") }, { contenu: Buffer.from("abce") },
    { contenu: Buffer.from("abcd"), redirection: true }, { contenu: Buffer.from("abcd"), statut: 403 }])(
    "refuse troncature, modification, redirection et refus HTTP", async rep => {
      const b = banc("fichier", [Buffer.from("abcd")]);
      b.lire.mockResolvedValueOnce({ statut: 200, ...rep });
      await expect(b.lancer()).rejects.toThrow();
      expect(b.archives.size).toBe(0);
    });

  it("ne relance pas un refus fournisseur, même si le quota le permet", async () => {
    const b = banc("fichier", [Buffer.from("abcd")]);
    b.lire.mockResolvedValueOnce({ statut: 403, contenu: Buffer.alloc(0) });
    await expect(b.lancer()).rejects.toThrow("refusée");
    await expect(b.lancer()).rejects.toThrow("interdite");
    expect(b.lire).toHaveBeenCalledTimes(1);
  });

  it("refuse une page REST mal formée même si son empreinte concorde", async () => {
    await expect(banc("rest", [json({ items: null })]).lancer()).rejects.toThrow("items");
  });

  it("arrête avant toute écriture si un droit est retiré en cours de lecture", async () => {
    const b = banc("fichier", [Buffer.from("abcd")]);
    b.verifier.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("suspension"));
    await expect(b.lancer()).rejects.toThrow("suspension");
    expect(b.archives.size).toBe(0);
    b.heure(5000);
    await expect(b.lancer()).rejects.toThrow("Durée");
    expect(b.lire).toHaveBeenCalledTimes(1);
  });
});
