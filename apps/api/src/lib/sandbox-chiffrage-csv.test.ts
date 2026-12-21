import { describe, expect, it } from "vitest";
import {
  dateBordereauValide, deviseBordereauValide, LIMITE_BORDEREAU_LIGNES, LIMITE_BORDEREAU_OCTETS, qualifierBordereauCsv,
} from "./sandbox-chiffrage-csv.js";

const ENTETE = "code;libellé;unité;prix_unitaire;source";
const lire = (corps: string) => qualifierBordereauCsv(Buffer.from(ENTETE + "\r\n" + corps));

describe("F11.6a : qualification du CSV, décimaux exacts et refus explicites", () => {
  it("lit UTF-8 BOM, cellules citées, guillemets doubles, CRLF et virgule décimale sans modifier les octets", () => {
    const csv = Buffer.from("\ufeff" + ENTETE + '\r\n01;"Panneau ; dit ""grand""" ;m²;123,020;source\r\n');
    // Un espace après la terminaison d'un champ cité n'est pas une cellule CSV valide.
    const avant = Buffer.from(csv);
    expect(() => qualifierBordereauCsv(csv)).toThrow(expect.objectContaining({ motif: "csv", ligne: 2 }));
    expect(csv).toEqual(avant);
    const propre = Buffer.from("\ufeff" + ENTETE + '\r\n01;"Panneau ; dit ""grand""";m²;123,020;"Offre\r\nDatée"\r\n');
    expect(qualifierBordereauCsv(propre)).toEqual([
      { code: "01", libelle: 'Panneau ; dit "grand"', unite: "m²", prixUnitaire: "123.020", source: "Offre\r\nDatée" },
    ]);
  });

  it("distingue zéro, grands décimaux et codes exacts avec ou sans zéro initial", () => {
    const p = lire("0;Gratuit;pièce;0;Offre\n00;Pièce;pièce;9007199254740993.123456789012;Offre");
    expect(p.map(x => [x.code, x.prixUnitaire])).toEqual([["0", "0"], ["00", "9007199254740993.123456789012"]]);
  });

  it.each(["", "-1", "1e5", "NaN", "Infinity", "1 000", "12.5.8", "0.1234567890123"])("refuse un prix non explicite : %j", valeur => {
    expect(() => lire(`A;Libellé;unité;${valeur};Offre`)).toThrow(expect.objectContaining({ motif: valeur ? "prix" : "champ", ligne: 2, champ: "prix_unitaire" }));
  });

  it("refuse doublons, états tronqués et unités entourées d'espaces, sans inférence", () => {
    expect(() => lire("A;Libellé;m;1;Offre\nA;Autre;m;2;Offre")).toThrow(expect.objectContaining({ motif: "doublon", ligne: 3 }));
    expect(() => lire('A;"Libellé;m;1;Offre')).toThrow(expect.objectContaining({ motif: "csv", ligne: 2 }));
    expect(() => lire("A;Libellé; m;1;Offre")).toThrow(expect.objectContaining({ motif: "champ", champ: "unité" }));
    expect(() => lire("A;Libellé;m;1;Offre;extra")).toThrow(expect.objectContaining({ motif: "csv", ligne: 2 }));
    expect(() => lire("A;Libellé;m;1;")).toThrow(expect.objectContaining({ motif: "champ", champ: "source" }));
  });

  it("refuse l'UTF-8 invalide, l'en-tête différent et l'absence de lignes", () => {
    expect(() => qualifierBordereauCsv(Buffer.from([0xc3, 0x28]))).toThrow(expect.objectContaining({ motif: "encodage" }));
    expect(() => qualifierBordereauCsv(Buffer.from("code;prix\nA;1"))).toThrow(expect.objectContaining({ motif: "entete", ligne: 1 }));
    expect(() => lire("")).toThrow(expect.objectContaining({ motif: "vide" }));
  });

  it("borne les octets et le nombre de lignes", () => {
    expect(() => qualifierBordereauCsv(Buffer.alloc(LIMITE_BORDEREAU_OCTETS + 1))).toThrow(expect.objectContaining({ motif: "taille" }));
    const lignes = Array.from({ length: LIMITE_BORDEREAU_LIGNES }, (_, i) => `${i};Libellé;m;1;Offre`).join("\n");
    expect(lire(lignes)).toHaveLength(LIMITE_BORDEREAU_LIGNES);
    expect(() => lire(lignes + "\nSUP;Libellé;m;1;Offre")).toThrow(expect.objectContaining({ motif: "limite_lignes" }));
  });

  it("exige des déclarations de devise et de date valides, sans défaut", () => {
    expect(dateBordereauValide("2024-02-29")).toBe(true);
    for (const v of ["2025-02-29", "2024-2-9", "0000-01-01", undefined]) expect(dateBordereauValide(v)).toBe(false);
    expect(deviseBordereauValide("CHF")).toBe(true);
    for (const v of ["chf", " CHF", "CH", undefined]) expect(deviseBordereauValide(v)).toBe(false);
  });
});
