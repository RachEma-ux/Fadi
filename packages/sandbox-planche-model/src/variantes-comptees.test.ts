/**
 * Ce que comptent les quantités et les exports d'une Planche à variantes : la base et la seule variante active, jamais les
 * autres. Une Planche sans variante est lue telle quelle.
 */
import { describe, expect, it } from "vitest";
import { poserAppareilMur } from "./appareils-electriques.js";
import { poserBaie } from "./baies.js";
import { lignesChiffrables, PORTEES_CHIFFRAGE } from "./chiffrage.js";
import { exporterGltf } from "./echanges-gltf.js";
import { exporterIfc } from "./echanges-ifc.js";
import { objetsNonAffiches, preparerExport } from "./echanges-l6.js";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { construireGrapheVisite } from "./graphe-visite.js";
import { classesAExporter, controlerAvantEmissionIfc, exporterIfcStructure } from "./ifc-structure.js";
import { creerLocal, numeroSuivant, tableauLocaux } from "./locaux.js";
import { calculerMetreClasse, ecrireClassementMetre } from "./metre-classe.js";
import { nomenclaturesMetre } from "./metres-nomenclatures.js";
import { inventorierOccurrencesMetrees, metrePourAgent } from "./metres.js";
import { lignesMenuiseries } from "./menuiseries.js";
import { metresParois } from "./metres-parois.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { nomenclatureAppareils } from "./nomenclature-electrique.js";
import { accepterPlanDeVol, planDeVolDe, planDeVolPresente, planHorsVariante, plansOrphelins, proposerPlanDeVol } from "./plan-de-vol.js";
import { confirmerLocalC5, grilleVisiteC5 } from "./planche-c3-c5-coordination.js";
import { exporterCobie } from "./planche-c3-cobie.js";
import { releverSurfaces, saisirSurface } from "./planche-c3-surfaces.js";
import { chiffresDuModele } from "./proposition-presentation.js";
import { bilanCircuits, creerCircuit } from "./reseaux-electriques.js";
import { creerReserve } from "./reserves.js";
import { preparerScenePresentation } from "./scene-presentation.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { localNonCompte, modeleCompte, nomFichierVariante, varianteComptee } from "./variantes-vue.js";
import { v3 } from "./vecteur.js";
import { donneesVisionneuse } from "./visionneuse.js";
import { confirmerPropositions, creerZone, DONNEES_ZONES_VIDES, ecrireGbxml, mesurerZones, paroisDesLocaux } from "./zones-thermiques.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const DATE = new Date("2026-01-01T00:00:00Z");
const TOUT = { portee: "tout" } as const;
const IFC = { schema: "IFC4", georef: false, nom: "Essai", maintenant: DATE, reference: null } as const;

/** Un mur de 5 m et un local de 12 m² à l'abscisse donnée ; `large` : 20 m². */
function piece(m: Modele, x: number, large = false): { modele: Modele; local: string; mur: string } {
  const w = ok(poserMurs(m, [[v3(x, 6, 0), v3(x + 5, 6, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
  const s = ajouterRectangle(w.modele, v3(x, 0, 0), v3(large ? 5 : 4, 0, 0), v3(0, large ? 4 : 3, 0)).modele;
  const face = Object.keys(s.racine.faces).find((f) => !w.modele.racine.faces[f])!;
  const l = ok(creerLocal(s, face, { numero: numeroSuivant(s), nom: "Pièce", hauteur: 2.5 }));
  return { modele: l.modele, local: l.id, mur: w.ids[0]! };
}

/** Base : 12 m². Variante A : 12 m² de plus. Variante B : 20 m² de plus. */
function planche() {
  const nue = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  const base = piece(nue, 0);
  const a = ok(creerVariante(base.modele, "A"));
  const pa = piece(a.modele, 10);
  const enBase = ok(activerVariante(suivreVariante(a.modele, pa.modele), null)).modele;
  const b = ok(creerVariante(enBase, "B"));
  const pb = piece(b.modele, 20, true);
  const m = suivreVariante(b.modele, pb.modele);
  const vue = (id: string | null) => ok(activerVariante(m, id)).modele;
  return { base, pa, pb, seule: base.modele, enBase: vue(null), enA: vue(a.id), enB: vue(b.id), a: a.id, b: b.id };
}
const nombreDe = (texte: string, mot: string) => texte.split(mot).length - 1;
const texteIfc = (m: Modele) => exporterIfcStructure(m, IFC).contenu;

describe("base et variante active seulement", () => {
  const p = planche();

  it("nomme la variante comptée ; rien sans variante", () => {
    expect(varianteComptee(p.seule)).toBeUndefined();
    expect(varianteComptee(p.enBase)).toBeNull();
    expect(varianteComptee(p.enA)).toEqual({ id: p.a, nom: "A" });
  });

  it("une Planche sans variante est lue telle quelle", () => {
    expect(modeleCompte(p.seule)).toBe(p.seule);
  });

  it("tableau des locaux, chiffres cités et surfaces", () => {
    expect([p.seule, p.enBase, p.enA, p.enB].map((m) => tableauLocaux(m).total)).toEqual([12, 12, 24, 32]);
    expect([p.enBase, p.enA, p.enB].map((m) => chiffresDuModele(m).locaux.length)).toEqual([1, 2, 2]);
    const part = (m: Modele, cle: string, local: string) => saisirSurface(m, cle, { genre: "part", categorie: "Taxe", local, pourcentage: 100, source: "essai" })!;
    const m = part(part(p.enB, "p1", p.base.local), "p2", p.pb.local);
    const total = (x: Modele) => releverSurfaces(x)!.categories[0]!.total;
    expect(total(m)).toBe(32);
    // La part du local de B ne rend pas le total de la base « non évalué ».
    expect(total(ok(activerVariante(m, null)).modele)).toBe(12);
    expect(localNonCompte(p.enBase, p.pb.local)).toBe(true);
    expect(localNonCompte(p.enBase, "inconnu")).toBe(false);
  });

  it("métrés, nomenclatures, chiffrage et relevé des agents : la base seule égale la Planche d'avant ses variantes", () => {
    const releve = (m: Modele) => JSON.stringify({
      nomenclatures: nomenclaturesMetre(m, { portee: TOUT }), occurrences: inventorierOccurrencesMetrees(m, TOUT),
      chiffrage: PORTEES_CHIFFRAGE.map((x) => lignesChiffrables(m, x)), agents: metrePourAgent(m),
    });
    expect(releve(p.enBase)).toBe(releve(p.seule));
    expect(releve(p.enA)).not.toBe(releve(p.enBase));
    expect(releve(p.enA)).not.toBe(releve(p.enB));
  });

  it("un objet classé d'une autre variante n'est ni compté ni signalé disparu", () => {
    const mur = (local: "pa" | "base") => mursDuModele(p.enA).find((w) => w.id === p[local].mur)!.occurrence;
    const classe = (m: Modele, chemin: string) => ecrireClassementMetre(m, {
      version: 1, categories: [{ id: "c", lot: "Murs", codeOuvrage: "M", libelle: "Murs", unite: "m²", couleur: "#123456" }], regles: [], affectations: [{ chemin: [chemin], categorieId: "c" }],
    })!;
    expect(calculerMetreClasse(classe(p.enBase, mur("pa")), TOUT)).toMatchObject({ orphelins: [] });
    expect(calculerMetreClasse(classe(p.enBase, "i999"), TOUT)).toMatchObject({ orphelins: [["i999"]] });
  });

  it("zones thermiques, parois et gbXML", () => {
    const d = ok(creerZone(p.enA, DONNEES_ZONES_VIDES, "Zone", [p.base.local, p.pa.local])).donnees;
    expect(mesurerZones(p.enA, d)[0]).toMatchObject({ surface: 24, volume: 60, nonEvalues: [] });
    expect(mesurerZones(p.enBase, d)[0]).toMatchObject({ surface: 12, volume: 30, nonEvalues: [] });
    expect(new Set(paroisDesLocaux(p.enBase, d, { nord: null }).map((x) => x.local))).toEqual(new Set([p.base.local]));
    const confirmees = confirmerPropositions(d, paroisDesLocaux(p.enA, d));
    expect([p.enBase, p.enA].map((m) => ok(ecrireGbxml(m, confirmees)).espaces)).toEqual([1, 2]);
  });

  it("un appareil suit le mur qui le porte", () => {
    const m = suivreVariante(p.enA, ok(poserAppareilMur(p.enA, { genre: "prise", element: null, circuit: null, repere: "P1", mur: p.pa.mur, cote: "gauche", distance: 1, hauteur: 0.3 }, "#e0a000")).modele);
    expect(nomenclatureAppareils(m).length).toBe(1);
    expect(nomenclatureAppareils(ok(activerVariante(m, null)).modele)).toEqual([]);
  });

  it("exports : IFC par éléments, IFC, glTF et COBie", () => {
    const murs = (m: Modele) => nombreDe(texteIfc(m), "=IFCWALL(") + nombreDe(texteIfc(m), "=IFCWALLSTANDARDCASE(");
    expect([p.seule, p.enBase, p.enA].map(murs)).toEqual([1, 1, 2]);
    expect([p.seule, p.enBase, p.enA].map((m) => classesAExporter(m).locaux)).toEqual([1, 1, 2]);
    expect(controlerAvantEmissionIfc(p.enBase, IFC)).toEqual(controlerAvantEmissionIfc(p.seule, IFC));
    // La base seule sort à l'identique, sauf la description du projet, qui nomme la variante.
    expect(texteIfc(p.enBase).replace("'Variante : Base'", "$")).toBe(texteIfc(p.seule));
    expect(texteIfc(p.enA)).toContain("'Variante : A'");
    expect(texteIfc(p.seule)).not.toContain("Variante");
    const simple = (m: Modele) => exporterIfc(m, "Essai", DATE).contenu;
    expect(simple(p.enBase).replace("'Variante : Base'", "$")).toBe(simple(p.seule));
    expect(simple(p.enA)).toContain("'Variante : A'");
    expect(exporterGltf(p.enBase, "Essai")).toEqual(exporterGltf(p.seule, "Essai"));
    expect(exporterCobie(p.enBase)).toEqual(exporterCobie(p.seule));
  });

  it("les objets d'une autre variante ne passent pas pour des objets masqués", () => {
    expect(objetsNonAffiches(p.enBase)).toEqual(objetsNonAffiches(p.seule));
    expect(preparerExport(p.enBase, { masques: false, balises: [] }).omis).toBe(0);
  });

  it("parois, menuiseries, circuits et visionneuse", () => {
    expect([p.seule, p.enBase, p.enA].map((m) => metresParois(m).parois.length)).toEqual([1, 1, 2]);
    const porte = { genre: "porte", distance: 1, largeur: 0.9, hauteur: 2, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" } as const;
    const avec = suivreVariante(p.enA, ok(poserBaie(p.enA, p.pa.mur, porte)).modele);
    const base = ok(activerVariante(avec, null)).modele;
    expect([avec, base].map((m) => lignesMenuiseries(m).length)).toEqual([1, 0]);
    const c = ok(creerCircuit(p.enA, { nom: "Prises", tableau: "", cable: null }));
    const prise = suivreVariante(c.modele, ok(poserAppareilMur(c.modele, { genre: "prise", element: null, circuit: c.id, repere: "P1", mur: p.pa.mur, cote: "gauche", distance: 1, hauteur: 0.3 }, "#e0a000")).modele);
    expect([prise, ok(activerVariante(prise, null)).modele].map((m) => bilanCircuits(m)[0]!.appareils)).toEqual([1, 0]);
    const maillages = (m: Modele) => donneesVisionneuse(m, { nom: "x", version: "1", date: "x", scenes: [], balises: false } as never).maillages;
    expect(maillages(p.enBase)).toEqual(maillages(p.seule));
    expect(maillages(p.enA).length).toBeGreaterThan(maillages(p.enBase).length);
  });

  it("présentation, plan de vol et visite : les locaux et les portes d'une autre variante n'y sont pas", () => {
    const refs = (m: Modele) => proposerPlanDeVol(m).plan.plans.flatMap((x) => (x.nature === "local" ? [x.ref] : []));
    expect(proposerPlanDeVol(p.enBase)).toEqual(proposerPlanDeVol(p.seule));
    expect(refs(p.enA)).toEqual([p.base.local, p.pa.local]);
    const visite = (m: Modele) => { const g = construireGrapheVisite(m); return { locaux: g.locaux, liaisons: g.liaisons, refus: g.indisponibilites }; };
    expect(visite(p.enBase)).toEqual(visite(p.seule));
    const etiquettes = (m: Modele) => preparerScenePresentation(m).rapport.etiquettes;
    expect([p.seule, p.enBase, p.enA].map(etiquettes)).toEqual([1, 1, 2]);
    // La porte de A n'est pas l'entrée de la base.
    const porte = { genre: "porte", distance: 1, largeur: 0.9, hauteur: 2, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" } as const;
    const avec = suivreVariante(p.enA, ok(poserBaie(p.enA, p.pa.mur, porte)).modele);
    const base = ok(activerVariante(avec, null)).modele;
    expect(proposerPlanDeVol(avec).plan.plans.some((x) => x.nature === "entree")).toBe(true);
    expect(proposerPlanDeVol(base).sautes).toEqual([{ nature: "entree", motif: "sans-porte" }]);
    // Un plan accepté dans A reste enregistré ; la base ne le présente pas, et ne le dit pas disparu.
    const accepte = ok(activerVariante(accepterPlanDeVol(avec, proposerPlanDeVol(avec).plan), null)).modele;
    const tout = planDeVolDe(accepte)!;
    expect(tout.plans.filter((x) => planHorsVariante(accepte, x)).map((x) => x.nature)).toEqual(["entree", "local"]);
    expect(planDeVolPresente(accepte)!.plans.length).toBe(tout.plans.length - 2);
    expect(preparerScenePresentation(accepte).rapport.cameras).toBe(tout.plans.length - 2);
    expect(plansOrphelins(accepte, tout)).toEqual([]);
    expect(planDeVolPresente(ok(activerVariante(accepte, p.a)).modele)).toBe(tout);
  });

  it("grille de visite : une réserve d'un local de A est dite à part dans la base, jamais « sans rattachement »", () => {
    const r = ok(creerReserve(p.enA, { objet: null, point: v3(11, 1, 0), aujourdhui: "2026-01-01", description: "Contrôle" }));
    const enA = confirmerLocalC5(r.modele, r.id, p.pa.local)!;
    const dans = (m: Modele) => { const g = grilleVisiteC5(m); return [g.locaux.length, g.sansLocal.length, g.autreVariante.length]; };
    expect(dans(enA)).toEqual([2, 0, 0]);
    expect(dans(ok(activerVariante(enA, null)).modele)).toEqual([1, 0, 1]);
    expect(dans(p.seule)).toEqual([1, 0, 0]);
  });

  it("nom de fichier : la variante avant l'extension, rien sans variante", () => {
    expect(nomFichierVariante("debit.csv", varianteComptee(p.seule))).toBe("debit.csv");
    expect(nomFichierVariante("debit.csv", varianteComptee(p.enBase))).toBe("debit-Base.csv");
    expect(nomFichierVariante("debit.csv", { nom: "Toit plat / 2" })).toBe("debit-Toit_plat_2.csv");
    expect(nomFichierVariante("debit.csv", { nom: "../" })).toBe("debit-variante.csv");
  });
});
