import { beforeAll, describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { traduireTexteInterface } from "./i18n";
import { nomLisible, texteLisible } from "./noms-lisibles";

describe("noms-lisibles : aucun nom interne montré à une personne", () => {
  beforeAll(() => traduireTexteInterface("", "en"));

  it.each([
    ["epaisseur", "Épaisseur", "Thickness"],
    ["operandes[0].extrusion.hauteur", "Hauteur (opérande 1)", "Height (operand 1)"],
    ["exigences[2].libelle", "Libellé (exigence 3)", "Label (requirement 3)"],
    ["walls[0]", "Mur 1", "Wall 1"],
    ["brep", "Volume exact", "Exact solid"],
    ["surface.degreU", "Degré de la surface en U", "Surface degree in U"],
    ["surface.degreV", "Degré de la surface en V", "Surface degree in V"],
    ["decalageBase", "Décalage de la base", "Base offset"],
    ["epaisseurPalier", "Épaisseur du palier", "Landing thickness"],
    ["lignes", "Lignes", "Rows"],
    ["rayonExterieur", "Rayon extérieur", "Outer radius"],
    ["systemeProjet.versions[1].origine.x", "Origine, x (version 2)", "Origin, x (version 2)"],
    ["modele.restrictions", "Restrictions d’utilisation", "Usage restrictions"],
  ])("%s", (chemin, fr, en) => {
    expect(nomLisible(chemin, "fr")).toBe(fr);
    expect(nomLisible(chemin, "en")).toBe(en);
  });

  it.each(["paramètreInconnu", "cleInconnue", "objets[3].hauteur", "__proto__", "constructor", "exigences[0]..libelle", "Poteau refusé"])("%s : nom inconnu, rien n'est inventé", (chemin) => {
    expect(nomLisible(chemin, "fr")).toBeNull();
  });

  it.each([
    ["operandes[0].extrusion.hauteur : ≥ 0.000001 attendu", "Hauteur (opérande 1) : ≥ 0.000001 attendu", "Height (operand 1): enter a value ≥ 0.000001"],
    ["exigences[0].libelle : libellé non vide attendu", "Libellé (exigence 1) : libellé non vide attendu", "Label (requirement 1): enter a label"],
    ["paramètre « materiau » requis", "paramètre « Matériau » requis", "parameter “Material” required"],
    ["Usage « telechargement » refusé pour Relief 2019.", "Usage « téléchargement » refusé pour Relief 2019.", "Use “download” refused for Relief 2019."],
    ["HEA 200 : hauteur_mm absente du catalogue (non évaluée)", "HEA 200 : hauteur (mm) absente du catalogue (non évaluée)", "HEA 200: height (mm) is missing from the catalogue (not evaluated)"],
    ["Poteau refusé : commands[0].hauteur : « hauteur » doit être strictement positive", "Poteau refusé : « Hauteur » doit être strictement positive", "Column refused: “Height” must be strictly positive"],
    ["commands[1].params.operation.entrees.operandes[1].extrusion.hauteur : ≥ 0.1 attendu", "Hauteur (opérande 2) : ≥ 0.1 attendu", "Height (operand 2): enter a value ≥ 0.1"],
    ["Supprimer le calque Murs refusé : commands[0].id : le calque c1 porte 1 objet : déplacez-le d'abord vers un autre calque", "Supprimer le calque Murs refusé : le calque c1 porte 1 objet : déplacez-le d'abord vers un autre calque", "Delete layer Walls refused: layer c1 contains 1 object: move it to another layer first"],
    ["Poteau refusé : commands[0].entraxe : paramètre « entraxe » requis", "Poteau refusé : paramètre « Entraxe » requis", "Column refused: parameter “Spacing” required"],
    ["Modifier deux murs refusé : commands[3].id : objet inconnu : m9", "Modifier deux murs refusé : objet inconnu : m9", expect.stringMatching(/: unknown object: m9$/) as unknown as string],
  ])("phrase entière : %s", (code, fr, en) => {
    expect(texteLisible(code, "fr")).toEqual(fr);
    expect(texteLisible(code, "en")).toEqual(en);
  });

  it("un texte sans nom interne et un nom saisi restent tels quels", () => {
    for (const t of ["Le mur est verrouillé.", "« Salon » est déjà utilisé.", "Matière inconnue : « epaisseur ».", "Heure : 10:30"]) {
      expect(texteLisible(t, "fr")).toBe(t);
      expect(texteLisible(t, "en")).toBe(t);
    }
  });

  it("le message d'un refus du serveur est lisible, le corps garde le code", () => {
    const corps = { error: "invalid_input", path: "exigences[0].unite", message: "exigences[0].unite : unité non vide attendu" };
    const e = new ApiError(400, corps.error, corps.message, corps);
    expect(e.serverMessage).toBe("Unité (exigence 1) : unité non vide attendu");
    expect(e.message).toBe(e.serverMessage);
    expect(e.body).toBe(corps);
    expect(new ApiError(500, "http_500").serverMessage).toBeNull();
  });
});
