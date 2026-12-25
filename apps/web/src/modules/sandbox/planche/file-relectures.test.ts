import { describe, expect, it } from "vitest";
import { FileRelectures, MAX_RELECTURES } from "./file-relectures";

const differe = () => {
  let resoudre!: () => void;
  let rejeter!: (e: unknown) => void;
  const promesse = new Promise<void>((ok, ko) => { resoudre = ok; rejeter = ko; });
  return { promesse, resoudre, rejeter };
};
const tour = () => new Promise((r) => setTimeout(r, 0));

describe("B20 : file bornée des relectures de références", () => {
  it("au plus MAX_RELECTURES à la fois ; la suivante part quand une finit", async () => {
    const f = new FileRelectures();
    const d = Array.from({ length: 5 }, differe);
    const parties: number[] = [];
    d.forEach((x, i) => f.ajouter(`r${i}`, () => { parties.push(i); return x.promesse; }));
    expect(MAX_RELECTURES).toBe(2);
    expect(parties).toEqual([0, 1]);
    expect([f.actives, f.enAttente]).toEqual([2, 3]);
    d[0]!.resoudre(); await tour();
    expect(parties).toEqual([0, 1, 2]);
    d[1]!.rejeter(new Error("illisible")); await tour();
    expect(parties).toEqual([0, 1, 2, 3]);
    expect([f.actives, f.enAttente]).toEqual([2, 1]);
  });

  it("une même clé n'est lue qu'une fois tant qu'elle est en cours ou en attente", () => {
    const f = new FileRelectures(1);
    expect(f.ajouter("a", () => new Promise(() => {}))).toBe(true);
    expect(f.ajouter("b", () => new Promise(() => {}))).toBe(true);
    expect(f.ajouter("a", () => Promise.resolve())).toBe(false);
    expect(f.ajouter("b", () => Promise.resolve())).toBe(false);
    expect(f.contient("a") && f.contient("b")).toBe(true);
  });

  it("quitter la Planche (arreter) annule les relectures en cours, pour tous les formats, et vide la file", async () => {
    const f = new FileRelectures();
    const signaux: AbortSignal[] = [];
    let lancees = 0;
    for (const format of ["fbx", "glb", "stl", "step"]) f.ajouter(format, (s) => { lancees += 1; signaux.push(s); return new Promise(() => {}); });
    expect(lancees).toBe(2);
    f.arreter();
    expect(signaux.every((s) => s.aborted)).toBe(true);
    expect([f.actives, f.enAttente]).toEqual([0, 0]);
    await tour();
    expect(lancees).toBe(2);
    // La file reste utilisable (retour sur la Planche) : la même clé peut être relue.
    expect(f.ajouter("fbx", () => Promise.resolve())).toBe(true);
  });

  it("une relecture annulée qui finit plus tard ne libère pas une place qui n'est plus la sienne", async () => {
    const f = new FileRelectures(1);
    const vieille = differe();
    f.ajouter("a", () => vieille.promesse);
    f.arreter();
    const nouvelle = differe();
    f.ajouter("a", () => nouvelle.promesse);
    f.ajouter("b", () => new Promise(() => {}));
    vieille.resoudre(); await tour();
    expect([f.actives, f.enAttente]).toEqual([1, 1]);
  });

  it("pic mémoire : octets tenus en même temps bornés à MAX_RELECTURES fichiers, au lieu de tous", async () => {
    // Vingt références de 8 Mo : sans file, les vingt tampons seraient tenus ensemble (160 Mo) ; avec la file, deux.
    const TAILLE = 8 * 1024 * 1024;
    const f = new FileRelectures();
    let tenus = 0;
    let pic = 0;
    const fins = Array.from({ length: 20 }, differe);
    fins.forEach((d, i) => f.ajouter(`r${i}`, async () => { tenus += TAILLE; pic = Math.max(pic, tenus); try { await d.promesse; } finally { tenus -= TAILLE; } }));
    for (const d of fins) { d.resoudre(); await tour(); await tour(); }
    expect(pic).toBe(MAX_RELECTURES * TAILLE);
    expect(tenus).toBe(0);
  });

  it("borne invalide refusée", () => {
    expect(() => new FileRelectures(0)).toThrow();
  });
});
