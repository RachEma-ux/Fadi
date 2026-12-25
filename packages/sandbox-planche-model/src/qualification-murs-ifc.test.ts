import { describe, expect, it } from "vitest";
import { echelle, modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, transformer, translation } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { poserBaie } from "./baies.js";
import { poserMurs } from "./murs.js";
import { maillageDuSolide, translaterMaillage, volumeDuMaillage } from "./maillage.js";
import { v3 } from "./vecteur.js";
import { guidIfc } from "./echanges-ifc.js";
import { exporterIfcStructure, SCHEMAS_IFC } from "./ifc-structure.js";
import { qualifierMursIfc, qualifierMurRelu, type PreuveMurIfc } from "./qualification-murs-ifc.js";

function temoin() {
  const rez = ajouterNiveau(modeleVide(), { nom: "Témoin", altitude: 2, hauteur: 4 });
  if (!rez.ok) throw new Error("niveau");
  const a = v3(10, 7, 2), b = v3(13, 11, 2);
  const mur = poserMurs(rez.modele, [[a, b]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!mur.ok) throw new Error("mur");
  const occurrence = Object.values(mur.modele.annotations!.murs!)[0]!.occurrence;
  const modele = rattacherOccurrencesNiveau(mur.modele, [occurrence], rez.id).modele;
  const identite = { planche: "test", revision: 7, occurrence, niveau: rez.id, globalId: "0".repeat(22) };
  const preuve: PreuveMurIfc = { ...identite, piece: "Témoin synthétique", unite: "m", repere: "local",
    axe: [a, b], epaisseurM: 0.2, hauteurM: 2.5, alignement: "axe", nature: "mur" };
  return { modele, identite, preuve, corps: maillageDuSolide(modele, occurrence) };
}

describe("LOD-P2 · mur Planche", () => {
  const { identite, preuve, corps } = temoin();
  const lire = (p: Partial<PreuveMurIfc>) => qualifierMurRelu(identite, corps, [{ ...preuve, ...p }]);
  it("contrôle un mur oblique surélevé sans utiliser la hauteur d’étage", () => {
    expect(lire({})).toMatchObject({ axe: preuve.axe, epaisseurM: 0.2, hauteurM: 2.5, volumeM3: 2.5, motifs: [] });
  });
  it("conserve les motifs Q02 sans promotion des murs non qualifiés", () => {
    expect(lire({ alignement: null, nature: null })).toMatchObject({ axe: null, epaisseurM: null, hauteurM: null,
      volumeM3: null, motifs: ["alignement-NE", "nature-NE"] });
    expect(qualifierMurRelu(identite, corps, [])).toMatchObject({ volumeM3: null, axe: null, motifs: ["identite-NE"] });
  });
  it("ne remplace aucune cote absente ou invalide par celle du solide", () => {
    for (const axe of [null, [v3(0,0,0), v3(0,0,0)] as const, [v3(0,0,0), v3(1,0,2)] as const]) {
      expect(lire({ axe })).toMatchObject({ axe: null, volumeM3: null, motifs: ["axe-NE"] });
    }
    for (const v of [null, 0, -1, NaN, Infinity]) {
      expect(lire({ epaisseurM: v })).toMatchObject({ epaisseurM: null, hauteurM: 2.5, volumeM3: null, motifs: ["epaisseur-NE"] });
      expect(lire({ hauteurM: v })).toMatchObject({ hauteurM: null, epaisseurM: 0.2, volumeM3: null, motifs: ["hauteur-NE"] });
    }
    expect(lire({ unite: "mm" }).motifs).toEqual(["axe-NE", "epaisseur-NE", "hauteur-NE"]);
    expect(lire({ repere: "géographique" }).axe).toBeNull();
  });
  it("refuse l’ambiguïté et les preuves d’une autre occurrence, pièce ou révision", () => {
    for (const p of [{ revision: 6 }, { niveau: "autre" }, { planche: "autre" }, { occurrence: "autre" },
      { globalId: "autre" }, { piece: " " }]) expect(lire(p).motifs).toEqual(["identite-NE"]);
    expect(qualifierMurRelu(identite, corps, [preuve, preuve]).volumeM3).toBeNull();
  });
  it.each(SCHEMAS_IFC)("%s : un niveau renommé à l'export par un étage reçu garde ses murs qualifiables", (schema) => {
    const { modele, identite: id } = temoin();
    const autre = ajouterNiveau(modele, { nom: "Reçu", altitude: 9, hauteur: 3 });
    if (!autre.ok) throw new Error("niveau");
    // L'étage reçu porte déjà l'identifiant dérivé du niveau du mur : l'export en donne un autre à ce niveau.
    const m = modifierAnnotations(autre.modele, (a) => { a.niveaux[autre.id] = { ...a.niveaux[autre.id]!, ifc: { globalId: guidIfc(`niveau|${id.niveau}`) } }; }).modele;
    const fichier = exporterIfcStructure(m, { schema, georef: false, reference: null, nom: "Témoin", maintenant: new Date("2026-12-20T00:00:00Z") });
    const [ligne] = qualifierMursIfc(m, fichier, { planche: "test", revision: 7 }, []);
    expect(ligne!.motifs).toEqual(["identite-NE"]);
    expect(ligne!.globalId).not.toBeNull();
  });
  it("ne reporte pas la preuve sur une autre instance du même solide", () => {
    const copie = { ...identite, occurrence: "copie", globalId: "1".repeat(22) };
    expect(qualifierMurRelu(copie, corps, [preuve])).toMatchObject({ volumeM3: null, motifs: ["identite-NE"] });
  });
  it("refuse deux abouts en biais même si leurs écarts de volume se compensent", () => {
    const positions = corps.positions.slice();
    for (let i = 0; i < positions.length; i += 3) {
      const t = (positions[i + 1]! - 7) * 0.6 - (positions[i]! - 10) * 0.8;
      positions[i] = positions[i]! + 0.6 * t;
      positions[i + 1] = positions[i + 1]! + 0.8 * t;
    }
    const biais = { ...corps, positions };
    expect(volumeDuMaillage(biais)).toBeCloseTo(volumeDuMaillage(corps), 8);
    expect(qualifierMurRelu(identite, biais, [preuve])).toMatchObject({
      volumeM3: null, motifs: ["corps-ifc-non-concordant"],
    });
  });
  it("ne chiffre pas un mur percé à partir du seul prisme brut", () => {
    const { modele } = temoin();
    const baie = poserBaie(modele, Object.keys(modele.annotations!.murs!)[0]!, {
      genre: "fenetre", distance: 1, largeur: 1, hauteur: 1, allege: 1, vantaux: 1, main: "gauche", cote: "gauche",
    });
    if (!baie.ok) throw new Error(baie.erreur);
    const occurrence = Object.values(baie.modele.annotations!.murs!)[0]!.occurrence;
    const id = { ...identite, occurrence };
    const r = qualifierMurRelu(id, maillageDuSolide(baie.modele, occurrence), [{ ...preuve, occurrence }]);
    expect(r).toMatchObject({ volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
  });
  it("écarte un corps ouvert, déplacé à volume constant ou sans concordance dimensionnelle", () => {
    for (const mesh of [{ ...corps, triangles: corps.triangles.slice(3) }, translaterMaillage(corps, v3(1,0,0))]) {
      expect(qualifierMurRelu(identite, mesh, [preuve])).toMatchObject({ volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
    }
    expect(lire({ hauteurM: 5, epaisseurM: 0.1 }).volumeM3).toBeNull();
  });
});

describe.each(SCHEMAS_IFC)("LOD-P2 · relecture %s", schema => {
  const { modele, identite, preuve } = temoin();
  const options = { schema, georef: false, reference: null, nom: "Mur", maintenant: new Date("2026-12-20T00:00:00Z") };
  const version = { planche: identite.planche, revision: identite.revision };
  const fichier = exporterIfcStructure(modele, options);
  const globalId = guidIfc("objet|" + identite.occurrence);
  const attestation = { ...preuve, globalId };
  it.each([
    { action: "déplacement de 3 m", matrice: translation(v3(3, 0, 0)),
      actuelle: { ...attestation, axe: [v3(13, 7, 2), v3(16, 11, 2)] as const }, volume: 2.5 },
    { action: "doublement de hauteur", matrice: echelle(v3(10, 7, 2), v3(1, 1, 2)),
      actuelle: { ...attestation, hauteurM: 5 }, volume: 5 },
  ])("refuse l’ancien STEP après $action, même à révision déclarée identique", ({ matrice, actuelle, volume }) => {
    const originale = modele.racine.occurrences[identite.occurrence]!;
    const copie = { ...originale, id: "intact", ifc: { classe: "IfcWall", globalId: guidIfc("intact") } };
    const avant = { ...modele, racine: { ...modele.racine, occurrences: {
      ...modele.racine.occurrences, [copie.id]: copie,
    } } };
    const intacte = { ...attestation, occurrence: copie.id, globalId: copie.ifc.globalId };
    const ancien = exporterIfcStructure(avant, options);
    const apres = transformer(avant, [originale.id], matrice).modele;
    const courant = exporterIfcStructure(apres, options);
    expect(courant.contenu).not.toBe(ancien.contenu);
    const verifier = (step: typeof ancien, piece: PreuveMurIfc) => {
      const lignes = qualifierMursIfc(apres, step, version, [piece, intacte]);
      expect(lignes.find(l => l.occurrence === copie.id)).toMatchObject({
        globalId: intacte.globalId, volumeM3: 2.5, motifs: [],
      });
      return lignes.find(l => l.occurrence === originale.id);
    };
    expect(verifier(courant, actuelle)).toMatchObject({ globalId, volumeM3: volume, motifs: [] });
    expect(verifier(courant, attestation)).toMatchObject({ volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
    for (const piece of [attestation, actuelle]) {
      expect(verifier(ancien, piece)).toMatchObject({ globalId, niveau: identite.niveau, piece: null,
        axe: null, epaisseurM: null, hauteurM: null, volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
    }
    expect(exporterIfcStructure(apres, options).contenu).toBe(courant.contenu);
  });
  it("vérifie le mur et son niveau dans le fichier exact, sans en changer les octets", () => {
    const avant = fichier.contenu;
    const rapport = qualifierMursIfc(modele, fichier, version, [attestation]);
    expect(rapport).toHaveLength(1);
    expect(rapport[0]).toMatchObject({ ...identite, globalId, volumeM3: 2.5, motifs: [] });
    expect(fichier.contenu).toBe(avant);
    expect(exporterIfcStructure(modele, options).contenu).toBe(avant);
    expect(qualifierMursIfc(modele, fichier, version, [])[0]).toMatchObject({ volumeM3: null, motifs: ["identite-NE"] });
  });
  it("isole deux occurrences exportées de la même définition", () => {
    const originale = modele.racine.occurrences[identite.occurrence]!;
    const copie = { ...originale, id: "copie", ifc: { classe: "IfcWall", globalId: guidIfc("copie") } };
    const double = { ...modele, racine: { ...modele.racine,
      occurrences: { ...modele.racine.occurrences, copie } } };
    const rapport = qualifierMursIfc(double, exporterIfcStructure(double, options), version, [attestation]);
    expect(rapport).toHaveLength(2);
    expect(rapport.find(r => r.occurrence === originale.id)?.volumeM3).toBe(2.5);
    expect(rapport.find(r => r.occurrence === copie.id)).toMatchObject({
      globalId: copie.ifc.globalId, volumeM3: null, motifs: ["identite-NE"],
    });
  });
  it("refuse un GUID ambigu, une autre classe, un niveau ou une contenance non concordants et une autre unité", () => {
    const texte = fichier.contenu;
    const niveau = guidIfc("niveau|" + identite.niveau);
    const copies = [
      texte.replace("IFCWALL(", "IFCCOLUMN("),
      texte.replace(niveau, globalId),
      texte.replace(niveau, guidIfc("niveau|étranger")),
      texte.replace(/#\d+=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^;]*;/, ""),
      texte.replace(/#\d+=(IFCRELCONTAINEDINSPATIALSTRUCTURE\([^;]*;)/, "$&\n#999999=$1"),
      texte.replace(".LENGTHUNIT.,$,.METRE.", ".LENGTHUNIT.,.MILLI.,.METRE."),
    ];
    for (const contenu of copies) {
      expect(contenu).not.toBe(texte);
      const r = qualifierMursIfc(modele, { ...fichier, contenu }, version, [attestation]);
      expect(r[0]?.volumeM3).toBeNull();
      expect(r[0]?.motifs.length).toBeGreaterThan(0);
    }
  });
});
