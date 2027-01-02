import type { AddressInfo } from "node:net";
import express, { Router, type RequestHandler } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LimiteEmpriseSchema } from "@parcours/domain-model";
vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() } }));
import { pool } from "../db/client.js";
import { envoyerJson } from "./envoyer-json.js";
import { FORMES } from "./position-formes.js";
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";
import { type Origine, type RubriqueNonClassee, documentSansPosition, identitesDeProjets, NOM_MASQUE, nomSansPosition, originesDuProjet, projetsTraces, EN_DEGRES, POSITION_MASQUEE, positionReservee, positionReserveeAilleurs, projetsAuSite, publicationSansSite, routeDeclaree, sansEmpreinte, sansPosition as filtrer, sansPositionDesProjets } from "./position-projet.js";

// Coordonnées fictives.
const O = [111131.25, 222237.75] as const;
const cadastral = (x: number, y: number) => ({ x, y, frame: "cadastral", crs: "EPSG:26191", unit: "m" });
const DECLARES = { champs: new Set("site parcelle origineLocale value sommets cadastral local champs setback rule distance envelope snapshot objets params a b epaisseur niveaux elevation q parcel area geo center points hypothesis observations approachStatus source priority name siteObservations plans addedAt label nom detail events code projects projectLabel aretes proprietes couleur etage valeur".split(" ")), dictionnaires: new Set(["objets", "niveaux", "plans", "projects", "proprietes"]) };
const sansPosition = (corps: unknown, origines: readonly (readonly [number, number])[]) => filtrer(corps, origines, DECLARES);

describe("réponse sans la position du terrain", () => {
  const LECTURES = [{ rubrique: "relief", versionId: "v-1", empreinteVersion: "abc" }], MANIFESTE = { format: "studio05.manifeste-lectures/1", lectures: LECTURES };
  const POINT = [-20.1234567, 30.7654321], ANCIENNE = { format: "geodata.reference-site/1", entree: { point: POINT }, lectures: LECTURES.map((l) => ({ ...l, valeurs: POINT })) };
  it.each([
    ["rapport récent, manifeste seul", { ...MANIFESTE, futur: POINT }, MANIFESTE],
    ["rapport ancien, référence /1", ANCIENNE, MANIFESTE],
    ["rapport ancien, référence /2 et ses périmètres", { format: "geodata.reference-site/2", lecture: ANCIENNE, perimetres: [POINT] }, MANIFESTE],
    ["référence d'une forme inconnue", { format: "autre/1", point: POINT }, null],
    ["sans référence", null, null],
  ])("publication figée, %s : l'original reste intact et l'empreinte est dite contrôlée", (_cas, referenceSite, attendue) => {
    const publication = {
      empreinte: "e", rapport: {
        cadre: { nom: "Étude", territoire: "Lieu-Fictif" }, referenceSite, contexteSite: { perimetres: [POINT] }, zoneEtude: { nom: "Zone B265-B268", surfaceM2: 1200, perimetre: [POINT] },
        recit: [{ texte: "Vu à 30.7654321, -20.1234567" }], conclusion: "Favorable.",
      },
    };
    const avant = structuredClone(publication);
    expect(publicationSansSite(publication)).toEqual({
      empreinte: "e", positionRetiree: true, empreinteControlee: true,
      rapport: { cadre: { nom: "Étude", territoire: POSITION_MASQUEE }, referenceSite: attendue, contexteSite: null, zoneEtude: { nom: NOM_MASQUE, surfaceM2: 1200 }, recit: [{ texte: POSITION_MASQUEE }], conclusion: "Favorable." },
    });
    expect(publication).toEqual(avant);
  });

  it("site d'une étude Studio (V02) : la référence GeoData et son empreinte, qui confirmerait un point, ne sont pas servies", () => {
    const vue = { revision: 1, canWrite: false, choices: [], site: { referenceGeoData: ANCIENNE, empreinteGeoData: "a".repeat(64), origine: { etudeId: "4", revision: 2 }, reprisLe: "2026-12-22T10:00:00.000Z", reprisPar: null, reprisParNom: null } };
    expect(filtrer(vue, [], FORMES["studio.ts"])).toEqual({ ...vue, site: { ...vue.site, referenceGeoData: null, empreinteGeoData: null } });
  });

  it.each(["cles", "rattachement", "champFutur"])("publication figée : `%s`, à côté du rapport, n'est pas recopié", (champ) => {
    const references = { format: "f", etude: "1", etudeRevision: 2, projet: "p", empreinte: "e" };
    expect(publicationSansSite({ ...references, [champ]: [{ cle: "Vu à 30.7654321, -20.1234567" }], rapport: {} })).toEqual({ ...references, positionRetiree: true, empreinteControlee: true, rapport: {} });
  });

  it("publication figée : des entrées recopiées en texte ne sont jamais servies, les identifiants restent", () => {
    const resultat = (cleEntrees: string) => ({ rapport: { scenarios: [{ id: "A", total: 12, note: "{ à préciser }", resultat: { cleEntrees } }] } });
    expect(publicationSansSite(resultat(JSON.stringify({ nom: "Poste", valeur: 3 }))).rapport).toEqual(resultat(POSITION_MASQUEE).rapport);
    expect(publicationSansSite(resultat("cle-1")).rapport).toEqual(resultat("cle-1").rapport);
  });

  it("publication figée : une rubrique non déclarée du rapport ou de son cadre n'est pas recopiée", () => {
    const toutesClassees: [RubriqueNonClassee] extends [never] ? true : false = true;
    expect(toutesClassees).toBe(true);
    const lu = publicationSansSite({ rapport: { question: "Q", champFutur: "Libre", cadre: { nom: "N", territoire: "T", champFutur: 3 } } });
    expect(lu.rapport).toEqual({ question: "Q", cadre: { nom: "N", territoire: POSITION_MASQUEE } });
  });

  it("publication figée : le nom du document d'une limite d'emprise n'est jamais servi, le reste de la limite reste", () => {
    const limite = { format: "studio05.limite-emprise/1", valeurM2: 320, document: { nom: "Plan-lot-8142-commune-fictive.pdf", empreinte: "a".repeat(64) }, reference: "page 4", dateDocument: "2026-05-02" };
    const lu = publicationSansSite({ rapport: { question: "Q", limiteEmprise: limite } });
    expect(JSON.stringify(lu)).not.toMatch(/8142|commune-fictive|\.pdf/);
    expect(lu.rapport).toEqual({ question: "Q", limiteEmprise: { ...limite, document: { ...limite.document, nom: NOM_MASQUE } } });
    expect(LimiteEmpriseSchema.safeParse((lu.rapport as { limiteEmprise: unknown }).limiteEmprise).success).toBe(true);
    // Une limite illisible ne sort pas du tout.
    expect(publicationSansSite({ rapport: { question: "Q", limiteEmprise: "Plan-lot-8142.pdf" } }).rapport).toEqual({ question: "Q" });
  });

  it("couple de degrés écrit court : masqué s'il tombe sur le terrain, laissé sinon", () => {
    const connues: Origine[] = [[111111, 222222], [-20.1234, 30.7654]];
    const lu = (declaree: string) => (publicationSansSite({ rapport: { limites: { declarees: [declaree] } } }, connues).rapport as { limites: { declarees: string[] } }).limites.declarees[0];
    for (const t of ["Site -20.12, 30.76", "Site 30,77 ; 20,12", "vers 30.76 N / 20.12 O", "lat. 30.76 lon. -20.13", "[[30.7, 2]]", "Site -20.1, 30.8", "30.76 degrés nord, 20.12 ouest", "30,8° N et 20,1° O", "30.76 - 20.12", "٣٠٫٧٦ - ٢٠٫١٢"]) expect(lu(t), t).toBe(POSITION_MASQUEE);
    for (const t of ["Hauteurs 3.20, 2.80", "Ratio 30.76", "Coûts 20.12 et 45.30", "Lots 41.76, 20.12", "Hauteurs 3.1, 30.8"]) expect(lu(t), t).toBe(t);
  });

  it("nombres d'une rubrique servie : un axe nommé, un couple ou une coordonnée du terrain partent, une mesure reste", () => {
    const connues: Origine[] = [[111111, 222222], [-20.1234, 30.7654]];
    const lu = publicationSansSite({ rapport: { question: { v: 30.76, w: 20.12, h: 12.5, lat: 30.7654, lon: -20.1234, centre: [-20.12, 30.76], est: 111140.5, total: 111140.5, cote: 3.25, parts: [40, 60] } } }, connues);
    expect(lu.rapport).toEqual({ question: { v: null, w: null, h: 12.5, lat: null, lon: null, centre: null, est: null, total: 111140.5, cote: 3.25, parts: [40, 60] } });
  });

  it("conclusion : l'empreinte de son texte n'accompagne jamais un texte réduit", () => {
    expect(sansEmpreinte({ id: "c1", source: { etude: "1" }, empreinte: "e" })).toEqual({ id: "c1", source: { etude: "1" } });
  });

  it("« (estimé) » reste à côté d'un nom masqué", () => {
    const lu = (nom: string) => filtrer({ nom }, []) as { nom: string };
    for (const n of ["Borne X 111111.25 Y 222222.75 (estimé)", "Hauteur ESTIMÉE X 111111.25 Y 222222.75"]) expect(lu(n).nom, n).toBe(`${NOM_MASQUE} (estimé)`);
    for (const n of ["Borne X 111111.25 Y 222222.75", "Non estimé X 111111.25 Y 222222.75", "Surestimé X 111111.25 Y 222222.75"]) expect(lu(n).nom, n).toBe(NOM_MASQUE);
  });

  it("modèle : la parcelle passe en repère local, sa forme et sa surface restent, le bâtiment ne bouge pas", () => {
    const modele = {
      site: { parcelle: { crs: "EPSG:26191", origineLocale: cadastral(...O), aire: { value: 1200 }, sommets: [{ id: "B1", cadastral: cadastral(111111.25, 222222.75), local: { x: -20, y: -15 } }], champs: { bounds: { minX: 111111.25 }, commune: "C", setback: { rule: "Lieu", distance: 3, envelope: [[111114.25, 222225.75]] }, snapshot: { crs: "EPSG:26191", points: [{ x: "111111.25", y: "222222.75" }] } } } },
      objets: { m: { params: { a: { x: 4, y: 5, frame: "local" }, epaisseur: 0.2 } } }, niveaux: { n: { elevation: 3.2 } },
    };
    const p = (sansPosition(modele, [O]) as typeof modele).site.parcelle;
    expect(p.sommets[0]!.cadastral).toMatchObject({ x: -20, y: -15, crs: "repère local" });
    expect(p.origineLocale).toMatchObject({ x: 0, y: 0 });
    expect(p.champs).toEqual({ bounds: null, commune: "", setback: { rule: "", distance: 3, envelope: [[-17, -12]] }, snapshot: null });
    expect(sansPosition({ objets: modele.objets, niveaux: modele.niveaux }, [O])).toEqual({ objets: modele.objets, niveaux: modele.niveaux });
    expect(JSON.stringify(sansPosition(modele, []))).not.toMatch(/1111|2222|EPSG/);
  });

  it("zone d'étude : son nom n'est jamais servi, sa surface reste ; le périmètre de la parcelle juridique est refusé", () => {
    const corps = { elements: [{ titre: "Étude", zoneEtude: { nom: "Zone calme", surfaceM2: 1200 }, perimetres: [{ genre: "parcelle-juridique", surfaceM2: 1345 }, { genre: "zone", surfaceM2: 9 }] }] };
    const champs = new Set("elements titre zoneEtude surfaceM2 perimetres genre".split(" "));
    expect(filtrer(corps, [], { champs })).toEqual({ elements: [{ titre: "Étude", zoneEtude: { nom: NOM_MASQUE, surfaceM2: 1200 }, perimetres: [null, { genre: "zone", surfaceM2: 9 }] }] });
  });

  it("espace repris du programme : sa note, phrase libre, est masquée ; son nom et son aire restent", () => {
    const champs = new Set("locauxSource nom provenance exampleId aireDeclaree notes".split(" ")), espace = (notes: string | null) => ({ locauxSource: [{ nom: "Hall", provenance: { exampleId: "e", aireDeclaree: 24.78, notes } }] });
    expect(filtrer(espace("Face à la mairie"), [O], { champs })).toEqual(espace(PROPRIETE_MASQUEE));
    expect(filtrer(espace(null), [O], { champs })).toEqual(espace(null));
  });
  it("Atelier : les phrases libres suivent la déclaration dans le modèle, le journal, son inverse et une version ; un nom, une note absente ne changent pas", () => {
    const piece = (notes: string | null) => ({ id: "p1", classe: "piece", params: { nom: "Salle", notes } });
    const corps = (notes: string | null) => ({ modele: { objets: { p1: piece(notes) } }, entrees: [{ commands: [{ type: "piece.creer", params: { nom: "Salle", notes } }, { type: "objet.modifier", params: { id: "p1", params: { notes } } }], inverse: [{ type: "interne", params: { objets: { p1: piece(notes) } } }] }] });
    for (const fichier of ["atelier-commands.ts", "atelier-versions.ts", "atelier-automatisation.ts"]) {
      expect(filtrer(corps("Face à la mairie"), [O], FORMES[fichier])).toEqual(filtrer(corps(PROPRIETE_MASQUEE), [], FORMES[fichier]));
      expect(JSON.stringify(filtrer(corps("Face à la mairie"), [O], FORMES[fichier]))).not.toContain("mairie");
    }
    expect(filtrer({ modele: { objets: { p1: piece("Face à la mairie") } } }, [O], FORMES["atelier-commands.ts"])).toEqual({ modele: { objets: { p1: piece(PROPRIETE_MASQUEE) } } });
    expect(filtrer({ modele: { objets: { p1: piece(null) } } }, [O], FORMES["atelier-commands.ts"])).toEqual({ modele: { objets: { p1: piece(null) } } });
  });
  it("un champ non déclaré est retiré, même au fond d'une réponse connue", () => {
    expect(sansPosition({ name: "Villa", futur: "X", site: { anneau: [[-20.1, 30.7]], territoire: "Lieu", area: 12 } }, [])).toEqual({ name: "Villa", site: { area: 12 } });
  });

  it("les clés d'un dictionnaire sont des identifiants", () => {
    expect(sansPosition({ objets: { "mur-1": { epaisseur: 0.2 } } }, [])).toEqual({ objets: { "mur-1": { epaisseur: 0.2 } } });
  });

  // Valeurs fictives ; « Teinte » n'est pas du catalogue : elle est refusée comme les autres.
  const LIBRES = { Easting: 7.5, Northing: 222237.75, Rue: "Chemin-Fictif 12", NPA: "9999", EGRID: "CH999988887777", "Parcel number": "FICTIF-3", Ville: "Fictiville", Altitude: 432.1, Teinte: "sable" };
  const PERMISES = { trame: "A-3", "classification:CFC": "221", "Hauteur sous plafond": 2.6, "natif:topOffsets": [3.35, 3.35], "ifc:Pset_WallCommon.FireRating": "EI 60", "ifc:Qto_WallBaseQuantities.Length": 4.2, Vu: true, Relevé: false };
  const FORME = { champs: new Set("proprietes valeur unite provenance statut nom source cibleId type toolId params commandes id modele niveaux groupes delta apres definitions".split(" ")), dictionnaires: new Set(["niveaux", "groupes", "definitions"]) };
  const lire = (v: unknown) => filtrer(v, [O], FORME);

  it("propriétés libres d'un objet, d'un groupe, d'un composant ou d'une version : refusées par défaut, celles du catalogue et les oui ou non passent", () => {
    const dict = (t: Record<string, unknown>) => Object.fromEntries(Object.entries(t).map(([k, valeur]) => [k, { valeur, unite: "m", provenance: "import", statut: "declaree" }]));
    const attendu = { ...dict(PERMISES), ...Object.fromEntries(Object.keys(LIBRES).map((k) => [k, { valeur: PROPRIETE_MASQUEE, provenance: "import", statut: "declaree" }])) };
    const proprietes = { ...dict(PERMISES), ...dict(LIBRES) };
    expect(lire({ modele: { proprietes, groupes: { g: { proprietes } } }, delta: { apres: { proprietes }, definitions: { d: { params: { proprietes } } } } }))
      .toEqual({ modele: { proprietes: attendu, groupes: { g: { proprietes: attendu } } }, delta: { apres: { proprietes: attendu }, definitions: { d: { params: { proprietes: attendu } } } } });
  });

  it.each(Object.entries(LIBRES))("propriété libre « %s » : même refus dans le journal, un lot Studio et un document Studio", (nom, valeur) => {
    expect(lire({ commandes: [{ type: "propriete.definir", params: { id: "z1", nom, valeur } }, { toolId: "studio.propriete.definir", params: { cibleId: "z1", nom, valeur, unite: "m", source: "Relevé Fictiville" } }] }))
      .toEqual({ commandes: [{ type: "propriete.definir", params: { id: "z1", nom, valeur: PROPRIETE_MASQUEE } }, { toolId: "studio.propriete.definir", params: { cibleId: "z1", nom, valeur: PROPRIETE_MASQUEE, source: PROPRIETE_MASQUEE } }] });
    expect(lire({ proprietes: [{ cibleId: "z1", nom, valeur, unite: "m" }, { cibleId: "z1", nom }] })).toEqual({ proprietes: [{ cibleId: "z1", nom, valeur: PROPRIETE_MASQUEE }, { cibleId: "z1", nom }] });
  });

  it("un nom du catalogue ne sert pas à passer une coordonnée, ni un nom de propriété à porter un numéro", () => {
    expect(lire({ proprietes: { trame: { valeur: "111131.25" }, "natif:height": { valeur: 111140 }, "Hauteur sous plafond": { valeur: "Fictiville" }, "classification:Fictiville": { valeur: "9041" }, "Borne 9041": { valeur: true } } }))
      .toEqual({ proprietes: { trame: { valeur: POSITION_MASQUEE }, "natif:height": { valeur: null }, "Hauteur sous plafond": { valeur: PROPRIETE_MASQUEE }, "classification:Fictiville": { valeur: PROPRIETE_MASQUEE } } });
  });

  it("un classement dans un système inconnu suit la même règle", () => {
    const champs = new Set("params systeme code id".split(" ")), classer = (systeme: string, code: string) => ({ params: { id: "z1", systeme, code } });
    expect(filtrer([classer("EGRID", "9041"), classer("CFC", "221")], [], { champs })).toEqual([classer("EGRID", PROPRIETE_MASQUEE), classer("CFC", "221")]);
  });

  it("répartition libre d'un programme : les seules familles d'espaces connues", () => {
    expect(filtrer({ custom: { technique: 12, Easting: 111131.25, circulation: "Fictiville" } }, [], { champs: new Set(["custom"]), dictionnaires: new Set(["custom"]) })).toEqual({ custom: { technique: 12 } });
  });

  it("un seul axe suffit à situer : il est masqué quelle que soit sa clé, un montant ou une surface de même ordre reste", () => {
    const champs = new Set("largeur texte montant surface value unit sizeBytes".split(" "));
    const lu = (v: unknown) => filtrer(v, [O], { champs });
    expect(lu({ largeur: 111140.5, texte: "Axe relevé à 222 240,10", montant: 111140, sizeBytes: 111140, surface: { value: 111140, unit: "DH" } }))
      .toEqual({ largeur: null, texte: POSITION_MASQUEE, montant: 111140, sizeBytes: 111140, surface: { value: 111140, unit: "DH" } });
    expect(lu({ largeur: 12.5, texte: "Coût 111 140 DH, lot 12" })).toEqual({ largeur: 12.5, texte: "Coût 111 140 DH, lot 12" });
  });

  it("un couple en degrés proche du terrain n'est pas servi sous une clé ordinaire ; un point du dessin reste", () => {
    const connues = [O, [-20.1234567, 30.7654321]] as const, champs = new Set("center points x y camera target texte".split(" "));
    expect(filtrer({ center: [-20.1234, 30.7654], points: [{ x: 30.7654, y: -20.1234 }, { x: 4.5, y: 3 }], camera: { target: [-20.12, 30.76, 0] }, texte: "vers 30.76543" }, connues, { champs }))
      .toEqual({ center: null, points: [{ x: null, y: null }, { x: 4.5, y: 3 }], camera: { target: null }, texte: POSITION_MASQUEE });
  });

  it("un document composé ne garde ni lien vers une carte, ni tuile, ni service cartographique", () => {
    const lu = documentSansPosition('<svg><a href="https://www.openstreetmap.org/#map=18/30.7654/-20.1234"><text>Séjour</text></a><image xlink:href="//carte.example.test/18/123456/654321.png"/><a href="https://example.test/aide">Aide</a></svg>');
    expect(lu).toBe('<svg><a href="#"><text>Séjour</text></a><image xlink:href="#"/><a href="https://example.test/aide">Aide</a></svg>');
  });

  it.each(["Latitude", "Easting", "Rue", "NPA", "EGRID", "Ville", "Parcel number", "parcelID", "code_postal", "X MN95", "Est", "Coordonnées GPS", "commune", "Numéro de parcelle", "Réf. cadastrale", "Adresse du terrain"])("propriété « %s » écrite en deux champs : sa valeur n'est pas servie", (nom) => {
    expect(sansPosition([{ nom, valeur: 30.7654321 }, { label: nom, value: "Lieu-Fictif" }], [])).toEqual([{ nom, valeur: null }, { label: nom, value: POSITION_MASQUEE }]);
  });
  it.each(["Largeur", "Façade nord", "Surface de la parcelle", "Plateau", "Longueur", "Matériau", "Altitude du plancher"])("propriété « %s » : sa valeur reste", (nom) => {
    expect(sansPosition({ nom, valeur: 12.5 }, [])).toEqual({ nom, valeur: 12.5 });
  });

  it("un point projeté ne sort jamais tel quel, qu'il soit dit cadastral, écrit en texte, ou sans origine connue", () => {
    expect(sansPosition({ q: cadastral(5, 6) }, [])).toEqual({ q: { ...cadastral(0, 0), crs: "repère local" } });
    expect(sansPosition({ a: { x: 111111.25, y: 222222.75 }, b: [111111.25, 222222.75], q: { x: "111111,25", y: "222222.75" } }, [])).toEqual({ a: { x: null, y: null }, b: null, q: { x: null, y: null } });
    expect(sansPosition({ q: { x: "111111,25", y: "222222.75" } }, [O])).toEqual({ q: { x: -20, y: -15 } });
    expect(sansPosition({ b: [111111.25, 222222.75, 111151.25, 222252.75] }, [])).toEqual({ b: null });
    expect(sansPosition({ b: [111111.25, 222222.75, 111151.25, 222252.75], a: [1, 2, 3, 4] }, [O])).toEqual({ b: [-20, -15, 20, 15], a: [1, 2, 3, 4] });
  });

  it("étape 01 et projet : ni point, ni numéro, ni commune, ni source, ni altimétrie ; la réponse le dit", () => {
    const site = { parcel: { parcelNumber: "F-1", commune: "C", crs: "EPSG:26191", area: 1200, local: [[-20, -15]] }, geo: { center: { lon: -20.1, lat: 30.7 }, points: [], source: "s", hypothesis: true }, observations: { approachStatus: "hypothesis", source: "Lieu", note: "N", priority: "balanced", geographic: { latitude: 30.7 }, elevation: { points: [[-20.1, 30.7, 3]] } } };
    expect(sansPosition({ site }, [O])).toEqual({ site: { positionMasquee: true, parcel: { parcelNumber: "", commune: "", crs: "repère local", area: 1200, local: [[-20, -15]] }, geo: { center: null, points: null, source: POSITION_MASQUEE, hypothesis: true }, observations: { approachStatus: "hypothesis", source: "", note: "", priority: "balanced", geographic: null, elevation: null } } });
    expect(sansPosition({ siteObservations: null, name: "Villa" }, [])).toEqual({ siteObservations: null, name: "Villa", positionMasquee: true });
  });

  it("plan déjà composé : textes, attributs, métadonnées et images suivent la règle, le tracé ne change pas", () => {
    expect(sansPosition({ plans: { rdc: '<svg><path d="M 30.76543 -20.12345"/><text>Villa 30.76543, -20.12345 · RDC</text><text>12 m²</text></svg>' } }, [])).toEqual({ plans: { rdc: '<svg><path d="M 30.76543 -20.12345"/><text>Nom non montré</text><text>12 m²</text></svg>' } });
    expect(documentSansPosition('<svg aria-label="Villa 30.76543, -20.12345"><metadata>Lieu</metadata><!-- Lieu --><image href="data:image/jpeg;base64,AAAA"/></svg>')).toBe('<svg aria-label="Nom non montré"><image href="data:,"/></svg>');
  });

  it("un fichier géographique devient son type et sa date, les autres noms restent ; un texte à coordonnées est masqué", () => {
    expect(sansPosition([{ name: "Terrain F-1.kml", addedAt: "2026-12-21T23:30:00Z" }, { name: "Notice.pdf", addedAt: "2026-12-21T23:30:00Z" }, { label: "Import de Lot F-1.IFC terminé" }, { nom: "Villa 33.76543, -7.12345" }], [])).toEqual([
      { name: "Fichier KML du 22.12.2026", addedAt: "2026-12-21T23:30:00Z" }, { name: "Notice.pdf", addedAt: "2026-12-21T23:30:00Z" }, { label: "Fichier IFC terminé" }, { nom: NOM_MASQUE },
    ]);
  });

  it("un nom de personne ou de lieu-dit homonyme d'un système de repérage reste ; avec ses valeurs, il est masqué", () => {
    expect(["Villa Lambert", "Résidence Merchich 2"].map(nomSansPosition)).toEqual(["Villa Lambert", "Résidence Merchich 2"]);
    expect(["Lambert 318765.43", "altitude 42,84 NGF", "Villa EPSG:26191"].map(nomSansPosition)).toEqual([NOM_MASQUE, NOM_MASQUE, NOM_MASQUE]);
  });

  it("un texte très long se lit en un instant, et un nom de fichier long part en entier", () => {
    const long = "a ".repeat(200_000);
    expect(sansPosition({ detail: long }, [])).toEqual({ detail: long });
    expect(sansPosition({ detail: `${long}.kml` }, [])).toEqual({ detail: "Fichier KML" });
  }, 2_000);
});

describe("réponse qui cite plusieurs projets", () => {
  it("filtre les seuls projets fermés, et tout nom sans projet identifié", () => {
    const evenement = (id: string) => ({ detail: "Import de Lot F-1.ifc", project: { id, code: "V", name: "Villa 33.76543, -7.12345" } });
    expect(sansPositionDesProjets({ events: [evenement("ouvert"), evenement("ferme")], projects: { ferme: { code: "V", name: "Villa_33.76543_-7.12345.json" } }, projectLabel: "V — Villa 33.76543, -7.12345" }, new Set(["ouvert"]), FORMES["history.ts"])).toEqual({
      events: [evenement("ouvert"), { detail: "Fichier IFC", project: { id: "ferme", code: "V", name: NOM_MASQUE } }],
      projects: { ferme: { code: "V", name: NOM_MASQUE } }, projectLabel: NOM_MASQUE,
    });
  });
});

it("la route la plus précise l'emporte, sans égard à la casse ni à la barre finale", () => {
  const base = "/projects/p/studio/studies/s/variants/v/observations";
  expect(routeDeclaree("GET", `${base}/bcf`)?.document).toBe("refuse");
  expect(routeDeclaree("HEAD", `${base}/x/pieces/${"a".repeat(64)}/`)?.document).toBe("image");
  expect(routeDeclaree("GET", "/projects/p/ATELIER/model")?.forme).toBe(FORMES["atelier-commands.ts"]);
  expect(routeDeclaree("GET", "/projects/p/route-nouvelle")).toBeUndefined();
});

/** Témoin sur un vrai serveur et de vrais sous-routeurs : `req.path` y est raccourci, comme en production. */
describe("garde de position", () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 12]), Buffer.from("Exif\0\0GPS!"), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]), Buffer.from("apres")]);
  const JPEG_NET = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
  const SVG = '<svg><text>12 m²</text></svg>';
  let voit = false, url = "", serveur: ReturnType<express.Express["listen"]>;
  const envoyer = (type: string, corps: string | Buffer): RequestHandler => (_req, res) => void res.type(type).setHeader("Content-Disposition", 'attachment; filename="Lot F-1.kml"').send(corps);
  beforeAll(async () => {
    const sous = Router({ mergeParams: true }), projet = Router(), app = express();
    projet.use("/:projectId", positionReservee);
    const v = "/studies/:s/variants/:v";
    sous.get(`${v}/export`, (req, res, next) => envoyer(String(req.query["format"]), SVG)(req, res, next));
    sous.get(`${v}/observations/:o/pieces/:d`, (req, res, next) => envoyer("image/jpeg", req.params["d"] === "photo" ? JPEG : Buffer.from("%PDF"))(req, res, next));
    projet.use("/:projectId/studio", sous);
    projet.get("/:projectId/com/pieces/:id", (_req, res) => { res.write("AB"); res.end("C"); });
    projet.get("/:projectId/documents/surfaces", (req, res) => { if (req.query["droit"]) res.locals["exportAccorde"] = true; res.type("html").send("C"); });
    // Envoyé par morceaux, comme la route réelle : la garde le relit quand même en entier.
    projet.get("/:projectId/atelier/model", (_req, res) => envoyerJson(res, { modele: { niveaux: {} }, adresse: "Lieu", futur: "C" }));
    projet.get("/:projectId/steps/2", (_req, res) => void res.status(204).end());
    const neuve = "/:projectId/route-nouvelle";
    projet.get(`${neuve}/json`, (_req, res) => void res.json({ nom: "C" }));
    projet.get(`${neuve}/send`, (_req, res) => void res.send("C"));
    projet.get(`${neuve}/end`, (_req, res) => void res.end("C"));
    projet.get(`${neuve}/write`, (_req, res) => { res.write("C"); res.end(); });
    projet.get(`${neuve}/writeHead`, (_req, res) => { res.writeHead(200, { "X-Lieu": "C", "Content-Disposition": 'attachment; filename="C"' }); res.end("C"); });
    projet.get(`${neuve}/redirect`, (_req, res) => void res.redirect("https://carte.test/?q=C"));
    projet.get(`${neuve}/sendFile`, (_req, res) => void res.sendFile(new URL(import.meta.url).pathname));
    app.use((req, _res, next) => { req.user = { id: "u" } as never; next(); });
    app.use("/projects", projet);
    app.use("/reviews", positionReserveeAilleurs, Router().get("/:p/findings/:o/attachments/:d", (_req, res) => void res.type("jpeg").send(JPEG)));
    serveur = app.listen(0);
    await new Promise((r) => serveur.once("listening", r));
    url = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((r) => serveur.close(r)));
  beforeEach(() => { vi.mocked(pool.query).mockImplementation((() => Promise.resolve({ rows: [{ voit, origine: null, bornes: [] }] })) as never); });
  const lire = async (chemin: string, ouvert = false) => {
    voit = ouvert;
    const r = await fetch(url + chemin, { redirect: "manual" });
    return { statut: r.status, entetes: JSON.stringify([...r.headers].filter(([k]) => k !== "date")), octets: Buffer.from(await r.arrayBuffer()) };
  };

  it("refuse tout envoi d'une route non déclarée : corps, flux, fichier, renvoi, en-têtes", async () => {
    for (const envoi of ["json", "send", "end", "write", "writeHead", "redirect", "sendFile"]) {
      const r = await lire(`/projects/p/route-nouvelle/${envoi}`);
      expect([envoi, r.statut]).toEqual([envoi, 403]);
      expect(JSON.parse(r.octets.toString()).error).toBe("position_masquee");
      expect(r.entetes).not.toMatch(/x-lieu|carte\.test|disposition/i);
    }
  });

  it("ne sert que les champs déclarés d'une route connue", async () => {
    expect(JSON.parse((await lire("/projects/p/atelier/model")).octets.toString())).toEqual({ modele: { niveaux: {} }, adresse: null });
    expect((await lire("/projects/p/steps/2")).statut).toBe(204);
  });

  it("un document composé passe, sans le nom du fichier déposé ; un format qui ne se relit pas est refusé", async () => {
    const r = await lire("/projects/p/studio/studies/s/variants/v/export?format=svg");
    expect([r.statut, r.octets.toString()]).toEqual([200, SVG]);
    expect(r.entetes).not.toMatch(/F-1/);
    expect((await lire("/projects/p/studio/studies/s/variants/v/export?format=dxf")).statut).toBe(403);
    expect((await lire("/projects/p/documents/surfaces")).statut).toBe(403);
    expect((await lire("/projects/p/documents/surfaces?droit=1")).octets.toString()).toBe("C");
    expect((await lire("/projects/p/com/pieces/a")).octets.toString()).toBe("ABC");
  });

  it("une photo déposée part sans ses métadonnées, un autre fichier est refusé", async () => {
    const pieces = "/projects/p/studio/studies/s/variants/v/observations/o/pieces";
    expect((await lire(`${pieces}/photo`)).octets).toEqual(JPEG_NET);
    expect((await lire(`${pieces}/pdf`)).statut).toBe(403);
    expect((await lire("/reviews/r/findings/o/attachments/d")).octets).toEqual(JPEG_NET);
  });

  it("le compte qui voit la position reçoit la réponse d'origine, à l'octet et à l'en-tête près", async () => {
    const memes = ["/route-nouvelle/json", "/route-nouvelle/end", "/route-nouvelle/writeHead", "/route-nouvelle/redirect", "/route-nouvelle/sendFile", "/atelier/model", "/studio/studies/s/variants/v/observations/o/pieces/photo"];
    const garde = await Promise.all(memes.map((c) => lire(`/projects/p${c}`, true)));
    expect(garde.map((r) => r.statut)).toEqual([200, 200, 200, 302, 200, 200, 200]);
    expect(garde[0]!.octets.toString()).toBe('{"nom":"C"}');
    expect(garde[2]!.entetes).toMatch(/x-lieu.*C/);
    expect(garde[3]!.entetes).toMatch(/carte\.test/);
    expect(JSON.parse(garde[5]!.octets.toString())).toEqual({ modele: { niveaux: {} }, adresse: "Lieu", futur: "C" });
    expect(garde[6]!.octets).toEqual(JPEG);
    expect(garde[6]!.entetes).toMatch(/F-1\.kml/);
  });
});

describe("degrés d'un projet : point déclaré à l'étape 01, système de la parcelle", () => {
  // Définition publique du système suisse MN95, telle que la base la sert ; degrés attendus calculés par PostGIS.
  const MN95 = "+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs +type=crs";
  const base = (ligne: object, systemes: object[] = []) => vi.mocked(pool.query).mockImplementation(((sql: string) => Promise.resolve({ rows: /spatial_ref_sys/.test(sql) ? systemes : [{ voit: false, origine: null, crs: null, bornes: [], geographique: null, ...ligne }] })) as never);
  const relire = async (corps: unknown) => filtrer(corps, await originesDuProjet("p", "u"), { champs: new Set("proprietes params valeur unite nom".split(" ")) });

  it("projets situés à un point : en degrés ou dans leur système, jamais un projet dont la position n'est pas ouverte", async () => {
    base({ id: "p1", geographique: { latitude: 30.7654321, longitude: -20.1234567 }, crs: "FICTIF", origine: { x: 111111.25, y: 222222.75 } });
    const la = (crs: string, x: number, y: number) => projetsAuSite("u", [{ crs, point: [x, y] }]);
    expect(await la(EN_DEGRES, -20.12, 30.76)).toEqual(["p1"]);
    expect(await la("FICTIF", 111200, 222300)).toEqual(["p1"]);
    expect([...await la(EN_DEGRES, -20.5, 30.76), ...await la("FICTIF", 115000, 222300), ...await projetsAuSite("u", [])]).toEqual([]);
    const requete = vi.mocked(pool.query).mock.calls.map(([q]) => String(q)).find((q) => /true AS voit/.test(q))!;
    expect(requete).toMatch(/WHERE p\.owner_id = \$1 OR a\.role = 'editeur' OR a\.can_export$/);
  });

  it("trace : les projets de cette Planche, et ceux d'une Planche du même lieu, en degrés ou en coordonnées projetées", async () => {
    const lignes = [{ planche: "a", projet: "p1", lieu: {} }, { planche: "b", projet: "p2", lieu: { longitude: -20.1234, latitude: 30.7654 } }, { planche: "c", projet: "p3", lieu: { e: 111111, n: 222222, systeme: "FICTIF" } }, { planche: "d", projet: "p4", lieu: { longitude: 5, latitude: 6 } }];
    vi.mocked(pool.query).mockImplementation(((sql: string) => Promise.resolve({ rows: /spatial_ref_sys/.test(sql) ? [] : lignes })) as never);
    expect(await projetsTraces("u", "a", [])).toEqual(["p1"]);
    expect(await projetsTraces("u", "z", [{ crs: EN_DEGRES, point: [-20.12, 30.76] }, { crs: "FICTIF", point: [111200, 222300] }])).toEqual(["p2", "p3"]);
  });

  it("un compte qui voit la position garde les repères du projet : une valeur masquée avant qu'il la voie se reconnaît encore", async () => {
    base({ voit: true, crs: "FICTIF", origine: { x: 111111.25, y: 222222.75 } });
    expect(await originesDuProjet("p", "u")).toEqual([[111111.25, 222222.75]]);
  });

  it("un nom et une propriété écrits en degrés sont masqués dès que l'étape 01 déclare un point", async () => {
    base({ geographique: { latitude: 30.7654321, longitude: -20.1234567 } });
    for (const nom of ["-20.1234567", "Niveau 30.7654", "20,1234567 O"]) expect(await relire({ nom }), nom).toEqual({ nom: NOM_MASQUE });
    expect(await relire({ proprietes: { "Hauteur sous plafond": { valeur: 30.7654321, unite: "m" }, "natif:height": { valeur: -20.1234567 } } }))
      .toEqual({ proprietes: { "Hauteur sous plafond": { valeur: null, unite: "m" }, "natif:height": { valeur: null } } });
    // Une hauteur, une cote ou un nom de même ordre restent lisibles.
    expect(await relire({ nom: "Dalle 30.77", proprietes: { "Hauteur sous plafond": { valeur: 30.77 } } })).toEqual({ nom: "Dalle 30.77", proprietes: { "Hauteur sous plafond": { valeur: 30.77 } } });
    expect(await relire({ params: [30.7654321, 4.5] })).toEqual({ params: [30.7654321, 4.5] });
  });

  it.each(["EPSG:2056", "urn:ogc:def:crs:EPSG::2056", "CH1903+ / LV95"])("parcelle en %s : ses degrés viennent de la définition rangée en base", async (crs) => {
    base({ crs, origine: { x: 2511111.25, y: 1122222.75 } }, [{ code: "EPSG:2056", nom: "CH1903+ / LV95", definition: MN95 }]);
    const [, degres] = await originesDuProjet("p", "u");
    expect(degres![0]).toBeCloseTo(6.286094798, 6);
    expect(degres![1]).toBeCloseTo(46.245550341, 6);
    expect(await relire({ nom: `Étage ${degres![1].toFixed(7)}` })).toEqual({ nom: NOM_MASQUE });
  });

  it("système inconnu, ou base muette : un nombre écrit comme des degrés précis est masqué dans le doute", async () => {
    base({ crs: "Repère du géomètre", origine: { x: 111111.25, y: 222222.75 } });
    expect(await relire({ nom: "46.2441234" })).toEqual({ nom: NOM_MASQUE });
    expect(await relire({ nom: "Lot 46.24", params: [4.123456, 5] })).toEqual({ nom: "Lot 46.24", params: [4.123456, 5] });
    expect(nomSansPosition("46.2441234")).toBe(NOM_MASQUE);
  });

  it("suite plate de triplets : ramenée au repère local, ou refusée en degrés", async () => {
    base({ geographique: { latitude: 30.7654321, longitude: -20.1234567 }, crs: "EPSG:26191", origine: { x: 111111.25, y: 222222.75 } });
    expect(await relire({ params: [111112.25, 222224.75, 3, 111113.25, 222225.75, 4, 111114.25, 222226.75, 5] })).toEqual({ params: [1, 2, 3, 2, 3, 4, 3, 4, 5] });
    expect(await relire({ params: [-20.1234, 30.7654, 3, -20.1235, 30.7655, 4, -20.1236, 30.7656, 5] })).toEqual({ params: null });
  });

  it("empreinte d'une fusion : elle porte sur le document entier, elle n'est pas servie", async () => {
    base({});
    expect(filtrer({ fusion: { type: "fusion", empreinte: "a".repeat(64) } }, [], { champs: new Set(["fusion"]) })).toEqual({ fusion: { type: "fusion", empreinte: null } });
  });
});

describe("comparaison de versions", () => {
  it("un nom de propriété suit la règle du modèle, le nombre reste juste ; les autres genres ne changent pas", () => {
    const autres = [
      { genre: "proprietes", ajoutes: ["phase"], supprimes: [], modifies: ["phase", "Lot 123456"] },
      { genre: "calques", ajoutes: ["Murs"], supprimes: [], modifies: ["Murs 2026"] },
    ];
    const champs = new Set(["autres", "genre", "ajoutes", "supprimes", "modifies"]);
    expect(filtrer({ autres }, [], { champs })).toEqual({ autres: [{ ...autres[0], modifies: ["phase", NOM_MASQUE] }, autres[1]] });
    // Une clé inattendue ne sort pas, comme pour les autres genres.
    expect(filtrer({ autres: [{ ...autres[0], note: "Lot 123456" }] }, [], { champs })).toEqual({ autres: [{ ...autres[0], modifies: ["phase", NOM_MASQUE] }] });
  });
});

describe("identité d'un projet servie hors de ses routes", () => {
  const base = (ouverts: string[]) => vi.mocked(pool.query).mockImplementation(((sql: string) => Promise.resolve({
    rows: /p\.id = ANY/.test(sql) ? ouverts.map((id) => ({ id })) : /spatial_ref_sys/.test(sql) ? [] : [{ voit: false, origine: { x: O[0], y: O[1] }, crs: null, bornes: [], geographique: null }],
  })) as never);
  const SITUE = "X 111111.25 Y 222222.75", PROCHE = "Lot 111140.5";

  it("le code et le nom suivent la même règle, chacun pour lui", async () => {
    base([]);
    const lues = [...(await identitesDeProjets("u", [
      { id: "code", code: SITUE, nom: "Villa" }, { id: "nom", code: "P.7", nom: SITUE }, { id: "proche", code: PROCHE, nom: PROCHE }, { id: "vide", code: null, nom: null },
    ])).values()];
    expect(lues).toEqual([
      { id: "code", code: POSITION_MASQUEE, nom: "Villa" }, { id: "nom", code: "P.7", nom: NOM_MASQUE },
      { id: "proche", code: POSITION_MASQUEE, nom: NOM_MASQUE }, { id: "vide", code: null, nom: null },
    ]);
  });

  it("qui voit la position les lit tels quels, sans autre colonne", async () => {
    base(["a"]);
    const lu = { id: "a", code: SITUE, nom: SITUE };
    expect((await identitesDeProjets("u", [{ ...lu, proprietaire: "x" } as never])).get("a")).toEqual(lu);
  });
});
