import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "../commandes/index.js";
import { vues3D } from "../commandes/vues3d.js";
import { m, pt } from "../unites.js";
import { atelierIfcProduitsBcf, exporterIfc } from "./ifc.js";
import { empreinteDe } from "../documents/empreinte.js";
import { modeleVide } from "../modele.js";
import { bcfComposantsAvecRecus, crc32, exporterBcf, guidStable, importerBcf, lireZip, zipStocke } from "./bcf.js";

const lot = (commands: Commande[], id = "r") => ({ requestId: id, baseRevision: 0, contract: CONTRAT_COMMANDES, label: id, commands });
const enc = new TextEncoder();
const options = { projet: { id: "p1", nom: "Maison <A&B>" }, horodatage: "2026-10-05T10:00:00Z", auteur: "revue@exemple.fr", champDeVision: 45 };
const etat = () =>
  appliquerLot(modeleVide(), lot([
    { type: "niveau.creer", params: { id: "n", nom: "R", elevation: 0, hauteur: 3 } },
    { type: "vue3d.enregistrer", params: { id: "v1", nom: "Façade & entrée", camera: { position: { x: 10, y: -10, z: 5 }, cible: { x: 0, y: 0, z: 1 } }, annotations: [{ position: { x: 1, y: 2, z: 3 }, texte: "Garde-corps < 1 m ?" }] } },
    { type: "vue3d.enregistrer", params: { id: "v2", nom: "Dessus", camera: { position: { x: 0, y: 0, z: 30 }, cible: { x: 0, y: 0.01, z: 0 } } } },
  ])).etat;

describe("archive ZIP (D-097)", () => {
  it("CRC-32 de référence ; écriture stockée relue ; entrée compressée relue par le décompresseur fourni", async () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
    const z = zipStocke([{ nom: "a.txt", octets: enc.encode("bonjour") }, { nom: "dossier/é.xml", octets: enc.encode("<x/>") }]);
    const lus = await lireZip(z);
    expect(lus.map((f) => [f.nom, new TextDecoder().decode(f.octets)])).toEqual([["a.txt", "bonjour"], ["dossier/é.xml", "<x/>"]]);
    // Entrée « deflate » : on remplace les données et la méthode d'une archive écrite à la main.
    const brut = enc.encode("texte compressé ".repeat(20));
    const comp = deflateRawSync(brut);
    const nom = enc.encode("c.txt");
    const local = new Uint8Array(30 + nom.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, 8, true); lv.setUint32(14, crc32(brut), true); lv.setUint32(18, comp.length, true); lv.setUint32(22, brut.length, true); lv.setUint16(26, nom.length, true); local.set(nom, 30);
    const central = new Uint8Array(46 + nom.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 8, true); cv.setUint32(16, crc32(brut), true); cv.setUint32(20, comp.length, true); cv.setUint32(24, brut.length, true); cv.setUint16(28, nom.length, true); cv.setUint32(42, 0, true); central.set(nom, 46);
    const fin = new Uint8Array(22);
    const fv = new DataView(fin.buffer);
    fv.setUint32(0, 0x06054b50, true); fv.setUint16(8, 1, true); fv.setUint16(10, 1, true); fv.setUint32(12, central.length, true); fv.setUint32(16, local.length + comp.length, true);
    const archive = new Uint8Array([...local, ...comp, ...central, ...fin]);
    await expect(lireZip(archive)).rejects.toThrow(/décompresseur/);
    const ok = await lireZip(archive, async (b) => new Uint8Array(inflateRawSync(b)));
    expect(new TextDecoder().decode(ok[0]!.octets)).toBe("texte compressé ".repeat(20));
    await expect(lireZip(enc.encode("pas une archive"))).rejects.toThrow(/illisible/);
  });
});

describe("échange BCF 2.1 (D-097, DA-17-16)", () => {
  it("export : version, projet, un sujet par vue 3D (titre échappé, caméra, commentaires avec le point) ; GUID stables", () => {
    const e = etat();
    const { fichiers, sujets } = exporterBcf(e, options);
    expect(sujets).toBe(2);
    const noms = fichiers.map((f) => f.nom);
    expect(noms).toContain("bcf.version");
    expect(noms).toContain("project.bcfp");
    const g1 = guidStable("vue3d|p1|v1");
    expect(g1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(guidStable("vue3d|p1|v1")).toBe(g1);
    const markup = new TextDecoder().decode(fichiers.find((f) => f.nom === `${g1}/markup.bcf`)!.octets);
    expect(markup).toContain("<Title>Façade &amp; entrée</Title>");
    expect(markup).toContain("Garde-corps &lt; 1 m ? [point 1 ; 2 ; 3 m, repère local]");
    const pdv = new TextDecoder().decode(fichiers.find((f) => f.nom === `${g1}/viewpoint.bcfv`)!.octets);
    expect(pdv).toContain("<CameraViewPoint><X>10</X><Y>-10</Y><Z>5</Z></CameraViewPoint>");
    expect(pdv).toContain("<FieldOfView>45</FieldOfView>");
    expect(new TextDecoder().decode(fichiers.find((f) => f.nom === "project.bcfp")!.octets)).toContain("Maison &lt;A&amp;B&gt;");
    expect(exporterBcf(modeleVide(), options).sujets).toBe(0);
  });

  it("aller-retour : vues relues (caméra, cible sur la direction de visée, annotations et leurs points) puis enregistrables", async () => {
    const e = etat();
    const lus = await lireZip(zipStocke(exporterBcf(e, options).fichiers));
    const { vues, avertissements } = importerBcf(lus, 10);
    expect(avertissements).toEqual([]);
    const facade = vues.find((v) => v.nom === "Façade & entrée")!;
    expect(facade.camera.position).toEqual({ x: 10, y: -10, z: 5 });
    const d = Math.hypot(10, 10, 4);
    expect(facade.camera.cible.x).toBeCloseTo(10 - (10 / d) * 10, 5);
    expect(facade.annotations).toEqual([{ texte: "Garde-corps < 1 m ?", position: { x: 1, y: 2, z: 3 } }]);
    const r = appliquerLot(modeleVide(), lot(vues.map((v) => ({ type: "vue3d.enregistrer", params: { nom: v.nom, camera: v.camera, ...(v.annotations.length ? { annotations: v.annotations } : {}) } })), "i"));
    expect(vues3D(r.etat).map((v) => v.nom)).toEqual(["Dessus", "Façade & entrée"]);
  });

  it("BCF d'un autre outil : caméra orthogonale, objets désignés, commentaire sans point, sujet sans point de vue", () => {
    const f = (nom: string, xml: string) => ({ nom, octets: enc.encode(xml) });
    const { vues, avertissements } = importerBcf([
      f("bcf.version", `<Version VersionId="2.1"/>`),
      f("A/markup.bcf", `<Markup><Topic Guid="a"><Title>Conflit gaine</Title></Topic><Comment Guid="c1"><Date>2026</Date><Author>x</Author><Comment>Déplacer la gaine</Comment></Comment><Viewpoints Guid="v"><Viewpoint>vue.bcfv</Viewpoint></Viewpoints></Markup>`),
      f("A/vue.bcfv", `<VisualizationInfo><Components><Selection><Component IfcGuid="0abc"/></Selection></Components><OrthogonalCamera><CameraViewPoint><X>0</X><Y>0</Y><Z>20</Z></CameraViewPoint><CameraDirection><X>0</X><Y>0</Y><Z>-2</Z></CameraDirection><CameraUpVector><X>0</X><Y>1</Y><Z>0</Z></CameraUpVector><ViewToWorldScale>30</ViewToWorldScale></OrthogonalCamera></VisualizationInfo>`),
      f("B/markup.bcf", `<Markup><Topic Guid="b"><Title>Sans vue</Title></Topic></Markup>`),
    ]);
    expect(vues).toHaveLength(1);
    expect(vues[0]!.camera.cible).toEqual({ x: 0, y: 0, z: 10 });
    expect(vues[0]!.annotations).toEqual([{ texte: "Déplacer la gaine", position: { x: 0, y: 0, z: 10 } }]);
    expect(avertissements.join(" | ")).toMatch(/orthogonale.*Components|Components.*orthogonale/s);
    expect(avertissements.join(" | ")).toMatch(/Sans vue.*point de vue absent/);
  });
});

describe("LOD-5 Atelier · produit IFC, sujet et révision sauvegardée", () => {
  const source = { flux: "atelier" as const, projet: "p1", modele: "incarnation1", revision: 12 };
  const pos = { x: 2, y: -3, z: 5 }, cible = { x: 0, y: 0, z: 0 };
  const base = () => appliquerLot(modeleVide(), lot([
    { type: "niveau.creer", params: { id: "n", nom: "R", elevation: 0, hauteur: 3 } },
    { type: "mur.tracer", params: { id: "mur", nom: "Mur", niveauId: "n", a: pt(1, 1), b: pt(3, 1), epaisseur: m(0.2), hauteur: m(3) } },
    { type: "vue3d.enregistrer", params: { id: "v1", nom: "Vue mur", camera: { position: pos, cible }, liaisonBcf: { source, objets: ["mur"] } } },
  ])).etat;

  it("relit le GlobalId IFC exact, préserve le sujet et la cible après sauvegarde d'une vue importée", async () => {
    const e = base();
    const opt = { projet: { id: "p1", nom: "Projet", code: "P" }, revision: 12, horodatage: options.horodatage };
    const ifc = exporterIfc(e, opt).contenu;
    const g = /IFCWALL\('([^']+)'/.exec(ifc)?.[1];
    const produits = atelierIfcProduitsBcf(e, opt);
    expect(produits.get("mur")).toBe(g);
    const preuves = [{ source, produits }];
    const f = await lireZip(zipStocke(exporterBcf(e, { ...options, preuves }).fichiers));
    const repris = importerBcf(f, 10, preuves);
    expect(repris.avertissements).toEqual([]);
    expect(repris.vues[0]).toMatchObject({ camera: { position: pos, cible }, liaisonBcf: { objets: ["mur"], source,
      importee: { sujet: guidStable("vue3d|p1|v1"), vue: { composants: [g] } } } });
    const r = appliquerLot(modeleVide(), lot([{ type: "vue3d.enregistrer", params: {
      nom: repris.vues[0]!.nom, camera: repris.vues[0]!.camera, liaisonBcf: repris.vues[0]!.liaisonBcf,
    } }], "r-bcf")).etat;
    const relu = importerBcf(exporterBcf(r, { ...options, preuves }).fichiers, 10, preuves).vues[0]!;
    expect(relu.liaisonBcf).toEqual(repris.vues[0]!.liaisonBcf);
    expect(relu.camera.cible).toEqual(cible);
  });
  it("sujet rattaché au noyau d'ascenseur : le GUID est celui de son IfcElementAssembly, relu sur la même révision seulement", async () => {
    const gaine = [pt(1, 1), pt(3, 1), pt(3, 2.5), pt(1, 2.5)];
    const murs = appliquerLot(base(), lot([
      { type: "niveau.creer", params: { id: "milieu", nom: "R+1", elevation: 3, hauteur: 3 } },
      { type: "niveau.creer", params: { id: "haut", nom: "R+2", elevation: 6, hauteur: 3 } },
      { type: "dalle.creer", params: { id: "dalle", nom: "Dalle", niveauId: "milieu", contour: [pt(0, 0), pt(6, 0), pt(6, 5), pt(0, 5)], trous: [gaine], epaisseur: m(0.25) } },
      { type: "objet.creer", params: { id: "gaine", classe: "espace", niveauId: "n", params: { polygones: [{ contour: gaine, trous: [] }], nom: "Gaine", niveauHautId: "haut" } } },
      { type: "noyau.ascenseur.enregistrer", params: { nom: "Noyau", gaineId: "gaine", murIds: ["mur"], tremies: [{ dalleId: "dalle", empreinteContour: empreinteDe(gaine) }] } },
    ], "r-noyau")).etat;
    const noyau = Object.values(murs.objets).find((o) => o.classe === "noyau:ascenseur")!.id;
    const e = appliquerLot(murs, lot([
      { type: "vue3d.enregistrer", params: { id: "v1", nom: "Vue noyau", camera: { position: pos, cible }, liaisonBcf: { source, objets: [noyau] } } },
    ], "r-vue")).etat;
    const opt = { projet: { id: "p1", nom: "Projet", code: "P" }, revision: 12, horodatage: options.horodatage };
    const produits = atelierIfcProduitsBcf(e, opt);
    const g = /IFCELEMENTASSEMBLY\('([^']+)'/.exec(exporterIfc(e, opt).contenu)?.[1];
    expect(g).toBeDefined();
    expect(produits.get(noyau)).toBe(g);
    const f = await lireZip(zipStocke(exporterBcf(e, { ...options, preuves: [{ source, produits }] }).fichiers));
    expect(importerBcf(f, 10, [{ source, produits }])).toMatchObject({ avertissements: [], vues: [{ liaisonBcf: { objets: [noyau], source, importee: { vue: { composants: [g] } } } }] });
    expect(importerBcf(f, 10, [{ source: { ...source, revision: 13 }, produits }]).vues[0]!.liaisonBcf?.objets).toEqual([]);
  });
  it("révision absente, différente ou incarnation différente : garde la vue et ne rattache rien", () => {
    const e = base();
    const produits = atelierIfcProduitsBcf(e, { projet: { id: "p1", nom: "Projet", code: "P" }, revision: 12, horodatage: options.horodatage });
    const r = exporterBcf(e, { ...options, preuves: [{ source, produits }] }).fichiers;
    for (const preuves of [[], [{ source: { ...source, revision: 13 }, produits }], [{ source: { ...source, modele: "autre" }, produits }]]) {
      const lu = importerBcf(r, 10, preuves);
      expect(lu.vues[0]!.liaisonBcf).toMatchObject({ objets: [] });
      expect(lu.vues[0]!.liaisonBcf?.source).toBeUndefined();
      expect(lu.avertissements.join()).toContain("liaison IFC non résolue");
    }
    const inconnu = importerBcf(r, 10, [{ source, produits: new Map() }]);
    expect(inconnu.vues[0]!.liaisonBcf).toMatchObject({ objets: [], source });
    // Réexport : le GUID reçu et inconnu de la révision est réécrit tel quel, sans liaison native.
    const posee = appliquerLot(modeleVide(), lot([{ type: "vue3d.enregistrer", params: { nom: inconnu.vues[0]!.nom, camera: inconnu.vues[0]!.camera, liaisonBcf: inconnu.vues[0]!.liaisonBcf } }], "r-inc")).etat;
    const reexport = importerBcf(exporterBcf(posee, { ...options, preuves: [{ source, produits: new Map() }] }).fichiers, 10, []);
    expect(reexport.vues[0]!.liaisonBcf?.importee?.vue.composants).toEqual(inconnu.vues[0]!.liaisonBcf?.importee?.vue.composants);
    expect(inconnu.vues[0]!.liaisonBcf?.importee?.vue.composants.length).toBeGreaterThan(0);
    expect(inconnu.avertissements.join()).toContain("objet IFC inconnu");
    // Même GUID porté par deux produits : ambigu, nommé comme tel (pas « inconnu »), rien n'est rattaché.
    const g0 = [...produits.values()][0]!;
    const doubles = new Map([...produits, ["double-natif", g0]]);
    const ambigu = importerBcf(r, 10, [{ source, produits: doubles }]);
    expect(ambigu.avertissements.join()).toContain(`objet IFC ambigu, porté par plusieurs produits (${g0})`);
    expect(ambigu.avertissements.join()).not.toContain(`objet IFC inconnu (${g0})`);
    expect(exporterBcf(e, options).fichiers.map(f => f.nom)).not.toContain("fadi/bcf-revisions.json");
  });
  it("réexport : un GUID porté par deux produits (ambigu, non résolu) reste réécrit, comme un GUID inconnu", () => {
    const produits = new Map([["a", "0AbCdEFGhIJkLMnOPqRsTu"], ["b", "0AbCdEFGhIJkLMnOPqRsTu"], ["c", "1AbCdEFGhIJkLMnOPqRsTu"]]);
    expect(bcfComposantsAvecRecus(["1AbCdEFGhIJkLMnOPqRsTu"], produits, ["0AbCdEFGhIJkLMnOPqRsTu", "1AbCdEFGhIJkLMnOPqRsTu", "2AbCdEFGhIJkLMnOPqRsTu"]))
      .toEqual(["1AbCdEFGhIJkLMnOPqRsTu", "0AbCdEFGhIJkLMnOPqRsTu", "2AbCdEFGhIJkLMnOPqRsTu"]);
  });
  it("sujet identifié à plusieurs points de vue : refusé explicitement, jamais dupliqué au rejeu", () => {
    const e = base();
    const r = exporterBcf(e, options).fichiers;
    const enc = new TextEncoder(), dec = new TextDecoder();
    const double = r.map((f) => f.nom.endsWith("markup.bcf")
      ? { ...f, octets: enc.encode(dec.decode(f.octets).replace(/(<Viewpoints[\s\S]*?<\/Viewpoints>)/, "$1$1")) } : f);
    for (let k = 0; k < 2; k++) {
      const lu = importerBcf(double, 10, []);
      expect(lu.vues).toHaveLength(0);
      expect(lu.avertissements.join()).toContain("point de vue multiple ou non relié");
    }
  });
  it("vue importée mise à jour : sujet et point de vue gardés, caméra reçue réécrite seulement si la vue n'a pas bougé", () => {
    const e = base();
    const produits = atelierIfcProduitsBcf(e, { projet: { id: "p1", nom: "Projet", code: "P" }, revision: 12, horodatage: options.horodatage });
    const preuves = [{ source, produits }];
    const repris = importerBcf(exporterBcf(e, { ...options, preuves }).fichiers, 10, preuves).vues[0]!;
    const sujet = repris.liaisonBcf!.importee!.sujet;
    const poser = (camera: typeof repris.camera) => appliquerLot(modeleVide(), lot([{ type: "vue3d.enregistrer", params: {
      nom: repris.nom, camera, liaisonBcf: repris.liaisonBcf,
    } }], "r-maj")).etat;
    const tel = importerBcf(exporterBcf(poser(repris.camera), { ...options, preuves }).fichiers, 10, preuves).vues[0]!;
    expect(tel.liaisonBcf?.importee).toEqual(repris.liaisonBcf!.importee);
    const deplacee = { position: { ...repris.camera.position, x: repris.camera.position.x + 1 }, cible: { ...repris.camera.cible, x: repris.camera.cible.x + 1 } };
    const maj = importerBcf(exporterBcf(poser(deplacee), { ...options, preuves }).fichiers, 10, preuves).vues[0]!;
    expect(maj.liaisonBcf?.importee?.sujet).toBe(sujet);
    expect(maj.liaisonBcf?.importee?.vue.guid).toBe(repris.liaisonBcf!.importee!.vue.guid);
    expect(maj.camera.position.x).toBeCloseTo(deplacee.position.x, 6);
  });
});
