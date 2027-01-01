/** LOD-P4. Parcours réel de P.118 en mémoire, sans serveur ni base de données. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { exporterIfc, guidIfc as guidAtelier, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  SCHEMAS_IFC, enumDe, exporterIfcStructure, importerIfcStructure, lireIfcStructure, lireStep,
  modeleVide, qualifierNiveauxIfc, refDe, refsDe, texteDe,
} from "@parcours/sandbox-planche-model";

type Exemple = JeuNatif & {
  nativeId: string; exampleId: string; sourceVersion: string; registry: { name: string };
  domains: { levels: { id: string; elevation: number }[]; floorDesign: { levels: Record<string, { id: string; elevation: number }> } };
};

const choix = { niveaux: true, trame: false, georef: false };
const horodatage = "2026-12-20T00:00:00Z"; // Même horloge de recette que Q01.

function importerP118() {
  const source = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url));
  expect(createHash("sha256").update(source).digest("hex")).toBe("b16ad98cfa35eb2dcca780972ed52b3aca9d53c9cebb9af0501ce49f3334af82");
  const jeu = JSON.parse(source.toString("utf8")) as Exemple;
  // La suite Q01 vérifie l'égalité des modèles qualifié et public sur cette même pièce.
  // Avant l'import public, contrôler les deux listes brutes sans profiter des replis de l'importeur.
  const { levels, floorDesign } = jeu.domains;
  assert(jeu.nativeId && jeu.nativeId === jeu.registry.id && jeu.sourceVersion);
  assert.equal(levels.length, 6);
  assert.equal(new Set(levels.map(n => n.id)).size, 6);
  assert.equal(Object.keys(floorDesign.levels).length, 6);
  const atelier = importerModeleNatif(jeu).modele;
  for (const { id, elevation } of levels) {
    assert(id && Object.hasOwn(floorDesign.levels, id) && Number.isFinite(elevation));
    assert.equal(floorDesign.levels[id]?.id, id);
    assert.equal(floorDesign.levels[id]?.elevation, elevation);
    assert.equal(atelier.niveaux[id]?.elevation, elevation);
  }
  const projet = { id: jeu.nativeId, nom: jeu.registry.name, code: jeu.exampleId };
  const { contenu } = exporterIfc(atelier, { projet, revision: 1, horodatage });

  // Unité explicitement reliée au projet, sans créditer l'échelle de repli du lecteur.
  const { entites } = lireStep(contenu);
  const projets = [...entites.values()].filter(e => e.type === "IFCPROJECT");
  assert.equal(projets.length, 1);
  const unites = entites.get(refDe(projets[0]!.args[8])!);
  assert.equal(unites?.type, "IFCUNITASSIGNMENT");
  const longueurs = refsDe(unites.args[0]).map(id => entites.get(id)).filter(u => enumDe(u?.args[1]) === "LENGTHUNIT");
  assert.equal(longueurs.length, 1);
  assert.equal(longueurs[0]?.type, "IFCSIUNIT");
  assert.equal(longueurs[0].args[2], null);
  assert.equal(enumDe(longueurs[0].args[3]), "METRE");

  const lecture = lireIfcStructure(contenu);
  const { modele, niveaux } = importerIfcStructure(modeleVide(), lecture, choix, "atelier.ifc");
  assert.equal(lecture.etages.length, 6);
  assert.equal(niveaux, 6);
  const occurrences = Object.values(modele.racine.occurrences);
  const parGuid = new Map(occurrences.map(o => [o.ifc?.globalId, o]));
  assert.equal(parGuid.size, occurrences.length);
  assert(!parGuid.has(undefined));
  const preuves = jeu.domains.levels.map(({ id: sourceId, elevation }) => {
    // Le seul pont d'identité est la contenance des objets IFC de l'étage Atelier.
    const etage = guidAtelier(`${projet.id}|niveau|${sourceId}`);
    const entitesEtage = [...entites.values()].filter(e => texteDe(e.args[0]) === etage);
    assert.equal(entitesEtage.length, 1);
    assert.equal(entitesEtage[0]?.type, "IFCBUILDINGSTOREY");
    assert.equal(entitesEtage[0]?.args[9], elevation);
    const etages = lecture.etages.filter(e => e.globalId === etage);
    assert.equal(etages.length, 1);
    assert.equal(etages[0]!.altitude, elevation);
    const temoins = lecture.objets.filter(o => o.etage === etage).map(o => o.globalId);
    assert(temoins.length > 0);
    assert.equal(new Set(temoins).size, temoins.length);
    const rattachements = new Set(temoins.map(g => parGuid.get(g)?.niveau));
    assert.equal(rattachements.size, 1);
    const [niveauId] = rattachements;
    assert(niveauId);
    assert.equal(modele.annotations?.niveaux?.[niveauId]?.altitude, elevation);
    const planId = jeu.domains.floorDesign.levels[sourceId]!.id;
    return { sourceId, planId, niveauId, altitude: elevation, unite: "m" as const, repere: "local" as const,
      datum: null, reference: null, temoins };
  });
  assert.equal(new Set(preuves.map(p => p.niveauId)).size, 6);
  const temoins = preuves.flatMap(p => p.temoins);
  assert.equal(temoins.length, 1421);
  assert.equal(new Set(temoins).size, temoins.length);
  const pans = new Map(Object.values(atelier.objets).filter(o => o.classe === "toiture")
    .map(o => [guidAtelier(`${projet.id}|pan|${o.id}`), o.niveauId]));
  assert.equal(pans.size, 2);
  for (const [pan, niveau] of pans) {
    assert(preuves.find(p => p.sourceId === niveau)?.temoins.includes(pan));
  }
  return { piece: jeu.nativeId, version: jeu.sourceVersion, modele, preuves };
}

let exemple: ReturnType<typeof importerP118>;
beforeAll(() => { exemple = importerP118(); }, 120_000);

// L'export Planche écrit une définition par ligne. Répéter le numéro STEP du produit
// ou de sa relation, sans dépendre de leur rang dans le schéma exporté.
function repeterDefinition(contenu: string, type: string, guid: string) {
  const position = contenu.indexOf(`=${type}('${guid}'`);
  assert(position >= 0);
  const debut = contenu.lastIndexOf("\n", position) + 1;
  const fin = contenu.indexOf("\n", position) + 1;
  assert(fin > debut);
  return contenu.slice(0, fin) + contenu.slice(debut);
}

it.each(SCHEMAS_IFC)("LOD-P4 P.118 %s : six cotes locales et six GlobalId d'étage gardés au réexport, sans datum", schema => {
  const options = { schema, georef: false, reference: null, nom: exemple.piece, maintenant: new Date(horodatage) };
  const premier = exporterIfcStructure(exemple.modele, options);
  const lecture = lireIfcStructure(premier.contenu);
  const { modele, niveaux } = importerIfcStructure(modeleVide(), lecture, choix, premier.nomFichier);
  const second = exporterIfcStructure(modele, options);
  assert.equal(niveaux, 6);
  assert.equal(lecture.etages.length, 6);
  const guids = new Set(lecture.etages.map(e => e.globalId));
  assert.equal(guids.size, 6);
  for (const { sourceId } of exemple.preuves) {
    // Q15 : la Planche écrit le GlobalId de l'étage source, jamais un identifiant de rechange.
    assert(guids.has(guidAtelier(`${exemple.piece}|niveau|${sourceId}`)));
  }
  const relus = [...lireStep(second.contenu).entites.values()].filter(e => e.type === "IFCBUILDINGSTOREY")
    .map(e => texteDe(e.args[0]));
  assert.equal(relus.length, 6);
  assert.equal(new Set(relus).size, 6);
  assert(relus.every(g => g && guids.has(g)));

  const rapport = qualifierNiveauxIfc({ ...exemple, schema, contenu: premier.contenu, reexport: { modele, contenu: second.contenu } });
  expect(rapport.acceptationP118).toBe("NE");
  expect(rapport.lignes).toHaveLength(6);
  expect(new Set(rapport.lignes.map(l => l.globalIdReexport)).size).toBe(6);
  for (const { sourceId, niveauId, altitude } of exemple.preuves) {
    const ligne = rapport.lignes.find(l => l.sourceId === sourceId);
    // La conservation LOD-P4 exige aussi le même identifiant interne. Chaque import le compte à neuf : il ne coïncide que si
    // les deux lectures ont créé autant d'éléments avant cet étage.
    const memeId = modele.annotations?.niveaux?.[niveauId]?.altitude === altitude;
    expect(ligne).toMatchObject({ niveauId, altitudeLocaleMetres: altitude, datumVertical: null, globalId: guidAtelier(`${exemple.piece}|niveau|${sourceId}`),
      identite: true, zLocal: true, zLocalReexport: true, unite: true, elevation: true, placement: true, datum: false, conserve: memeId });
    expect(relus).toContain(ligne?.globalIdReexport);
    expect(ligne?.globalIdReexport).toBe(ligne?.globalId);
    expect(ligne?.motifs).toEqual(expect.arrayContaining(["datum-absent", ...(memeId ? [] : ["identite-non-conservee"])]));
    expect(ligne?.motifs.includes("identite-non-conservee" as never)).toBe(!memeId);
  }

  const pan = guidAtelier(`${exemple.piece}|pan|EX118-roof`);
  const relation = guidAtelier(`${exemple.piece}|rel-toit|EX118-roof`);
  const niveau = exemple.preuves.find(p => p.temoins.includes(pan));
  assert(niveau);
  const agregations = (lu: typeof lecture) => (lu.pansToiture ?? []).filter(p => p.lien).map(p => p.pan).sort();
  const pans = agregations(lecture);
  assert.equal(lecture.objets.length, 1421);
  assert.equal(pans.length, 2);
  assert.equal(new Set(pans).size, 2);
  assert(lecture.pansToiture?.some(p => p.pan === pan && p.lien?.relation === relation));
  let libre = 1;
  for (const m of premier.contenu.matchAll(/^#(\d+)=/gm)) libre = Math.max(libre, Number(m[1]) + 1);
  const direction = `#${libre}=IFCDIRECTION((1.,0.));\n`;
  const motif = "definition-step-dupliquee";
  for (const cas of ["direction", "pan", "relation"] as const) {
    const contenu = cas === "direction" ? premier.contenu.replace("DATA;", "DATA;\n" + direction.repeat(2))
      : cas === "pan" ? repeterDefinition(premier.contenu, "IFCSLAB", pan)
        : repeterDefinition(premier.contenu, "IFCRELAGGREGATES", relation);
    assert(contenu.length > premier.contenu.length);
    const lu = lireIfcStructure(contenu);
    const { lignes } = qualifierNiveauxIfc({ ...exemple, schema, contenu });
    const touche = cas !== "direction";
    const refus = touche ? [niveau.sourceId] : [];
    expect.soft(lu.objets.length, cas).toBe(lecture.objets.length - (cas === "pan" ? 1 : 0));
    expect.soft(agregations(lu), cas).toEqual(touche ? pans.filter(id => id !== pan) : pans);
    expect.soft(lu.pertesToitures?.some(p => p.motif === motif) ?? false, cas).toBe(touche);
    expect.soft(lignes, cas).toHaveLength(6);
    expect.soft(lignes.filter(l => !l.zLocal).map(l => l.sourceId), cas).toEqual(refus);
    expect.soft(lignes.filter(l => l.motifs.some(m => m === motif)).map(l => l.sourceId), cas).toEqual(refus);
    if (touche) {
      expect.soft(lu.objets.find(o => o.globalId === pan)?.etage, cas).toBe(cas === "pan" ? undefined : null);
      expect.soft(lignes.find(l => l.sourceId === niveau.sourceId), cas).toMatchObject({ identite: false, altitudeLocaleMetres: null });
    }
  }
}, 120_000);
