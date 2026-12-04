import { describe, expect, it } from "vitest";
import { ajouterNiveau, deplacer, lireEscalierBimV2, modeleVide, modifierAnnotations, modifierSolFini, poserEscalier, poserObjetEscalierV2, v3 } from "@parcours/sandbox-planche-model";
import { capacitesLectureBimNatives } from "./escaliers-v2-bim-hote";
import { preparerActionsBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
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
