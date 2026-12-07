import { describe, expect, it } from "vitest";
import { compterParcellesDesBlocs, verifierQuartierParentBloc, type AppartenanceParcelleBloc } from "./blocs.js";

const objetQuartier = { coucheId: "quartiers-test", code: "004", versionId: "quartiers-test-v1" };
const parentPublie = {
  objet: objetQuartier, qualification: "qualifiee", etatVersion: "publiee", publique: true,
  niveau: "quartier", preuveDecoupage: "Découpage synthétique",
} as const;

describe("D-GD-60 — quartier parent du Bloc", () => {
  it("garde la référence explicite à un quartier qualifié, dans sa version publiée", () => {
    expect(verifierQuartierParentBloc(parentPublie)).toEqual({ ok: true, quartierParent: objetQuartier });
  });

  it("exige un quartier public explicitement désigné et muni d’une preuve", () => {
    for (const parent of [
      { ...parentPublie, publique: false },
      { ...parentPublie, niveau: null },
      { ...parentPublie, preuveDecoupage: null },
      { ...parentPublie, preuveDecoupage: " \t " },
    ]) {
      expect(verifierQuartierParentBloc(parent)).toEqual({ ok: false, motif: "quartier_parent_non_qualifie" });
    }
  });

  it("distingue un parent absent, provisoire, retiré ou sans référence versionnée", () => {
    expect(verifierQuartierParentBloc(null)).toEqual({ ok: false, motif: "quartier_parent_absent" });
    for (const parent of [
      { ...parentPublie, qualification: "provisoire" },
      { ...parentPublie, etatVersion: "retiree" },
      { ...parentPublie, objet: { ...objetQuartier, versionId: "" } },
    ] as const) {
      expect(verifierQuartierParentBloc(parent)).toEqual({ ok: false, motif: "quartier_parent_non_qualifie" });
    }
  });
});

function anneauProjete(x: number, y: number, cote: number) {
  const debut = [x, y] as const;
  return [debut, [x + cote, y], [x + cote, y + cote], [x, y + cote], debut] as const;
}

const blocA = { identite: { sourceId: "source-blocs-temoin", code: "001" }, versionId: "blocs-v1" };
const blocB = { identite: { sourceId: "source-blocs-temoin", code: "002" }, versionId: "blocs-v1" };
const parcelle = { identite: { sourceId: "source-parcelles-temoin", code: "0001" }, versionId: "parcelles-v1" };
const premierLien = { bloc: blocA, parcelle, preuve: "document d’appartenance A" } satisfies AppartenanceParcelleBloc;
const deuxiemeLien = { bloc: blocB, parcelle, preuve: "document d’appartenance B" } satisfies AppartenanceParcelleBloc;

describe("D-GD-60 — parcelles de Blocs pouvant se chevaucher", () => {
  it("compte une seule fois une même parcelle liée par la source à deux Blocs qui se chevauchent", () => {
    const geomA = anneauProjete(0, 0, 4);
    const geomB = anneauProjete(2, 2, 4);
    const geomParcelle = anneauProjete(2, 2, 1);
    // Le témoin parcellaire est dans les deux anneaux, dans le même repère projeté.
    for (const anneau of [geomA, geomB]) {
      expect(geomParcelle[0][0]).toBeGreaterThanOrEqual(anneau[0][0]);
      expect(geomParcelle[0][1]).toBeGreaterThanOrEqual(anneau[0][1]);
      expect(geomParcelle[2][0]).toBeLessThanOrEqual(anneau[2][0]);
      expect(geomParcelle[2][1]).toBeLessThanOrEqual(anneau[2][1]);
    }
    const attendu = { etat: "evalue", parcelles: 1 };
    expect(compterParcellesDesBlocs([premierLien, deuxiemeLien])).toEqual(attendu);
    expect(compterParcellesDesBlocs([deuxiemeLien, premierLien, deuxiemeLien])).toEqual(attendu);
  });

  it("exige un lien attesté même dans une intersection et indique l’absence d’attestation", () => {
    const attendu = { etat: "non_evalue", parcelles: null, motif: "appartenance_non_attestee" };
    expect(compterParcellesDesBlocs([premierLien, { ...deuxiemeLien, preuve: null }])).toEqual(attendu);
    expect(compterParcellesDesBlocs([])).toEqual(attendu);
  });

  it("signale deux révisions incompatibles pour la même parcelle ou le même Bloc", () => {
    const attendu = { etat: "non_evalue", parcelles: null, motif: "revisions_incompatibles" };
    expect(compterParcellesDesBlocs([premierLien, { ...deuxiemeLien, parcelle: { ...parcelle, versionId: "parcelles-v2" } }])).toEqual(attendu);
    expect(compterParcellesDesBlocs([premierLien, { ...deuxiemeLien, bloc: { ...blocA, versionId: "blocs-v2" } }])).toEqual(attendu);
  });

  it("préserve l’identité exacte, sans rapprocher deux codes ou deux sources différents", () => {
    const autreCode = { ...parcelle, identite: { ...parcelle.identite, code: "1" } };
    const autreSource = { ...parcelle, identite: { ...parcelle.identite, sourceId: "seconde-source-parcelles" } };
    expect(compterParcellesDesBlocs([
      premierLien, { ...deuxiemeLien, parcelle: autreCode }, { ...deuxiemeLien, parcelle: autreSource },
    ])).toEqual({ etat: "evalue", parcelles: 3 });
  });

  it("n’annonce pas un compte quand l’identité manque ou est ambiguë", () => {
    const attendu = { etat: "non_evalue", parcelles: null, motif: "identite_ambigue" };
    expect(compterParcellesDesBlocs([premierLien, { ...deuxiemeLien, parcelle: null }])).toEqual(attendu);
    expect(compterParcellesDesBlocs([premierLien, { ...deuxiemeLien, parcelle: { ...parcelle, versionId: " " } }])).toEqual(attendu);
  });
});
