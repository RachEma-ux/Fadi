import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, type Composition } from "./composition.js";
import {
  FORMAT_DIAGRAMME, entreesCanoniquesDiagramme, lireDefinitionDiagramme, rouvrirDiagramme,
  type ContexteDiagramme, type DefinitionDiagramme, type SourceDiagramme,
} from "./contrats-diagramme.js";

const hash = "a".repeat(64);
const autre = "b".repeat(64);
const portee = { espaceId: "test", cloisonId: "membre" };
function exemple(): DefinitionDiagramme {
  const sources: SourceDiagramme[] = ["sol", "eau"].map(coucheId => ({
    coucheId, versionId: "v1", empreinte: hash, analytique: true,
    spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
      repereLocal: { etat: "sans objet" } },
  }));
  return {
    format: FORMAT_DIAGRAMME, id: "essai", revision: 1, gabarit: { id: "plan", version: "1" },
    demande: { format: "geospatial-diagram-reference/1",
      zone: { zoneId: "zone", revision: 1, crsSource: "OGC:CRS84" },
      composition: { carteId: "carte", revision: 2 }, methode: { id: "intersection", version: "1" } },
    sources, decoupage: { mode: "zone", tolerance: 0, unite: "deg" },
    disponibilite: { etat: "disponible" },
    resultats: [{ id: "r", version: "1", empreinte: autre, empreinteEntrees: hash,
      artefacts: [{ id: "f", version: "v2", empreinte: hash }] }],
    presentation: {
      carte: { ...COMPOSITION_INITIALE, couches: sources.map(({ coucheId, versionId }) => ({
        coucheId, versionId, visible: coucheId === "sol", opacite: 1, filtre: null, style: { mode: "categories" },
      })) },
      legende: [{ coucheId: "sol", libelle: "Sol" }], masque: null, projection: "mercator",
      espacementM: 0, annotations: [], timeline: [{ id: "debut", instantMs: 0, couches: ["sol"] }],
    },
  };
}
function contexte(d = exemple(), usage: ContexteDiagramme["usage"] = "consultation"): ContexteDiagramme {
  const initial = entreesCanoniquesDiagramme(d);
  return {
    usage, portee, verdict: { reference: "controle", usage, portee, diagrammeId: d.id, revision: d.revision },
    demande: d.demande, gabarit: d.gabarit, composition: d.presentation.carte,
    couches: d.sources.map(source => ({
      coucheId: source.coucheId, versionId: source.versionId, source, attribution: "Test", licence: "Essai",
      droits: { consultation: "autorise", calcul: "autorise", export: "autorise" },
    })),
    resultats: d.resultats, empreinteEntrees: s => s === initial ? hash : autre,
  };
}

describe("GDE-L01 · T01 lecture fermée", () => {
  it("conserve les identifiants, les révisions et les zéros sans exposer le rendu", () => {
    const d = exemple();
    const lu = lireDefinitionDiagramme(JSON.parse(JSON.stringify(d)));
    expect(lu).toEqual(d);
    expect(Object.isFrozen(lu?.resultats[0]?.artefacts[0])).toBe(true);
    expect(Object.isFrozen(d.resultats[0])).toBe(false);
    expect(rouvrirDiagramme(lu, contexte())).toMatchObject({ etat: "disponible", empreinteEntrees: hash,
      referenceVerdict: "controle", provenance: [{ coucheId: "sol" }, { coucheId: "eau" }] });
  });

  it("respecte la normalisation du cap par la composition sans autoriser une extension", () => {
    const d = exemple(), p = d.presentation;
    p.carte = { ...p.carte, camera: { ...p.carte.camera, cap: -0.1 } };
    expect(lireDefinitionDiagramme(d)?.presentation.carte.camera.cap).toBeCloseTo(359.9);
  });

  it.each(["", "geospatial-diagram/2", "geospatial-diagram-reference/1"])("refuse le format %s", format => {
    expect(lireDefinitionDiagramme({ ...exemple(), format })).toBeNull();
  });
  it.each([0, -1, 1.1, Number.MAX_SAFE_INTEGER + 1, null, "1"])("refuse la révision %s", revision => {
    const d = exemple();
    expect(lireDefinitionDiagramme({ ...d, revision })).toBeNull();
    for (const cle of ["zone", "composition"] as const) {
      expect(lireDefinitionDiagramme({ ...d, demande: { ...d.demande, [cle]: { ...d.demande[cle], revision } } })).toBeNull();
    }
  });
  it("refuse les extensions y compris celles normalisées par CE-01 et la composition", () => {
    const d = exemple(), p = d.presentation;
    for (const ajout of [{ id: "" }, { projectId: "x" }, { rendu: {} }, { droits: {} }, { portee },
      { demande: { ...d.demande, zone: { ...d.demande.zone, url: "https://test.invalid" } } },
      { presentation: { ...p, carte: { ...p.carte, camera: { ...p.carte.camera, cle: "x" } } } },
      { presentation: { ...p, legende: [{ coucheId: "sol", libelle: "https://test.invalid" }] } },
    ]) expect(lireDefinitionDiagramme({ ...d, ...ajout })).toBeNull();
  });
  it("accepte « // » dans un texte libre et refuse un schéma d'URL ou un paramètre de clé", () => {
    const d = exemple(), p = d.presentation;
    for (const libelle of ["Zone A // zone B", "1//2"]) {
      expect(lireDefinitionDiagramme({ ...d, presentation: { ...p, legende: [{ coucheId: "sol", libelle }] } })).not.toBeNull();
    }
    for (const libelle of ["voir ftp://test.invalid", "svn+ssh://test.invalid", "api_key=x", "token = x"]) {
      expect(lireDefinitionDiagramme({ ...d, presentation: { ...p, legende: [{ coucheId: "sol", libelle }] } })).toBeNull();
    }
  });
  it("refuse doublons, références orphelines et instants ambigus", () => {
    const d = exemple(), p = d.presentation;
    for (const ajout of [{ sources: [d.sources[0], d.sources[0]] }, { resultats: [...d.resultats, ...d.resultats] },
      { presentation: { ...p, timeline: [{ id: "t", instantMs: 0, couches: ["absente"] }] } },
      { presentation: { ...p, timeline: [...p.timeline!, { id: "t", instantMs: 0, couches: [] }] } },
      { presentation: { ...p, legende: [{ coucheId: "absente", libelle: "Test" }] } },
    ]) expect(lireDefinitionDiagramme({ ...d, ...ajout })).toBeNull();
  });
  it("refuse un CRS, une unité ou une tolérance incompatibles", () => {
    const d = exemple(), s = d.sources[0]!;
    for (const champ of [{ crsSource: "EPSG:0" }, { unite: "m" }, { unite: "inconnue" },
      { repereLocal: { id: "local", origine: [0, 0, 0] } }]) {
      expect(lireDefinitionDiagramme({ ...d, sources: [{ ...s, spatial: { ...s.spatial, ...champ } }, d.sources[1]] })).toBeNull();
    }
    for (const tolerance of [-1, Infinity, NaN, null, undefined]) {
      expect(lireDefinitionDiagramme({ ...d, decoupage: { ...d.decoupage, tolerance } })).toBeNull();
    }
    expect(lireDefinitionDiagramme({ ...d, demande: { ...d.demande,
      zone: { ...d.demande.zone, crsSource: "EPSG:4326" } } })).toBeNull();
  });
  it("ne convertit pas une absence en zéro, ni des degrés en mètres", () => {
    const d = exemple();
    d.disponibilite = { etat: "non évaluée", motif: "Référentiel absent" };
    expect(lireDefinitionDiagramme(d)).toBeNull();
    d.resultats = [];
    expect(lireDefinitionDiagramme(d)?.disponibilite).toEqual(d.disponibilite);
    expect(rouvrirDiagramme(d, contexte(d, "calcul")).etat).toBe("indisponible");
    d.disponibilite = { etat: "disponible" };
    d.decoupage = { mode: "zone", unite: "m", tolerance: 0 };
    expect(rouvrirDiagramme(d, contexte(d, "calcul")).etat).toBe("indisponible");
  });
});

describe("GDE-L01 · T01 réouverture", () => {
  it("refuse sans fuite les droits absents ou retirés même sur une couche masquée", () => {
    for (const usage of ["consultation", "calcul", "export"] as const) {
      const ctx = contexte(exemple(), usage);
      for (const droits of [null, { consultation: "refuse", calcul: "autorise", export: "autorise" },
        { consultation: "autorise", [usage]: "inconnu" }]) {
        const couches = [ctx.couches[0]!, { ...ctx.couches[1]!, droits }];
        expect(rouvrirDiagramme(exemple(), { ...ctx, couches })).toEqual({ etat: "indisponible", actualisationVolontaire: false });
      }
    }
  });
  it("ne restitue aucun résultat sans preuve courante et concordante", () => {
    const c = contexte(), r = c.resultats[0]!;
    for (const changement of [{ verdict: null }, { portee: { ...portee, cloisonId: "autre" } },
      { usage: "export" as const }, { couches: [] }, { resultats: [] }, { resultats: [{ ...r, artefacts: [] }] },
      { resultats: [{ ...r, empreinte: hash }] }, { empreinteEntrees: () => autre }]) {
      expect(rouvrirDiagramme(exemple(), { ...c, ...changement }).etat).toBe("indisponible");
    }
  });
  it("D2 refuse une révision périmée sans actualisation silencieuse", () => {
    const c = contexte(), d = exemple(), ref = c.demande, carte = d.presentation.carte;
    for (const changement of [{ demande: { ...ref, zone: { ...ref.zone, revision: 2 } } },
      { demande: { ...ref, composition: { ...ref.composition, revision: 3 } } },
      { composition: { ...carte, couches: carte.couches.map(l => ({ ...l, versionId: "v2" })) } }]) {
      expect(rouvrirDiagramme(d, { ...c, ...changement })).toEqual({ etat: "indisponible", actualisationVolontaire: true });
      expect(d).toEqual(exemple());
    }
  });
  it("sépare l'apparence des entrées analytiques et des résultats", () => {
    const d = exemple(), p = d.presentation, initial = entreesCanoniquesDiagramme(d);
    const carte: Composition = { ...p.carte, camera: { ...p.carte.camera, zoom: 7 },
      couches: [...p.carte.couches].reverse().map(c => ({ ...c, visible: !c.visible, opacite: 0,
        filtre: { propriete: "genre", operateur: "egal", valeur: "A" }, style: { mode: "simple", couleur: "#223344" } })) };
    d.presentation = { ...p, carte, masque: "cercle", legende: [], projection: "perspective", espacementM: 50,
      annotations: [{ id: "n", coucheId: "sol", texte: "Sol", position: [0, 0] }], timeline: [] };
    d.sources.reverse();
    expect(entreesCanoniquesDiagramme(d)).toBe(initial);
    expect(rouvrirDiagramme(d, contexte())).toMatchObject({ etat: "disponible", empreinteEntrees: hash,
      definition: { resultats: exemple().resultats } });
    d.presentation.espacementM = 0;
    expect(entreesCanoniquesDiagramme(d)).toBe(initial);
    for (const modifier of [
      (x: DefinitionDiagramme) => { x.sources[0]!.versionId = "v2"; },
      (x: DefinitionDiagramme) => { x.sources[0]!.analytique = false; },
      (x: DefinitionDiagramme) => { x.decoupage = { mode: "zone", tolerance: 1, unite: "deg" }; },
      (x: DefinitionDiagramme) => { x.demande = { ...x.demande, methode: { id: "intersection", version: "2" } }; },
    ]) {
      const x = exemple();
      modifier(x);
      expect(entreesCanoniquesDiagramme(x)).not.toBe(initial);
    }
  });
});

describe("GDE-L01 · T01 transformations et autorité de restitution", () => {
  it("exige une transformation explicite même entre deux CRS angulaires", () => {
    const d = exemple(), s = d.sources[0]!.spatial;
    s.crsSource = "EPSG:4326";
    expect(rouvrirDiagramme(d, contexte(d)).etat).toBe("indisponible");
    s.transformationZone = { id: "axes", version: "1" };
    const preuve = contexte(d);
    expect(rouvrirDiagramme(d, preuve).etat).toBe("disponible");
    s.transformationZone.version = "2";
    expect(rouvrirDiagramme(d, preuve).etat).toBe("indisponible");
  });
  it("distingue une origine nulle attestée d'un repère non évalué", () => {
    const d = exemple();
    d.decoupage = { mode: "zone", unite: "m", tolerance: 0 };
    for (const s of d.sources) {
      s.spatial.repereLocal = { id: "site", unite: "m", origine: [0, 0, 0], axes: ["E", "N", "Z"],
        transformation: { id: "locale", version: "1" } };
    }
    expect(rouvrirDiagramme(d, contexte(d, "calcul")).etat).toBe("disponible");
    d.sources[1]!.spatial.vertical = { etat: "non évaluée", motif: "Datum inconnu" };
    expect(rouvrirDiagramme(d, contexte(d, "calcul")).etat).toBe("indisponible");
  });
  it("refuse une preuve d'artefact différente, un doublon et une attribution manquante", () => {
    const d = exemple(), c = contexte(d, "export"), couche = c.couches[0]!;
    expect(rouvrirDiagramme(d, c).etat).toBe("disponible");
    const r = c.resultats[0]!;
    for (const changement of [
      { couches: [...c.couches, couche] },
      { couches: [{ ...couche, attribution: " " }, c.couches[1]!] },
      { resultats: [{ ...r, artefacts: [{ ...r.artefacts[0]!, empreinte: autre }] }] },
      { empreinteEntrees: () => { throw new Error("indisponible"); } },
    ]) expect(rouvrirDiagramme(d, { ...c, ...changement }).etat).toBe("indisponible");
  });
});

describe("GDE-L01-R · contrôles indépendants du rendu et de l’ordre", () => {
  it.each(["EPSG:3857", "EPSG:4326"] as const)("refuse %s sans transformation même sans découpage", crsSource => {
    for (const usage of ["calcul", "export"] as const) {
      const d = exemple();
      d.decoupage = { mode: "aucun" };
      if (usage === "calcul") d.resultats = [];
      const s = d.sources[0]!.spatial;
      s.crsSource = crsSource;
      s.unite = crsSource === "EPSG:3857" ? "m" : "deg";
      for (const masque of [null, "cercle"] as const) {
        d.presentation.masque = masque;
        expect(rouvrirDiagramme(d, contexte(d, usage)).etat).toBe("indisponible");
      }
      s.transformationZone = { id: "depuis-zone", version: "1" };
      expect(rouvrirDiagramme(d, contexte(d, usage)).etat).toBe("disponible");
    }
  });

  it.each(["origine", "axes"])("refuse deux définitions du même repère divergeant sur %s", champ => {
    const d = exemple();
    for (const s of d.sources) {
      s.spatial.repereLocal = { id: "site", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m",
        transformation: { id: "locale", version: "1" } };
    }
    const second = d.sources[1]!.spatial.repereLocal;
    if (!("origine" in second)) throw new Error("Repère de test absent");
    if (champ === "origine") second.origine[0] = 1;
    else second.axes = ["N", "E", "Z"];
    for (const mode of ["zone", "aucun"] as const) {
      d.decoupage = mode === "zone" ? { mode, tolerance: 0, unite: "m" } : { mode };
      expect(rouvrirDiagramme(d, contexte(d, "calcul")).etat).toBe("indisponible");
    }
    d.resultats = [];
    expect(rouvrirDiagramme(d, contexte(d)).etat).toBe("indisponible");
  });

  it.each(["zone", "composition", "source"])("ne propose pas d’actualiser %s si un droit manque", ecart => {
    const d = exemple(), c = contexte(d, "export");
    const [a, b] = c.couches;
    const demande = ecart === "zone" ? { ...c.demande, zone: { ...c.demande.zone, revision: 4 } } : c.demande;
    const composition = ecart === "composition" ? { ...d.presentation.carte, couches: [] } : c.composition;
    const source = ecart === "source" ? { ...a!.source, empreinte: autre } : a!.source;
    for (const droits of [{ consultation: "refuse", export: "autorise" }, { consultation: "autorise" }]) {
      const couches = [{ ...a!, source }, { ...b!, droits }];
      for (const sources of [d.sources, [...d.sources].reverse()]) {
        expect(rouvrirDiagramme({ ...d, sources }, { ...c, couches, composition, demande }))
          .toEqual({ etat: "indisponible", actualisationVolontaire: false });
      }
    }
  });

  it("ne propose pas d’actualiser si la preuve d’un résultat a disparu", () => {
    const d = exemple(), c = contexte(d);
    const demande = { ...c.demande, zone: { ...c.demande.zone, revision: 5 } };
    expect(rouvrirDiagramme(d, { ...c, demande, resultats: [] }))
      .toEqual({ etat: "indisponible", actualisationVolontaire: false });
  });

  it("normalise une transformation explicitement indéfinie avant empreinte et relecture", () => {
    const d = exemple();
    d.sources[0]!.spatial.transformationZone = undefined;
    const lu = lireDefinitionDiagramme(d)!;
    const relu = lireDefinitionDiagramme(JSON.parse(JSON.stringify(d)))!;
    expect(entreesCanoniquesDiagramme(d)).toEqual(entreesCanoniquesDiagramme(relu));
    expect(lu).toStrictEqual(relu);
    const c = contexte(d);
    expect(rouvrirDiagramme(relu, c).etat).toBe("disponible");
    expect(rouvrirDiagramme(d, { ...contexte(relu), empreinteEntrees: c.empreinteEntrees }).etat).toBe("disponible");
  });

  it.each(["token=synthetique", "apikey=synthetique", "secret=synthetique", "ACCESS_TOKEN = exemple",
    "api-key: exemple", "https://test.invalid"])("écarte une chaîne interdite partout (%s)", valeur => {
    const d = exemple(), p = d.presentation;
    const couches = p.carte.couches.map(c => ({ ...c, filtre: { propriete: "nom", operateur: "egal", valeur } }));
    for (const ajout of [{ carte: { ...p.carte, couches } }, { legende: [{ coucheId: "sol", libelle: valeur }] },
      { annotations: [{ id: "a", coucheId: "sol", texte: valeur, position: [0, 0] }] }]) {
      expect(lireDefinitionDiagramme({ ...d, presentation: { ...p, ...ajout } })).toBeNull();
    }
    expect(lireDefinitionDiagramme({ ...d, resultats: [], disponibilite: { etat: "non évaluée", motif: valeur } })).toBeNull();
  });

  it("vérifie l’unicité du couple id/version d’artefact sur l’ensemble des résultats", () => {
    const d = exemple(), r = d.resultats[0]!, a = r.artefacts[0]!;
    for (const empreinte of [hash, autre]) {
      d.resultats = [r, { ...r, id: "autre", artefacts: [{ ...a, empreinte }] }];
      expect(lireDefinitionDiagramme(d)).toBeNull();
    }
    d.resultats = [r, { ...r, id: "autre", artefacts: [{ ...a, version: "v3", empreinte: autre }] }];
    expect(lireDefinitionDiagramme(d)).not.toBeNull();
  });
});

describe("GDE-L01-R2 · D2 distingue preuve incohérente et révision périmée", () => {
  const refus = { etat: "indisponible", motif: "preuve incohérente", actualisationVolontaire: false };
  it.each([null, { ...COMPOSITION_INITIALE, format: "inconnu" }])("refuse la composition %j", composition => {
    expect(rouvrirDiagramme(exemple(), { ...contexte(), composition })).toEqual(refus);
  });
  it.each(["coucheId", "versionId", "empreinte"] as const)("refuse la preuve masquée modifiée sur %s", champ => {
    const c = contexte();
    const couches = c.couches.map(k => k.coucheId === "eau"
      ? { ...k, source: { ...k.source, [champ]: champ === "empreinte" ? autre : "autre" } } : k);
    expect(rouvrirDiagramme(exemple(), { ...c, couches })).toEqual(refus);
  });
  it("vérifie les anciennes entrées même si la zone a évolué", () => {
    const c = contexte();
    const demande = { ...c.demande, zone: { ...c.demande.zone, revision: 2 } };
    expect(rouvrirDiagramme(exemple(), { ...c, demande, empreinteEntrees: () => autre })).toEqual(refus);
  });
  it("refuse les couches manquantes à révision de carte identique même si la zone a évolué", () => {
    const c = contexte();
    const demande = { ...c.demande, zone: { ...c.demande.zone, revision: 2 } };
    expect(rouvrirDiagramme(exemple(), { ...c, demande, composition: COMPOSITION_INITIALE })).toEqual(refus);
  });
  it("refuse un changement d’identité ou une révision antérieure", () => {
    const c = contexte();
    for (const composition of [{ carteId: "autre", revision: 3 }, { carteId: "carte", revision: 1 }]) {
      expect(rouvrirDiagramme(exemple(), { ...c, demande: { ...c.demande, composition } })).toEqual(refus);
    }
  });
});

describe("GDE-L10 · poses narratives facultatives", () => {
  it("garde le point de vue 3D sans modifier les entrées du calcul (GEO-100)", () => {
    const d = exemple(), avant = entreesCanoniquesDiagramme(d);
    const vue = { type: "un-point" as const, azimutDeg: 90, hauteurOeilM: 1.6, zoom: 1, cadre: [0, 0] as const };
    const avecVue = { ...d, presentation: { ...d.presentation, vue } };
    expect(lireDefinitionDiagramme(avecVue)).toEqual(avecVue);
    expect(entreesCanoniquesDiagramme(avecVue)).toEqual(avant);
    expect(lireDefinitionDiagramme({ ...d, presentation: { ...d.presentation, vue: { ...vue, azimutDeg: 45 } } })).toBeNull();
  });
  it("valide les poses sans modifier les entrées du calcul", () => {
    const d = exemple();
    const avant = entreesCanoniquesDiagramme(d);
    const etape = d.presentation.timeline![0]!;
    etape.camera = { azimutDeg: -35, elevationDeg: 12, zoom: 1.2 };
    etape.espacementM = 0;
    expect(lireDefinitionDiagramme(d)).toEqual(d);
    expect(entreesCanoniquesDiagramme(d)).toEqual(avant);
    for (const invalide of [{espacementM:-1},{camera:{}},{camera:{...etape.camera,zoom:0}},
      {camera:{...etape.camera,elevationDeg:91}},{camera:{...etape.camera,azimutDeg:NaN}}]) {
      expect(lireDefinitionDiagramme({...d,presentation:{...d.presentation,timeline:[{...etape,...invalide}]}})).toBeNull();
    }
  });
});
