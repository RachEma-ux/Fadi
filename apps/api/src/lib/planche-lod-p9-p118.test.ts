// LOD-P9 · escaliers natifs de P.118 : relevé pur des volées et des tracés de paliers, retour IFC Atelier → Planche
// vierge → export, puis réimport isolé et second export, dans les trois schémas. Tout est fait en mémoire.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { exporterIfc, guidIfc as guidAtelier, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  SCHEMAS_IFC, exporterEscalierIfcDecompose, exporterIfcStructure, importerIfcStructure, lireIfcStructure, lireStep, modeleVide,
  qualifierEscaliersIfc, refDe, refsDe, releverEscaliersP118, releverPaliersP118, texteDe,
} from "@parcours/sandbox-planche-model";

type Exemple = JeuNatif & {
  nativeId: string; exampleId: string; sourceVersion: string; registry: { id: string; name: string };
  domains: { levels: { id: string; elevation: number }[] };
};

const choix = { niveaux: true, trame: false, georef: false };
const horodatage = "2026-12-20T00:00:00Z";

function importerP118() {
  const source = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url));
  expect(createHash("sha256").update(source).digest("hex")).toBe("c577f1b3e182b81dee915cb6346699a6e5175c50b0899322d7bfac68a56baa83");
  const jeu = JSON.parse(source.toString("utf8")) as Exemple;
  const releve = releverEscaliersP118(jeu);
  const paliers = releverPaliersP118(jeu);
  const atelier = importerModeleNatif(jeu).modele;
  const projet = { id: jeu.nativeId, nom: jeu.registry.name, code: jeu.exampleId };
  const { contenu } = exporterIfc(atelier, { projet, revision: 1, horodatage });
  const ids = [...releve.entrees.map((e) => e.id), ...paliers.map((p) => p.id)].filter((x): x is string => x !== null);
  assert.equal(new Set(ids).size, ids.length);
  const attendus = ids.map((sourceId) => ({ sourceId, globalId: guidAtelier(`${projet.id}|${sourceId}`) }));
  const lecture = lireIfcStructure(contenu);
  const { modele } = importerIfcStructure(modeleVide(), lecture, choix, "atelier.ifc");
  const altitudes = Object.fromEntries(jeu.domains.levels.map((n) => [n.id, n.elevation]));
  return { piece: jeu.nativeId, version: jeu.sourceVersion, jeu, releve, paliers, atelier, contenuAtelier: contenu, attendus, modele, altitudes };
}

let p: ReturnType<typeof importerP118>;
beforeAll(() => { p = importerP118(); }, 120_000);

it("LOD-P9 P.118 : relevé pur, 32 entrées, 5 liaisons A, 13 tracés de paliers documentés", () => {
  const { releve, paliers } = p;
  const compte = (s: string) => releve.entrees.filter((e) => e.statut === s).length;
  expect([releve.entrees.length, compte("documentée"), compte("non évaluée"), compte("référence de plan")]).toEqual([32, 15, 12, 5]);
  expect(releve.liaisons.map((l) => l.depart)).toEqual(["ss", "rdc", "mezz", "r1", "r2"]);
  expect(releve.liaisons.every((l) => l.volees.length === 3 && l.contremarches === 23 && l.paliers.length === 2)).toBe(true);
  expect(paliers).toHaveLength(13);
  expect(paliers.every((t) => t.statut === "documenté" && t.sommets !== null && t.sommets >= 3 && t.coteHaute !== null)).toBe(true);
  // Aucune parenté n'est déduite : le tracé ne porte que son niveau, sa révision, son contour et sa cote.
  expect(Object.keys(paliers[0]!).sort()).toEqual(["coteHaute", "id", "motifs", "niveau", "revision", "sommets", "statut"]);
});

it("LOD-P9 P.118 : l'Atelier écrit 5 IfcStair de 3 IfcStairFlight et 12 IfcStair seuls, paliers en proxy", () => {
  const entites = [...lireStep(p.contenuAtelier).entites.values()];
  const escaliers = entites.filter((e) => e.type === "IFCSTAIR");
  expect(escaliers).toHaveLength(17);
  expect(escaliers.filter((e) => e.args[6] !== null)).toHaveLength(12);
  const volees = entites.filter((e) => e.type === "IFCSTAIRFLIGHT");
  expect(volees).toHaveLength(15);
  expect(volees.every((e) => e.args[6] !== null)).toBe(true);
  const parGuid = new Map(entites.map((e) => [texteDe(e.args[0]), e.type]));
  const paliers = p.attendus.filter((a) => p.paliers.some((t) => t.id === a.sourceId));
  expect(paliers.map((a) => parGuid.get(a.globalId))).toEqual(paliers.map(() => "IFCBUILDINGELEMENTPROXY"));
  // La Planche vierge garde 27 escaliers et 13 paliers par GlobalId ; les 5 références de plan, sans corps, sont perdues.
  const occ = new Set(Object.values(p.modele.racine.occurrences).map((o) => o.ifc?.globalId));
  const garde = (s: string) => p.attendus.filter((a) => p.releve.entrees.some((e) => e.id === a.sourceId && e.statut === s) && occ.has(a.globalId)).length;
  expect([garde("documentée"), garde("non évaluée"), garde("référence de plan")]).toEqual([15, 12, 0]);
  expect(paliers.filter((a) => occ.has(a.globalId))).toHaveLength(13);
});

it.each(SCHEMAS_IFC)("LOD-P9 P.118 %s : identité, corps et contenance relus, 15 volées sous leurs 5 escaliers, acceptation NE", (schema) => {
  const options = { schema, georef: false, reference: null, nom: p.piece, maintenant: new Date(horodatage) };
  const premier = exporterIfcStructure(p.modele, options);
  const { modele } = importerIfcStructure(modeleVide(), lireIfcStructure(premier.contenu), choix, premier.nomFichier);
  const second = exporterIfcStructure(modele, options);
  const r = qualifierEscaliersIfc({ ...p, schema, contenu: premier.contenu, reexport: { contenu: second.contenu } });
  expect(r.unite).toBe(true);
  expect(r.acceptationP118).toBe("NE");
  expect(r.bilan).toEqual({ entrees: 32, documentees: 15, nonEvaluees: 12, referencesPlan: 5, liaisons: 5, contremarches: 115,
    paliersDeclares: 10, tracesPaliers: 13, voleesQualifiees: 15, paliersQualifies: 0, perdusAuReexport: 0 });
  expect(r.motifs).toEqual([]);
  // Les 5 escaliers de l'Atelier traversent la Planche avec leur identité et leurs volées.
  const reunis = (contenu: string) => {
    const { entites } = lireStep(contenu), nom = (id: number | null) => texteDe(entites.get(id!)?.args[0]);
    return [...entites.values()].filter((e) => e.type === "IFCRELAGGREGATES" && entites.get(refDe(e.args[4])!)?.type === "IFCSTAIR")
      .map((e) => [nom(refDe(e.args[4])), ...refsDe(e.args[5]).map(nom).sort()].join()).sort();
  };
  expect(reunis(p.contenuAtelier)).toHaveLength(5);
  expect(reunis(premier.contenu)).toEqual(reunis(p.contenuAtelier));
  expect(reunis(second.contenu)).toEqual(reunis(p.contenuAtelier));
  const volees = r.lignes.filter((l) => l.genre === "volee" && l.statut !== "hors décompte physique");
  expect(volees).toHaveLength(27);
  for (const l of volees) {
    expect.soft(l, l.sourceId ?? "sans identifiant").toMatchObject({ corps: true, zLocal: true, conserve: true,
      ...(l.statutReleve === "documenté" ? { classe: "IFCSTAIRFLIGHT", decomposition: { volees: 3, paliers: 0 }, statut: "qualifiée" } : { classe: "IFCSTAIR", decomposition: null, statut: "non évaluée" }) });
    expect.soft(l.etage, l.sourceId ?? "sans identifiant").not.toBeNull();
    expect.soft(l.altitudeEtage, l.sourceId ?? "sans identifiant").toBe(p.altitudes[l.niveau]);
    expect.soft(l.motifs, l.sourceId ?? "sans identifiant").toEqual(l.statutReleve === "documenté" ? [] : ["releve-non-documente", "decomposition-absente"]);
  }
  // Les 12 volées non évaluées au relevé le restent, même relues dans l'IFC.
  expect(volees.filter((l) => l.statut === "non évaluée").every((l) => l.motifs.includes("releve-non-documente"))).toBe(true);
  // Les 5 références de plan, sans corps, ne sont pas écrites et restent hors décompte physique, avec leur motif.
  const refs = r.lignes.filter((l) => l.statut === "hors décompte physique");
  expect(refs).toHaveLength(5);
  expect(refs.every((l) => l.classe === null && l.motifs.includes("reference-de-plan") && l.motifs.includes("objet-absent-de-l-export"))).toBe(true);
  // Les paliers sont relus en proxy, avec corps et contenance, mais leur classe et leur parenté restent non évaluées.
  const paliers = r.lignes.filter((l) => l.genre === "palier");
  expect(paliers).toHaveLength(13);
  for (const l of paliers) {
    expect.soft(l, l.sourceId ?? "sans identifiant").toMatchObject({ classe: "IFCBUILDINGELEMENTPROXY", corps: true, zLocal: true, conserve: true, statut: "non évaluée" });
    expect.soft(l.motifs, l.sourceId ?? "sans identifiant").toEqual(expect.arrayContaining(["palier-sans-classe-landing", "parente-palier-non-declaree"]));
  }
// Deux exports et trois lectures de P.118 : 23 à 31 s sur un banc chargé, au-delà du délai commun de 20 s.
}, 120_000);

it("LOD-P9 P.118 : un export altéré ou un réexport perdu est relevé, jamais réparé", () => {
  const options = { schema: "IFC4" as const, georef: false, reference: null, nom: p.piece, maintenant: new Date(horodatage) };
  const premier = exporterIfcStructure(p.modele, options);
  const cible = p.attendus.find((a) => p.releve.entrees.some((e) => e.id === a.sourceId && e.statut === "documentée"))!;
  // GlobalId dupliqué : la ligne n'est plus qualifiée.
  const position = premier.contenu.indexOf(`=IFCSTAIRFLIGHT('${cible.globalId}'`);
  assert(position >= 0);
  const debut = premier.contenu.lastIndexOf("\n", position) + 1, fin = premier.contenu.indexOf("\n", position) + 1;
  const double = premier.contenu.slice(0, fin) + premier.contenu.slice(debut, fin).replace(/^#(\d+)=/, (_m, n) => `#${Number(n) + 900000}=`) + premier.contenu.slice(fin);
  const r1 = qualifierEscaliersIfc({ ...p, schema: "IFC4", contenu: double });
  expect(r1.lignes.find((l) => l.sourceId === cible.sourceId)).toMatchObject({ statut: "non évaluée", motifs: expect.arrayContaining(["globalid-ambigu"]) });
  // Réexport sans l'objet : identité non conservée.
  const r2 = qualifierEscaliersIfc({ ...p, schema: "IFC4", contenu: premier.contenu, reexport: { contenu: premier.contenu.replaceAll(cible.globalId, "0000000000000000000000") } });
  expect(r2.lignes.find((l) => l.sourceId === cible.sourceId)).toMatchObject({ conserve: false, statut: "non évaluée", motifs: expect.arrayContaining(["identite-non-conservee"]) });
  expect(r2.bilan.perdusAuReexport).toBe(1);
  // Altitude d'étage source divergente : refusée.
  const r3 = qualifierEscaliersIfc({ ...p, schema: "IFC4", contenu: premier.contenu, altitudes: { ...p.altitudes, [p.releve.entrees.find((e) => e.id === cible.sourceId)!.niveau]: 999 } });
  expect(r3.lignes.find((l) => l.sourceId === cible.sourceId)?.motifs).toContain("altitude-etage-divergente");
  // Schéma déclaré différent : export illisible.
  expect(qualifierEscaliersIfc({ ...p, schema: "IFC2X3", contenu: premier.contenu }).motifs).toContain("export illisible ou d'un autre schéma");
  expect(qualifierEscaliersIfc({ ...p, schema: "IFC4", contenu: premier.contenu }).acceptationP118).toBe("NE");
}, 120_000);

// Les témoins « droit » (poserEscalier) et « L » (poserObjetEscalierV2) sont contrôlés à part dans
// packages/sandbox-planche-model/src/escaliers-ifc.test.ts ; ils n'ont aucune valeur probante pour P.118.
it("LOD-P9 P.118 : l'export décomposé dédié refuse IFC4X3_ADD2 et ne décompose pas un escalier importé", () => {
  const options = { nom: p.piece, maintenant: new Date(horodatage) };
  const cible = p.attendus.find((a) => p.releve.entrees.some((e) => e.id === a.sourceId && e.statut === "documentée"))!;
  const occurrence = Object.entries(p.modele.racine.occurrences).find(([, o]) => o.ifc?.globalId === cible.globalId)![0];
  expect(exporterEscalierIfcDecompose(p.modele, occurrence, { ...options, schema: "IFC4X3_ADD2" as never }))
    .toEqual({ ok: false, erreur: "non-evaluee", motif: "schéma non pris en charge" });
  for (const schema of ["IFC2X3", "IFC4"] as const) {
    expect(exporterEscalierIfcDecompose(p.modele, occurrence, { ...options, schema })).toMatchObject({ ok: false, erreur: "non-evaluee" });
  }
});
