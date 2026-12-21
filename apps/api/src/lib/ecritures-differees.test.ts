import { describe, expect, it } from "vitest";
import { ecrituresDiffereesAuRepos, suivreEcritureDifferee } from "./ecritures-differees.js";

describe("écritures différées (journal d'accès Studio)", () => {
  it("au repos immédiatement quand rien n'est en vol", async () => {
    await expect(ecrituresDiffereesAuRepos()).resolves.toBeUndefined();
  });

  it("attend une écriture en vol, puis celle lancée pendant l'attente ; un échec ne bloque pas", async () => {
    const ordre: string[] = [];
    let lancerSeconde!: () => void;
    const seconde = new Promise<void>((r) => { lancerSeconde = r; }).then(() => { ordre.push("seconde"); });
    const premiere = new Promise<void>((r) => setTimeout(r, 15)).then(() => {
      ordre.push("premiere");
      suivreEcritureDifferee(seconde);
      setTimeout(lancerSeconde, 15);
    });
    suivreEcritureDifferee(premiere);
    suivreEcritureDifferee(Promise.reject(new Error("base indisponible")));
    await ecrituresDiffereesAuRepos();
    expect(ordre).toEqual(["premiere", "seconde"]);
  });
});
