import { describe, expect, it } from "vitest";
import { LIMITES_IMPORT, validerGeoJSON, type ObjetImporte } from "@parcours/geodata-model";
import { lireConstat } from "./contraintes-documentaires.js";
import { controlesDocumentaires, verifierIntegrite, type CandidatStocke } from "./integrite-documentaire.js";
import { codesDesObjets } from "./versions.js";

const jour = "2024-10-02";
const document = { document: "D", repere_document: "Art.", juridiction: "Test", constat: "Témoin", debut_validite: "2024-01-01" };
const anneau = () => [[0, 0], [1, 0], [0, 1], [0, 0]];
const candidat = (code: string, constat: string): CandidatStocke => ({
  code, p: { ...document, studio05_nature: "clause", constat }, motif: null, preuve: null, nombre: 6, incomplet: true,
});

describe.each([true, false])("Intégrité de la couche personnelle = %s", privee => {
  const limites = privee ? LIMITES_IMPORT : { ...LIMITES_IMPORT, proprietes: 200, longueurTexte: 2000 };
  const seuil = "a".repeat(limites.longueurTexte);

  it.each(["clause", "eau", "risque"])("relie les preuves %s aux codes après sérialisation sans dépendre du tri SQL", nature => {
    const famille = nature === "clause" ? "regles" : "eau-risques";
    const props = { ...document, studio05_nature: nature, scenario_source: "S", non_compensable: true };
    function borne(rang: number) {
      const n = rang - 2 - Object.keys(props).length;
      return { ...props, ...Object.fromEntries(Array.from({ length: n }, (_, i) => ["z" + i, i])), fin_validite: "2024-10-01" };
    }
    const features = [
      borne(limites.proprietes), borne(limites.proprietes + 1), { ...props, constat: seuil },
      { ...props, constat: seuil + " sauf exception" }, { ...props, fin_validite: null }, props,
    ].map((p, i) => ({ type: "Feature", properties: { cle: "C" + (9 - i), ...p },
      geometry: { type: "Polygon", coordinates: [anneau()] } }));
    const v = validerGeoJSON({ type: "FeatureCollection", features }, limites);
    if (!v.ok) throw Error("Géométrie témoin refusée");
    const objets: ObjetImporte[] = JSON.parse(JSON.stringify(v.objets));
    const { codes } = codesDesObjets(objets, privee ? null : "cle");
    const controles = controlesDocumentaires({}, objets, codes);
    const preuve = JSON.parse(JSON.stringify(controles)).integriteDocumentaire;
    expect(Object.keys(preuve).sort()).toEqual([...codes].sort());
    const lignes = objets.map((o, i) => ({
      ...candidat(codes[i]!, ""), p: o.proprietes, nombre: Object.keys(o.proprietes).length, preuve: preuve[codes[i]!],
    }));
    const lus = verifierIntegrite(privee, v.rapport.diagnostics, lignes.reverse()).reverse();
    expect(lus.map(o => o.motif)).toEqual([null, "champ_documentaire_perdu", null, "texte_documentaire_tronque", null, null]);
    expect(lus.map(o => !!o.p && !!lireConstat(o.p, famille, jour))).toEqual([false, false, true, false, true, true]);
    expect(lus[2]?.p?.constat).toBe(seuil);
    expect(lus[1]?.p).toBeNull();
    expect(lus[3]?.p).toBeNull();
  });

  it.each(["clause", "eau", "risque"])("ne change pas le verdict de %s suivant le rang de la nature ou de la dureté nulle", nature => {
    const famille = nature === "clause" ? "regles" : "eau-risques";
    const fin = { fin_validite: "2024-11-01" };
    const profil = { ...document, scenario_source: "S" };
    const n = limites.proprietes - Object.keys(profil).length - 2;
    const autres = (taille: number) => Object.fromEntries(Array.from({ length: taille }, (_, i) => ["z" + i, i]));
    const natureSource = { studio05_nature: nature };
    const plein = { ...profil, ...fin, non_compensable: true, ...autres(n) };
    const commun = { ...natureSource, ...profil, ...fin };
    const champs = [
      { ...natureSource, ...plein }, // Seul un attribut accessoire est perdu.
      { ...plein, ...natureSource }, // Nature rétablie aux dépens du même accessoire.
      { ...profil, non_compensable: true, ...autres(n), ...fin, ...natureSource },
      { ...commun, ...autres(n - 1), non_compensable: null },
      { ...commun, ...autres(n), non_compensable: null },
      { ...profil, ...fin, ...autres(n), non_compensable: null, ...natureSource },
    ];
    expect(champs.map(o => Object.keys(o).length - limites.proprietes)).toEqual([1, 1, 1, 0, 1, 1]);
    const v = validerGeoJSON({ type: "FeatureCollection", features: champs.map(properties => ({
      type: "Feature", properties, geometry: { type: "Polygon", coordinates: [anneau()] },
    })) }, limites);
    if (!v.ok) throw Error("Géométrie témoin refusée");
    const lignes = v.objets.map((o, i) => ({
      ...candidat(String(i + 1), ""), p: o.proprietes, nombre: Object.keys(o.proprietes).length,
      preuve: o.integriteDocumentaire ?? null,
    }));
    const lus = verifierIntegrite(privee, v.rapport.diagnostics, lignes);
    expect(lus.map(o => !!o.p && !!lireConstat(o.p, famille, jour))).toEqual([true, true, false, false, false, false]);
    expect(lus[1]?.p).toEqual(lus[0]?.p);
    expect(lus.map(o => o.motif)).toEqual([
      null, null, "champ_documentaire_perdu", null, "champ_documentaire_perdu", "champ_documentaire_perdu",
    ]);
  });

  it("conserve les textes historiques courts et refuse la coupe possible, y compris en UTF-16", () => {
    const lignes = [candidat("1", seuil.slice(1)), candidat("2", seuil), candidat("3", seuil.slice(2) + "𐐀")];
    const r = verifierIntegrite(privee, [], lignes);
    expect(r.map(o => o.motif)).toEqual([null, "integrite_non_prouvee", "integrite_non_prouvee"]);
    expect(r[0]?.p).toEqual(lignes[0]?.p);
  });

  it("traite le diagnostic historique sans confondre un rang et une clé de référence", () => {
    const lignes = [candidat("2", "A"), candidat("1", "B"), { ...candidat("3", "C"), incomplet: false }];
    const r = verifierIntegrite(privee, [{ code: "proprietes-ignorees", objet: 0 }], lignes);
    expect(r.map(o => o.motif)).toEqual([privee ? null : "integrite_non_prouvee", "integrite_non_prouvee", null]);
  });

  it("sans rapport, ne confond pas un ancien document complet sous le plafond avec un objet saturé", () => {
    const ligne = { ...candidat("1", "T"), nombre: limites.proprietes };
    expect(verifierIntegrite(privee, null, [ligne, candidat("2", "T")]).map(o => o.motif)).toEqual(["integrite_non_prouvee", null]);
    expect(verifierIntegrite(privee, [], [ligne])[0]?.motif).toBeNull();
  });
});

it("ne fabrique pas de preuve à la confirmation d'un ancien dépôt, même en présence d'un attribut homonyme", () => {
  const ancien = { geometrie: { type: "Point" as const, coordinates: [1, 1] }, proprietes: { integriteDocumentaire: "intact" } };
  expect(controlesDocumentaires({ ok: true, integriteDocumentaire: {} }, [ancien], ["1"])).toEqual({ ok: true });
});

it("distingue une possible perte binaire historique d'une absence vérifiée dans un GeoPackage", () => {
  const ancien = candidat("01", "Témoin");
  const complet = { ...ancien, incomplet: false };
  const actuel = { ...ancien, preuve: "intact" };
  expect(verifierIntegrite(false, [], [ancien, complet, actuel], true).map(o => o.motif))
    .toEqual(["integrite_non_prouvee", null, null]);
});
