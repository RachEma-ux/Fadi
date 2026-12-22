import { afterEach, expect, it, vi } from "vitest";
import { chargementsAnnexes, jouerChargementsAnnexes } from "./chargements-annexes.js";

afterEach(() => { chargementsAnnexes.length = 0; vi.restoreAllMocks(); });

it("joue chaque chargement inscrit ; un échec est nommé et n'arrête pas les suivants", async () => {
  const bilan = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const erreurs = vi.spyOn(console, "error").mockImplementation(() => undefined);
  chargementsAnnexes.push(
    { nom: "Catalogue A", charger: () => Promise.reject(new Error("fichier illisible")) },
    { nom: "Catalogue B", charger: (_ex, dossier) => Promise.resolve(`Catalogue B lu dans ${dossier}.`) },
  );
  await jouerChargementsAnnexes({} as never, "/livraison");
  expect(erreurs.mock.calls).toEqual([["Catalogue A non chargé : fichier illisible"]]);
  expect(bilan.mock.calls).toEqual([["Catalogue B lu dans /livraison."]]);
});
