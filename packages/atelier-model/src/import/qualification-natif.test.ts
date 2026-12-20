import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verifierModele } from "../archive.js";
import { quantites } from "../quantites.js";
import { genererTableau } from "../documents/tableaux.js";
import { exporterIfc, guidIfc } from "../echanges/ifc.js";
import { convertirExempleP118 } from "../studio/exemples/p118.js";
import { lireStep } from "../studio/import-ifc/step.js";
import { importerModeleNatif, type JeuNatif } from "./natif.js";
import { importerModeleNatifQualifie } from "./qualification-natif.js";

const FIXTURE = new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url);
const chargerP118 = (): JeuNatif => JSON.parse(readFileSync(FIXTURE, "utf8")) as JeuNatif;
const options = { projet: { id: "qualification-locale", nom: "Qualification locale", code: "Q01" },
  revision: 1, horodatage: "2026-12-20T00:00:00Z" };

function synthetique(elevation?: number): JeuNatif {
  return { nativeId: "source-test", domains: {
    levels: [{ id: "niveau-test", name: "Libellé indépendant", elevation }],
    floorDesign: { levels: { "niveau-test": { id: "niveau-test", name: "Autre libellé", elevation: 0 } } },
  } };
}

describe("Q01 · point d’entrée de qualification des niveaux natifs", () => {
  it("apparie six niveaux explicites, relit l’archive et leurs placements IFC, sans assimiler les six documents Studio", () => {
    const jeu = chargerP118();
    const avant = JSON.stringify(jeu);
    const qualifie = importerModeleNatifQualifie(jeu);
    expect(qualifie.niveaux).toEqual({ source: 6, plans: 6, apparies: 6, motifs: {},
      studio: "documents-par-niveau-source", planche: "NE", acceptationP118: "NE" });
    expect(qualifie.etat).toBe("importe");
    if (qualifie.etat !== "importe") return;
    expect(JSON.stringify(jeu) === avant).toBe(true);
    const modele = qualifie.import.modele;
    expect(JSON.stringify(modele) === JSON.stringify(importerModeleNatif(jeu).modele)).toBe(true);
    const relu = verifierModele(JSON.parse(JSON.stringify(modele)));
    expect(relu.ok).toBe(true);
    if (!relu.ok) return;
    expect(JSON.stringify(relu.modele.niveaux) === JSON.stringify(modele.niveaux)).toBe(true);

    const studio = convertirExempleP118(jeu.domains);
    expect(studio.niveaux.length).toBe(6);
    expect(studio.niveaux.every((n) => modele.niveaux[n.niveauId]?.elevation === n.elevation)).toBe(true);
    expect(new Set(studio.niveaux.map((n) => n.niveauId)).size).toBe(6);

    const { entites } = lireStep(exporterIfc(relu.modele, options).contenu);
    const etages = [...entites.values()].filter((e) => e.type === "IFCBUILDINGSTOREY");
    expect(etages.length).toBe(6);
    const parent = [...entites.values()].filter((e) => e.type === "IFCBUILDING");
    expect(parent.length).toBe(1);
    const enfants = [...entites.values()].filter((e) => e.type === "IFCRELAGGREGATES"
      && e.attrs[4]?.t === "ref" && e.attrs[4].n === parent[0]?.n);
    expect(enfants.length).toBe(1);
    const liens = enfants[0]?.attrs[5];
    expect(liens?.t === "list" && liens.v.length === 6).toBe(true);
    for (const n of Object.values(modele.niveaux)) {
      const guid = guidIfc(`${options.projet.id}|niveau|${n.id}`);
      const e = etages.find((x) => x.attrs[0]?.t === "str" && x.attrs[0].v === guid);
      expect(!!e).toBe(true);
      expect(liens?.t === "list" && liens.v.some((l) => l.t === "ref" && l.n === e?.n)).toBe(true);
      const elevation = e?.attrs[9];
      expect(elevation?.t === "num" && Math.abs(elevation.v - n.elevation) < 1e-8).toBe(true);
      const p = e?.attrs[5];
      const placement = p?.t === "ref" ? entites.get(p.n) : undefined;
      const relatif = placement?.attrs[1];
      const position = relatif?.t === "ref" ? entites.get(relatif.n)?.attrs[0] : undefined;
      const triplet = position?.t === "ref" ? entites.get(position.n)?.attrs[0] : undefined;
      const z = triplet?.t === "list" ? triplet.v[2] : undefined;
      expect(placement?.type === "IFCLOCALPLACEMENT" && z?.t === "num" && Math.abs(z.v - n.elevation) < 1e-8).toBe(true);
    }
  });

  it("refuse le zéro de repli au point d’entrée qualifié, sans changer le chemin historique ; accepte le vrai zéro", () => {
    const absent = synthetique();
    expect(importerModeleNatif(absent).modele.niveaux["niveau-test"]?.elevation).toBe(0);
    expect(importerModeleNatifQualifie(absent)).toMatchObject({ etat: "refuse", niveaux: { apparies: 0, motifs: { "altitude-non-declaree": 1 } } });
    expect(importerModeleNatifQualifie(synthetique(0))).toMatchObject({ etat: "importe", niveaux: { apparies: 1 } });
    expect(importerModeleNatifQualifie(synthetique(2))).toMatchObject({ etat: "refuse", niveaux: { motifs: { "altitude-divergente": 1 } } });
  });

  it("refuse un niveau sans équivalent, dupliqué ou d’une autre identité, même au même nom ou à la même altitude", () => {
    const jeu = synthetique(0);
    const niveaux = (jeu.domains.levels as Record<string, unknown>[]);
    niveaux.push({ ...niveaux[0] });
    expect(importerModeleNatifQualifie(jeu)).toMatchObject({ etat: "refuse", niveaux: { motifs: { "identifiant-duplique": 2 } } });
    niveaux.pop();
    niveaux[0]!.id = "autre-cle";
    expect(importerModeleNatifQualifie(jeu)).toMatchObject({ etat: "refuse", niveaux: { motifs: { "niveau-sans-correspondance": 2 } } });
    niveaux[0]!.id = "niveau-test";
    jeu.registry = { id: "autre-source" };
    expect(importerModeleNatifQualifie(jeu)).toMatchObject({ etat: "refuse", niveaux: { motifs: { "source-absente-ou-contradictoire": 1 } } });
  });
});

describe("Q02 · propriétés déclarées des murs, sans promotion par la forme", () => {
  it("rapproche 220 identités sans qualifier les 24 types et alignements absents sur P.118", () => {
    const r = importerModeleNatifQualifie(chargerP118());
    expect(r.etat).toBe("importe");
    if (r.etat !== "importe") return;
    expect(r.murs).toEqual({
      source: 220, identites: 220, axes: 220, epaisseurs: 220, hauteurs: 220, alignements: 196,
      natures: 196, geometries: 196, motifs: { "alignement-NE": 24, "nature-NE": 24 },
    });
  });

  it("retrouve le mur au même niveau et la même épaisseur dans l’IFC ; mesure l’axe hors vide", () => {
    const jeu = synthetique(0);
    const plan = (jeu.domains.floorDesign as { levels: Record<string, Record<string, unknown>> }).levels["niveau-test"]!;
    const mur = { id: "mur-test", kind: "wall", type: "mur", lineRef: "axe", a: [0, 0], b: [5, 0], height: 3, thickness: 0.2 };
    plan["walls"] = [mur];
    const resultat = importerModeleNatifQualifie(jeu);
    expect(resultat).toMatchObject({ etat: "importe", murs: { source: 1, geometries: 1, natures: 1, motifs: {} } });
    if (resultat.etat !== "importe") return;
    const modele = resultat.import.modele;
    const relu = verifierModele(JSON.parse(JSON.stringify(modele)));
    expect(relu.ok).toBe(true);
    if (!relu.ok) return;
    const murs = quantites(relu.modele).niveaux[0]?.murs;
    expect(murs).toMatchObject({ nombre: 1, longueurAxe: 5, surfaceAxeHauteur: 15 });
    const { entites } = lireStep(exporterIfc(relu.modele, options).contenu);
    const m = [...entites.values()].filter((e) => e.type === "IFCWALL");
    expect(m.length).toBe(1);
    const id = m[0]?.attrs[0];
    expect(id?.t === "str" && id.v === guidIfc(`${options.projet.id}|mur-test`)).toBe(true);
    const e = [...entites.values()].find((v) => v.type === "IFCBUILDINGSTOREY");
    const lien = [...entites.values()].find((v) => v.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE");
    const objets = lien?.attrs[4], parent = lien?.attrs[5];
    expect(parent?.t === "ref" && parent.n === e?.n
      && objets?.t === "list" && objets.v.some((v) => v.t === "ref" && v.n === m[0]?.n)).toBe(true);
    const corps = [...entites.values()].find((v) => v.type === "IFCRECTANGLEPROFILEDEF");
    expect(corps?.attrs[3]).toEqual({ t: "num", v: 5 });
    expect(corps?.attrs[4]).toEqual({ t: "num", v: 0.2 });
    const extrusion = [...entites.values()].find((v) => v.type === "IFCEXTRUDEDAREASOLID");
    expect(extrusion?.attrs[3]).toEqual({ t: "num", v: 3 });

    plan["walls"] = [{ ...mur, thickness: undefined }, { ...mur, id: "lookalike", kind: "solid" }];
    const incomplet = importerModeleNatifQualifie(jeu);
    expect(incomplet).toMatchObject({ etat: "importe", murs: { source: 2, identites: 1,
      epaisseurs: 0, geometries: 0, motifs: { "epaisseur-NE": 2, "identite-NE": 1 } } });
    expect(importerModeleNatif(jeu).modele.objets["mur-test"]?.classe).toBe("mur");
  });
});

function jeuAvecBaies(): JeuNatif {
  const jeu = synthetique(0);
  const plan = (jeu.domains.floorDesign as { levels: Record<string, Record<string, unknown>> }).levels["niveau-test"]!;
  plan["walls"] = [{ id: "hote-test", kind: "wall", type: "mur", lineRef: "axe", a: [0, 0], b: [8, 0], height: 3, thickness: 0.2 }];
  plan["doors"] = [{ id: "porte-test", hostWallId: "hote-test", kind: "door", t: 0.25, width: 1, height: 2, sill: 0 }];
  plan["windows"] = [{ id: "fenetre-test", hostWallId: "hote-test", kind: "window", t: 0.75, width: 1.5, height: 1, sill: 1.2 }];
  return jeu;
}

function modifierBaie(jeu: JeuNatif, famille: "doors" | "windows", fn: (q: Record<string, unknown>) => void) {
  const plan = (jeu.domains.floorDesign as { levels: Record<string, Record<string, unknown>> }).levels["niveau-test"]!;
  fn((plan[famille] as Record<string, unknown>[])[0]!);
}

describe("Q03 · qualification des baies et export témoin sans double vide", () => {
  it("compte 84 portes et 126 fenêtres ; l’alignement non attesté des hôtes ne qualifie pas leurs 131 baies", () => {
    const r = importerModeleNatifQualifie(chargerP118());
    expect(r.etat).toBe("importe");
    if (r.etat !== "importe") return;
    expect(r.baies).toEqual({
      source: { portes: 84, fenetres: 126 }, admissibles: { portes: 79, fenetres: 0 },
      motifs: { "hote-geometrie-NE": 131 }, mursAvecNetEvaluable: 72,
    });
    const { entites } = lireStep(exporterIfc(r.modeleTemoinIfc, options).contenu);
    const t = [...entites.values()];
    expect(t.filter((x) => x.type === "IFCDOOR").length).toBe(79);
    expect(t.filter((x) => x.type === "IFCWINDOW").length).toBe(0);
    expect(t.filter((x) => x.type === "IFCRELVOIDSELEMENT").length).toBe(79);
    expect(t.filter((x) => x.type === "IFCRELFILLSELEMENT").length).toBe(79);
    expect(Object.values(r.import.modele.objets).filter((x) => x.classe === "fenetre").length).toBe(126);
  });

  it("après relecture, une porte et une fenêtre ont exactement un hôte, un vide et un remplissage ; net déduit une fois", () => {
    const r = importerModeleNatifQualifie(jeuAvecBaies());
    expect(r).toMatchObject({ etat: "importe", baies: { admissibles: { portes: 1, fenetres: 1 }, motifs: {}, mursAvecNetEvaluable: 1 } });
    if (r.etat !== "importe") return;
    const relu = verifierModele(JSON.parse(JSON.stringify(r.modeleTemoinIfc)));
    expect(relu.ok).toBe(true);
    if (!relu.ok) return;
    const hote = relu.modele.objets["hote-test"];
    const fenetre = relu.modele.objets["fenetre-test"];
    expect(fenetre?.classe === "fenetre" && fenetre.params.allege?.value === 1.2).toBe(true);
    const net = genererTableau(relu.modele, "murs");
    expect(net.lignes[0]?.[net.colonnes.indexOf("Surface nette d'une face")]).toBe(20.5); // 8×3 − 1×2 − 1,5×1
    expect(hote?.niveauId).toBe("niveau-test");

    const { entites } = lireStep(exporterIfc(relu.modele, options).contenu);
    const toutes = [...entites.values()];
    const mur = toutes.find((e) => e.type === "IFCWALL")!;
    const vides = toutes.filter((e) => e.type === "IFCRELVOIDSELEMENT");
    const pleins = toutes.filter((e) => e.type === "IFCRELFILLSELEMENT");
    expect(vides.length).toBe(2);
    expect(pleins.length).toBe(2);
    for (const [id, classe] of [["porte-test", "IFCDOOR"], ["fenetre-test", "IFCWINDOW"]] as const) {
      const gid = guidIfc(`${options.projet.id}|${id}`);
      const produit = toutes.find((x) => x.type === classe && x.attrs[0]?.t === "str" && x.attrs[0].v === gid)!;
      const liens = pleins.filter((l) => l.attrs[5]?.t === "ref" && l.attrs[5].n === produit.n);
      expect(liens.length).toBe(1);
      const vide = liens[0]?.attrs[4];
      const h = vides.filter((l) => vide?.t === "ref" && l.attrs[5]?.t === "ref" && l.attrs[5].n === vide.n);
      expect(h.length).toBe(1);
      expect(h[0]?.attrs[4]).toEqual({ t: "ref", n: mur.n });
    }
  });

  it("refuse hôte absent, ambigu, mauvais niveau et paramètres de repli sans modifier l’historique", () => {
    const scenarios: [string, (q: Record<string, unknown>) => void][] = [
      ["hote-absent", (q) => { delete q["hostWallId"]; }],
      ["hote-absent", (q) => { q["hostWallId"] = "inconnu"; }],
      ["parametres-NE", (q) => { delete q["t"]; }],
      ["parametres-NE", (q) => { delete q["sill"]; }],
      ["baie-hors-mur", (q) => { q["t"] = 0; }],
    ];
    for (const [motif, changer] of scenarios) {
      const jeu = jeuAvecBaies();
      modifierBaie(jeu, "windows", changer);
      const r = importerModeleNatifQualifie(jeu);
      expect(r).toMatchObject({ etat: "importe", baies: { admissibles: { portes: 1, fenetres: 0 }, motifs: { [motif]: 1 }, mursAvecNetEvaluable: 0 } });
      if (r.etat !== "importe") continue;
      expect(r.import.modele.objets["fenetre-test"]?.classe).toBe("fenetre");
      expect(r.modeleTemoinIfc.objets["fenetre-test"]).toBeUndefined();
      const { entites } = lireStep(exporterIfc(r.modeleTemoinIfc, options).contenu);
      expect([...entites.values()].filter((e) => e.type === "IFCRELFILLSELEMENT").length).toBe(1);
    }
    const jeu = jeuAvecBaies();
    const niveaux = jeu.domains.levels as Record<string, unknown>[];
    niveaux.push({ id: "autre-niveau", elevation: 3 });
    const plans = (jeu.domains.floorDesign as { levels: Record<string, Record<string, unknown>> }).levels;
    plans["autre-niveau"] = { id: "autre-niveau", elevation: 3, walls: plans["niveau-test"]?.["walls"] };
    expect(importerModeleNatifQualifie(jeu)).toMatchObject({ etat: "importe", baies: { motifs: { "hote-ambigu-ou-mauvais-niveau": 2 } } });
    delete plans["niveau-test"]?.["walls"];
    expect(importerModeleNatifQualifie(jeu)).toMatchObject({ etat: "importe", baies: { motifs: { "hote-ambigu-ou-mauvais-niveau": 2 } } });
  });

  it("un conflit retire les deux ouvertures, quel que soit l’ordre ; aucun vide en double", () => {
    const jeu = jeuAvecBaies();
    modifierBaie(jeu, "windows", (q) => { q["t"] = 0.25; q["sill"] = 0.5; });
    const r = importerModeleNatifQualifie(jeu);
    expect(r).toMatchObject({ etat: "importe", baies: { admissibles: { portes: 0, fenetres: 0 }, motifs: { chevauchement: 2 }, mursAvecNetEvaluable: 0 } });
    if (r.etat !== "importe") return;
    expect(exporterIfc(r.modeleTemoinIfc, options).contenu).not.toMatch(/=IFCREL(?:VOIDS|FILLS)ELEMENT\(/);
  });
});
