/** Import de la Planche dans Studio (IP-1b) : conversion pure, bilan prouvé, aucune position, aucune perte muette. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, STUDIO_ENVELOPPE_OCTETS_MAX, STUDIO_LIMITS, studioMesh3d, studioMettreAJourDepuisPlanche, studioQuantitesOuvrages, type StudioDocument } from "@parcours/atelier-model";
import {
  aContenuSite, ecreterParEnveloppe, extraireObjets, lireModelePlanche, opererSolides, remplacerComposants, soustraireEnGardant, suivreSiteImporte, marquerSiteImporte, type Maillage,
  ajouterNiveau, collerDepuisInstantane, contexte, deplacer, deplacerVersContexte, effacerEntites, ajouterRectangle, ajouterScenes, ajouterSegments, creerGroupeDepuisFaces, creerLocal, definirDonneesOccurrence, grouper, grouperVide, guidIfc, importerIfc, importerIfcAvecLocaux, importerIfcStructure, classerObjetIfc, eclater, lireIfcComplet, lireIfcStructure, modeleVide, modifierDefinition, poserBaie, poserContexteSite,
  activerVariante, creerVariante, suivreVariante, poserDalle, poserMurs, poserTerrainSite, tracerLimite, v3, depuisDessin, type Id, type Modele,
} from "@parcours/sandbox-planche-model";
import { CODES_OBJETS, convertirPlanche, GENRES_COMMANDES, type ConversionPlanche } from "./planche-vers-studio.js";

type Ok<T> = Extract<T, { ok: true }>;
const oui = <T extends { ok: boolean }>(r: T): Ok<T> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Ok<T>; };
const pret = (r: ConversionPlanche) => { if (r.statut !== "pret") throw new Error(r.motif); return r; };
/** La même Planche sans rien du site, dans un dessin qui en a contenu un : la référence de ce qui part d'office. */
const propreDe = (m: Modele) => pret(convertirPlanche(marquerSiteImporte(m), "pl-a"));
const nombre = (l: readonly { code: string; nombre: number }[], code: string) => l.find((x) => x.code === code)?.nombre ?? 0;
const ouvrir = (r: ConversionPlanche): StudioDocument => applyStudioCommands(newStudioDocument("d"), pret(r).commandes);
const MUR = { epaisseur: 0.2, hauteur: 3, reference: "axe" } as const;

/** Un angle (deux murs en L), un refend en T, une porte, une fenêtre et une dalle à deux vides. */
function maison(): Modele {
  let m = oui(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 })).modele;
  const murs = oui(poserMurs(m, [[v3(0, 0, 0), v3(8, 0, 0)], [v3(8, 0, 0), v3(8, 6, 0)], [v3(3, 0, 0), v3(3, 5, 0)]], MUR));
  m = murs.modele;
  m = oui(poserBaie(m, murs.ids[0]!, { genre: "porte", distance: 1, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
  m = oui(poserBaie(m, murs.ids[1]!, { genre: "fenetre", distance: 2, largeur: 1.2, hauteur: 1.2, allege: 0.9, vantaux: 2, main: "gauche", cote: "gauche" })).modele;
  const carre = (x: number, y: number, l: number) => [v3(x, y, 0), v3(x + l, y, 0), v3(x + l, y + l, 0), v3(x, y + l, 0)];
  return oui(poserDalle(m, carre(0, 0, 10), [carre(1, 1, 1), carre(5, 5, 2)], { epaisseur: 0.25, usage: null, decalage: 0 }, null)).modele;
}

/** Un local « R12 Salle » de 8 m². */
const IFC_LOCAL = `ISO-10303-21;
HEADER; FILE_SCHEMA(('IFC4')); ENDSEC;
DATA;
#1=IFCPROJECT('${guidIfc("p")}',$,'P',$,$,$,$,(#40),#2);
#2=IFCUNITASSIGNMENT((#3,#4));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#5=IFCBUILDINGSTOREY('${guidIfc("e")}',$,'N',$,$,#6,$,$,.ELEMENT.,3.);
#28=IFCSITE('${guidIfc("site-test")}',$,'Site',$,$,#29,$,$,.ELEMENT.,$,$,$,$,$);
#29=IFCLOCALPLACEMENT($,#10);
#30=IFCBUILDING('${guidIfc("bat-test")}',$,'B',$,$,#31,$,$,.ELEMENT.,$,$,$);
#31=IFCLOCALPLACEMENT(#29,#10);
#32=IFCRELAGGREGATES('${guidIfc("ps")}',$,$,$,#1,(#28));
#33=IFCRELAGGREGATES('${guidIfc("sb")}',$,$,$,#28,(#30));
#34=IFCRELAGGREGATES('${guidIfc("be")}',$,$,$,#30,(#5));
#6=IFCLOCALPLACEMENT(#31,#7);
#7=IFCAXIS2PLACEMENT3D(#8,$,$);
#8=IFCCARTESIANPOINT((0.,0.,3.));
#9=IFCLOCALPLACEMENT(#6,#10);
#10=IFCAXIS2PLACEMENT3D(#11,$,$);
#11=IFCCARTESIANPOINT((0.,0.,0.));
#12=IFCSPACE('${guidIfc("espace")}',$,'A',$,$,#9,#13,'Salle',.ELEMENT.,.SPACE.,$);
#13=IFCPRODUCTDEFINITIONSHAPE($,$,(#14));
#14=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#15));
#15=IFCPOLYLINE((#16,#17,#18,#19,#16));
#16=IFCCARTESIANPOINT((0.,0.));
#17=IFCCARTESIANPOINT((2.,0.));
#18=IFCCARTESIANPOINT((2.,4.));
#19=IFCCARTESIANPOINT((0.,4.));
#20=IFCRELAGGREGATES('${guidIfc("a")}',$,$,$,#5,(#12));
#21=IFCPROPERTYSET('${guidIfc("ref")}',$,'Pset_SpaceCommon',$,(#22));
#22=IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('R12'),$);
#23=IFCRELDEFINESBYPROPERTIES('${guidIfc("num")}',$,$,$,(#12),#21);
#24=IFCELEMENTQUANTITY('${guidIfc("q")}',$,'Qto_SpaceBaseQuantities',$,$,(#25,#26));
#25=IFCQUANTITYLENGTH('Height',$,$,2.75,$);
#26=IFCQUANTITYAREA('NetFloorArea',$,$,7.9,$);
#27=IFCRELDEFINESBYPROPERTIES('${guidIfc("mes")}',$,$,$,(#12),#24);
#40=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#10,$);
ENDSEC;
END-ISO-10303-21;`;

describe("convertirPlanche", () => {
  it("reprend niveaux, murs, baies et dalle percée au même volume, angles et raccords en T compris", () => {
    const r = pret(convertirPlanche(maison(), "pl-a"));
    const { repris, converti, absent } = r.bilan;
    expect(["niveaux", "murs", "portes", "fenetres", "dalles"].map((c) => nombre(repris, c))).toEqual([1, 1, 1, 1, 1]);
    expect(converti.filter((l) => l.ecart !== undefined)).toEqual([]);
    expect(nombre(converti, "angles-murs")).toBe(2);
    expect(nombre(absent, "sens-ouverture")).toBe(2);
    const doc = ouvrir(r);
    expect(doc.niveaux?.map((n) => n.nom)).toEqual(["Rez"]);
    const dalle = doc.architecture?.find((x) => x.type === "slab");
    expect(dalle).toMatchObject({ thickness: 0.25, base: -0.25 });
    expect((dalle as { holes?: unknown[] }).holes).toHaveLength(2);
  });

  it("Planche à variantes : la base et la variante active partent, jamais les autres", () => {
    const mur = (m: Modele, y: number) => oui(poserMurs(m, [[v3(0, y, 0), v3(4, y, 0)]], MUR)).modele;
    const base = maison(), a = oui(creerVariante(base, "A"));
    const m = suivreVariante(a.modele, mur(a.modele, 20)), murs = (x: Modele) => nombre(pret(convertirPlanche(x, "pl-a")).bilan.repris, "murs");
    const enBase = oui(activerVariante(m, null)).modele;
    expect(murs(m)).toBe(murs(mur(base, 20)));
    expect(convertirPlanche(enBase, "pl-a")).toEqual(convertirPlanche(base, "pl-a"));
  });

  it("un volume fermé devient un ouvrage : nom, classe et type déclarés, niveau, volume exact ; jamais une classe devinée", () => {
    let m = maison();
    const boite = (x: number, h: number) => { const p = (a: number, b: number, z: number) => v3(x + a, 20 + b, z); return [[p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)], [p(0, 0, h), p(1, 0, h), p(1, 1, h), p(0, 1, h)], [p(0, 0, 0), p(1, 0, 0), p(1, 0, h), p(0, 0, h)], [p(1, 0, 0), p(1, 1, 0), p(1, 1, h), p(1, 0, h)], [p(1, 1, 0), p(0, 1, 0), p(0, 1, h), p(1, 1, h)], [p(0, 1, 0), p(0, 0, 0), p(0, 0, h), p(0, 1, h)]].map((c) => [c]); };
    const poser = (nom: string, x: number, h: number, faces = boite(x, h)) => { const g = creerGroupeDepuisFaces(m, faces, { nom, tolerance: 1e-6 }); m = g.modele; return g; };
    const gc = poser("Garde-corps A", 0, 1), sans = poser("Garde-corps B", 5, 2);
    poser("Garde-corps B bis", 5, 2);
    poser("Tôle", 9, 1, boite(9, 1).slice(0, 5));
    m = modifierDefinition(m, gc.definition, { classeIfc: { classe: "IfcRailing", type: "GC-1" } } as never).modele;
    void sans;
    const r = pret(convertirPlanche(m, "pl-a")), doc = ouvrir(r);
    expect(["ouvrages", "ouvrages-sans-classe", "ouvrages-superposes"].map((c) => nombre(r.bilan.repris, c) + nombre(r.bilan.converti, c))).toEqual([3, 2, 1]);
    // La tôle ouverte reste une forme : le bilan en dit la raison.
    expect(["sans-volume", "declaration-refusee"].map((c) => nombre(r.bilan.converti, c))).toEqual([1, 0]);
    expect(doc.subdivisions!.map((s) => s.ouvrage?.classe)).toEqual(["IfcRailing", null, null, undefined]);
    const q = studioQuantitesOuvrages(doc)!;
    expect(q.ouvrages.map((o) => [o.nom, Math.round(o.volume * 1e6) / 1e6])).toEqual([["Garde-corps A", 1], ["Garde-corps B", 2], ["Garde-corps B bis", 2]]);
    expect(q.superpositions).toMatchObject([{ etendue: "entier" }]);
    expect(r.bilan.converti.some((l) => l.code.startsWith("formes-"))).toBe(true);
  });

  it("volée, palier, rampe et volée de rampe déclarés : un palier n'est jamais compté avec les dalles", () => {
    let m = maison();
    const classes = ["IfcStairFlight", "IfcSlab.LANDING", "IfcRamp", "IfcRampFlight"];
    classes.forEach((classe, i) => {
      const p = (a: number, b: number, z: number) => v3(5 * i + a, 20 + b, z);
      const faces = [[p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1)], [p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1)], [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]];
      const g = creerGroupeDepuisFaces(m, faces.map((f) => [f]), { nom: `Pièce ${i}`, tolerance: 1e-6 }), r = classerObjetIfc(g.modele, g.occurrence, classe, i === 1 ? "PAL-1" : "");
      if (!r.ok) throw new Error(r.erreur);
      m = r.modele;
    });
    // Dans un dessin qui a contenu un site, une pièce déclarée est prouvée : elle part d'office.
    for (const x of [m, marquerSiteImporte(m)]) {
      const q = studioQuantitesOuvrages(ouvrir(pret(convertirPlanche(x, "pl-a"))))!;
      expect(q.ouvrages.map((o) => [o.nom, o.classe, o.type])).toEqual(classes.map((c, i) => [`Pièce ${i}`, c, i === 1 ? "PAL-1" : null]));
      expect(q.groupes.map((g) => [g.classe, g.nombre]).sort()).toEqual(classes.map((c) => [c, 1]).sort());
    }
  });

  it("rend les mêmes commandes pour la même Planche, et des identifiants propres à chaque préfixe", () => {
    const m = maison();
    expect(convertirPlanche(m, "pl-a")).toEqual(convertirPlanche(m, "pl-a"));
    const deux = [...pret(convertirPlanche(m, "pl-a")).commandes, ...pret(convertirPlanche(m, "pl-b")).commandes];
    expect(() => applyStudioCommands(newStudioDocument("d"), deux)).not.toThrow();
  });

  it("garde les identifiants d'une version à l'autre : une fenêtre de plus n'ajoute qu'elle, couleurs comprises", () => {
    const base = maison();
    const peint: Modele = { ...base, racine: { ...base.racine, occurrences: Object.fromEntries(Object.entries(base.racine.occurrences).map(([k, o]) => [k, { ...o, materiau: "mat" }])) },
      annotations: { ...base.annotations!, materiaux: { mat: { id: "mat", nom: "Enduit", couleur: "#aabbcc" } } } } as never;
    const mur = Object.values(peint.annotations!.murs!)[2]!;
    const plus = oui(poserBaie(peint, mur.id, { genre: "fenetre", distance: 1, largeur: 1, hauteur: 1, allege: 1, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
    const ids = (m: Modele) => pret(convertirPlanche(m, "pl-a")).commandes.map((c) => (c.params as { id: string }).id);
    const avant = ids(peint), apres = ids(plus);
    expect(avant.filter((x) => x.startsWith("couleur-")).length).toBe(4);
    expect(avant.filter((x) => !apres.includes(x))).toEqual([]);
    expect(apres.filter((x) => !avant.includes(x))).toHaveLength(1);
  });

  it("local fermé : contour et déclaration, avec son niveau ; scène reprise ; surface libre comptée", () => {
    const a = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const avec = oui(creerLocal(a, Object.keys(a.racine.faces)[0]!, { numero: "01", nom: "Séjour" } as never)).modele;
    const b = ajouterRectangle(avec, v3(10, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const m = ajouterScenes(b, [{ nom: "Entrée", position: v3(5, -5, 2), cible: v3(2, 1, 1), champDeVision: 40, projection: "perspective" }]).modele;
    const r = pret(convertirPlanche(m, "pl-a")), doc = ouvrir(r);
    expect([nombre(r.bilan.repris, "locaux"), nombre(r.bilan.repris, "scenes"), nombre(r.bilan.absent, "surfaces-libres")]).toEqual([1, 1, 1]);
    expect(doc.objects.map((o) => o.type)).toEqual(["polyline"]);
    // Une hauteur que la Planche ne connaît pas reste non évaluée, et se compte ; l'usage n'est pas tiré du nom.
    expect(doc.objects[0]).toMatchObject({ local: { numero: "01", nom: "Séjour", usage: null, vides: [], surfaceSource: 12, hauteur: null, origineHauteur: null } });
    expect(nombre(r.bilan.absent, "hauteurs-locaux")).toBe(1);
    expect([doc.annotations, doc.layers?.some((l) => l.name.startsWith("Locaux"))]).toEqual([undefined, undefined]);
    expect(doc.scenes).toHaveLength(1);
  });

  it("local importé d'un IFC : son contour part vers Studio, il n'est pas dit « ouvert »", () => {
    const m = importerIfcAvecLocaux(modeleVide(), new TextEncoder().encode(IFC_LOCAL), { niveaux: true, trame: false, georef: false }, "a.ifc").modele;
    const r = pret(convertirPlanche(m, "pl-a"));
    expect([nombre(r.bilan.repris, "locaux"), nombre(r.bilan.converti, "locaux-surface"), nombre(r.bilan.absent, "locaux-ouverts")]).toEqual([1, 0, 0]);
    expect(ouvrir(r).objects).toMatchObject([{ type: "polyline", closed: true, local: { numero: "R12", nom: "Salle" } }]);
  });

  it("une forme trop détaillée pour Studio reste dans la Planche, nommée ; le reste passe, en commandes plus légères qu'une enveloppe", () => {
    const carreaux = Array.from({ length: 1500 }, (_, i) => { const x = 20 + (i % 50) / 7, y = Math.floor(i / 50) / 7; return [[v3(x, y, 0), v3(x + 0.1, y, 0), v3(x + 0.1, y + 0.1, 0)]]; });
    const m = creerGroupeDepuisFaces(maison(), carreaux, { nom: "Grille", tolerance: 1e-6 }).modele;
    const r = pret(convertirPlanche(m, "pl-a"));
    expect(r.bilan.absent).toContainEqual({ code: "formes-refusees", nombre: 1, noms: ["Grille"] });
    expect([nombre(r.bilan.repris, "murs") + nombre(r.bilan.converti, "angles-murs"), nombre(r.bilan.repris, "dalles")]).toEqual([3, 1]);
    expect(Math.max(...r.commandes.map((c) => Buffer.byteLength(JSON.stringify(c))))).toBeLessThan(STUDIO_ENVELOPPE_OCTETS_MAX);
  });

  it("refuse une Planche vide, et un dessin posé en coordonnées géographiques (sa position se lirait dans ses nombres)", () => {
    expect(convertirPlanche(modeleVide(), "pl-a")).toEqual({ statut: "refuse", motif: "vide" });
    const loin = oui(poserMurs(modeleVide(), [[v3(312_450, 336_120, 0), v3(312_458, 336_120, 0)]], MUR)).modele;
    expect(convertirPlanche(loin, "pl-a")).toEqual({ statut: "refuse", motif: "position" });
  });

  it("compte toute famille qu’il ne connaît pas, et ne recopie jamais l’Emplacement", () => {
    const m = maison();
    const secret = { latitude: 33.123456, longitude: -7.654321 };
    const marque = { ...m, annotations: { ...m.annotations, reglages: { ...m.annotations?.reglages, emplacement: secret }, familleFuture: { a: 1, b: 2 } } } as unknown as Modele;
    const r = pret(convertirPlanche(marque, "pl-a"));
    expect(nombre(r.bilan.absent, "famille:familleFuture")).toBe(2);
    expect(nombre(r.bilan.absent, "emplacement")).toBe(1);
    expect(JSON.stringify(r)).not.toMatch(/33\.123456|7\.654321|latitude|longitude/);
  });

  it("ne copie ni terrain, ni limite, ni voisinage, même groupés, et compte chaque objet une seule fois", () => {
    const base = maison(), propre = propreDe(base);
    // Site fictif : nombres reconnaissables, sans rapport avec un lieu.
    const face = (x: number, l: number, z: number) => [[v3(x, 71.717, z), v3(x + l, 71.717, z), v3(x + l, 71.717 + l, z)]];
    const info = { pas: 5, source: "fictive", emprise: "secret-emprise" } as never;
    let m = poserTerrainSite(base, [face(-61.616, 33.333, 1.919)], info, "Terrain naturel · GeoData").modele;
    const limite = tracerLimite(m, { crs: "EPSG:26191", units: "m", parcelNumber: "SECRET-1", officialArea: null, vertices: [[1000, 2000], [1041.414, 2000], [1041.414, 2052.525]] },
      { e: 1000, n: 2000, systeme: "EPSG:26191", rotation: 0 }, "Limite");
    expect(limite).not.toBeNull();
    m = limite!.modele;
    const voisin = creerGroupeDepuisFaces(m, [face(-82.828, 7.373, 0)], { nom: "Bâti voisin", tolerance: 1e-6 });
    m = definirDonneesOccurrence(voisin.modele, voisin.occurrence, { "contexte-analyses": { attributs: { hauteur: 9 } } }).modele;
    // Gabarit : désigné par les données du projet de l'extension, sans marque sur l'objet.
    const gabarit = creerGroupeDepuisFaces(m, [face(-93.939, 7.171, 0)], { nom: "Gabarit", tolerance: 1e-6 });
    m = { ...gabarit.modele, annotations: { ...gabarit.modele.annotations!, reglages: { ...gabarit.modele.annotations?.reglages, donneesExtensions: { "gabarits-servitudes": { "gabarit.objet": { id: gabarit.occurrence } } } } as never } };
    // Voisinage rangé dans un groupe avec un objet du projet : le groupe reste, le voisinage sort.
    const banc = creerGroupeDepuisFaces(m, [[[v3(1, 1, 0), v3(2, 1, 0), v3(2, 2, 0)]]], { nom: "Banc", tolerance: 1e-6 });
    m = grouper(banc.modele, [banc.occurrence, voisin.occurrence] as Id[], { nom: "Extérieurs" } as never).modele;
    const traits = grouperVide(m, { nom: "Axes" });
    m = ajouterSegments(traits.modele, [[v3(0, 0, 0), v3(1, 0, 0)]], { dans: traits.occurrence }).modele;

    const r = pret(convertirPlanche(m, "pl-a")), texte = JSON.stringify([r, ouvrir(r)]);
    expect(nombre(r.bilan.absent, "objets-site")).toBe(4);
    expect(texte).not.toMatch(/61\.616|28\.283|71\.717|1\.919|41\.414|52\.525|82\.828|75\.455|93\.939|secret|EPSG|GeoData|parcel/i);
    // Le banc, sans classe dans un dessin qui contient un site, est à vérifier ; le reste est la copie de la même Planche sans site.
    expect(r.commandes.length).toBe(propre.commandes.length);
    expect(r.aVerifier).toMatchObject({ nombre: 2, volumes: 1, noms: ["Rez", "Extérieurs"] });
    const compter = (codes: readonly string[], l: readonly { code: string; nombre: number }[]) => codes.reduce((t, c) => t + nombre(l, c), 0);
    const total = compter(CODES_OBJETS.repris, r.bilan.repris) + compter(CODES_OBJETS.converti, r.bilan.converti) + compter(CODES_OBJETS.absent, r.bilan.absent) + r.aVerifier!.volumes;
    // Quatre objets de la maison, le groupe « Extérieurs », les axes, et les quatre objets du site.
    expect(total).toBe(Object.keys(base.racine.occurrences).length + 2 + 4);
  });

  it("ne laisse passer que les données connues : contexte OSM, classe de site et clé inventée restent dans la Planche", () => {
    const base = maison(), propre = propreDe(base);
    // Lieu fictif, nombres reconnaissables ; le bâti du contexte (#895) garde sa hauteur dans ses données.
    const E = { latitude: 46.52, longitude: 6.63, nord: 0 };
    const objet = (geometrie: unknown, proprietes: Record<string, string>) => ({ code: "secret-code", nom: "SECRET-RUE", geometrie, proprietes });
    const lu = (couche: string, o: unknown) => ({ coucheId: couche, versionId: "secret-version", titre: "secret-titre", source: "secret-source", libelle: null, licence: null, attribution: null, emprise: [6.62, 46.51, 6.64, 46.53], objets: [o] }) as never;
    const pts = (l: [number, number][]) => l.map(([x, y]) => depuisDessin(E, x, y));
    const osm = oui(poserContexteSite(base, E as never,
      lu("secret-voirie", objet({ type: "LineString", coordinates: pts([[-61.616, 71.717], [-31.313, 71.717]]) }, { highway: "residential" })), 300, "Voirie",
      lu("secret-bati", objet({ type: "Polygon", coordinates: [pts([[-52.525, 41.414], [-41.414, 41.414], [-41.414, 52.525], [-52.525, 52.525], [-52.525, 41.414]])] }, { building: "yes", height: "9.191" }))));
    expect((osm.info.bati as { emprises?: number }).emprises).toBe(1);
    let m = osm.modele;
    const poser = (nom: string, donnees: Record<string, unknown> | null) => {
      const g = creerGroupeDepuisFaces(m, [[[v3(-82.828, 1, 0), v3(-81.818, 1, 0), v3(-81.818, 2, 0)]]], { nom, tolerance: 1e-6 });
      m = donnees ? definirDonneesOccurrence(g.modele, g.occurrence, donnees as never).modele : g.modele;
      return g.occurrence;
    };
    poser("Diagramme solaire", { "c2-d7-diagramme-solaire": { nature: "secret" } });
    poser("Inventé", { "cle-inventee": { latitude: 46.52, note: "secret" } });
    // Une donnée admise n'excuse pas une donnée inconnue sur le même objet, ni sur sa définition.
    poser("Mixte", { controles: { a: 1 }, "cle-inventee": { n: 1 } });
    const def = poser("Définition", null), champ = poser("Champ inventé", null), classe = poser("Classe", null);
    const occ = m.racine.occurrences, d = m.definitions[occ[def]!.definition]!;
    m = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, donnees: { "cle-inventee": { n: 1 } } } },
      racine: { ...m.racine, occurrences: { ...occ, [champ]: { ...occ[champ]!, positionInventee: [46.52, 6.63] } as never, [classe]: { ...occ[classe]!, ifc: { classe: "IfcSite" } } as never } } };
    const r = pret(convertirPlanche(m, "pl-a"));
    expect(nombre(r.bilan.absent, "objets-site")).toBe(3);
    expect(nombre(r.bilan.absent, "objets-inconnus")).toBe(4);
    expect(r.commandes).toEqual(propre.commandes);
    expect(JSON.stringify([r, ouvrir(r)])).not.toMatch(/46\.5|6\.6[23]|61\.616|52\.525|82\.828|9\.191|secret|inventee/i);
  });

  /**
   * Fichier IFC fictif : un bâtiment à un étage, un site qui a sa propre forme. `produits` : classe, nom, contenant
   * (`site`, `batiment`, `etage`, `aucun`, ou le nom d'un autre produit, par agrégation).
   */
  const fichierIfc = (produits: readonly (readonly [string, string, string])[]): string => {
    const F = 71.717, corps = (n: number, x: number) => [`#${n}=IFCCARTESIANPOINTLIST3D(((${x},${F},0.),(${x + 1},${F},0.),(${x},${F + 1},0.),(${x},${F},1.919)));`,
      `#${n + 1}=IFCTRIANGULATEDFACESET(#${n},$,.T.,((1,3,2),(1,2,4),(2,3,4),(3,1,4)),$);`, `#${n + 2}=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#${n + 1}));`, `#${n + 3}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 2}));`];
    const gid = (n: number) => `1fictif${String(n).padStart(15, "0")}`, lieux: Record<string, number> = { site: 20, batiment: 21, etage: 22 };
    const l = ["#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#2=IFCUNITASSIGNMENT((#1));", "#3=IFCPROJECT('1projet000000000000000',$,'Essai',$,$,$,$,$,#2);", "#5=IFCCARTESIANPOINT((0.,0.,0.));", "#6=IFCAXIS2PLACEMENT3D(#5,$,$);", "#7=IFCLOCALPLACEMENT($,#6);",
      ...corps(10, -61.616), ...corps(14, -52.525), "#18=IFCPOSTALADDRESS($,$,$,$,('SECRET-RUE 12'),$,'SECRET-VILLE',$,'1000',$);",
      "#20=IFCSITE('1site00000000000000000',$,'SECRET-LIEU',$,$,#7,#13,$,.ELEMENT.,(46,31,0),(6,37,0),391.,'SECRET-TITRE',#18);",
      "#21=IFCBUILDING('1bati00000000000000000',$,'SECRET-IMMEUBLE',$,$,#7,#17,$,.ELEMENT.,391.,391.,#18);", "#22=IFCBUILDINGSTOREY('1etage0000000000000000',$,'Rez IFC',$,$,#7,$,$,.ELEMENT.,0.);",
      "#23=IFCRELAGGREGATES('1ra1000000000000000000',$,$,$,#3,(#20));", "#24=IFCRELAGGREGATES('1ra2000000000000000000',$,$,$,#20,(#21));", "#25=IFCRELAGGREGATES('1ra3000000000000000000',$,$,$,#21,(#22));",
      "#26=IFCPROPERTYSINGLEVALUE('Adresse',$,IFCLABEL('SECRET-RUE 12'),$);", "#27=IFCPROPERTYSET('1pset00000000000000000',$,'Pset_Address',$,(#26));", "#28=IFCRELDEFINESBYPROPERTIES('1rdp000000000000000000',$,$,$,(#21),#27);"];
    produits.forEach(([classe, nom, dans], i) => {
      const n = 100 + 10 * i, au = lieux[dans], parent = produits.findIndex((p) => p[1] === dans);
      l.push(...corps(n, dans === "etage" ? 2 * i : -41.414 - i), `#${n + 4}=${classe}('${gid(i)}',$,'${nom}',$,$,#7,#${n + 3},$,$);`);
      if (au) l.push(`#${n + 5}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${gid(500 + i)}',$,$,$,(#${n + 4}),#${au});`);
      else if (parent >= 0) l.push(`#${n + 5}=IFCRELAGGREGATES('${gid(500 + i)}',$,$,$,#${100 + 10 * parent + 4},(#${n + 4}));`);
    });
    return `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${l.join("\n")}\nENDSEC;\nEND-ISO-10303-21;\n`;
  };
  const SECRETS = /61\.616|71\.717|1\.919|52\.525|41\.414|42\.414|4[3-9]\.414|SECRET|391/;
  const complet = (m: Modele, texte: string) => importerIfc(m, lireIfcComplet(texte), "Essai.ifc", "22.12.2026").modele;
  const structure = (m: Modele, texte: string) => importerIfcStructure(m, lireIfcStructure(texte), { niveaux: false, trame: false, georef: false }, "Essai.ifc").modele;
  const definitionDe = (m: Modele, nom: string) => Object.values(m.definitions).find((d) => d.nom === nom)!;

  it("import IFC complet : le site, le bâtiment à adresse et tout ce qu'ils portent restent dans la Planche", () => {
    const base = maison(), propre = propreDe(base);
    const m = complet(base, fichierIfc([
      ["IFCSLAB", "Parvis", "site"], ["IFCGEOGRAPHICELEMENT", "Talus", "etage"], ["IFCSLAB", "Plaque du talus", "Talus"], ["IFCBUILDINGELEMENTPROXY", "Terrain anonyme", "etage"],
      ["IFCWALL", "Mur perdu", "aucun"], ["IFCGEOMODEL", "Sol", "site"],
    ]));
    expect(Object.keys(m.definitions).some((id) => m.definitions[id]!.nom === "SECRET-LIEU")).toBe(true);
    const r = pret(convertirPlanche(m, "pl-a"));
    expect(r.commandes).toEqual(propre.commandes);
    // Site, bâtiment, parvis, talus, plaque du talus et sol ; puis la forme sans nature et le mur sans contenant.
    expect(nombre(r.bilan.absent, "objets-site")).toBe(6);
    expect(nombre(r.bilan.absent, "objets-ifc")).toBe(2);
    expect(JSON.stringify(r)).not.toMatch(SECRETS);
  });

  it("import IFC complet : les ouvrages du bâtiment passent, sans l'adresse ni les propriétés", () => {
    const base = maison(), propre = propreDe(base);
    const r = pret(convertirPlanche(complet(base, fichierIfc([["IFCWALLSTANDARDCASE", "Mur IFC", "etage"], ["IFCSLAB", "Dalle IFC", "batiment"], ["IFCBUILDINGELEMENTPART", "Couche", "Mur IFC"]])), "pl-a"));
    // Un seul groupe à la racine de la Planche (le fichier) : Studio lit les trois ouvrages qu'il range.
    expect(r.commandes.length).toBe(propre.commandes.length + 3);
    expect(r.commandes.flatMap((c) => (c.toolId === "studio.subdivision.creer" ? [(c.params as { sommets: unknown[] }).sommets.length] : []))).toEqual([4, 4, 4]);
    expect(nombre(r.bilan.absent, "objets-site")).toBe(2);
    expect(nombre(r.bilan.absent, "objets-ifc")).toBe(0);
    expect(JSON.stringify(r)).not.toMatch(/SECRET|61\.616|52\.525|Adresse/);
  });

  it("la classe lue dans le fichier arrive avec l'objet, dite « ifc » ; celle posée à la main reste prioritaire", () => {
    const texte = fichierIfc([["IFCSLAB", "Palier", "etage"], ["IFCSTAIRFLIGHT", "Volée", "etage"], ["IFCRAILING", "Garde-corps", "etage"], ["IFCSLAB", "Dalle", "etage"]])
      .replace(/(=IFCSLAB\([^;]*'Palier'[^;]*),\$\);/, "$1,.LANDING.);");
    expect(texte).toContain(".LANDING.");
    const lus = (m: Modele) => Object.fromEntries((ouvrir(pret(convertirPlanche(m, "pl-a"))).subdivisions ?? []).map((s) => [s.ouvrage?.nom, [s.ouvrage?.classe, s.ouvrage?.origineClasse]]));
    const m = structure(maison(), texte);
    expect(lus(m)).toEqual({ Palier: ["IfcSlab.LANDING", "ifc"], "Volée": ["IfcStairFlight", "ifc"], "Garde-corps": ["IfcRailing", "ifc"], Dalle: ["IfcSlab", "ifc"] });
    const palier = Object.values(m.racine.occurrences).find((o) => (o.nom ?? m.definitions[o.definition]!.nom) === "Palier")!;
    const d = m.definitions[palier.definition]!, main = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, classeIfc: { classe: "IfcRamp" } } } } as Modele;
    expect(lus(main).Palier).toEqual(["IfcRamp", undefined]);
    // Import complet, rangé fichier, étage puis classe : dégroupé, chaque objet garde la classe du fichier.
    let c = complet(modeleVide(), texte);
    for (let k = 0; k < 3; k++) for (const o of Object.values(c.racine.occurrences)) if (!c.definitions[o.definition]!.donnees?.ifc) c = eclater(c, o.id).modele;
    expect(lus(c)).toMatchObject({ Palier: ["IfcSlab.LANDING", "ifc"], Dalle: ["IfcSlab", "ifc"] });
  });

  it("import IFC complet : chaque objet arrive avec sa classe et à sa place, sans dégrouper ; la Planche ne change pas", () => {
    const texte = fichierIfc([["IFCSTAIRFLIGHT", "Volée", "etage"], ["IFCRAILING", "Garde-corps", "etage"], ["IFCBEAM", "Poutre", "etage"]]);
    const m = complet(modeleVide(), texte), avant = JSON.stringify(m), r = pret(convertirPlanche(m, "pl-a"));
    expect(JSON.stringify(m)).toBe(avant);
    const lus = (c: Modele): Record<string, [unknown, unknown]> => Object.fromEntries((ouvrir(pret(convertirPlanche(c, "pl-a"))).subdivisions ?? []).map((s) => [s.ouvrage?.nom, [s.ouvrage?.classe, s.sommets]]));
    expect(Object.values(lus(m)).map((x) => x![0]).sort()).toEqual(["IfcBeam", "IfcRailing", "IfcStairFlight"]);
    // Mêmes sommets qu'après trois dégroupages à la main.
    let c = m;
    for (let k = 0; k < 3; k++) for (const o of Object.values(c.racine.occurrences)) if (!c.definitions[o.definition]!.donnees?.ifc) c = eclater(c, o.id).modele;
    expect(lus(m)).toEqual(lus(c));
    expect(nombre(r.bilan.repris, "ouvrages-sans-classe")).toBe(0);
    // L'étage est nommé dans le fichier, sa cote ne l'est pas dans la Planche : aucun niveau n'est posé, et c'est dit.
    expect(nombre(r.bilan.converti, "etages-ifc")).toBe(1);
    expect(ouvrir(r).niveaux ?? []).toEqual([]);
    // Mise à jour : la même Planche rend les mêmes identifiants.
    expect(pret(convertirPlanche(m, "pl-a")).commandes).toEqual(r.commandes);
  });

  it("import IFC déplacé, peint, posé deux fois ou mis à un niveau : chaque objet suit son groupe", () => {
    const n = oui(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 })), m = complet(n.modele, fichierIfc([["IFCRAILING", "Garde-corps", "etage"], ["IFCBEAM", "Poutre", "etage"]]));
    const [g] = Object.values(m.racine.occurrences);
    const deux = deplacer({ ...m, racine: { ...m.racine, occurrences: { [g!.id]: { ...g!, niveau: n.id }, o9999: { ...g!, id: "o9999" } } } }, ["o9999"], v3(30, 0, 0)).modele;
    const doc = ouvrir(convertirPlanche(deux, "pl-a")), pieces = doc.subdivisions!;
    expect(pieces).toHaveLength(4);
    expect(new Set(pieces.map((s) => s.id)).size).toBe(4);
    const x = (s: (typeof pieces)[number]) => Math.min(...s.sommets.map((p) => p.x)), de = (nom: string) => pieces.filter((s) => s.ouvrage?.nom.startsWith(nom)).map(x).sort((a, b) => a - b);
    for (const nom of ["Garde-corps", "Poutre"]) { const [a, b] = de(nom); expect(b! - a!, nom).toBeCloseTo(30, 9); }
    expect(pieces.filter((s) => s.niveauId).length).toBe(2);
  });

  it("un groupe d'import où l'on a tracé un trait reste écarté en entier, et compté ; un mur de la Planche rangé avec l'import garde sa preuve", () => {
    const texte = fichierIfc([["IFCRAILING", "Garde-corps", "etage"], ["IFCBEAM", "Poutre", "etage"]]), m = complet(maison(), texte);
    const g = Object.values(m.racine.occurrences).at(-1)!, d = m.definitions[g.definition]!, nus = ajouterSegments(modeleVide(), [[v3(50, 0, 0), v3(51, 0, 0)]]).modele.racine;
    const retouche = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...d.contenu, faces: nus.faces, aretes: nus.aretes, sommets: nus.sommets } } } } as Modele;
    const formes = (x: Modele) => ouvrir(convertirPlanche(x, "pl-a")).subdivisions?.length ?? 0;
    expect(formes(m) - formes(maison())).toBe(2);
    // Règle d'IP-1b, inchangée : un trait sans trace, dans un rangement IFC, peut venir d'un objet éclaté.
    expect(formes(retouche) - formes(maison())).toBe(0);
    expect(nombre(pret(convertirPlanche(retouche, "pl-a")).bilan.absent, "objets-ifc")).toBe(1);
    // Dans un dessin qui a contenu un site, seul ce qui est prouvé part d'office : le mur rangé l'est toujours par sa fiche.
    const base = marquerSiteImporte(m), mur = Object.values(base.annotations!.murs!)[2]!, range = grouper(base, [mur.occurrence, g.id] as Id[], { nom: "Rangé" } as never).modele;
    expect(pret(convertirPlanche(range, "pl-a")).aVerifier?.nombre ?? 0).toBe(pret(convertirPlanche(base, "pl-a")).aVerifier?.nombre ?? 0);
  });

  it("mise à jour : une copie d'avant, en un seul volume, est remplacée par ses objets ; un import déplacé suit, une retouche faite dans Studio reste", () => {
    const m = complet(modeleVide(), fichierIfc([["IFCRAILING", "Garde-corps", "etage"], ["IFCBEAM", "Poutre", "etage"]])), r = pret(convertirPlanche(m, "pl-a")), doc = ouvrir(r), [g] = Object.keys(m.racine.occurrences);
    const [piece, autre] = r.commandes.filter((c) => c.toolId === "studio.subdivision.creer"), ancienne = applyStudioCommands(newStudioDocument("d"), [{ ...piece!, params: { ...piece!.params as object, id: `${g}-pl-a` } } as never]);
    const remplacee = studioMettreAJourDepuisPlanche(ancienne, doc, ancienne);
    expect(remplacee.desaccords).toEqual([]);
    expect(remplacee.document.subdivisions!.map((x) => x.id).sort()).toEqual(doc.subdivisions!.map((x) => x.id).sort());
    const nommee = { ...ancienne, subdivisions: ancienne.subdivisions!.map((x) => ({ ...x, ouvrage: { ...x.ouvrage!, nom: "Nommé dans Studio" } })) }, gardee = studioMettreAJourDepuisPlanche(ancienne, doc, nommee);
    expect([gardee.desaccords.length, gardee.document.subdivisions!.length]).toEqual([1, 3]);
    const id = (piece!.params as { id: string }).id, retouche = { ...doc, subdivisions: doc.subdivisions!.map((x) => (x.id === id ? { ...x, ouvrage: { ...x.ouvrage!, nom: "Nommé dans Studio" } } : x)) };
    const deplacee = studioMettreAJourDepuisPlanche(doc, ouvrir(convertirPlanche(deplacer(m, [g!], v3(5, 0, 0)).modele, "pl-a")), retouche).document.subdivisions!;
    const x = (l: readonly { id: string; sommets: readonly { x: number }[] }[], i: string) => Math.min(...l.find((y) => y.id === i)!.sommets.map((q) => q.x));
    for (const i of [id, (autre!.params as { id: string }).id]) expect(x(deplacee, i) - x(doc.subdivisions!, i)).toBeCloseTo(5, 9);
    expect(deplacee.find((y) => y.id === id)!.ouvrage!.nom).toBe("Nommé dans Studio");
  });

  it("un import de plus d'objets qu'une étude n'en porte reste groupé : le reste du dessin passe, et le bilan le dit ; seul, il est refusé pour sa taille", () => {
    const m = complet(maison(), fichierIfc([["IFCRAILING", "Garde-corps", "etage"]])), racine = Object.values(m.racine.occurrences).at(-1);
    let d = m.definitions[racine!.definition]!;
    while (!Object.values(d.contenu.occurrences)[0]!.ifc && !m.definitions[Object.values(d.contenu.occurrences)[0]!.definition]!.donnees?.ifc) d = m.definitions[Object.values(d.contenu.occurrences)[0]!.definition]!;
    const [piece] = Object.values(d.contenu.occurrences), occurrences = Object.fromEntries(Array.from({ length: STUDIO_LIMITS.objects + 1 }, (_, i) => [`o${10_000 + i}`, { ...piece!, id: `o${10_000 + i}` }]));
    const lourd = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...d.contenu, occurrences } } } } as Modele, r = pret(convertirPlanche(lourd, "pl-a"));
    expect(nombre(r.bilan.absent, "imports-ifc-groupes")).toBe(1);
    expect(nombre(r.bilan.converti, "etages-ifc")).toBe(0);
    const ids = (x: ConversionPlanche) => pret(x).commandes.map((c) => (c.params as { id: string }).id).sort();
    expect(ids(r)).toEqual(ids(propreDe(maison())));
    expect(convertirPlanche({ ...lourd, racine: { ...lourd.racine, occurrences: { [racine!.id]: racine! } }, annotations: undefined } as unknown as Modele, "pl-a")).toMatchObject({ statut: "refuse", motif: "limites" });
  }, 60_000);

  it("renommé, reclassé, imbriqué ou éclaté, l'objet du site importé ne passe pas davantage", () => {
    const base = maison(), propre = propreDe(base);
    const m = complet(base, fichierIfc([["IFCWALL", "Mur IFC", "etage"]])), site = definitionDe(m, "SECRET-LIEU").id;
    const reclasse = modifierDefinition(m, site, { nom: "Mur de façade", classeIfc: { classe: "IfcWall" } } as never).modele;
    const fichier = Object.values(reclasse.racine.occurrences).at(-1)!;
    const banc = creerGroupeDepuisFaces(reclasse, [[[v3(1, 1, 0), v3(2, 1, 0), v3(2, 2, 0)]]], { nom: "Banc", tolerance: 1e-6 });
    const imbrique = grouper(banc.modele, [fichier.id, banc.occurrence] as Id[], { nom: "Maison" } as never).modele;
    const pose = Object.entries(m.definitions).flatMap(([dans, d]) => Object.values(d.contenu.occurrences).filter((o) => o.definition === site).map((o) => ({ dans, id: o.id })))[0]!;
    const groupe = Object.values(m.definitions).flatMap((d) => Object.values(d.contenu.occurrences)).find((o) => o.definition === pose.dans)!;
    // Éclaté : ses faces rejoignent son groupe de rangement et la classe disparaît.
    const eclate = eclater(m, pose.id, { dans: groupe.id }).modele;
    expect(Object.keys(eclate.definitions[pose.dans]!.contenu.faces).length).toBeGreaterThan(0);
    for (const [nom, x] of [["reclassé", reclasse], ["imbriqué", imbrique], ["éclaté", eclate]] as const) {
      const r = pret(convertirPlanche(x, "pl-a"));
      expect(r.commandes.length, nom).toBe(propre.commandes.length + 1);
      expect(nombre(r.bilan.absent, "objets-site") + nombre(r.bilan.absent, "objets-ifc"), nom).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(r), nom).not.toMatch(/SECRET|61\.616|52\.525/);
    }
  });

  describe("éclaté puis regroupé, ou rangé ailleurs, un objet garde son origine", () => {
    const attendre = (m: Modele, base: Modele, enPlus: number, motif: RegExp, aVerifier = 0) => {
      const propre = propreDe(base), r = pret(convertirPlanche(m, "pl-a"));
      expect(r.aVerifier?.volumes ?? 0).toBe(aVerifier);
      expect(r.commandes.length).toBe(propre.commandes.length + enPlus);
      expect(r.bilan.absent.filter((l) => motif.test(l.code)).reduce((s, l) => s + l.nombre, 0)).toBeGreaterThan(0);
      if (!enPlus) expect(JSON.stringify([r, ouvrir(r)])).not.toMatch(SECRETS);
    };
    const nus = (m: Modele, dans?: Id): Id[] => { const c = contexte(m, dans); return [...Object.keys(c.faces), ...Object.keys(c.aretes)]; };
    const trouver = (m: Modele, nom: string) => Object.values(m.racine.occurrences).find((o) => m.definitions[o.definition]!.nom === nom)!;
    const dansGroupe = (m: Modele, nom: string) => {
      const def = definitionDe(m, nom).id;
      const [dedans, objet] = Object.entries(m.definitions).flatMap(([d, x]) => Object.values(x.contenu.occurrences).filter((o) => o.definition === def).map((o) => [d, o.id] as const))[0]!;
      const groupe = Object.values(m.definitions).flatMap((d) => Object.values(d.contenu.occurrences)).concat(Object.values(m.racine.occurrences)).find((o) => o.definition === dedans)!;
      return { objet, groupe: groupe.id };
    };
    const terrain = [["IFCGEOGRAPHICELEMENT", "Talus", "etage"], ["IFCWALL", "Mur IFC", "etage"]] as const;

    it("import structuré : éclater puis grouper à la racine", () => {
      const base = maison(), m = structure(base, fichierIfc(terrain));
      const e = eclater(m, trouver(m, "Talus").id).modele, g = grouper(e, nus(e), { nom: "Forme" }).modele;
      expect(nus(g)).toEqual([]);
      attendre(g, base, 1, /objets-site/);
      // Une seconde fois, puis avec un seul de ses côtés : l'origine suit encore.
      const e2 = eclater(g, trouver(g, "Forme").id).modele;
      attendre(grouper(e2, [Object.keys(e2.racine.faces)[0]!], { nom: "Côté" }).modele, base, 1, /objets-site/);
      // Un objet dessiné ensuite, à côté des faces nues du terrain, n'en porte pas l'origine : il est à vérifier.
      attendre(creerGroupeDepuisFaces(e2, [[[v3(1, 1, 0), v3(2, 1, 0), v3(2, 2, 0)]]], { nom: "Banc", tolerance: 1e-6 }).modele, base, 1, /surfaces-libres/, 1);
    });

    it("import complet : déplacé vers la racine, avant ou après avoir été éclaté et regroupé", () => {
      const base = maison(), m = complet(base, fichierIfc(terrain)), { objet, groupe } = dansGroupe(m, "Talus");
      attendre(deplacerVersContexte(m, [objet], undefined, { dans: groupe }).modele, base, 1, /objets-site/);
      const e = eclater(m, objet, { dans: groupe }).modele, g = grouper(e, nus(e, groupe), { dans: groupe, nom: "Forme" });
      attendre(g.modele, base, 1, /objets-site/);
      attendre(deplacerVersContexte(g.modele, [g.occurrence], undefined, { dans: groupe }).modele, base, 1, /objets-site/);
    });

    it("import complet : groupes du fichier éclatés l'un après l'autre jusqu'aux faces, puis regroupés", () => {
      const base = maison();
      let m = complet(base, fichierIfc([["IFCGEOGRAPHICELEMENT", "Talus", "etage"]]));
      for (let k = 0; k < 12; k++) {
        const o = Object.values(m.racine.occurrences).find((x) => !base.racine.occurrences[x.id]);
        if (!o) break;
        m = eclater(m, o.id).modele;
      }
      expect(Object.keys(m.racine.occurrences)).toEqual(Object.keys(base.racine.occurrences));
      attendre(grouper(m, nus(m), { nom: "Forme" }).modele, base, 0, /objets-site/);
    });

    it("sorti d'un objet du terrain, coupé puis collé, ou terrain du site éclaté : toujours reconnu", () => {
      const base = maison(), m = structure(base, fichierIfc([["IFCGEOGRAPHICELEMENT", "Talus", "etage"]])), talus = trouver(m, "Talus").id;
      const dedans = grouper(m, nus(m, talus), { dans: talus, nom: "Forme" });
      attendre(deplacerVersContexte(dedans.modele, [dedans.occurrence], undefined, { dans: talus }).modele, base, 0, /objets-site/);
      const e = eclater(m, talus).modele, ids = nus(e), vide = effacerEntites(e, ids).modele;
      expect(nus(vide)).toEqual([]);
      const colle = collerDepuisInstantane(vide, e, ids, v3(1, 0, 0)).modele;
      attendre(grouper(colle, nus(colle), { nom: "Forme" }).modele, base, 0, /objets-site/);
      const site = poserTerrainSite(base, [[[v3(-61.616, 71.717, 1.919), v3(-31, 71.717, 1.919), v3(-31, 99, 1.919)]]], { pas: 5, source: "fictive", emprise: "e" } as never, "Terrain").modele;
      // Le terrain est posé verrouillé : son propriétaire le déverrouille avant de l'éclater.
      const pose = trouver(site, "Terrain"), libre = { ...site, racine: { ...site.racine, occurrences: { ...site.racine.occurrences, [pose.id]: { ...pose, verrouille: false } } } };
      const s = eclater(libre, pose.id).modele;
      attendre(grouper(s, nus(s), { nom: "Forme" }).modele, base, 0, /objets-site/);
    });

    describe("un volume calculé à partir du terrain ne garde aucune trace : il est à vérifier, jamais envoyé d'office", () => {
      const base = maison(), attendues = propreDe(base).commandes;
      const faces = (x: number, l: number) => { const q = (a: number, b: number, c: number) => v3(x + a * l, b * l, c * l); return [
        [[q(0, 0, 0), q(0, 1, 0), q(1, 1, 0), q(1, 0, 0)]], [[q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)]], [[q(0, 0, 0), q(1, 0, 0), q(1, 0, 1), q(0, 0, 1)]],
        [[q(1, 1, 0), q(0, 1, 0), q(0, 1, 1), q(1, 1, 1)]], [[q(0, 1, 0), q(0, 0, 0), q(0, 0, 1), q(0, 1, 1)]], [[q(1, 0, 0), q(1, 1, 0), q(1, 1, 1), q(1, 0, 1)]]]; };
      /** Une boîte, puis un second volume qui est du terrain. */
      const depart = () => {
        const boite = creerGroupeDepuisFaces(base, faces(20, 2), { nom: "Boîte" }), sol = creerGroupeDepuisFaces(boite.modele, faces(30, 3), { nom: "Talus" });
        return { m: definirDonneesOccurrence(sol.modele, sol.occurrence, { "contexte-analyses": { a: 1 } } as never).modele, boite: boite.occurrence, sol: sol.occurrence };
      };
      /** Moteur factice : seul compte le schéma « créer le résultat, puis effacer les sources ». */
      const reunir = (a: Maillage, b: Maillage): Maillage => ({ positions: [...a.positions, ...b.positions], triangles: [...a.triangles, ...b.triangles.map((i) => i + a.positions.length / 3)] }) as never;
      const moteur = { union: reunir, difference: (a: Maillage) => a, intersection: (_a: Maillage, b: Maillage) => b };
      const verifier = (avant: Modele, apres: Modele, nom?: string) => {
        const m = lireModelePlanche(JSON.parse(JSON.stringify(suivreSiteImporte(avant, apres))))!, r = pret(convertirPlanche(m, "pl-a"));
        // Rien ne part d'office ; coché, le volume est accepté par Studio avec le reste.
        expect(r.commandes).toEqual(attendues);
        expect(r.aVerifier!.volumes).toBeGreaterThan(0);
        if (nom) expect(r.aVerifier!.noms).toContain(nom);
        expect(applyStudioCommands(newStudioDocument("d"), [...r.commandes, ...r.aVerifier!.commandes]).subdivisions).toHaveLength(r.aVerifier!.volumes);
      };

      it.each(["enveloppe-exterieure", "union", "soustraction", "ajuster", "intersection", "scinder"] as const)("outil de solides : %s", (op) => {
        const { m, boite, sol } = depart();
        for (const [a, b] of [[boite, sol], [sol, boite]] as const) verifier(m, opererSolides({ modele: m, selection: [], separateurDecimal: ",", booleens: moteur } as never, op, a, b).modele);
      });

      it("soustraire en gardant, puis écrêter par le terrain", () => {
        const { m, boite, sol } = depart();
        verifier(m, soustraireEnGardant(moteur as never, m, sol, boite, { garder: true, nom: "Déblai" }).modele, "Déblai");
        const petit = { ...moteur, intersection: (a: Maillage) => ({ ...a, positions: a.positions.map((x) => x / 2) }) as Maillage };
        verifier(m, ecreterParEnveloppe(petit as never, m, [boite], sol).modele, "Boîte");
      });

      it("composant fait des faces du terrain, mis à la place d'un composant de la racine", () => {
        const { m, boite, sol } = depart();
        const c = grouper(m, [boite], { nom: "Banc", genre: "composant" }), dansSol = grouper(c.modele, nus(c.modele, sol), { nom: "Relief", dans: sol, genre: "composant" });
        const def = definitionDe(dansSol.modele, "Relief").id;
        const r = remplacerComposants(dansSol.modele, { destination: def, cibles: [[c.occurrence]] });
        expect(r.remplaces).toBe(1);
        verifier(dansSol.modele, r.modele);
      });

      it("un ouvrage de la Planche ou classé passe comme avant ; un objet générique est à vérifier ; le nom ne compte pas", () => {
        const { m, boite, sol } = depart(), def = m.racine.occurrences[boite]!.definition;
        const classer = (classe: string | null, nom = "Boîte", poser = (x: Modele) => (classe ? oui(classerObjetIfc(x, boite, classe, "")).modele : x)) => pret(convertirPlanche(suivreSiteImporte(m, poser(modifierDefinition(effacerEntites(m, [sol]).modele, def, { nom } as never).modele)), "pl-a"));
        expect(classer("IfcMember").aVerifier?.volumes).toBe(0);
        expect(classer("IfcMember").commandes).toHaveLength(attendues.length + 1);
        for (const x of [classer(null), classer("IfcBuildingElementProxy"), classer(null, "Escalier 1")]) { expect(x.commandes).toEqual(attendues); expect(x.aVerifier?.volumes).toBe(1); }
      });

      it("sans site, le même volume part comme avant", () => {
        const { modele } = creerGroupeDepuisFaces(base, faces(20, 2), { nom: "Boîte" }), r = pret(convertirPlanche(modele, "pl-a"));
        expect(suivreSiteImporte(base, modele)).toBe(modele);
        expect(r.aVerifier).toBeUndefined();
        expect(r.commandes).toHaveLength(pret(convertirPlanche(base, "pl-a")).commandes.length + 1);
      });

      it("la mémoire du site survit à l'effacement, à la copie vers un autre dessin, à l'extraction et à un nouvel import IFC", () => {
        const { m, boite, sol } = depart(), efface = suivreSiteImporte(m, effacerEntites(m, [sol]).modele);
        expect(aContenuSite(efface)).toBe(true);
        const vide = modeleVide(), colle = suivreSiteImporte(vide, collerDepuisInstantane(vide, efface, [boite], v3(1, 0, 0)).modele);
        expect(aContenuSite(colle)).toBe(true);
        expect(aContenuSite(extraireObjets(efface, [boite])!.extrait)).toBe(true);
        const reimport = structure(efface, fichierIfc([["IFCWALL", "Mur IFC", "etage"]]));
        expect(aContenuSite(reimport)).toBe(true);
        expect(pret(convertirPlanche(reimport, "pl-a")).aVerifier?.volumes).toBe(1);
        // Un fichier IFC de bâtiment seul ne marque pas ; un terrain réimporté, si.
        const mur = structure(base, fichierIfc([["IFCWALL", "Mur IFC", "etage"]]));
        expect(suivreSiteImporte(base, mur)).toBe(mur);
        expect(aContenuSite(structure(base, fichierIfc([["IFCGEOGRAPHICELEMENT", "Talus", "etage"]])))).toBe(true);
      });
    });

    it("un mur du bâtiment éclaté puis regroupé passe : son origine le prouve", () => {
      const base = maison(), m = structure(base, fichierIfc([["IFCWALL", "Mur IFC", "etage"]]));
      const e = eclater(m, trouver(m, "Mur IFC").id).modele, g = grouper(e, nus(e), { nom: "Mur repris" }).modele;
      expect(pret(convertirPlanche(g, "pl-a")).commandes.length).toBe(pret(convertirPlanche(m, "pl-a")).commandes.length);
    });
  });

  it("import IFC structuré : élément du terrain, dalle posée sur le site et GlobalId illisible restent dans la Planche", () => {
    const base = maison(), propre = propreDe(base);
    const texte = fichierIfc([["IFCSLAB", "Parvis", "site"], ["IFCGEOGRAPHICELEMENT", "Talus", "etage"], ["IFCWALL", "Mur IFC", "etage"]]).replace("1fictif000000000000001", "court");
    const m = structure(base, texte), talus = Object.values(m.racine.occurrences).find((o) => m.definitions[o.definition]!.nom === "Talus")!;
    expect(talus.ifc).toBeUndefined();
    const r = pret(convertirPlanche(m, "pl-a"));
    expect(nombre(r.bilan.absent, "objets-site")).toBe(2);
    expect(r.commandes.length).toBe(propre.commandes.length + 1);
    expect(JSON.stringify(r)).not.toMatch(/SECRET|41\.414|42\.414|391/);
  });

  it("un import IFC antérieur, sans origine enregistrée, reste dans la Planche ; marques et classes du site aussi", () => {
    const base = maison(), propre = propreDe(base);
    // Planche enregistrée avant le correctif : ni origine sur les objets, ni marque sur l'import.
    const vieillir = (m: Modele) => ({ ...m,
      definitions: Object.fromEntries(Object.entries(m.definitions).map(([id, d]) => { const { origine: _o, ...ifc } = (d.donnees?.ifc ?? {}) as Record<string, unknown>, { ifc: _i, ...reste } = d.donnees ?? {}; return [id, d.donnees?.ifc ? { ...d, donnees: Object.keys(ifc).length ? { ...reste, ifc } : reste } : d]; })),
      annotations: { ...m.annotations!, correspondances: Object.fromEntries(Object.entries(m.annotations!.correspondances!).map(([id, { origines: _o, ...c }]) => [id, c])) } }) as Modele;
    const texte = fichierIfc([["IFCWALL", "Mur IFC", "etage"], ["IFCBUILDINGELEMENTPROXY", "Terrain", "etage"]]).replace("1fictif000000000000001", "court");
    const complete = pret(convertirPlanche(vieillir(complet(base, texte)), "pl-a"));
    expect(complete.commandes).toEqual(propre.commandes);
    expect(nombre(complete.bilan.absent, "objets-ifc-anciens")).toBe(3);
    // Import structuré : le terrain sans GlobalId lisible n'a plus aucune trace, il reste quand même. Un objet dessiné ensuite, sans classe, est à vérifier.
    const structuree = vieillir(structure(base, texte)), sansTrace = Object.values(structuree.racine.occurrences).find((o) => structuree.definitions[o.definition]!.nom === "Terrain")!;
    expect([sansTrace.ifc, sansTrace.donnees, structuree.definitions[sansTrace.definition]!.donnees?.ifc]).toEqual([undefined, undefined, undefined]);
    const r = pret(convertirPlanche(creerGroupeDepuisFaces(structuree, [[[v3(1, 1, 0), v3(2, 1, 0), v3(2, 2, 0)]]], { nom: "Banc", tolerance: 1e-6 }).modele, "pl-a"));
    expect(nombre(r.bilan.absent, "objets-ifc-anciens")).toBe(2);
    expect(r.commandes.length).toBe(propre.commandes.length);
    expect(r.aVerifier).toMatchObject({ volumes: 1, noms: ["Rez", "Banc"] });
    expect(JSON.stringify([complete, r])).not.toMatch(/SECRET|71\.717|1\.919/);
    const pose = (donnees: object | null, classe: string | null) => {
      const g = creerGroupeDepuisFaces(base, [[[v3(-61.616, 1, 0), v3(-60, 1, 0), v3(-60, 2, 0)]]], { nom: "Forme", tolerance: 1e-6 });
      const x = donnees ? definirDonneesOccurrence(g.modele, g.occurrence, donnees as never).modele : g.modele;
      return pret(convertirPlanche(classe ? modifierDefinition(x, x.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe } } as never).modele : x, "pl-a"));
    };
    for (const x of [pose({ site: { terrain: 1 } }, null), pose(null, "IfcGeographicElement"), pose(null, "IfcSite")]) {
      expect(nombre(x.bilan.absent, "objets-site")).toBe(1);
      expect(x.commandes).toEqual(propre.commandes);
    }
    const libre = pret(convertirPlanche(base, "pl-a")).commandes.length;
    // Menuiserie et pièces dépliées : données connues, sans position.
    for (const cle of ["bois", "bois-assemblages", "bois-percages", "fabrication"]) expect(pose({ [cle]: { format: "x" } }, null).commandes.length, cle).toBe(libre + 1);
  });

  describe("dans un dessin qui a contenu un site, seul le bâtiment prouvé part d'office", () => {
    const ID_FACE = (m: Modele) => Object.keys(m.racine.faces)[0]!;
    const local = (m: Modele, nom: string): Modele => oui(creerLocal(m, ID_FACE(m), { numero: "01", nom } as never)).modele;
    const outils = (l: readonly { toolId: string }[]) => new Set(l.map((c) => c.toolId));

    it("un local tracé sur la limite éclatée, ou sur une face du terrain, attend que la personne le coche", () => {
      const base = maison(), attendues = propreDe(base).commandes;
      const limite = tracerLimite(base, { crs: "EPSG:26191", units: "m", parcelNumber: "SECRET-1", officialArea: null, vertices: [[1000, 2000], [1041.414, 2000], [1041.414, 2052.525]] },
        { e: 1000, n: 2000, systeme: "EPSG:26191", rotation: 0 }, "Limite")!.modele;
      const terrain = poserTerrainSite(base, [[[v3(-61.616, 71.717, 1.919), v3(-31, 71.717, 1.919), v3(-31, 99, 1.919)]]], { pas: 5, source: "fictive", emprise: "e" } as never, "Terrain").modele;
      for (const avec of [limite, terrain]) {
        const pose = Object.values(avec.racine.occurrences).find((o) => !base.racine.occurrences[o.id])!;
        const libre = { ...avec, racine: { ...avec.racine, occurrences: { ...avec.racine.occurrences, [pose.id]: { ...pose, verrouille: false } } } };
        const r = pret(convertirPlanche(local(suivreSiteImporte(avec, eclater(libre, pose.id).modele), "Jardin"), "pl-a"));
        expect(r.commandes).toEqual(attendues);
        expect(JSON.stringify([r.commandes, r.bilan])).not.toMatch(/61\.616|71\.717|41\.414|52\.525|Jardin/);
        expect(r.aVerifier!.noms.some((n) => n.includes("Jardin"))).toBe(true);
        expect(outils(r.aVerifier!.commandes)).toContain("studio.dessin.polyligne");
        expect(nombre(r.aVerifier!.bilan.repris, "locaux")).toBe(1);
        // Coché, le tout est accepté par Studio.
        expect(applyStudioCommands(newStudioDocument("d"), [...r.commandes, ...r.aVerifier!.commandes]).layers!.length).toBeGreaterThan(0);
      }
    });

    it("scènes, locaux et niveaux inutilisés attendent aussi ; un niveau porté par un mur part avec lui ; sans site, tout part et rien ne change", () => {
      const m0 = oui(ajouterNiveau(maison(), { nom: "Combles", altitude: 6, hauteur: 3 })).modele, rez = Object.values(m0.annotations!.niveaux!).find((n) => n.nom === "Rez")!.id;
      const mur = Object.values(m0.annotations!.murs!)[0]!.occurrence, o = m0.racine.occurrences[mur]!;
      const m1 = { ...m0, racine: { ...m0.racine, occurrences: { ...m0.racine.occurrences, [mur]: { ...o, niveau: rez } } } } as Modele;
      const m = local(ajouterRectangle(m1, v3(20, 20, 0), v3(4, 0, 0), v3(0, 3, 0)).modele, "Cuisine");
      const avecScene = ajouterScenes(m, [{ nom: "Vue du jardin", position: v3(1, 2, 3), cible: v3(0, 0, 0), projection: "perspective", champDeVision: 40 } as never]).modele;
      const libre = pret(convertirPlanche(avecScene, "pl-a")), site = pret(convertirPlanche(marquerSiteImporte(avecScene), "pl-a"));
      expect(libre.aVerifier).toBeUndefined();
      expect(site.aVerifier!.noms.map((n) => n.replace(/^.*Cuisine$/, "Cuisine"))).toEqual(["Combles", "Cuisine", "Vue du jardin"]);
      expect(site.aVerifier).toMatchObject({ nombre: 3, volumes: 0 });
      expect(ouvrir(site).niveaux!.map((n) => n.nom)).toEqual(["Rez"]);
      // Office et à vérifier font le tout : mêmes commandes, même bilan, même nombre d'objets.
      const tri = (l: readonly unknown[]) => l.map((x) => JSON.stringify(x)).sort();
      expect(tri([...site.commandes, ...site.aVerifier!.commandes])).toEqual(tri(libre.commandes));
      expect(site.objets + site.aVerifier!.objets).toBe(libre.objets);
      for (const k of ["repris", "converti"] as const) for (const l of libre.bilan[k]) expect(nombre(site.bilan[k], l.code) + nombre(site.aVerifier!.bilan[k], l.code), l.code).toBe(l.nombre);
    });

    it("un volume calculé ne prend la preuve de personne : ni du mur du fichier éclaté à côté, ni de celui où on le range", () => {
      const base = marquerSiteImporte(maison()), attendues = pret(convertirPlanche(base, "pl-a")).commandes;
      const m = structure(base, fichierIfc([["IFCWALL", "Mur IFC", "etage"]])), mur = Object.values(m.racine.occurrences).find((o) => m.definitions[o.definition]!.nom === "Mur IFC")!;
      expect(pret(convertirPlanche(m, "pl-a")).commandes).toHaveLength(attendues.length + 1);
      const v = creerGroupeDepuisFaces(m, [[[v3(20, 1, 0), v3(22, 1, 0), v3(22, 2, 0)]]], { nom: "Déblai", tolerance: 1e-6 });
      // Éclatés tous deux à la racine, puis les seules faces du volume regroupées.
      const e1 = eclater(v.modele, v.occurrence).modele, siennes = Object.keys(e1.racine.faces), e2 = eclater(e1, mur.id).modele;
      const g = pret(convertirPlanche(grouper(e2, siennes, { nom: "Repris" }).modele, "pl-a"));
      expect(g.commandes).toEqual(attendues);
      expect(g.aVerifier!.noms).toContain("Repris");
      // Rangé dans le mur, puis éclaté dedans : le mur n'est plus celui que l'import a posé.
      const range = deplacerVersContexte(v.modele, [v.occurrence], mur.id).modele, dedans = Object.keys(range.definitions[range.racine.occurrences[mur.id]!.definition]!.contenu.occurrences)[0]!;
      for (const x of [range, eclater(range, dedans, { dans: mur.id }).modele]) {
        const r = pret(convertirPlanche(x, "pl-a"));
        expect(r.commandes).toEqual(attendues);
        expect(r.aVerifier!.noms).toContain("Mur IFC");
      }
      // Déplacé, copié dans un autre dessin ou relu, le mur du fichier garde sa preuve.
      const colle = collerDepuisInstantane(base, m, [mur.id], v3(3, 0, 0)).modele;
      expect(pret(convertirPlanche(lireModelePlanche(JSON.parse(JSON.stringify(colle)))!, "pl-a")).commandes).toHaveLength(attendues.length + 1);
    });

    it("chaque genre de commande écrit ici est déclaré ; un genre inconnu ne partirait pas d'office", () => {
      const source = readFileSync(new URL("./planche-vers-studio.ts", import.meta.url), "utf8");
      const ecrits = new Set([...source.matchAll(/toolId: "(studio\.[\w.]+)"/g)].map((x) => x[1]!));
      expect([...ecrits].sort()).toEqual(Object.keys(GENRES_COMMANDES).sort());
      // Aucune commande construite autrement que par un texte lisible ici.
      expect([...source.matchAll(/toolId:(?! ")/g)]).toEqual([]);
    });
  });

  it("vides de dalle qui se touchent : réunis au volume exact, ou ouvrage au volume exact, jamais une dalle fausse", () => {
    const carre = (x: number, y: number, l: number) => [v3(x, y, 0), v3(x + l, y, 0), v3(x + l, y + l, 0), v3(x, y + l, 0)];
    const avec = (...vides: ReturnType<typeof carre>[]): Modele => {
      const m = oui(poserDalle(modeleVide(), carre(0, 0, 10), [carre(1, 1, 2), carre(6, 6, 2)], { epaisseur: 0.25, usage: null, decalage: 0 }, null)).modele;
      const d = Object.values(m.annotations!.dalles!)[0]!;
      return { ...m, annotations: { ...m.annotations!, dalles: { [d.id]: { ...d, tremies: vides } } } } as Modele;
    };
    const mitoyens = pret(convertirPlanche(avec(carre(1, 1, 2), carre(3, 1, 2)), "pl-a"));
    const dalle = ouvrir(mitoyens).architecture!.find((x) => x.type === "slab") as { holes?: { x: number; y: number }[][] };
    expect(nombre(mitoyens.bilan.repris, "dalles")).toBe(1);
    expect(dalle.holes).toHaveLength(1);
    expect(dalle.holes![0]).toHaveLength(4);
    const bord = pret(convertirPlanche(avec(carre(0, 1, 2), carre(6, 6, 2)), "pl-a"));
    expect((ouvrir(bord).architecture![0] as { contour: unknown[]; holes: unknown[] })).toMatchObject({ holes: [{}] });
    expect((ouvrir(bord).architecture![0] as { contour: unknown[] }).contour).toHaveLength(8);
    const coin = pret(convertirPlanche(avec(carre(1, 1, 2), carre(3, 3, 2)), "pl-a"));
    expect(ouvrir(coin).architecture ?? []).toEqual([]);
    expect(nombre(coin.bilan.converti, "ouvrages-dalles")).toBe(1);
  });

  it("refuse comme vide une Planche qui ne contient que le site", () => {
    const m = poserTerrainSite(modeleVide(), [[[v3(0, 0, 0), v3(5, 0, 0), v3(5, 5, 1)]]], { pas: 5 } as never, "Terrain").modele;
    expect(convertirPlanche(m, "pl-a")).toEqual({ statut: "refuse", motif: "vide" });
  });
});

describe("poteaux et poutres à section ronde, en I ou à contour (X-419)", () => {
  type P2 = readonly [number, number];
  const rond: P2[] = Array.from({ length: 24 }, (_, i) => [0.2 * Math.cos((2 * Math.PI * i) / 24), 0.2 * Math.sin((2 * Math.PI * i) / 24)]);
  const i: P2[] = [[-0.1, 0], [0.1, 0], [0.1, 0.02], [0.01, 0.02], [0.01, 0.28], [0.1, 0.28], [0.1, 0.3], [-0.1, 0.3], [-0.1, 0.28], [-0.01, 0.28], [-0.01, 0.02], [-0.1, 0.02]];
  const equerre: P2[] = [[0, 0], [0.4, 0], [0.4, 0.1], [0.1, 0.1], [0.1, 0.3], [0, 0.3]];
  const rect: P2[] = [[-0.1, 0], [0.1, 0], [0.1, 0.4], [-0.1, 0.4]];
  /** Prisme fermé, contour placé par `pose` au bout 0 puis au bout 1, classé dans la Planche. */
  const prisme = (contour: readonly P2[], pose: (p: P2, bout: 0 | 1) => ReturnType<typeof v3>, classe: string | null, retourne = pose === couche): Modele => {
    const a = contour.map((p) => pose(p, 0)), b = contour.map((p) => pose(p, 1)), n = contour.length;
    // Faces tournées vers l'extérieur, quel que soit le sens où `pose` retourne le contour.
    const faces = [[...a].reverse(), b, ...a.map((_, k) => [a[k]!, a[(k + 1) % n]!, b[(k + 1) % n]!, b[k]!])];
    const g = creerGroupeDepuisFaces(modeleVide(), faces.map((f) => [retourne ? [...f].reverse() : f]), { nom: "Élément", tolerance: 1e-6 });
    return classe ? modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence]!.definition, { classeIfc: { classe } } as never).modele : g.modele;
  };
  const prismeOriente = (contour: readonly P2[], pose: (p: P2, bout: 0 | 1) => ReturnType<typeof v3>) => prisme(contour, pose, "IfcBeam", true);
  const vertical = (p: P2, bout: 0 | 1) => v3(5 + p[0], 7 + p[1], bout ? 3.2 : 0.2);
  /** Axe oblique de (1, 2) à (4, 6), sous-face à 2,5 m ; vue depuis le début, x vers la droite. */
  const couche = (p: P2, bout: 0 | 1) => v3(1 + 3 * bout + 0.8 * p[0], 2 + 4 * bout - 0.6 * p[0], 2.5 + p[1]);
  const element = (m: Modele) => { const r = pret(convertirPlanche(m, "pl-a")); return { bilan: r.bilan, e: ouvrir(r).architecture?.[0] as unknown as Record<string, any> | undefined }; };

  it.each([["rond", rond, 0.4, 0.4], ["en I", i, 0.2, 0.3], ["contour", equerre, 0.4, 0.3]] as const)("%s : poteau et poutre repris, même section et même volume", (_, contour, largeur, hauteur) => {
    const p = element(prisme(contour, vertical, "IfcColumn"));
    expect([nombre(p.bilan.repris, "poteaux"), nombre(p.bilan.repris, "ouvrages")]).toEqual([1, 0]);
    expect(p.e).toMatchObject({ type: "column", width: expect.closeTo(largeur, 8), depth: expect.closeTo(hauteur, 8), height: 3, base: 0.2, section: { type: "contour" } });
    expect(p.e!.section.points).toHaveLength(contour.length);
    const b = element(prisme(contour, couche, "IfcBeam"));
    expect([nombre(b.bilan.repris, "poutres"), nombre(b.bilan.repris, "ouvrages")]).toEqual([1, 0]);
    expect(b.e).toMatchObject({ type: "beam", width: expect.closeTo(largeur, 8), height: expect.closeTo(hauteur, 8), base: expect.closeTo(2.5 + Math.min(...contour.map((q) => q[1])), 8) });
    expect(Math.hypot(b.e!.end.x - b.e!.start.x, b.e!.end.y - b.e!.start.y)).toBeCloseTo(5, 5);
    expect(convertirPlanche(prisme(contour, couche, "IfcBeam"), "pl-a")).toEqual(convertirPlanche(prisme(contour, couche, "IfcBeam"), "pl-a"));
  });
  it.each([["rond", rond], ["en I", i], ["contour", equerre]] as const)("%s : une poutre est reprise quel que soit son axe et sa longueur", (_, contour) => {
    for (let n = 0; n < 60; n++) {
      const t = 0.1 + n * 0.1047, l = [0.3, 3, 8, 25][n % 4]!, [x, y] = [Math.cos(t), Math.sin(t)], o = [n * 1.37 - 20, 11.3 - n * 0.71] as const;
      const m = prismeOriente(contour, (p, bout) => v3(o[0] + x * l * bout + y * p[0], o[1] + y * l * bout - x * p[0], 2.5 + p[1]));
      const r = element(m);
      expect([n, nombre(r.bilan.repris, "poutres"), r.e?.section.points.length]).toEqual([n, 1, contour.length]);
      expect(Math.hypot(r.e!.end.x - r.e!.start.x, r.e!.end.y - r.e!.start.y)).toBeCloseTo(l, 5);
    }
  });
  it("une équerre dissymétrique garde son côté", () => {
    const s = element(prisme(equerre, couche, "IfcBeam")).e!;
    // Le montant de l'équerre (x de 0 à 0,1) est à gauche, vu depuis le début de l'axe.
    const hauts = (s.section.points as { x: number; y: number }[]).filter((q) => q.y > 0.14).map((q) => q.x);
    expect([Math.min(...hauts), Math.max(...hauts)].map((x) => Math.round(x * 1e6) / 1e6)).toEqual(s.end.x > s.start.x ? [-0.2, -0.1] : [0.1, 0.2]);
    // Et Studio la redessine aux mêmes points que la Planche.
    const dessin = studioMesh3d(ouvrir(convertirPlanche(prisme(equerre, couche, "IfcBeam"), "pl-a"))).architecture![0]!.vertices;
    for (const q of equerre) for (const bout of [0, 1] as const) { const x = couche(q, bout); expect(Math.min(...dessin.map((d) => Math.hypot(d.x - x.x, d.y - x.y, d.z - x.z)))).toBeLessThan(2e-6); }
  });
  it("une copie antérieure, où l'élément était un ouvrage, devient un poteau à la mise à jour ; déplacé ou supprimé dans Studio, il y reste tel quel", () => {
    // Même Planche sans classe : la copie d'avant ce lot, à la classe près.
    const avant = ouvrir(convertirPlanche(prisme(equerre, vertical, null), "pl-a")), apres = ouvrir(convertirPlanche(prisme(equerre, vertical, "IfcColumn"), "pl-a"));
    const r = studioMettreAJourDepuisPlanche(avant, apres, avant);
    expect([r.document.subdivisions ?? [], r.document.architecture]).toEqual([[], apres.architecture]);
    const bouge = { ...avant, subdivisions: avant.subdivisions!.map((x) => ({ ...x, sommets: x.sommets.map((q) => ({ ...q, x: q.x + 1 })) })) };
    const garde = studioMettreAJourDepuisPlanche(avant, apres, bouge);
    // Ce qui a été changé dans Studio n'est jamais perdu, ni doublé.
    expect([garde.document.subdivisions, garde.document.architecture ?? []]).toEqual([bouge.subdivisions, []]);
    // Le choix est dit, jamais fait en silence ; choisir la Planche pose son poteau, seul.
    expect([garde.plancheChangee, garde.desaccords.map((d) => [d.genre, d.prendre, d.ids.length])]).toEqual([true, [["objet", false, 1]]]);
    const pris = studioMettreAJourDepuisPlanche(avant, apres, bouge, garde.desaccords[0]!.ids);
    expect([pris.document.subdivisions ?? [], pris.document.architecture, pris.desaccords[0]!.prendre]).toEqual([[], apres.architecture, true]);
    const sans = { ...avant, subdivisions: [] };
    const absent = studioMettreAJourDepuisPlanche(avant, apres, sans);
    expect([absent.document.subdivisions ?? [], absent.document.architecture ?? [], absent.desaccords.map((d) => d.genre)]).toEqual([[], [], ["supprime-studio"]]);
    expect(studioMettreAJourDepuisPlanche(avant, apres, sans, absent.desaccords[0]!.ids).document.architecture).toEqual(apres.architecture);
    // Mise à jour suivante : la copie est déjà le poteau, Studio garde son ouvrage. Rien n'a changé, rien n'est demandé.
    const calme = studioMettreAJourDepuisPlanche(apres, apres, bouge);
    expect([calme.plancheChangee, calme.desaccords, calme.document.subdivisions, calme.document.architecture ?? []]).toEqual([false, [], bouge.subdivisions, []]);
    // La Planche déplace son poteau : les deux choix aboutissent.
    const loin = { ...apres, architecture: apres.architecture!.map((x) => ({ ...x, position: { x: 9, y: 9 } })) } as typeof apres;
    const suite = studioMettreAJourDepuisPlanche(apres, loin, bouge);
    expect([suite.desaccords.map((d) => d.genre), suite.document.subdivisions, suite.document.architecture ?? []]).toEqual([["objet"], bouge.subdivisions, []]);
    const prise = studioMettreAJourDepuisPlanche(apres, loin, bouge, suite.desaccords[0]!.ids).document;
    expect([prise.subdivisions ?? [], prise.architecture]).toEqual([[], loin.architecture]);
  });
  it("changement de famille : calque, niveau, couleur et propriétés suivent ; aucun cas ne fait échouer la mise à jour", () => {
    type D = Record<string, any>;
    const doc = (classe: string | null, niveau: string | null, couleur: boolean, dx = 0): D => {
      let m = prisme(equerre, (p, bout) => v3(5 + dx + p[0], 7 + p[1], bout ? 3.2 : 0.2), classe) as D;
      const occ = Object.keys(m.racine.occurrences)[0]!, change = (x: D) => { m = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [occ]: { ...m.racine.occurrences[occ], ...x } } } }; };
      if (niveau) { m = (ajouterNiveau(m as Modele, { nom: niveau, altitude: 0, hauteur: 3 } as never) as D).modele; change({ niveau: Object.keys(m.annotations.niveaux).at(-1) }); }
      if (couleur) { m = { ...m, annotations: { ...(m.annotations ?? {}), materiaux: { mat: { id: "mat", nom: "Enduit", couleur: "#aabbcc" } } } }; change({ materiau: "mat" }); }
      return ouvrir(convertirPlanche(m as Modele, "pl-a")) as D;
    };
    const nombreObjets = (d: D) => (d.subdivisions?.length ?? 0) + (d.architecture?.length ?? 0);
    for (const couleur of [false, true]) for (const [n1, n2] of [[null, null], ["Rez", "Rez"], [null, "Rez"], ["Rez", null]] as const) for (const [c1, c2] of [[null, "IfcColumn"], ["IfcColumn", null]] as const) {
      const avant = doc(c1, n1, couleur), apres = doc(c2, n2, couleur, 3), famille = avant.subdivisions?.length ? "subdivisions" : "architecture";
      const sans = { ...avant, subdivisions: [], architecture: [], scenes: (avant.scenes ?? []).filter((x: D) => x.type !== "appearance") };
      const change = (x: D): D => (famille === "subdivisions" ? { ...x, sommets: x.sommets.map((q: D) => ({ ...q, x: q.x + 1 })) } : { ...x, height: 4 });
      const bouge = { ...avant, [famille]: avant[famille].map(change) };
      const range = { ...bouge, niveaux: [...(avant.niveaux ?? []), { ...(avant.niveaux?.[0] ?? { cote: 1 }), id: "nv", nom: "Studio" }], [famille]: bouge[famille].map((x: D) => ({ ...x, niveauId: "nv" })) };
      const cas: [string, D][] = [["supprimé", sans], ["supprimé avec son niveau", { ...sans, niveaux: [], layers: [] }], ["changé", bouge], ["rangé à un niveau de Studio", range]];
      if (famille === "architecture") cas.push(["propriété saisie", { ...avant, proprietes: [{ cibleId: avant.architecture[0].id, nom: "Pset.Essai", valeur: "a", source: "saisie" }] }]);
      for (const [nom, cible] of cas) {
        const lire = (ids: readonly string[] = []) => studioMettreAJourDepuisPlanche(avant as never, apres as never, cible as never, ids), garde = lire(), ou = [couleur, n1, n2, c1, nom];
        expect([...ou, garde.desaccords.length, nombreObjets(garde.document)]).toEqual([...ou, 1, nom.startsWith("supprimé") ? 0 : 1]);
        if (nom === "propriété saisie") expect(garde.document.proprietes).toHaveLength(1);
        const pris = lire(garde.desaccords[0]!.ids).document as D;
        expect([...ou, pris.subdivisions ?? [], pris.architecture ?? []]).toEqual([...ou, apres.subdivisions ?? [], apres.architecture ?? []]);
        expect([...ou, (pris.scenes ?? []).filter((x: D) => x.type === "appearance").length]).toEqual([...ou, couleur ? 1 : 0]);
      }
    }
  });
  it("sans classe déclarée, penché ou en pavé sans axe certain : reste un ouvrage", () => {
    const penche = (p: P2, bout: 0 | 1) => v3(5 + p[0] + bout, 7 + p[1], bout ? 3.2 : 0.2);
    for (const m of [prisme(rond, vertical, null), prisme(equerre, vertical, null), prisme(equerre, penche, "IfcColumn"), prisme(rect, couche, "IfcBeam")]) {
      const r = element(m);
      expect([r.e, nombre(r.bilan.repris, "ouvrages")]).toEqual([undefined, 1]);
    }
  });
});
