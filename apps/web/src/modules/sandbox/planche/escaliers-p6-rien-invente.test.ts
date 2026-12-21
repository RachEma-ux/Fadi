// PR escaliers (#886 + lots P) : rien d'inventé à la pose, notice IFC exacte, trémie du geste Percer liée à son escalier.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { CATALOGUE } from "../messages";

const panneau = readFileSync(new URL("../../../../extensions/escaliers/pages/panneau.js", import.meta.url), "utf8");
const planche = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");

/** Exécute l'exemple et la lecture de pose du panneau sur un formulaire simulé (aucun DOM). */
function formulaire() {
  const debut = panneau.indexOf("  var exempleSimulation =");
  const fin = panneau.indexOf("  var exempleInitialise = false;");
  expect(debut).toBeGreaterThan(0);
  const champs: Record<string, { name: string; value: string; tagName: string; options?: { value: string; disabled: boolean }[] }> = {};
  for (const [id, tag] of [["hauteur", "INPUT"], ["nombre", "INPUT"], ["giron", "INPUT"], ["largeur", "INPUT"], ["materiau", "SELECT"], ["exposition", "SELECT"], ["usage", "SELECT"], ["fonction", "SELECT"], ["implantationAngle", "INPUT"]] as const) {
    champs[id] = { name: id, value: "", tagName: tag, ...(tag === "SELECT" ? { options: ["", "beton", "bois", "interieur", "exterieur-abrite", "enseignement", "principal"].map((value) => ({ value, disabled: false })) } : {}) };
  }
  const contexte = {
    el: (id: string) => (id === "formulaire" ? { elements: Object.values(champs) } : champs[id.replace(/^champ-/, "")] ?? null),
    lireValeurs: () => Object.fromEntries(Object.values(champs).map((c) => [c.name, c.value])),
  };
  runInNewContext(`${panneau.slice(debut, fin)}\nthis.appliquerExemple = appliquerExemple; this.valeursPose = typeof valeursPose === "function" ? valeursPose : lireValeurs; this.touches = typeof exemplesNonTouches === "object" ? exemplesNonTouches : {}; this.relireProvenance = relireProvenance;`, contexte);
  return { champs, ...(contexte as unknown as { appliquerExemple(): void; valeursPose(): Record<string, string>; touches: Record<string, boolean>; relireProvenance(e: unknown): void }) };
}

describe("Escaliers P6 — témoins", () => {
  it("1. l'exemple sert l'aperçu ; à la pose, matière, exposition, usage, fonction et orientation non retouchées sont vides", () => {
    const f = formulaire();
    f.appliquerExemple();
    expect(f.champs["materiau"]!.value).toBe("beton");
    const pose = f.valeursPose();
    expect(pose).toMatchObject({ materiau: "", exposition: "", usage: "", fonction: "", implantationAngle: "", hauteur: "5.50", largeur: "1.50" });
    // Une matière choisie par l'utilisateur est une saisie : elle part à la pose.
    f.champs["materiau"]!.value = "bois";
    delete f.touches["materiau"];
    expect(f.valeursPose()).toMatchObject({ materiau: "bois", exposition: "" });
    // Toutes les poses lisent la saisie de pose ; seul l'aperçu (mode simulation) lit l'exemple.
    expect(panneau).toContain("conception:valeursPose()");
    expect(panneau).toContain('fadi.action("poser-forme-escalier-native", {conception: donnees})');
    expect(panneau).toContain("var donnees = valeursPose();");
    expect(panneau).toContain('fadi.action("poser-etude-native", { type: typeCourant, conception: valeursPose() })');
    expect(panneau.match(/delete exemplesNonTouches\[c\.id\];/g)).toHaveLength(2);
  });

  it("1 bis. réouverture de la carte (Worker gardé) : la provenance relue, béton et intérieur ne partent pas à la pose", () => {
    // Nouveau document : les champs reviennent du Worker remplis (aucun exemple appliqué ici), avec la provenance gardée.
    const f = formulaire();
    Object.assign(f.champs["hauteur"]!, { value: "5.50" });
    Object.assign(f.champs["materiau"]!, { value: "beton" });
    Object.assign(f.champs["exposition"]!, { value: "interieur" });
    f.champs["implantationAngle"]!.value = "0";
    f.relireProvenance({ onglet: "generer", exemples: ["materiau", "exposition", "inconnu"] });
    expect(f.valeursPose()).toMatchObject({ materiau: "", exposition: "", implantationAngle: "0", hauteur: "5.50" });
    expect(f.touches).toEqual({ materiau: true, exposition: true });
    // Relue une fois par document : un état plus ancien ne remet pas la marque d'un champ retouché depuis.
    delete f.touches["materiau"];
    f.champs["materiau"]!.value = "bois";
    f.relireProvenance({ onglet: "generer", exemples: ["materiau", "exposition"] });
    expect(f.valeursPose()).toMatchObject({ materiau: "bois", exposition: "" });
    // Le panneau confie la provenance au Worker à chaque appel et la relit à l'affichage d'un état.
    expect(panneau).toContain("if (provenanceRelue) d.exemples = Object.keys(exemplesNonTouches);");
    expect(panneau).toContain("relireProvenance(e);");
  });

  it("2. la notice IFC dit ce qui existe : IfcStair unique pour le droit, JSON seul pour la carte V2", () => {
    for (const [m, ancien, attendus] of [
      [CATALOGUE.fr, "export de l'escalier dans sa carte", ["IfcStair unique", "JSON", "{nombre}"]],
      [CATALOGUE.en, "stair export in its card", ["single IfcStair", "JSON", "{nombre}"]],
    ] as const) {
      const texte = (m as Record<string, string>)["planche.ifc.escaliers.decomposables"]!;
      expect(texte).not.toContain(ancien);
      for (const a of attendus) expect(texte).toContain(a);
    }
  });

  it("3. le geste Percer lie la trémie à l'escalier (plus de modifierDalle sans lien)", () => {
    const geste = planche.slice(planche.indexOf("percerTremieNativement:"), planche.indexOf("enregistrerFichierConfirme:"));
    expect(geste).toContain("percerTremieLiee(m, d.id, valid.contour, c.occurrence)");
    expect(geste).not.toContain("modifierDalle(");
  });
});
