/** Grande Planche convertie à part : même résultat que sur place, l'API répond pendant ce temps, un délai dépassé se dit. */
import { describe, expect, it } from "vitest";
import { modeleVide, poserMurs, v3 } from "@parcours/sandbox-planche-model";
import { calculerPlanche, DEMANDES_PAR_COMPTE, PLANCHE_SUR_PLACE } from "./planche-a-part.js";
import { avecPlaceDeLecture } from "./lecture-a-part.js";
import { calculer } from "./planche-calculs.js";

const planche = (murs: number): string => {
  const r = poserMurs(modeleVide(), Array.from({ length: murs }, (_, i) => [v3(0, 3 * i, 0), v3(5, 3 * i, 0)]), { epaisseur: 0.2, hauteur: 3, reference: "axe" });
  if (!r.ok) throw new Error("murs");
  return JSON.stringify(r.modele);
};
const PETITE = planche(1), GRANDE = planche(120);
const demande = (modele: string) => ({ genre: "convertir", modele, marque: "pl-00000000" }) as const;

describe("calcul d'une Planche à part", () => {
  it("grande Planche : même réponse que sur place, et l'API garde la main", async () => {
    expect([PETITE.length < PLANCHE_SUR_PLACE, GRANDE.length > PLANCHE_SUR_PLACE]).toEqual([true, true]);
    let battements = 0;
    const horloge = setInterval(() => { battements++; }, 5);
    const r = await calculerPlanche(demande(GRANDE), "a").finally(() => clearInterval(horloge));
    expect(r).toEqual(calculer(demande(GRANDE)));
    expect(r).toMatchObject({ statut: "pret", objets: 120 });
    expect(battements).toBeGreaterThan(20);
  }, 60_000);

  it("deux demandes du même compte se suivent, sans refus", async () => {
    const [x, y] = await Promise.all([calculerPlanche(demande(GRANDE), "a"), calculerPlanche(demande(GRANDE), "a")]);
    expect([x.statut, y.statut]).toEqual(["pret", "pret"]);
  }, 60_000);

  it("délai dépassé : « trop grande » ; demande abandonnée : à refaire ; la suivante passe", async () => {
    expect(await calculerPlanche(demande(GRANDE), "a", undefined, { delai: 1 })).toEqual({ statut: "refuse", motif: "limites" });
    expect(await calculerPlanche(demande(GRANDE), "a", AbortSignal.abort())).toEqual({ statut: "occupe" });
    expect((await calculerPlanche(demande(PETITE), "a")).statut).toBe("pret");
  }, 60_000);

  it("une seule place par compte, fichier ou Planche : celui qui lit un IFC attend, un autre compte passe", async () => {
    let finir = () => {};
    const ifc = avecPlaceDeLecture("a", () => new Promise<string>((ok) => { finir = () => ok("lu"); }));
    expect(await calculerPlanche(demande(GRANDE), "a")).toEqual({ statut: "occupe" });
    expect((await calculerPlanche(demande(GRANDE), "b")).statut).toBe("pret");
    finir();
    expect(await ifc).toBe("lu");
    expect((await calculerPlanche(demande(GRANDE), "a")).statut).toBe("pret");
  }, 60_000);

  it("les demandes d'un compte sont bornées, et une demande abandonnée rend sa place sans attendre son tour", async () => {
    const arret = new AbortController();
    const premieres = Array.from({ length: DEMANDES_PAR_COMPTE }, (_, i) => calculerPlanche(demande(GRANDE), "c", i ? arret.signal : undefined));
    expect(await calculerPlanche(demande(GRANDE), "c")).toEqual({ statut: "occupe" });
    let finie = false;
    void premieres[0]!.then(() => { finie = true; });
    arret.abort();
    expect(await Promise.all(premieres.slice(1))).toEqual(premieres.slice(1).map(() => ({ statut: "occupe" })));
    expect(finie).toBe(false);
    const suivante = calculerPlanche(demande(GRANDE), "c");
    expect((await premieres[0]!).statut).toBe("pret");
    expect((await suivante).statut).toBe("pret");
  }, 60_000);
});
