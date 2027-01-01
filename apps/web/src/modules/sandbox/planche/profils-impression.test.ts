import { afterEach, expect, it, vi } from "vitest";
import { enregistrerProfilImpression, lireProfilsImpression, supprimerProfilImpression } from "./profils-impression";

const p = { nom: "Plateau / Écran", plateauMm: [200, 150, 120] as const, echelle: 20, seuilMm: 0.6 };
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

it("passe par le client Planche avec la session, pas le stockage local", async () => {
  const appeler = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ compte: "mon compte", profils: [p] })));
  vi.stubGlobal("fetch", appeler);
  const options = { signal, credentials: "include", cache: "no-store", headers: { Accept: "application/json", "X-Fadi-Compte-Affiche": "mon%20compte" } };
  expect(await lireProfilsImpression("mon compte", signal)).toEqual([p]);
  expect(appeler).toHaveBeenNthCalledWith(1, "/sandbox/preferences/profils-impression", { ...options, method: "GET" });
  await enregistrerProfilImpression("mon compte", p, signal);
  expect(appeler).toHaveBeenNthCalledWith(2, "/sandbox/preferences/profils-impression", {
    ...options, method: "PUT", headers: { ...options.headers, "Content-Type": "application/json" }, body: JSON.stringify(p),
  });
  await supprimerProfilImpression("mon compte", p.nom, signal);
  expect(appeler).toHaveBeenNthCalledWith(3, "/sandbox/preferences/profils-impression?nom=Plateau+%2F+%C3%89cran", { ...options, method: "DELETE" });
});

it("refuse une réponse du compte changé ou hors contrat", async () => {
  const appeler = vi.fn()
    .mockImplementationOnce(() => Promise.resolve(Response.json({ compte: "autre", profils: [p] })))
    .mockImplementationOnce(() => Promise.resolve(Response.json({ compte: "compte", profils: [{ ...p, echelle: 0 }] })))
    .mockImplementationOnce(() => Promise.resolve(Response.json({ compte: "compte", profils: [p, { ...p, nom: "PLATEAU / E\u0301CRAN" }] })))
    .mockImplementationOnce(() => Promise.resolve(Response.json({}, { status: 409 })));
  vi.stubGlobal("fetch", appeler);
  for (let n = 0; n < 4; n++) await expect(lireProfilsImpression("compte", signal)).rejects.toThrow();
});
