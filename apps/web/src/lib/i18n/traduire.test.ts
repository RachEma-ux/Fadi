import { describe, expect, it } from "vitest";
import { Traducteur } from "./traduire";
import dico from "./en.json";

import { machineParId, modeleVide } from "@parcours/sandbox-planche-model";

it("traduit toutes les variantes réelles de la note de l’outil Panneau", () => {
  const t = new Traducteur(dico);
  const ctx = { modele: modeleVide(), selection: [], separateurDecimal: "," as const };
  const panneau = machineParId("panneau")!;
  for (const epaisseur of [null, 0.0205]) {
    for (const inverse of [false, true]) {
      for (const retrait of [0, 0.005]) {
        const note = panneau.vue({ ...panneau.initial(), epaisseur, inverse, retrait }, ctx).note;
        const expected = `Thickness: ${epaisseur === null ? "type a value" : "20.5 mm"}${inverse ? " (flipped side)" : ""}${retrait ? " · inset 5 mm" : ""}.`;
        expect(t.traduire(note!)).toBe(expected);
      }
    }
  }
});

it("traduit une consigne de plusieurs phrases, toutes ou aucune", () => {
  const t = new Traducteur(dico);
  const debut = "Cliquez le début de la pièce.";
  expect(t.traduire(`${debut} Choisissez d'abord une section dans le panneau Profilés : ligne de catalogue, dimensions saisies ou face.`))
    .toBe("Click the start of the member. First choose a section in the Profiles panel: catalogue row, entered dimensions or face.");
  expect(t.traduire(`${debut} Section : Rectangle 100 × 200.`)).toBe("Click the start of the member. Section : Rectangle 100 × 200.");
  expect(t.traduire(`${debut} Phrase inconnue du dictionnaire.`)).toBe(`${debut} Phrase inconnue du dictionnaire.`);
});

describe("traduction de l'interface (D-163)", () => {
  const t = new Traducteur({
    Annuler: "Undo",
    "Étape {0} · {1}": "Step {0} · {1}",
    "{0} objet(s) sélectionné(s).": "{0} object(s) selected.",
    "Mur {0} m": "Wall {0} m",
    "{0} ({1})": "{0} ({1})",
    Mur: "Wall",
    "Rotation {0} puis {0}": "Rotation {0} then {0}",
  });

  it("exact, espaces de bord conservés, inconnu inchangé", () => {
    expect(t.traduire("Annuler")).toBe("Undo");
    expect(t.traduire("  Annuler ")).toBe("  Undo ");
    expect(t.traduire("Bonjour")).toBe("Bonjour");
    expect(t.traduire("")).toBe("");
    expect(t.traduire("→")).toBe("→");
  });

  it("motifs : valeurs reportées, traduites si connues, décimales au point", () => {
    expect(t.traduire("12 objet(s) sélectionné(s).")).toBe("12 object(s) selected.");
    expect(t.traduire("Mur 4,50 m")).toBe("Wall 4.50 m");
    expect(t.traduire("Étape 07 · Mur")).toBe("Step 07 · Wall");
    expect(t.traduire("Rotation 3 puis 3")).toBe("Rotation 3 then 3");
    // Un motif fait seulement de valeurs et de ponctuation n'est jamais appliqué.
    expect(t.traduire("Cuisine (12)")).toBe("Cuisine (12)");
  });

  it("milliers : le format suit la langue (« 1 000 » en français, « 1,000 » en anglais), codes jamais regroupés", () => {
    expect(t.traduire("Aucun texte connu 1\u202f000 et 12\u00a0345,5")).toBe("Aucun texte connu 1,000 et 12,345.5");
    expect(t.traduire("Valeur 1\u202f234\u202f567")).toBe("Valeur 1,234,567");
    expect(t.traduire("Parcelle B265 268")).toBe("Parcelle B265 268");
    expect(t.traduire("Année 2026 · lot 12")).toBe("Année 2026 · lot 12");
    // Valeur déjà traduite dans un motif composé (résumé du jeu « Mixte ») : jamais repassée, « 1,000 » reste « 1,000 ».
    expect(t.traduire("1 couche prête · 1 refusée · 1 non évaluée · Carré de 1\u202f000 m centré sur la vue")).not.toContain("1.000");
    expect(t.traduire("Carré de 1\u202f000 m centré sur la vue · 1 couche prête · 1 refusée · 1 non évaluée")).not.toContain("1.000");
  });

  it("relecture T12, P3-1 : l'espace ordinaire ne groupe jamais (données, téléphones, profilés)", () => {
    expect(t.traduire("Tél. 022 123 456")).toBe("Tél. 022 123 456");
    expect(t.traduire("HEA 200 300")).toBe("HEA 200 300");
    expect(t.traduire("rue 5 100 Casablanca")).toBe("rue 5 100 Casablanca");
    expect(t.traduire("Valeur 1 234 567")).toBe("Valeur 1 234 567");
    // Écrit par NOMBRES (fr-FR : espace fine), le nombre passe à l'anglaise.
    expect(t.traduire(`Valeur ${(1234567).toLocaleString("fr-FR")}`)).toBe("Valeur 1,234,567");
  });

  it("relecture T12, P3-2 : un morceau inconnu à côté d'un morceau traduit passe ses nombres à l'anglaise", () => {
    const d = new Traducteur({ "Voirie": "Roads", "Mur": "Wall" });
    expect(d.traduire("Bâti · 12,5 m² · Voirie")).toBe("Bâti · 12.5 m² · Roads");
    expect(d.traduire("Mur · 1\u202f000")).toBe("Wall · 1,000");
  });

  it("pile des extensions, P2-1 : aucune mémoire des sorties, un texte français est traduit quel que soit l'ordre d'affichage", () => {
    const d = new Traducteur(dico as Record<string, string>);
    const couples: readonly (readonly [string, string, string])[] = [
      ["Emplacement", "Location", "Rental"], ["Coulage", "Pour", "For"], ["Clôturer", "Close", "Closed"],
      ["Panoramique", "Pan", "Roof plane"], ["Fichiers", "Files", "Lines"], ["Importer IFC", "Import IFC", "IFC import"],
    ];
    for (const [fr, sortie, ensuite] of couples) {
      expect(d.traduire(fr)).toBe(sortie);
      // Le même texte, cette fois français : sa propre traduction, jamais la sortie précédente gardée telle quelle.
      expect(d.traduire(sortie)).toBe(ensuite);
    }
    // Nombres à milliers : « 12 345 m » donne « 12,345 m » ; la longueur française « 12,345 m » donne ensuite « 12.345 m ».
    expect(t.traduire("Longueur 12\u202f345 m")).toBe("Longueur 12,345 m");
    expect(t.traduire("Longueur 12,345 m")).toBe("Longueur 12.345 m");
    expect(t.traduire("Valeur 1\u202f000")).toBe("Valeur 1,000");
    expect(t.traduire("Valeur 1,000")).toBe("Valeur 1.000");
  });

  it("nombres décimaux d'un texte inconnu passés au point", () => {
    expect(t.traduire("x 4,81 · y 7,46 m")).toBe("x 4.81 · y 7.46 m");
  });

  it("consignes dynamiques de la Révolution (Suivez-moi) traduites en entier", () => {
    const d = new Traducteur(dico as Record<string, string>);
    expect(d.traduire("Révolution : cliquez sur le profil à tourner autour de l'axe (360°, 48 segments par tour).")).toBe(
      "Revolution: click the profile to revolve around the axis (360°, 48 segments per turn).",
    );
    expect(d.traduire("Révolution : cliquez sur le profil à tourner autour de l'axe (90°, 48 segments par tour) — 12 segments, écart de facettage ≈ 4,282 mm.")).toBe(
      "Revolution: click the profile to revolve around the axis (90°, 48 segments per turn) — 12 segments, faceting deviation ≈ 4.282 mm.",
    );
    expect(d.traduire("Révolution : cliquez sur le profil à tourner autour de l'axe (5°, 48 segments par tour) — 1 segment, écart de facettage ≈ 0,1 mm.")).toBe(
      "Revolution: click the profile to revolve around the axis (5°, 48 segments per turn) — 1 segment, faceting deviation ≈ 0.1 mm.",
    );
  });

  it("le dictionnaire livré couvre l'interface courante et garde les paramètres", () => {
    const d = dico as Record<string, string>;
    expect(Object.keys(d).length).toBeGreaterThan(5000);
    for (const [fr, en] of Object.entries(d)) {
      // L'anglais n'invente aucun paramètre (il peut omettre un accord de pluriel français).
      const pf = new Set(fr.match(/\{\d+\}/g) ?? []);
      for (const p of en.match(/\{\d+\}/g) ?? []) expect(pf.has(p), `${fr} → ${en}`).toBe(true);
    }
    const tr = new Traducteur(d);
    expect(tr.traduire("Enregistré · r12")).toBe("Saved · r12");
    expect(tr.traduire("Mes projets")).toBe("My projects");
    expect(tr.traduire("Non évalué")).toBe("Not evaluated");
  });
});

describe("traduction : garde-fous et textes composés (D-163)", () => {
  const t = new Traducteur({ "Escalier {0}": "Staircase {0}", "{0} sur {1}": "{0} on {1}", Mur: "Wall", Terminée: "Completed", "Parcelle / Site existant": "Plot / Existing site", "Cliquez pour poser.": "Click to place." });
  it("un motif court ne réécrit pas une donnée", () => {
    expect(t.traduire("Escalier B et mezzanine")).toBe("Escalier B et mezzanine");
    expect(t.traduire("Escalier 3")).toBe("Staircase 3");
    expect(t.traduire("Cliquez sur un mur pour y poser la porte")).toBe("Cliquez sur un mur pour y poser la porte");
  });
  it("texte composé traduit morceau par morceau, raccourci entre parenthèses conservé", () => {
    expect(t.traduire("01 · Parcelle / Site existant · Terminée")).toBe("01 · Plot / Existing site · Completed");
    expect(t.traduire("Mur (M) — Cliquez pour poser.")).toBe("Wall (M) — Click to place.");
  });
});

it("à indice égal, le motif le plus complet l'emporte, quel que soit l'ordre du dictionnaire", () => {
  const t = new Traducteur({
    "Ratio spatial enregistré, résultat révision {0}": "Saved spatial ratio, result revision {0}",
    "Ratio spatial enregistré, résultat révision {0}, zone révision {1}": "Saved spatial ratio, result revision {0}, zone revision {1}",
  });
  expect(t.traduire("Ratio spatial enregistré, résultat révision 1, zone révision 2")).toBe("Saved spatial ratio, result revision 1, zone revision 2");
  expect(t.traduire("Ratio spatial enregistré, résultat révision 1")).toBe("Saved spatial ratio, result revision 1");
  const reel = new Traducteur(dico);
  expect(reel.traduire("Ratio spatial enregistré, résultat révision 1, zone révision 2, enregistré le 21.12.2026")).toBe(
    "Saved spatial ratio, result revision 1, zone revision 2, saved on 21.12.2026",
  );
});

describe("traducteur sûr : un nombre déjà à l'anglaise n'est jamais converti une seconde fois", () => {
  const t = new Traducteur({ "Surface de plancher mesurée {0}": "Measured floor area {0}" });
  it("forme anglaise certaine laissée telle quelle", () => {
    expect(t.traduire("1,000.0 m²")).toBe("1,000.0 m²");
    expect(t.traduire("1,234,567 triangles")).toBe("1,234,567 triangles");
    expect(t.traduire("Surface de plancher mesurée 12,345.67 m²")).toBe("Measured floor area 12,345.67 m²");
  });
  it("nombre français toujours converti", () => {
    expect(t.traduire("2,5 m")).toBe("2.5 m");
    expect(t.traduire("Surface de plancher mesurée 1\u202f000,0 m²")).toBe("Measured floor area 1,000.0 m²");
    expect(t.traduire("12\u202f345 triangles")).toBe("12,345 triangles");
  });
  it("forme ambiguë « 1,234 » lue comme français : aucun affichage ne doit l'écrire à l'anglaise", () => {
    expect(t.traduire("1,234 m")).toBe("1.234 m");
  });
});
