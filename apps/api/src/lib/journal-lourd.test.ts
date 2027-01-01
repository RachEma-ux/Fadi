import { describe, expect, it } from "vitest";
import { TYPE_RESTAURER, type Commande } from "@parcours/atelier-model";
import { deballerCommande, emballerCommande, EntreeTropLourde, poidsJson, refusLectureLourde } from "./journal-lourd.js";

const objet = (id: string, n: number) => ({ id, classe: "objet-importe", params: { nom: `Mur « ${id} »`, maillage: { positions: Array.from({ length: n }, (_, i) => Math.round((i * 7919) % 100003) / 1000), indices: Array.from({ length: n }, (_, i) => i) } } });
const restaurer = (nombre: number, n: number): Commande => ({
  type: TYPE_RESTAURER,
  params: { diff: { avant: { objets: Object.fromEntries(Array.from({ length: nombre }, (_, i) => [`o${i}`, objet(`o${i}`, n)])), calques: { c1: { id: "c1", nom: "Import" } } }, crees: { relations: ["r1"] }, ontologies: null } },
});

describe("journal : entrées lourdes", () => {
  it("un instantané lourd se range compressé, dans une seule entrée, et se relit à l'identique", async () => {
    const c = restaurer(6, 200_000), rangee = await emballerCommande(c, 1);
    const texte = JSON.stringify(rangee);
    expect(texte.length).toBeLessThan(JSON.stringify(c).length / 1.5);
    expect(texte).not.toContain("maillage");
    expect((rangee.params["diff"] as { morceaux: string[] }).morceaux.length).toBeGreaterThan(1);
    expect(await deballerCommande(JSON.parse(texte) as Commande)).toEqual(c);
  });

  it("une entrée ordinaire garde sa forme, à l'écriture comme à la lecture", async () => {
    const c = restaurer(2, 100);
    expect(await emballerCommande(c)).toBe(c);
    expect(await deballerCommande(c)).toBe(c);
  });

  it("ce qui ne tient dans aucune forme est refusé avant l'écriture, avec la taille et ce qu'on peut faire", async () => {
    const lourde: Commande = { type: "objetImporte.creer", params: { maillage: { positions: new Array<number>(13_000_000).fill(1.5), indices: [] } } };
    await expect(emballerCommande(lourde)).rejects.toThrow(EntreeTropLourde);
    await expect(emballerCommande(lourde)).rejects.toThrow(/environ 117 Mo.*Rien n'a été enregistré.*plusieurs fois/);
  });

  it("une révision trop lourde pour la mémoire de ce serveur est refusée avant d'être lue, avec sa taille et la limite", () => {
    expect(refusLectureLourde(400, 1048)).toBeNull();
    expect(refusLectureLourde(400, 512)).toMatch(/environ 460 Mo de mémoire ; ce serveur en accorde 409\./);
    expect(refusLectureLourde(1)).toBeNull();
  });

  it("le poids estimé suit le texte écrit", () => {
    const v = objet("o1", 50_000), vrai = JSON.stringify(v).length / 1e6;
    expect(poidsJson(v)).toBeGreaterThan(vrai);
    expect(poidsJson(v)).toBeLessThan(vrai * 1.7);
  });
});
