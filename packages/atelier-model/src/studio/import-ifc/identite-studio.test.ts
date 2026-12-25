import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyStudioCommands } from "../composition/commandes.js";
import { newStudioDocument, validateStudioDocument } from "../composition/document.js";
import { exportStudioIfc, studioIfcGuid } from "../ifc.js";
import { convertirExempleP118, lotsDeCommandes } from "../exemples/p118.js";
import { studioQuantitesArchitecture } from "../architecture/quantites.js";
import { lireIfcStudio } from "./import-ifc.js";
import { lireStep } from "./step.js";

export const META_IFC_Q11 = { studyName: "Témoin Q11", variantName: "Variante", timestamp: "2026-12-20T00:00:00Z", key: "Q11-cle-stable" };

export function temoinArchitectureQ11() {
  return applyStudioCommands(newStudioDocument("q11-temoin"), [
    { toolId: "studio.architecture.mur", params: { id: "mur-p118", type: "wall", axis: [{ x: 0, y: 0 }, { x: 8, y: 0 }], thickness: 0.2, height: 3.2, base: 0, justification: "center" } },
    { toolId: "studio.architecture.ouverture", params: { id: "porte-p118", type: "opening", hostId: "mur-p118", position: 1, width: 1.4, height: 2.1, sill: 0, kind: "porte" } },
    { toolId: "studio.architecture.ouverture", params: { id: "baie-p118", type: "opening", hostId: "mur-p118", position: 4, width: 1.2, height: 1.1, sill: 0.9, kind: "baie" } },
  ]);
}
const idsIfc = (s: string) => [...lireStep(s).entites.values()].filter(e => ["IFCWALL", "IFCSLAB", "IFCOPENINGELEMENT", "IFCDOOR", "IFCWINDOW"].includes(e.type))
  .map(e => [e.type, e.attrs[0]]);

it("reprend les StudioId et les trois classes de GlobalId à clé d’export inchangée, jamais par Name ou Tag", () => {
  const doc = temoinArchitectureQ11();
  const premier = exportStudioIfc(doc, META_IFC_Q11);
  const tangage = premier.split("\n").map(l => /^#\d+=IFC(?:WALL|OPENINGELEMENT|DOOR)\(/.test(l)
    ? l.replaceAll("'mur-p118'", "'titre externe'").replaceAll("'porte-p118'", "'tag arbitraire'").replaceAll("'baie-p118'", "'Autre'")
    : l).join("\n");
  const copie = applyStudioCommands(newStudioDocument("copie"), lireIfcStudio(tangage).commandes);
  expect(copie.architecture?.map(o => [o.id, o.type, o.type === "opening" ? [o.hostId, o.kind] : null])).toEqual([
    ["mur-p118", "wall", null],
    ["porte-p118", "opening", ["mur-p118", "porte"]],
    ["baie-p118", "opening", ["mur-p118", "baie"]],
  ]);
  expect(idsIfc(exportStudioIfc(copie, META_IFC_Q11))).toEqual(idsIfc(premier));
  expect(idsIfc(exportStudioIfc(copie, { ...META_IFC_Q11, key: "autre-variante" }))).not.toEqual(idsIfc(premier));
});

it("ne promeut pas un IFC tiers : les identifiants ifc-<GlobalId> restent inchangés", () => {
  const contenu = readFileSync(new URL("./fixtures/recette-ifc2x3.ifc", import.meta.url), "utf8");
  const r = lireIfcStudio(contenu);
  const natives = r.commandes.filter(c => c.toolId === "studio.architecture.mur" || c.toolId === "studio.architecture.ouverture");
  expect(natives.length).toBeGreaterThan(0);
  expect(natives.every(c => /^ifc-/.test((c.params as { id: string }).id))).toBe(true);
});

it.each(["relation", "host", "global", "occupe", "dimension"] as const)(
  "refuse une preuve native incompatible (%s) sans quantité ou réassociation",
  (cas) => {
    let ifc = exportStudioIfc(temoinArchitectureQ11(), META_IFC_Q11);
    const depart = newStudioDocument("q11-negatif");
    let cible = depart;
    const guid = studioIfcGuid(META_IFC_Q11.key + "|porte-p118");
    const fill = studioIfcGuid(META_IFC_Q11.key + "|porte|porte-p118");
    const e = [...lireStep(ifc).entites.values()].find(x => x.type === "IFCOPENINGELEMENT" && x.attrs[0]?.t === "str" && x.attrs[0].v === guid)!;
    expect(e).toBeDefined();
    const avant = ifc;
    let motif: RegExp;
    if (cas === "relation") {
      ifc = ifc.split("\n").filter(l => !(l.includes("=IFCRELVOIDSELEMENT(") && l.endsWith(",#" + e.n + ");"))).join("\n");
      motif = /IfcRelVoidsElement/;
    } else if (cas === "host") {
      ifc = ifc.replace("('HostId',$,IFCLABEL('mur-p118'),$)", "('HostId',$,IFCLABEL('mur-inconnu'),$)");
      motif = /HostId Studio/;
    } else if (cas === "global") {
      ifc = ifc.replace("'" + fill + "'", "'" + guid + "'");
      motif = /GlobalId.*dupliqué/;
    } else if (cas === "occupe") {
      cible = applyStudioCommands(depart, [{ toolId: "studio.dessin.rectangle", params: {
        id: "porte-p118", type: "rectangle", origin: { x: 15, y: 0 }, width: 2, height: 1,
      } }]);
      motif = /StudioId déjà pris/;
    } else {
      ifc = ifc.replace("('Width',$,IFCLENGTHMEASURE(1.4),$)", "('Width',$,IFCLENGTHMEASURE(1.5),$)");
      motif = /mesure native Studio.*Width/;
    }
    if (cas !== "occupe") expect(ifc).not.toEqual(avant);
    const lecture = lireIfcStudio(ifc, { document: cible });
    const doc = applyStudioCommands(cible, lecture.commandes);
    const refus = doc.nonNatifs?.find(o => o.origine.identifiant === guid && o.origine.entite === "IfcOpeningElement");
    expect(refus?.detail).toMatch(motif);
    expect(doc.architecture?.map(o => o.id)).toEqual(["mur-p118", "baie-p118"]);
    expect(doc.architecture?.find(o => o.type === "opening")).toMatchObject({ id: "baie-p118", hostId: "mur-p118" });
    const quantites = studioQuantitesArchitecture(doc.architecture ?? []);
    expect(quantites.find(o => o.id === "porte-p118")).toBeUndefined();
    expect(quantites.find(o => o.id === "mur-p118")).toMatchObject({ ouvertures: 1 });
  },
);

it("qualifie les 431 occurrences natives des six niveaux P.118, objet par objet et sur deux cycles", () => {
  const fichier = readFileSync(new URL("../../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url));
  expect(createHash("sha256").update(fichier).digest("hex")).toBe("c577f1b3e182b81dee915cb6346699a6e5175c50b0899322d7bfac68a56baa83");
  const entree = JSON.parse(fichier.toString("utf8")).domains;
  const { niveaux } = convertirExempleP118({ levels: entree.levels, floorDesign: entree.floorDesign });
  const es = 1e-8; // 10 valeurs au nm au plus par reconstruction géométrique locale ; aucun écart global n'est comparé.
  const borneProduit = (...facteurs: number[]) => facteurs.reduce((p, f) => p * (f + es), 1) - facteurs.reduce((p, f) => p * f, 1);
  let totalMurs = 0, totalBaies = 0, totalPortes = 0, totalFenetres = 0, totalDalles = 0;
  for (const niveau of niveaux) {
    let d = newStudioDocument("q11-p118-" + niveau.niveauId);
    for (const lot of lotsDeCommandes(niveau.commandes)) d = applyStudioCommands(d, lot);
    // Murs et baies : identité et métré relus. Dalles (LOD-S2) : identité, contour, vides et statut d'épaisseur relus.
    const ref = (d.architecture ?? []).filter((x) => x.type === "wall" || x.type === "opening");
    const dalles = (d.architecture ?? []).filter((x) => x.type === "slab");
    expect(dalles.length + ref.length, niveau.niveauId).toBe((d.architecture ?? []).length);
    const meta = { studyName: "P.118 Q11", variantName: niveau.nom, timestamp: "2026-12-20T00:00:00Z" };
    const original = exportStudioIfc(d, meta);
    if (niveau.niveauId === "rdc") expect(createHash("sha256").update(original).digest("hex"))
      .toBe("4c816ecb1671eb295d57f0a6deb1fc7e5817846fb71842472b256321e0e4c75e");
    const quantites = new Map(studioQuantitesArchitecture(ref).map(x => [x.id, x]));
    let donnees = original;
    const idIfc = (data: string) => idsIfc(data).map(x => JSON.stringify(x)).sort();
    const identites = idIfc(original);
    for (let cycle = 1; cycle <= 2; cycle++) {
      const lecture = lireIfcStudio(donnees);
      expect(lecture.commandes.filter((c) => c.toolId === "studio.nonnatif.conserver" && (c.params as { origine: { entite: string } }).origine.entite === "IfcSlab"), niveau.niveauId).toEqual([]);
      let copie = newStudioDocument(d.id);
      for (const lot of lotsDeCommandes(lecture.commandes)) copie = applyStudioCommands(copie, lot);
      // Sauvegarde/relecture réelle du format document, avant le second export.
      copie = validateStudioDocument(JSON.parse(JSON.stringify(copie)));
      const retour = new Map((copie.architecture ?? []).map(o => [o.id, o]));
      const q = new Map(studioQuantitesArchitecture(copie.architecture ?? []).map(o => [o.id, o]));
      expect(retour.size, niveau.niveauId).toBe(ref.length + dalles.length);
      for (const dalle of dalles) {
        const lu = retour.get(dalle.id);
        if (dalle.type !== "slab" || lu?.type !== "slab") throw new Error("Dalle non retrouvée : " + niveau.niveauId + " " + dalle.id);
        expect([lu.statutEpaisseur, lu.holes?.length], dalle.id).toEqual([dalle.statutEpaisseur, dalle.holes?.length]);
        const memeAnneau = (a: readonly { x: number; y: number }[], b: readonly { x: number; y: number }[]) => {
          expect(b.length, dalle.id).toBe(a.length);
          for (const p of a) expect(Math.min(...b.map((q) => Math.hypot(p.x - q.x, p.y - q.y))), dalle.id).toBeLessThanOrEqual(es);
        };
        memeAnneau(dalle.contour, lu.contour);
        for (const [i, vide] of (dalle.holes ?? []).entries()) memeAnneau(vide, lu.holes![i]!);
        expect(Math.abs(lu.thickness - dalle.thickness) + Math.abs(lu.base - dalle.base), dalle.id).toBeLessThanOrEqual(es);
        if (cycle === 1) totalDalles++;
      }
      for (const obj of ref) {
        const lu = retour.get(obj.id), a = quantites.get(obj.id), b = q.get(obj.id);
        const contexte = niveau.niveauId + " " + obj.id + " cycle " + cycle;
        const comparer = (x: number, y: number, precision = es) => expect(Math.abs(x - y), contexte).toBeLessThanOrEqual(precision + 1e-12);
        if (obj.type === "wall" && lu?.type === "wall" && a?.type === "wall" && b?.type === "wall") {
          expect(lu.axis.length).toBe(obj.axis.length);
          for (const [i, p] of obj.axis.entries()) { comparer(p.x, lu.axis[i]!.x); comparer(p.y, lu.axis[i]!.y); }
          expect(lu.justification).toBe(obj.justification);
          comparer(obj.thickness, lu.thickness); comparer(obj.base, lu.base); comparer(a.hauteur, b.hauteur);
          comparer(a.longueur, b.longueur);
          const brut = borneProduit(a.longueur, obj.thickness, obj.height);
          const vides = ref.filter(x => x.type === "opening" && x.hostId === obj.id);
          const deduction = vides.reduce((s, x) => x.type === "opening" ? s + borneProduit(x.width, x.height, obj.thickness) : s, 0);
          comparer(a.volumeBrut, b.volumeBrut, brut); comparer(a.deduction, b.deduction, deduction);
          comparer(a.volumeNet, b.volumeNet, brut + deduction);
          expect(b.ouvertures).toBe(a.ouvertures);
          if (cycle === 1) totalMurs++;
        } else if (obj.type === "opening" && lu?.type === "opening" && a?.type === "opening" && b?.type === "opening") {
          expect([lu.hostId, lu.kind]).toEqual([obj.hostId, obj.kind]);
          comparer(obj.position, lu.position); comparer(obj.sill, lu.sill);
          comparer(obj.width, lu.width); comparer(obj.height, lu.height);
          const hote = ref.find(x => x.id === obj.hostId);
          if (hote?.type !== "wall") throw new Error(contexte);
          comparer(a.surface, b.surface, borneProduit(obj.width, obj.height));
          comparer(a.volumeDeduit, b.volumeDeduit, borneProduit(obj.width, obj.height, hote.thickness));
          if (cycle === 1) { totalBaies++; if (obj.kind === "porte") totalPortes++; if (obj.kind === "fenetre") totalFenetres++; }
        } else {
          throw new Error("Identification ou métré non retrouvé : " + contexte);
        }
      }
      donnees = exportStudioIfc(copie, meta);
      expect(idIfc(donnees), niveau.niveauId + " cycle " + cycle).toEqual(identites);
    }
  }
  expect([totalMurs, totalBaies, totalPortes, totalFenetres]).toEqual([220, 211, 84, 127]);
  expect(totalDalles).toBe(6);
});

/** Dalle d'un autre logiciel : le lien vers ses propriétés Studio est retiré, le corps reste (conversion en prisme). */
function sansPreuveDalle(ifc: string, id: string): string {
  const { entites } = lireStep(ifc);
  const liens = [...entites.values()].filter(e => {
    const jeu = e.type === "IFCRELDEFINESBYPROPERTIES" && e.attrs[5]?.t === "ref" ? entites.get(e.attrs[5].n) : undefined;
    return jeu?.attrs[2]?.t === "str" && jeu.attrs[2].v === "Fadi_StudioSlab"
      && e.attrs[4]?.t === "list" && e.attrs[4].v.some(x => { const o = x.t === "ref" ? entites.get(x.n) : undefined; return o?.attrs[2]?.t === "str" && o.attrs[2].v === id; });
  }).map(e => "#" + e.n + "=");
  expect(liens).toHaveLength(1);
  return ifc.split("\n").filter(l => !liens.some(x => l.startsWith(x))).join("\n");
}

const guidRdc = "18MaOeKpDtdGdL5xspBIci"; // remplissage D-002, dans le témoin RDC figé
function temoinRdcQ11() {
  const p = JSON.parse(readFileSync(new URL("../../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")).domains;
  const rdc = convertirExempleP118({ levels: p.levels, floorDesign: p.floorDesign }).niveaux.find(n => n.niveauId === "rdc")!;
  const meta = { studyName: "P.118 Q11", variantName: rdc.nom, timestamp: "2026-12-20T00:00:00Z" };
  let doc = newStudioDocument("q11-p118-rdc");
  for (const lot of lotsDeCommandes(rdc.commandes)) doc = applyStudioCommands(doc, lot);
  const ifc = exportStudioIfc(doc, meta);
  // Façade P.118 : murs de façade (tracé corrigé de 1 cm) et baies du projet retenu « Peau flottante », révision 1
  // (corpus c577f1b3 ; une fenêtre de plus au RDC, d'où 431 occurrences et 39 baies). Le même convertisseur appliqué au corpus d'avant la reprise (160c8566) redonne octet pour octet les trois
  // empreintes d'avant (b9ff693b, 5d37f90e, 0d5b52fb) : seules les valeurs reprises changent l'export.
  // LOD-S3 : le niveau de document « RDC » (cote 0) ajoute un IfcBuildingStorey nommé et son placement, l'agrégation
  // bâtiment → deux étages, la contenance déplacée de « Niveau de référence » vers « RDC », DeclaredLevels = 1, et
  // renumérote les lignes suivantes. Sans le niveau ni les rattachements, l'export LOD-S2 se retrouve OCTET POUR OCTET :
  // aucune géométrie ne change, seul le rattachement diffère.
  const sansNiveau = rdc.commandes.filter((c) => c.toolId !== "studio.niveau.definir").map((c) => {
    if (!("params" in c) || typeof c.params !== "object" || c.params === null || !("niveauId" in c.params)) return c;
    const { niveauId: _n, ...params } = c.params as unknown as Record<string, unknown>;
    return { ...c, params } as typeof c;
  });
  expect(rdc.commandes.length - sansNiveau.length).toBe(1);
  let docS2 = newStudioDocument("q11-p118-rdc");
  for (const lot of lotsDeCommandes(sansNiveau)) docS2 = applyStudioCommands(docS2, lot);
  expect(createHash("sha256").update(exportStudioIfc(docS2, meta)).digest("hex")).toBe("e075437aef536dba40e7a131397c4d137b20557c55d006e3d847b4c128781b51");
  // LOD-S2 : la dalle percée EX118-rdc-SLAB-0 (IfcSlab, profil à vides, pset Fadi_StudioSlab, propriété « Nom ») remplace
  // ses cinq polylignes non extrudées d'avant (contour et quatre vides). Sans elle, l'export d'avant LOD-S2 se retrouve
  // octet pour octet, au seul compte NonExtrudedObjects près (moins ces cinq polylignes) : murs et baies inchangés.
  const dallesRdc = (doc.architecture ?? []).filter((x) => x.type === "slab");
  const dalles = new Set(dallesRdc.map((x) => x.id));
  expect([...dalles]).toEqual(["EX118-rdc-SLAB-0"]);
  const polylignesAvant = dallesRdc.reduce((n, d) => n + 1 + (d.type === "slab" ? d.holes?.length ?? 0 : 0), 0);
  expect(polylignesAvant).toBe(5);
  let sansDalle = newStudioDocument("q11-p118-rdc");
  const commandesSansDalle = sansNiveau.filter((c) => !(c.toolId === "studio.structure.element" && dalles.has((c.params as { id: string }).id))
    && !(c.toolId === "studio.propriete.definir" && dalles.has((c.params as { cibleId: string }).cibleId)));
  for (const lot of lotsDeCommandes(commandesSansDalle)) sansDalle = applyStudioCommands(sansDalle, lot);
  const avant = exportStudioIfc(sansDalle, meta).replace(/('NonExtrudedObjects',\$,IFCINTEGER\()(\d+)/, (_, t: string, n: string) => t + String(Number(n) + polylignesAvant));
  expect(createHash("sha256").update(avant).digest("hex")).toBe("db85e1a07dcff0f0ac0682586e6d3cdf27bcd295fa25a22a41a7fbf7852c5864");
  expect(createHash("sha256").update(ifc).digest("hex")).toBe("4c816ecb1671eb295d57f0a6deb1fc7e5817846fb71842472b256321e0e4c75e");
  return { ifc, doc, meta };
}

/**
 * Numéros d'entité du témoin RDC relevés avant LOD-S3. Le niveau « RDC » insère 4 lignes après #21 (point, axes et
 * placement de l'étage, puis l'étage) : les numéros suivants sont décalés de 4, les contenus sont inchangés (contrôle
 * octet pour octet sans le niveau dans `temoinRdcQ11`). Les numéros ajoutés par un test (#99999) ne sont pas décalés.
 */
const entiteQ11 = (n: number) => (n > 21 && n < 90000 ? n + 4 : n);
const renvoisQ11 = (texte: string) => texte.replace(/#(\d+)/g, (_, n: string) => "#" + entiteQ11(Number(n)));
function changerEntiteQ11(ifc: string, n: number, ancien: string, nouveau: string): string {
  n = entiteQ11(n); ancien = renvoisQ11(ancien); nouveau = renvoisQ11(nouveau);
  const lignes = ifc.split("\n"), i = lignes.findIndex(l => l.startsWith("#" + n + "="));
  expect(i).toBeGreaterThan(0);
  expect(lignes[i]).toContain(ancien);
  lignes[i] = lignes[i]!.replace(ancien, nouveau);
  return lignes.join("\n");
}

it.each([
  [50, "(0.7,0.)", "(0.7,5.)", /profil du vide ne traverse pas/],
  [52, ",1.4,0.202", ",1.4,0.001", /profil du vide ne traverse pas/],
  [65, "IFCLENGTHMEASURE(1.4),$", "IFCLENGTHMEASURE(1.4),#99999", /Unité explicite/],
  [75, ",2.1,1.4,", ",2.1,4.2,", /Dimensions ou corps du remplissage/],
  [71, "-6.864770759", "-5.864770759", /placement du remplissage IFC ne concorde pas/],
  [74, "(#26,", "(#18,", /ne partagent pas leur placement dans le mur hôte/],
  [76, ",#60,#75", ",#60,#156", /Dimensions ou corps du remplissage/],
] as const)("RDC # %i : le vide non prouvé ne déduit ni surface ni volume", (n, ancien, nouveau, motif) => {
  const { ifc, doc } = temoinRdcQ11();
  let mutate = changerEntiteQ11(ifc, n, ancien, nouveau);
  if (n === 65) mutate = mutate.replace("ENDSEC;\nEND-ISO", "#99999=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);\nENDSEC;\nEND-ISO");
  if (n === 76) mutate = changerEntiteQ11(mutate, 157, ",#141,#156", ",#141,#75");
  const r = lireIfcStudio(mutate);
  let retour = newStudioDocument("q11-rdc-relecture");
  for (const lot of lotsDeCommandes(r.commandes)) retour = applyStudioCommands(retour, lot);
  const avant = studioQuantitesArchitecture(doc.architecture ?? []);
  const apres = studioQuantitesArchitecture(retour.architecture ?? []);
  const domaine = "EX118-rdc-D-002";
  expect(avant.find(o => o.id === domaine)).toMatchObject({ surface: 2.94, volumeDeduit: expect.closeTo(0.588, 8) });
  expect(apres.find(o => o.id === domaine)).toBeUndefined();
  const volume = (q: typeof avant) => q.find(x => x.id === "EX118-rdc-W-009" && x.type === "wall") as Extract<typeof q[number], { type: "wall" }>;
  expect(volume(avant).deduction - volume(apres).deduction).toBeCloseTo(0.588, 8);
  const guid = lireStep(ifc).entites.get(entiteQ11(60))?.attrs[0];
  expect(guid?.t).toBe("str");
  expect(retour.nonNatifs?.find(o => guid?.t === "str" && o.origine.identifiant === guid.v)?.detail).toMatch(motif);
});

it("accepte une unité explicite SI mètre cohérente avec la mesure du corps", () => {
  const { ifc } = temoinRdcQ11();
  const modifie = changerEntiteQ11(ifc, 65, "IFCLENGTHMEASURE(1.4),$", "IFCLENGTHMEASURE(1.4),#99999")
    .replace("ENDSEC;\nEND-ISO", "#99999=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\nENDSEC;\nEND-ISO");
  expect(lireIfcStudio(modifie).commandes).toEqual(lireIfcStudio(ifc).commandes);
});

it("ne rétrograde pas un IFC Studio privé du lien projet vers son marqueur", () => {
  const { ifc, doc } = temoinRdcQ11();
  // Lien projet → marqueur, repéré par son GlobalId (stable) et non par son numéro d'entité (les dalles LOD-S2 l'ont décalé).
  const lien = "IFCRELDEFINESBYPROPERTIES('0PwfDBjPSdCjan79uc6sWb'";
  expect(ifc.split("\n").filter(l => l.includes(lien))).toHaveLength(1);
  const partiel = ifc.split("\n").filter(l => !l.includes(lien)).join("\n");
  const r = lireIfcStudio(partiel, { document: doc });
  let retour = doc;
  for (const lot of lotsDeCommandes(r.commandes)) retour = applyStudioCommands(retour, lot);
  expect(doc.architecture?.filter(o => o.type === "wall" || o.type === "opening")).toHaveLength(78);
  expect(doc.architecture?.filter(o => o.type === "slab")).toHaveLength(1);
  expect(retour.architecture).toEqual(doc.architecture);
  expect(studioQuantitesArchitecture(retour.architecture ?? [])).toEqual(studioQuantitesArchitecture(doc.architecture ?? []));
  expect(retour.nonNatifs?.filter(o => o.origine.entite === "IfcOpeningElement")).toHaveLength(39);
});

it("refuse un StudioId qui entre en collision avec la clé dérivée d'un remplissage", () => {
  const { ifc, meta } = temoinRdcQ11();
  const collision = changerEntiteQ11(ifc, 143, "'EX118-rdc-D-005'", "'porte|EX118-rdc-D-002'");
  let copie = newStudioDocument("q11-collision");
  for (const lot of lotsDeCommandes(lireIfcStudio(collision).commandes)) copie = applyStudioCommands(copie, lot);
  expect(copie.architecture?.filter(o => ["EX118-rdc-D-002", "porte|EX118-rdc-D-002"].includes(o.id))).toEqual([]);
  expect(copie.nonNatifs?.filter(o => o.origine.entite === "IfcOpeningElement" && /GlobalId dérivé/.test(o.detail ?? ""))).toHaveLength(2);
  const cle = copie.architecture?.map(o => o.id) ?? [];
  expect(new Set(cle).size).toBe(cle.length);
  const ids = idsIfc(exportStudioIfc(copie, meta)).map(o => JSON.stringify(o[1]));
  expect(new Set(ids).size).toBe(ids.length);
});

it("ne conserve qu'une fois le même remplissage référencé par deux ouvertures", () => {
  const { ifc } = temoinRdcQ11();
  const double = changerEntiteQ11(ifc, 157, ",#141,#156", ",#141,#75");
  let copie = newStudioDocument("q11-double");
  for (const lot of lotsDeCommandes(lireIfcStudio(double).commandes)) copie = applyStudioCommands(copie, lot);
  expect(copie.architecture?.filter(o => ["EX118-rdc-D-002", "EX118-rdc-D-005"].includes(o.id))).toEqual([]);
  expect(copie.nonNatifs?.filter(o => o.origine.identifiant === guidRdc)).toHaveLength(1);
  const ids = copie.nonNatifs?.map(o => o.id) ?? [];
  expect(new Set(ids).size).toBe(ids.length);
});

it("refuse un remplissage dont la clé dérivée écraserait une sortie IFC déjà présente", () => {
  const source = temoinArchitectureQ11();
  const cible = applyStudioCommands(newStudioDocument("q11-cle-recevante"), [
    { toolId: "studio.architecture.mur", params: { id: "porte|porte-p118", type: "wall",
      axis: [{ x: 100, y: 0 }, { x: 104, y: 0 }], thickness: 0.2, height: 3.2, base: 0, justification: "center" } },
  ]);
  const r = lireIfcStudio(exportStudioIfc(source, META_IFC_Q11), { document: cible });
  const copie = applyStudioCommands(cible, r.commandes);
  expect(copie.architecture?.map(o => o.id)).toEqual(["porte|porte-p118", "mur-p118", "baie-p118"]);
  expect(copie.nonNatifs?.filter(o => o.origine.entite === "IfcOpeningElement")[0]?.detail).toMatch(/GlobalId dérivé/);
  const ids = idsIfc(exportStudioIfc(copie, META_IFC_Q11)).map(o => JSON.stringify(o[1]));
  expect(new Set(ids).size).toBe(ids.length);
});

it("RDC sans #61 : indique exactement la relation native manquante avant rechargement", () => {
  const { ifc } = temoinRdcQ11();
  const sansLien = ifc.replace(new RegExp(`^#${entiteQ11(61)}=IFCRELVOIDSELEMENT.*$`, "m"), "");
  expect(sansLien).not.toBe(ifc);
  let copie = newStudioDocument("q11-sans-lien");
  for (const lot of lotsDeCommandes(lireIfcStudio(sansLien).commandes)) copie = applyStudioCommands(copie, lot);
  expect(copie.architecture).toHaveLength(78);
  // La relation absente ne touche que sa baie et son remplissage : la dalle percée (LOD-S2) reste native.
  expect(copie.nonNatifs).toHaveLength(2);
  expect(copie.architecture?.filter(o => o.type === "slab").map(o => o.id)).toEqual(["EX118-rdc-SLAB-0"]);
  expect(copie.nonNatifs?.find(o => o.origine.entite === "IfcOpeningElement")?.detail)
    .toBe("Relation IfcRelVoidsElement absente ou ambiguë.");
});

// GlobalId est le premier attribut de chaque IfcRoot, y compris jeux de propriétés et relations.
function verifierGuidDuFichier(ifc: string) {
  const guids = [...lireStep(ifc).entites.values()].flatMap(e => {
    const id = e.attrs[0];
    return id?.t === "str" && /^[0-3][0-9A-Za-z_$]{21}$/.test(id.v) ? [id.v] : [];
  });
  expect(guids.length).toBeGreaterThan(0);
  expect(new Set(guids).size).toBe(guids.length);
}

it.each(["pset|structure|p1", "rel-pset|structure|p1", "pset|ladder|e1", "rel-pset|ladder|e1",
  "pset|occurrence|o1", "rel-pset|occurrence|o1"])(
  "RDC : protège tous les GlobalId au réexport face à %s", id => {
    const { doc, meta } = temoinRdcQ11();
    // Renommer aussi les références au repère, puis valider les deux documents séparément.
    const source = validateStudioDocument(JSON.parse(JSON.stringify(doc).replaceAll("EX118-rdc-D-002", id)));
    const commun = { position: { x: 0, y: 0 }, rotation: 0, height: 3, base: 0 };
    const placement = { origin: { x: 0, y: 0, z: 0 }, rotation: 0 };
    const cible = validateStudioDocument({
      ...newStudioDocument("q11-cible"),
      architecture: [
        { ...commun, id: "p1", type: "column", width: 0.3, depth: 0.4 },
        { ...commun, id: "e1", type: "ladder", width: 0.5, rungs: 9, section: 0.04 },
      ],
      composants: [{ id: "k1", nom: "Témoin", solides: [{ id: "s", type: "box", placement, width: 1, depth: 1, height: 1 }] }],
      occurrences: [{ id: "o1", type: "occurrence", composantId: "k1", placement }],
    });
    const entree = exportStudioIfc(source, meta);
    verifierGuidDuFichier(entree);
    verifierGuidDuFichier(exportStudioIfc(cible, meta));
    let copie = cible;
    for (const lot of lotsDeCommandes(lireIfcStudio(entree, { document: cible }).commandes)) copie = applyStudioCommands(copie, lot);
    const sortie = exportStudioIfc(copie, meta);
    verifierGuidDuFichier(sortie);
    expect(copie.nonNatifs?.find(o => o.origine.entite === "IfcOpeningElement")?.detail).toContain("GlobalId dérivé");
    expect(copie.architecture?.some(o => o.id === id)).toBe(false);
    let relue = newStudioDocument("q11-relecture");
    for (const lot of lotsDeCommandes(lireIfcStudio(sortie).commandes)) relue = applyStudioCommands(relue, lot);
    const baies = (d: typeof copie) => d.architecture?.filter(o => o.type === "opening").map(o => o.id).sort();
    expect(baies(copie)).toHaveLength(38);
    expect(baies(relue)).toEqual(baies(copie));
    verifierGuidDuFichier(exportStudioIfc(relue, meta));
  },
);

it("garde un StudioId natif égal à la clé dérivée d'un produit converti par le même import : le prisme prend le suffixe (P2 Codex #843, Q11-R3)", () => {
  const prisme = "ifc-" + studioIfcGuid(META_IFC_Q11.key + "|slab1");
  const cle = "pset|solid|" + prisme;
  const source = validateStudioDocument(JSON.parse(JSON.stringify(temoinArchitectureQ11()).replaceAll("mur-p118", cle)));
  const doc = validateStudioDocument({ ...source, architecture: [...source.architecture ?? [],
    { id: "slab1", type: "slab", contour: [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 5 }, { x: 20, y: 5 }], thickness: 0.2, base: 3 }] });
  const ifc = sansPreuveDalle(exportStudioIfc(doc, META_IFC_Q11), "slab1");
  verifierGuidDuFichier(ifc);
  let copie = newStudioDocument("q11-collision-prisme");
  for (const lot of lotsDeCommandes(lireIfcStudio(ifc).commandes)) copie = applyStudioCommands(copie, lot);
  expect(copie.architecture?.find(o => o.id === cle)?.type).toBe("wall");
  expect(copie.architecture?.filter(o => o.type === "opening").map(o => o.id).sort()).toEqual(["baie-p118", "porte-p118"]);
  expect(copie.solides?.map(s => s.id)).toEqual([prisme + "-2"]);
  verifierGuidDuFichier(exportStudioIfc(copie, META_IFC_Q11));
});

it.each([
  ["pset", "source"], ["rel-pset", "source"], ["pset", "cible"], ["rel-pset", "cible"],
] as const)("RDC : %s du prisme issu de la dalle en %s, 39 baies sur deux cycles", (prefixe, emplacement) => {
  const { doc, meta } = temoinRdcQ11();
  const dalle = { id: "d1", type: "slab", thickness: 0.2, base: 3,
    contour: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 5 }, { x: 0, y: 5 }] };
  const avecDalle = (d: typeof doc) => validateStudioDocument({ ...d, architecture: [...(d.architecture ?? []), dalle] });
  const cleDalle = "q11-independent";
  const idPrisme = "ifc-" + studioIfcGuid(cleDalle + "|d1");
  const idBaie = prefixe + "|solid|" + idPrisme;
  const origine = validateStudioDocument(JSON.parse(JSON.stringify(doc).replaceAll("EX118-rdc-D-002", idBaie)));
  const baies = (d: typeof doc) => d.architecture?.filter(o => o.type === "opening").map(o => o.id).sort();
  const attendues = baies(origine);
  expect(attendues).toHaveLength(39);
  const enSource = emplacement === "source";
  let fichier = exportStudioIfc(enSource ? avecDalle(origine) : origine, { ...meta, key: cleDalle });
  if (enSource) fichier = sansPreuveDalle(fichier, "d1");
  verifierGuidDuFichier(fichier);
  for (const cycle of [1, 2]) {
    let cible = newStudioDocument("q11-prisme-" + cycle);
    if (!enSource && cycle === 1) cible = avecDalle(cible);
    const importation = lireIfcStudio(fichier, { document: cible });
    for (const lot of lotsDeCommandes(importation.commandes)) cible = applyStudioCommands(cible, lot);
    expect(baies(cible)).toEqual(attendues);
    fichier = exportStudioIfc(cible, { ...meta, key: !enSource && cycle === 1 ? cleDalle : "q11-cycle-" + cycle });
    if (!enSource && cycle === 1) fichier = sansPreuveDalle(fichier, "d1");
    verifierGuidDuFichier(fichier);
    if (cycle === (enSource ? 1 : 2)) {
      expect(cible.solides?.map(s => s.id)).toEqual([idPrisme + "-2"]);
    }
  }
});

it("mur triangulaire converti en prisme : vérifie à nouveau les clés dérivées de chaque suffixe", () => {
  const triangle = validateStudioDocument({ ...newStudioDocument("triangle"), architecture: [{
    id: "d1", type: "slab", thickness: 0.2, base: 3, contour: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 5 }],
  }] });
  const fichier = exportStudioIfc(triangle, META_IFC_Q11).replace("=IFCSLAB(", "=IFCWALL(");
  const base = "ifc-" + studioIfcGuid(META_IFC_Q11.key + "|d1");
  const cible = validateStudioDocument(JSON.parse(JSON.stringify(temoinArchitectureQ11())
    .replaceAll("porte-p118", "pset|solid|" + base)
    .replaceAll("baie-p118", "rel-pset|solid|" + base + "-2")));
  const r = lireIfcStudio(fichier, { document: cible });
  expect(r.rapport.pertes).toContainEqual({ type: "IfcWall", motif: "prisme-libre", nombre: 1 });
  const resultat = applyStudioCommands(cible, r.commandes);
  expect(resultat.solides?.map(s => s.id)).toEqual([base + "-3"]);
  verifierGuidDuFichier(exportStudioIfc(resultat, META_IFC_Q11));
});

it("mur rectangulaire tiers converti : ses clés dérivées sont réservées, le StudioId natif reste et le mur converti prend le suffixe (P2 Codex #845)", () => {
  const converti = "ifc-" + studioIfcGuid(META_IFC_Q11.key + "|slab1");
  const cle = "pset|wall|" + converti;
  const source = validateStudioDocument(JSON.parse(JSON.stringify(temoinArchitectureQ11()).replaceAll("mur-p118", cle)));
  const doc = validateStudioDocument({ ...source, architecture: [...source.architecture ?? [],
    { id: "slab1", type: "slab", contour: [{ x: 20, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 5 }, { x: 20, y: 5 }], thickness: 0.2, base: 3 }] });
  const ifc = exportStudioIfc(doc, META_IFC_Q11).replace("=IFCSLAB(", "=IFCWALL(");
  verifierGuidDuFichier(ifc);
  let copie = newStudioDocument("q11-collision-mur-converti");
  for (const lot of lotsDeCommandes(lireIfcStudio(ifc).commandes)) copie = applyStudioCommands(copie, lot);
  const murs = () => copie.architecture?.filter(o => o.type === "wall").map(o => o.id).sort();
  expect(murs()).toEqual([cle, converti + "-2"].sort());
  expect(copie.architecture?.filter(o => o.type === "opening").map(o => o.id).sort()).toEqual(["baie-p118", "porte-p118"]);
  const sortie = exportStudioIfc(copie, META_IFC_Q11);
  verifierGuidDuFichier(sortie);
  let relue = newStudioDocument("q11-collision-mur-converti-relue");
  for (const lot of lotsDeCommandes(lireIfcStudio(sortie).commandes)) relue = applyStudioCommands(relue, lot);
  expect(relue.architecture?.filter(o => o.type === "wall")).toHaveLength(2);
  expect(relue.nonNatifs?.filter(o => o.origine.entite === "IfcWall") ?? []).toEqual([]);
});

it.each(["pset", "rel-pset"] as const)("mur rectangulaire sans axe converti : la baie native %s|wall|<id converti> reste native, GlobalId uniques (P1 contre-revue C #845)", (prefixe) => {
  const id = "ifc-" + studioIfcGuid(META_IFC_Q11.key + "|m1");
  const baie = prefixe + "|wall|" + id;
  const base = validateStudioDocument(JSON.parse(JSON.stringify(temoinArchitectureQ11()).replaceAll("porte-p118", baie)));
  const doc = applyStudioCommands(base, [{ toolId: "studio.architecture.mur", params: { id: "m1", type: "wall",
    axis: [{ x: 1, y: 2 }, { x: 4, y: 6 }], thickness: 0.2, height: 2.5, base: 0.5, justification: "center" } }]);
  // Mur tiers : corps seul, sans représentation Axis ni propriétés natives.
  const lignes = exportStudioIfc(doc, META_IFC_Q11).split("\n");
  const mur = [...lireStep(lignes.join("\n")).entites.values()].find(e => e.type === "IFCWALL" && e.attrs[0]?.t === "str" && e.attrs[0].v === studioIfcGuid(META_IFC_Q11.key + "|m1"))!;
  const forme = mur.attrs[6]?.t === "ref" ? mur.attrs[6].n : -1;
  const i = lignes.findIndex(l => l.startsWith("#" + forme + "="));
  lignes[i] = lignes[i]!.replace(/\(#(\d+),#\d+\)\)/, "(#$1))");
  const sansPset = lignes.filter(l => !(/IFCRELDEFINESBYPROPERTIES\(/.test(l) && new RegExp(`\\(#${mur.n}\\)`).test(l)));
  const entree = sansPset.join("\n");
  verifierGuidDuFichier(entree);
  let copie = newStudioDocument("q11-c-p1");
  for (const lot of lotsDeCommandes(lireIfcStudio(entree).commandes)) copie = applyStudioCommands(copie, lot);
  expect(copie.architecture?.some(o => o.id === baie && o.type === "opening")).toBe(true);
  expect(copie.architecture?.some(o => o.id === id + "-2" && o.type === "wall")).toBe(true);
  verifierGuidDuFichier(exportStudioIfc(copie, META_IFC_Q11));
});

describe("dalle Studio : son identité survit à l'aller-retour IFC (PR 902, réimport du RDC de P.118)", () => {
  const meta = { studyName: "S", variantName: "V", timestamp: "2026-12-22T00:00:00Z" };
  const carre = (x: number, y: number, c: number) => [{ x, y }, { x: x + c, y }, { x: x + c, y: y + c }, { x, y: y + c }];
  const pleine = { id: "d1", type: "slab", contour: carre(0, 0, 6), thickness: 0.25, base: 3 };
  const percee = { ...pleine, id: "d2", holes: [carre(1, 1, 1), carre(3, 3, 2)], statutEpaisseur: "representation" };
  const ifcDe = (...dalles: object[]) => exportStudioIfc(validateStudioDocument({ ...newStudioDocument("doc-dalles"), architecture: dalles }), meta);
  const relire = (ifc: string, options?: Parameters<typeof lireIfcStudio>[1]) => {
    const r = lireIfcStudio(ifc, options);
    let d = newStudioDocument("doc-relu");
    for (const lot of lotsDeCommandes(r.commandes)) d = applyStudioCommands(d, lot);
    return { r, d };
  };

  it("pleine ou percée, saisie ou de représentation : même objet, même GlobalId", () => {
    const ifc = ifcDe(pleine, percee), { r, d } = relire(ifc);
    const nu = (x: object) => { const { layerId: _l, ...o } = x as { layerId?: string }; return o; };
    // L'export écrit les vides en sens horaire ; l'anneau est le même, parcouru dans l'autre sens.
    const horaire = { ...percee, holes: percee.holes.map((h) => [...h].reverse()) };
    expect(d.architecture?.map(nu)).toEqual([pleine, horaire]);
    expect([r.rapport.entites.dalles, r.rapport.entites.prismes, r.rapport.entites.total, r.rapport.nonNatifsTotal]).toEqual([2, 0, 2, 0]);
    expect(idsIfc(exportStudioIfc({ ...d, id: "doc-dalles" }, meta))).toEqual(idsIfc(ifc));
  });

  it("transformation déclarée : la dalle et ses vides suivent, l'identité reste", () => {
    const { d } = relire(ifcDe(percee), { transformation: { dx: 10, dy: 20, dz: 1, rotation: 0 } });
    expect(d.architecture?.[0]).toMatchObject({ id: "d2", base: 4, contour: carre(10, 20, 6) });
  });

  // Altérations hors de l'appel it.each : le relevé des titres de tests (sources-tracabilite) lit les parenthèses et
  // ne sait pas lire une expression régulière qui en contient.
  const preuvesDiscordantes = [
    ["épaisseur", (l: string) => l.replace(/('RepresentationThickness',\$,IFCLENGTHMEASURE\()0\.25/, "$10.3"), /RepresentationThickness/],
    ["vide retiré", (l: string) => l.replace(/(IFCARBITRARYPROFILEDEFWITHVOIDS\(.*,\(#\d+),#\d+\)/, "$1)"), /contour ou les vides/],
    ["statut inconnu", (l: string) => l.replace("IFCLABEL('representation')", "IFCLABEL('structure')"), /Statut de l’épaisseur/],
    ["aire", (l: string) => l.replace(/('Area',\$,IFCAREAMEASURE\()31/, "$130"), /aire nette/],
    ["marqueur d'export perdu", (l: string) => l.replace("'Fadi_StudioExport'", "'Autre'"), /Preuve de l’export natif/],
  ] as const;
  it.each(preuvesDiscordantes)("preuve discordante (%s) : conservée non native avec son motif, jamais un prisme", (_nom, alterer, motif) => {
    const ifc = ifcDe(percee), altere = alterer(ifc);
    expect(altere).not.toBe(ifc);
    const { r, d } = relire(altere);
    expect([d.architecture ?? [], d.solides ?? []]).toEqual([[], []]);
    expect(d.nonNatifs).toHaveLength(1);
    expect(r.commandes.find((c) => c.toolId === "studio.nonnatif.conserver")!.params).toMatchObject({ origine: { entite: "IfcSlab" }, detail: expect.stringMatching(motif) });
  });

  it("identifiant déjà pris dans le document : refusée, jamais renommée ni écrasée", () => {
    const { r } = relire(ifcDe(pleine), { document: validateStudioDocument({ ...newStudioDocument("doc-pris"), architecture: [pleine] }) });
    expect(r.rapport.entites.dalles).toBe(0);
    expect(r.commandes.at(-1)!.params).toMatchObject({ detail: "StudioId déjà pris dans le document." });
  });

  it("dalle d'un autre logiciel : prisme libre comme avant ; percée, non native avec le nom du profil", () => {
    expect(relire(sansPreuveDalle(ifcDe(pleine), "d1")).r.rapport.entites).toMatchObject({ dalles: 0, prismes: 1 });
    expect(relire(sansPreuveDalle(ifcDe(percee), "d2")).d.nonNatifs?.map((n) => n.detail)).toEqual(["IfcArbitraryProfileDefWithVoids"]);
  });
});

describe("poteau et poutre Studio : leur identité survit à l'aller-retour IFC (FA-099)", () => {
  const meta = { studyName: "S", variantName: "V", timestamp: "2026-12-25T00:00:00Z" };
  const poteau = { id: "c1", type: "column", position: { x: 2.345, y: -1.2 }, rotation: 0.7, width: 0.4, depth: 0.25, height: 2.8, base: 3.15 };
  const poutre = { id: "b1", type: "beam", start: { x: 1.1, y: 2.2 }, end: { x: 38.437, y: 19.913 }, width: 0.3, height: 0.55, base: 5.4 };
  const ifcDe = (...elements: object[]) => exportStudioIfc(validateStudioDocument({ ...newStudioDocument("doc-structure"), architecture: elements }), meta);
  const relire = (ifc: string, options?: Parameters<typeof lireIfcStudio>[1]) => {
    const r = lireIfcStudio(ifc, options);
    let d = newStudioDocument("doc-relu");
    for (const lot of lotsDeCommandes(r.commandes)) d = applyStudioCommands(d, lot);
    return { r, d };
  };
  const nu = (x: object) => { const { layerId: _l, ...o } = x as { layerId?: string }; return o; };
  const guids = (s: string) => [...lireStep(s).entites.values()].filter((e) => e.type === "IFCCOLUMN" || e.type === "IFCBEAM").map((e) => [e.type, e.attrs[0]]);

  // La direction d'une poutre oblique est écrite au milliardième : son extrémité revient au milliardième de sa longueur près.
  const oblique = { ...poutre, end: { x: expect.closeTo(poutre.end.x, 7), y: expect.closeTo(poutre.end.y, 7) } };

  it("fichier de la recette d'interface : identique à l'export courant", () => {
    const attendu = ifcDe(poteau, { ...poteau, id: "c2", position: { x: 6, y: -1.2 } }, { ...poutre, start: { x: 2.345, y: -1.2 }, end: { x: 6, y: -1.2 }, base: 5.95 });
    const fichier = new URL("./fixtures/structure-studio.ifc", import.meta.url);
    if (process.env.STUDIO_FIXTURE_ECRIRE === "1") writeFileSync(fichier, attendu);
    expect(readFileSync(fichier, "utf8")).toBe(attendu);
  });

  it("mêmes objets aux mêmes valeurs, mêmes GlobalId au second export", () => {
    const carre = { ...poteau, id: "c2", rotation: 0, width: 0.3, depth: 0.3, position: { x: 0, y: 0 } };
    const inverse = { ...poutre, id: "b2", start: { x: 6, y: 0 }, end: { x: 0, y: 0 }, base: -0.6 };
    const ifc = ifcDe(poteau, poutre, carre, inverse), { r, d } = relire(ifc);
    expect(d.architecture?.map(nu)).toEqual([poteau, oblique, carre, inverse]);
    expect(r.rapport.entites).toMatchObject({ poteaux: 2, poutres: 2, prismes: 0, total: 4 });
    expect(r.rapport.nonNatifsTotal).toBe(0);
    const second = exportStudioIfc({ ...d, id: "doc-structure" }, meta);
    expect(guids(second)).toEqual(guids(ifc));
    expect(relire(second).d.architecture?.map(nu)).toEqual([poteau, oblique, carre, inverse]);
  });

  it("transformation déclarée : position, orientation et cote suivent, l'identité reste", () => {
    const { d } = relire(ifcDe({ ...poteau, position: { x: 1, y: 0 } }, { ...poutre, start: { x: 0, y: 0 }, end: { x: 5, y: 0 } }), { transformation: { dx: 10, dy: 20, dz: 1, rotation: Math.PI / 2 } });
    expect(d.architecture?.[0]).toMatchObject({ id: "c1", position: { x: 10, y: 21 }, rotation: expect.closeTo(0.7 + Math.PI / 2, 12), base: 4.15 });
    expect(d.architecture?.[1]).toMatchObject({ id: "b1", start: { x: 10, y: 20 }, end: { x: 10, y: 25 }, base: 6.4 });
  });

  // Altérations hors de l'appel it.each, comme pour les dalles.
  const valeur = (nom: string, type: string, v: string) => (l: string) => l.replace(new RegExp("('" + nom + "',\\$," + type + "\\()[^)]*"), (_t, debut: string) => debut + v);
  const discordantes = [
    ["largeur du poteau", poteau, valeur("Width", "IFCLENGTHMEASURE", "0.41"), /section ou l’orientation/],
    ["orientation du poteau, demi-tour", poteau, valeur("RotationZ", "IFCPLANEANGLEMEASURE", String(0.7 + Math.PI)), /section ou l’orientation/],
    ["hauteur du poteau", poteau, valeur("Height", "IFCLENGTHMEASURE", "2.9"), /concorde pas avec le corps IFC : Height/],
    ["volume du poteau", poteau, valeur("Volume", "IFCVOLUMEMEASURE", "0.3"), /volume Studio/],
    ["orientation absente", poteau, (l: string) => l.replace("'RotationZ'", "'Autre'"), /Orientation du poteau/],
    ["hauteur de la poutre", poutre, valeur("Height", "IFCLENGTHMEASURE", "0.5"), /concorde pas avec le corps IFC/],
    ["largeur de la poutre", poutre, valeur("Width", "IFCLENGTHMEASURE", "0.31"), /section de la poutre/],
    ["longueur de la poutre", poutre, valeur("Length", "IFCLENGTHMEASURE", "41"), /concorde pas avec le corps IFC : Length/],
    ["volume de la poutre", poutre, valeur("Volume", "IFCVOLUMEMEASURE", "1"), /volume Studio/],
    ["marqueur d'export perdu", poutre, (l: string) => l.replace("'Fadi_StudioExport'", "'Autre'"), /Preuve de l’export natif/],
  ] as const;
  it.each(discordantes)("preuve discordante (%s) : conservée non native avec son motif, jamais un prisme", (_nom, element, alterer, motif) => {
    const ifc = ifcDe(element), altere = alterer(ifc);
    expect(altere).not.toBe(ifc);
    const { r, d } = relire(altere);
    expect([d.architecture ?? [], d.solides ?? []]).toEqual([[], []]);
    expect(d.nonNatifs).toHaveLength(1);
    expect(r.commandes.find((c) => c.toolId === "studio.nonnatif.conserver")!.params).toMatchObject({ origine: { entite: element.type === "column" ? "IfcColumn" : "IfcBeam" }, detail: expect.stringMatching(motif) });
  });

  it("identifiant déjà pris : refusé, jamais renommé ; sans preuve Studio, non natif comme avant", () => {
    const { r } = relire(ifcDe(poteau), { document: validateStudioDocument({ ...newStudioDocument("doc-pris"), architecture: [poteau] }) });
    expect(r.commandes.at(-1)!.params).toMatchObject({ detail: "StudioId déjà pris dans le document." });
    const tiers = relire(ifcDe(poteau, poutre).replace("'Fadi_StudioColumn'", "'Autre'").replace("'Fadi_StudioBeam'", "'Autre'"));
    expect(tiers.r.rapport.entites.total).toBe(0);
    expect(tiers.d.nonNatifs?.map((n) => [n.origine.entite, n.raison, n.empreinte?.length])).toEqual([["IfcColumn", "type-sans-equivalent", 4], ["IfcBeam", "type-sans-equivalent", undefined]]);
  });
});
