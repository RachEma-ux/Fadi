import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { exporterIfc, importerModeleNatif, quantites, type JeuNatif } from "@parcours/atelier-model";
import {
  creerReleveDallesIfc, exporterIfcStructure, importerIfcStructure, lireIfcComplet, lireIfcStructure,
  modeleVide, SCHEMAS_IFC, type AttestationDalleIfc, type DemandeDalleIfc,
} from "@parcours/sandbox-planche-model";

type Paire = readonly [number, number];
type TrouNatif = { id: string; kind: string; poly: readonly Paire[] };
type DalleNative = {
  id: string; role: string; closed: boolean; points: readonly Paire[];
  holes: readonly TrouNatif[]; height: number | null; baseOffset: number | null;
};
type NiveauNatif = { id: string; elevation: number; paths: DalleNative[] };
type P118 = JeuNatif & {
  nativeId: string;
  exampleId: string;
  domains: { floorDesign: { levels: Record<string, NiveauNatif> } };
};

const chemin = new URL("../data/examples/p118-native-model.json", import.meta.url);
const fichier = readFileSync(chemin, "utf8");
const jeu = JSON.parse(fichier) as P118;
const revisionSource = createHash("sha256").update(fichier).digest("hex");
const maintenant = new Date("2026-12-20T00:00:00Z");
const points = (contour: readonly Paire[]) => contour.map(([x, y]) => ({ x, y }));

function preparerP118() {
  expect(revisionSource).toBe("590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd740a4d6285");
  const dalles = Object.values(jeu.domains.floorDesign.levels).flatMap(niveau => niveau.paths
    .filter(p => p.role === "floor-slab").map(p => ({ dalle: p, niveau })));
  expect(dalles.length).toBe(6);
  expect(dalles.flatMap(({ dalle }) => dalle.holes).length).toBe(20);
  expect(dalles.filter(({ dalle }) => dalle.holes.length > 0).length).toBe(5);

  const atelier = importerModeleNatif(jeu).modele;
  const quantitesAvant = quantites(atelier);
  const exportOrigine = { projet: { id: jeu.nativeId, nom: jeu.exampleId, code: jeu.nativeId }, revision: 1,
    horodatage: maintenant.toISOString() };
  const initial = exporterIfc(atelier, exportOrigine).contenu;
  // Le Pset écrit relie l'identifiant source au produit STEP de départ.
  const produitsInitiaux = lireIfcComplet(initial).objets.filter(o => o.classe === "IfcSlab");
  const lectureStructure = lireIfcStructure(initial);
  const planche = importerIfcStructure(modeleVide(), lectureStructure, { niveaux: true, trame: false, georef: false },
    "p118-atelier.ifc").modele;
  const instantane = JSON.stringify(planche);

  const demandes = dalles.map(({ dalle, niveau }) => {
    const candidats = produitsInitiaux.filter(o => o.proprietes["Fadi_Identite"]?.["Identifiant"] === dalle.id);
    assert.equal(candidats.length, 1, dalle.id);
    const globalId = candidats[0]!.globalId;
    assert(globalId, dalle.id);
    const occurrences = Object.values(planche.racine.occurrences).filter(o => o.ifc?.globalId === globalId);
    assert.equal(occurrences.length, 1, dalle.id);
    const occurrence = occurrences[0]!;
    assert(occurrence.niveau, dalle.id);
    const etage = planche.annotations?.niveaux?.[occurrence.niveau];
    assert(etage, dalle.id);
    assert.equal(etage.altitude, niveau.elevation);
    const source = { piece: jeu.exampleId, revision: revisionSource, dalleId: dalle.id };
    const demande: DemandeDalleIfc = { occurrenceId: occurrence.id, globalId, niveau: { id: etage.id, altitude: etage.altitude }, source };
    const preuve: AttestationDalleIfc = { source, occurrenceId: occurrence.id, niveauId: etage.id,
      contour: { ferme: dalle.closed, points: points(dalle.points) }, epaisseurM: dalle.height,
      altitudeBaseM: dalle.baseOffset === null ? null : niveau.elevation + dalle.baseOffset,
      trous: dalle.holes.map(t => ({ id: t.id, hoteId: dalle.id, ferme: t.kind === "poly", points: points(t.poly) })),
    };
    return { demande, preuve };
  });

  return { atelier, quantitesAvant, exportOrigine, initial, planche, instantane, demandes };
}

let stock: ReturnType<typeof preparerP118> | undefined;
it.each(SCHEMAS_IFC)("LOD-P3 · %s conserve les six identités P.118 et refuse les aires sans corps concordant", schema => {
  const { atelier, quantitesAvant, exportOrigine, initial, planche, instantane, demandes } = stock ??= preparerP118();
  const options = { schema, georef: false, reference: null, nom: "P.118 - dalles", maintenant };
  const ecrit = exporterIfcStructure(planche, options);
  const qualification = creerReleveDallesIfc(planche, options);
  expect(qualification.contenu).toBe(ecrit.contenu);
  const releve = demandes.map(({ demande, preuve }) => {
    assert.equal(qualification.globalIds.filter(gid => gid === demande.globalId).length, 1, demande.source.dalleId);
    return qualification.qualifier(demande, preuve);
  });
  expect(releve.length).toBe(6);
  expect(releve.flatMap(r => r.trous).length).toBe(20);
  const invalide = releve.find(r => r.source.dalleId === "EX118-mezz-SLAB-0");
  assert(invalide);
  expect(invalide).toMatchObject({ aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, fonction: null,
    motifsHote: ["segment-sous-tolerance", "contact-non-adjacent"], motifs: ["hote-invalide"] });
  expect(invalide.trous.length).toBe(4);
  for (const t of invalide.trous) expect(t).toMatchObject({ aireM2: null, fonction: null, motifs: ["hote-invalide"] });

  const sansTrou = releve.find(r => r.source.dalleId === "EX118-ss-SLAB-0");
  assert(sansTrou);
  expect(sansTrou).toMatchObject({ aireVidesM2: 0, motifs: [], trous: [] });
  // Aire calculée indépendamment sur les quatre points du contour source exact.
  expect(sansTrou.aireNetteM2).toBeCloseTo(673, 6);
  // Le lecteur structuré stock ne conserve que le contour extérieur de ces extrusions.
  const surfacesIncompletes = releve.filter(r => r !== invalide && r !== sansTrou);
  expect(surfacesIncompletes.length).toBe(4);
  for (const r of surfacesIncompletes) {
    expect(r).toMatchObject({ epaisseurM: 0.25, aireNetteM2: null, motifsHote: [], motifs: ["corps-ifc-non-concordant"] });
    for (const t of r.trous) expect(t).toMatchObject({ aireM2: null, fonction: null });
  }
  expect(JSON.stringify(planche)).toBe(instantane);
  expect(exporterIfcStructure(planche, options).contenu).toBe(ecrit.contenu);
  expect(quantites(atelier)).toEqual(quantitesAvant);
  expect(exporterIfc(atelier, exportOrigine).contenu).toBe(initial);
});
