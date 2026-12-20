import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verifierModele } from "../archive.js";
import { quantites } from "../quantites.js";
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
    expect(importerModeleNatifQualifie(chargerP118())).toMatchObject({ etat: "importe", murs: {
      source: 220, identites: 220, axes: 220, epaisseurs: 220, hauteurs: 220, alignements: 196,
      natures: 196, geometries: 196, motifs: { "alignement-NE": 24, "nature-NE": 24 },
    } });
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
