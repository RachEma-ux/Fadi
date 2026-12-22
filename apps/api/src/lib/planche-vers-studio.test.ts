/** Import de la Planche dans Studio (IP-1b) : conversion pure, bilan prouvé, aucune position, aucune perte muette. */
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, type StudioDocument } from "@parcours/atelier-model";
import {
  ajouterNiveau, ajouterRectangle, ajouterScenes, ajouterSegments, creerGroupeDepuisFaces, creerLocal, definirDonneesOccurrence, grouper, grouperVide, modeleVide, poserBaie, poserContexteSite,
  poserDalle, poserMurs, poserTerrainSite, tracerLimite, v3, depuisDessin, type Id, type Modele,
} from "@parcours/sandbox-planche-model";
import { CODES_OBJETS, convertirPlanche, type ConversionPlanche } from "./planche-vers-studio.js";

type Ok<T> = Extract<T, { ok: true }>;
const oui = <T extends { ok: boolean }>(r: T): Ok<T> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Ok<T>; };
const pret = (r: ConversionPlanche) => { if (r.statut !== "pret") throw new Error(r.motif); return r; };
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

  it("local fermé : contour et nom sur un calque masqué ; scène reprise ; surface libre comptée", () => {
    const a = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const avec = oui(creerLocal(a, Object.keys(a.racine.faces)[0]!, { numero: "01", nom: "Séjour" } as never)).modele;
    const b = ajouterRectangle(avec, v3(10, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const m = ajouterScenes(b, [{ nom: "Entrée", position: v3(5, -5, 2), cible: v3(2, 1, 1), champDeVision: 40, projection: "perspective" }]).modele;
    const r = pret(convertirPlanche(m, "pl-a")), doc = ouvrir(r);
    expect([nombre(r.bilan.converti, "locaux"), nombre(r.bilan.repris, "scenes"), nombre(r.bilan.absent, "surfaces-libres")]).toEqual([1, 1, 1]);
    expect(doc.objects.map((o) => o.type)).toEqual(["polyline"]);
    expect(doc.annotations).toMatchObject([{ type: "text", content: "01 Séjour" }]);
    expect(doc.layers?.filter((l) => l.name.startsWith("Locaux")).map((l) => l.visible)).toEqual([false]);
    expect(doc.scenes).toHaveLength(1);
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
    const base = maison(), propre = pret(convertirPlanche(base, "pl-a"));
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
    // Hors du banc, la copie est celle de la même Planche sans site.
    expect(r.commandes.length).toBe(propre.commandes.length + 1);
    const compter = (codes: readonly string[], l: readonly { code: string; nombre: number }[]) => codes.reduce((t, c) => t + nombre(l, c), 0);
    const total = compter(CODES_OBJETS.repris, r.bilan.repris) + compter(CODES_OBJETS.converti, r.bilan.converti) + compter(CODES_OBJETS.absent, r.bilan.absent);
    // Quatre objets de la maison, le groupe « Extérieurs », les axes, et les quatre objets du site.
    expect(total).toBe(Object.keys(base.racine.occurrences).length + 2 + 4);
  });

  it("ne laisse passer que les données connues : contexte OSM, classe de site et clé inventée restent dans la Planche", () => {
    const base = maison(), propre = pret(convertirPlanche(base, "pl-a"));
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

  it("vides de dalle qui se touchent : réunis au volume exact, ou dalle en forme avec son motif, jamais une dalle fausse", () => {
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
    expect(nombre(coin.bilan.converti, "formes-dalles")).toBe(1);
  });

  it("refuse comme vide une Planche qui ne contient que le site", () => {
    const m = poserTerrainSite(modeleVide(), [[[v3(0, 0, 0), v3(5, 0, 0), v3(5, 5, 1)]]], { pas: 5 } as never, "Terrain").modele;
    expect(convertirPlanche(m, "pl-a")).toEqual({ statut: "refuse", motif: "vide" });
  });
});
