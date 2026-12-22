import { describe, expect, it } from "vitest";
import { LIBELLES_CORDON, texteAnnotation } from "@parcours/atelier-model";
import { Traducteur } from "../../../lib/i18n/traduire";
import en from "../../../lib/i18n/en.json";
import { texteAnnotationEcran } from "./texte-annotation";

type P = Parameters<typeof texteAnnotation>[0];
const mm = (v: number) => ({ value: v / 1000, unit: "m" });
const soudure = (o: object) => ({ objetId: null, position: { x: 0, y: 0 }, attache: null, z: null, type: "soudure", cordon: "v", taille: mm(5), longueur: null, cote: "fleche", peripherique: false, chantier: false, procede: null, ...o }) as unknown as P;
const t = new Traducteur(en as Record<string, string>);

describe("symboles de soudure à l'écran", () => {
  it.each([
    [{}, "En V a5", "Single-V butt a5"],
    [{ cordon: "demi-v", taille: mm(12.5), longueur: mm(60), cote: "deux-cotes", peripherique: true, chantier: true }, "En demi-V a12,5 × 60 (deux côtés) périphérique chantier", "Single-bevel butt a12.5 × 60 (both sides) all around, field weld"],
    [{ cordon: "angle", cote: "oppose", procede: "Zorg 135" }, "Angle a5 (côté opposé) Zorg 135", "Fillet a5 (other side) Zorg 135"],
    [{ cordon: "bout-a-bout", taille: null }, "Bout à bout (I)", "Square butt"],
    [{ cordon: "ligne", taille: null, longueur: mm(1200), chantier: true }, "En ligne continue × 1200 chantier", "Seam × 1200, field weld"],
  ])("%o", (o, fr, anglais) => {
    expect(texteAnnotationEcran(soudure(o), "fr")).toBe(fr);
    expect(texteAnnotationEcran(soudure(o), "en")).toBe(anglais);
    // La traduction de l'affichage relit ce texte sans le changer.
    expect(t.traduire(anglais)).toBe(anglais);
  });

  it("chaque cordon a son anglais, sans reste de français", () => {
    for (const cordon of Object.keys(LIBELLES_CORDON)) expect(texteAnnotationEcran(soudure({ cordon }), "en")).toMatch(/^(Square butt|Fillet|Single-(V|bevel|U|J) butt|Plug|Spot|Seam) a5$/);
  });

  it("une autre annotation garde son texte", () => {
    const p = { ...soudure({}), type: "specialiste", famille: "Zorg", texte: "Blip" } as unknown as P;
    expect(texteAnnotationEcran(p, "en")).toBe(texteAnnotation(p));
  });
});
