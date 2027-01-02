import {
  activerVariante, ajouterSegments, baliserOccurrences, composer, creerVariante, definirDonneesOccurrence, eclater, grouper, grouperVide, masquerEntites, modeleVide, modifierAnnotations, placerContours, poserContoursEtude, rotation, suivreVariante, transformer, translation,
  verrouillerOccurrences, versDessin, type Modele, type PolygonesWgs84, type Vec3,
} from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { contoursScenario } from "./studio05-contours-scenarios.js";

const emplacement = { latitude: 46, longitude: 7, nord: 30, nordStatut: "declaree" } as const;
type P = [number, number, number];
function planche(lignes: [P, P][], lieu: unknown = emplacement) {
  const sommets: Record<string, unknown> = {}, aretes: Record<string, unknown> = {};
  const sommet = ([x, y, z]: P) => { const id = `s${x},${y},${z}`; sommets[id] = { id, position: { x, y, z } }; return id; };
  lignes.forEach(([a, b], i) => { aretes[`a${i}`] = { id: `a${i}`, a: sommet(a), b: sommet(b) }; });
  return { racine: { sommets, aretes }, annotations: { reglages: { ...(lieu ? { emplacement: lieu } : {}) } } };
}
const boucle = (points: P[]): [P, P][] => points.map((p, i) => [p, points[(i + 1) % points.length]!]);
const carre = (z = 0, d = 0): P[] => [[d, 0, z], [d + 10, 0, z], [d + 10, 5, z], [d, 5, z]];

it("place un contour fermé d'après l'Emplacement et le nord de la Planche", () => {
  const { repere, contours, trouves } = contoursScenario("00", planche(boucle(carre())));
  expect([repere, trouves]).toEqual([{ etat: "qualifie", nordStatut: "declaree" }, 1]);
  const relus = contours[0]!.points.map(([lon, lat]) => versDessin(emplacement, lon, lat));
  expect(relus.map(({ x, y }) => [Math.round(x) + 0, Math.round(y) + 0]).sort()).toEqual([[0, 0], [0, 5], [10, 0], [10, 5]]);
});

it("d'un volume, garde une fois son contour le plus bas", () => {
  const montants = carre().map(([x, y]): [P, P] => [[x, y, 0], [x, y, 3]]);
  const { contours, trouves } = contoursScenario("00", planche([...boucle(carre(3)), ...montants, ...boucle(carre())]));
  expect(trouves).toBe(1);
  expect(contours[0]!.points).toHaveLength(4);
});

it("écarte un contour ouvert ou ramifié, sans toucher aux autres", () => {
  const ouvert = boucle(carre(0, 20)).slice(1);
  const ramifie: [P, P][] = [...boucle(carre(0, 40)), [[40, 0, 0], [40, -4, 0]]];
  expect(contoursScenario("00", planche([...ouvert, ...ramifie, ...boucle(carre())])).trouves).toBe(1);
  expect(contoursScenario("00", planche(ouvert)).trouves).toBe(0);
});

it("sans position ou sans statut du nord, dit le motif et ne place rien", () => {
  const { nordStatut: _, ...sansStatut } = emplacement;
  for (const [lieu, motif] of [[null, "position_absente"], [{ latitude: 95 }, "position_absente"], [sansStatut, "statut_nord_absent"]] as const) {
    expect(contoursScenario("00", planche(boucle(carre()), lieu))).toEqual({ repere: { etat: "non_evalue", motif }, contours: [], trouves: 1, refus: [] });
  }
  const objets = boucle(carre()).map(([a, b], i) => ({ id: `l${i}`, type: "line", start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] } }));
  expect(contoursScenario("01", { schemaVersion: "studio-document/1", units: "m", frame: "local-2d", objects: objets, annotations: { reglages: { emplacement } } }))
    .toEqual({ repere: { etat: "non_evalue", motif: "position_absente" }, contours: [], trouves: 1, refus: [] });
  expect(contoursScenario("00", null)).toEqual({ repere: { etat: "non_evalue", motif: "position_absente" }, contours: [], trouves: 0, refus: [] });
});

describe("contours placés dans un groupe de la Planche", () => {
  const vec = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });
  const rectangle = (o: number, s: number, e: number, n: number): [number, number][] => [[o, s], [e, s], [e, n], [o, n], [o, s]];
  // Position fictive, au large ; les deux premières variantes partagent un côté, la troisième a un vide.
  const LIEU = { latitude: 30.0005, longitude: -27.9995, nord: 20, nordStatut: "declaree" } as const;
  const ETUDE: PolygonesWgs84 = [[rectangle(-28, 30, -27.998, 30.002)]];
  const VARIANTES: { nom: string; contours: PolygonesWgs84 }[] = [
    { nom: "Compacte", contours: [[rectangle(-27.9998, 30.0002, -27.9995, 30.0005)]] },
    { nom: "En L", contours: [[[[-27.9995, 30.0002], [-27.9992, 30.0002], [-27.9992, 30.0004], [-27.9993, 30.0004], [-27.9993, 30.0006], [-27.9995, 30.0006], [-27.9995, 30.0002]]]] },
    { nom: "Avec cour", contours: [[rectangle(-27.9998, 30.0008, -27.9992, 30.0012), rectangle(-27.9996, 30.0009, -27.9994, 30.0011)]] },
  ];
  /** L'insertion de l'application : contours placés par le serveur, puis posés dans un groupe verrouillé et enregistrés. */
  const inserer = () => {
    const base = situe(modeleVide());
    const places = placerContours(base, ETUDE, VARIANTES);
    if (places.etat !== "lue") throw new Error(places.motif);
    expect(places.placement).toBe("cale");
    const aPoser = places.variantes.flatMap((v) => (v.etat === "lue" ? [{ nom: v.nom!, contours: v.polygones.flat() }] : []));
    return poserContoursEtude(base, aPoser, "Étude, révision 3", { etude: "7", revision: 3, placement: "cale", insereLe: "2026-12-25T20:00:00.000Z" })!;
  };
  const enregistre = (m: Modele): unknown => JSON.parse(JSON.stringify(m));
  const lire = (m: Modele) => contoursScenario("00", enregistre(m));
  /** Boucle fermée dans un nouveau groupe. */
  const groupe = (m: Modele, nom: string, d: number, dans?: string, z = 0, cote = 10) => {
    const g = grouperVide(m, { nom, ...(dans ? { dans } : {}) }), coins = [vec(d, 0, z), vec(d + cote, 0, z), vec(d + cote, 5, z), vec(d, 5, z)];
    return { modele: ajouterSegments(g.modele, coins.map((p, i) => [p, coins[(i + 1) % 4]!] as const), { dans: g.occurrence, sansFaces: true }).modele, occurrence: g.occurrence };
  };
  const situe = (m: Modele) => modifierAnnotations(m, (a) => void Object.assign(a, { reglages: { ...a.reglages, emplacement: LIEU } })).modele;
  const xDe = (l: ReturnType<typeof lire>) => l.contours.map(({ points }) => Math.round(Math.min(...points.map(([lon, lat]) => versDessin(LIEU, lon, lat).x))) + 0);

  it("aller et retour : les contours insérés par l'étude reviennent au même lieu, sans être déverrouillés", () => {
    const { modele, occurrence } = inserer();
    expect(modele.racine.occurrences[occurrence]!.verrouille).toBe(true);
    const { contours, trouves, refus } = lire(modele);
    expect([trouves, refus]).toEqual([4, []]);
    for (const { nom, contours: polygones } of VARIANTES) for (const anneau of polygones.flat()) {
      const attendu = anneau.slice(0, -1);
      const lu = contours.find((c) => c.groupe === nom && c.points.length === attendu.length && attendu.every(([lon, lat]) => c.points.some(([x, y]) => Math.abs(x - lon) < 1e-8 && Math.abs(y - lat) < 1e-8)));
      expect(lu, nom).toBeDefined();
    }
    // Les plus grands d'abord : un meuble ne passe pas avant une variante.
    expect(contours[0]!.groupe).toBe("Avec cour");
  });

  it("refuse des contours insérés sans calage, même si la Planche se situe ensuite", () => {
    const centre = placerContours(modeleVide(), ETUDE, VARIANTES);
    if (centre.etat !== "lue") throw new Error(centre.motif);
    expect(centre.placement).toBe("centre");
    const v = centre.variantes.flatMap((x) => (x.etat === "lue" ? [{ nom: x.nom!, contours: x.polygones.flat() }] : []));
    const pose = poserContoursEtude(modeleVide(), v, "Étude, révision 3", { etude: "7", revision: 3, placement: "centre", insereLe: "2026-12-25T20:00:00.000Z" })!;
    expect(lire(situe(pose.modele))).toMatchObject({ trouves: 0, contours: [], refus: [{ motif: "sans_calage", nombre: 1, exemples: ["Étude, révision 3"] }] });
  });

  /** Déverrouille et éclate le groupe de l'étude, puis, si demandé, chaque variante : il ne reste alors que des traits. */
  const eclaterEtude = (m: Modele, occurrence: string, tout: boolean) => {
    let r = eclater(verrouillerOccurrences(m, [occurrence], false).modele, occurrence).modele;
    if (tout) for (const id of Object.keys(r.racine.occurrences)) r = eclater(r, id).modele;
    return r;
  };

  it("refuse encore des contours sans calage une fois leur groupe éclaté, puis regroupé", () => {
    const centre = placerContours(modeleVide(), ETUDE, VARIANTES);
    if (centre.etat !== "lue") throw new Error(centre.motif);
    const v = centre.variantes.flatMap((x) => (x.etat === "lue" ? [{ nom: x.nom!, contours: x.polygones.flat() }] : []));
    const pose = poserContoursEtude(modeleVide(), v, "Étude", { etude: "7", revision: 3, placement: "centre", insereLe: "2026-12-25T20:00:00.000Z" })!;
    const un = eclaterEtude(pose.modele, pose.occurrence, false), tout = eclaterEtude(pose.modele, pose.occurrence, true);
    expect(lire(situe(un))).toMatchObject({ trouves: 0, contours: [], refus: [{ motif: "sans_calage", nombre: 3 }] });
    expect(lire(situe(tout))).toMatchObject({ trouves: 0, contours: [], refus: [{ motif: "sans_calage" }] });
    const regroupe = grouper(tout, Object.keys(tout.racine.aretes), { nom: "Regroupé" }).modele;
    expect(lire(situe(regroupe))).toMatchObject({ trouves: 0, contours: [], refus: [{ motif: "sans_calage", exemples: ["Regroupé"] }] });
  });

  it("relit des contours calés une fois leur groupe éclaté, mais pas un terrain éclaté", () => {
    const { modele, occurrence } = inserer();
    expect(lire(eclaterEtude(modele, occurrence, false))).toMatchObject({ trouves: 4, refus: [] });
    const site = groupe(situe(modeleVide()), "Terrain", 0), dedans = groupe(site.modele, "Courbe", 20, site.occurrence);
    const marque = definirDonneesOccurrence(dedans.modele, site.occurrence, { "contexte-site": { source: "essai" } }).modele;
    expect(lire(eclater(marque, site.occurrence).modele).refus).toEqual([{ motif: "site", nombre: 1, exemples: ["Courbe"] }]);
  });

  it("dit que deux contours qui se touchent en un seul point ne sont pas proposés", () => {
    const base = situe(modeleVide());
    const places = placerContours(base, ETUDE, [{ nom: "Pointe", contours: [[rectangle(-27.9998, 30.0002, -27.9995, 30.0005)], [rectangle(-27.9995, 30.0005, -27.9992, 30.0008)]] }, VARIANTES[0]!]);
    if (places.etat !== "lue") throw new Error(places.motif);
    const aPoser = places.variantes.flatMap((v) => (v.etat === "lue" ? [{ nom: v.nom!, contours: v.polygones.flat() }] : []));
    const pose = poserContoursEtude(base, aPoser, "Étude", { etude: "7", revision: 3, placement: "cale", insereLe: "2026-12-25T20:00:00.000Z" })!;
    expect(lire(pose.modele)).toMatchObject({ trouves: 1, contours: [{ groupe: "Compacte" }], refus: [{ motif: "point_commun", nombre: 2, exemples: ["Pointe"] }] });
    // Même règle pour un document de Dessin et modélisation ; un simple bout libre, lui, ne dit rien.
    const lignes = [...boucle(carre()), ...boucle(carre().map(([x, y, z]): P => [x + 10, y + 5, z]))];
    const dessin = (l: [P, P][]) => ({ schemaVersion: "studio-document/1", units: "m", frame: "local-2d", objects: l.map(([a, b], i) => ({ id: `l${i}`, type: "line", start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] } })) });
    expect(contoursScenario("01", dessin(lignes))).toMatchObject({ trouves: 0, refus: [{ motif: "point_commun", nombre: 2 }] });
    expect(contoursScenario("01", dessin(lignes.slice(1)))).toMatchObject({ trouves: 0, refus: [] });
  });

  it("suit un groupe déplacé et tourné, et le groupe qui le contient", () => {
    const a = groupe(situe(modeleVide()), "Dehors", 0), b = groupe(a.modele, "Dedans", 20, a.occurrence);
    const M = composer(translation(vec(100, 0)), rotation(vec(0, 0), vec(0, 0, 1), Math.PI / 2));
    const { contours } = lire(transformer(b.modele, [a.occurrence], M).modele);
    const lus = contours.map((c) => c.points.map(([lon, lat]) => { const p = versDessin(LIEU, lon, lat); return [Math.round(p.x) + 0, Math.round(p.y) + 0]; }).sort());
    expect(contours.map((c) => c.groupe)).toEqual(["Dehors", "Dedans"]);
    expect(lus).toEqual([[[95, 0], [95, 10], [100, 0], [100, 10]], [[95, 20], [95, 30], [100, 20], [100, 30]]].map((l) => l.sort()));
  });

  it("refuse un groupe masqué ou sur un calque caché, avec son motif, contenu compris", () => {
    let m = situe(modeleVide());
    const vu = groupe(m, "Visible", 0), masque = groupe(vu.modele, "Masqué", 20), dedans = groupe(masque.modele, "Dedans", 40, masque.occurrence), cache = groupe(dedans.modele, "Caché", 60);
    m = masquerEntites(cache.modele, [masque.occurrence]).modele;
    m = modifierAnnotations(m, (a) => void (a.balises["b1"] = { id: "b1", nom: "Études", couleur: "#808080", visible: false })).modele;
    m = baliserOccurrences(m, [cache.occurrence], "b1").modele;
    const l = lire(m);
    expect([l.trouves, xDe(l)]).toEqual([1, [0]]);
    expect(l.refus).toEqual([{ motif: "masque", nombre: 2, exemples: ["Masqué", "Dedans"] }, { motif: "calque_cache", nombre: 1, exemples: ["Caché"] }]);
    // Remontré, il se lit.
    expect(lire(masquerEntites(m, [masque.occurrence], {}, false).modele).trouves).toBe(3);
  });

  it("un contour masqué n'efface pas le même contour visible", () => {
    const a = groupe(situe(modeleVide()), "Masqué", 0), b = groupe(a.modele, "Visible", 0);
    const l = lire(masquerEntites(b.modele, [a.occurrence]).modele);
    expect([l.contours.map((c) => c.groupe), l.refus]).toEqual([["Visible"], []]);
  });

  it("ne lit ni terrain ni voisinage du site, et le dit", () => {
    const a = groupe(situe(modeleVide()), "Voisin", 0), b = groupe(a.modele, "Projet", 20);
    const l = lire(definirDonneesOccurrence(b.modele, a.occurrence, { "contexte-site": { source: "essai" } }).modele);
    expect([l.contours.map((c) => c.groupe), l.refus]).toEqual([["Projet"], [{ motif: "site", nombre: 1, exemples: ["Voisin"] }]]);
  });

  it("ne lit pas un objet du site que seules les données du projet désignent", () => {
    const noms = ["Contexte", "Gabarit", "Servitude", "Projet"];
    let m = situe(modeleVide());
    const ids = noms.map((nom, i) => { const g = groupe(m, nom, 20 * i); m = g.modele; return g.occurrence; });
    m = modifierAnnotations(m, (a) => void Object.assign(a.reglages!, {
      donneesExtensions: { "contexte-analyses": { "contexte.objet": ids[0] }, "gabarits-servitudes": { "gabarit.objet": ids[1], "servitudes.zones": { z1: { objet: ids[2] } } } },
    })).modele;
    const l = lire(m);
    expect([l.contours.map((c) => c.groupe), l.refus]).toEqual([["Projet"], [{ motif: "site", nombre: 3, exemples: ["Contexte", "Gabarit", "Servitude"] }]]);
  });

  it("ne lit que la base et la variante active de la Planche, comme à l'écran", () => {
    const reussi = (r: ReturnType<typeof creerVariante>) => { if (!r.ok) throw new Error(r.erreur); return r; };
    const dessiner = (m: Modele, nom: string, d: number) => {
      const v = reussi(creerVariante(m, nom)), active = reussi(activerVariante(v.modele, v.id)).modele, g = groupe(active, `Groupe ${nom}`, d);
      // Un groupe, puis des traits posés à la racine.
      const libres = ajouterSegments(suivreVariante(active, g.modele), boucle(carre(0, d + 100)).map(([a, b]) => [vec(...a), vec(...b)] as const), { sansFaces: true }).modele;
      return { id: v.id, modele: suivreVariante(g.modele, libres) };
    };
    const base = groupe(situe(modeleVide()), "Base", 0);
    const a = dessiner(base.modele, "A", 20), b = dessiner(reussi(activerVariante(a.modele, null)).modele, "B", 40);
    const vu = (id: string | null) => { const l = lire(reussi(activerVariante(b.modele, id)).modele); return [xDe(l).sort((x, y) => x - y), l.refus]; };
    expect(vu(a.id)).toEqual([[0, 20, 120], [{ motif: "autre_variante", nombre: 2, exemples: ["Groupe B"] }]]);
    expect(vu(b.id)).toEqual([[0, 40, 140], [{ motif: "autre_variante", nombre: 2, exemples: ["Groupe A"] }]]);
    expect(vu(null)).toEqual([[0], [{ motif: "autre_variante", nombre: 4, exemples: ["Groupe A", "Groupe B"] }]]);
    // Un objet de la base que la variante active masque est masqué, pas d'une autre variante.
    const sansBase = modifierAnnotations(reussi(activerVariante(a.modele, a.id)).modele, (n) => void (n.variantes![a.id] = { ...n.variantes![a.id]!, masques: [base.occurrence] })).modele;
    expect(lire(sansBase).refus).toEqual([{ motif: "masque", nombre: 1, exemples: ["Base"] }]);
  });

  it("une copie illisible n'empêche pas de lire les autres, et le dit", () => {
    const a = groupe(situe(modeleVide()), "Abîmé", 0), b = groupe(a.modele, "Sain", 20);
    const document = enregistre(b.modele) as { racine: { occurrences: Record<string, Record<string, unknown>> } };
    document.racine.occurrences[a.occurrence]!["transformation"] = [1, 0, 0];
    document.racine.occurrences["perdue"] = { id: "perdue", definition: "absente", transformation: translation(vec(0, 0)) };
    const l = contoursScenario("00", document);
    expect([l.contours.map((c) => c.groupe), l.refus]).toEqual([["Sain"], [{ motif: "illisible", nombre: 2, exemples: ["Abîmé"] }]]);
  });

  it("garde les contours de la racine en tête, et s'arrête sur des copies de copies", () => {
    const dehors = groupe(situe(ajouterSegments(modeleVide(), boucle(carre(0, -30)).map(([a, b]) => [vec(...a), vec(...b)] as const), { sansFaces: true }).modele), "Grand", 0, undefined, 0, 40);
    expect(xDe(lire(dehors.modele))).toEqual([-30, 0]);
    // Dix copies à chacun des dix niveaux : dix milliards de contours.
    const occurrences = (definition: string) => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`o${i}`, { id: `o${i}`, definition, transformation: translation(vec(i, 0)) }]));
    const document = enregistre(dehors.modele) as { racine: Record<string, unknown>; definitions: Record<string, unknown> };
    document.racine["occurrences"] = occurrences("n0");
    for (let i = 0; i < 10; i++) document.definitions[`n${i}`] = { id: `n${i}`, nom: `Niveau ${i}`, contenu: { ...(i === 9 ? planche(boucle(carre())).racine : { sommets: {}, aretes: {} }), occurrences: i < 9 ? occurrences(`n${i + 1}`) : {} } };
    const l = contoursScenario("00", document);
    expect(l.refus.map((r) => r.motif)).toEqual(["trop_de_traits"]);
    expect(l.trouves).toBeGreaterThan(1);
  });
});
