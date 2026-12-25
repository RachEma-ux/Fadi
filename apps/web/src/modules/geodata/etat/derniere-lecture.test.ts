import { describe, expect, it } from "vitest";
import { derniereLecture, relirePuisCadrer } from "./derniere-lecture";

/** Lectures dont chaque réponse est rendue à la main, dans l'ordre voulu. */
function banc() {
  const reponses: { rendre(v: string): void; rompre(e: unknown): void }[] = [], journal: string[] = [];
  const relire = derniereLecture(() => new Promise<string>((rendre, rompre) => { reponses.push({ rendre, rompre }); }),
    (v) => { journal.push(`affiché ${v}`); }, (e) => { journal.push(`erreur ${String(e)}`); });
  return { reponses, journal, relire, cadrer: () => { journal.push("cadré"); } };
}

describe("liste relue par plusieurs gestes", () => {
  it("la réponse ancienne arrivée en dernier est écartée, son erreur aussi", async () => {
    for (const finir of [(r: ReturnType<typeof banc>["reponses"][number]) => r.rendre("avec le site"), (r: ReturnType<typeof banc>["reponses"][number]) => r.rompre("réseau")]) {
      const { reponses, journal, relire } = banc(), ancienne = relire(), nouvelle = relire();
      reponses[1]!.rendre("sans le site");
      expect(await nouvelle).toBe(true);
      finir(reponses[0]!);
      expect(await ancienne).toBe(false);
      expect(journal).toEqual(["affiché sans le site"]);
    }
  });

  it("la carte se cadre après l'affichage de la liste", async () => {
    const { reponses, journal, relire, cadrer } = banc(), geste = relirePuisCadrer(relire, cadrer);
    expect(journal).toEqual([]);
    reponses[0]!.rendre("site actif");
    await geste;
    expect(journal).toEqual(["affiché site actif", "cadré"]);
  });

  it("lecture dépassée par un second geste, ou en échec : la carte ne bouge pas", async () => {
    const a = banc(), premier = relirePuisCadrer(a.relire, a.cadrer), second = a.relire();
    a.reponses[0]!.rendre("site actif");
    await premier;
    expect(a.journal).toEqual([]);
    a.reponses[1]!.rompre("réseau");
    expect(await second).toBe(false);
    expect(a.journal).toEqual(["erreur réseau"]);

    const b = banc(), geste = relirePuisCadrer(b.relire, b.cadrer);
    b.reponses[0]!.rompre("réseau");
    await geste;
    expect(b.journal).toEqual(["erreur réseau"]);
  });
});
