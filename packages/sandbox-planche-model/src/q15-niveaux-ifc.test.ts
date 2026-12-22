/**
 * LOD-0, Q15 · Niveau Planche : l'étage IFC d'origine d'un niveau importé (GlobalId de l'IfcBuildingStorey) est gardé
 * dans le document, relu après enregistrement et réutilisé à l'export ; la hauteur importée dit sa provenance
 * (« deduite » de l'étage suivant, « non-evaluee » pour le dernier). Un niveau créé dans la Planche, ou un document
 * ancien sans ce champ, s'exporte comme avant (GlobalId dérivé de l'identifiant du niveau).
 */
import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { globalIdsNiveaux, guidIfc } from "./echanges-ifc.js";
import { type Modele, modeleVide } from "./geometrie-libre.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { ajouterNiveau, estNiveau, modifierNiveau, niveauxTries, objetsDuNiveau, supprimerNiveau } from "./niveaux.js";

const DATE = new Date("2026-12-20T00:00:00Z");
const GID = { ss: "3GRavxdLR3f3H7DUhY06wh", rdc: "2YN8r82kK5e6XXgIljUrzc", r1: "0f0doFU8AizDTwZkPdKsrF" } as const;
const MURS = { ss: "1W000000000000000000ss", rdc: "1W00000000000000000rdc" } as const;

/** Trois étages (sous-sol, rez, R+1) en mètres ; un mur extrudé contenu dans le sous-sol, un autre dans le rez. */
const IFC = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');
FILE_NAME('q15.ifc','2026-12-20T00:00:00',(''),(''),'Q15','Q15','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P00000000000000000q15',$,'Q15',$,$,$,$,(#5),#2);
#9=IFCLOCALPLACEMENT($,#4);
#10=IFCCARTESIANPOINT((0.,0.,-3.2));
#11=IFCAXIS2PLACEMENT3D(#10,$,$);
#12=IFCLOCALPLACEMENT(#9,#11);
#13=IFCBUILDINGSTOREY('${GID.ss}',$,'Sous-sol technique',$,$,#12,$,$,.ELEMENT.,-3.2);
#14=IFCBUILDINGSTOREY('${GID.rdc}',$,'RDC',$,$,#9,$,$,.ELEMENT.,0.);
#15=IFCCARTESIANPOINT((0.,0.,3.2));
#16=IFCAXIS2PLACEMENT3D(#15,$,$);
#17=IFCLOCALPLACEMENT(#9,#16);
#18=IFCBUILDINGSTOREY('${GID.r1}',$,'R+1',$,$,#17,$,$,.ELEMENT.,3.2);
#20=IFCCARTESIANPOINT((2.,0.5));
#21=IFCAXIS2PLACEMENT2D(#20,$);
#22=IFCRECTANGLEPROFILEDEF(.AREA.,$,#21,4.,0.2);
#23=IFCDIRECTION((0.,0.,1.));
#24=IFCEXTRUDEDAREASOLID(#22,#4,#23,2.5);
#25=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#24));
#26=IFCPRODUCTDEFINITIONSHAPE($,$,(#25));
#27=IFCWALL('${MURS.ss}',$,'Mur sous-sol',$,$,#12,#26,$,.NOTDEFINED.);
#28=IFCWALL('${MURS.rdc}',$,'Mur rez',$,$,#9,#26,$,.NOTDEFINED.);
#29=IFCRELCONTAINEDINSPATIALSTRUCTURE('0C00000000000000000q15',$,$,$,(#27),#13);
#30=IFCRELCONTAINEDINSPATIALSTRUCTURE('0C00000000000000000q16',$,$,$,(#28),#14);
ENDSEC;
END-ISO-10303-21;
`;

const importer = (m: Modele = modeleVide()) => importerIfcStructure(m, lireIfcStructure(IFC), { niveaux: true, trame: false, georef: false }, "q15.ifc");
/** Niveaux du plus bas au plus haut. */
const montants = (m: Modele) => [...niveauxTries(m)].reverse();
/** GlobalId des occurrences rattachées à un niveau, lus sur l'identité IFC de l'occurrence (jamais sur le nom). */
const globalIdsObjets = (m: Modele, niveau: string) =>
  objetsDuNiveau(m, niveau).map((o) => m.racine.occurrences[o]?.ifc?.globalId).sort();

describe("Q15 · niveau Planche : étage IFC d'origine", () => {
  it("l'import garde le GlobalId de chaque étage et la provenance de sa hauteur", () => {
    const r = importer();
    expect(r.niveaux).toBe(3);
    const n = montants(r.modele);
    expect(n.map((x) => [x.nom, x.altitude, x.ifc])).toEqual([
      ["Sous-sol technique", -3.2, { globalId: GID.ss, hauteur: "deduite" }],
      ["RDC", 0, { globalId: GID.rdc, hauteur: "deduite" }],
      ["R+1", 3.2, { globalId: GID.r1, hauteur: "non-evaluee" }],
    ]);
    expect(n.map((x) => x.hauteur).slice(0, 2)).toEqual([3.2, 3.2]);
    expect(globalIdsObjets(r.modele, n[0]!.id)).toEqual([MURS.ss]);
    expect(globalIdsObjets(r.modele, n[1]!.id)).toEqual([MURS.rdc]);
    expect(objetsDuNiveau(r.modele, n[2]!.id)).toEqual([]);
  });

  it("enregistrement puis réouverture : mêmes identifiants, même étage d'origine, mêmes rattachements", () => {
    const m = importer().modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
    expect(relu).not.toBeNull();
    expect(relu!.annotations?.niveaux).toEqual(m.annotations?.niveaux);
    for (const n of montants(m)) expect(globalIdsObjets(relu!, n.id)).toEqual(globalIdsObjets(m, n.id));
  });

  it("l'export réutilise le GlobalId source ; la relecture retrouve étages, élévations et objets contenus par ID", () => {
    const m = lireModelePlanche(JSON.parse(JSON.stringify(importer().modele)))!;
    const x = exporterIfcStructure(m, { schema: "IFC4", georef: false, nom: "Q15", maintenant: DATE, reference: null });
    const l = lireIfcStructure(x.contenu);
    expect(l.etages.map((e) => [e.globalId, e.altitude])).toEqual([[GID.ss, -3.2], [GID.rdc, 0], [GID.r1, 3.2]]);
    const contenus = (g: string) => l.objets.filter((o) => o.etage === g).map((o) => o.globalId).sort();
    expect(contenus(GID.ss)).toEqual([MURS.ss]);
    expect(contenus(GID.rdc)).toEqual([MURS.rdc]);
    expect(contenus(GID.r1)).toEqual([]);
  });

  it("document ancien ou niveau créé dans la Planche : GlobalId dérivé de l'identifiant, comme avant", () => {
    const a = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
    if (!a.ok) throw new Error(a.erreur);
    expect(a.modele.annotations?.niveaux?.[a.id]?.ifc).toBeUndefined();
    const ancien = lireModelePlanche(JSON.parse(JSON.stringify(a.modele)))!;
    const l = lireIfcStructure(exporterIfcStructure(ancien, { schema: "IFC4", georef: false, nom: "Ancien", maintenant: DATE, reference: null }).contenu);
    expect(l.etages.map((e) => e.globalId)).toEqual([guidIfc(`niveau|${a.id}`)]);
  });

  it("un second import du même fichier ne duplique pas les GlobalId d'étage", () => {
    const m = importer(importer().modele).modele;
    const portes = Object.values(m.annotations?.niveaux ?? {}).flatMap((n) => (n.ifc ? [n.ifc.globalId] : []));
    expect(portes.sort()).toEqual([GID.ss, GID.rdc, GID.r1].sort());
    const l = lireIfcStructure(exporterIfcStructure(m, { schema: "IFC4", georef: false, nom: "Double", maintenant: DATE, reference: null }).contenu);
    expect(new Set(l.etages.map((e) => e.globalId)).size).toBe(6);
  });

  it("réimporter l'export d'une Planche : jamais deux étages de même identité, dans les deux sens", () => {
    const exporter = (m: Modele) => lireIfcStructure(exporterIfcStructure(m, { schema: "IFC4", georef: false, nom: "Aller", maintenant: DATE, reference: null }).contenu);
    const choix = { niveaux: true, trame: false, georef: false };
    const natif = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
    if (!natif.ok) throw new Error(natif.erreur);
    const lu = exporter(natif.modele);
    const source = lu.etages[0]!.globalId;
    // Dans la Planche d'origine : le niveau d'origine garde son identité, le niveau importé en a une autre.
    const memePlanche = importerIfcStructure(natif.modele, lu, choix, "aller.ifc").modele;
    expect(Object.values(memePlanche.annotations!.niveaux!).filter((n) => n.ifc)).toEqual([]);
    expect(new Set(exporter(memePlanche).etages.map((e) => e.globalId)).size).toBe(2);
    // Dans une autre Planche dont un niveau, créé après, reçoit le même identifiant interne que la source.
    const n = Object.values(importerIfcStructure(modeleVide(), lu, choix, "aller.ifc").modele.annotations!.niveaux!)[0]!;
    const ids = globalIdsNiveaux([{ ...n, id: "importe" }, { id: natif.id }]);
    expect(ids.get("importe")).toBe(source);
    expect(ids.get(natif.id)).not.toBe(source);
  });

  it("réimporter son propre export après un étage ajouté : chaque étage garde une identité, l'export reste possible", () => {
    const ajouter = (m: Modele, nom: string, altitude: number) => {
      const r = ajouterNiveau(m, { nom, altitude, hauteur: 3 });
      if (!r.ok) throw new Error(r.erreur);
      return r;
    };
    const contenu = (m: Modele) => exporterIfcStructure(m, { schema: "IFC4", georef: false, nom: "Retour", maintenant: DATE, reference: null }).contenu;
    const recevoir = (m: Modele, c: string) => importerIfcStructure(m, lireIfcStructure(c), { niveaux: true, trame: false, georef: false }, "retour.ifc").modele;
    // Planche A : le premier niveau est supprimé, le suivant s'appelle n2. Planche B l'importe puis ajoute son propre n2.
    const essai = ajouter(modeleVide(), "Essai", 0);
    const vide = supprimerNiveau(essai.modele, essai.id);
    if (!vide.ok) throw new Error(vide.erreur);
    const a = ajouter(vide.modele, "Rez", 0).modele;
    let b = ajouter(recevoir(modeleVide(), contenu(a)), "R+1", 3).modele;
    for (let tour = 1; tour <= 3; tour++) {
      b = recevoir(b, contenu(b));
      const ids = lireIfcStructure(contenu(b)).etages.map((e) => e.globalId);
      expect(ids).toHaveLength(2 ** (tour + 1));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("une identité prise n'est jamais réattribuée, quel que soit l'ordre des niveaux", () => {
    const derive = guidIfc("niveau|n2");
    const second = guidIfc("niveau|n2|planche");
    const niveaux = [{ id: "n1", ifc: { globalId: derive } }, { id: "n2" }, { id: "n3", ifc: { globalId: second } }];
    const ids = globalIdsNiveaux(niveaux);
    expect(ids.get("n1")).toBe(derive);
    expect(ids.get("n3")).toBe(second);
    expect(new Set(ids.values()).size).toBe(3);
    expect(Object.fromEntries(globalIdsNiveaux([...niveaux].reverse()))).toEqual(Object.fromEntries(ids));
  });

  it("modifier un niveau importé garde son étage ; une hauteur changée devient déclarée", () => {
    const m = importer().modele;
    const ss = montants(m)[0]!;
    const meme = modifierNiveau(m, ss.id, { nom: "SS", altitude: ss.altitude, hauteur: ss.hauteur });
    if (!meme.ok) throw new Error(meme.erreur);
    expect(meme.modele.annotations?.niveaux?.[ss.id]?.ifc).toEqual({ globalId: GID.ss, hauteur: "deduite" });
    const autre = modifierNiveau(m, ss.id, { nom: ss.nom, altitude: ss.altitude, hauteur: 3 });
    if (!autre.ok) throw new Error(autre.erreur);
    expect(autre.modele.annotations?.niveaux?.[ss.id]?.ifc).toEqual({ globalId: GID.ss });
  });

  it("un étage d'origine mal formé est refusé à la lecture du document", () => {
    const base = { id: "n1", nom: "Rez", altitude: 0, hauteur: 3 };
    expect(estNiveau("n1", { ...base, ifc: { globalId: GID.rdc } })).toBe(true);
    expect(estNiveau("n1", { ...base, ifc: { globalId: "court" } })).toBe(false);
    expect(estNiveau("n1", { ...base, ifc: { globalId: GID.rdc, hauteur: "3 m" } })).toBe(false);
    expect(estNiveau("n1", { ...base, ifc: { globalId: GID.rdc, nom: "RDC" } })).toBe(false);
  });
});
