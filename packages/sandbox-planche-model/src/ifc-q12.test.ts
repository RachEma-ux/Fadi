import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as q12 from "@parcours/sandbox-planche-model/ifc-q12";
import { empreintePlanche } from "./delta.js";
import { guidIfc } from "./echanges-ifc.js";
import { modeleVide } from "./geometrie-libre.js";
import { lireGrapheIfcQ12, verifierBaieIfcQ12, verifierTremieIfcQ12 } from "./ifc-q12-admission.js";
import { listeDe, nombreDe, refDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";

const AJOUTS_PAQUET = ["exporterIfcQ12", "importerIfcQ12", "preparerCorpusIfcQ12"];
const corpus = readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8");
const options = { nom: "Témoin relationnel P118", maintenant: new Date("2026-10-04T00:00:00Z") };
const PORTE_RDC = "EX118-rdc-D-002";
const MUR_RDC = "EX118-rdc-W-009";
const DALLE_RDC = "EX118-rdc-SLAB-0";

function exiger<T extends { ok: boolean }>(resultat: T): Extract<T, { ok: true }> {
  if (!resultat.ok) throw Error(JSON.stringify(resultat));
  return resultat as Extract<T, { ok: true }>;
}

function retirer(contenu: string, entite: EntiteIfcStep): string {
  return contenu.replace(new RegExp(`^#${entite.id}=.*;\\n`, "m"), "");
}

describe("Q12, parcours explicite du corpus versionné", () => {
  let reference: q12.ReferenceIfcQ12;
  let fichier: Extract<ReturnType<typeof q12.exporterIfcQ12>, { ok: true }>;

  beforeAll(() => {
    reference = exiger(q12.preparerCorpusIfcQ12(corpus)).reference;
    fichier = exiger(q12.exporterIfcQ12(reference, options));
  }, 120_000);

  it("déclare les trois entrées sur le sous-chemin explicite du paquet", () => {
    expect(Object.keys(q12).sort()).toEqual(AJOUTS_PAQUET);
    expect(q12.preparerCorpusIfcQ12(corpus + " ")).toEqual({ ok: false, motif: "corpus-inconnu" });
  });

  it("conserve identités métier, relations, métrés et octets sur deux cycles", () => {
    expect(fichier.provenance.statut).toBe("reconstruit depuis le corpus versionné");
    expect(fichier.niveaux.map(n => Object.values(n.comptes).map(c => [c.admis, c.refuses]))).toEqual([
      [[23, 0], [10, 0], [0, 0], [1, 0]], [[39, 0], [16, 0], [22, 0], [1, 0]],
      [[45, 0], [12, 0], [26, 0], [1, 0]], [[40, 0], [17, 0], [26, 0], [1, 0]],
      [[37, 0], [14, 0], [26, 0], [1, 0]], [[36, 0], [15, 0], [26, 0], [1, 0]],
    ]);
    const graphe = exiger(lireGrapheIfcQ12(fichier.contenu)).graphe;
    const parSource = new Map(fichier.produits.map(p => [p.sourceId, p]));
    const porte = parSource.get(PORTE_RDC)!;
    const mur = parSource.get(MUR_RDC)!;
    const dalle = parSource.get(DALLE_RDC)!;
    const hote = graphe.parGlobalId.get(mur.globalId)!;
    const relation = exiger(verifierBaieIfcQ12(graphe, graphe.parGlobalId.get(porte.globalId)!.id, hote.id));
    expect(texteDe(relation.vide.args[0])).toBe(porte.vides[0]);
    expect(texteDe(relation.niveau.args[0])).toBe(mur.niveau);
    expect(dalle.vides).toHaveLength(4);
    for (const vide of dalle.vides) {
      const attestation = verifierTremieIfcQ12(graphe, graphe.parGlobalId.get(vide)!.id, graphe.parGlobalId.get(dalle.globalId)!.id);
      expect(attestation.ok).toBe(true);
    }

    const empreinte = empreintePlanche(reference.modele);
    for (const resultat of [fichier.metres, exiger(q12.importerIfcQ12(modeleVide(), fichier.contenu, reference)).metres]) {
      expect(resultat).toHaveLength(436);
      expect(resultat.find(p => p.sourceId === MUR_RDC)?.mesures.find(m => m.grandeur === "volume-brut")?.avant).toBeCloseTo(3.84896, 7);
      expect(resultat.find(p => p.sourceId === MUR_RDC)?.mesures.find(m => m.grandeur === "volume-net")?.avant).toBeCloseTo(3.26096, 7);
      expect(resultat.find(p => p.sourceId === PORTE_RDC)?.mesures.find(m => m.grandeur === "surface-ouverture")?.apres).toBeCloseTo(2.94, 9);
      expect(resultat.find(p => p.sourceId === DALLE_RDC)?.mesures.find(m => m.grandeur === "volume-net")?.apres).toBeCloseTo(158.771085, 5);
      expect(resultat.every(p => p.mesures.every(m => m.ecart <= m.borne))).toBe(true);
    }

    let contenu = fichier.contenu;
    let revision = reference;
    for (let cycle = 0; cycle < 2; cycle++) {
      const relu = exiger(q12.importerIfcQ12(modeleVide(), contenu, revision));
      expect(empreintePlanche(relu.modele)).toBe(empreinte);
      expect(relu.produits).toEqual(fichier.produits);
      expect(relu.metres).toEqual(fichier.metres);
      const suivant = exiger(q12.exporterIfcQ12(relu.reference, options));
      expect(suivant.contenu).toBe(fichier.contenu);
      revision = relu.reference;
      contenu = suivant.contenu;
    }
  }, 120_000);

  it("refuse une relation retirée, un hôte contradictoire et un vide déplacé sans écrire ni mesurer", () => {
    const graphe = exiger(lireGrapheIfcQ12(fichier.contenu)).graphe;
    const porte = fichier.produits.find(p => p.sourceId === PORTE_RDC)!;
    const etape = graphe.parGlobalId.get(porte.globalId)!;
    const relation = exiger(verifierBaieIfcQ12(graphe, etape.id));
    const cible = modeleVide();
    const avant = empreintePlanche(cible);
    const hoteContradictoire = fichier.produits.find(p => p.classe === "IfcWall" && p.niveau === porte.niveau && p.globalId !== porte.hote)!;
    const autreHote = graphe.parGlobalId.get(hoteContradictoire.globalId)!;
    const remplacerHote = new RegExp(`(^#${relation.relationVide.id}=.*,)#${relation.hote.id}(,#${relation.vide.id}\\);)$`, "m");
    const conflit = fichier.contenu.replace(remplacerHote, `$1#${autreHote.id}$2`);
    expect(conflit).not.toBe(fichier.contenu);

    const entite = (ref: Parameters<typeof refDe>[0]) => graphe.entites.get(refDe(ref) ?? 0)!;
    const forme = entite(relation.vide.args[6]);
    const representation = entite((forme.args[2] as readonly Parameters<typeof refDe>[0][])[0]);
    const extrusion = entite((representation.args[3] as readonly Parameters<typeof refDe>[0][])[0]);
    const placement = entite(extrusion.args[1]);
    const origine = entite(placement.args[0]);
    const ancienZ = nombreDe((origine.args[0] as readonly Parameters<typeof nombreDe>[0][])[2])!;
    const loin = fichier.contenu.replace(new RegExp(`^#${origine.id}=IFCCARTESIANPOINT\\(\\(.*\\)\\);$`, "m"),
      `#${origine.id}=IFCCARTESIANPOINT((0.,0.,${ancienZ + 100}.));`);
    expect(loin).not.toBe(fichier.contenu);

    for (const [texte, motif] of [
      [retirer(fichier.contenu, relation.relationVide), "relation-vide-absente"],
      [retirer(fichier.contenu, relation.relationRemplissage), "relation-remplissage-absente"],
      [conflit, "hote-contradictoire"],
      [loin, "vide-hors-hote"],
    ] as const) {
      const resultat = q12.importerIfcQ12(cible, texte, reference);
      expect(resultat).toMatchObject({ ok: false, motif, sourceId: PORTE_RDC });
      expect(resultat).not.toHaveProperty("metres");
      expect(resultat).not.toHaveProperty("modele");
      expect(empreintePlanche(cible)).toBe(avant);
    }
  }, 120_000);

  it("conserve la cible d’un import où les identifiants sont déjà utilisés", () => {
    const avant = empreintePlanche(reference.modele);
    const resultat = q12.importerIfcQ12(reference.modele, fichier.contenu, reference);
    expect(resultat).toMatchObject({ ok: false, motif: "identifiant-pris" });
    expect(empreintePlanche(reference.modele)).toBe(avant);
  });

  it("refuse un niveau détaché, un vide supplémentaire ou une preuve locale modifiée", () => {
    const graphe = exiger(lireGrapheIfcQ12(fichier.contenu)).graphe;
    const baie = fichier.produits.find(p => p.sourceId === PORTE_RDC)!;
    const relation = exiger(verifierBaieIfcQ12(graphe, graphe.parGlobalId.get(baie.globalId)!.id));
    const filiation = [...graphe.entites.values()].find(e =>
      e.type === "IFCRELAGGREGATES" && listeDe(e.args[5]).some(a => refDe(a) === relation.niveau.id))!;
    expect(q12.importerIfcQ12(modeleVide(), retirer(fichier.contenu, filiation), reference))
      .toEqual({ ok: false, motif: "niveau-contradictoire" });

    const doublonGeometrique = Math.max(...graphe.entites.keys()) + 1;
    const placement = refDe(relation.vide.args[5]);
    const forme = refDe(relation.vide.args[6]);
    const ouverture = `#${doublonGeometrique}=IFCOPENINGSTANDARDCASE('${guidIfc("test-q12-vide-en-trop")}',$,$,$,$,#${placement},#${forme},$,.OPENING.);`;
    const lien = `#${doublonGeometrique + 1}=IFCRELVOIDSELEMENT('${guidIfc("test-q12-relation-en-trop")}',$,$,$,#${relation.hote.id},#${doublonGeometrique});`;
    const surplus = fichier.contenu.replace("\nENDSEC;\nEND-ISO-10303-21;", `\n${ouverture}\n${lien}\nENDSEC;\nEND-ISO-10303-21;`);
    expect(q12.importerIfcQ12(modeleVide(), surplus, reference)).toEqual({ ok: false, motif: "produit-divergent" });

    const modifiee = { ...reference, niveaux: reference.niveaux.slice(1) };
    expect(q12.exporterIfcQ12(modifiee, options)).toEqual({ ok: false, motif: "reconstruction-modifiee" });
  });
});
