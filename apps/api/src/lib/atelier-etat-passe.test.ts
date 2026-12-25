import { randomUUID } from "node:crypto";
import { commandeRestaurerVers, modeleVide, type ModeleAtelier } from "@parcours/atelier-model";
import { describe, expect, it, vi } from "vitest";

vi.mock("../db/client.js", () => ({ db: {} }));
const { etatPasse } = await import("./atelier-versions.js");

/** Le modèle à la révision n porte n niveaux. */
const etatA = (n: number): ModeleAtelier => ({
  ...modeleVide(),
  niveaux: Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${i + 1}`, { id: `n${i + 1}`, nom: `N${i + 1}`, elevation: i * 3, hauteur: 3 }])),
}) as unknown as ModeleAtelier;

/** Journal jusqu'à la révision `fin`, rendu au-delà de la révision demandée comme le fait la base. */
function journal(fin: number, apres: number) {
  const lignes = Array.from({ length: fin }, (_, i) => i + 1).filter((r) => r > apres).map((r) => ({
    id: randomUUID(), requestId: randomUUID(), kind: "commande", resultRevision: r, label: `Lot ${r}`, commands: [],
    inverse: commandeRestaurerVers(etatA(r), etatA(r - 1)), effets: {}, createdAt: new Date(0),
  }));
  const chaine = { from: () => chaine, where: () => chaine, orderBy: () => Promise.resolve(lignes) };
  return { select: () => chaine } as never;
}

describe("Atelier : modèle passé pendant des enregistrements", () => {
  it("ne défait que les lots antérieurs au modèle lu", async () => {
    const passe = await etatPasse(journal(7, 3), "p", { etat: etatA(5), revision: 5 }, 3);
    expect(Object.keys(passe.niveaux)).toEqual(["n1", "n2", "n3"]);
  });

  it("rend le modèle lu quand sa propre révision est demandée", async () => {
    const etat = etatA(5);
    expect(await etatPasse(journal(7, 5), "p", { etat, revision: 5 }, 5)).toBe(etat);
  });

  it("refuse une révision à venir, même si un lot vient de l'écrire", async () => {
    await expect(etatPasse(journal(7, 6), "p", { etat: etatA(5), revision: 5 }, 6)).rejects.toThrow("révision 6 inexistante (courante : 5)");
  });
});
