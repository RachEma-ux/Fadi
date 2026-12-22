import { describe, expect, it } from "vitest";
import { ajouterNiveau, deplacer, ecrireEscalierBimV2, lireEscalierBimV2, lireIfcStructure, modeleVide, modifierAnnotations, modifierEscalier, modifierSolFini, poserEscalier, poserObjetEscalierV2, v3 } from "@parcours/sandbox-planche-model";
import { capacitesLectureBimNatives, documentBimFormeRadiale } from "./escaliers-v2-bim-hote";
import { preparerActionsBimEscalier, projeterEscalierBimNatif, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
const ok = <T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
describe("étude tournante native lue par la carte BIM", () => {
  it("source native, plan et JSON d’étude, sans coupe, IFC ni trémie", () => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "Départ", altitude: 1.2, hauteur: 3.2 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "Arrivée", altitude: 4.4, hauteur: 3 }));
    const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0.08)).modele, b.id, 0.08)).modele;
    const r = ok(poserObjetEscalierV2(m, { type: "courbe", hauteurM: 3.2, contremarches: 16, gironM: 0.3,
      largeurM: 1, epaisseurM: 0.1, materiau: "bois", contexte: "interieur", rayonInterieurM: 1.5, sens: "gauche" },
      { depart: a.id, arrivee: b.id, xM: 10, yM: -4, angleRad: Math.PI / 2 }));
    const c: CibleBimEscalier = { modele: r.modele, occurrence: r.occurrence, revision: 1, planche: "P1", lecture: false, objetV2Identifie: true };
    const avant = JSON.stringify(r.modele);
    const actions = (cible: CibleBimEscalier) => preparerActionsBimEscalier(cible, () => cible, {
      ...capacitesLectureBimNatives(cible.modele, cible.occurrence), cadrerDansVueNative: () => true,
      enregistrerFichierConfirme: async () => { throw Error("unavailable"); },
    })!;
    const actif = actions(c);
    expect(actif.carte.commandes.filter((x) => "action" in x).map((x) => x.id)).toEqual(["modele-3d", "plans-coupes", "quantitatifs", "ifc-json", "controles"]);
    expect(actif.executer("bim-quantitatifs")).toMatchObject({ donnees: { hauteurDeclareeM: 3.2, gironDeclareM: 0.3, contremarchesDeclarees: 16 } });
    expect(actif.executer("bim-ifc-json")).toEqual({ etat: "choix-export", formats: ["json"] });
    expect(actif.executer("bim-plans-coupes")).toMatchObject({ etat: "plans-coupes", donnees: { genre: "projection-etude" } });
    expect(actif.executer("bim-tremies")).toMatchObject({ etat: "refusee" });
    const apres = actions({ ...c, modele: deplacer(c.modele, [c.occurrence], v3(1, 0, 0)).modele });
    expect(apres.executer("bim-controles")).toMatchObject({ donnees: { signatureIntacte: false } });
    expect(apres.executer("bim-quantitatifs")).toMatchObject({ etat: "refusee" });
    expect(apres.executer("bim-ifc-json")).toMatchObject({ etat: "refusee" });
    expect(apres.executer("bim-plans-coupes")).toMatchObject({ etat: "refusee" });
    expect(JSON.stringify(r.modele)).toEqual(avant);
  });
});

describe("F07.4 P1 : contrat BIM v2 des formes natives courbe et hélicoïdale", () => {
  const commun = { hauteurM: 3.2, contremarches: 16, gironM: 0.3, largeurM: 1, epaisseurM: 0.1, materiau: "bois", contexte: "interieur" } as const;
  const jeu = () => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "Départ", altitude: 1.2, hauteur: 3.2 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "Arrivée", altitude: 4.4, hauteur: 3 }));
    const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0.08)).modele, b.id, 0.08)).modele;
    return { m, pose: { depart: a.id, arrivee: b.id, xM: 10, yM: -4, angleRad: Math.PI / 2 } };
  };

  it.each([
    ["courbe sur rayon", { ...commun, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" }, { sens: "gauche", rayonInterieurM: 1.5 }, [1]],
    ["courbe sur tracé", { ...commun, type: "courbe", trajetM: [[0, 0], [3, 0], [3, 2]], fouleeM: 0.5, sens: "gauche" }, { sens: "gauche", fouleeM: 0.5, traceM: [[0, 0], [3, 0], [3, 2]] }, [2]],
    ["hélicoïdal", { ...commun, type: "helicoidal", rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 }, { sens: "droite", rayonInterieurM: 0.35, degagementEntreToursM: 2 }, [1, 2]],
  ] as const)("%s : document v2 déclaré, relu à l’identique, non évalué sans mesure", (_nom, parametres, radial, versions) => {
    const { m, pose } = jeu();
    // Versions admises par la forme : courbe sur rayon historique (1), sur tracé (2), hélicoïdal (1 et 2).
    for (const version of versions) {
      const r = ok(poserObjetEscalierV2(m, parametres, pose, version));
      const avant = JSON.stringify(r.modele);
      const d = documentBimFormeRadiale(r.modele, r.occurrence)!;
      expect(d).toMatchObject({ format: "fadi-escalier/2", id: r.id, parametres: { type: parametres.type, H: 3.2, n: 16, g: 0.3, w: 1, portee: "" },
        radial, materiau: "bois", contexte: "interieur" });
      expect(d).not.toHaveProperty("etatGeometrie");
      expect(d.implantation.orientationDeg).toBeCloseTo(90, 9);
      expect(d.implantation.origine[0]).toBeCloseTo(10, 9);
      expect(d.implantation.origine[1]).toBeCloseTo(-4, 9);
      expect(ok(lireEscalierBimV2(ok(ecrireEscalierBimV2(d)).contenu)).document).toStrictEqual(d);
      const services = capacitesLectureBimNatives(r.modele, r.occurrence);
      const q = services.quantifier!({ modele: r.modele, occurrence: r.occurrence, revision: 1, planche: "P1", lecture: false, objetV2Identifie: true })!;
      expect(q).toMatchObject({ hauteurDeclareeM: 3.2, radial: { sens: radial.sens } });
      const c = services.controler!({ modele: r.modele, occurrence: r.occurrence, revision: 1, planche: "P1", lecture: false, objetV2Identifie: true })!;
      expect(c).toMatchObject({ signatureIntacte: true, conformiteReglementaire: null,
        dimensions: { hauteur: { etat: "non-evaluee", raison: "geometrie-absente" }, reglementaire: { etat: "non-evaluee", raison: "pas-de-regles" } } });
      // Géométrie touchée : plus de document, ni de contrôle dimensionnel.
      const change = deplacer(r.modele, [r.occurrence], v3(1, 0, 0)).modele;
      expect(documentBimFormeRadiale(change, r.occurrence)).toBeNull();
      expect(capacitesLectureBimNatives(change, r.occurrence).controler!({ modele: change, occurrence: r.occurrence, revision: 2, planche: "P1", lecture: false, objetV2Identifie: true })).toEqual({ signatureIntacte: false });
      expect(JSON.stringify(r.modele)).toBe(avant);
    }
  });

  // Revue E (#884) : au-delà des anciennes bornes (40 contremarches, tracé de 256 points), l’objet natif intact garde
  // son document, ses quantités radiales et ses contrôles.
  it.each([
    ["hélicoïdal de 41 contremarches", { ...commun, contremarches: 41, gironM: 0.12, epaisseurM: 0.05, type: "helicoidal", rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 }, 1],
    ["hélicoïdal de 150 contremarches", { ...commun, contremarches: 150, gironM: 0.03, epaisseurM: 0.02, type: "helicoidal", rayonInterieurM: 0.35, sens: "gauche", degagementEntreToursM: 2 }, 2],
    ["courbe sur tracé de 512 points", { ...commun, type: "courbe", sens: "gauche", fouleeM: 0.5,
      trajetM: Array.from({ length: 512 }, (_, i) => { const a = i / 511 * 0.9; return [5 * Math.sin(a), 5 - 5 * Math.cos(a)] as [number, number]; }) }, 2],
  ] as const)("%s : document, quantités radiales et contrôles portés", (_nom, parametres, version) => {
    const { m, pose } = jeu();
    const r = ok(poserObjetEscalierV2(m, parametres, pose, version));
    const d = documentBimFormeRadiale(r.modele, r.occurrence);
    expect(d).not.toBeNull();
    expect(d!.parametres.n).toBe(parametres.contremarches);
    expect(ok(lireEscalierBimV2(ok(ecrireEscalierBimV2(d)).contenu)).document).toStrictEqual(d);
    const cible = { modele: r.modele, occurrence: r.occurrence, revision: 1, planche: "P1", lecture: false, objetV2Identifie: true };
    const services = capacitesLectureBimNatives(r.modele, r.occurrence);
    expect(services.quantifier!(cible)).toMatchObject({ contremarchesDeclarees: parametres.contremarches, radial: { sens: parametres.sens } });
    expect(services.controler!(cible)).toMatchObject({ signatureIntacte: true, dimensions: { reglementaire: { etat: "non-evaluee", raison: "pas-de-regles" } } });
  });

  it("aucun document pour une autre forme native ni pour un droit", () => {
    const { m, pose } = jeu();
    const divergent = ok(poserObjetEscalierV2(m, { ...commun, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 }, pose));
    expect(documentBimFormeRadiale(divergent.modele, divergent.occurrence)).toBeNull();
    expect(capacitesLectureBimNatives(divergent.modele, divergent.occurrence).quantifier!({ modele: divergent.modele, occurrence: divergent.occurrence, revision: 1, planche: "P1", lecture: false, objetV2Identifie: true })).not.toHaveProperty("radial");
  });
});

describe("export JSON du contexte du droit natif", () => {
  it("n'exporte que ses deux niveaux, la référence matière et les déclarations fermées", () => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
    const tiers = ok(ajouterNiveau(b.modele, { nom: "Niveau hors objet", altitude: 6, hauteur: 3 }));
    const fini = ok(modifierSolFini(ok(modifierSolFini(tiers.modele, a.id, 0.08)).modele, b.id, 0.12)).modele;
    const avecMatieres = modifierAnnotations(fini, an => {
      an.materiaux.ma9 = { id: "ma9", nom: "Pierre locale", couleur: "#aabbcc" };
      an.materiaux.ma99 = { id: "ma99", nom: "Matière hors objet", couleur: "#dd11aa" };
    }).modele;
    const droit = ok(poserEscalier(avecMatieres, v3(0,0,0), v3(4.2,0,0), {
      depart: a.id, arrivee: b.id, largeur: 1, contremarches: 16, paillasse: 0.18,
      contexteV2: { format: "fadi-escalier-contexte/1", materiau: "ma9", usage: "enseignement", exposition: "exterieur-abrite" },
    }));
    const occurrence = droit.modele.annotations!.escaliers![droit.id]!.occurrence;
    const exporter = (modele: typeof droit.modele) => {
      const c: CibleBimEscalier = { modele, occurrence, revision: 1, planche: "P1", lecture: false };
      const services = capacitesLectureBimNatives(modele, occurrence);
      const resultat = ok(services.exporterJsonV2!(c));
      expect(services.relireJsonV2?.(resultat.contenu)).toBe(true);
      return resultat.contenu;
    };
    const avant = JSON.stringify(droit.modele);
    const contenu = exporter(droit.modele);
    expect(ok(lireEscalierBimV2(contenu)).document).toMatchObject({ id: droit.id, contexteDroit: {
      format: "fadi-escalier-contexte-export/1",
      depart: { id:a.id, nom:"RDC", solFiniM:0.08 }, arrivee: { id:b.id, nom:"R+1", solFiniM:3.12 },
      materiau: { id:"ma9", nom:"Pierre locale" }, usage:"enseignement", exposition:"exterieur-abrite",
    } });
    expect(contenu).not.toMatch(/hors objet|#aabbcc|#dd11aa|IfcStair/);
    expect(JSON.stringify(droit.modele)).toBe(avant);
    const sans = modifierAnnotations(droit.modele, an => { delete an.materiaux.ma9; }).modele;
    expect(ok(lireEscalierBimV2(exporter(sans))).document.contexteDroit?.materiau).toEqual({ id:"ma9", nom:null });
  });
});

it("maintient la hauteur BIM et son empreinte jusqu’à la modification native effective", () => {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
  const fini = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0.08)).modele, b.id, 0.08)).modele;
  const r = ok(poserEscalier(fini, v3(0, 0, 0), v3(4.2, 0, 0), {
    depart: a.id, arrivee: b.id, largeur: 1, contremarches: 16, paillasse: 0.18,
  }));
  const e = r.modele.annotations!.escaliers![r.id]!;
  function lire(modele: typeof r.modele) {
    const cible: CibleBimEscalier = { modele, occurrence: e.occurrence, revision: 1, planche: "P1", lecture: false };
    const services = capacitesLectureBimNatives(modele, e.occurrence);
    const { contenu } = ok(services.exporterJsonV2!(cible));
    return {
      json: ok(lireEscalierBimV2(contenu)).document,
      quantites: services.quantifier!(cible),
      coupe: projeterEscalierBimNatif(modele, e.occurrence),
      ifc: lireIfcStructure(ok(services.exporterIfcNatifProuve!(cible)).export.contenu).objets[0]!,
    };
  }
  const avant = lire(r.modele);
  expect(avant.json.parametres.H).toBe(3);
  expect(avant.quantites).toMatchObject({ hauteurPoseeM: 3 });
  expect(avant.quantites).not.toHaveProperty("hauteurDeclareeM");
  expect(avant.coupe?.coupeLongitudinale.length).toBeGreaterThan(10);

  const changementSol = ok(modifierSolFini(r.modele, b.id, 0.13)).modele;
  const apresSol = lire(changementSol);
  expect(apresSol.json.contexteDroit?.arrivee.solFiniM).toBe(3.13);
  expect(apresSol.json.parametres).toEqual(avant.json.parametres);
  expect(apresSol.json.etatGeometrie).toEqual(avant.json.etatGeometrie);
  expect(apresSol.quantites).toEqual(avant.quantites);
  expect(apresSol.coupe).toEqual(avant.coupe);
  expect(apresSol.ifc).toMatchObject({ globalId: avant.ifc.globalId, positions: avant.ifc.positions, triangles: avant.ifc.triangles });

  const edite = ok(modifierEscalier(changementSol, r.id, { contremarches: 17 }, e.signature)).modele;
  const apresEdition = lire(edite);
  expect(apresEdition.json.parametres).toMatchObject({ H: 3.05, n: 17 });
  expect(apresEdition.quantites).toMatchObject({ hauteurPoseeM: 3.05 });
  expect(apresEdition.json.etatGeometrie).not.toEqual(avant.json.etatGeometrie);
  expect(apresEdition.coupe).not.toEqual(avant.coupe);
  expect(apresEdition.ifc.globalId).toBe(avant.ifc.globalId);
  expect(apresEdition.ifc.positions).not.toEqual(avant.ifc.positions);

  const ancreIncoherente = modifierAnnotations(r.modele, an => {
    an.escaliers[e.id] = { ...e, a: { ...e.a, z: e.a.z + 0.01 } };
  }).modele;
  expect(capacitesLectureBimNatives(ancreIncoherente, e.occurrence).exporterJsonV2).toBeUndefined();
});
