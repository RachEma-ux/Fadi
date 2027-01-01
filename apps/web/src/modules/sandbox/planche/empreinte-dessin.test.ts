import { describe, expect, it } from "vitest";
import { empreinteModele, modeleVide, sha256Hex, texteCanonique } from "@parcours/sandbox-planche-model";
import { empreinteDessin, empreinteGardee } from "./empreinte-dessin";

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
    // Gardée en anglais avant la mise à jour : reconnue pour ce dessin et ce nom seulement.
    const avant = sha256Hex(texteCanonique({ nom: "Sandbox draft", modele: m }));
    const ici = await empreinteDessin(m, "Sandbox draft");
    expect(avant).not.toBe(ici);
    expect(await empreinteGardee(avant, m, "Sandbox draft", ici)).toBe(ici);
    expect(await empreinteGardee(avant, m, "Brouillon Sandbox", ici)).toBe(ici);
    const modifie = { ...m, prochainId: m.prochainId + 1 };
    expect(await empreinteGardee(avant, modifie, "Sandbox draft", await empreinteDessin(modifie, "Sandbox draft"))).toBe(avant);
    expect(await empreinteGardee(avant, m, "Maison", await empreinteDessin(m, "Maison"))).toBe(avant);
    expect(await empreinteGardee(undefined, m, "Sandbox draft", ici)).toBeUndefined();
    expect(await empreinteDessin(m, "Sandbox draft 2")).not.toBe(await empreinteDessin(m, "Brouillon Sandbox"));
  });
});
