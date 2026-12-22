import { lireVisibilite } from "./visibilite.js";
import { describe, expect, it, vi } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { placerContexte, type DemandePlacement } from "./contexte-3d.js";
import type { Executeur } from "./terrain/services.js";

const profil = vi.hoisted(() => vi.fn());
vi.mock("./terrain/services.js", () => ({ profilTerrain: profil, ServiceRefuse: class extends Error {} }));

const bruts = { consultation: "autorise", stockage: "autorise", calcul: "autorise", commercial: "autorise", tuiles: "autorise" };
const droits = lireDroits(bruts);
const archive = "a".repeat(64);
const mesure = { empreinte: "d".repeat(64), qualification: { etat: "qualifiee" }, droits: bruts };
const preuve = { fiche_mesure: { version: mesure }, empreinte_mesure: mesure.empreinte,
  pieces: { version: { empreinte: archive, droits: bruts } }, fichier: "donnees/test.geojson", archive,
  attribution: "Témoin", licence: "Test", droits, droits_releve: bruts, droits_mesure: droits };
const terrain = { versionId: "mnt", empreinte: "b".repeat(64) };
const geo = (lon: number, lat: number) => ({ repere: "geographic" as const, lon, lat });
function demande(): DemandePlacement {
  return {
    objet: { source: "temoin", code: "001", theme: "bati", ancre: geo(0.001, 0), versionId: "v", empreinte: archive, fiche: "c".repeat(64) },
    terrain: { ...terrain, finProfil: geo(0, 0), pas: 10 },
    repere: { origine: geo(0, 0), nord: 90, zero: 0, systemeVertical: "test", axes: "lon-lat", unite: "m",
      releve: { chemin: "references/controle.json", empreinte: "d".repeat(64),
        fiche: { chemin: "mesures.json", empreinte: "e".repeat(64) } },
      emprise: { sudOuest: geo(-1, -1), nordEst: geo(1, 1) }, toleranceM: 0.001, controles: [
        { point: geo(0, 0), cible: { repere: "local", x: 0, y: 0 }, reference: "témoin A" },
        { point: geo(0.001, 0), cible: { repere: "local", x: 0, y: -111.319491 }, reference: "témoin B" },
      ] },
  };
}
function banc() {
  const query = vi.fn().mockResolvedValue({ rows: [preuve] });
  const reponse = { recu: { ...terrain, droits },
    sources: [{ versionId: terrain.versionId, referenceVerticale: { statut: "declaree", code: "test" } }],
    profil: { points: [{ chainage: 0, altitude: 0 as number | null, source: terrain.versionId, interpolee: false }] } };
  profil.mockReset().mockResolvedValue(reponse);
  const d = demande();
  return { d, query, reponse, lire: () => placerContexte({ query } as unknown as Executeur, null, d) };
}

describe("G10 · ancre de contexte sur repère contrôlé", () => {
  it.each(["bati", "routes", "vegetation", "modeles-importes"] as const)("place %s au nord vrai, zéro intact", async theme => {
    const { d, lire, query } = banc();
    d.objet.theme = theme;
    const r = await lire();
    expect(r.valeur?.x).toBeCloseTo(0);
    expect(r.valeur?.y).toBeCloseTo(-111.319491);
    expect(r.valeur).toMatchObject({ repere: "local", z: 0, altitude: 0 });
    expect(profil.mock.calls[0]?.slice(2)).toEqual([[[0.001, 0], [0, 0]], 10, "MNT", terrain]);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it("soustrait le zéro déclaré sans corriger la hauteur", async () => {
    const { d, lire } = banc();
    d.repere.zero = 15;
    expect((await lire()).valeur?.z).toBe(-15);
  });
  it("refuse hors emprise, contrôle dupliqué, résidu excessif et zéro absent avant lecture", async () => {
    for (const modifier of [
      (d: DemandePlacement) => { d.objet.ancre = geo(2, 0); },
      (d: DemandePlacement) => { d.repere.controles = Array(2).fill(d.repere.controles[0]); },
      (d: DemandePlacement) => { d.repere.nord = 0; },
      (d: DemandePlacement) => { d.repere.zero = null; },
    ]) {
      const { d, lire, query } = banc();
      modifier(d);
      expect((await lire()).valeur).toBeNull();
      expect(query).not.toHaveBeenCalled();
    }
  });
  it("bloque fiche divergente, ambiguïté, droit inconnu et retrait en cours", async () => {
    for (const rows of [[], [preuve, preuve], [{ ...preuve, droits: {} }], [{ ...preuve, pieces: { version: { empreinte: "autre", droits: bruts } } }]]) {
      const { lire, query } = banc();
      query.mockResolvedValue({ rows });
      expect((await lire()).valeur).toBeNull();
      expect(profil).not.toHaveBeenCalled();
    }
    const { lire, query } = banc();
    query.mockResolvedValueOnce({ rows: [preuve] }).mockResolvedValueOnce({ rows: [] });
    expect((await lire()).valeur).toBeNull();
  });
  it("ne remplace pas une lacune à l’ancre par le point suivant", async () => {
    const { lire, reponse } = banc();
    const p = reponse.profil.points[0]!;
    reponse.profil.points.push({ ...p, chainage: 10, altitude: 20 });
    p.altitude = null;
    expect((await lire()).valeur).toBeNull();
  });
  it("refuse un autre dérivé, une autre verticale et un reçu sans droit de calcul", async () => {
    const { lire, reponse } = banc();
    reponse.recu.empreinte = archive;
    expect((await lire()).valeur).toBeNull();
    reponse.recu.empreinte = terrain.empreinte;
    reponse.sources[0]!.referenceVerticale.code = "autre";
    expect((await lire()).valeur).toBeNull();
    reponse.sources[0]!.referenceVerticale.code = "test";
    reponse.recu.droits = lireDroits({ ...droits, calcul: "inconnu" });
    expect((await lire()).valeur).toBeNull();
  });
});

it.each([null, undefined])("bloque la demande absente %s", async entree => {
  const query = vi.fn();
  expect(await placerContexte({ query } as unknown as Executeur, null, entree))
    .toMatchObject({ etat: "blocage qualifié", valeur: null, motif: "Demande de placement absente." });
  expect(query).not.toHaveBeenCalled();
});

it("épingle les deux lectures, la position et le reçu avant tout await", async () => {
  const { d, query, lire, reponse } = banc();
  d.repere.zero = 1;
  reponse.profil.points[0]!.altitude = 3;
  query.mockImplementationOnce(async () => {
    Object.assign(d.objet.ancre, { lon: 0.002 });
    d.terrain.empreinte = archive;
    d.repere.controles[0]!.cible.x = 100;
    return { rows: [preuve] };
  }).mockImplementationOnce(async () => {
    d.repere.zero = null;
    return { rows: [preuve] };
  });
  const r = await lire();
  expect(r).toMatchObject({ objet: { ancre: geo(0.001, 0) }, terrain, valeur: { repere: "local", z: 2 }, repere: { zero: 1 } });
  expect(r.valeur?.y).toBeCloseTo(-111.319491);
  expect(profil.mock.calls[0]![2][0]).toEqual([0.001, 0]);
  expect(query.mock.calls[1]![1]).toEqual(query.mock.calls[0]![1]);
  if (r.etat === "évalué") expect(Object.isFrozen(r.repere.controles[0]!.cible)).toBe(true);
});

it("refuse une fiche provisoire ou illisible même pour une version publiée", async () => {
  for (const qualification of [{ etat: "provisoire", motif: "Validation en cours", decision: "D-GD-54" }, "qualifiee"]) {
    const { lire, query } = banc();
    query.mockResolvedValue({ rows: [{ ...preuve, pieces: { version: { empreinte: archive, droits: bruts, qualification } } }] });
    expect((await lire()).valeur).toBeNull();
    expect(profil).not.toHaveBeenCalled();
  }
});

it("refuse des tags inversés ou des cibles sans relevé indépendant", async () => {
  for (const changer of [
    (d: DemandePlacement) => Object.assign(d.objet.ancre, { repere: "local" }),
    (d: DemandePlacement) => Object.assign(d.repere.controles[0]!.cible, { repere: "geographic" }),
    (d: DemandePlacement) => Object.assign(d.repere, { releve: undefined }),
    (d: DemandePlacement) => Object.assign(d.repere.controles[1]!, { reference: "témoin A" }),
  ]) {
    const { d, lire, query } = banc();
    changer(d);
    expect((await lire()).valeur).toBeNull();
    expect(query).not.toHaveBeenCalled();
  }
});

it("G10-d · accepte les droits publiés complétés par inconnu hors des usages nécessaires", async () => {
  expect(droits.export).toBe("inconnu");
  const { lire, query } = banc();
  expect((await lire()).valeur?.z).toBe(0);
  query.mockResolvedValue({ rows: [{ ...preuve, droits: { ...droits, export: "refuse" } }] });
  expect((await lire()).valeur?.z).toBe(0);
});

it.each(["consultation", "stockage", "calcul", "commercial"])("G10-d · exige %s dans chacune des cinq preuves", async usage => {
  const incomplet = { ...bruts, [usage]: "inconnu" };
  for (const manque of [
    { pieces: { version: { empreinte: archive, droits: incomplet } } },
    { fiche_mesure: { version: { ...mesure, droits: incomplet } } },
    { droits: incomplet }, { droits_releve: incomplet }, { droits_mesure: incomplet },
  ]) {
    const { lire, query } = banc();
    query.mockResolvedValue({ rows: [{ ...preuve, ...manque }] });
    expect((await lire()).valeur).toBeNull();
    expect(profil).not.toHaveBeenCalled();
  }
});

it("G10-e · refuse le réarchivage provisoire avant ou pendant la lecture MNT, à données constantes", async () => {
  const qualification = { etat: "provisoire", motif: "Validation en cours", decision: "D-GD-54" };
  for (const pendant of [false, true]) {
    const { lire, query } = banc();
    if (pendant) query.mockResolvedValueOnce({ rows: [preuve] });
    query.mockResolvedValue({ rows: [{ ...preuve, fiche_mesure: { version: { ...mesure, qualification } } }] });
    expect(await lire()).toMatchObject({ valeur: null, motif: expect.stringContaining("fiche officielle du relevé") });
    expect(profil).toHaveBeenCalledTimes(pendant ? 1 : 0);
  }
});

it("G10-e · refuse une fiche de mesure illisible ou celle d’une autre édition", async () => {
  for (const version of [{ ...mesure, qualification: "qualifiee" }, { ...mesure, empreinte: archive }]) {
    const { lire, query } = banc();
    query.mockResolvedValue({ rows: [{ ...preuve, fiche_mesure: { version } }] });
    expect((await lire()).valeur).toBeNull();
    expect(profil).not.toHaveBeenCalled();
  }
});

it("G10-f · exige le chemin et l’empreinte de la fiche du relevé avant toute lecture", async () => {
  for (const fiche of [undefined, { chemin: "mesures.json" }, { chemin: "provisoires/mesures.json", empreinte: archive }]) {
    const { d, query, lire } = banc();
    Object.assign(d.repere.releve, { fiche });
    expect(await lire()).toMatchObject({ valeur: null, motif: expect.stringContaining("fiche officielle du relevé") });
    expect(query).not.toHaveBeenCalled();
  }
});

it("G10-f · conserve la même archive du relevé pendant la lecture du terrain", async () => {
  const { d, query, lire } = banc();
  const resultat = lire();
  d.repere.releve.fiche = { chemin: "mesures-ancienne.json", empreinte: archive };
  expect((await resultat).valeur?.z).toBe(0);
  expect(query).toHaveBeenCalledTimes(2);
  for (const appel of query.mock.calls) expect(appel[1].slice(-2)).toEqual(["mesures.json", "e".repeat(64)]);
});

describe("G14 · placement réel et lectures concurrentes simulées", () => {
  function scene(cas: string, contact?: { zero: number; altitude: number; ecartSommet?: number }) {
    const { d, reponse } = banc();
    const { releve, controles, ...repere } = d.repere;
    const ancre = geo(0, 0);
    const verticale = cas.startsWith("verticale");
    const horizontal = cas === "horizontal";
    const descente = cas === "descente";
    const pic = cas === "pic" || cas === "suspendu" || cas === "plein";
    const x = descente ? 2 : 1;
    const local = (x: number, y: number) => ({ repere: "local", x, y });
    const volumes = cas === "pic" || (!pic && !descente) ? [] : [{
      id: "sommet", bas: descente ? 5.15 : cas === "plein" ? 0 : 10.5, haut: descente ? 5.25 : 11,
      contour: [local(x - 0.05, -0.05), local(x + 0.05, -0.05), local(x + 0.05, 0.05), local(x - 0.05, 0.05)],
    }];
    if (cas === "verticale avant" || cas === "verticale après") {
      const avant = cas === "verticale avant";
      volumes.push({ id: "prisme", bas: avant ? 5.5 : 2, haut: avant ? 6 : 4,
        contour: [local(-1, -1), local(1, -1), local(1, 1), local(-1, 1)] });
    }
    // Cotes locales saisies au dixième, indépendantes de la soustraction du MNT.
    const sol = contact?.ecartSommet !== undefined;
    if (contact && contact.ecartSommet !== undefined) {
      volumes.push({ id: "sol", bas: 100 - contact.zero, haut: (1052 - 10 * contact.zero) / 10 + contact.ecartSommet,
        contour: [local(1.95, -0.05), local(2.05, -0.05), local(2.05, 0.05), local(1.95, 0.05)] });
    }
    const dossier = { ...releve, controles: controles.map(c => ({ ...c, cible: local(-c.cible.y, c.cible.x) })),
      version: "M1", etatTerrain: archive,
      fichierTerrain: { chemin: "donnees/mnt.tif", empreinte: archive },
      visibilite: { objet: { ...d.objet, ancre }, terrain: { ...terrain, pas: 1, finProfil: geo(0.00018, 0) },
        repere: { ...repere, nord: 0, zero: contact?.zero ?? 100 }, hauteurObservateurM: 1.6,
        cible: verticale ? { ...local(0, 0), z: cas === "verticale haut" ? 10 : cas === "verticale sol" ? 5 : 2.6 }
          : contact ? { ...local(horizontal ? 3 : 4, 0), z: sol ? (1038 - 10 * contact.zero) / 10 : (horizontal ? 106.6 : 103.6) - contact.zero }
          : { ...local(descente ? 5 : 3, 0), z: descente ? 2.6 : 6.6 }, porteeM: 10, volumes,
        couverture: { centre: ancre, rayonM: 15, exhaustive: true, sansLacune: true, reliefInclus: true, reference: "test" } } };
    let profils = 0, objets = 0;
    let inventaires = [dossier];
    profil.mockImplementation(() => {
      if (++profils === 2) {
        if (cas === "retrait P2") inventaires = [];
        if (cas === "doublon P2") inventaires.push(dossier);
      }
      return { ...reponse, lonLat: Array.from({ length: 21 }, (_, i) => [i / 111319.49079327358, 0]),
        profil: { points: Array.from({ length: 21 }, (_, chainage) => ({
          chainage, altitude: (contact || descente) && chainage > 0
            ? (chainage === (horizontal ? 1 : 2) ? contact?.altitude ?? 105.2 : 100)
            : pic && chainage === 1 ? 111 : 105,
          source: terrain.versionId, interpolee: false,
      })) } };
    });
    const objet = { ...preuve, edition_mesure: cas === "divergence" ? "M2" : "M1" };
    const query = async (sql: string) => {
      if (sql.includes("SELECT r.chemin")) return { rows: inventaires.map(i => ({ ...i, preuves: [objet] })) };
      if (++objets === 4 && cas === "remplacement O4") inventaires = [];
      return { rows: [objet] };
    };
    return lireVisibilite({ query } as unknown as Executeur, null, { lon: 0, lat: 0, versionId: terrain.versionId });
  }
  it.each(["retrait P2", "doublon P2", "remplacement O4"])("invalide la révision après %s", async cas => {
    expect(await scene(cas)).toMatchObject({ motif: "revision", valeur: null });
  });
  it("refuse le pic connu malgré les trois attestations", async () => {
    expect((await scene("plat")).valeur?.ciel.valeur?.fraction).toBe(1);
    expect(await scene("pic")).toMatchObject({ motif: "relief", valeur: null });
  });
  it.each(["suspendu", "descente"])("refuse une visée sous le terrain malgré le prisme (%s)", async cas => {
    const resultat = await scene(cas);
    expect(resultat.valeur?.visee.valeur?.libre).not.toBe(true);
    expect(resultat).toMatchObject({ motif: "relief", valeur: null });
  });
  it.each(["verticale vide", "verticale après"])("refuse une traversée du sol avant tout obstacle (%s)", async cas => {
    const r = await scene(cas);
    expect(r.valeur?.visee.valeur).toBeUndefined();
    expect(r).toMatchObject({ motif: "relief", valeur: null });
  });
  it.each(["verticale haut", "verticale sol"])("respecte le segment ouvert (%s)", async cas => {
    expect((await scene(cas)).valeur?.visee.valeur?.libre).toBe(true);
  });
  it("conserve le prisme rencontré avant le sol à la verticale", async () => {
    const visee = (await scene("verticale avant")).valeur?.visee.valeur;
    expect(visee?.obstacle).toBe("prisme");
    expect(visee?.distanceM).toBeCloseTo(0.6);
  });
  it.each([0, 100, 105, -100, 1000])("refuse le contact horizontal au mètre 1 avec un zéro de %i m", async zero => {
    const r = await scene("horizontal", { zero, altitude: 106.6 });
    expect(r).toMatchObject({ motif: "relief", valeur: null });
  });
  // Visée de 5 m (4 m horizontaux, dénivelé −3 m), epsilon de 5 × 10⁻⁹ m.
  it.each([0, 100, 105, -100, 1000])("conserve la bande de contact avec un zéro vertical de %i m", async zero => {
    for (const altitude of [105.1, 105.1 - 4.9e-9, 105.1 + 4.9e-9, 105.100001]) {
      const r = await scene("contact", { zero, altitude });
      expect(r, String(altitude)).toMatchObject({ motif: "relief", valeur: null });
    }
    for (const altitude of [105.1 - 5.1e-9, 105.099999]) {
      const r = await scene("contact", { zero, altitude });
      const visee = r.valeur?.visee;
      expect(visee?.valeur?.libre, String(altitude)).toBe(true);
      if (visee?.valeur) expect(visee.provenance.epsilonM).toBeCloseTo(5e-9, 18);
    }
  });
  it.each([0, -100, 100, 105, 1000])("borne le contact au sommet du sol avec un zéro de %i m", async zero => {
    for (const ecartSommet of [0, 0.000001, -0.000001]) {
      const r = await scene("sol", { zero, altitude: 105.2, ecartSommet });
      if (ecartSommet < 0) {
        expect(r).toMatchObject({ motif: "relief", valeur: null });
      } else {
        const visee = r.valeur?.visee.valeur;
        expect(visee?.obstacle).toBe("sol");
        expect(visee?.distanceM).toBeCloseTo(Math.hypot(4, 2.8) * (1.4 - ecartSommet) / 2.8, 9);
      }
    }
  });
  it("conserve le premier obstacle attesté du prisme plein", async () => {
    const visee = (await scene("plein")).valeur?.visee.valeur;
    expect(visee?.libre).toBe(false);
    expect(visee?.distanceM).toBeCloseTo(0.95);
  });
  it("refuse les droits de M2 pour une provenance M1", async () => {
    expect((await scene("divergence")).valeur).toBeNull();
  });
});
