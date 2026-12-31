import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const texte = v => typeof v === "string" && v.trim().length > 0;

// Les producteurs inscrits dans apps/api/src/lib/geodata/producteurs/index.ts pour ce report.
export const FICHES_RELIEF = ["topographie", "courbes de niveau", "pentes"];

/** La référence locale est celle que le serveur archive après vérification de son empreinte. */
export function lireReferenceCatalogue(contenu) {
  const [entete, ...lignes] = contenu.toString("utf8").trimEnd().split("\n");
  assert.equal(entete.split("\t")[1], "famille", "référence du catalogue : colonne famille absente");
  const noms = lignes.map(ligne => ligne.split("\t")[1]);
  const familles = new Set(noms);
  assert.ok(noms.length && noms.every(texte) && familles.size === noms.length, "référence du catalogue : familles invalides");
  return { empreinte: createHash("sha256").update(contenu).digest("hex"), familles };
}

export function comparerLectures(a, b, nom) {
  assert.equal(a.statut, 200, `${nom} : première lecture (HTTP ${a.statut})`);
  assert.equal(b.statut, 200, `${nom} : seconde lecture (HTTP ${b.statut})`);
  // Les mesures de durée sont hors du corps fonctionnel.
  assert.deepEqual(b.corps, a.corps, nom + " : deux lectures successives diffèrent");
}

/** Une zone accepte un seul polygone. On compare les aires des anneaux extérieurs dans les coordonnées du contour. */
export function choisirPolygone(contour) {
  const parties = contour.type === "Polygon" ? [contour.coordinates] : contour.coordinates;
  const aireDouble = ([exterieur]) => Math.abs(exterieur.reduce((s, p, i) =>
    s + (i ? exterieur[i - 1][0] * p[1] - p[0] * exterieur[i - 1][1] : 0), 0));
  const coordinates = parties.reduce((m, p) => aireDouble(p) > aireDouble(m) ? p : m);
  return { forme: { type: "Polygon", coordinates }, parties: parties.length };
}

/** Invariants d'une fiche : une valeur exige une preuve, une absence exige un motif. */
export function controlerFiche(nom, f) {
  assert.ok(typeof f?.disponible === "boolean", nom + " : fiche absente");
  if (!f.disponible) {
    assert.ok(texte(f.motif), nom + " : motif absent");
    assert.equal(f.analyse, undefined, nom + " : analyse sur une fiche fermée");
    assert.equal(f.preuve, undefined, nom + " : preuve sur une fiche fermée");
    return;
  }
  assert.ok(f.analyse && Array.isArray(f.analyse.rubriques), nom + " : rubriques absentes");
  for (const x of f.analyse.rubriques) {
    const repere = nom + "/" + x.id;
    if (x.etat === "évalué") {
      assert.ok((Number.isFinite(x.valeur) || texte(x.valeur)) && x.motif === null, repere + " : évalué sans valeur");
      assert.ok(Array.isArray(x.sources) && x.sources.length > 0, repere + " : valeur sans source");
      for (const s of x.sources) {
        for (const k of ["nom", "version", "licence", "attribution"])
          assert.ok(texte(s[k]), repere + " : source sans " + k);
        assert.ok(typeof s.empreinte === "string" && /^[0-9a-f]{64}$/.test(s.empreinte), repere + " : empreinte invalide");
        assert.ok(typeof s.publieeLe === "string" && Number.isFinite(Date.parse(s.publieeLe)), repere + " : date de publication invalide");
      }
    } else {
      assert.equal(x.etat, "non évalué", repere + " : état inconnu");
      assert.equal(x.valeur, null, repere + " : une valeur absente n'est jamais un nombre");
      assert.ok(texte(x.motif), repere + " : non évalué sans motif");
      assert.deepEqual(x.sources, [], repere + " : source attribuée à une valeur absente");
    }
  }
  assert.ok(f.analyse.rubriques.some(x => x.etat === "évalué"), nom + " : fiche disponible sans rubrique évaluée");
}

/** Distingue les fiches de relief relues des familles dont le producteur est absent de ce report. */
export function controlerCatalogueRelief(nom, familles, reference) {
  assert.ok(Array.isArray(familles), nom + " : familles du catalogue absentes");
  const catalogue = new Map();
  for (const f of familles) {
    const repere = nom + "/" + f?.famille;
    assert.ok(reference.has(f?.famille), repere + " : famille hors référence");
    assert.ok(!catalogue.has(f.famille), repere + " : famille présente plusieurs fois");
    catalogue.set(f.famille, f);
  }
  for (const n of reference) assert.ok(catalogue.has(n), nom + "/" + n + " : famille absente du catalogue");

  const fiches = Object.fromEntries(FICHES_RELIEF.map(n => [n, catalogue.get(n)]));
  for (const [n, f] of Object.entries(fiches)) controlerFiche(nom + "/" + n, f);
  const autres = familles.filter(f => !FICHES_RELIEF.includes(f.famille));
  for (const f of autres) {
    const repere = nom + "/" + f.famille;
    assert.equal(f.disponible, false, repere + " : fiche disponible sans producteur inscrit");
    controlerFiche(repere, f);
  }
  return { fiches, absentes: autres.map(f => f.famille) };
}

/** Contrôle la version réellement lue sur la zone. L'inventaire global sert à identifier cette version. */
export function controlerTopographieMontagne(f, inventaire) {
  assert.equal(inventaire.statut, 200, "montagne : inventaire des MNT (HTTP " + inventaire.statut + ")");
  assert.ok(Array.isArray(inventaire.corps.jeux), "montagne : inventaire des MNT absent");
  if (!f.disponible) return { etat: "non évalué", motif: f.motif };

  const rubriques = f.analyse.rubriques;
  const altitude = rubriques.find(x => x.id === "altitude-minimale");
  assert.equal(altitude?.etat, "évalué", "montagne : altitude non lue");
  assert.equal(altitude.sources.length, 1, "montagne : une version lue attendue");
  const source = altitude.sources[0];
  for (const x of rubriques.filter(x => x.etat === "évalué"))
    assert.deepEqual(x.sources, [source], "montagne/" + x.id + " : source différente de l'altitude");

  const jeu = inventaire.corps.jeux.find(j => j.versionId === source.version);
  assert.ok(jeu, "montagne : version lue absente des MNT publiés");
  const hd = rubriques.find(x => x.id === "relief-haute-resolution");
  if (jeu.niveau === "mondial") {
    assert.ok(jeu.acces === "a-la-demande" && jeu.fondMondial, "montagne : la version mondiale lue doit être servie à la demande");
    const pas = rubriques.find(x => x.id === "pas-du-relief");
    assert.equal(pas?.etat, "évalué", "montagne : pas du fond mondial absent");
    assert.equal(pas.unite, "m", "montagne : unité du pas");
    assert.ok(Number.isFinite(pas.valeur) && pas.valeur > 0, "montagne : pas du fond mondial invalide");
    assert.equal(pas.valeur, jeu.pas.metres, "montagne : pas différent de la version lue");
    assert.equal(hd?.etat, "non évalué", "montagne : rubrique haute résolution non évaluée attendue");
    assert.equal(hd.valeur, null, "montagne : valeur haute résolution absente attendue");
    assert.ok(texte(hd.motif), "montagne : motif haute résolution absent");
    return { etat: "partiel", version: source.version, pasMetres: pas.valeur, motif: hd.motif };
  }

  assert.ok(jeu.niveau === "regional-officiel" || jeu.niveau === "leve-local", "montagne : niveau de relief inconnu");
  assert.equal(jeu.acces, "local", "montagne : accès local attendu pour le relief haute résolution");
  assert.equal(hd, undefined, "montagne : rubrique de repli sur le relief haute résolution");
  return { etat: "relief haute résolution", version: source.version };
}
