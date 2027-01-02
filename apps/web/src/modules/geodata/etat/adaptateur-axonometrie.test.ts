import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  COMPOSITION_INITIALE, FORMAT_DIAGRAMME, entreesCanoniquesDiagramme,
  type ContexteDiagramme, type DefinitionDiagramme, type SourceDiagramme,
} from "@parcours/geodata-model";
import {
  cleObjetDiagramme, preparerAxonometrie, type GeometrieCoucheDiagramme, type LectureGeometrieDiagramme,
} from "./adaptateur-axonometrie";

const empreinte = (entrees: string) => createHash("sha256").update(entrees).digest("hex");
const repere: GeometrieCoucheDiagramme["repere"] = {
  id: "repere-temoin", origine: [12, 13, 0], axes: ["est", "nord", "haut"], unite: "m",
  transformation: { id: "transformation-temoin", version: "v1" },
};
const vertical = { id: "vertical-temoin", version: "v1" };

/** Témoin synthétique local, avec objets de même identifiant dans deux couches. */
function temoin() {
  const sources: SourceDiagramme[] = ["premiere", "seconde"].map(coucheId => ({
    coucheId, versionId: "v1", empreinte: empreinte(coucheId), analytique: true,
    spatial: { crsSource: "OGC:CRS84", unite: "deg",
      vertical: coucheId === "premiere" ? vertical : { etat: "sans objet" }, repereLocal: repere },
  }));
  const definition: DefinitionDiagramme = {
    format: FORMAT_DIAGRAMME, id: "temoin-synthetique", revision: 1, gabarit: { id: "temoin", version: "v1" },
    demande: {
      format: "geospatial-diagram-reference/1", zone: { zoneId: "zone", revision: 1, crsSource: "OGC:CRS84" },
      composition: { carteId: "carte", revision: 1 }, methode: { id: "temoin", version: "v1" },
    },
    sources, decoupage: { mode: "aucun" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: {
      carte: {
        ...COMPOSITION_INITIALE, couches: sources.map(({ coucheId, versionId }) => ({
          coucheId, versionId, opacite: 1, visible: true, filtre: null, style: { mode: "categories" },
        })),
      },
      legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [],
    },
  };
  const portee = { espaceId: "espace-temoin", cloisonId: "membre-temoin" };
  const contexte: ContexteDiagramme = {
    portee, usage: "consultation", verdict: {
      reference: "consultation-temoin", portee, usage: "consultation", diagrammeId: definition.id, revision: definition.revision,
    },
    demande: definition.demande, gabarit: definition.gabarit, composition: definition.presentation.carte,
    couches: sources.map(source => ({
      source, coucheId: source.coucheId, versionId: source.versionId, droits: { consultation: "autorise" },
      attribution: "Témoin synthétique", licence: "Témoin",
    })),
    resultats: [], empreinteEntrees: empreinte,
  };
  const geometries: LectureGeometrieDiagramme = {
    referenceVerdict: "consultation-temoin",
    couches: sources.map((source, i) => ({
      coucheId: source.coucheId, versionId: source.versionId, empreinteSource: source.empreinte, repere,
      elevation: i === 0 ? { mode: "vertical", reference: vertical } : { mode: "planimetrique" },
      objets: [{ id: "objet", couleur: "#173b43", triangles: [0, 1, 2],
        positions: i === 0 ? [0, 0, 2, 1, 0, 3, 0, 1, 4] : [0, 0, 1, 0, 0, 1] }],
    })),
  };
  return { definition, contexte, geometries };
}

describe("GDE-L06 · préparation de l’axonométrie", () => {
  it("T05 rend les positions métriques sans modifier les géométries sources et garde les identités qualifiées", () => {
    const { definition, contexte, geometries } = temoin();
    const initial = JSON.stringify(geometries);
    const vue = preparerAxonometrie(definition, contexte, geometries);
    expect(vue.etat).toBe("disponible");
    if (vue.etat !== "disponible") return;
    const [volume, plan] = vue.calques;
    expect(volume?.objets[0]?.objetId).toBe(cleObjetDiagramme("premiere", "v1", "objet"));
    expect(plan?.objets[0]?.objetId).toBe(cleObjetDiagramme("seconde", "v1", "objet"));
    expect(Array.from(volume!.objets[0]!.positions)).toEqual([0, 0, 2, 1, 0, 3, 0, 1, 4]);
    expect(Array.from(plan!.objets[0]!.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(plan?.elevation).toEqual({ mode: "planimetrique" });
    expect(JSON.stringify(geometries)).toBe(initial);
  });

  it("ne crée ni clé de remplacement ni maillage pour une identité manquante ou ambiguë", () => {
    const { definition, contexte, geometries } = temoin();
    const [couche, seconde] = geometries.couches;
    const objet = couche!.objets[0]!;
    for (const objets of [[{ ...objet, id: "" }], [objet, objet]]) {
      expect(preparerAxonometrie(definition, contexte, {
        ...geometries, couches: [{ ...couche!, objets }, seconde!],
      })).toEqual({ etat: "indisponible", motif: "preuve-incoherente", actualisationVolontaire: false });
    }
  });

  it("refuse le document pour une géométrie ou un système de référence discordants", () => {
    const { definition, contexte, geometries } = temoin();
    const [couche, seconde] = geometries.couches;
    const objet = couche!.objets[0]!;
    const variantes: readonly [Partial<GeometrieCoucheDiagramme>, string][] = [
      [{ repere: { ...repere, axes: ["nord", "est", "haut"] } }, "repere-incompatible"],
      [{ repere: { ...repere, transformation: { ...repere.transformation, version: "v2" } } }, "repere-incompatible"],
      [{ elevation: { mode: "vertical", reference: { ...vertical, version: "v2" } } }, "repere-incompatible"],
      [{ empreinteSource: empreinte("autre empreinte") }, "preuve-incoherente"],
      [{ versionId: "v2" }, "preuve-incoherente"],
      [{ objets: [{ ...objet, triangles: [0, 0, 0] }] }, "surface-absente"],
      [{ objets: [{ ...objet, positions: [0, 0, 0, 1, 1, 1, 2, 2, 2] }] }, "surface-absente"],
      [{ objets: [{ ...objet, triangles: [1, 2, 3] }] }, "geometrie-indisponible"],
      [{ objets: [{ ...objet, positions: [Infinity, ...objet.positions.slice(1)] }] }, "geometrie-indisponible"],
    ];
    for (const [changement, motif] of variantes) {
      expect(preparerAxonometrie(definition, contexte, {
        ...geometries, couches: [{ ...couche!, ...changement }, seconde!],
      })).toEqual({ etat: "indisponible", motif, actualisationVolontaire: false });
    }
  });

  it("lit une voie en segments, sans largeur, et refuse une ligne sans longueur ou mal formée (GEO-110)", () => {
    const { definition, contexte, geometries } = temoin();
    const [couche, seconde] = geometries.couches;
    const voie = { id: "voie", couleur: "#173b43", triangles: [], positions: [0, 0, 2, 3, 0, 2, 3, 0, 2, 3, 4, 5], segments: [0, 1, 1, 2, 2, 3] };
    const lire = (objet: object) => preparerAxonometrie(definition, contexte,
      { ...geometries, couches: [{ ...couche!, objets: [{ ...voie, ...objet }] }, seconde!] });
    const vue = lire({});
    if (vue.etat !== "disponible") throw new Error(vue.motif);
    const lu = vue.calques[0]!.objets[0]!;
    // Le segment de longueur nulle, entre deux sommets confondus, est retiré.
    expect([Array.from(lu.positions), Array.from(lu.segments!), lu.indices.length]).toEqual([[0, 0, 2, 3, 0, 2, 3, 0, 2, 3, 4, 5], [0, 1, 2, 3], 0]);
    expect(lire({ segments: [1, 2] })).toMatchObject({ motif: "surface-absente" });
    for (const objet of [{ segments: [0] }, { segments: [0, 9] }, { segments: [] }, { segments: "01" }, { triangles: [0, 1, 3] }])
      expect(lire(objet)).toMatchObject({ motif: "geometrie-indisponible" });
  });

  it("utilise D2 avant de restituer une seule géométrie et refuse une réponse de lecture périmée", () => {
    const { definition, contexte, geometries } = temoin();
    expect(preparerAxonometrie(definition, { ...contexte, composition: null }, geometries))
      .toEqual({ etat: "indisponible", motif: "preuve-incoherente", actualisationVolontaire: false });
    expect(preparerAxonometrie(definition, { ...contexte, verdict: null }, geometries)).toMatchObject({ etat: "indisponible" });
    expect(preparerAxonometrie(definition, contexte, { ...geometries, referenceVerdict: "lecture-precedente" }))
      .toEqual({ etat: "indisponible", motif: "preuve-incoherente", actualisationVolontaire: false });
    const demande = { ...contexte.demande, zone: { ...contexte.demande.zone, revision: 2 } };
    expect(preparerAxonometrie(definition, { ...contexte, demande }, geometries))
      .toEqual({ etat: "indisponible", motif: "lecture-indisponible", actualisationVolontaire: true });
  });

  it("préserve l’ordre déclaré lorsque le premier calque est masqué, avec le contrôle de ses droits", () => {
    const { definition, contexte, geometries } = temoin();
    definition.presentation.carte = {
      ...definition.presentation.carte, couches: definition.presentation.carte.couches
        .map(c => c.coucheId === "premiere" ? { ...c, visible: false } : c),
    };
    expect(preparerAxonometrie(definition, contexte, geometries))
      .toMatchObject({ etat: "disponible", calques: [{ coucheId: "seconde", rang: 1, rangVisible: 0 }] });
    const couches = contexte.couches.map(c => c.coucheId === "premiere" ? { ...c, droits: null } : c);
    expect(preparerAxonometrie(definition, { ...contexte, couches }, geometries))
      .toMatchObject({ etat: "indisponible", actualisationVolontaire: false });
  });

  it("reprend l’apparence locale sans réutiliser une géométrie lue pour un autre filtre", () => {
    const { definition, contexte, geometries } = temoin();
    const carte = definition.presentation.carte;
    const couches = carte.couches.slice().reverse().map(c => ({
      ...c, opacite: 0.5, style: { mode: "simple", couleur: "#123456" } as const,
    }));
    expect(preparerAxonometrie(definition, contexte, geometries, { ...carte, couches })).toMatchObject({
      etat: "disponible",
      calques: [
        { coucheId: "seconde", rang: 0, rangVisible: 0, objets: [{ couleur: "#123456", opacite: 0.5 }] },
        { coucheId: "premiere", rang: 1, rangVisible: 1, objets: [{ couleur: "#123456", opacite: 0.5 }] },
      ],
    });
    const filtre = { propriete: "attribut", operateur: "egal" as const, valeur: "temoin" };
    expect(preparerAxonometrie(definition, contexte, geometries, {
      ...carte, couches: [{ ...couches[0]!, filtre }, couches[1]!],
    })).toMatchObject({ etat: "indisponible", motif: "geometrie-indisponible" });
  });

  it("consomme un découpage seulement par l’artefact du résultat rouvert avec son empreinte", () => {
    const { definition, contexte, geometries } = temoin();
    definition.decoupage = { mode: "zone", tolerance: 0, unite: "deg" };
    const resultat = {
      id: "resultat", version: "v1", empreinte: empreinte("resultat"),
      empreinteEntrees: empreinte(entreesCanoniquesDiagramme(definition)),
      artefacts: [{ id: "geometrie", version: "v1", empreinte: empreinte("geometrie") }],
    };
    definition.resultats = [resultat];
    const courant = { ...contexte, resultats: [resultat] };
    expect(preparerAxonometrie(definition, courant, geometries)).toMatchObject({ motif: "preuve-incoherente" });
    const couches = geometries.couches.map(c => ({ ...c, artefact: { resultat, contenu: resultat.artefacts[0]! } }));
    expect(preparerAxonometrie(definition, courant, { ...geometries, couches })).toMatchObject({ etat: "disponible" });
  });
});

it("refuse aussi les axes permutés quand toutes les attestations concordent", () => {
  const { definition, contexte, geometries } = structuredCloneSansFonction();
  for (const source of definition.sources) Object.assign(source.spatial.repereLocal, { axes: ["nord", "est", "haut"] });
  for (const couche of geometries.couches) Object.assign(couche.repere, { axes: ["nord", "est", "haut"] });
  expect(preparerAxonometrie(definition, contexte, geometries)).toMatchObject({ motif: "repere-incompatible" });
});
function structuredCloneSansFonction() {
  const { definition, contexte, geometries } = temoin();
  const { empreinteEntrees, ...reste } = contexte;
  const lu = structuredClone({ definition, reste, geometries });
  return { ...lu, contexte: { ...lu.reste, empreinteEntrees } };
}
it("écarte les sommets isolés et réindexe les triangles conservés", () => {
  const { definition, contexte, geometries } = temoin();
  const premier = geometries.couches[0]!, objet = premier.objets[0]!;
  const lu = preparerAxonometrie(definition, contexte, {
    ...geometries, couches: [
      { ...premier, objets: [{ ...objet, positions: [1e9, 1e9, 1e9, ...objet.positions], triangles: [0, 0, 0, 1, 2, 3] }] },
      geometries.couches[1]!,
    ]
  });
  expect(lu.etat).toBe("disponible");
  if (lu.etat === "disponible") {
    const m = lu.calques[0]!.objets[0]!;
    expect(Array.from(m.positions)).toEqual(objet.positions);
    expect(Array.from(m.indices)).toEqual([0, 1, 2]);
  }
});

it("reconnaît le résultat WKB local L02 vérifié et ses surfaces planimétriques en E, N, Z", () => {
  const temoinL02 = temoin();
  const repereL02: GeometrieCoucheDiagramme["repere"] = {
    id: "laea-zone", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m",
    transformation: { id: "laea-wgs84-zone", version: "1" },
  };
  const sources: SourceDiagramme[] = temoinL02.definition.sources.map(source => ({
    ...source, spatial: { ...source.spatial, repereLocal: repereL02, vertical: { etat: "sans objet" } },
  }));
  const provisoire: DefinitionDiagramme = {
    ...temoinL02.definition, sources, decoupage: { mode: "zone", tolerance: 1, unite: "m" },
    demande: { ...temoinL02.definition.demande, methode: { id: "gde-intersection-laea", version: "2" } },
  };
  const reference = {
    id: "resultat-l02", version: "1", empreinte: empreinte("wkb-local"),
    empreinteEntrees: empreinte(entreesCanoniquesDiagramme(provisoire)), artefacts: [],
  };
  const definition: DefinitionDiagramme = { ...provisoire, resultats: [reference] };
  const contexte: ContexteDiagramme = { ...temoinL02.contexte, demande: definition.demande, resultats: [reference],
    couches: temoinL02.contexte.couches.map((c, i) => ({ ...c, source: sources[i]! })) };
  const { id, version, empreinte: empreinteResultat } = reference;
  const couches: GeometrieCoucheDiagramme[] = temoinL02.geometries.couches.map(c => ({
    ...c, repere: repereL02, elevation: { mode: "planimetrique" },
    resultatLocal: { id, version, empreinte: empreinteResultat },
    objets: c.objets.map(o => ({ ...o, positions: [0, 0, 1, 0, 0, 1] })),
  }));
  const geometries = { ...temoinL02.geometries, couches };
  const lu = preparerAxonometrie(definition, contexte, geometries);
  expect(lu.etat).toBe("disponible");
  if (lu.etat === "disponible") {
    expect(lu.repere).toEqual(repereL02);
    expect(lu.calques.map(c => c.elevation)).toEqual([{ mode: "planimetrique" }, { mode: "planimetrique" }]);
  }
  const { resultatLocal: _resultat, ...sansPreuve } = couches[0]!;
  for (const premiere of [
    sansPreuve,
    { ...couches[0]!, resultatLocal: { id, version, empreinte: empreinte("autre-resultat") } },
    { ...couches[0]!, elevation: { mode: "vertical", reference: vertical } as const },
    { ...couches[0]!, repere: { ...repereL02, axes: ["N", "E", "Z"] as [string, string, string] } },
  ]) {
    expect(preparerAxonometrie(definition, contexte, { ...geometries, couches: [premiere, couches[1]!] }).etat).toBe("indisponible");
  }
  const avecArtefact = { ...reference, artefacts: [{ id: "artefact-temoin", version: "1", empreinte: empreinte("artefact") }] };
  for (const resultats of [[avecArtefact], [reference, { ...reference, id: "autre-resultat" }]]) {
    expect(preparerAxonometrie({ ...definition, resultats }, { ...contexte, resultats }, geometries).etat).toBe("indisponible");
  }
  const autreDemande = { ...definition.demande, methode: temoinL02.definition.demande.methode };
  const autreRef = { ...reference, empreinteEntrees: empreinte(entreesCanoniquesDiagramme({ ...definition, demande: autreDemande })) };
  expect(preparerAxonometrie({ ...definition, demande: autreDemande, resultats: [autreRef] },
    { ...contexte, demande: autreDemande, resultats: [autreRef] }, geometries).etat).toBe("indisponible");
});

it("refuse une lecture incomplète et un calque vide à côté d'un calque valide", () => {
  const { definition, contexte, geometries } = temoin();
  const [a, b] = geometries.couches;
  const sansTransformation = { ...a!.repere, transformation: undefined } as unknown as GeometrieCoucheDiagramme["repere"];
  for (const invalide of [
    { ...geometries, couches: undefined } as unknown as LectureGeometrieDiagramme,
    { ...geometries, couches: [{ ...a!, repere: sansTransformation }, b!] },
    { ...geometries, couches: [{ ...a!, objets: [] }, b!] },
  ]) expect(preparerAxonometrie(definition, contexte, invalide).etat).toBe("indisponible");
});

it("G5-004 refuse un artefact vide ou incomplet comme preuve incohérente, sans lever d'erreur", () => {
  const contenu = { id: "contenu", version: "v1", empreinte: empreinte("contenu") };
  const resultat = { ...contenu, id: "resultat", empreinteEntrees: empreinte("entrees") };
  for (const artefact of [{}, { resultat }, { contenu }, { resultat: null, contenu }]) {
    const { definition, contexte, geometries } = temoin();
    const [premiere, ...autres] = geometries.couches;
    const mal = { ...geometries, couches: [{ ...premiere!, artefact } as unknown as GeometrieCoucheDiagramme, ...autres] };
    expect(preparerAxonometrie(definition, contexte, mal))
      .toEqual({ etat: "indisponible", motif: "preuve-incoherente", actualisationVolontaire: false });
  }
});
