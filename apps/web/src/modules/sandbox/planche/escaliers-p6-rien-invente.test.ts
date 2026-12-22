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
  const fin = panneau.indexOf("  var synchroniserRegulateurs =");
  expect(debut).toBeGreaterThan(0);
  const champs: Record<string, { name: string; value: string; tagName: string; options?: { value: string; disabled: boolean }[] }> = {};
  for (const [id, tag] of [["hauteur", "INPUT"], ["nombre", "INPUT"], ["giron", "INPUT"], ["largeur", "INPUT"], ["epaisseurMarche", "INPUT"], ["hauteurCible", "INPUT"], ["materiau", "SELECT"], ["exposition", "SELECT"], ["usage", "SELECT"], ["fonction", "SELECT"], ["implantationAngle", "INPUT"], ["modeHauteur", "INPUT"]] as const) {
    champs[id] = { name: id, value: "", tagName: tag, ...(tag === "SELECT" ? { options: ["", "beton", "bois", "interieur", "exterieur-abrite", "enseignement", "principal"].map((value) => ({ value, disabled: false })) } : {}) };
  }
  const contexte = {
    el: (id: string) => (id === "formulaire" ? { elements: Object.values(champs) } : champs[id.replace(/^champ-/, "")] ?? null),
    numeroSimulation: (v: unknown) => Number(String(v).replace(",", ".")),
    lireValeurs: () => Object.fromEntries(Object.values(champs).map((c) => [c.name, c.value])),
  };
  runInNewContext(`${panneau.slice(debut, fin)}\nthis.appliquerExemple = appliquerExemple; this.valeursPose = typeof valeursPose === "function" ? valeursPose : lireValeurs; this.touches = typeof exemplesNonTouches === "object" ? exemplesNonTouches : {}; this.relireProvenance = relireProvenance; this.dimensionsExemplePose = dimensionsExemplePose; this.recalculerNombre = recalculerNombre; this.saisir = function (id) { if (typeof saisis === "object") saisis[id] = true; delete exemplesNonTouches[id]; };`, contexte);
  return { champs, ...(contexte as unknown as { appliquerExemple(): void; valeursPose(): Record<string, string>; touches: Record<string, boolean>; relireProvenance(e: unknown): void; dimensionsExemplePose(v: Record<string, string>): string[]; recalculerNombre(): void; saisir(id: string): void }) };
}

describe("Escaliers P6 — témoins", () => {
  it("1. l'exemple sert l'aperçu ; à la pose, matière, exposition, usage, fonction et orientation non retouchées sont vides", () => {
    const f = formulaire();
    f.appliquerExemple();
    expect(f.champs["materiau"]!.value).toBe("beton");
    const pose = f.valeursPose();
    // Revue de A sur #890 (P6) : les dimensions de l'exemple ne partent pas non plus à la pose.
    expect(pose).toMatchObject({ materiau: "", exposition: "", usage: "", fonction: "", implantationAngle: "", nombre: "", giron: "", largeur: "", epaisseurMarche: "", hauteurCible: "" });
    expect(f.champs["nombre"]!.value).toBe("32");
    // Une dimension saisie est une saisie : elle part à la pose.
    f.champs["giron"]!.value = "0,27";
    delete f.touches["giron"];
    expect(f.valeursPose()).toMatchObject({ giron: "0,27", nombre: "", largeur: "" });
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

  it("1 quinquies. une saisie faite avant la première relecture de la provenance n'est pas remarquée comme exemple", () => {
    // Recette escaliers V2 sous charge (#896) : l'état qui porte la provenance arrive après la saisie de 16 contremarches ;
    // la relecture remarquait « nombre » comme exemple et la pose partait sans contremarches.
    const f = formulaire();
    f.champs["nombre"]!.value = "16";
    f.saisir("nombre");
    f.champs["hauteur"]!.value = "2,85";
    f.relireProvenance({ onglet: "generer", exemples: ["nombre", "giron", "largeur", "hauteur"] });
    expect(f.valeursPose()).toMatchObject({ nombre: "16", hauteur: "2,85" });
    expect(f.touches).toEqual({ giron: true, largeur: true, hauteur: true });
    // Les champs, le curseur et la liste notent la saisie au même endroit que le retrait de la marque.
    expect(panneau.match(/saisis\[c\.id\] = true;/g)).toHaveLength(2);
  });

  it("1 ter. réouverture : les marques des dimensions de l'exemple sont relues, nombre, giron, largeur et épaisseur restent vides à la pose", () => {
    const f = formulaire();
    for (const [id, v] of [["nombre", "32"], ["giron", "0.28625"], ["largeur", "1.50"], ["epaisseurMarche", "0.04"]] as const) f.champs[id]!.value = v;
    f.relireProvenance({ onglet: "generer", exemples: ["nombre", "giron", "largeur", "epaisseurMarche"] });
    expect(f.valeursPose()).toMatchObject({ nombre: "", giron: "", largeur: "", epaisseurMarche: "" });
    // Curseurs et calcul par hauteur cible : un réglage adopte explicitement ce qu'il écrit.
    expect(panneau).toContain('if(s[0]==="largeur")delete exemplesNonTouches.largeur;else{delete exemplesNonTouches.giron;if(s[0]==="nombre")delete exemplesNonTouches.nombre;}');
    expect(panneau).toContain("if(exemplesNonTouches.hauteurCible||exemplesNonTouches.hauteur)exemplesNonTouches.nombre=true;else delete exemplesNonTouches.nombre;");
  });

  it("1 quater. contre-revue de A : « Poser un droit » refuse largeur, nombre et giron venus de l'exemple, et le nombre déduit d'une hauteur cible d'exemple", () => {
    const f = formulaire();
    f.appliquerExemple();
    expect(f.dimensionsExemplePose({ modeHauteur: "fixe" }).sort()).toEqual(["giron", "largeur", "nombre"]);
    for (const id of ["largeur", "giron"]) delete f.touches[id];
    expect(f.dimensionsExemplePose({ modeHauteur: "fixe" })).toEqual(["nombre"]);
    delete f.touches["nombre"];
    expect(f.dimensionsExemplePose({ modeHauteur: "fixe" })).toEqual([]);
    // Hauteur cible : un nombre saisi puis recalculé depuis une hauteur cible d'exemple reste une valeur d'exemple.
    expect(f.dimensionsExemplePose({ modeHauteur: "cible" })).toEqual(["hauteurCible", "hauteur"]);
    delete f.touches["hauteurCible"];
    expect(f.dimensionsExemplePose({ modeHauteur: "cible" })).toEqual(["hauteur"]);
    delete f.touches["hauteur"];
    expect(f.dimensionsExemplePose({ modeHauteur: "cible" })).toEqual([]);
    // La pose s'arrête avant tout calcul ni appel à l'hôte.
    const pose = panneau.slice(panneau.indexOf("var poserDroitCourant"), panneau.indexOf('fadi.action("poser-droit-natif"'));
    expect(pose.indexOf("if (dimensionsExemplePose(valeurs).length)")).toBeGreaterThan(0);
    expect(pose.indexOf("if (dimensionsExemplePose(valeurs).length)")).toBeLessThan(pose.indexOf('fadi.action("etat"'));
  });

  it("1 quinquies. 3e lecture de A : une hauteur cible saisie sur la hauteur à franchir d'exemple ne dérive aucun nombre posé", () => {
    const f = formulaire();
    f.appliquerExemple();
    for (const id of ["largeur", "giron"]) delete f.touches[id];
    // Scénario de A : largeur et giron saisis, mode hauteur cible, hauteur de marche 0,20 m ; hauteur à franchir d'exemple 5,50 m.
    f.champs.modeHauteur!.value = "cible";
    f.champs.hauteurCible!.value = "0.20";
    delete f.touches["hauteurCible"];
    f.recalculerNombre();
    expect(f.champs.nombre!.value).toBe("28");
    expect(f.touches["nombre"]).toBe(true);
    expect(f.dimensionsExemplePose({ modeHauteur: "cible" })).toEqual(["nombre"]);
    // Un nombre saisi avant le passage en hauteur cible est écrasé depuis l'exemple : il redevient une valeur d'exemple.
    delete f.touches["nombre"];
    f.recalculerNombre();
    expect(f.dimensionsExemplePose({ modeHauteur: "cible" })).toEqual(["nombre"]);
    // Hauteur à franchir saisie : le nombre déduit est une saisie.
    delete f.touches["hauteur"];
    f.recalculerNombre();
    expect(f.dimensionsExemplePose({ modeHauteur: "cible" })).toEqual([]);
    // Réouverture : la provenance de la hauteur d'exemple est relue avec les déclarations.
    const g = formulaire();
    g.relireProvenance({ exemples: ["hauteur", "nombre"] });
    expect(g.touches["hauteur"]).toBe(true);
    // Le curseur de hauteur est une adoption explicite.
    expect(panneau).toContain('if(s[0]==="hauteur"){H.value=String(v);delete exemplesNonTouches.hauteur;}');
  });

  it("2. la notice IFC dit ce qui existe : volées écrites à l'export général, d'un seul tenant si la décomposition est refusée", () => {
    for (const [m, ancien, attendus, decomposes] of [
      [CATALOGUE.fr, "n'exporte que son JSON", ["non vérifiée", "d'un seul tenant", "{nombre}"], ["volées, paliers et supports", "{escaliers}", "{nombre}"]],
      [CATALOGUE.en, "only exports its JSON", ["not verified", "single piece", "{nombre}"], ["flights, landings and declared supports", "{escaliers}", "{nombre}"]],
    ] as const) {
      const texte = (m as Record<string, string>)["planche.ifc.escaliers.decomposables"]!;
      expect(texte).not.toContain(ancien);
      for (const a of attendus) expect(texte).toContain(a);
      for (const a of decomposes) expect((m as Record<string, string>)["planche.ifc.escaliers.decomposes"]).toContain(a);
    }
  });

  it("3. le geste Percer passe par la préparation et l'application transactionnelles LOD-1 (revue de A sur #890)", () => {
    const geste = planche.slice(planche.indexOf("percerTremieNativement:"), planche.indexOf("enregistrerFichierConfirme:"));
    expect(geste).toContain("previsualiserTremiesEscalier(m, { occurrence: c.occurrence, cibles: [{ dalle: d.id, action: \"percer\", trace: \"declare\", contour: valid.contour }] }, plans)");
    expect(geste).toContain("appliquerTremiesEscalier(m, apercu.apercu, true, plans)");
    expect(geste).not.toContain("percerTremieLiee(");
    expect(geste).not.toContain("modifierDalle(");
  });
});
