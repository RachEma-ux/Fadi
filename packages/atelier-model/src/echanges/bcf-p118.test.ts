import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { appliquerLot } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import { evaluerMursNatifs, lireLignesMursEtBaies } from "../import/qualification-murs.js";
import { lireStep, type StepValeur } from "../studio/import-ifc/step.js";
import { BCF_PROVENANCE, bcfEcrireVue, bcfLireVue, bcfProvenances } from "./bcf-provenance.js";
import { exporterBcf, guidStable, importerBcf, lireZip, zipStocke, type PreuveAtelierBcf } from "./bcf.js";
import { atelierIfcAncragesBcf, exporterIfc } from "./ifc.js";

const temoin = new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url);
const empreinte = (octets: string | Uint8Array) => createHash("sha256").update(octets).digest("hex");
const mur = "EX118-rdc-W-009", ne = "EX118-rdc-EXT-0";
const horodatage = "2026-12-20T00:00:00.000Z";
const projet = { id: "q07b-copie-autorisee", code: "P118Q07B", nom: "Copie de qualification P.118" };
const source = { flux: "atelier" as const, projet: projet.id, modele: "copie-ouverture-1", revision: 1 };
const options = { projet, horodatage, revision: source.revision };
const camera = { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } };
const sujet = guidStable(`vue3d|${projet.id}|vue-q07b`);
const pointDeVue = guidStable(`point-de-vue|${projet.id}|vue-q07b`);
const ouvrir = (x: Uint8Array) => new TextDecoder().decode(x);
const str = (v?: StepValeur) => v?.t === "str" ? v.v : undefined;
const refs = (v?: StepValeur) => v?.t === "list" ? v.v.flatMap(i => i.t === "ref" ? [i.n] : []) : [];
const ref = (v?: StepValeur) => v?.t === "ref" ? v.n : 0;

describe("Q07-b · copie de P.118, BCF de la révision avec relecture STEP indépendante de l’index", () => {
  let modele: ReturnType<typeof importerModeleNatif>["modele"];
  let preuve: PreuveAtelierBcf;
  let contenuIfc: string;
  let fichiers: Awaited<ReturnType<typeof lireZip>>;
  let proxy: NonNullable<PreuveAtelierBcf["refus"]>[number];
  let morceau: NonNullable<ReturnType<typeof bcfLireVue>>;
  beforeAll(async () => {
    const octets = readFileSync(temoin);
    expect(empreinte(octets)).toBe("590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd740a4d6285");
    const jeu = JSON.parse(octets.toString("utf8")) as JeuNatif;
    modele = importerModeleNatif(jeu).modele;
    const q02 = evaluerMursNatifs(lireLignesMursEtBaies(jeu.domains), modele);
    expect(q02.geometries.get(mur)?.niveauId).toBe("rdc");
    expect(q02.geometries.has(ne)).toBe(false);
    const avant = JSON.stringify(modele);
    contenuIfc = exporterIfc(modele, options).contenu;
    preuve = { source, ...atelierIfcAncragesBcf(modele, options) };
    const lettres = preuve.refus?.find(r => r.motif === "proxy");
    expect(lettres).toBeDefined();
    proxy = lettres!;
    expect(preuve.produits.has(proxy.objet)).toBe(false);
    expect(preuve.refus?.find(r => r.objet === ne)?.motif).toBe("mur-importe-non-qualifie");
    const dessin = appliquerLot(modele, { requestId: "q07b-mur", baseRevision: 1, contract: "atelier-commands/3", label: "Q07-b",
      commands: [{ type: "vue3d.enregistrer", params: { id: "vue-q07b", nom: "Mur témoin Q07-b", camera,
        liaisonBcf: { source, objets: [mur] } } }],
    }).etat;
    const zip = zipStocke(exporterBcf(dessin, { projet, horodatage, auteur: "Recette", champDeVision: 45, preuves: [preuve] }).fichiers);
    fichiers = await lireZip(zip);
    const xml = new Map(fichiers.map(f => [f.nom, ouvrir(f.octets)]));
    const vue = bcfLireVue(xml.get(`${sujet}/markup.bcf`)!, nom => xml.get(`${sujet}/${nom}`));
    expect(vue?.guid).toBe(pointDeVue);
    expect(xml.get("bcf.version")).toContain('VersionId="2.1"');
    expect(xml.get(`${sujet}/markup.bcf`)).not.toContain("copie-ouverture-1");
    expect(bcfProvenances(xml.get(BCF_PROVENANCE)).get(`${sujet}|${pointDeVue}`)?.source).toEqual(source);
    morceau = vue!;
    expect(empreinte(readFileSync(temoin))).toBe(empreinte(octets));
    expect(JSON.stringify(modele)).toBe(avant);
    expect(exporterIfc(modele, options).contenu).toBe(contenuIfc);
  }, 30_000);

  it("retrouve exactement le GlobalId du mur dans le STEP, son identité Fadi et son véritable niveau IFC", () => {
    const ifc = lireStep(contenuIfc);
    const guid = morceau.composants[0]!;
    expect(morceau.composants).toEqual([preuve.produits.get(mur)]);
    const produits = [...ifc.entites.values()].filter(e => str(e.attrs[0]) === guid);
    expect(produits).toHaveLength(1);
    const produit = produits[0]!;
    expect(produit.type).toBe("IFCWALL");
    const identites = [...ifc.entites.values()].filter(e => e.type === "IFCRELDEFINESBYPROPERTIES" && refs(e.attrs[4]).includes(produit.n))
      .flatMap(e => {
        const ps = ifc.entites.get(ref(e.attrs[5]));
        return ps?.type === "IFCPROPERTYSET" && str(ps.attrs[2]) === "Fadi_Identite" ? [ps] : [];
      });
    expect(identites).toHaveLength(1);
    const id = refs(identites[0]!.attrs[4]).map(n => ifc.entites.get(n)).find(p => str(p?.attrs[0]) === "Identifiant")?.attrs[2];
    expect(id).toEqual({ t: "typed", type: "IFCIDENTIFIER", v: [{ t: "str", v: mur }] });
    const liens = [...ifc.entites.values()].filter(e => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refs(e.attrs[4]).includes(produit.n));
    expect(liens).toHaveLength(1);
    expect(ifc.entites.get(ref(liens[0]!.attrs[5]))).toMatchObject({ type: "IFCBUILDINGSTOREY" });
    expect(str(ifc.entites.get(ref(liens[0]!.attrs[5]))?.attrs[2])).toBe(modele.niveaux.rdc?.nom);
    const retour = importerBcf(fichiers, 10, [preuve]);
    expect(retour.avertissements).toEqual([]);
    expect(retour.vues).toEqual([expect.objectContaining({
      camera, liaisonBcf: { source, objets: [mur], importee: { sujet, vue: morceau } },
    })]);
  });

  it("refuse l’inconnu, le même GUID sur une autre révision, le proxy et le mur NE sans réattribuer", () => {
    const entree = (guid: string) => fichiers.map(f => f.nom.endsWith("/viewpoint.bcfv") ? {
      nom: f.nom, octets: new TextEncoder().encode(bcfEcrireVue({ ...morceau, composants: [guid] })),
    } : f);
    const guidNe = preuve.refus!.find(r => r.objet === ne)!.guid;
    const ifc = lireStep(contenuIfc);
    expect([...ifc.entites.values()].filter(e => str(e.attrs[0]) === proxy.guid).map(e => e.type)).toEqual(["IFCBUILDINGELEMENTPROXY"]);
    expect([...ifc.entites.values()].filter(e => str(e.attrs[0]) === guidNe).map(e => e.type)).toEqual(["IFCWALL"]);
    for (const [guid, motif] of [["0ZZZZZZZZZZZZZZZZZZZZZ", "objet IFC inconnu"],
      [proxy.guid, "objet IFC non sémantique (proxy)"], [guidNe, "mur importé non qualifié"]] as const) {
      const importee = importerBcf(entree(guid), 10, [preuve]);
      expect(importee.vues[0]?.liaisonBcf?.objets).toEqual([]);
      expect(importee.avertissements[0]).toContain(motif);
      expect(importee.vues[0]?.liaisonBcf?.importee?.vue.composants).toEqual([guid]);
      if (guid === guidNe) {
        const vue = importee.vues[0]!;
        const relu = appliquerLot(modele, { requestId: "reexport-ne-q07b", baseRevision: 1,
          contract: "atelier-commands/3", label: "Q07-b réexport",
          commands: [{ type: "vue3d.enregistrer", params: { id: "vue-relue", nom: vue.nom, camera: vue.camera,
            liaisonBcf: vue.liaisonBcf! } }],
        }).etat;
        const archive = exporterBcf(relu, { projet, horodatage, auteur: "Recette", champDeVision: 45, preuves: [preuve] });
        expect(ouvrir(archive.fichiers.find(f => f.nom.endsWith("/markup.bcf"))!.octets)).toContain("mur importé non qualifié");
        const retrouvee = importerBcf(archive.fichiers, 10, [preuve]).vues[0];
        expect(retrouvee?.liaisonBcf?.objets).toEqual([]);
        expect(retrouvee?.liaisonBcf?.importee?.vue.composants).toEqual([guidNe]);
      }
    }
    const preuveAutre = { ...atelierIfcAncragesBcf(modele, { ...options, revision: 2 }), source: { ...source, revision: 2 } };
    expect(preuveAutre.produits.get(mur)).toBe(preuve.produits.get(mur));
    const autre = importerBcf(fichiers, 10, [preuveAutre]);
    expect(autre.vues[0]?.liaisonBcf).not.toHaveProperty("source");
    expect(autre.vues[0]?.liaisonBcf?.objets).toEqual([]);
    expect(autre.avertissements[0]).toContain("révision différente");
  });

  it("inscrit le motif d’un refus d’export, sans inscrire le mur NE parmi les composants du point de vue", () => {
    const dessin = appliquerLot(modele, { requestId: "q07b-ne", baseRevision: 1, contract: "atelier-commands/3", label: "Q07-b négatif",
      commands: [{ type: "vue3d.enregistrer", params: { id: "vue-ne", nom: "Mur NE", camera,
        liaisonBcf: { source, objets: [ne] } } }],
    }).etat;
    const refus = exporterBcf(dessin, { projet, horodatage, auteur: "Recette", champDeVision: 45, preuves: [preuve] });
    expect(refus.sujets).toBe(1);
    expect(ouvrir(refus.fichiers.find(f => f.nom.endsWith("/markup.bcf"))!.octets)).toContain("Liaison IFC non résolue : mur importé non qualifié.");
    expect(ouvrir(refus.fichiers.find(f => f.nom.endsWith("/viewpoint.bcfv"))!.octets)).not.toContain("<Components");
  });
});
