import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGUE, t, type CleMessage } from "../messages";
import { afficherOperation, convertirCatalogue, operationEnregistree } from "./operations-langue";

/** Clés du catalogue écrites en clair dans le nom passé à `operer(…)` ou à `enregistrer(…)` des fichiers de la Planche. */
function clesOperations(): Set<CleMessage> {
  const dossier = new URL("./", import.meta.url);
  const cles = new Set<CleMessage>();
  for (const f of readdirSync(dossier).filter((x) => /\.tsx?$/.test(x) && !x.includes(".test."))) {
    const s = readFileSync(new URL(f, dossier), "utf8");
    for (const m of s.matchAll(/\b(operer|enregistrer|enregistrerZero)\(/g)) {
      // Argument du nom : le premier de `operer`, le troisième d'`enregistrer`.
      const rang = m[1] === "operer" ? 0 : 2;
      let prof = 0, arg = 0, debut = m.index + m[0].length, texte = "";
      for (let i = debut; i < s.length; i++) {
        const c = s[i]!;
        if ("([{".includes(c)) prof++;
        else if (")]}".includes(c)) { if (prof === 0) { if (arg === rang) texte = s.slice(debut, i); break; } prof--; }
        else if (c === "," && prof === 0) { if (arg === rang) { texte = s.slice(debut, i); break; } arg++; debut = i + 1; }
      }
      for (const k of texte.matchAll(/["'`](planche\.[\w.-]+)["'`]/g)) if (k[1]! in CATALOGUE.fr) cles.add(k[1] as CleMessage);
    }
  }
  return cles;
}

const avecParams = (cle: CleMessage, langue: "fr" | "en") => {
  const params: Record<string, string> = {};
  for (const p of CATALOGUE.fr[cle].matchAll(/\{(\w+)\}/g)) params[p[1]!] = `«\u00a0Valeur ${p[1]}\u00a0» 12,5`;
  return t(cle, params, langue);
};

describe("noms d'opération : enregistrés en français, affichés dans la langue de l'écran", () => {
  it("chaque nom passé à operer / enregistrer, produit en anglais, s'enregistre en français et se réaffiche à l'identique", () => {
    const cles = clesOperations();
    expect(cles.size).toBeGreaterThan(150);
    // Un même texte français pour deux clés (« Grouper ») prend l'anglais de la première : variante admise, comptée.
    const parFr = new Map<string, number>();
    for (const v of Object.values(CATALOGUE.fr)) parFr.set(v, (parFr.get(v) ?? 0) + 1);
    const fautes: string[] = [];
    let variantes = 0;
    for (const cle of cles) {
      if ((parFr.get(CATALOGUE.fr[cle]) ?? 0) > 1 && CATALOGUE.en[cle] !== afficherOperation(CATALOGUE.fr[cle], "en")) { variantes++; continue; }
      const en = avecParams(cle, "en");
      const fr = operationEnregistree(en, "en");
      if (convertirCatalogue(fr, "fr", "fr") === null) fautes.push(`${cle} : pas enregistré en français (${fr})`);
      else if (afficherOperation(fr, "en") !== en) fautes.push(`${cle} : réaffiché « ${afficherOperation(fr, "en")} » au lieu de « ${en} »`);
    }
    expect(fautes).toEqual([]);
    expect(variantes).toBeLessThanOrEqual(6);
  });
  it("exemples : paramètres et libellé imbriqué", () => {
    expect(operationEnregistree(t("planche.scene.rappel", { nom: "Façade" }, "en"), "en")).toBe(t("planche.scene.rappel", { nom: "Façade" }, "fr"));
    expect(afficherOperation(t("planche.scene.rappel", { nom: "Façade" }, "fr"), "en")).toBe(t("planche.scene.rappel", { nom: "Façade" }, "en"));
    expect(operationEnregistree(t("planche.sb.import.operation", { format: "IFC" }, "en"), "en")).toBe(t("planche.sb.import.operation", { format: "IFC" }, "fr"));
  });
  it("en français, rien ne change ; un nom hors du catalogue (modèle, outil, ancien historique en anglais) est gardé tel quel", () => {
    expect(operationEnregistree("Move", "fr")).toBe("Move");
    expect(operationEnregistree("Pousser/tirer", "en")).toBe("Pousser/tirer");
    expect(afficherOperation("Déplacer", "fr")).toBe("Déplacer");
    expect(afficherOperation("Some operation already saved in English", "en")).toBe("Some operation already saved in English");
  });
});
