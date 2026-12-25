import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { exporterIfc, importerModeleNatif, quantites, type JeuNatif } from "@parcours/atelier-model";
import {
  creerReleveDallesIfc, exporterIfcStructure, importerIfcStructure, lireIfcComplet, lireIfcStructure,
  modeleVide, SCHEMAS_IFC, volumeSigne, type AttestationDalleIfc, type DemandeDalleIfc,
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
// Projections des six corps réémis par l’import Planche complet ; refaites avec LOD-V, dont les corps portent leurs trémies
// (aires contrôlées plus bas sur les contours natifs), puis avec la triangulation exacte de main : mêmes aires, autre découpage en triangles.
const EMPREINTES_RETOUR_COMPLET = {
  IFC2X3: "1626e35a957ed835573e97c25db2790efd35e1eb9c56e9aee10bc54780fabf51",
  IFC4: "f474d22de99d0b241139f2fd1c59909ef161e23e35a033752e413066904e93b0",
  IFC4X3_ADD2: "9b47ce1e2e312640997eadb2cef210055b32783e13effd8d4b5445b972b81936",
};
const points = (contour: readonly Paire[]) => contour.map(([x, y]) => ({ x, y }));

function preparerP118() {
  expect(revisionSource).toBe("b16ad98cfa35eb2dcca780972ed52b3aca9d53c9cebb9af0501ce49f3334af82");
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
  const dallesIdentifiees = dalles.map(({ dalle, niveau }) => {
    const candidats = produitsInitiaux.filter(o => o.proprietes["Fadi_Identite"]?.["Identifiant"] === dalle.id);
    assert.equal(candidats.length, 1, `Pset Fadi_Identite absent ou ambigu pour ${dalle.id}`);
    const globalId = candidats[0]!.globalId;
    assert(globalId, `GlobalId absent pour ${dalle.id}`);
    return { dalle, niveau, globalId };
  });
  const lectureStructure = lireIfcStructure(initial);
  assert.equal(lectureStructure.etages.length, 6, "Les six étages du STEP initial doivent être relus");
  const idsDalles = new Set(dallesIdentifiees.map(dalle => dalle.globalId));
  assert.equal(idsDalles.size, dalles.length, "Les dalles P.118 doivent avoir six GlobalId distincts");
  // Garder les mêmes étages et corps issus du STEP intégral. Seuls les six produits du lot sont posés dans Planche.
  const objets = lectureStructure.objets.filter(objet => objet.classe === "IfcSlab" && idsDalles.has(objet.globalId));
  assert.equal(objets.length, dalles.length, "La sélection structurée doit contenir six corps IfcSlab");
  assert.equal(new Set(objets.map(objet => objet.globalId)).size, idsDalles.size,
    "Chaque GlobalId sélectionné doit avoir un seul corps IfcSlab dans le STEP initial");
  const planche = importerIfcStructure(modeleVide(), { ...lectureStructure, objets }, { niveaux: true, trame: false, georef: false },
    "p118-atelier.ifc").modele;
  const instantane = JSON.stringify(planche);

  const demandes = dallesIdentifiees.map(({ dalle, niveau, globalId }) => {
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
it.each(SCHEMAS_IFC)("LOD-P3 · %s conserve les six identités P.118, mesure ses dalles à trémies et refuse la mezzanine au contour invalide", schema => {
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
  expect(sansTrou.aireNetteM2).toBeCloseTo(671.9078228062665, 6);
  // (LOD-V) Les trémies sont relues dans le corps : aires égales à celles des contours natifs, calculées ici à part.
  const aire = (c: readonly Paire[]) => Math.abs(c.reduce((s, [x, y], i) => { const q = c[(i + 1) % c.length]!; return s + x * q[1] - q[0] * y; }, 0) / 2);
  const natives = Object.values(jeu.domains.floorDesign.levels).flatMap(n => n.paths);
  const percees = releve.filter(r => r !== invalide && r !== sansTrou);
  expect(percees.length).toBe(4);
  for (const r of percees) {
    const native = natives.find(p => p.id === r.source.dalleId)!;
    const vides = native.holes.reduce((s, h) => s + aire(h.poly), 0);
    expect(r).toMatchObject({ epaisseurM: 0.25, motifsHote: [], motifs: [] });
    expect(r.aireVidesM2).toBeCloseTo(vides, 6);
    expect(r.aireNetteM2).toBeCloseTo(aire(native.points) - vides, 6);
    // La fonction d'un vide (escalier, gaine) n'est pas déclarée par la source : elle reste non évaluée.
    for (const t of r.trous) expect(t).toMatchObject({ motifs: [], fonction: null });
  }
  const retourne = lireIfcStructure(ecrit.contenu);
  expect(retourne.objets.length).toBe(demandes.length);
  expect(retourne.etages.length).toBe(6);
  const lignes = demandes.map(({ demande }, i) => {
    const objet = retourne.objets.find(o => o.globalId === demande.globalId);
    assert(objet?.etage, `Corps ou niveau absent au retour de ${demande.source.dalleId}`);
    const etage = retourne.etages.find(e => e.globalId === objet.etage);
    assert(etage, `Niveau non résolu au retour de ${demande.source.dalleId}`);
    const empreinte = createHash("sha256").update(JSON.stringify([objet.positions, objet.triangles])).digest("hex");
    const { aireBruteM2, aireVidesM2, aireNetteM2, epaisseurM, fonction, motifsHote, motifs, trous } = releve[i]!;
    return { id: demande.source.dalleId, globalId: objet.globalId, classe: objet.classe,
      niveau: [etage.nom, etage.altitude], empreinte, aireBruteM2, aireVidesM2, aireNetteM2, epaisseurM, fonction, motifsHote, motifs, trous };
  });
  // Volume de chaque corps relu, quel que soit son découpage en triangles : aire nette native × épaisseur.
  for (const [i, { demande }] of demandes.entries()) {
    const nette = releve[i]!.aireNetteM2;
    if (nette === null) continue;
    expect(volumeSigne(retourne.objets.find(o => o.globalId === demande.globalId)!)).toBeCloseTo(nette * 0.25, 5);
  }
  const empreinteRetour = createHash("sha256").update(`${JSON.stringify({ schema, lignes })}\n`).digest("hex");
  expect(empreinteRetour).toBe(EMPREINTES_RETOUR_COMPLET[schema]);
  expect(JSON.stringify(planche)).toBe(instantane);
  expect(exporterIfcStructure(planche, options).contenu).toBe(ecrit.contenu);
  expect(quantites(atelier)).toEqual(quantitesAvant);
  expect(exporterIfc(atelier, exportOrigine).contenu).toBe(initial);
});
