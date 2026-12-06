import { describe, expect, it, vi } from "vitest";
import { creerClientBlender } from "./blender-client";

const octets = new Uint8Array(20);
const d = new DataView(octets.buffer);
d.setUint32(0, 0x46546c67, true);
d.setUint32(4, 2, true);
d.setUint32(8, 20, true);
const token = "A".repeat(43);
const reponseJeton = () => new Response(JSON.stringify({token}));
const etat = {etat:"pret",moteur:"CYCLES",objets:4,revisionImage:0,revisionModele:0,revisionCommande:0,erreur:null};

describe("Pont Blender : transport local", () => {
  it("ne contacte rien sans appairage, puis envoie seulement les opérations demandées", async () => {
    const f = vi.fn<typeof fetch>().mockImplementation(async url =>
      String(url).endsWith("/appairer") ? reponseJeton() : String(url).endsWith("/etat")
        ? new Response(JSON.stringify(etat)) : new Response(null,{status:202}));
    const c = creerClientBlender(f);
    await expect(c.etat()).rejects.toHaveProperty("code","deconnecte");
    expect(f).not.toHaveBeenCalled();
    await c.appairer("12ab34cd");
    expect(f.mock.calls[0]?.[0]).toBe("http://127.0.0.1:41726/appairer");
    expect(f.mock.calls[0]?.[1]).toMatchObject({credentials:"omit", redirect:"error", body:'{"code":"12AB34CD"}'});
    await expect(c.etat()).resolves.toEqual(etat);
    expect((f.mock.calls[1]?.[1]?.headers as Headers).get("Authorization")).toBe("Bearer " + token);
    await c.deposer(octets);
    expect(f.mock.calls.map(([u]) => new URL(String(u)).pathname)).toEqual(["/appairer","/etat","/deposer"]);
    c.oublier();
    await expect(c.rendre()).rejects.toHaveProperty("code","deconnecte");
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("refuse un GLB mal formé sans requête et une session expirée sans nouvelle action", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(reponseJeton()).mockResolvedValue(new Response(null,{status:403}));
    const c = creerClientBlender(f);
    await c.appairer("12ab34cd");
    await expect(c.deposer(new Uint8Array(40))).rejects.toHaveProperty("code","format");
    expect(f).toHaveBeenCalledTimes(1);
    await expect(c.rendre()).rejects.toHaveProperty("code","deconnecte");
    await expect(c.rapporter()).rejects.toHaveProperty("code","deconnecte");
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("rejette une réponse tardive de l’appairage après fermeture", async () => {
    let finir: ((r:Response)=>void)|undefined;
    const f = vi.fn<typeof fetch>().mockImplementation(() => new Promise(resolve => {finir=resolve;}));
    const c = creerClientBlender(f);
    const p = c.appairer("12ab34cd");
    c.oublier();
    finir?.(reponseJeton());
    await expect(p).rejects.toHaveProperty("code","portee");
    await expect(c.etat()).rejects.toHaveProperty("code","deconnecte");
  });
});
