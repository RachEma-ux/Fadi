import { describe, expect, it } from "vitest";
import { empreinteModele, modeleVide, sha256Hex, texteCanonique } from "@parcours/sandbox-planche-model";
import { empreinteDessin } from "./empreinte-dessin";

describe("F19, lot 1 : empreinte d'un dessin", () => {
  it("égale à l'empreinte pure du modèle, quel que soit l'ordre des clés", async () => {
    const m = modeleVide();
    expect(await empreinteDessin(m)).toBe(empreinteModele(m));
    const inverse = Object.fromEntries(Object.entries(m).reverse()) as typeof m;
    expect(await empreinteDessin(inverse)).toBe(empreinteModele(m));
  });
  it("avec le nom envoyé : un autre nom donne une autre empreinte", async () => {
    const m = modeleVide();
    expect(await empreinteDessin(m, "Maison")).toBe(await empreinteDessin(m, "Maison"));
    expect(await empreinteDessin(m, "Maison")).not.toBe(await empreinteDessin(m, "Garage"));
    expect(await empreinteDessin(m, "Maison")).not.toBe(await empreinteDessin(m));
  });
  it("nom par défaut du brouillon : même empreinte en français et en anglais, celle déjà gardée en français", async () => {
    const m = modeleVide();
    expect(await empreinteDessin(m, "Sandbox draft")).toBe(await empreinteDessin(m, "Brouillon Sandbox"));
    expect(await empreinteDessin(m, "Brouillon Sandbox")).toBe(sha256Hex(texteCanonique({ nom: "Brouillon Sandbox", modele: m })));
    expect(await empreinteDessin(m, "Sandbox draft 2")).not.toBe(await empreinteDessin(m, "Brouillon Sandbox"));
  });
});
