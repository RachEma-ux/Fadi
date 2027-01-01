import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, type StudioCommand, type StudioColumn } from "@parcours/atelier-model";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { commandeStructure, SAISIE_STRUCTURE_VIDE, type SaisieStructure } from "../../batiment/batiment-ui";
import { lireSommets } from "../geometrie-2d";
import { commandeModifierArchitecture, editionDe } from "./architecture-ui";
import { ChampsSection } from "./ChampsSection";
import { apercuSection, ERREUR_CONTOUR_SECTION, ERREUR_DIMENSIONS_SECTION, ERREUR_FORME_SECTION, LIBELLES_SECTION, lireSection, SECTION_VIDE } from "./section-ui";

const ctx = { nouvelId: () => "p1", layerId: undefined }, vide = { ...SECTION_VIDE, largeur: Number.NaN };
const poteau: SaisieStructure = { ...SAISIE_STRUCTURE_VIDE, type: "column", geometrie: "1 1", hauteur: 3, base: 0, orientation: 0 };
const L = "0 0; 0.4 0; 0.4 0.1; 0.1 0.1; 0.1 0.3; 0 0.3", CROISE = "0 0; 0.4 0.4; 0.4 0; 0 0.3", FIN = "0 0; 0.4 0; 0.4 0.00005; 0 0.00005";
const poser = (s: Partial<SaisieStructure>) => { const r = commandeStructure(ctx, null, { ...poteau, ...s }, lireSommets); if ("erreur" in r) throw new Error(r.erreur); return applyStudioCommands(newStudioDocument("s"), r.commandes); };

describe("saisie d'une section", () => {
  it("rien n'est présélectionné ; une saisie incomplète est refusée à l'envoi, sans motif affiché pendant la frappe", () => {
    expect(SAISIE_STRUCTURE_VIDE.section).toBe("");
    for (const [s, erreur] of [[vide, ERREUR_FORME_SECTION], [{ ...vide, section: "round" }, ERREUR_DIMENSIONS_SECTION], [{ ...vide, section: "i", largeur: 0.2, ame: 0.01 }, ERREUR_DIMENSIONS_SECTION], [{ ...vide, section: "contour", contourSection: "0 0; 1 0" }, ERREUR_CONTOUR_SECTION], [{ ...vide, section: "contour", contourSection: "abc" }, ERREUR_CONTOUR_SECTION], [{ ...vide, section: "round", largeur: 0 }, ERREUR_DIMENSIONS_SECTION]] as const) {
      expect(lireSection(s, 0.4, lireSommets)).toEqual({ erreur });
      expect(apercuSection(s, 0.4, lireSommets)).toBeNull();
    }
  });

  it("contour croisé ou trop fin, I impossible : aucune commande, le motif et le tracé sont rendus, la saisie reste", () => {
    for (const [s, motif] of [[{ section: "contour", contourSection: CROISE }, /se croisent/], [{ section: "contour", contourSection: FIN }, /trop fin/], [{ section: "i", largeur: 0.1, profondeur: 0.3, ame: 0.1, aile: 0.01 }, /âme/]] as const) {
      const saisie = { ...poteau, ...s }, r = commandeStructure(ctx, null, saisie, lireSommets);
      expect(r).not.toHaveProperty("commandes");
      expect((r as { erreur: string }).erreur).toMatch(motif);
      expect(apercuSection(saisie, saisie.profondeur, lireSommets)?.motif).toBe((r as { erreur: string }).erreur);
      expect(Object.hasOwn(en, (r as { erreur: string }).erreur)).toBe(true);
    }
  });

  it("chaque forme est créée puis relue dans la fiche ; appliquer sans rien changer rend le même élément", () => {
    for (const s of [{ section: "rectangle", largeur: 0.3, profondeur: 0.4 }, { section: "round", largeur: 0.4 }, { section: "i", largeur: 0.2, profondeur: 0.4, ame: 0.02, aile: 0.04 }, { section: "contour", contourSection: L }] as const) {
      const e = poser(s).architecture![0]! as StudioColumn, edition = editionDe(e);
      expect(edition).toMatchObject(s);
      const r = commandeModifierArchitecture(e, edition, lireSommets) as { commandes: StudioCommand[] };
      expect(r.commandes[0]!.params).toEqual(e);
      expect(LIBELLES_SECTION[s.section]).toBeTruthy();
    }
  });

  it("un poteau d'avant ce lot reste rectangulaire et inchangé ; changer sa forme puis revenir ne laisse rien", () => {
    const ancien: StudioColumn = { id: "a", type: "column", position: { x: 0, y: 0 }, rotation: 0, width: 0.3, depth: 0.4, height: 3, base: 0 };
    const edition = editionDe(ancien);
    expect(edition).toMatchObject({ section: "rectangle", largeur: 0.3, profondeur: 0.4 });
    const params = (e: typeof edition, de = ancien) => (commandeModifierArchitecture(de, e, lireSommets) as { commandes: StudioCommand[] }).commandes[0]!.params as unknown as StudioColumn;
    expect(params(edition)).toEqual(ancien);
    const rond = params({ ...edition, section: "round" } as typeof edition);
    expect(rond).toEqual({ ...ancien, depth: 0.3, section: { type: "round" } });
    expect(params({ ...editionDe(rond), section: "rectangle", profondeur: 0.4 } as typeof edition, rond)).toEqual(ancien);
  });

  it("la légende de l'aperçu s'écrit avec les nombres de la langue affichée", () => {
    const rendu = renderToStaticMarkup(createElement(ChampsSection, { nom: "x", attribut: "data-x", poutre: false, valeur: { ...SECTION_VIDE, section: "rectangle", largeur: 0.3 }, hauteur: 0.5, surValeur: () => {}, surHauteur: () => {} }));
    const legende = /<figcaption>([^<]*)<\/figcaption>/.exec(rendu)?.[1];
    expect(legende).toBe("0,3 × 0,5 m");
    expect(new Traducteur(en).traduire(legende!)).toBe("0.3 × 0.5 m");
  });
});
