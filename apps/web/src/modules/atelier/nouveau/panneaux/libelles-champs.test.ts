/** X-405 : aucun nom technique ni aucune écriture d'objet dans la liste de l'inspecteur, en français comme en anglais. */
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import dico from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { libelleChamp, nombreEcrit, TOUS_LES_LIBELLES, uniteDe, valeurLisible, volumeEcrit } from "./libelles-champs";

const texte = (n: ReactNode): string => (Array.isArray(n) ? n.map(texte).join("") : isValidElement<{ children?: ReactNode }>(n) ? texte(n.props.children) : typeof n === "string" || typeof n === "number" ? String(n) : "");
const lu = (classe: string, cle: string, v: unknown) => texte(valeurLisible(classe, cle, v));

describe("noms des paramètres dans l'inspecteur", () => {
  it("les noms relevés à l'écran sont écrits en clair", () => {
    expect(["empreinteBrep", "versionMoteur", "masseVolumique", "sourceId", "materiau"].map((c) => libelleChamp("piece-mecanique", c))).toEqual(["Empreinte de la géométrie exacte", "Version du moteur", "Masse volumique", "Objet d'origine", "Matériau"]);
    expect(libelleChamp("porte", "position")).toBe("Position sur le mur (0–1)");
    expect(libelleChamp("texte", "position")).toBe("Position");
  });

  it("chaque nom a sa traduction anglaise", () => {
    const t = new Traducteur(dico);
    const identiques = new Set(["Code", "Notes", "Type", "Volume", "Contour", "Source", "Point", "Points", "Position", "Angle", "Centre", "Faces", "Direction", "Publication", "Alignement", "Nature", "Section", "Phase", "Catalogue"]);
    expect(TOUS_LES_LIBELLES.filter((l) => t.traduire(l) === l && !identiques.has(l))).toEqual([]);
  });

  it("les nombres nus portent leur unité", () => {
    expect([uniteDe("piece-mecanique", "volume", {}), uniteDe("solide-exact", "aire", {}), uniteDe("assemblage", "z", {}), uniteDe("liaison", "valeur", { type: "pivot" }), uniteDe("liaison", "valeur", { type: "glissiere" }), uniteDe("bloc-occurrence", "echelle", {})]).toEqual(["m³", "m²", "m", "°", "m", ""]);
  });

  it("une petite valeur ne se lit jamais « 0 »", () => {
    expect(lu("cotation", "tolerance", { plus: 0.00005, moins: 0.00002 })).toBe("Écart supérieur 0,05 mm · Écart inférieur 0,02 mm");
    expect(lu("cotation", "tolerance", { plus: 0.0002, moins: -0.0004 })).toBe("Écart supérieur 0,2 mm · Écart inférieur -0,4 mm");
    expect(lu("annotation-fabrication", "valeur", { value: 0.00005, unit: "m" })).toBe("0,05 mm");
    expect(lu("piece-mecanique", "volume", 0.00004)).toBe("0,00004");
    expect([volumeEcrit(4e-8), volumeEcrit(0.0123456), volumeEcrit(12.3456), volumeEcrit(0)]).toEqual(["0,00000004", "0,012", "12,346", "0"]);
    expect(lu("piece-mecanique", "pose", { x: 0.0004, y: -1e-17, z: 0, rx: 0, ry: 0, rz: 0 })).toBe("x 0,0004 · y 0 · z 0 m · 0°");
    expect([nombreEcrit(0.0004, 2), nombreEcrit(1234.5678, 2), nombreEcrit(-0, 2)]).toEqual(["0,0004", "1\u202f234,57", "0"]);
  });

  it("une valeur composée se lit, sans accolade ni crochet", () => {
    expect(lu("piece-mecanique", "masseVolumique", { valeur: 7850, source: "fiche matière" })).toBe("7850 kg/m³ · fiche matière");
    expect(lu("piece-mecanique", "pose", { x: 1, y: 2.5, z: 0, rx: 0, ry: 0, rz: Math.PI / 2 })).toBe("x 1 · y 2,5 · z 0 m · 90°");
    expect(lu("liaison", "da", { x: 0, y: 0, z: 1 })).toBe("x 0 · y 0 · z 1");
    expect(lu("dalle", "retombee", { largeur: { value: 0.2, unit: "m" }, hauteur: { value: 0.3, unit: "m" } })).toBe("Largeur 0,2 m · Hauteur 0,3 m");
    expect(lu("surface-libre", "origine", { classe: "mur", id: "m1" })).toBe("Mur m1");
    expect(lu("cotation", "tolerance", { plus: 0.001, moins: 0.002 })).toBe("Écart supérieur 1 mm · Écart inférieur 2 mm");
    expect(lu("surface-libre", "faces", [[0, 1, 2]])).toBe("1 face");
    expect(lu("solide-exact", "operation", { type: "trou", sources: ["s1"], libelle: "Trou" })).toBe("Trou");
    expect(lu("nuage-de-points", "bornes", { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } })).not.toMatch(/[{}[\]"]/);
    expect(lu("piece-mecanique", "masseVolumique", null)).toBe("non évaluée");
  });
});
