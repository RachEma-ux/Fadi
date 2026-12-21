import { describe, expect, it } from "vitest";
import { verifierModele } from "./archive.js";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "./commandes/index.js";
import { pdfVue } from "./documents/rendu-pdf.js";
import { svgVue } from "./documents/rendu-svg.js";
import { genererVue, lireParamsVue } from "./documents/vues.js";
import { csvTableau, genererTableau, rapportQuantitesHtml } from "./documents/tableaux.js";
import { csvQuantites, dxfNiveau } from "./echanges/plan.js";
import { modeleVide, objetsDeClasse, type ModeleAtelier, type Occurrence } from "./modele.js";
import { lireNoyauAscenseur, murBordeGaine } from "./noyaux-ascenseur.js";
import { copierSelection } from "./presse-papiers.js";
import { detailsTrousDalles, quantites } from "./quantites.js";
import { m, pt } from "./unites.js";

const rect = (x: number, y: number, w: number, h: number) => [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)];
const trou = rect(2, 2, 2, 2);
const autre = rect(7, 7, 1, 1);
const lot = (etat: ModeleAtelier, requestId: string, ...commands: Commande[]) =>
  appliquerLot(etat, { requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands });

const exemple = () => {
  const etat = lot(modeleVide(), "temoin",
    ...[0, 1, 2].map((i) => ({ type: "niveau.creer", params: { id: `n${i}`, nom: `Niveau ${i}`, elevation: i * 3, hauteur: 3 } })),
    { type: "objet.creer", params: { id: "gaine", classe: "espace", niveauId: "n0", params: { nom: "Gaine témoin", niveauHautId: "n2", polygones: [{ contour: rect(1, 1, 4, 4), trous: [] }] } } },
    { type: "mur.tracer", params: { id: "mur", niveauId: "n0", a: pt(1, 1), b: pt(5, 1), epaisseur: m(.2), hauteur: m(3) } },
    { type: "dalle.creer", params: { id: "dalle", niveauId: "n1", contour: rect(0, 0, 10, 10), trous: [trou, autre], epaisseur: m(.25) } },
    { type: "dalle.creer", params: { id: "arrivee", niveauId: "n2", contour: rect(0, 0, 10, 10), trous: [trou], epaisseur: m(.25) } }).etat;
  const empreinteContour = detailsTrousDalles(etat)[0]!.trous[0]!.empreinteContour;
  const params = { nom: "Noyau <test>", gaineId: "gaine", murIds: ["mur"], tremies: [{ dalleId: "dalle", empreinteContour }] };
  return { etat, params };
};

const enregistrer = (etat: ModeleAtelier, params: Record<string, unknown>, requestId = "noyau") =>
  lot(etat, requestId, { type: "noyau.ascenseur.enregistrer", params });
const noyau = (etat: ModeleAtelier) => objetsDeClasse(etat, "noyau:ascenseur")[0]!;

describe("LOD-6 : noyau d’ascenseur natif, aucun objet source muté", () => {
  it("crée, relit, édite, retire et annule le noyau seul", () => {
    const { etat, params } = exemple();
    const ajoute = enregistrer(etat, params);
    const n = noyau(ajoute.etat);
    expect(ajoute.effets).toMatchObject({ crees: [n.id], modifies: [], supprimes: [] });
    for (const id of Object.keys(etat.objets)) expect(ajoute.etat.objets[id]).toBe(etat.objets[id]);
    expect(lireNoyauAscenseur(ajoute.etat, n)).toMatchObject({ evalue: true, gaine: { id: "gaine" }, murs: [{ id: "mur" }], tremies: [{ dalle: { id: "dalle" } }] });
    const relu = verifierModele(JSON.parse(JSON.stringify(ajoute.etat)));
    expect(relu.ok).toBe(true);
    if (relu.ok) expect(noyau(relu.modele)).toEqual(n);
    const edite = enregistrer(ajoute.etat, { ...params, id: n.id, nom: "Renommé" }, "edit");
    expect(noyau(edite.etat).id).toBe(n.id);
    expect(noyau(edite.etat).params.nom).toBe("Renommé");
    expect(lot(edite.etat, "annuler", edite.inverse).etat).toEqual(ajoute.etat);
    const retire = lot(edite.etat, "retrait", { type: "noyau.ascenseur.retirer", params: { id: n.id } });
    expect(retire.etat).toEqual(etat);
    expect(lot(retire.etat, "annuler-retrait", retire.inverse).etat).toEqual(edite.etat);
  });

  it("refuse une gaine absente, un mur inconnu, une dalle d’arrivée, une association répétée ou un contournement de commande", () => {
    const { etat, params } = exemple();
    const avant = JSON.stringify(etat);
    const refus = [
      { ...params, gaineId: "introuvable" },
      { ...params, murIds: ["introuvable"] },
      { ...params, tremies: [{ ...params.tremies[0]!, dalleId: "arrivee" }] },
      { ...params, tremies: [{ ...params.tremies[0]!, empreinteContour: "introuvable" }] },
      { ...params, tremies: [...params.tremies, ...params.tremies] },
    ];
    for (const p of refus) expect(() => enregistrer(etat, p)).toThrow();
    expect(JSON.stringify(etat)).toBe(avant);
    const dalleHorsGaine = lot(etat, "decalage-vertical", { type: "objet.modifier", params: { id: "dalle", params: { decalageBase: m(10) } } }).etat;
    expect(() => enregistrer(dalleHorsGaine, params)).toThrow(/attestés/);
    expect(() => lot(etat, "contournement", { type: "objet.creer", params: { classe: "noyau:ascenseur", niveauId: "n0", params } })).toThrow(/commande dédiée/);
    const ajoute = enregistrer(etat, params).etat;
    expect(() => enregistrer(ajoute, params, "deuxieme-noyau")).toThrow(/ambigu/);
    expect(copierSelection(ajoute, [noyau(ajoute).id]).objets).toEqual([]);
    // Copier le noyau seul, répéter ou dupliquer le niveau ne le copie pas : ses liens ne suivraient pas (P2 Codex #817).
    const copie = lot(ajoute, "copie-noyau", { type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: [noyau(ajoute).id] });
    expect(objetsDeClasse(copie.etat, "noyau:ascenseur")).toHaveLength(1);
    const duplique = lot(ajoute, "duplique", { type: "niveau.dupliquer", params: { source: "n0", id: "n0bis", nom: "Copie", elevation: 9 } });
    expect(objetsDeClasse(duplique.etat, "noyau:ascenseur")).toEqual([noyau(ajoute)]);
    expect(lireNoyauAscenseur(duplique.etat, noyau(duplique.etat))).toMatchObject({ evalue: true });
  });

  it("copie avec sa gaine, ses murs et ses dalles : chaque lien est remappé, sinon pas de copie (LOD-6, remappage)", () => {
    const { etat, params } = exemple();
    const ajoute = enregistrer(etat, params).etat;
    const source = noyau(ajoute);
    const tout = [source.id, "gaine", "mur", "dalle"];
    const r = lot(ajoute, "copie-complete", { type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: tout });
    const noyaux = objetsDeClasse(r.etat, "noyau:ascenseur");
    expect(noyaux).toHaveLength(2);
    const copie = noyaux.find((n) => n.id !== source.id)!;
    expect(r.effets.crees).toContain(copie.id);
    expect(noyau(r.etat)).toEqual(source);
    const { gaineId, murIds, tremies } = copie.params;
    expect([gaineId, ...murIds, ...tremies.map((t) => t.dalleId)].some((id) => tout.includes(id))).toBe(false);
    expect(r.etat.objets[gaineId]?.classe).toBe("espace");
    expect(copie.niveauId).toBe(r.etat.objets[gaineId]?.niveauId);
    const dalleCopiee = detailsTrousDalles(r.etat).find((d) => d.dalleId === tremies[0]!.dalleId)!;
    expect(tremies[0]!.empreinteContour).toBe(dalleCopiee.trous[0]!.empreinteContour);
    expect(tremies[0]!.empreinteContour).not.toBe(params.tremies[0]!.empreinteContour);
    expect(copie.params.nom).toBe(source.params.nom);
    expect(lireNoyauAscenseur(r.etat, copie)).toMatchObject({ evalue: true, gaine: { id: gaineId }, murs: [{ id: murIds[0] }], tremies: [{ dalle: { id: tremies[0]!.dalleId } }] });
    expect(lireNoyauAscenseur(r.etat, source)).toMatchObject({ evalue: true });
    expect(verifierModele(JSON.parse(JSON.stringify(r.etat))).ok).toBe(true);
    expect(lot(r.etat, "annuler-copie", r.inverse).etat).toEqual(ajoute);
    // Il manque un lien (mur, dalle ou gaine) : aucune copie du noyau, ni vers la source ni partielle.
    for (const manque of ["gaine", "mur", "dalle"]) {
      const partielle = lot(ajoute, `sans-${manque}`, { type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: tout.filter((id) => id !== manque) });
      expect(objetsDeClasse(partielle.etat, "noyau:ascenseur")).toEqual([source]);
    }
    // Contour de trémie ambigu dans la dalle source : pas de copie.
    const ambigu = { ...ajoute, objets: { ...ajoute.objets, dalle: { ...ajoute.objets["dalle"]!, params: { ...(ajoute.objets["dalle"] as Occurrence<"dalle">).params, trous: [trou, trou] } } as Occurrence<"dalle"> } };
    expect(objetsDeClasse(lot(ambigu, "ambigu", { type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: tout }).etat, "noyau:ascenseur")).toHaveLength(1);
  });

  it("jamais de noyau copié non attestable : niveau cible, sélection répétée, niveau dupliqué (revue de B sur #847)", () => {
    const { etat, params } = exemple();
    const ajoute = enregistrer(etat, params).etat;
    const source = noyau(ajoute);
    const tout = [source.id, "gaine", "mur", "dalle"];
    // Copie vers un autre niveau : gaine et dalle sur le même niveau, traversée incohérente, donc pas de copie du noyau.
    const cible = lot(ajoute, "copie-n1", { type: "transformer.copier", params: { dx: 20, dy: 0, niveauCible: "n1" }, cibles: tout });
    expect(objetsDeClasse(cible.etat, "noyau:ascenseur")).toEqual([source]);
    expect(cible.effets.crees).toHaveLength(3);
    for (const id of cible.effets.crees) expect(cible.etat.objets[id]).toBeDefined();
    expect(lot(cible.etat, "annuler-n1", cible.inverse).etat).toEqual(ajoute);
    // Le même noyau sélectionné deux fois : une seule copie, évaluée.
    const double = lot(ajoute, "copie-double", { type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: [source.id, ...tout] });
    const noyaux = objetsDeClasse(double.etat, "noyau:ascenseur");
    expect(noyaux).toHaveLength(2);
    for (const n of noyaux) expect(lireNoyauAscenseur(double.etat, n).evalue).toBe(true);
    // Source non évaluée (mur éloigné de la gaine) : ni la copie ni le niveau dupliqué ne créent de noyau.
    const deplace = lot(ajoute, "eloigner", { type: "objet.modifier", params: { id: "mur", params: { a: pt(100, 100), b: pt(104, 100) } } }).etat;
    expect(lireNoyauAscenseur(deplace, source).evalue).toBe(false);
    expect(objetsDeClasse(lot(deplace, "copie-non-evalue", { type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: tout }).etat, "noyau:ascenseur")).toHaveLength(1);
    const duplique = lot(deplace, "dupliquer", { type: "niveau.dupliquer", params: { source: "n0", id: "n9", nom: "Niveau copié", elevation: 20 } });
    expect(objetsDeClasse(duplique.etat, "noyau:ascenseur")).toEqual([noyau(deplace)]);
    expect(Object.values(duplique.etat.objets).filter((o) => o.niveauId === "n9").length).toBeGreaterThan(0);
    // Niveau dupliqué depuis une source évaluée : les dalles traversées ne suivent pas, donc pas de noyau non plus.
    expect(objetsDeClasse(lot(ajoute, "dupliquer-evalue", { type: "niveau.dupliquer", params: { source: "n0", id: "n9", nom: "Niveau copié", elevation: 20 } }).etat, "noyau:ascenseur")).toEqual([source]);
  });

  it("un mur hors de la gaine laisse le noyau non évalué, comme dans l’inspecteur (P2 de Dot sur #817)", () => {
    const { etat, params } = exemple();
    const loin = lot(etat, "mur-loin", { type: "mur.tracer", params: { id: "loin", niveauId: "n0", a: pt(100, 100), b: pt(104, 100), epaisseur: m(.2), hauteur: m(3) } }).etat;
    const gaine = loin.objets["gaine"] as Occurrence<"espace">;
    expect(murBordeGaine(loin.objets["mur"] as Occurrence<"mur">, gaine)).toBe(true);
    expect(murBordeGaine(loin.objets["loin"] as Occurrence<"mur">, gaine)).toBe(false);
    expect(() => enregistrer(loin, { ...params, murIds: ["mur", "loin"] })).toThrow(/attestés/);
    // Un noyau déjà enregistré dont le mur s'éloigne de la gaine redevient non évalué.
    const ajoute = enregistrer(loin, params).etat;
    const n = noyau(ajoute);
    const deplace = lot(ajoute, "eloigner", { type: "objet.modifier", params: { id: "mur", params: { a: pt(100, 100), b: pt(104, 100) } } }).etat;
    const lu = lireNoyauAscenseur(deplace, n);
    expect(lu.evalue).toBe(false);
    expect(lu.murs).toEqual([]);
  });

  it("un mur borde la gaine par sa face réelle, pas par une marge de pleine épaisseur (revue de Dot sur #817)", () => {
    const gaine = exemple().etat.objets["gaine"] as Occurrence<"espace">;
    const mur = (y: number, alignement: "gauche" | "axe" | "droite") =>
      ({ params: { a: pt(1, y), b: pt(5, y), epaisseur: m(.2), hauteur: m(3), niveauHautId: null, alignement, exterieur: false, nom: null } }) as Pick<Occurrence<"mur">, "params">;
    // Témoin de Dot : bord y = 1, mur de 0,20 m centré sur y = 0,85 → face à 0,95, à 5 cm de la gaine : refusé.
    expect(murBordeGaine(mur(.85, "axe"), gaine)).toBe(false);
    // Contact réel face contre bord : axe à 0,90, face à 1,00.
    expect(murBordeGaine(mur(.9, "axe"), gaine)).toBe(true);
    // Mur non centré, axe à 0,80 : la face gauche (alignement droite) touche le bord, l'autre sens s'en éloigne.
    expect(murBordeGaine(mur(.8, "droite"), gaine)).toBe(true);
    expect(murBordeGaine(mur(.8, "gauche"), gaine)).toBe(false);
  });

  it("un mur détaché à l'intérieur de la gaine ne la borde pas ; le contact réel reste accepté (second P2 de Dot sur #817)", () => {
    const { etat, params } = exemple();
    // Témoin de Dot : gaine [1,5]×[1,5] sur n0, axe (2,4)→(4,4), 0,20 m, à 0,90 m du bord le plus proche.
    const interieur = lot(etat, "mur-interieur", { type: "mur.tracer", params: { id: "dedans", niveauId: "n0", a: pt(2, 4), b: pt(4, 4), epaisseur: m(.2), hauteur: m(3) } }).etat;
    const gaine = interieur.objets["gaine"] as Occurrence<"espace">;
    expect(murBordeGaine(interieur.objets["dedans"] as Occurrence<"mur">, gaine)).toBe(false);
    expect(murBordeGaine(interieur.objets["mur"] as Occurrence<"mur">, gaine)).toBe(true);
    expect(() => enregistrer(interieur, { ...params, murIds: ["dedans"] })).toThrow(/attestés/);
    // Un lien déjà enregistré est relu : son mur déplacé à l'intérieur sans contact laisse le noyau non évalué.
    const ajoute = enregistrer(interieur, params).etat;
    const n = noyau(ajoute);
    expect(lireNoyauAscenseur(ajoute, n).evalue).toBe(true);
    const deplace = lot(ajoute, "rentrer", { type: "objet.modifier", params: { id: "mur", params: { a: pt(2, 4), b: pt(4, 4) } } }).etat;
    const lu = lireNoyauAscenseur(deplace, n);
    expect(lu.evalue).toBe(false);
    expect(lu.murs).toEqual([]);
  });

  it("retrouve le contour réordonné, mais ne remplace pas automatiquement un lien disparu", () => {
    const { etat, params } = exemple();
    const ajoute = enregistrer(etat, params).etat;
    const change = (a: ModeleAtelier, ...trous: typeof trou[]) => lot(a, "changements", {
      type: "objet.modifier", params: { id: "dalle", params: { trous } },
    }).etat;
    const reordonne = change(ajoute, autre, trou);
    expect(lireNoyauAscenseur(reordonne, noyau(reordonne)).evalue).toBe(true);
    const deplace = change(reordonne, autre, rect(2.2, 2.2, 2, 2));
    expect(lireNoyauAscenseur(deplace, noyau(deplace))).toMatchObject({ evalue: false, tremies: [] });
    const relu = verifierModele(JSON.parse(JSON.stringify(deplace)));
    expect(relu.ok).toBe(true);
    if (relu.ok) expect(noyau(relu.modele).params.tremies).toEqual(params.tremies);
  });

  it("ne change ni les métrés ni les sorties CSV/DXF ; seul le rapport HTML ajoute le détail", () => {
    const { etat, params } = exemple();
    const projet = { nom: "Témoin fictif", code: "L6" };
    const ajoute = enregistrer(etat, params).etat;
    expect(quantites(ajoute)).toEqual(quantites(etat));
    expect(csvQuantites(ajoute)).toBe(csvQuantites(etat));
    expect(csvTableau(genererTableau(ajoute, "synthese"))).toBe(csvTableau(genererTableau(etat, "synthese")));
    expect(dxfNiveau(ajoute, "n0")).toBe(dxfNiveau(etat, "n0"));
    const paramsVue = lireParamsVue(etat, { type: "plan", niveauId: "n0", titre: "Comparatif", echelle: 50 });
    const avantVue = genererVue(etat, paramsVue), apresVue = genererVue(ajoute, paramsVue);
    expect(svgVue(apresVue, 1)).toBe(svgVue(avantVue, 1));
    expect(pdfVue(apresVue, 1)).toEqual(pdfVue(avantVue, 1));
    expect(rapportQuantitesHtml(etat, projet, 1)).not.toContain("Noyaux d’ascenseur");
    expect(rapportQuantitesHtml(ajoute, projet, 1)).toMatch(/Noyaux d’ascenseur[\s\S]+Noyau &lt;test&gt;[\s\S]+non évaluée/);
  });
});
