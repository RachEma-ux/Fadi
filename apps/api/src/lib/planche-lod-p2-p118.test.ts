import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  atelierIfcAncragesBcf, exporterIfc, guidIfc, importerModeleNatif, objetsDeClasse, type JeuNatif,
} from "@parcours/atelier-model";
import {
  exporterIfcStructure, importerIfcStructure, lireIfcStructure, modeleVide, qualifierMursIfc,
  SCHEMAS_IFC, type PreuveMurIfc, v3,
} from "@parcours/sandbox-planche-model";

it("LOD-P2 · P.118, de l’identité native au mur réémis par Planche dans chaque schéma", () => {
  const octets = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url));
  const piece = createHash("sha256").update(octets).digest("hex");
  expect(piece).toBe("9f877fafdce9457fef9ff695a438cca48776726297e636d179ac25231d8ddf9f");
  const jeu = JSON.parse(octets.toString("utf8")) as JeuNatif;
  const { modele } = importerModeleNatif(jeu);
  const options = { projet: { id: "temoin-p2", code: "P118", nom: "Copie de qualification P.118" },
    revision: 1, horodatage: "2026-12-20T00:00:00.000Z" };
  const version = { planche: "temoin-planche-p118", revision: 1 };
  // L’index Atelier contrôle la signature Q02, les unités et la provenance de l’import.
  const index = atelierIfcAncragesBcf(modele, options);
  const source = lireIfcStructure(exporterIfc(modele, options).contenu);
  const planche = importerIfcStructure(modeleVide(), source,
    { niveaux: true, trame: false, georef: false }, "P118.ifc").modele;
  const occurrences = Object.values(planche.racine.occurrences).filter(o => o.ifc?.classe === "IfcWall");
  const murs = objetsDeClasse(modele, "mur");
  expect(murs).toHaveLength(220);
  expect(occurrences).toHaveLength(murs.length);
  const exclus = new Set<string>();
  const preuves: PreuveMurIfc[] = murs.map(mur => {
    const globalId = guidIfc(options.projet.id + "|" + mur.id);
    const produits = source.objets.filter(o => o.globalId === globalId);
    expect(produits).toHaveLength(1);
    expect(produits[0]?.classe).toBe("IfcWall");
    expect(produits[0]?.etage).toBe(guidIfc(options.projet.id + "|niveau|" + mur.niveauId));
    const lies = occurrences.filter(o => o.ifc?.globalId === globalId);
    expect(lies).toHaveLength(1);
    const occ = lies[0]!;
    if (!occ.niveau || !mur.niveauId) throw new Error("Niveau manquant : " + mur.id);
    // L’altitude situe le repère local de l’axe. La hauteur physique vient uniquement de Q02.
    const z = modele.niveaux[mur.niveauId]!.elevation;
    expect(planche.annotations?.niveaux?.[occ.niveau]?.altitude).toBe(z);
    const id = { ...version, occurrence: occ.id, niveau: occ.niveau, globalId, piece: piece + "#" + mur.id };
    if (!index.produits.has(mur.id)) {
      expect(index.refus).toContainEqual({ objet: mur.id, guid: globalId, motif: "mur-importe-non-qualifie" });
      expect(mur.proprietes["natif:lineRef"]).toBeUndefined();
      expect(mur.definitionId).toBe("non-type");
      exclus.add(globalId);
      return { ...id, unite: null, repere: null, axe: null, epaisseurM: null, hauteurM: null, alignement: null, nature: null };
    }
    expect(index.produits.get(mur.id)).toBe(globalId);
    const { a, b, epaisseur, hauteur, alignement } = mur.params;
    // Témoin indépendant sur le corps Atelier avant réexport. Au moins un sommet
    // du raccord s’écarte des plans d’about du prisme nominal pour chaque mur Q02.
    const dx = b.x - a.x, dy = b.y - a.y, longueur = Math.hypot(dx, dy);
    const points = produits[0]!.positions;
    let ecart = 0;
    for (let i = 0; i < points.length; i += 3) {
      const u = ((points[i]! - a.x) * dx + (points[i + 1]! - a.y) * dy) / longueur;
      ecart = Math.max(ecart, Math.min(Math.abs(u), Math.abs(u - longueur)));
    }
    expect(ecart).toBeGreaterThan(1e-6);
    return { ...id, repere: a.frame, unite: a.unit, axe: [v3(a.x, a.y, z), v3(b.x, b.y, z)],
      epaisseurM: epaisseur.value, hauteurM: hauteur?.value ?? null, alignement, nature: mur.definitionId };
  });
  expect(exclus.size).toBe(24);
  expect(new Set(preuves.map(p => p.niveau)).size).toBe(6);
  for (const schema of SCHEMAS_IFC) {
    const config = { schema, nom: "P.118", maintenant: new Date(options.horodatage), georef: false, reference: null };
    const fichier = exporterIfcStructure(planche, config);
    const original = fichier.contenu;
    const rapport = qualifierMursIfc(planche, fichier, version, preuves);
    expect(fichier.contenu === original && exporterIfcStructure(planche, config).contenu === original).toBe(true);
    expect(rapport).toHaveLength(murs.length);
    for (const p of preuves) {
      const lignes = rapport.filter(r => r.globalId === p.globalId);
      expect(lignes).toHaveLength(1);
      const r = lignes[0]!;
      expect(r).toMatchObject({ ...version, occurrence: p.occurrence, niveau: p.niveau, piece: p.piece });
      if (exclus.has(p.globalId)) {
        expect(r).toMatchObject({ axe: null, epaisseurM: null, hauteurM: null, volumeM3: null,
          motifs: ["alignement-NE", "nature-NE"] });
      } else {
        expect(r).toMatchObject({ axe: p.axe, epaisseurM: p.epaisseurM, hauteurM: p.hauteurM });
        expect(r).toMatchObject({ volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
      }
    }
    console.log(schema, rapport.length, "murs relus,", rapport.filter(r => r.volumeM3 !== null).length, "volumes bruts concordants");
  }
}, 120_000);
