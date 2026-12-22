import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { adresseAmontValide, adressePublique, adresseTuile, lireTuileAmont, rechercheGardee } from "./amont.js";

/** T11-2 / T11-3 : seul point de sortie vers un fournisseur de fonds (garde SSRF, bornes, aucune clé renvoyée). */
const HOTES = ["t.example.org"];
function amontSimule(statut: number, entetes: Record<string, string>, corps: Buffer, urls: string[] = [], coupees: string[] = []) {
  return ((u: URL, _o: unknown, rappel: (res: unknown) => void) => {
    urls.push(String(u));
    const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
    req.destroy = () => undefined;
    req.end = () => {
      const res = new PassThrough() as PassThrough & { statusCode: number; headers: Record<string, string> };
      res.statusCode = statut;
      res.headers = entetes;
      const detruire = res.destroy.bind(res);
      res.destroy = ((e?: Error) => { coupees.push(String(statut)); return detruire(e); }) as typeof res.destroy;
      rappel(res);
      if (!res.destroyed) res.end(corps);
    };
    return req;
  }) as never;
}

describe("adresses", () => {
  it("refuse toute adresse non publique, y compris IPv4 dans IPv6", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "pas-une-ip"]) {
      expect(adressePublique(ip), ip).toBe(false);
    }
    for (const ip of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) expect(adressePublique(ip), ip).toBe(true);
  });

  it("la recherche DNS refuse l'hôte dès qu'une de ses adresses n'est pas publique", async () => {
    const lire = (adresses: string[]) => new Promise<unknown>((ok) => rechercheGardee((_h, cb) => cb(null, adresses.map((a) => ({ address: a, family: a.includes(":") ? 6 : 4 }))))("h", {}, (err, a) => ok(err ? err.name : a)));
    expect(await lire(["8.8.8.8"])).toBe("8.8.8.8");
    expect(await lire(["8.8.8.8", "127.0.0.1"])).toBe("HoteInterdit");
    expect(await lire([])).toBe("HoteInterdit");
  });

  it("adresse amont : https sur 443 seulement, sans identifiant", () => {
    expect(adresseAmontValide("https://t.example.org/1/2/3.png")).not.toBeNull();
    expect(adresseAmontValide("http://t.example.org/1/2/3.png")).toBeNull();
    expect(adresseAmontValide("https://t.example.org:8443/1.png")).toBeNull();
    expect(adresseAmontValide("https://u:p@t.example.org/1.png")).toBeNull();
  });

  it("l'adresse de tuile ne prend du client que z/x/y, la clé est encodée", () => {
    expect(adresseTuile("https://t.example.org/{z}/{x}/{y}.png?k={cle}", 3, 4, 5, "a&b=c")).toBe("https://t.example.org/3/4/5.png?k=a%26b%3Dc");
  });
});

describe("lireTuileAmont", () => {
  it("rend une image admise", async () => {
    const r = await lireTuileAmont("https://t.example.org/0/0/0.png", { hotes: HOTES, requete: amontSimule(200, { "content-type": "image/png" }, Buffer.from([1, 2, 3])) });
    expect(r).toEqual({ ok: true, type: "image/png", octets: Buffer.from([1, 2, 3]) });
  });

  it("refuse un type non image, une redirection, une tuile trop grosse ; classe les statuts", async () => {
    const avec = (statut: number, type: string, corps = Buffer.alloc(4), tailleMax?: number) =>
      lireTuileAmont("https://t.example.org/0/0/0.png", { hotes: HOTES, requete: amontSimule(statut, { "content-type": type }, corps), ...(tailleMax ? { tailleMax } : {}) });
    expect(await avec(200, "text/html")).toEqual({ ok: false, motif: "invalide" });
    expect(await avec(302, "image/png")).toEqual({ ok: false, motif: "invalide" });
    expect(await avec(200, "image/png", Buffer.alloc(10), 5)).toEqual({ ok: false, motif: "invalide" });
    expect(await avec(404, "image/png")).toEqual({ ok: false, motif: "absente" });
    expect(await avec(403, "image/png")).toEqual({ ok: false, motif: "refusee" });
    expect(await avec(500, "image/png")).toEqual({ ok: false, motif: "indisponible" });
  });

  it("un hôte local est refusé avant toute connexion (vraie recherche DNS)", async () => {
    expect(await lireTuileAmont("https://localhost/0/0/0.png", { hotes: ["localhost"] })).toEqual({ ok: false, motif: "interdite" });
    expect(await lireTuileAmont("https://127.0.0.1/0/0/0.png", { hotes: ["127.0.0.1"] })).toEqual({ ok: false, motif: "interdite" });
  });

  it("revue de A (P2) : hôte hors de la liste du fournisseur refusé avant toute requête ou résolution", async () => {
    const urls: string[] = [];
    const req = amontSimule(200, { "content-type": "image/png" }, Buffer.alloc(3), urls);
    expect(await lireTuileAmont("https://autre.example.org/0/0/0.png", { hotes: HOTES, requete: req })).toEqual({ ok: false, motif: "interdite" });
    expect(await lireTuileAmont("https://t.example.org.autre.example/0/0/0.png", { hotes: HOTES, requete: req })).toEqual({ ok: false, motif: "interdite" });
    expect(await lireTuileAmont("https://t.example.org/0/0/0.png", { hotes: [], requete: req })).toEqual({ ok: false, motif: "interdite" });
    expect(urls).toEqual([]);
  });

  it("revue de A (P2) : une réponse refusée (statut, type, taille annoncée) est coupée, jamais lue", async () => {
    for (const [statut, type, entetes] of [[500, "image/png", {}], [200, "text/html", {}], [200, "image/png", { "content-length": "99999999" }]] as const) {
      const coupees: string[] = [];
      const r = await lireTuileAmont("https://t.example.org/0/0/0.png", { hotes: HOTES, requete: amontSimule(statut, { "content-type": type, ...entetes }, Buffer.alloc(16), [], coupees) });
      expect(r.ok).toBe(false);
      expect(coupees).toEqual([String(statut)]);
    }
  });

  it("revue de A (P2) : échéance totale, même si l'amont ne répond jamais", async () => {
    let detruite = false;
    const muet = (() => {
      const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
      req.destroy = () => { detruite = true; };
      req.end = () => undefined;
      return req;
    }) as never;
    expect(await lireTuileAmont("https://t.example.org/0/0/0.png", { hotes: HOTES, requete: muet, echeanceMs: 30 })).toEqual({ ok: false, motif: "indisponible" });
    expect(detruite).toBe(true);
  });
});
