import { describe, expect, it } from "vitest";
import {
  COLORGRAM_DEFAULT_PROFILE, editColorgramSession, originalColorgramPalette, validateColorgramSession,
  type SessionColorgram, type ValidationColorgram,
} from "@parcours/geodata-model";
import {
  appliquerPalettePresentation, chargerPalettePresentation, creerPalettePresentation, deplacerHistoriquePresentation,
  lireCouleurPresentation, modifierCouleurPresentation, projeterCouleursPresentation, reinitialiserPalettePresentation,
  verrouillerCouleurPresentation,
} from "./palette-presentation";

const couleurs = { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" };
const action = (id: string) => ({ id, at: "2026-12-28T00:00:00Z", action: id });
const ouvrir = () => creerPalettePresentation("12", "3", couleurs, action("ouvrir"));

function valeur<T>(resultat: ValidationColorgram<T>): T {
  if (!resultat.ok) throw new Error(resultat.path);
  return resultat.value;
}

const annuler = (session: SessionColorgram) => deplacerHistoriquePresentation(session, "annuler");
const retablir = (session: SessionColorgram) => deplacerHistoriquePresentation(session, "retablir");

describe("palette de Présenter", () => {
  it("ouvre sur les trois couleurs Studio et conserve cet instantané comme première entrée", () => {
    const session = ouvrir();
    expect(validateColorgramSession(session).ok).toBe(true);
    expect(lireCouleurPresentation(session, "Bâti")).toEqual({ hex: "#C8C0B4", verrouillee: false, modifiable: true });
    expect(lireCouleurPresentation(session, "Végétation").hex).toBe("#A1B59A");
    expect(lireCouleurPresentation(session, "Voirie").hex).toBe("#E5E2DB");
    expect(projeterCouleursPresentation(session, couleurs)).toEqual(couleurs);
    expect(annuler(session)).toBe(session);

    const modifie = valeur(modifierCouleurPresentation(session, "Bâti", "#112233", action("modifier")));
    expect(annuler(modifie).draft).toEqual(session.draft);
  });

  it("ne projette que l'appliqué et conserve Eau à travers l'édition, l'application et l'historique", () => {
    const session = ouvrir();
    const modifie = valeur(modifierCouleurPresentation(session, "Voirie", "#aBcDeF", action("modifier")));
    expect(lireCouleurPresentation(modifie, "Voirie").hex).toBe("#ABCDEF");
    expect(projeterCouleursPresentation(modifie, couleurs)).toEqual(couleurs);

    const applique = appliquerPalettePresentation(modifie);
    const projection = { ...couleurs, Voirie: "#ABCDEF" };
    expect(projeterCouleursPresentation(applique, couleurs)).toEqual(projection);
    expect(projeterCouleursPresentation(annuler(applique), couleurs)).toEqual(projection);
    expect(projeterCouleursPresentation(retablir(annuler(applique)), couleurs)).toEqual(projection);
  });

  it("X-224 : la couleur Eau se modifie, se verrouille et s'applique comme les autres", () => {
    const session = ouvrir();
    expect(lireCouleurPresentation(session, "Eau")).toEqual({ hex: "#B5D3D6", verrouillee: false, modifiable: true });
    const modifie = valeur(modifierCouleurPresentation(session, "Eau", "#2255aa", action("eau")));
    expect(projeterCouleursPresentation(modifie, couleurs)).toEqual(couleurs);
    expect(projeterCouleursPresentation(appliquerPalettePresentation(modifie), couleurs)).toEqual({ ...couleurs, Eau: "#2255AA" });
    expect(lireCouleurPresentation(valeur(reinitialiserPalettePresentation(modifie, action("origine"))), "Eau").hex).toBe("#B5D3D6");
  });

  it("X-224 : une palette d'avant le rôle Eau garde la couleur d'eau de l'étude, toujours modifiable", () => {
    const { water, ...bindings } = originalColorgramPalette().bindings;
    const avant = { ...originalColorgramPalette(), bindings, colors: originalColorgramPalette().colors.filter((c) => c.id !== water) };
    const modifie = valeur(modifierCouleurPresentation(ouvrir(), "Eau", "#2255aa", action("eau")));
    const charge = valeur(chargerPalettePresentation(modifie, avant, action("charger")));
    expect(lireCouleurPresentation(charge, "Eau")).toEqual({ hex: "#2255AA", verrouillee: false, modifiable: true });
    expect(lireCouleurPresentation(charge, "Bâti").hex).toBe(COLORGRAM_DEFAULT_PROFILE.roles.buildings);
  });

  it("préserve la couleur verrouillée au chargement et à la remise à l'origine", () => {
    const session = ouvrir();
    const verrouille = valeur(verrouillerCouleurPresentation(session, "Bâti", true, action("verrouiller")));
    expect(lireCouleurPresentation(verrouille, "Bâti")).toEqual({ hex: "#C8C0B4", verrouillee: true, modifiable: false });
    expect(valeur(modifierCouleurPresentation(verrouille, "Bâti", "#112233", action("modifier")))).toBe(verrouille);
    expect(lireCouleurPresentation(annuler(verrouille), "Bâti").verrouillee).toBe(false);
    expect(lireCouleurPresentation(retablir(annuler(verrouille)), "Bâti").verrouillee).toBe(true);

    const palette = originalColorgramPalette();
    const charge = valeur(chargerPalettePresentation(verrouille, palette, action("charger")));
    expect(lireCouleurPresentation(charge, "Bâti").hex).toBe("#C8C0B4");
    expect(lireCouleurPresentation(charge, "Végétation").hex).toBe(COLORGRAM_DEFAULT_PROFILE.roles.vegetation);
    expect(charge.draft.colors).toHaveLength(palette.colors.length + 1);
    expect(annuler(charge).draft).toEqual(verrouille.draft);

    const origine = valeur(reinitialiserPalettePresentation(charge, action("origine")));
    expect(lireCouleurPresentation(origine, "Bâti").hex).toBe("#C8C0B4");
    expect(lireCouleurPresentation(origine, "Végétation").hex).toBe("#A1B59A");
    expect(lireCouleurPresentation(origine, "Voirie").hex).toBe("#E5E2DB");
    expect(origine.cursor).toBe(charge.cursor + 1);
    expect(annuler(origine).draft).toEqual(charge.draft);
    expect(retablir(annuler(origine)).draft).toEqual(origine.draft);
    expect(projeterCouleursPresentation(origine, couleurs)).toEqual(couleurs);
  });

  it("refuse d'annuler un chargement si le geste changerait une couleur verrouillée", () => {
    const palette = originalColorgramPalette();
    const avecVerrou = {
      ...palette, colors: palette.colors.map(couleur => ({ ...couleur, locked: couleur.id === palette.bindings.buildings })),
    };
    const charge = valeur(chargerPalettePresentation(ouvrir(), avecVerrou, action("charger")));
    expect(lireCouleurPresentation(charge, "Bâti").verrouillee).toBe(true);
    expect(annuler(charge)).toBe(charge);
  });

  it("garde une liaison partagée et restaure sa couleur une seule fois dans l’historique", () => {
    const palette = originalColorgramPalette();
    const charge = valeur(chargerPalettePresentation(ouvrir(), {
      ...palette, bindings: { ...palette.bindings, buildings: palette.bindings.vegetation },
    }, action("charger-partage")));
    const autreVerrou = valeur(verrouillerCouleurPresentation(charge, "Voirie", true, action("verrou-voirie")));
    const avant = valeur(modifierCouleurPresentation(autreVerrou, "Bâti", "#112233", action("modifier-partage")));
    const origine = valeur(reinitialiserPalettePresentation(avant, action("origine-partage")));

    expect(origine.draft.bindings).toEqual(avant.draft.bindings);
    expect(lireCouleurPresentation(origine, "Végétation").hex).toBe("#A1B59A");
    expect(lireCouleurPresentation(origine, "Bâti").hex).toBe("#A1B59A");
    expect(lireCouleurPresentation(origine, "Voirie")).toEqual(lireCouleurPresentation(avant, "Voirie"));
    expect(annuler(origine).draft).toEqual(avant.draft);

    const partageVerrouille = valeur(verrouillerCouleurPresentation(avant, "Bâti", true, action("verrou-partage")));
    const protegee = valeur(reinitialiserPalettePresentation(partageVerrouille, action("origine-verrou")));
    expect(lireCouleurPresentation(protegee, "Bâti").hex).toBe("#112233");
    expect(lireCouleurPresentation(protegee, "Végétation").hex).toBe("#112233");
  });

  it("refuse de rétablir une affectation historique qui détacherait un rôle de sa case verrouillée", () => {
    const verrouille = valeur(verrouillerCouleurPresentation(ouvrir(), "Bâti", true, action("verrouiller")));
    const deplace = valeur(editColorgramSession(verrouille, {
      type: "affecter", role: "buildings", id: verrouille.draft.bindings.vegetation,
    }, action("affecter")));
    const avant = annuler(deplace);
    expect(avant.cursor).toBe(verrouille.cursor);
    expect(retablir(avant)).toBe(avant);
  });

  it("signale les rôles non liés d'une palette et refuse les palettes et couleurs invalides", () => {
    const session = ouvrir();
    const palette = originalColorgramPalette();
    const nonLie = valeur(chargerPalettePresentation(session, {
      ...palette, bindings: { ...palette.bindings, roads: null },
    }, action("charger")));
    expect(lireCouleurPresentation(nonLie, "Voirie")).toEqual({
      hex: COLORGRAM_DEFAULT_PROFILE.roles.roads, verrouillee: false, modifiable: false,
    });
    expect(modifierCouleurPresentation(nonLie, "Voirie", "#112233", action("modifier"))).toEqual({ ok: false, path: "role" });
    expect(verrouillerCouleurPresentation(nonLie, "Voirie", true, action("verrouiller"))).toEqual({ ok: false, path: "role" });
    expect(chargerPalettePresentation(session, { ...palette, bindings: {} }, action("invalide"))).toEqual({ ok: false, path: "palette.bindings" });
    expect(modifierCouleurPresentation(session, "Voirie", "invalide", action("invalide"))).toEqual({ ok: false, path: "hex" });
  });

  it("conserve le redo pour un geste sans effet et borne l'historique natif à 80 entrées", () => {
    let session = ouvrir();
    for (let index = 0; index < 85; index++) {
      const hex = `#${index.toString(16).padStart(6, "0")}`;
      session = valeur(modifierCouleurPresentation(session, "Végétation", hex, action(`modifier-${index}`)));
    }
    expect(session.history).toHaveLength(80);
    expect(session.history[0]?.id).toBe("modifier-5");

    const avant = annuler(session);
    const hex = lireCouleurPresentation(avant, "Végétation").hex;
    expect(valeur(modifierCouleurPresentation(avant, "Végétation", hex, action("sans-effet")))).toBe(avant);
    expect(retablir(avant).draft).toEqual(session.draft);

    const bifurcation = valeur(modifierCouleurPresentation(avant, "Végétation", "#112233", action("bifurquer")));
    expect(retablir(bifurcation)).toBe(bifurcation);
  });
});
