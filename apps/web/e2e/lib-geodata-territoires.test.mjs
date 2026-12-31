import assert from "node:assert/strict";
import test from "node:test";
import { choisirPolygone, comparerLectures, controlerFiche, controlerCatalogueRelief, controlerTopographieMontagne,
  lireReferenceCatalogue } from "./lib-geodata-territoires.mjs";

const fermee = { disponible: false, motif: "Source de test indisponible", manques: ["Pièce de test"] };
const source = { nom: "Source de test", version: "test-version", empreinte: "a".repeat(64), publieeLe: "2026-01-01T00:00:00Z",
  licence: "Licence de test", attribution: "Attribution de test" };
const altitude = { id: "altitude-minimale", etat: "évalué", valeur: 0, unite: "m", motif: null, sources: [source] };
const pas = { ...altitude, id: "pas-du-relief", valeur: 30 };
const hd = { id: "relief-haute-resolution", etat: "non évalué", valeur: null, unite: null, sources: [], motif: "Motif de test" };
const ouverte = { disponible: true, analyse: { methode: { id: "terrain-altitude-zone", version: "1" },
  portee: { genre: "zone", id: "zone-test", revision: 1 }, rubriques: [altitude] } };
const famille = { ...ouverte, analyse: { ...ouverte.analyse, rubriques: [altitude, pas, hd] } };

test("les deux statuts et l'intégralité du catalogue sont comparés, durées exclues", () => {
  const lecture = { statut: 200, ms: 1, corps: { empreinte: "test-empreinte", familles: [ouverte, fermee] } };
  assert.doesNotThrow(() => comparerLectures(lecture, { ...lecture, ms: 8 }, "test"));
  assert.throws(() => comparerLectures({ ...lecture, statut: 503 }, lecture, "test"), /première lecture/);
  assert.throws(() => comparerLectures(lecture, { ...lecture, statut: 503 }, "test"), /seconde lecture/);
  const changerAnalyse = champ => ({ ...lecture.corps, familles: [{ ...ouverte, analyse: { ...ouverte.analyse, ...champ } }, fermee] });
  for (const change of [
    { ...lecture.corps, empreinte: "autre-empreinte" },
    { ...lecture.corps, familles: [ouverte, { ...fermee, manques: ["Autre pièce"] }] },
    changerAnalyse({ methode: { id: "autre", version: "1" } }),
    changerAnalyse({ portee: { ...ouverte.analyse.portee, revision: 2 } }),
  ]) assert.throws(() => comparerLectures(lecture, { ...lecture, corps: change }, "test"), /diffèrent/);
});

test("une fiche ouverte donne des valeurs prouvées et une fiche fermée ne porte aucune analyse", () => {
  assert.doesNotThrow(() => controlerFiche("test", famille));
  assert.doesNotThrow(() => controlerFiche("test", fermee));
  assert.throws(() => controlerFiche("test", { ...fermee, analyse: ouverte.analyse }), /analyse sur une fiche fermée/);
  const controlerAltitude = r => controlerFiche("test", { ...ouverte, analyse: { ...ouverte.analyse, rubriques: [r] } });
  const { valeur, ...sansValeur } = altitude;
  assert.equal(valeur, 0);
  assert.throws(() => controlerAltitude(sansValeur), /évalué sans valeur/);
  assert.throws(() => controlerAltitude({ ...altitude, valeur: Infinity }), /évalué sans valeur/);
  assert.throws(() => controlerAltitude({ ...altitude, sources: [{ ...source, empreinte: "invalide" }] }), /empreinte invalide/);
  assert.throws(() => controlerAltitude({ ...altitude, sources: [{ ...source, publieeLe: "invalide" }] }), /date de publication invalide/);
  assert.throws(() => controlerAltitude({ ...hd, valeur: 0 }), /une valeur absente/);
  assert.throws(() => controlerAltitude(hd), /sans rubrique évaluée/);
  assert.throws(() => controlerFiche("test", { ...ouverte, analyse: { ...ouverte.analyse, rubriques: [] } }), /sans rubrique évaluée/);
});

test("seuls les producteurs inscrits peuvent rendre une fiche disponible", () => {
  const topographie = { ...ouverte, famille: "topographie" };
  const courbes = { ...fermee, famille: "courbes de niveau" };
  const pentes = { ...fermee, famille: "pentes" };
  const population = { ...fermee, famille: "population" };
  const relief = [topographie, courbes, pentes];
  const lignes = [...relief, population].map(f => "domaine-test\t" + f.famille);
  const table = Buffer.from(["domaine\tfamille", ...lignes].join("\n") + "\n");
  const reference = lireReferenceCatalogue(table);
  assert.deepEqual([...reference.familles], ["topographie", "courbes de niveau", "pentes", "population"]);
  assert.match(reference.empreinte, /^[0-9a-f]{64}$/);
  assert.throws(() => lireReferenceCatalogue(Buffer.concat([table, Buffer.from("domaine-test\tpopulation\n")])),
    /référence du catalogue : familles invalides/);
  const controler = familles => controlerCatalogueRelief("test", familles, reference.familles);
  assert.deepEqual(controler([...relief, population]), {
    fiches: { topographie, "courbes de niveau": courbes, pentes },
    absentes: ["population"],
  });
  assert.throws(() => controler([...relief, { ...topographie, famille: "population" }]),
    /population : fiche disponible sans producteur inscrit/);
  assert.throws(() => controler([...relief, { ...population, preuve: {} }]),
    /population : preuve sur une fiche fermée/);
  assert.throws(() => controler([topographie, courbes, population]), /pentes : famille absente du catalogue/);
  assert.throws(() => controler(relief), /population : famille absente du catalogue/);
  assert.throws(() => controler([...relief, population, pentes]), /pentes : famille présente plusieurs fois/);
  assert.throws(() => controler([...relief, population, { ...fermee, famille: "hors-catalogue" }]),
    /hors-catalogue : famille hors référence/);
});

test("en montagne, la version lue distingue la fiche fermée, le fond mondial partiel et le relief haute résolution", () => {
  const mondial = { versionId: source.version, niveau: "mondial", acces: "a-la-demande", fondMondial: {}, pas: { metres: 30 } };
  const inventaire = { statut: 200, corps: { jeux: [mondial] } };
  const controler = (f, jeux = inventaire) => {
    controlerFiche("test", f);
    return controlerTopographieMontagne(f, jeux);
  };
  assert.deepEqual(controler(fermee), { etat: "non évalué", motif: fermee.motif });
  for (const motif of ["Hors couverture de test", "Origine de test muette"])
    assert.deepEqual(controler({ ...fermee, motif }), { etat: "non évalué", motif });
  assert.throws(() => controler(fermee, { ...inventaire, statut: 503 }), /HTTP 503/);
  assert.deepEqual(controler(famille), { etat: "partiel", version: source.version, pasMetres: 30, motif: hd.motif });
  const modifierJeu = champs => ({ ...inventaire, corps: { jeux: [{ ...mondial, ...champs }] } });
  assert.throws(() => controler(famille, modifierJeu({ versionId: "autre" })), /version lue absente/);
  assert.throws(() => controler(famille, modifierJeu({ pas: { metres: 31 } })), /pas différent/);
  assert.throws(() => controler(ouverte), /pas du fond mondial absent/);
  assert.throws(() => controler({ ...famille, analyse: { ...famille.analyse, rubriques: [altitude, pas] } }), /rubrique haute résolution/);
  assert.throws(() => controler(famille, modifierJeu({ acces: "local", fondMondial: null })), /servie à la demande/);
  const local = { versionId: source.version, niveau: "leve-local", acces: "local" };
  assert.deepEqual(controler(ouverte, { ...inventaire, corps: { jeux: [{ ...mondial, versionId: "autre" }, local] } }),
    { etat: "relief haute résolution", version: source.version });
});

test("le polygone retenu garde ses trous et le premier gagne en cas d'égalité", () => {
  const petit = [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]];
  const grand = [[[10, 10], [10, 14], [14, 14], [14, 10], [10, 10]], [[10.5, 10.5], [13.5, 10.5], [13.5, 13.5], [10.5, 13.5], [10.5, 10.5]]];
  const egal = [[[20, 20], [24, 20], [24, 24], [20, 24], [20, 20]]];
  const simple = { type: "Polygon", coordinates: petit };
  assert.deepEqual(choisirPolygone(simple), { forme: simple, parties: 1 });
  assert.deepEqual(choisirPolygone({ type: "MultiPolygon", coordinates: [petit, grand, egal] }),
    { forme: { type: "Polygon", coordinates: grand }, parties: 3 });
});
