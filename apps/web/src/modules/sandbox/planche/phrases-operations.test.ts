import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { traduireTexteInterface } from "../../../lib/i18n";
import { CATALOGUE, t, type CleMessage } from "../messages";
import { nomOperation, operationEnregistree } from "./operations-langue";
import { MODIFIER_COTE, phraseOperation } from "./phrases-operations";
import { phraseConnue } from "../../../lib/i18n/phrases-planche";

const PLANCHE = new URL("./", import.meta.url);
const OUTILS = new URL("../../../../../../packages/sandbox-planche-model/src/outils/", import.meta.url);
const sources = (d: URL) => readdirSync(d).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => readFileSync(new URL(f, d), "utf8"));

/** Noms dont la clé est composée ou qui ne sont pas une action du dessin : rien à mettre en phrase. */
const HORS = new Set(["planche.session.titre"]);

describe("phrases d'action de la Planche", () => {
  beforeAll(() => traduireTexteInterface("", "en"));

  it("chaque nom d'opération pris au catalogue a sa phrase, en français et en anglais", () => {
    const cles = new Set<CleMessage>();
    for (const s of sources(PLANCHE)) for (const m of s.matchAll(/nomOperation\(([^()]*)/g)) for (const k of m[1]!.matchAll(/"(planche\.[\w.-]+)"/g)) if (k[1]! in CATALOGUE.fr) cles.add(k[1] as CleMessage);
    expect(cles.size).toBeGreaterThan(150);
    const params = { format: "IFC", nom: "Cour" };
    const sans = [...cles].filter((k) => !HORS.has(k)).map((k) => t(k, params, "fr")).filter((n) => phraseConnue(n, "fr") === null || phraseConnue(n, "en") === null);
    expect(sans).toEqual([]);
  });

  it("chaque nom d'opération écrit par un outil a sa phrase", () => {
    const noms = new Set<string>();
    for (const s of sources(OUTILS)) for (const m of s.matchAll(/\boperation: ([^\n]*)/g)) {
      const valeur = /^(?:[^"]*\? *)?"([^"]+)"(?: *: *"([^"]+)")?/.exec(m[1]!.split(/, (?:remplaceDernier|operationRejouable|message)/)[0]!);
      for (const n of [valeur?.[1], valeur?.[2]]) if (n && /^[A-ZÉ]/.test(n)) noms.add(n);
    }
    expect(noms.size).toBeGreaterThan(40);
    expect([...noms].filter((n) => phraseConnue(n, "fr") === null || phraseConnue(n, "en") === null)).toEqual([]);
  });

  it.each([
    ["Modifier une toiture", "Toiture modifiée", "Roof edited"],
    ["Mur", "Mur posé", "Wall placed"],
    ["Rectangle", "Rectangle tracé", "Rectangle drawn"],
    ["Pousser/Tirer", "Face poussée ou tirée", "Face pushed or pulled"],
    ["Rappeler la scène « Cour : nord »", "Scène « Cour : nord » rappelée", "Scene “Cour : nord” recalled"],
    ["Rétablir « Abri »", "« Abri » rétabli à un état antérieur", "“Abri” restored to an earlier state"],
    ["Importer IFC", "Fichier IFC importé", "IFC file imported"],
    ["Léa : Rectangle", "Léa : Rectangle tracé", "Léa: Rectangle drawn"],
    ["Annuler : Rectangle", "Annulé : Rectangle tracé", "Undone: Rectangle drawn"],
    ["Annulé : Rectangle.", "Annulé : Rectangle tracé", "Undone: Rectangle drawn"],
    ["Cote", "Cote posée", "Dimension placed"],
    [MODIFIER_COTE.francais, "Cote modifiée", "Dimension edited"],
  ])("%s", (nom, fr, en) => {
    expect(phraseOperation(nom, "fr")).toBe(fr);
    expect(phraseOperation(nom, "en")).toBe(en);
  });

  it("Annuler, l'historique d'un objet et la chronologie passent par la même phrase", () => {
    const lire = (f: string) => readFileSync(new URL(f, PLANCHE), "utf8");
    expect(lire("Planche.tsx")).toContain('t("planche.annuler.titre", { operation: phraseOperation(opAnnuler) })');
    expect(lire("section-historique-objet.tsx")).toContain("phraseOperation(l.operation)");
    expect(lire("informations-planche.tsx")).toContain("phraseOperation(e.description)");
  });

  it("le nom enregistré ne change pas ; un nom inconnu s'affiche comme avant", () => {
    expect(operationEnregistree(nomOperation("planche.toiture.modifier"), "en")).toBe("Modifier une toiture");
    expect(phraseOperation("Mon extension : Voûte", "fr")).toBe("Mon extension : Voûte");
    expect(phraseOperation("Some operation already saved in English", "en")).toBe("Some operation already saved in English");
    expect(phraseOperation("", "fr")).toBe("");
  });
});
