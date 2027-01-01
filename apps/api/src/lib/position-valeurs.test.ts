import { describe, expect, it, vi } from "vitest";
vi.mock("../db/client.js", () => ({ db: {}, pool: { query: vi.fn(async () => ({ rows: [{ voit: true, origine: null, crs: null, bornes: [] }] })) } }));
import { FORMES } from "./position-formes.js";
import { NOM_MASQUE, sansPosition } from "./position-projet.js";
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";
import { garderCommandes, garderValeurs, rendreCommandes, rendreValeurs } from "./position-valeurs.js";

const BORNE = "Borne X 111111.25 Y 222222.75", FICHIER = "Villa du lieu.kml";
const document = {
  id: "doc",
  surfaces: [
    { id: "s1", nom: BORNE, niveauId: "n0", sommets: [{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }] },
    { id: "s2", nom: "Dalle", niveauId: "n0", sommets: [{ x: 1, y: 1, z: 0 }] },
  ],
  calques: [{ id: "c1", nom: FICHIER, couleur: "#112233" }],
};
const lu = (sansPosition({ document }, [], FORMES["studio.ts"]) as { document: typeof document }).document;
const commandes = (...c: object[]) => rendreCommandes(c, document, lu) as { params: Record<string, unknown> }[];

describe("un membre sans la position écrit dans Studio", () => {
  it("reçoit des textes masqués", () => {
    expect(lu.surfaces[0]!.nom).toBe(NOM_MASQUE);
    expect(lu.calques[0]!.nom).toBe("Fichier KML");
  });

  it("un objet renvoyé entier garde le nom rangé, et prend le reste", () => {
    const params = { ...lu.surfaces[0]!, sommets: [{ x: 9, y: 9, z: 9 }] };
    expect(commandes({ toolId: "modifier", params })[0]!.params).toEqual({ ...document.surfaces[0], sommets: [{ x: 9, y: 9, z: 9 }] });
    expect(commandes({ toolId: "calque", params: { id: "c1", nom: "Fichier KML du 03.02.2026", couleur: "#000000" } })[0]!.params).toEqual({ id: "c1", nom: FICHIER, couleur: "#000000" });
    expect(commandes({ toolId: "nommer", params: { surfaceId: "s1", nom: NOM_MASQUE } })[0]!.params["nom"]).toBe(BORNE);
  });

  it("un nom changé par lui passe ; le même texte écrit par quelqu'un sur un autre objet aussi", () => {
    expect(commandes({ params: { ...lu.surfaces[0]!, nom: "Toit" } })[0]!.params["nom"]).toBe("Toit");
    expect(commandes({ params: { ...lu.surfaces[1]!, nom: NOM_MASQUE } })[0]!.params["nom"]).toBe(NOM_MASQUE);
    expect(commandes({ params: { ...lu.surfaces[0]!, nom: "Name not shown" } })[0]!.params["nom"]).toBe("Name not shown");
  });

  it("un champ que la réponse ne sert pas revient à l'objet entier, jamais à une modification partielle", () => {
    const garde = { id: "a", nom: "Mur", prive: 7 }, servi = { id: "a", nom: "Mur" };
    expect(rendreValeurs({ id: "a", nom: "Porte" }, garde, servi)).toEqual({ id: "a", nom: "Porte", prive: 7 });
    expect(rendreValeurs({ nom: "Porte" }, garde, servi)).toEqual({ nom: "Porte" });
    expect(rendreValeurs({ id: "a", nom: "Porte", prive: 8 }, garde, servi)).toEqual({ id: "a", nom: "Porte", prive: 8 });
  });

  it("dans une liste, un texte masqué se retrouve par son rang, ou parce qu'il est le seul", () => {
    const garde = ["RDC", BORNE, "Toit"], servi = ["RDC", NOM_MASQUE, "Toit"];
    expect(rendreValeurs(["Sous-sol", NOM_MASQUE, "Toit"], garde, servi)).toEqual(["Sous-sol", BORNE, "Toit"]);
    expect(rendreValeurs(["Toit", NOM_MASQUE], garde, servi)).toEqual(["Toit", BORNE]);
    expect(rendreValeurs(NOM_MASQUE, BORNE, NOM_MASQUE)).toBe(BORNE);
  });

  describe("droit d'export rendu pendant qu'un écran est resté ouvert", () => {
    const AVEC = { role: "editeur", canExport: true } as unknown as Parameters<typeof garderCommandes>[2];
    const envoyer = async (...c: object[]) => (await garderCommandes("p", "u", AVEC, c, document)) as { params: Record<string, unknown> }[];
    it("le calque reçu masqué et renvoyé entier garde le nom rangé", async () => {
      expect((await envoyer({ toolId: "studio.calque.modifier", params: { ...lu.calques[0]!, couleur: "#000000" } }))[0]!.params).toEqual({ id: "c1", nom: FICHIER, couleur: "#000000" });
      expect((await envoyer({ toolId: "modifier", params: { surfaceId: "s1", nom: NOM_MASQUE } }))[0]!.params["nom"]).toBe(BORNE);
      expect(await garderValeurs("p", "u", AVEC, NOM_MASQUE, BORNE, "studio.ts", "name")).toBe(BORNE);
    });
    it("ce qu'il écrit ou efface lui-même passe tel quel", async () => {
      const c = [{ toolId: "modifier", params: { id: "s1", nom: "Toit" } }, { toolId: "modifier", params: { id: "s1", nom: "" } }];
      expect(await envoyer(...c)).toEqual(c);
      expect(await garderValeurs("p", "u", AVEC, "Notes", BORNE, "studio.ts", "name")).toBe("Notes");
    });
    it("dans l'Atelier, un objet et une propriété libre gardent leurs valeurs", async () => {
      const teinte = { valeur: 7.5, unite: "m", provenance: "saisie", statut: "declaree" };
      const modele = { objets: { z1: { id: "z1", classe: "zone", nom: BORNE, proprietes: { Teinte: teinte } } } };
      const recues = [{ type: "propriete.definir", params: { id: "z1", nom: "Teinte", valeur: PROPRIETE_MASQUEE } }, { type: "objet.modifier", params: { id: "z1", nom: NOM_MASQUE } }];
      expect(await garderCommandes("p", "u", AVEC, recues, modele, "atelier-commands.ts", "modele"))
        .toEqual([{ type: "propriete.definir", params: { id: "z1", nom: "Teinte", valeur: 7.5, unite: "m" } }, { type: "objet.modifier", params: { id: "z1", nom: BORNE } }]);
    });
  });

  it("dans l'Atelier, un objet renvoyé entier garde sa note ; une note réécrite passe", () => {
    const modele = { objets: { p1: { id: "p1", classe: "piece", params: { nom: "Salle", notes: "Face à la mairie" } } } };
    const servi = (sansPosition({ modele }, [], FORMES["atelier-commands.ts"]) as { modele: unknown }).modele;
    const modifier = (params: object) => rendreCommandes([{ type: "objet.modifier", params: { id: "p1", params } }], modele, servi)[0]!.params.params;
    expect(modifier({ nom: "Bureau", notes: PROPRIETE_MASQUEE })).toEqual({ nom: "Bureau", notes: "Face à la mairie" });
    expect(modifier({ nom: "Salle", notes: "Au nord" })).toEqual({ nom: "Salle", notes: "Au nord" });
  });

  it("une propriété dont la valeur est refusée garde la sienne, avec son unité et sa source", () => {
    const propriete = { cibleId: "s2", nom: "Teinte", valeur: 7.5, unite: "m", source: "Fiche" }, garde = { proprietes: [propriete] };
    const servi = sansPosition(garde, [], { champs: new Set("proprietes cibleId nom valeur unite source".split(" ")) });
    const definir = (params: object) => (rendreCommandes([{ toolId: "studio.propriete.definir", params }], garde, servi) as { params: object }[])[0]!.params;
    expect(definir({ cibleId: "s2", nom: "Teinte", valeur: PROPRIETE_MASQUEE, source: PROPRIETE_MASQUEE })).toEqual(propriete);
    expect(definir({ cibleId: "s2", nom: "Teinte", valeur: 9, unite: "m", source: "Relevé" })).toEqual({ cibleId: "s2", nom: "Teinte", valeur: 9, unite: "m", source: "Relevé" });
  });
});
