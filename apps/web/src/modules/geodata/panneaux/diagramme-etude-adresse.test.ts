/**
 * R1-064 : un diagramme ouvert par son adresse ne s'ouvre qu'une fois ; refermé puis rouvert, l'éditeur part à neuf
 * (la révision de l'adresse n'écrase plus un départ à neuf). Lecture du code, comme les témoins GDE-L12d.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("DiagrammeEtude : révision de l'adresse consommée une fois (R1-064)", () => {
  const src = readFileSync(new URL("./DiagrammeEtude.tsx", import.meta.url), "utf8");
  it("l'éditeur reçoit la révision tant qu'elle n'a pas été consommée, et la fermeture la consomme", () => {
    expect(src).toContain("const initiale = revisionInitiale && consommee.current !== cleInitiale ? revisionInitiale : undefined;");
    expect(src).toContain("revisionInitiale={initiale ?? epoqueInitiale}");
    expect(src).toContain("fermer={() => {consommee.current = cleInitiale;");
    expect(src).not.toContain("revisionInitiale={revisionInitiale} retour");
  });
});
