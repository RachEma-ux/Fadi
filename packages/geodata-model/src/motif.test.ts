import { expect, it } from "vitest";
import { motifEcrit } from "./motif.js";

it("un motif qui se lit vide est refusé, lettres sans dessin comprises", () => {
  for (const signe of ["\u3164", "\u115f", "\uffa0", "\u1160", "\u200b", "\u2800", "\u00a0", "\ufeff", "\u00ad", " ", "."]) {
    expect(motifEcrit(signe.repeat(12)), signe.codePointAt(0)!.toString(16)).toBeNull();
    // Deux lettres autour de signes invisibles ne font pas dix caractères lus.
    if (signe !== ".") expect(motifEcrit("a" + signe.repeat(12) + "b")).toBeNull();
  }
  for (const m of ["", undefined, null, 1234567890, {}, ["Départ du service"], "x".repeat(501)]) expect(motifEcrit(m)).toBeNull();
});

it("demi-caractère isolé refusé, émoji gardé ; accents et signes privés ne comptent pas", () => {
  expect([motifEcrit("Départ \ud800 du service"), motifEcrit("Départ \udc00 du service")]).toEqual([null, null]);
  expect(motifEcrit("Départ 👩\u200d💻 du service")).toBe("Départ 👩\u200d💻 du service");
  for (const signe of ["\u0301", "\ue000"]) expect(motifEcrit("a" + signe.repeat(12))).toBeNull();
  expect(motifEcrit("De\u0301part du service")).toBe("De\u0301part du service");
});

it("caractère nul, contrôle et retournement du texte refusés ; accents, lignes et autres écritures gardés", () => {
  for (const c of ["\u0000", "\u0007", "\u001b", "\u007f", "\u0085", "\u202e", "\u2066"]) expect(motifEcrit(`Départ du ${c}service`)).toBeNull();
  expect(motifEcrit("  Départ du service ")).toBe("Départ du service");
  expect(motifEcrit("Départ\ndu\tservice\r\nfin")).toBe("Départ\ndu\tservice\r\nfin");
  expect([motifEcrit("تغيير المسؤول"), motifEcrit("담당자가 바뀌었습니다"), motifEcrit("trop court"), motifEcrit("Fin", 3)]).toEqual(["تغيير المسؤول", "담당자가 바뀌었습니다", "trop court", "Fin"]);
});
