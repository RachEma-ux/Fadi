import { percerTremieLiee } from "./escaliers-tremies.js";
import { describe, expect, it } from "vitest";
import { modifierDalle, poserDalle } from "./dalles.js";
import { lireContexteEscalierDroit, poserEscalier } from "./escaliers.js";
import { controlerEscalierBimV2, ecrireEscalierBimV2, exporterEscalierBimIfcNatif, lireEscalierBimV2, MAX_CONTREMARCHES_ESCALIER_BIM, MAX_CONTREMARCHES_ESCALIER_BIM_RADIAL, MAX_OCTETS_ESCALIER_BIM, MAX_POINTS_TRACE_ESCALIER_BIM, mesurerVolumeEscalierNatif, proposerTremieEscalierBim, quantifierEscalierBimV2, validerEscalierBimV2, type EscalierBimV2 } from "./escaliers-bim-v2.js";
import { deplacer, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { lireIfcStructure } from "./ifc-structure.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const doc: EscalierBimV2 = {
  format: "fadi-escalier/2",
  id: "E-01",
  parametres: { type: "droit", H: 3, n: 16, g: 0.28, w: 1, portee: "" },
  implantation: { origine: [3, -2, 2.93], orientationDeg: -90 },
  etatGeometrie: { empreinte: "g1" },
  materiau: "bois",
  contexte: "immeuble",
};
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

function modeleEscalier(avecDalle = true) {
  const r1 = ok(ajouterNiveau(modeleVide(), { nom: "R+1", altitude: 2.9, hauteur: 3 }));
  const r2 = ok(ajouterNiveau(r1.modele, { nom: "R+2", altitude: 5.9, hauteur: 3 }));
  const b = ok(modifierSolFini(ok(modifierSolFini(r2.modele, r1.id, 0.03)).modele, r2.id, 0.03)).modele;
  const dalle = avecDalle ? ok(poserDalle(b, [v3(-2, -3, 0), v3(8, -3, 0), v3(8, 3, 0), v3(-2, 3, 0)], [],
    { epaisseur: 0.2, usage: "plancher", decalage: 0 }, b.annotations!.niveaux![r2.id]!)) : undefined;
  const e = ok(poserEscalier(dalle?.modele ?? b, v3(0, 0, 0), v3(4.2, 0, 0), { depart: r1.id, arrivee: r2.id, largeur: 1, contremarches: 16, paillasse: 0.18 }));
  return { m: e.modele, occurrence: e.modele.annotations!.escaliers![e.id]!.occurrence, dalle: dalle?.id, escalier: e.id };
}

describe("Échange Escaliers BIM v2 (Planche)", () => {
  it("relit à l’identique, sans faux plateau, profils, résultats de simulation ou état normatif", () => {
    const r = ok(ecrireEscalierBimV2(doc));
    expect(lireEscalierBimV2(r.contenu)).toEqual({ ok: true, document: doc });
    expect(r.contenu).not.toContain("non-evaluee");
    const { etatGeometrie: _g, materiau: _m, contexte: _c, ...minimal } = doc;
    expect(lireEscalierBimV2(ok(ecrireEscalierBimV2(minimal)).contenu)).toEqual({ ok: true, document: minimal });
  });

  it("relit un ancien fichier sans contexte droit et valide strictement le bloc de contexte optionnel", () => {
    const attendu = {
      format: "fadi-escalier-contexte-export/1", depart: { id:"n0", nom:"RDC", solFiniM:0 },
      arrivee: { id:"n1", nom:"R+1", solFiniM:3 }, materiau: { id:"ma9", nom:null },
      usage:"enseignement", exposition:null,
    } as const;
    expect(lireEscalierBimV2(JSON.stringify(doc))).toEqual({ ok:true, document:doc });
    const enrichi = { ...doc, contexteDroit: attendu };
    expect(lireEscalierBimV2(ok(ecrireEscalierBimV2(enrichi)).contenu)).toEqual({ ok:true, document:enrichi });
    for (const contexteDroit of [{ ...attendu, usage:"inventé" }, { ...attendu, exposition:"supposée" }, { ...attendu, arrivee:attendu.depart },
      { ...attendu, materiau:{ id:"ma9", nom:null, couleur:"#abc" } }, { ...attendu, depart:{ ...attendu.depart, solFiniM:"0" } }]) {
      expect(validerEscalierBimV2({ ...enrichi, contexteDroit })).toEqual({ ok:false, erreur:"declarations" });
    }
    expect(validerEscalierBimV2({ ...enrichi, parametres:{ ...doc.parametres, type:"l" } })).toEqual({ ok:false, erreur:"declarations" });
  });

  it("sérialise les deux niveaux réels et conserve l’ID d’une matière supprimée sans exporter le catalogue", () => {
    const a = ok(ajouterNiveau(modeleVide(), { nom:"RDC", altitude:0, hauteur:3 }));
    const b = ok(ajouterNiveau(a.modele, { nom:"R+1", altitude:3, hauteur:3 }));
    const fini = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0.08)).modele, b.id, 0.08)).modele;
    const m = modifierAnnotations(fini, (an) => {
      an.materiaux.ma7 = { id:"ma7", nom:"Pierre", couleur:"#554433" };
      an.materiaux.ma8 = { id:"ma8", nom:"Hors objet", couleur:"#443322" };
    }).modele;
    const r = ok(poserEscalier(m, v3(0,0,0), v3(4.2,0,0), { depart:a.id, arrivee:b.id, largeur:1,
      contremarches:16, paillasse:0.18, contexteV2:{ format:"fadi-escalier-contexte/1", materiau:"ma7", usage:"bureaux" } }));
    const e = r.modele.annotations!.escaliers![r.id]!;
    const document = (modele: typeof r.modele) => ok(ecrireEscalierBimV2({ ...doc, id:e.id,
      contexteDroit: { format:"fadi-escalier-contexte-export/1", ...lireContexteEscalierDroit(modele,e) }
    })).contenu;
    const avant = JSON.stringify(r.modele);
    const resultat = document(r.modele);
    expect(ok(lireEscalierBimV2(resultat)).document.contexteDroit).toMatchObject({ depart:{id:a.id,nom:"RDC",solFiniM:0.08},
      arrivee:{id:b.id,nom:"R+1",solFiniM:3.08}, materiau:{id:"ma7",nom:"Pierre"}, usage:"bureaux", exposition:null });
    expect(resultat).not.toMatch(/Hors objet|#554433|#443322/);
    expect(JSON.stringify(r.modele)).toBe(avant);
    const retire = modifierAnnotations(r.modele, (an) => { delete an.materiaux.ma7; }).modele;
    expect(ok(lireEscalierBimV2(document(retire))).document.contexteDroit?.materiau).toEqual({id:"ma7",nom:null});
  });

  it("refuse format, JSON, taille, clés étrangères, données non finies ou types invalides", () => {
    expect(lireEscalierBimV2("{")).toMatchObject({ erreur: "json" });
    expect(lireEscalierBimV2("é".repeat(MAX_OCTETS_ESCALIER_BIM / 2 + 1))).toMatchObject({ erreur: "trop-grand" });
    expect(validerEscalierBimV2({ ...doc, format: "fadi-escalier/900" })).toMatchObject({ erreur: "format" });
    expect(validerEscalierBimV2({ ...doc, fichierIfc: "objet.ifc" })).toMatchObject({ erreur: "forme" });
    for (const p of [{ n: 2.6 }, { n: 41 }, { n: 2, type: "u" }, { H: NaN }, { w: 0 }, { g: -0.1 }, { type: "inventé" }, { simulation: true }]) {
      expect(validerEscalierBimV2({ ...doc, parametres: { ...doc.parametres, ...p } })).toMatchObject({ erreur: "parametres" });
    }
    expect(validerEscalierBimV2({ ...doc, id: " " })).toMatchObject({ erreur: "identifiant" });
    expect(validerEscalierBimV2({ ...doc, implantation: { origine: [0, 0, Infinity], orientationDeg: 0 } })).toMatchObject({ erreur: "implantation" });
    expect(validerEscalierBimV2({ ...doc, etatGeometrie: { empreinte: "" } })).toMatchObject({ erreur: "geometrie" });
  });
});

describe("F07.4 P1 : contrat v2 des formes courbe et hélicoïdale", () => {
  const radiaux: EscalierBimV2[] = [
    { ...doc, id: "C-rayon", parametres: { ...doc.parametres, type: "courbe" }, radial: { sens: "gauche", rayonInterieurM: 1.5 } },
    { ...doc, id: "C-trace", parametres: { ...doc.parametres, type: "courbe" }, radial: { sens: "droite", fouleeM: 0.5, traceM: [[0, 0], [3, 0], [3, 2]] } },
    { ...doc, id: "H", parametres: { ...doc.parametres, type: "helicoidal", n: 24, H: 4.8 }, radial: { sens: "droite", rayonInterieurM: 0.35, fouleeM: 0.5, degagementEntreToursM: 2 } },
  ];
  it.each(radiaux)("relit $id à l’identique", (d) => {
    const ecrit = ok(ecrireEscalierBimV2(d));
    expect(ok(lireEscalierBimV2(ecrit.contenu)).document).toStrictEqual(d);
  });

  it("refuse un bloc radial absent, étranger, incomplet ou ambigu", () => {
    const [rayon, trace, helice] = radiaux as [EscalierBimV2, EscalierBimV2, EscalierBimV2];
    const sans = (d: EscalierBimV2) => { const { radial: _r, ...reste } = d; return reste; };
    const cas: unknown[] = [
      sans(rayon), sans(helice),
      { ...doc, radial: rayon.radial },
      { ...rayon, radial: { ...rayon.radial, traceM: [[0, 0], [1, 0]], fouleeM: 0.5 } },
      { ...trace, radial: { sens: "droite", traceM: [[0, 0], [3, 0]] } },
      { ...trace, radial: { ...trace.radial, traceM: [[0, 0]] } },
      { ...trace, radial: { ...trace.radial, traceM: [[0, 0], [1, NaN]] } },
      { ...trace, radial: { ...trace.radial, traceM: Array.from({ length: MAX_POINTS_TRACE_ESCALIER_BIM + 1 }, (_, i) => [i, 0]) } },
      { ...rayon, radial: { ...rayon.radial, degagementEntreToursM: 2 } },
      { ...rayon, radial: { ...rayon.radial, fouleeM: 1.2 } },
      { ...rayon, radial: { ...rayon.radial, sens: "haut" } },
      { ...rayon, radial: { ...rayon.radial, rayonInterieurM: 0 } },
      { ...rayon, radial: { ...rayon.radial, centre: [0, 0] } },
      { ...helice, radial: { sens: "droite", rayonInterieurM: 0.35 } },
      { ...helice, radial: { ...helice.radial, traceM: [[0, 0], [1, 0]] } },
    ];
    for (const v of cas) expect(validerEscalierBimV2(v)).toMatchObject({ ok: false, erreur: "parametres" });
  });

  // Revue E (#884) : bornes alignées sur l’objet natif (150 contremarches radiales, tracé de 512 points), et aucun
  // document valide écrit qu’il ne soit relu.
  it("porte les bornes de l’objet natif et relit tout document qu’il écrit, au plus grand", () => {
    const [rayon, trace] = radiaux as [EscalierBimV2, EscalierBimV2];
    const n = (d: EscalierBimV2, x: number) => validerEscalierBimV2({ ...d, parametres: { ...d.parametres, n: x } });
    expect(n(rayon, MAX_CONTREMARCHES_ESCALIER_BIM_RADIAL).ok).toBe(true);
    expect(n(rayon, MAX_CONTREMARCHES_ESCALIER_BIM_RADIAL + 1)).toMatchObject({ ok: false, erreur: "parametres" });
    expect(n(doc, MAX_CONTREMARCHES_ESCALIER_BIM).ok).toBe(true);
    expect(n(doc, MAX_CONTREMARCHES_ESCALIER_BIM + 1)).toMatchObject({ ok: false, erreur: "parametres" });
    // Plus long texte numérique admis par l’objet natif (|x| ≤ 1e6), textes au plafond du contrat.
    const x = -123456.78901234567, y = -1.2345678901234567e-7;
    const grand: EscalierBimV2 = { ...trace, id: "i".repeat(128), materiau: "m".repeat(128), contexte: "c".repeat(128),
      etatGeometrie: { empreinte: "e".repeat(256) }, parametres: { ...trace.parametres, n: MAX_CONTREMARCHES_ESCALIER_BIM_RADIAL, portee: "p".repeat(60) },
      implantation: { origine: [x, x, x], orientationDeg: y },
      radial: { sens: "droite", fouleeM: 0.5, traceM: Array.from({ length: MAX_POINTS_TRACE_ESCALIER_BIM }, () => [x, y] as const) } };
    const ecrit = ok(ecrireEscalierBimV2(grand));
    expect(new TextEncoder().encode(ecrit.contenu).byteLength).toBeLessThanOrEqual(MAX_OCTETS_ESCALIER_BIM);
    expect(ok(lireEscalierBimV2(ecrit.contenu)).document).toStrictEqual(grand);
  });

  it("déclare les valeurs radiales sans en inventer ; contrôles non évalués sans mesure", () => {
    const [rayon, trace] = radiaux as [EscalierBimV2, EscalierBimV2];
    expect(quantifierEscalierBimV2(rayon).radial).toStrictEqual({
      sens: "gauche",
      rayonInterieurDeclare: { etat: "declaree", valeur: 1.5, unite: "m", source: "parametres" },
      fouleeDeclaree: { etat: "non-evaluee", raison: "non-declaree", unite: "m" },
      degagementEntreToursDeclare: { etat: "non-evaluee", raison: "non-declaree", unite: "m" },
      pointsTraceDeclares: { etat: "non-evaluee", raison: "non-declaree", unite: "u" },
    });
    expect(quantifierEscalierBimV2(trace).radial).toMatchObject({ fouleeDeclaree: { valeur: 0.5 }, pointsTraceDeclares: { valeur: 3, unite: "u" } });
    expect(quantifierEscalierBimV2(doc)).not.toHaveProperty("radial");
    const { etatGeometrie: _g, ...sansMesure } = rayon;
    const c = controlerEscalierBimV2(sansMesure, undefined, { hauteurM: 1, gironM: 1, largeurM: 1 });
    for (const k of ["hauteur", "giron", "largeur"] as const) expect(c[k]).toEqual({ etat: "non-evaluee", raison: "geometrie-absente" });
    expect(c.reglementaire).toEqual({ etat: "non-evaluee", raison: "pas-de-regles" });
  });
});

describe("Quantités et contrôles Escaliers BIM v2", () => {
  it("sépare réellement les valeurs déclarées, calculées, mesurées et non évaluées", () => {
    const r = quantifierEscalierBimV2(doc, { empreinte: "g1", largeurM: 0.99, volumeM3: 0.75, echappeeMinM: 0 });
    expect(r.largeurDeclaree).toStrictEqual({ etat: "declaree", valeur: 1, unite: "m", source: "parametres" });
    expect(r.hauteurMoyenneCalculee).toStrictEqual({ etat: "calculee", valeur: 0.1875, unite: "m", source: "parametres" });
    expect(r.largeurMesuree).toStrictEqual({ etat: "mesuree", valeur: 0.99, unite: "m", source: "geometrie" });
    expect(r.volumeMesure).toMatchObject({ etat: "mesuree", valeur: 0.75, unite: "m³" });
    expect(r.echappeeMinMesuree).toMatchObject({ etat: "mesuree", valeur: 0 });
    expect(r.aireMarcheMesuree).toMatchObject({ etat: "non-evaluee", raison: "mesure-absente" });
    expect(quantifierEscalierBimV2(doc).volumeMesure).toMatchObject({ etat: "non-evaluee", raison: "geometrie-absente" });
    expect(quantifierEscalierBimV2(doc, { empreinte: "ancienne", volumeM3: 99 }).volumeMesure).toMatchObject({ etat: "non-evaluee", raison: "geometrie-perimee" });
  });

  it("n’émet d’avis géométrique qu’avec mesure et tolérance fournies, jamais de conformité réglementaire", () => {
    const m = { empreinte: "g1", hauteurM: 3.02, largeurM: 0.96, gironM: 0.28 };
    const r = controlerEscalierBimV2(doc, m, { hauteurM: 0.02, largeurM: 0.02, gironM: -1 });
    expect(r.hauteur).toMatchObject({ etat: "coherent", toleranceM: 0.02 });
    expect(r.largeur).toMatchObject({ etat: "ecart", toleranceM: 0.02 });
    expect(r.giron).toEqual({ etat: "non-evaluee", raison: "tolerance-absente" });
    expect(r.reglementaire).toEqual({ etat: "non-evaluee", raison: "pas-de-regles" });
    expect(controlerEscalierBimV2(doc, { empreinte: "dépassée", hauteurM: 3 }, { hauteurM: 0.02 }).hauteur).toEqual({ etat: "non-evaluee", raison: "geometrie-perimee" });
  });
});

describe("Adaptations exclusivement natives", () => {
  it("propose sans percer, évite doublon, et n'infère pas de dalle ou d’annotation", () => {
    const { m, escalier, occurrence, dalle } = modeleEscalier();
    const avant = JSON.stringify(m);
    const r = proposerTremieEscalierBim(m, occurrence);
    expect(r).toMatchObject({ etat: "a-confirmer", dalle, escalier });
    if (r.etat !== "a-confirmer") throw new Error(JSON.stringify(r));
    expect(r.contour).toHaveLength(4);
    expect(JSON.stringify(m)).toBe(avant);
    expect(m.annotations!.dalles![dalle!]!.tremies).toEqual([]);
    // Seul un appel explicite du client à la commande native peut poser le trou ; l’adaptateur n’envoie rien.
    // Revue de A sur #890 : une ouverture indépendante au même contour n'est pas « déjà percée » pour cet escalier.
    const apres = ok(modifierDalle(m, dalle!, { tremies: [r.contour] })).modele;
    expect(proposerTremieEscalierBim(apres, occurrence)).toStrictEqual({ etat: "indisponible", raison: "ouverture-independante" });
    // Liée à l'escalier (percement de la carte), elle l'est.
    const liee = ok(percerTremieLiee(m, dalle!, r.contour, occurrence)).modele;
    expect(proposerTremieEscalierBim(liee, occurrence)).toStrictEqual({ etat: "deja-percee", dalle });
    expect(proposerTremieEscalierBim(m, "fantome")).toMatchObject({ etat: "indisponible", raison: "escalier-non-natif" });
    const sans = modeleEscalier(false);
    expect(proposerTremieEscalierBim(sans.m, sans.occurrence)).toMatchObject({ etat: "indisponible", raison: "dalle-absente" });
  });

  it("réutilise l’exporteur IFC structuré, vérifie classe, GlobalId, géométrie et exclut la dalle voisine", () => {
    const { m, occurrence } = modeleEscalier();
    const avant = JSON.stringify(m);
    const options = { schema: "IFC4", nom: "Escalier E-01", maintenant: new Date("2026-12-04T00:00:00Z") } as const;
    const r = ok(exporterEscalierBimIfcNatif(m, occurrence, options));
    const l = lireIfcStructure(r.export.contenu);
    expect(l.objets.map((x) => x.classe)).toEqual(["IfcStair"]);
    expect(l.objets[0]?.globalId).toBe(r.preuve.globalId);
    expect(r.preuve.triangles).toBeGreaterThan(0);
    expect(r.export.generiques).toBe(0);
    expect(mesurerVolumeEscalierNatif(m, occurrence)).toBeGreaterThan(0);
    expect(JSON.stringify(m)).toBe(avant);
    const autre = { ...m, annotations: { ...m.annotations!, escaliers: {} } };
    expect(exporterEscalierBimIfcNatif(autre, occurrence, options)).toStrictEqual({ ok: false, raison: "escalier-non-natif" });
    const decale = deplacer(m, [occurrence], v3(2, 0, 0)).modele;
    expect(exporterEscalierBimIfcNatif(decale, occurrence, options)).toStrictEqual({ ok: false, raison: "geometrie-modifiee" });
    expect(proposerTremieEscalierBim(decale, occurrence)).toMatchObject({ etat: "indisponible", raison: "geometrie-modifiee" });
    expect(mesurerVolumeEscalierNatif(decale, occurrence)).toBeNull();
  });
});
