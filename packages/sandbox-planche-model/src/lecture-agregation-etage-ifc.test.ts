import assert from "node:assert/strict";
import { describe, expect, it, vi } from "vitest";
import { guidIfc } from "./echanges-ifc.js";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { enumDe, lireStep, refDe, refsDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";
import {
  exporterIfcStructure, importerIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc,
} from "./ifc-structure.js";
import { creerLecteurQualificationIfc } from "./lecture-qualification-ifc.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

function premiere(entites: Iterable<EntiteIfcStep>, predicat: (e: EntiteIfcStep) => boolean): EntiteIfcStep {
  const e = [...entites].find(predicat);
  assert(e, "Entité STEP absente du témoin");
  return e;
}

function identite(e: EntiteIfcStep) {
  return { referenceStep: e.id, globalId: texteDe(e.args[0]) };
}

function ligne(contenu: string, id: number): string {
  const correspondance = contenu.match(new RegExp(`^#${id}=.*;$`, "m"));
  assert(correspondance, `Ligne STEP #${id} absente`);
  return correspondance[0];
}

function modifierLigne(contenu: string, id: number, modifier: (texte: string) => string): string {
  const avant = ligne(contenu, id);
  const apres = modifier(avant);
  assert.notEqual(apres, avant, `La ligne STEP #${id} doit changer`);
  return contenu.replace(avant, () => apres);
}

function permuterLignes(contenu: string, id1: number, id2: number): string {
  const premier = ligne(contenu, id1);
  const second = ligne(contenu, id2);
  const sep = "__ligne_STEP_de_permutation__";
  assert(!contenu.includes(sep));
  return contenu.replace(premier, sep).replace(second, () => premier).replace(sep, () => second);
}

function ajouterEntite(contenu: string, texte: string): string {
  // Le premier ENDSEC appartient à l'en-tête. Ajouter dans DATA.
  const fin = contenu.lastIndexOf("ENDSEC;");
  assert(fin >= 0);
  return contenu.slice(0, fin) + texte + "\n" + contenu.slice(fin);
}

function changerRef(texte: string, avant: number, apres: number): string {
  return texte.replace(new RegExp(`#${avant}(?=[,)])`), "#" + apres);
}

function agregat(id: number, parent: number, enfants: readonly number[]): string {
  const guid = guidIfc(`relation-synthetique|${id}`);
  return `#${id}=IFCRELAGGREGATES('${guid}',$,$,$,#${parent},(${enfants.map(e => "#" + e).join(",")}));`;
}

function temoin(schema: SchemaIfc = "IFC4X3_ADD2", altitude = 0, altitudeAutre = 3) {
  const rez = ajouterNiveau(modeleVide(), { nom: "A", altitude, hauteur: 3 });
  assert(rez.ok);
  const haut = ajouterNiveau(rez.modele, { nom: "B", altitude: altitudeAutre, hauteur: 3 });
  assert(haut.ok);
  const rectangle = ajouterRectangle(haut.modele, v3(0, 0, altitude), v3(5, 0, 0), v3(0, 4, 0)).modele;
  const face = Object.keys(rectangle.racine.faces)[0];
  assert(face);
  const local = creerLocal(rectangle, face, { numero: "T1", nom: "Local témoin" });
  assert(local.ok);
  const contenu = exporterIfcStructure(local.modele, {
    schema, georef: false, reference: null, nom: "Témoin agrégation des espaces",
    maintenant: new Date("2026-12-20T00:00:00Z"),
  }).contenu;
  const entites = lireStep(contenu).entites;
  const espace = premiere(entites.values(), e => e.type === "IFCSPACE");
  const etage = premiere(entites.values(), e => texteDe(e.args[0]) === guidIfc(`niveau|${rez.id}`));
  const autreEtage = premiere(entites.values(), e => texteDe(e.args[0]) === guidIfc(`niveau|${haut.id}`));
  const batiment = premiere(entites.values(), e => e.type === "IFCBUILDING");
  const relation = premiere(entites.values(), e => e.type === "IFCRELAGGREGATES" && refsDe(e.args[5]).includes(espace.id));
  const relationBatiment = premiere(entites.values(), e => e.type === "IFCRELAGGREGATES" && refDe(e.args[4]) === batiment.id);
  assert.equal(refDe(relation.args[4]), etage.id);
  const placement = entites.get(refDe(etage.args[5]) ?? -1);
  const placementAutre = entites.get(refDe(autreEtage.args[5]) ?? -1);
  const placementEspace = entites.get(refDe(espace.args[5]) ?? -1);
  assert(placement && placementAutre && placementEspace);
  const axes = entites.get(refDe(placement.args[1]) ?? -1);
  assert(axes);
  const origine = entites.get(refDe(axes.args[0]) ?? -1);
  assert(origine);
  const prochain = Math.max(...entites.keys()) + 1;
  return {
    contenu, entites, espace, etage, autreEtage, relation, relationBatiment, batiment,
    placement, placementAutre, placementEspace, origine, prochain,
  };
}

function verifier(fichier: string, referenceStep: number) {
  const relireCorps = vi.fn(lireIfcStructure);
  const resultat = creerLecteurQualificationIfc(fichier, relireCorps).lireAgregationEtage({ referenceStep });
  expect(relireCorps).not.toHaveBeenCalled();
  return resultat;
}

describe("Lecture stricte de l'agrégation IfcSpace vers IfcBuildingStorey", () => {
  it.each(SCHEMAS_IFC)("lit les références exactes sans corps ni contenance directe en %s", schema => {
    const { contenu, entites, espace, etage, relation } = temoin(schema);
    expect(espace.args[6]).toBeNull();
    expect([...entites.values()].some(e =>
      e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refsDe(e.args[4]).includes(espace.id),
    )).toBe(false);
    const relireCorps = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(contenu, relireCorps);
    const resultat = lecteur.lireAgregationEtage({ referenceStep: espace.id });
    expect(resultat).toMatchObject({
      ok: true, espace: identite(espace), relation: identite(relation), etage: identite(etage),
      metreDeclare: true, elevation: 0,
      placement: { ok: true, origineEtage: [0, 0, 0], origineEspace: [0, 0, 0] },
    });
    const globalId = texteDe(espace.args[0]);
    assert(globalId);
    expect(lecteur.lireAgregationEtage({ globalId })).toEqual(resultat);
    expect(relireCorps).not.toHaveBeenCalled();
  });

  it("prend l'étage de la relation, même à cote égale et avec l'ordre STEP permuté", () => {
    const { contenu, espace, etage, autreEtage, relation, relationBatiment,
      placement, placementAutre, placementEspace } = temoin("IFC4X3_ADD2", 0, 0);
    const change = modifierLigne(
      modifierLigne(contenu, relation.id, t => changerRef(t, etage.id, autreEtage.id)),
      placementEspace.id, t => changerRef(t, placement.id, placementAutre.id),
    );
    const permute = permuterLignes(permuterLignes(change, etage.id, autreEtage.id), relation.id, relationBatiment.id);
    expect(verifier(permute, espace.id)).toMatchObject({
      ok: true, espace: identite(espace), relation: identite(relation), etage: identite(autreEtage), elevation: 0,
      placement: { ok: true, origineEtage: [0, 0, 0], origineEspace: [0, 0, 0] },
    });
  });

  it("sépare l'élévation à zéro d'une valeur absente, avec le même placement", () => {
    const { contenu, espace, etage } = temoin();
    const sansElevation = modifierLigne(contenu, etage.id, t => t.replace(/,0\.\);$/, ",$);"));
    expect(verifier(contenu, espace.id)).toMatchObject({ ok: true, elevation: 0, placement: { ok: true } });
    expect(verifier(sansElevation, espace.id)).toMatchObject({
      ok: true, elevation: null, placement: { ok: true, origineEtage: [0, 0, 0], origineEspace: [0, 0, 0] },
    });
  });

  it("garde l'élévation brute distincte de l'arrondi de l'écrivain et de l'import", () => {
    const { contenu, espace, etage, origine } = temoin("IFC4", -0.0078125);
    expect(verifier(contenu, espace.id)).toMatchObject({
      ok: true, elevation: -0.007813,
      placement: { ok: true, origineEtage: [0, 0, -0.007813], origineEspace: [0, 0, -0.007813] },
    });
    const octetsSource = modifierLigne(
      modifierLigne(contenu, etage.id, t => t.replace("-0.007813", "-0.0078125")),
      origine.id, t => t.replace("-0.007813", "-0.0078125"),
    );
    expect(verifier(octetsSource, espace.id)).toMatchObject({
      ok: true, elevation: -0.0078125,
      placement: { ok: true, origineEtage: [0, 0, -0.0078125], origineEspace: [0, 0, -0.0078125] },
    });
    const importe = importerIfcStructure(modeleVide(), lireIfcStructure(octetsSource),
      { niveaux: true, trame: false, georef: false }, "temoin.ifc").modele;
    const niveau = Object.values(importe.annotations?.niveaux ?? {}).find(n => n.nom === "A");
    expect(niveau?.altitude).toBe(-0.007812);
  });

  it("observe séparément une élévation discordante et une chaîne de placement cassée", () => {
    const { contenu, espace, etage, placementEspace, placement, placementAutre } = temoin();
    const placeAutre = modifierLigne(contenu, placementEspace.id, t => changerRef(t, placement.id, placementAutre.id));
    expect(verifier(placeAutre, espace.id)).toMatchObject({
      ok: true, elevation: 0, placement: { ok: false, motif: "placement-non-concordant" },
    });
    const altitudeModifiee = modifierLigne(contenu, etage.id, t => t.replace(/,0\.\);$/, ",2.);"));
    expect(verifier(altitudeModifiee, espace.id)).toMatchObject({
      ok: true, elevation: 2, placement: { ok: true, origineEtage: [0, 0, 0], origineEspace: [0, 0, 0] },
    });
  });

  it("compose la rotation du site avant les translations locales du bâtiment et de l'espace", () => {
    const { contenu, entites, espace, batiment, placementEspace, prochain } = temoin();
    const site = premiere(entites.values(), e => e.type === "IFCSITE");
    const placementSite = entites.get(refDe(site.args[5]) ?? -1);
    const placementBatiment = entites.get(refDe(batiment.args[5]) ?? -1);
    assert(placementSite && placementBatiment);
    const avecTransformations = ajouterEntite(contenu, [
      `#${prochain}=IFCCARTESIANPOINT((10.,20.,0.));`,
      `#${prochain + 1}=IFCDIRECTION((0.,1.,0.));`,
      `#${prochain + 2}=IFCAXIS2PLACEMENT3D(#${prochain},$,#${prochain + 1});`,
      `#${prochain + 3}=IFCCARTESIANPOINT((2.,0.,0.));`,
      `#${prochain + 4}=IFCAXIS2PLACEMENT3D(#${prochain + 3},$,$);`,
      `#${prochain + 5}=IFCCARTESIANPOINT((0.,3.,0.));`,
      `#${prochain + 6}=IFCAXIS2PLACEMENT3D(#${prochain + 5},$,$);`,
    ].join("\n"));
    const fichier = [
      [placementSite, prochain + 2], [placementBatiment, prochain + 4], [placementEspace, prochain + 6],
    ] as const;
    const resultat = fichier.reduce((texte, [placement, axes]) => {
      const ancien = refDe(placement.args[1]);
      assert(ancien !== null);
      return modifierLigne(texte, placement.id, t => changerRef(t, ancien, axes));
    }, avecTransformations);
    expect(verifier(resultat, espace.id)).toMatchObject({
      ok: true, elevation: 0, placement: { ok: true, origineEtage: [10, 22, 0], origineEspace: [7, 22, 0] },
    });
  });

  it("résout le lien et le placement quand le mètre de l'IfcProject n'est pas déclaré", () => {
    const { contenu, entites, espace, etage } = temoin();
    const metre = premiere(entites.values(), e => e.type === "IFCSIUNIT" && enumDe(e.args[1]) === "LENGTHUNIT");
    const millimetre = modifierLigne(contenu, metre.id, t => t.replace(".LENGTHUNIT.,$,.METRE.", ".LENGTHUNIT.,.MILLI.,.METRE."));
    expect(verifier(millimetre, espace.id)).toMatchObject({
      ok: true, etage: identite(etage), metreDeclare: false, elevation: 0, placement: { ok: true },
    });
  });

  it("refuse un STEP illisible, une définition répétée et un GlobalId ambigu", () => {
    const { contenu, espace, prochain } = temoin();
    expect(verifier("ISO-10303-21;", espace.id)).toMatchObject({ ok: false, motif: "step-invalide" });
    const definition = ligne(contenu, espace.id);
    expect(verifier(ajouterEntite(contenu, definition), espace.id)).toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
    const doublonGuid = ajouterEntite(contenu, definition.replace(/^#\d+=/, `#${prochain}=`));
    expect(verifier(doublonGuid, espace.id)).toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
    const globalId = texteDe(espace.args[0]);
    assert(globalId);
    const relireCorps = vi.fn(lireIfcStructure);
    expect(creerLecteurQualificationIfc(doublonGuid, relireCorps).lireAgregationEtage({ globalId }))
      .toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
    expect(relireCorps).not.toHaveBeenCalled();
  });

  it("refuse une entité qui n'est pas un IfcSpace et un espace sans agrégat", () => {
    const { contenu, espace, etage, relation } = temoin();
    expect(verifier(contenu, etage.id)).toMatchObject({ ok: false, motif: "espace-non-concordant" });
    expect(verifier(modifierLigne(contenu, relation.id, () => ""), espace.id))
      .toMatchObject({ ok: false, motif: "agregation-absente" });
  });

  it.each(["même étage", "autre étage", "enfant répété"] as const)("refuse un agrégat ambigu (%s)", variante => {
    const { contenu, espace, etage, autreEtage, relation, prochain } = temoin();
    const fichier = variante === "enfant répété"
      ? modifierLigne(contenu, relation.id, t => t.replace(`(#${espace.id})`, `(#${espace.id},#${espace.id})`))
      : ajouterEntite(contenu, agregat(prochain, variante === "même étage" ? etage.id : autreEtage.id, [espace.id]));
    expect(verifier(fichier, espace.id)).toMatchObject({ ok: false, motif: "agregation-ambigue" });
  });

  it("refuse un parent bâtiment et une référence de parent pendante", () => {
    const { contenu, espace, etage, relation, batiment, prochain } = temoin();
    const versBatiment = modifierLigne(contenu, relation.id, t => changerRef(t, etage.id, batiment.id));
    expect(verifier(versBatiment, espace.id)).toMatchObject({ ok: false, motif: "parent-non-etage" });
    const pendante = modifierLigne(contenu, relation.id, t => changerRef(t, etage.id, prochain));
    expect(verifier(pendante, espace.id)).toMatchObject({ ok: false, motif: "reference-pendante" });
  });

  it("refuse une contenance directe même si elle désigne le même étage", () => {
    const { contenu, espace, etage, prochain } = temoin();
    const guid = guidIfc("contenance-concurrente-temoin");
    const fichier = ajouterEntite(contenu,
      `#${prochain}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid}',$,$,$,(#${espace.id}),#${etage.id});`);
    expect(verifier(fichier, espace.id)).toMatchObject({ ok: false, motif: "contenance-directe-concurrente" });
  });

  it("refuse un cycle d'agrégation et une hiérarchie sans bâtiment parent", () => {
    const { contenu, espace, etage, autreEtage, relationBatiment, batiment, prochain } = temoin();
    const orphelin = modifierLigne(contenu, relationBatiment.id, () => agregat(relationBatiment.id, batiment.id, [autreEtage.id]));
    expect(verifier(orphelin, espace.id)).toMatchObject({ ok: false, motif: "hierarchie-non-concordante" });
    const cycle = ajouterEntite(orphelin, agregat(prochain, espace.id, [etage.id]));
    expect(verifier(cycle, espace.id)).toMatchObject({ ok: false, motif: "cycle-agregation" });
  });
});

describe.each(SCHEMAS_IFC)("Définitions STEP multiples en %s", schema => {
  it("accepte un séparateur commenté sur une définition unique", () => {
    const { contenu, espace, relation } = temoin(schema);
    const unique = modifierLigne(contenu, relation.id, l => l.replace("=", "/* note */="));
    expect(verifier(unique, espace.id)).toEqual(verifier(contenu, espace.id));
  });

  it.each([true, false])("refuse la relation contradictoire, étage initial en premier = %s", initial => {
    const { contenu, espace, etage, autreEtage, relation } = temoin(schema);
    const valide = ligne(contenu, relation.id);
    const autre = changerRef(valide, etage.id, autreEtage.id);
    assert.notEqual(valide, autre);
    const [premiere, seconde] = initial ? [valide, autre] as const : [autre, valide] as const;
    const double = modifierLigne(contenu, relation.id, () => premiere + "\n" + seconde.replace("=", "/* note */="));
    const fichier = lireStep(double);
    expect(fichier.entites.has(relation.id)).toBe(false);
    expect(fichier.definitionsRepetees?.has(relation.id)).toBe(true);
    const lecteur = creerLecteurQualificationIfc(double, lireIfcStructure);
    const refus = { ok: false, motif: "definition-step-dupliquee" };
    expect(lecteur.lireAgregationEtage({ referenceStep: espace.id })).toEqual(refus);
    expect(lecteur.lireAgregationEtage({ globalId: texteDe(espace.args[0])! })).toEqual(refus);
  });

  it("ne réintroduit pas une troisième définition et garde les autres preuves lisibles", () => {
    const { contenu, espace, prochain } = temoin(schema);
    const l = `#${prochain}=IFCCARTESIANPOINT((0.,0.,0.));`;
    const triple = ajouterEntite(contenu, [l, l.replace("#", "#0"), l].join("\n"));
    expect(lireStep(triple).entites.has(prochain)).toBe(false);
    expect(verifier(triple, espace.id)).toEqual(verifier(contenu, espace.id));
  });

  it("signale un doublon sur l’étage, le placement ou son origine", () => {
    const { contenu, espace, etage, placement, origine } = temoin(schema);
    for (const e of [etage, placement, origine]) {
      const double = ajouterEntite(contenu, ligne(contenu, e.id).replace("=", "/* note */="));
      expect(verifier(double, espace.id)).toEqual({ ok: false, motif: "definition-step-dupliquee" });
    }
  });

  it("conserve les enfants de chaque version pour motiver le refus, sans retenir la relation", () => {
    const { contenu, espace, relation, etage, prochain } = temoin(schema);
    const copie = ligne(contenu, espace.id).replace(/^#\d+=/, `#${prochain}=`)
      .replace(texteDe(espace.args[0])!, guidIfc("second-espace"));
    const autre = agregat(relation.id, etage.id, [prochain]).replace("=", "/* note */=");
    const double = ajouterEntite(contenu, copie + "\n" + autre);
    for (const id of [espace.id, prochain]) {
      expect(verifier(double, id)).toEqual({ ok: false, motif: "definition-step-dupliquee" });
    }
  });

  it("ne prend pas le nom d’une IfcPropertySingleValue pour le GlobalId de l’espace", () => {
    const { contenu, espace, prochain } = temoin(schema);
    const globalId = texteDe(espace.args[0])!;
    const propriete = `#${prochain}=IFCPROPERTYSINGLEVALUE('${globalId}',$,IFCTEXT('libelle'),$);`;
    const attendu = verifier(contenu, espace.id);
    for (const ajout of [propriete, propriete + "\n" + propriete]) {
      const lecteur = creerLecteurQualificationIfc(ajouterEntite(contenu, ajout), lireIfcStructure);
      expect(lecteur.lireAgregationEtage({ referenceStep: espace.id })).toEqual(attendu);
      expect(lecteur.lireAgregationEtage({ globalId })).toEqual(attendu);
    }
  });

  it("ne confond pas un frère défini plusieurs fois avec une référence absente", () => {
    const { contenu, espace, etage, relation, prochain } = temoin(schema);
    const frere = ligne(contenu, espace.id).replace(/^#\d+=/, `#${prochain}=`)
      .replace(texteDe(espace.args[0])!, guidIfc("frere"));
    const famille = modifierLigne(contenu, relation.id, () => agregat(relation.id, etage.id, [espace.id, prochain]));
    const unique = ajouterEntite(famille, frere);
    const double = ajouterEntite(unique, frere);
    expect(verifier(famille, espace.id)).toEqual({ ok: false, motif: "reference-pendante" });
    expect(verifier(double, prochain)).toEqual({ ok: false, motif: "definition-step-dupliquee" });
    expect(verifier(double, espace.id)).toEqual(verifier(unique, espace.id));
  });
});
