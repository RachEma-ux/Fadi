/**
 * T12-5 · Studio 05, « Contextes GeoData » : lecture des réponses, mise en mots, carte de jeu (rendu statique) et
 * traduction anglaise par le vrai traducteur.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COUCHES_OSM_EMPRISE } from "@parcours/geodata-model";

/** Attribution de la fiche de source, telle que GeoData la rend (donnée d'essai). */
const ATTRIBUTION_OSM = "© contributeurs OpenStreetMap (ODbL)";
import { Traducteur } from "../../../lib/i18n/traduire";
import en from "../../../lib/i18n/en.json";
import { CarteJeu, CarteRetenue, IMPORT_DE_SESSION, traiterRefusImport, type LectureRetenu } from "./ContextesGeoData";
import { ApiError } from "../../../lib/api";
import type { ContexteGeoDataStudio05 } from "@parcours/domain-model";
import * as ops from "./contextes-geodata";

const NB = "\u202f";
const V = COUCHES_OSM_EMPRISE.voirie;
const jeu: ops.JeuListe = { id: "j1", nom: "Voirie et bâti · P.118", origineCentre: "site", coteM: 1000, revision: 3, couches: 4 };
const etatBrut = {
  id: "j1", revision: 3, emprise: [6.6, 46.5, 6.61, 46.51],
  couches: [
    { coucheId: V.id, versionId: V.versionId, titre: V.titre, etat: { etat: "prete", disponibles: 1284, retenus: 1284, plafond: 5000 } },
    { coucheId: "bati-cadastre", versionId: "v7", titre: "Bâti cadastral", etat: { etat: "prete", disponibles: 312, retenus: 312, plafond: 500 } },
    { coucheId: "voirie-p118", versionId: "v2", titre: "Voirie P.118", etat: { etat: "depassement", disponibles: 6412, retenus: 0, plafond: 5000, gestes: ["reduire-cote", "filtrer-classe"] } },
    { coucheId: COUCHES_OSM_EMPRISE.bati.id, versionId: COUCHES_OSM_EMPRISE.bati.versionId, titre: COUCHES_OSM_EMPRISE.bati.titre,
      etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 2000, motif: "maille-non-lue", zones: [[6.6, 46.5, 6.63, 46.53], [6.63, 46.5, 6.66, 46.53]] } },
  ],
  resume: { pretes: 2, depassement: 1, nonEvaluees: 1 },
  attributionOsm: { attribution: ATTRIBUTION_OSM, liens: { copyright: "https://www.openstreetmap.org/copyright", correction: "https://www.openstreetmap.org/fixthemap" } },
};
const etat = ops.lireEtatJeu(etatBrut)!;

describe("GEO-479 · jeu borné par une zone", () => {
  const zone = { ...jeu, origineCentre: "zone" as const, coteM: 1112 };
  it("liste, résumé et référence disent « zone », sans nom ni contour ; un carré ne porte rien de plus", () => {
    expect(ops.lireJeux({ jeux: [zone] })).toEqual([zone]);
    expect(ops.sommaireJeu(zone, null)).toBe("4 couches · Zone de 1\u00a0112 m au plus");
    const corps = (j: object) => ({ jeu: { id: "01941f2a-7c00-7abc-8def-0123456789aa", revision: 1, nom: "J", ...j }, lueLe: "2026-12-25T14:00:00.000Z", couches: [] });
    const r = ops.referenceDeImport(ops.lireImport(corps({ borneParZone: true }))!);
    expect(r).toMatchObject({ bornage: "zone" });
    expect(ops.texteBornageRetenu(r)).toBe("Ce jeu est borné par une zone de son auteur.");
    const carre = ops.referenceDeImport(ops.lireImport(corps({ borneParZone: false }))!);
    expect(carre).not.toHaveProperty("bornage");
    expect(ops.texteBornageRetenu(carre)).toBeNull();
  });
  it("lecteur sans accès au jeu : le bornage est dit, jamais le nom du jeu", () => {
    const { nom: _n, ...anonyme } = ops.referenceDeImport({ jeu: { id: "01941f2a-7c00-7abc-8def-0123456789aa", revision: 1, nom: "Nom privé", borneParZone: true }, lueLe: "2026-12-25T14:00:00.000Z", couches: [] });
    expect(ops.titreRetenu(anonyme, ops.etatRetenu(anonyme, null))).toBe("Jeu de contexte non accessible");
    expect(ops.texteBornageRetenu(anonyme)).toBe("Ce jeu est borné par une zone de son auteur.");
  });
});

describe("T12-5 · lecture des réponses de GeoData", () => {
  it("liste : jeux mal formés écartés, jeux sans couche non montrés", () => {
    expect(ops.lireJeux({ jeux: [jeu, { ...jeu, id: "j2", couches: 0 }, { ...jeu, id: "j3", origineCentre: "autre" }, { id: 1 }] })).toEqual([jeu]);
    expect(ops.lireJeux({})).toBeNull();
  });
  it("état : couche mal formée = non évaluée, jamais prête ni zéro", () => {
    expect(etat.couches.map((c) => c.etat.etat)).toEqual(["prete", "prete", "depassement", "non-evaluee"]);
    const e = ops.lireEtatJeu({ revision: 1, couches: [{ coucheId: "x", versionId: "v", etat: { etat: "prete", plafond: 10 } }] })!;
    expect(e.couches[0]!.etat).toMatchObject({ etat: "non-evaluee", disponibles: null, motif: "etat-illisible" });
    expect(ops.couchesPretes(e)).toEqual([]);
  });
  it("import : illisible en entier si une couche est mal formée ou dépasse son plafond", () => {
    const couche = { coucheId: V.id, versionId: V.versionId, titre: V.titre, source: V.titre, producteur: "Contributeurs OpenStreetMap", libelle: "Base OpenStreetMap du 2026-12-20",
      licence: "ODbL", attribution: ATTRIBUTION_OSM, plafond: 2, objets: [{ code: "w1", geometrie: {} }, { code: "w2", geometrie: {} }] };
    const ok = { jeu: { id: "j1", revision: 3, nom: "Voirie" }, lueLe: "2026-12-22T06:00:00.000Z", couches: [couche] };
    expect(ops.lireImport(ok)?.couches[0]?.objets).toHaveLength(2);
    expect(ops.lireImport({ ...ok, couches: [{ ...couche, plafond: 1 }] })).toBeNull();
    expect(ops.lireImport({ ...ok, couches: [couche, { ...couche, objets: [{ geometrie: {} }] }] })).toBeNull();
    expect(ops.provenance(ops.lireImport(ok)!.couches[0]!)).toBe(`${V.titre} · 2 objets importés · source de la version : ${V.titre} · licence de la version : ODbL · Base OpenStreetMap du 2026-12-20`);
  });
});

describe("T12-5 · mise en mots (maquette, écran 5)", () => {
  it("sommaire d'une ligne : nombre de couches avant ouverture, états recomptés après", () => {
    // L'essentiel d'abord (visa du 22.12.2026 : coupé à 390 px), bornage ensuite, espace insécable pleine.
    expect(ops.sommaireJeu(jeu, null)).toBe("4 couches · Carré de 1\u00a0000 m centré sur le site");
    expect(ops.sommaireJeu(jeu, etat)).toBe("2 couches prêtes · 1 refusée · 1 non évaluée · Carré de 1\u00a0000 m centré sur le site");
    expect(ops.sommaireJeu({ ...jeu, origineCentre: "vue", coteM: 2000, couches: 1 }, { revision: 1, couches: [etat.couches[0]!] }))
      .toBe("1 couche prête · Carré de 2\u00a0000 m centré sur la vue");
  });
  it("lignes de couche : prête, refusée avec l'écart et les gestes, non évaluée avec son motif", () => {
    expect(etat.couches.map(ops.ligneCouche)).toEqual([
      `${V.titre} · 1${NB}284 objets · prête`,
      "Bâti cadastral · 312 objets · prête",
      `Voirie P.118 · refusée : 6${NB}412 objets pour un plafond de 5${NB}000. Réduisez le bornage ou filtrez par classe dans GeoData.`,
      `${COUCHES_OSM_EMPRISE.bati.titre} · Non évalué : 2 zones non lues dans GeoData.`,
    ]);
    expect(ops.ligneCouche({ coucheId: "c", versionId: "v", titre: null, etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 5, motif: "couche-non-lisible" } }))
      .toBe("Couche non lisible · Non évalué : couche non lisible avec vos droits.");
  });
  it("import, attribution et refus", () => {
    expect([0, 1, 2].map(ops.texteImporter)).toEqual(["Aucune couche prête à importer", "Importer la couche prête", "Importer les 2 couches prêtes"]);
    expect(ops.texteAttribution(etat)).toBe(`${ATTRIBUTION_OSM} · couches publiées : source et licence de leur version`);
    // Sans fiche valide rendue par GeoData, aucune attribution OSM n'est inventée (GEO-OSM P3-1).
    expect(ops.texteAttribution(ops.lireEtatJeu({ ...etatBrut, attributionOsm: null })!)).toBe("couches publiées : source et licence de leur version");
    // Le corps d'un refus 409 « etat-change » porte l'attribution de la fiche : elle reste affichée (revue E-27 T12-5, P2).
    const refus = { error: "etat-change", coucheIds: ["voirie-p118"], revision: etatBrut.revision, couches: etatBrut.couches, resume: {}, attributionOsm: { attribution: ATTRIBUTION_OSM } };
    expect(ops.texteAttribution(ops.lireEtatJeu(refus)!)).toBe(`${ATTRIBUTION_OSM} · couches publiées : source et licence de leur version`);
    expect(ops.texteRefusImport("etat-change", ["voirie-p118"], etat)).toBe("La couche « Voirie P.118 » n'est plus prête : rien n'a été importé. États recomptés.");
    expect(ops.texteRefusImport("revision_conflict", [], null)).toMatch(/^Le jeu a été modifié dans GeoData/);
  });
});

const carte = (p: Partial<Parameters<typeof CarteJeu>[0]> = {}) => renderToStaticMarkup(createElement(CarteJeu, {
  jeu, etat: null, ouvert: false, enCours: false, annonce: null, importe: null, basculer: () => {}, importer: () => {}, relire: () => {}, ...p,
}));

describe("T12-5 · carte de jeu", () => {
  it("pliée par défaut, résumé d'une ligne, aucun compte demandé", () => {
    const h = carte();
    expect(h).toMatch(/<details class="as-section-pliee">/);
    expect(h).toContain("4 couches");
    expect(h).not.toContain("Importer");
  });
  it("ouverte : une ligne par couche avec son icône, import des seules prêtes, attribution OSM", () => {
    const h = carte({ ouvert: true, etat: { etat: "prete", valeur: etat } });
    expect(h).toMatch(/<details class="as-section-pliee" open="">/);
    expect([...h.matchAll(/data-etat="([a-z-]+)"/g)].map((m) => m[1])).toEqual(["prete", "prete", "depassement", "non-evaluee"]);
    expect([...h.matchAll(/data-tabler-icon="([a-z-]+)"/g)].map((m) => m[1])).toEqual(["check", "check", "alert-triangle", "circle-dashed", "file-import", "refresh"]);
    expect(h).toContain("Importer les 2 couches prêtes");
    expect(h).toContain(ATTRIBUTION_OSM);
  });
  it("après l'import : provenance par couche et avertissement « pour cette session, non enregistré dans l'étude »", () => {
    const importe = ops.lireImport({ jeu: { id: "j1", revision: 3, nom: "Voirie" }, lueLe: "2026-12-22T06:00:00.000Z", couches: [{ coucheId: V.id, versionId: V.versionId,
      titre: V.titre, source: V.titre, licence: "ODbL", attribution: ATTRIBUTION_OSM, plafond: 5, objets: [{ code: "w1", geometrie: {} }] }] })!;
    const h = carte({ ouvert: true, etat: { etat: "prete", valeur: etat }, importe }).replace(/&#x27;/g, "'");
    expect(h).toContain(IMPORT_DE_SESSION);
    expect(IMPORT_DE_SESSION).toMatch(/^Objets importés pour cette session seulement\. L'étude retient la référence du jeu .*jamais les objets/);
    expect(h).toContain(`${V.titre} · 1 objet importé · source de la version : ${V.titre} · licence de la version : ODbL`);
    expect(h).toContain('data-tabler-icon="info-circle"');
    expect(carte({ ouvert: true, etat: { etat: "prete", valeur: etat } })).not.toContain(IMPORT_DE_SESSION);
  });
  it("aucune couche prête : import désactivé", () => {
    const seule = { revision: 3, couches: [etat.couches[2]!] };
    expect(carte({ ouvert: true, etat: { etat: "prete", valeur: seule } })).toMatch(/<button type="button" class="as-primary" disabled="">.*Aucune couche prête à importer/);
  });
});

describe("T12-5 · textes de l'écran traduits en anglais (traduire.ts sur en.json)", () => {
  it("aucun texte produit ne reste en français", () => {
    const t = new Traducteur(en as Record<string, string>);
    const textes = [
      ops.sommaireJeu(jeu, null), ops.sommaireJeu(jeu, etat), ops.sommaireJeu({ ...jeu, origineCentre: "vue", couches: 1 }, null),
      ops.sommaireJeu(jeu, { revision: 1, couches: [etat.couches[2]!] }), ops.sommaireJeu(jeu, { revision: 1, couches: [etat.couches[0]!, etat.couches[2]!, etat.couches[2]!, etat.couches[3]!, etat.couches[3]!] }),
      ...etat.couches.map(ops.ligneCouche),
      ...["couche-non-lisible", "couche-matricielle", "filtre-refuse", "emprise-refusee", "site-supprime", "centre-invalide", "etat-illisible"].map((motif) =>
        ops.ligneCouche({ coucheId: "c", versionId: "v", titre: null, etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 5, motif } })),
      ops.ligneCouche({ coucheId: "c", versionId: "v", titre: "Voirie P.118", etat: { etat: "depassement", disponibles: null, retenus: 0, plafond: 5000, gestes: [] } }),
      ops.ligneCouche({ coucheId: "c", versionId: "v", titre: null, titreEnregistre: "Voirie P.118", etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 5, motif: "couche-non-lisible" } }),
      ...[0, 1, 2].map(ops.texteImporter), ops.texteAttribution(etat)!, ops.texteAttribution({ revision: 1, couches: [etat.couches[1]!] })!,
      ops.texteRefusImport("etat-change", ["voirie-p118"], etat), ops.texteRefusImport("etat-change", ["a", "b"], etat), ops.texteRefusImport("revision_conflict", [], null),
      "Bâti cadastral · 1 objet importé · source de la version : Cadastre · licence de la version : non renseignée",
      "Bâti cadastral · 12 objets importés · source de la version : non renseignée · licence de la version : CC BY 4.0", IMPORT_DE_SESSION,
      "Contextes GeoData", "Jeux de contexte préparés dans GeoData, Cartes thématiques, Données, Mettre à disposition. Seules les couches prêtes sont importées, avec leur provenance.",
      "Jeux de contexte illisibles.", "Aucun jeu de contexte : préparez-en un dans GeoData, Cartes thématiques, Données, Mettre à disposition.", "Couche retirée du jeu", "Couche retirée du catalogue",
      "Recompte des couches…", "État du jeu illisible.", "Recompter", "Réessayer", "Couches importées", ops.titreImport("2026-12-22T06:00:00Z", 3),
      "Import en cours : le serveur recompte chaque couche…", "Import terminé : 2 couches, 1 596 objets, avec leur provenance.",
      "Import terminé : 1 couche, 1 objet, avec leur provenance.", "Ce jeu n'existe plus dans GeoData : rien n'a été importé.",
      "Import impossible pour le moment : rien n'a été importé.", "Jeu de contexte « Voirie »",
    ];
    const restes = textes.filter((s) => { const r = t.traduire(s); return r === s || /[éèàùôê]|\b(de|le|la|les|du|des|une?|sur|couches?|objets?|prêtes?|refusées?|plafond|importée?s?)\b/.test(r.replace(/Bâti cadastral|Voirie P\.118|Voirie|Cadastre/g, "")); });
    expect(restes.map((s) => `${s} ⇒ ${t.traduire(s)}`)).toEqual([]);
  });
});

const ref: ContexteGeoDataStudio05 = {
  format: "studio05.contexte-geodata/1", jeuId: "01941f2a-7c00-7abc-8def-0123456789ab", revision: 3, nom: "Voirie et bâti · P.118",
  couches: [{ coucheId: V.id, versionId: V.versionId, objets: 1284 }, { coucheId: "bati-cadastre", versionId: "v7", objets: 312 }], importeLe: "2026-12-22T06:00:00.000Z",
};

describe("T12-5b · jeux retenus par l'étude", () => {
  it("la référence retenue après un import ne garde aucun objet ; même jeu remplacé ; 10 jeux au plus", () => {
    const i = ops.lireImport({ jeu: { id: ref.jeuId, revision: 3, nom: ref.nom }, lueLe: ref.importeLe, couches: [
      { coucheId: V.id, versionId: V.versionId, plafond: 5, objets: [{ code: "w1", geometrie: { type: "Point", coordinates: [6.6, 46.5] } }] }] })!;
    const r = ops.referenceDeImport(i);
    expect(r).toEqual({ ...ref, couches: [{ coucheId: V.id, versionId: V.versionId, objets: 1 }] });
    expect(JSON.stringify(r)).not.toMatch(/geometrie|coordinates|w1/);
    expect(ops.retenir([ref], r)).toEqual([r]);
    const neuf = Array.from({ length: 10 }, (_, k) => ({ ...ref, jeuId: `01941f2a-7c00-7abc-8def-0123456789${String(k).padStart(2, "0")}` }));
    expect(ops.retenir(neuf, r)).toBeNull();
    expect(ops.retenir(neuf, neuf[4]!)).toHaveLength(10);
  });
  it("au retour : inaccessible (sans nom ni identifiant), révision changée, couche plus prête, à jour", () => {
    const inaccessible = ops.etatRetenu(ref, null);
    expect(inaccessible).toEqual({ cas: "inaccessible" });
    expect(ops.titreRetenu(ref, inaccessible)).toBe("Jeu de contexte non accessible");
    expect(ops.texteRetenu(ref, inaccessible)).not.toContain(ref.jeuId);
    // Nom retiré par le serveur (jeu d'un autre compte) : inaccessible même si l'état était lisible.
    expect(ops.etatRetenu({ ...ref, nom: undefined }, etat)).toEqual({ cas: "inaccessible" });
    expect(ops.etatRetenu(ref, { ...etat, revision: 5 })).toEqual({ cas: "revision", actuelle: 5 });
    expect(ops.texteRetenu(ref, { cas: "revision", actuelle: 5 })).toBe("Le jeu a changé dans GeoData (révision 3 retenue le 22.12.2026, maintenant 5) : relisez-le à la révision actuelle.");
    const plusPrete = ops.etatRetenu({ ...ref, couches: [...ref.couches, { coucheId: "voirie-p118", versionId: "v2", objets: 10 }] }, etat);
    expect(plusPrete).toEqual({ cas: "couches", lignes: [ops.ligneCouche(etat.couches[2]!)] });
    expect(ops.etatRetenu({ ...ref, couches: [{ coucheId: "x", versionId: "v", objets: 1 }] }, etat)).toEqual({ cas: "couches", lignes: ["Couche retirée du jeu"] });
    expect(ops.etatRetenu(ref, etat)).toEqual({ cas: "a-jour" });
    expect(ops.texteRetenu(ref, { cas: "a-jour" })).toBe("À jour : révision 3 retenue le 22.12.2026, 2 couches.");
  });
  it("passer à la révision actuelle : couches retenues encore présentes et prêtes seulement", () => {
    expect(ops.couchesRevisionActuelle({ ...ref, couches: [...ref.couches, { coucheId: "voirie-p118", versionId: "v2", objets: 1 }] }, etat).map((c) => c.coucheId))
      .toEqual([V.id, "bati-cadastre"]);
  });
});

const retenue = (p: Partial<Parameters<typeof CarteRetenue>[0]> = {}) => renderToStaticMarkup(createElement("ul", null, createElement(CarteRetenue, {
  reference: ref, lecture: { etat: "prete", valeur: etat }, enCours: false, annonce: null, importe: null, relire: () => {}, passer: () => {}, retirer: () => {}, ...p,
}))).replace(/&#x27;/g, "'");
const boutons = (h: string) => [...h.matchAll(/<button type="button"( disabled="")?><svg[^>]*data-tabler-icon="([a-z-]+)"/g)].map((m) => `${m[2]}${m[1] ? " (désactivé)" : ""}`);

describe("T12-5b · carte d'un jeu retenu", () => {
  it("à jour : relire les objets, retirer ; pas de changement de révision proposé", () => {
    const h = retenue();
    expect(h).toContain("Voirie et bâti · P.118");
    expect(boutons(h)).toEqual(["file-search", "trash"]);
  });
  it("révision changée : « Passer à la révision actuelle » à côté de « Relire les objets », geste explicite seulement", () => {
    const h = retenue({ lecture: { etat: "prete", valeur: { ...etat, revision: 5 } } });
    expect(boutons(h)).toEqual(["file-search (désactivé)", "arrow-forward-up", "trash"]);
    expect(h).toContain("Passer à la révision actuelle");
  });
  it("jeu non accessible : ni nom ni identifiant affichés", () => {
    for (const h of [retenue({ lecture: { etat: "prete", valeur: null } }), retenue({ reference: { ...ref, nom: undefined } })]) {
      expect(h).toContain("Jeu de contexte non accessible");
      expect(h).not.toContain("Voirie et bâti");
      expect(h).not.toContain(ref.jeuId);
      expect(boutons(h)).toEqual(["file-search (désactivé)", "trash"]);
    }
  });
  it("relecture impossible (réseau) : dite comme telle, jamais « supprimé »", () => {
    const h = retenue({ lecture: { etat: "erreur" } });
    expect(h).toContain("Relecture du jeu impossible pour le moment.");
    expect(h).not.toContain("n'existe plus");
  });
});

describe("T12-5b · textes traduits en anglais", () => {
  it("aucun texte produit ne reste en français", () => {
    const t = new Traducteur(en as Record<string, string>);
    const textes = [
      "Jeu de contexte non accessible", ops.texteRetenu(ref, { cas: "inaccessible" }), ops.texteRetenu(ref, { cas: "revision", actuelle: 5 }),
      ops.texteRetenu(ref, { cas: "couches", lignes: [] }), ops.texteRetenu(ref, { cas: "a-jour" }), ops.texteRetenu({ ...ref, couches: [ref.couches[0]!] }, { cas: "a-jour" }),
      "Couche retirée du jeu", "Relire les objets", "Passer à la révision actuelle", "Retirer de l'étude", "Retenus dans l'étude", "Objets relus",
      "Relecture du jeu dans GeoData…", "Relecture du jeu impossible pour le moment.",
      "Aucune couche retenue n'est prête à la révision actuelle : rien n'a été importé.",
      "Import terminé : 2 couches, 12 objets, avec leur provenance. Référence non retenue : l'étude garde 10 jeux au plus.",
    ];
    const restes = textes.filter((s) => { const r = t.traduire(s); return r === s || /[éèàùôê]|\b(de|le|la|les|du|des|une?|sur|couches?|objets?|prêtes?|jeu|étude|révision)\b/.test(r); });
    expect(restes.map((s) => `${s} ⇒ ${t.traduire(s)}`)).toEqual([]);
  });
});

describe("T12-5 · revue E-27 (P2-a, P2-b)", () => {
  it("titre de l'import : un seul gabarit, en heure suisse quel que soit le fuseau du navigateur", () => {
    expect(ops.heureSuisse("2026-12-22T23:30:00Z")).toBe("23.12.2026 00:30");
    expect(ops.heureSuisse("2026-07-01T10:05:00Z")).toBe("01.07.2026 12:05");
    expect(ops.heureSuisse("illisible")).toBe("illisible");
    expect(ops.titreImport("2026-12-22T06:00:00Z", 3)).toBe("Importé le 22.12.2026 07:00 (heure suisse) · révision 3");
    const t = new Traducteur(en as Record<string, string>);
    expect(t.traduire(ops.titreImport("2026-12-22T06:00:00Z", 3))).toBe("Imported on 22.12.2026 07:00 (Swiss time) · revision 3");
  });
  it("aucun symbole Unicode dans le texte du gabarit absent (« menu GeoData », jamais ☰ ›)", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../../geodata/panneaux/MiseADisposition.tsx", import.meta.url), "utf8");
    expect(source).toContain("les crée dans le menu GeoData, rubrique Administration GeoData.");
    expect(source).not.toMatch(/[☰›]/);
  });
});

describe("T12-5b · revue E-27 (P2-a)", () => {
  it("« retenue le » : date de l'import en heure suisse, jamais la date UTC", () => {
    const ref: ContexteGeoDataStudio05 = { format: "studio05.contexte-geodata/1", jeuId: "0193f3a0-0000-7000-8000-000000000001", revision: 2,
      couches: [{ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", objets: 54 }], importeLe: "2026-12-22T23:30:00.000Z" } as ContexteGeoDataStudio05;
    expect(ops.texteRetenu(ref, { cas: "a-jour" })).toBe("À jour : révision 2 retenue le 23.12.2026, 1 couche.");
  });
});

describe("T12-8 · refus 409 d'un import : l'état retenu est relu (relecture T12, P2-1)", () => {
  /** Joue le refus avec des actions enregistrées ; la dernière lecture posée est rendue dans la carte retenue. */
  const jouer = async (err: ApiError, retenu: boolean, lu: () => Promise<typeof etat | null>) => {
    const journal: string[] = [];
    let lecture: LectureRetenu = { etat: "prete", valeur: etat };
    await traiterRefusImport(err, "retenu:" + ref.jeuId, retenu, {
      annoncer: (_c, t) => journal.push("annonce:" + t),
      poserEtat: (e) => journal.push("etat:" + e.revision),
      recompter: () => journal.push("recompter"),
      relireListe: () => journal.push("liste"),
      poserLectureRetenu: (l) => { lecture = l; journal.push("retenu:" + l.etat); },
      lireEtat: () => { journal.push("lecture"); return lu(); },
    });
    return { journal, lecture };
  };
  it("revision_conflict : la carte ne dit plus « À jour » et propose « Passer à la révision actuelle », sans rechargement", async () => {
    const avant = retenue();
    expect(avant).toContain("À jour");
    expect(avant).not.toContain("Passer à la révision actuelle");
    const { journal, lecture } = await jouer(new ApiError(409, "revision_conflict", null, { revisionCourante: 4 }), true, async () => ({ ...etat, revision: 4 }));
    expect(journal).toEqual(["annonce:Le jeu a été modifié dans GeoData depuis son ouverture : rien n'a été importé, le jeu est relu.",
      "recompter", "liste", "retenu:chargement", "lecture", "retenu:prete"]);
    const h = retenue({ lecture });
    expect(h).not.toContain("À jour");
    expect(h).toContain("Passer à la révision actuelle");
    expect(boutons(h)).toEqual(["file-search (désactivé)", "arrow-forward-up", "trash"]);
  });
  it("etat-change : l'état reçu dans le corps du refus est posé sur la carte retenue, sans nouvelle lecture", async () => {
    const corps = { ...etat, coucheIds: [etat.couches[0]!.coucheId], couches: etat.couches.map((c, i) => i === 0
      ? { ...c, etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 0, motif: "maille-non-lue" } } : c) };
    const { journal, lecture } = await jouer(new ApiError(409, "etat-change", null, corps), true, async () => { throw new Error("aucune lecture attendue"); });
    expect(journal.filter((x) => !x.startsWith("annonce:"))).toEqual(["etat:3", "retenu:prete"]);
    const h = retenue({ lecture });
    expect(h).not.toContain("À jour");
  });
  it("jeu absent à la relecture (404) : non accessible ; jeu non retenu : la carte retenue n'est pas touchée", async () => {
    const absent = await jouer(new ApiError(409, "revision_conflict", null, {}), true, async () => { throw new ApiError(404, "not_found"); });
    expect(absent.lecture).toEqual({ etat: "prete", valeur: null });
    const reseau = await jouer(new ApiError(409, "revision_conflict", null, {}), true, async () => { throw new Error("réseau"); });
    expect(reseau.lecture).toEqual({ etat: "erreur" });
    const libre = await jouer(new ApiError(409, "revision_conflict", null, {}), false, async () => ({ ...etat, revision: 4 }));
    expect(libre.journal.some((x) => x.startsWith("retenu:") || x === "lecture")).toBe(false);
  });
  it("deux lignes identiques dans une carte retenue : clés par rang, sans doublon", () => {
    const h = retenue({ reference: { ...ref, couches: [{ coucheId: "x", versionId: "v", objets: 1 }, { coucheId: "y", versionId: "v", objets: 1 }] } });
    expect(h.match(/Couche retirée du jeu/g)).toHaveLength(2);
  });
});
