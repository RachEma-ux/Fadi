/** Boucle du travailleur et battement de la sonde de vie : un battement par tour et par pause, en continu seulement. */
import { describe, expect, it } from "vitest";
import { boucleTravailleur } from "./boucle-travailleur.js";

const ARRET = new Error("arrêt du test");

async function tourner(o: { continu: boolean; tours: number; battement?: (e: "tour" | "pause") => void; echec?: Error }) {
  const etapes: string[] = [];
  const journal: string[] = [];
  let n = 0;
  const r = boucleTravailleur({
    continu: o.continu, pauseMs: 300_000,
    tour: async () => { etapes.push("travail"); if (o.echec && n === 0) { n++; throw o.echec; } n++; },
    journal: (l) => journal.push(l),
    attendre: async () => { etapes.push("attente"); if (n >= o.tours) throw ARRET; },
    battement: o.battement ?? ((e) => etapes.push(`battement:${e}`)),
  });
  await r.catch((e) => { if (e !== ARRET) throw e; });
  return { etapes, journal };
}

describe("boucle et battement", () => {
  it("continu : battement avant chaque tour et avant chaque pause", async () => {
    const { etapes } = await tourner({ continu: true, tours: 2 });
    expect(etapes).toEqual(["battement:tour", "travail", "battement:pause", "attente", "battement:tour", "travail", "battement:pause", "attente"]);
  });

  it("ponctuel : aucun battement", async () => {
    const { etapes } = await tourner({ continu: false, tours: 1 });
    expect(etapes).toEqual(["travail"]);
  });

  it("un battement impossible à écrire est journalisé une fois et n'arrête pas le travail", async () => {
    const { etapes, journal } = await tourner({ continu: true, tours: 3, battement: () => { throw new Error("disque plein"); } });
    expect(etapes.filter((e) => e === "travail")).toHaveLength(3);
    expect(journal).toEqual(["Battement non écrit (disque plein) : la sonde de vie le signalera."]);
  });

  it("une coupure de la base en tour : battement de pause écrit, le tour suivant repart", async () => {
    const coupure = Object.assign(new Error("Connection terminated unexpectedly"), {});
    const { etapes, journal } = await tourner({ continu: true, tours: 2, echec: coupure });
    expect(etapes.slice(0, 4)).toEqual(["battement:tour", "travail", "battement:pause", "attente"]);
    expect(journal[0]).toMatch(/^Base injoignable/);
  });
});
