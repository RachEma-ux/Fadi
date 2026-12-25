import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { modeleVide, type Modele } from "@parcours/sandbox-planche-model";

const { magasin } = vi.hoisted(() => ({ magasin: new Map<string, string>() }));
vi.mock("../../../lib/local-store", () => ({
  localStore: {
    getValueChecked: async (k: string) => magasin.get(k) ?? null,
    setValueChecked: async (k: string, v: string) => { if (magasin.get("plein")) throw new Error("plein"); magasin.set(k, v); },
    removeValue: async (k: string) => void magasin.delete(k),
  },
}));
import { DialogueConflitServeur, texteContenu, type VersionConflit } from "./serveur-planche";
import { chargerJalon, chargerRegistre, mettreDeCote } from "./versions-stockage";

const rendu = (ici: VersionConflit["contenu"], serveur: VersionConflit["contenu"], echec: "lecture" | "cote" | null = null) =>
  renderToStaticMarkup(<DialogueConflitServeur nom="Brouillon Sandbox" occupe={false} echec={echec} onRelire={() => {}} onDeux={() => {}} onMienne={() => {}} onServeur={() => {}}
    conflit={{ genre: "conflit", versionBase: 0, serveur: { id: "p", nom: "P", version: 3, modifieLe: "2026-12-22T10:00:00.000Z" } }}
    ici={{ contenu: ici, date: "2026-12-22T11:00:00.000Z" }} serveur={{ contenu: serveur, date: "2026-12-22T10:00:00.000Z" }} />);
const vide = { vide: true, objets: 0, faces: 0, aretes: 0 };

describe("Dialogue de conflit : ce que contient chaque version", () => {
  it("une version vide est annoncée « vide », l'autre par ses nombres et sa date", () => {
    const html = rendu(vide, { vide: false, objets: 1234, faces: 3, aretes: 12 });
    expect(html).toMatch(/data-planche-serveur-version="ici" data-vide=""><dt>Votre version, dans ce navigateur<\/dt><dd><b>vide<\/b>/);
    expect(html).toContain("1\u202f234 objets, 3 faces hors objet");
    expect(html).toMatch(/enregistrée le 22\.12\.2026 à \d\d:\d\d/);
    expect(texteContenu({ ...vide, vide: false })).toBe("aucun objet, des réglages ou des composants");
    expect(rendu(vide, null)).toContain("lecture en cours");
    expect(rendu(vide, "illisible")).toContain("contenu non lu");
  });

  it("dessin d'ici vide : aucune copie vide n'est proposée", () => {
    const html = rendu(vide, { vide: false, objets: 1, faces: 0, aretes: 0 });
    expect([...html.matchAll(/serveur-choix="(\w+)"/g)].map((m) => m[1])).toEqual(["mienne", "serveur"]);
  });

  it("dessin d'ici non relu : le dialogue le dit, ne propose que de le relire", () => {
    const html = rendu("illisible", { vide: false, objets: 1, faces: 0, aretes: 0 }, "cote");
    expect(html).toContain("Votre dessin n&#x27;a pas pu être relu dans ce navigateur : rien n&#x27;a changé.");
    expect(html).toContain("data-planche-serveur-relire");
    expect(html).not.toContain("data-planche-serveur-choix=");
    expect(html).not.toContain("Rien n&#x27;est perdu");
  });

  it("mise de côté impossible : le dialogue dit que rien n'a changé", () => {
    expect(rendu(vide, vide, "cote")).toContain("L&#x27;autre version n&#x27;a pas pu être mise de côté : rien n&#x27;a changé.");
  });
});

describe("Mise de côté d'une version avant son remplacement", () => {
  const m: Modele = { ...modeleVide(), prochainId: 7 };
  it("jalon relu à l'identique, une seule fois pour un même dessin", async () => {
    const r = await mettreDeCote("p", m, { nom: "Version 3 du serveur, mise de côté", date: "t", id: "j-1" });
    expect(await chargerJalon("p", r.jalons[0]!)).toEqual(m);
    await mettreDeCote("p", m, { nom: "encore", date: "t", id: "j-2" });
    expect((await chargerRegistre("p")).jalons.map((j) => j.id)).toEqual(["j-1"]);
  });
  it("écriture impossible : l'erreur remonte, le registre ne bouge pas", async () => {
    magasin.set("plein", "oui");
    await expect(mettreDeCote("p", { ...m, prochainId: 8 }, { nom: "x", date: "t", id: "j-3" })).rejects.toThrow("plein");
    magasin.delete("plein");
    expect((await chargerRegistre("p")).jalons).toHaveLength(1);
  });
});
