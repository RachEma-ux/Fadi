/**
 * GEO-OSM · rendu de la rubrique « Contexte OpenStreetMap (lu à l'emprise) » et de sa légende (maquette visée le
 * 22.12.2026, retouches 1 à 4). Lectures synthétiques, identifiées comme telles.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MOTIFS_OSM } from "@parcours/geodata-model";
import type { LectureOsmRecue, MailleOsmRecue } from "../client";
import { apresEchecOsm, batiEnVolume, constatOsm, delaiReprise, doitLire, ESSAIS_OSM_MAX, ROLES_OSM, rolesOsmPresents, droiteLegendeOsm, ETAT_OSM_INITIAL, nonEvaluees, polygonesNonEvalues, resumeCourtOsm, resumeOsm, resumeRubriqueOsm, suiteEchecOsm, TEXTE_CONFIDENTIALITE_OSM, type EtatCoucheOsm } from "../contexte-osm-ops";
import { CarteCoucheOsm, commandeCarteOsm, LegendeOsm, RACCOURCIS_CARTE_OSM, RubriqueContexteOsm } from "./ContexteOsm";

const maille = (m: string, x: Partial<MailleOsmRecue> = {}): MailleOsmRecue => ({
  maille: m, etat: "lue", motif: null, cache: false, baseOsm: "2026-12-22T03:00:00Z", lueLe: "2026-12-22T03:12:00Z", nbObjets: 1, ecartes: 0, perimee: false, ...x,
});
const MAILLES = ["-732_3369", "-731_3369", "-730_3369", "-732_3370", "-731_3370", "-730_3370", "-732_3371", "-731_3371", "-730_3371"];
const lecture = (mailles: MailleOsmRecue[], x: Partial<LectureOsmRecue> = {}): LectureOsmRecue => ({
  couche: "voirie", coucheId: "osm-emprise-voirie", bloc: [-7.32, 33.69, -7.29, 33.72], mailles, sitePriveActif: false, fournisseurConfigure: true,
  budget: { faites: 12, parJour: 50 }, attribution: "© contributeurs OpenStreetMap (ODbL)",
  fiche: { etat: "valide", cle: "osm-contexte-emprise", empreinte: "a".repeat(64), mention: "Contenu OpenStreetMap, non vérifié", motif: null },
  liens: { copyright: "https://www.openstreetmap.org/copyright", correction: "https://www.openstreetmap.org/fixthemap" },
  objets: { type: "FeatureCollection", features: [{ type: "Feature", id: "w1", geometry: null, properties: { highway: "primary", classe: "principale" } }] }, ...x,
});
const etat = (x: Partial<EtatCoucheOsm> = {}): EtatCoucheOsm => ({ ...ETAT_OSM_INITIAL, active: true, ...x });
/** Carte dépliée (le repli par défaut a ses propres témoins, plus bas). */
const AUTRES = { vegetation: ETAT_OSM_INITIAL, eau: ETAT_OSM_INITIAL };
const rendre = (p: Parameters<typeof CarteCoucheOsm>[0]) => renderToStaticMarkup(createElement(CarteCoucheOsm, { deplie: true, ...p }));
const rien = () => undefined;

describe("GEO-OSM, carte d'une couche", () => {
  it("résumé d'une ligne, détail plié par défaut, attribution liée à la page de droits d'auteur", () => {
    const html = rendre({ couche: "voirie", etat: etat({ lecture: lecture(MAILLES.map((m, k) => maille(m, { cache: k < 4 }))) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain("9 zones lues sur 9, dont 4 en cache ; 1 objet.");
    expect(html).not.toContain("data-gd-osm-detail-ouvert");
    expect(html).not.toContain("Budget du jour");
    expect(html).toContain('href="https://www.openstreetmap.org/copyright"');
    expect(html).toContain("© contributeurs OpenStreetMap (ODbL)");
    expect(html).toContain('href="https://www.openstreetmap.org/fixthemap"');
    expect(html).toContain("Retirer de la carte");
  });

  it("détail déplié : base, dates, écartés, confidentialité exacte, budget", () => {
    const html = rendre({ couche: "voirie", etat: etat({ lecture: lecture(MAILLES.map((m) => maille(m))) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien, detailOuvert: true });
    expect(html).toContain("Base OpenStreetMap : 22.12.2026 04:00 (heure suisse).");
    expect(html).toContain("Requêtes de votre espace aujourd&#x27;hui : 12 (quota commun du fournisseur : 50 par jour, remis à zéro à minuit, heure suisse).");
    expect(html).toContain("communs à tous les comptes. Un compte peut apprendre");
    expect(html).toContain(TEXTE_CONFIDENTIALITE_OSM);
  });

  it("carte dépliée : tout état « Non évaluée » est visible, avec son motif et ses zones hachurées", () => {
    const l = lecture([...MAILLES.slice(0, 7).map((m) => maille(m)), maille(MAILLES[7]!, { etat: "non-evaluee", motif: MOTIFS_OSM.budget, nbObjets: 0 }), maille(MAILLES[8]!, { etat: "non-evaluee", motif: MOTIFS_OSM.budget, nbObjets: 0 })]);
    const html = rendre({ couche: "voirie", etat: etat({ lecture: l }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain(`Non évaluée : ${MOTIFS_OSM.budget} (2 zones hachurées sur la carte)`);
    expect(nonEvaluees(l)).toEqual([{ motif: MOTIFS_OSM.budget, mailles: 2 }]);
    expect(polygonesNonEvalues(l)).toHaveLength(2);
  });

  it("site privé actif, carte dépliée : le bouton « Lire par emprise anonymisée » et le texte exact", () => {
    const l = lecture(MAILLES.map((m) => maille(m, { etat: "non-evaluee", motif: MOTIFS_OSM.sitePrive, nbObjets: 0 })), { sitePriveActif: true });
    const html = rendre({ couche: "bati", etat: etat({ lecture: l }), zoom: 15, sitePriveActif: true, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain("Lire par emprise anonymisée");
    expect(html).toContain("Site privé actif : aucune lecture automatique.");
    expect(html).toContain(TEXTE_CONFIDENTIALITE_OSM);
    expect(html).toContain('data-tabler="world"');
  });

  it("zoom insuffisant : le résumé le dit et aucune lecture n'est demandée", () => {
    expect(resumeOsm("bati", etat(), 14)).toBe("Visible à partir du zoom 15.");
    expect(doitLire("bati", etat(), 14, [-7.32, 33.69, -7.29, 33.72])).toBe(false);
    expect(doitLire("bati", etat(), 15, [-7.32, 33.69, -7.29, 33.72])).toBe(true);
    expect(doitLire("voirie", etat({ lecture: lecture([]) }), 14, [-7.32, 33.69, -7.29, 33.72])).toBe(false);
  });

  it("après un échec, seule une nouvelle vue ou la levée de la garde autorise la lecture directe", () => {
    const vue = [-7.32, 33.69, -7.29, 33.72];
    const echec = apresEchecOsm(etat(), "Réseau indisponible", vue, "vue");
    expect(doitLire("voirie", echec, 14, vue)).toBe(false);
    expect(doitLire("voirie", echec, 14, [-7.29, 33.69, -7.26, 33.72])).toBe(true);
    expect(doitLire("voirie", { ...echec, erreur: null, echec: null }, 14, vue)).toBe(true);
  });

  it.each(["avant", "après"])("retour du réseau %s le rejet : une seule reprise avancée, sans réinitialiser le bloc", (ordre) => {
    const bloc = [-7.32, 33.69, -7.29, 33.72];
    let reseau = 0;
    const auDepart = reseau;
    if (ordre === "avant") reseau++;
    const premier = apresEchecOsm(etat(), "503", bloc, "vue", auDepart);
    expect(delaiReprise("voirie", premier, 14, reseau)).toBe(ordre === "avant" ? 0 : 2000);
    if (ordre === "après") reseau++;
    expect(delaiReprise("voirie", premier, 14, reseau)).toBe(0);
    expect(delaiReprise("voirie", { ...premier, chargement: true }, 14, reseau)).toBeNull();
    const second = apresEchecOsm(premier, "503", bloc, "vue", reseau);
    expect(delaiReprise("voirie", second, 14, reseau)).toBe(6000);
    const troisieme = apresEchecOsm(second, "503", bloc, "vue", reseau);
    expect(delaiReprise("voirie", troisieme, 14, reseau)).toBe(18000);
    const dernier = apresEchecOsm(troisieme, "503", bloc, "vue", reseau);
    expect(delaiReprise("voirie", dernier, 14, reseau + 1)).toBeNull();
    const prive = apresEchecOsm(etat(), "503", bloc, "bloc", auDepart);
    expect(delaiReprise("voirie", prive, 14, reseau)).toBeNull();
  });

  it("lecture en échec : trois reprises à délai croissant, puis arrêt ; jamais relue seule sur le même bloc", () => {
    const bloc = [-7.32, 33.69, -7.29, 33.72], ailleurs = [-7.29, 33.69, -7.26, 33.72];
    const delais: (number | null)[] = [];
    let e = etat();
    for (let i = 0; i < 6; i++) {
      e = apresEchecOsm(e, "503", bloc, "vue");
      delais.push(delaiReprise("bati", e, 15));
      expect(doitLire("bati", e, 15, bloc)).toBe(false);
    }
    expect(delais).toEqual([2000, 6000, 18000, null, null, null]);
    expect(e.echec?.essais).toBe(ESSAIS_OSM_MAX);
    expect(suiteEchecOsm(e)).toBe("Aucun nouvel essai automatique ici.");
    // Un autre bloc de la vue commence son propre cycle même après épuisement du premier.
    expect(doitLire("bati", e, 15, ailleurs)).toBe(true);
    const autreBloc = apresEchecOsm(e, "503", ailleurs, "vue");
    expect(autreBloc.echec).toEqual({ essais: 1, bloc: ailleurs.join(","), mode: "vue", reconnexions: 0 });
    expect(delaiReprise("bati", autreBloc, 15)).toBe(2000);
    expect(doitLire("bati", autreBloc, 15, ailleurs)).toBe(false);
    // Couche masquée ou vue trop éloignée : aucune reprise.
    const premier = apresEchecOsm(etat(), "503", bloc, "vue");
    expect(delaiReprise("bati", { ...premier, active: false }, 15)).toBeNull();
    expect(delaiReprise("bati", premier, 14)).toBeNull();
    // Le geste explicite d'un site privé n'est jamais rejoué sans la personne.
    expect(delaiReprise("bati", apresEchecOsm(etat(), "503", bloc, "bloc"), 15)).toBeNull();
    const carte = { couche: "bati" as const, zoom: 15, sitePriveActif: false, onBasculer: rien, onLireBloc: rien, onReessayer: rien };
    expect(rendre({ ...carte, etat: premier })).toContain("Nouvel essai automatique dans quelques secondes.");
    const arretee = rendre({ ...carte, etat: e });
    expect(arretee).toContain("Aucun nouvel essai automatique ici.");
    expect(arretee).toMatch(/aria-keyshortcuts="R" data-gd-osm-reessayer="bati"><svg[^]*Réessayer/);
    expect(rendre({ ...carte, sitePriveActif: true, etat: e })).not.toContain("data-gd-osm-reessayer");
    expect(rendre({ ...carte, etat: etat() })).not.toContain("data-gd-osm-echec");
  });

  it("rubrique : quatre couches, chacune avec sa propre icône", () => {
    const html = renderToStaticMarkup(createElement(RubriqueContexteOsm, { etats: { voirie: ETAT_OSM_INITIAL, bati: ETAT_OSM_INITIAL, ...AUTRES }, zoom: 12, sitePriveActif: false, onBasculer: rien, onLireBloc: rien, ouverte: true }));
    expect(html).toContain("Contexte OpenStreetMap (lu à l&#x27;emprise)");
    expect(html).toContain('data-tabler="road"');
    expect(html).toContain('data-tabler="building"');
    expect(html).toContain('data-tabler="tree"');
    expect(html).toContain('data-tabler="droplet"');
    expect(html).toContain("data-gd-osm-resume-court");
  });
});

describe("GEO-OSM, légende", () => {
  it("voirie par classe, avec une ligne « Classe non évaluée » à part, bâti et zones non évaluées", () => {
    const html = renderToStaticMarkup(createElement(LegendeOsm, { voirie: true, bati: true, nonEvaluees: true }));
    for (const t of ["Voie principale", "Voie secondaire", "Desserte", "Classe non évaluée", "Bâti voisin", "Zone non évaluée"]) expect(html).toContain(t);
    expect(html).toContain('data-gd-legende-voirie="non-evaluee"');
    expect(renderToStaticMarkup(createElement(LegendeOsm, { voirie: false, bati: false, nonEvaluees: false }))).toBe("");
  });

  it("attribution et liens viennent de la fiche rendue par la lecture, jamais d'une valeur du code (revue P3-1)", () => {
    const sans = renderToStaticMarkup(createElement(LegendeOsm, { voirie: true, bati: false, nonEvaluees: false }));
    expect(sans).not.toContain("data-gd-attribution-osm");
    expect(sans).not.toContain("openstreetmap.org");
    const avec = renderToStaticMarkup(createElement(LegendeOsm, { voirie: true, bati: false, nonEvaluees: false,
      attribution: "Attribution de la fiche", liens: { copyright: "https://exemple.invalid/droits", correction: "https://exemple.invalid/erreur" } }));
    expect(avec).toContain("Attribution de la fiche");
    expect(avec).toContain('href="https://exemple.invalid/droits"');
    expect(avec).toContain('href="https://exemple.invalid/erreur"');
  });
});

describe("GEO-OSM, fiche de source (règle du 22.12.2026)", () => {
  it("fiche valide : mention « non vérifié » et base OpenStreetMap des mailles lues, référence de la fiche au détail", () => {
    const html = rendre({ couche: "voirie", etat: etat({ lecture: lecture(MAILLES.map((m) => maille(m))) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien, detailOuvert: true });
    expect(html).toContain("data-gd-osm-mention");
    // Mention et base séparées par un point (captures du 22.12 : « non vérifié Base … » collés).
    expect(html).toMatch(/non vérifié\.<\/span> <span>Base OpenStreetMap du /);
    expect(html).toContain("Contenu OpenStreetMap, non vérifié");
    // Instant de la base en heure suisse (03:00 UTC = 04:00 CET), jamais en UTC brut.
    expect(html).toContain("Base OpenStreetMap du 22.12.2026 04:00 (heure suisse).");
    expect(html).toContain(`Fiche de source : osm-contexte-emprise (empreinte ${"a".repeat(12)}).`);
    expect(html).not.toContain("data-gd-osm-fiche-inactive");
  });

  it("fiche absente, invalide ou usage non couvert : couche inactive avec le motif, aucune mention ni attribution de fiche", () => {
    for (const [etatFiche, motif] of [["absente", "Fiche de source absente : connecteurs/osm-contexte-emprise.json introuvable"],
      ["invalide", "Fiche de source invalide : hôte refusé : 127.0.0.1"], ["usage-non-couvert", "Usage non couvert par la fiche de source : stockage"]] as const) {
      const l = lecture(MAILLES.map((m) => maille(m, { etat: "non-evaluee", motif, baseOsm: null, lueLe: null })), {
        fiche: { etat: etatFiche, cle: null, empreinte: null, mention: null, motif }, attribution: null, liens: null,
        objets: { type: "FeatureCollection", features: [] },
      });
      const html = rendre({ couche: "voirie", etat: etat({ lecture: l }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
      expect(html).toContain(`Couche inactive : ${motif}`);
      expect(html).not.toContain("data-gd-osm-mention");
      expect(html).toContain(`Non évaluée : ${motif} (9 zones hachurées sur la carte)`);
    }
  });
});

describe("GEO-OSM, réglage du fournisseur refusé (revue E-27, P2-3)", () => {
  it("le refus est affiché avec son motif, jamais comme « aucun fournisseur configuré »", () => {
    const motif = "Fournisseur Overpass refusé par la configuration : hôte overpass.exemple.test absent de la fiche de source.";
    const l = lecture(MAILLES.map((m) => maille(m, { etat: "non-evaluee", motif, baseOsm: null, lueLe: null })), {
      fournisseurConfigure: false, budget: { faites: 0, parJour: null }, fournisseur: { etat: "refuse", motif: "hôte overpass.exemple.test absent de la fiche de source" },
      objets: { type: "FeatureCollection", features: [] },
    });
    const html = rendre({ couche: "voirie", etat: etat({ lecture: l }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien, detailOuvert: true });
    expect(html).toContain(`Non évaluée : ${motif} (9 zones hachurées sur la carte)`);
    expect(html).toContain("Fournisseur refusé par la configuration : hôte overpass.exemple.test absent de la fiche de source.");
    expect(html).not.toContain("aucun fournisseur configuré");
  });
});

describe("GEO-OSM, règle d'or de la carte d'une couche (revue E-27, P2-5)", () => {
  const touche = (key: string, x: Partial<Parameters<typeof commandeCarteOsm>[0]> = {}) => commandeCarteOsm({ key, altKey: false, ctrlKey: false, metaKey: false, saisie: false, ...x });
  it("chaque commande a son icône et son raccourci déclaré (aria-keyshortcuts), lettres distinctes, sans Alt", () => {
    expect(Object.values(RACCOURCIS_CARTE_OSM)).toEqual(["A", "L", "F", "R"]);
    const html = rendre({ couche: "voirie", etat: etat({ active: false }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toMatch(/aria-keyshortcuts="A" data-gd-osm-basculer="voirie"><svg[^]*Ajouter à la carte/);
    expect(html).toMatch(/aria-keyshortcuts="F" data-gd-osm-detail="voirie"><svg[^]*Fiche de la couche/);
    const actif = rendre({ couche: "voirie", etat: etat({ lecture: lecture(MAILLES.map((m) => maille(m))) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(actif).toMatch(/aria-keyshortcuts="A" data-gd-osm-basculer="voirie"><svg[^]*Retirer de la carte/);
    const prive = rendre({ couche: "voirie", etat: etat({ lecture: null }), zoom: 14, sitePriveActif: true, onBasculer: rien, onLireBloc: rien });
    expect(prive).toMatch(/aria-keyshortcuts="L" data-gd-osm-lire-bloc="voirie"><svg[^]*Lire par emprise anonymisée/);
    expect(prive).toContain('aria-keyshortcuts="A L F R"');
  });
  it("la touche répond sur la carte qui a le focus, jamais avec Alt, Ctrl, Cmd ni dans un champ", () => {
    expect(touche("a")).toBe("basculer");
    expect(touche("L")).toBe("lire-bloc");
    expect(touche("f")).toBe("fiche");
    expect(touche("x")).toBeNull();
    expect(touche("a", { altKey: true })).toBeNull();
    expect(touche("a", { ctrlKey: true })).toBeNull();
    expect(touche("a", { metaKey: true })).toBeNull();
    expect(touche("a", { saisie: true })).toBeNull();
  });
});

describe("GEO-OSM, visa des captures du 22.12.2026 (repli, textes, titres, légende)", () => {
  const lues = (n: number, objets: number, nonLues = 0) => lecture([...MAILLES.slice(0, n).map((m) => maille(m)), ...MAILLES.slice(n, n + nonLues).map((m) => maille(m, { etat: "non-evaluee", motif: MOTIFS_OSM.budget, nbObjets: 0 }))],
    { objets: { type: "FeatureCollection", features: Array.from({ length: objets }, (_x, k) => ({ type: "Feature", id: `w${k}`, geometry: null, properties: { classe: "desserte" } })) } });

  it("carte pliée par défaut : titre et résumé d'une ligne seulement, raccourcis gardés", () => {
    const html = renderToStaticMarkup(createElement(CarteCoucheOsm, { couche: "voirie", etat: etat({ lecture: lues(9, 54) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Sur la carte, 54 objets.");
    expect(html).not.toContain("Retirer de la carte");
    expect(html).not.toContain("data-gd-osm-deplie");
    expect(html).toContain('aria-keyshortcuts="A L F R"');
  });

  it("rubrique pliée par défaut, avec un résumé d'une ligne par couche affichée", () => {
    const etats = { voirie: etat({ lecture: lues(9, 54) }), bati: etat({ lecture: lecture(MAILLES.map((m) => maille(m, { etat: "non-evaluee", motif: MOTIFS_OSM.budget, nbObjets: 0 }))) }), ...AUTRES };
    const html = renderToStaticMarkup(createElement(RubriqueContexteOsm, { etats, zoom: 15, sitePriveActif: false, onBasculer: rien, onLireBloc: rien }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('id="gd-categorie-contexte-osm"');
    expect(html).toContain("Voirie : sur la carte, 54 objets · Bâti voisin : non évaluée");
    const vide = renderToStaticMarkup(createElement(RubriqueContexteOsm, { etats: { voirie: ETAT_OSM_INITIAL, bati: ETAT_OSM_INITIAL, ...AUTRES }, zoom: 15, sitePriveActif: false, onBasculer: rien, onLireBloc: rien }));
    expect(vide).toContain("Aucune couche affichée.");
  });

  it("résumés accordés : 0 et 1 au singulier, « zones » et jamais « maille(s) »", () => {
    expect(resumeOsm("voirie", etat({ lecture: lues(1, 1, 8) }), 14)).toBe("1 zone lue sur 9, dont 0 en cache ; 1 objet.");
    expect(resumeOsm("voirie", etat({ lecture: lues(9, 0) }), 14)).toBe("9 zones lues sur 9, dont 0 en cache ; 0 objet.");
    expect(resumeOsm("voirie", etat({ lecture: lues(9, 2) }), 14)).toBe("9 zones lues sur 9, dont 0 en cache ; 2 objets.");
    expect(resumeCourtOsm("voirie", etat({ lecture: lues(9, 1) }), 14)).toBe("Sur la carte, 1 objet.");
    expect(resumeCourtOsm("voirie", etat({ lecture: lues(8, 3, 1) }), 14)).toBe("Sur la carte, 3 objets ; 1 zone non évaluée.");
    expect(resumeCourtOsm("voirie", etat({ lecture: lues(7, 3, 2) }), 14)).toBe("Sur la carte, 3 objets ; 2 zones non évaluées.");
    expect(resumeCourtOsm("voirie", etat({ lecture: lues(0, 0, 9) }), 14)).toBe(`Non évaluée : ${MOTIFS_OSM.budget}`);
    expect(resumeCourtOsm("voirie", etat({ active: false }), 14)).toBe("Non affichée.");
    const une = renderToStaticMarkup(createElement(CarteCoucheOsm, { couche: "voirie", etat: etat({ lecture: lues(8, 3, 1) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien, deplie: true, detailOuvert: true }));
    expect(une).toContain("(1 zone hachurée sur la carte)");
    expect(une).toContain("Bloc de 3 × 3 zones");
    for (const html of [une, renderToStaticMarkup(createElement(LegendeOsm, { voirie: true, bati: true, nonEvaluees: true }))]) {
      expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/maille|grisée/i);
    }
    expect(Object.values(MOTIFS_OSM).join(" ")).not.toMatch(/maille/i);
  });

  it("site privé actif : « aucune lecture automatique », qui ne contredit pas des zones lues", () => {
    expect(MOTIFS_OSM.sitePrive).toBe("Site privé actif : aucune lecture automatique.");
    expect(resumeCourtOsm("voirie", etat({ lecture: null }), 14, true)).toBe("Site privé actif : aucune lecture automatique.");
    const html = rendre({ couche: "voirie", etat: etat({ lecture: lues(9, 54) }), zoom: 14, sitePriveActif: true, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain("Site privé actif : aucune lecture automatique.");
    expect(html).not.toContain("rien n&#x27;est lu");
    expect(resumeRubriqueOsm({ voirie: etat({ lecture: null }), bati: ETAT_OSM_INITIAL, ...AUTRES }, 14, true)).toBe("Voirie : site privé, aucune lecture automatique");
  });

  it("titre aligné à gauche contre son icône : pastille « Sur la carte » hors du bouton de repli", () => {
    const html = rendre({ couche: "voirie", etat: etat({ lecture: lues(9, 54) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toMatch(/<button[^>]*data-gd-osm-plier="voirie"[^>]*>.*data-tabler="road".*<strong>Voirie \(OpenStreetMap\)<\/strong><\/button><span class="gd-badge">Sur la carte<\/span>/);
  });

  it("attribution sous le titre de la rubrique dès qu'une couche affichée a été lue, même rubrique pliée", () => {
    const rubrique = (etats: Parameters<typeof RubriqueContexteOsm>[0]["etats"]) => renderToStaticMarkup(createElement(RubriqueContexteOsm, { etats, zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien }));
    const pliee = rubrique({ voirie: etat({ lecture: lues(9, 54) }), bati: ETAT_OSM_INITIAL, ...AUTRES });
    expect(pliee).toContain('aria-expanded="false"');
    expect(pliee).toMatch(/data-gd-entete-categorie="contexte-osm">.*<\/button><div data-gd-osm-attribution-rubrique="true"><p[^>]*data-gd-attribution-osm/);
    expect(pliee).toContain("© contributeurs OpenStreetMap (ODbL)");
    expect(pliee).toContain('href="https://www.openstreetmap.org/copyright"');
    // Rien d'affiché, ou couche retirée de la carte : aucune donnée OSM montrée, aucune attribution.
    expect(rubrique({ voirie: ETAT_OSM_INITIAL, bati: ETAT_OSM_INITIAL, ...AUTRES })).not.toContain("data-gd-attribution-osm");
    expect(rubrique({ voirie: etat({ active: false, lecture: lues(9, 54) }), bati: ETAT_OSM_INITIAL, ...AUTRES })).not.toContain("data-gd-attribution-osm");
  });

  it("site privé : « Lire par emprise anonymisée » reste visible sur la carte pliée quand le geste est attendu", () => {
    const l = lecture(MAILLES.map((m) => maille(m, { etat: "non-evaluee", motif: MOTIFS_OSM.sitePrive, nbObjets: 0 })), { sitePriveActif: true });
    const pliee = renderToStaticMarkup(createElement(CarteCoucheOsm, { couche: "voirie", etat: etat({ lecture: l }), zoom: 14, sitePriveActif: true, onBasculer: rien, onLireBloc: rien }));
    expect(pliee).toContain('aria-expanded="false"');
    expect(pliee).toContain('data-gd-osm-lire-bloc="voirie"');
    expect(pliee).not.toContain("data-gd-osm-deplie");
    // Bloc entièrement lu : plus de geste attendu, la carte pliée n'a que son résumé.
    const lu = renderToStaticMarkup(createElement(CarteCoucheOsm, { couche: "voirie", etat: etat({ lecture: lues(9, 54) }), zoom: 14, sitePriveActif: true, onBasculer: rien, onLireBloc: rien }));
    expect(lu).not.toContain("data-gd-osm-lire-bloc");
    // Hors site privé, jamais de bouton de lecture sur la carte pliée.
    expect(renderToStaticMarkup(createElement(CarteCoucheOsm, { couche: "voirie", etat: etat({ lecture: l }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien }))).not.toContain("data-gd-osm-lire-bloc");
  });

  it("légende : toujours à gauche des barres d'outils de la carte, même déplacées", () => {
    const carte = { left: 0, right: 1280 };
    // Barre d'outils (1229-1270) et barre de recherche à sa gauche (1180-1219) : la légende finit avant 1180.
    expect(droiteLegendeOsm(carte, [{ left: 1229, right: 1270 }, { left: 1180, right: 1219 }])).toBe(108);
    // Téléphone 390 px : barres en 290-330 et 339-379.
    expect(droiteLegendeOsm({ left: 0, right: 390 }, [{ left: 339, right: 379 }, { left: 290, right: 330 }])).toBe(108);
    // Une barre glissée dans la moitié gauche (sous le panneau) n'est pas un obstacle ; sans barre, marge de 12 px.
    expect(droiteLegendeOsm(carte, [{ left: 20, right: 60 }])).toBe(12);
    expect(droiteLegendeOsm(carte, [])).toBe(12);
  });
});

describe("E34, couleurs, légende et volumes du contexte OpenStreetMap", () => {
  const objets = (features: unknown[]) => ({ type: "FeatureCollection", features }) as LectureOsmRecue["objets"];
  const lire = (l: LectureOsmRecue, features: unknown[]) => etat({ lecture: { ...l, objets: objets(features) } });
  const toutes = lecture(MAILLES.map((m) => maille(m))), manquante = lecture(MAILLES.map((m, k) => maille(m, k ? {} : { etat: "non-evaluee", motif: MOTIFS_OSM.budget })));
  const bat = (height?: string) => ({ type: "Feature", properties: { code: "w1", building: "yes", "building:levels": "3", ...(height ? { height } : {}) }, geometry: null });
  const legende = (x: Partial<Parameters<typeof LegendeOsm>[0]>) => renderToStaticMarkup(createElement(LegendeOsm, { voirie: false, bati: false, nonEvaluees: false, ...x }));

  it("« aucun objet lu » seulement si toutes les zones sont lues ; sinon « non lu », jamais une absence", () => {
    expect(constatOsm(ETAT_OSM_INITIAL)).toBe("non-lu");
    expect(constatOsm(etat())).toBe("non-lu");
    expect(constatOsm(lire(manquante, []))).toBe("non-lu");
    expect(constatOsm(lire(toutes, []))).toBe("aucun-objet");
    expect(constatOsm(lire(manquante, [bat()]))).toBe("lu");
    expect(legende({ eau: true, constats: { eau: "non-lu" } })).toContain("Eau : non lu");
    expect(legende({ vegetation: true, constats: { vegetation: "aucun-objet" } })).toContain("Végétation, parcs et jardins : aucun objet lu");
    expect(legende({ eau: true, constats: { eau: "non-lu" } })).not.toContain("data-gd-legende-eau");
  });

  it("seules les couches affichées et non vides donnent un rôle à peindre", () => {
    const etats = { voirie: lire(toutes, [bat()]), bati: lire(toutes, []), vegetation: { ...lire(toutes, [bat()]), active: false }, eau: ETAT_OSM_INITIAL };
    expect(rolesOsmPresents(etats)).toEqual(["roads"]);
    expect(new Set(Object.values(ROLES_OSM)).size).toBe(4);
  });

  it("volumes : la hauteur de la source seule, jamais déduite des niveaux ; le reste est compté", () => {
    const v = batiEnVolume(objets([bat("12"), bat("7.5 m"), bat("40'"), bat("12,5"), bat("0"), bat()]));
    expect(v.objets!.features.map((f) => (f.properties as Record<string, unknown>)["hauteurM"])).toEqual([12, 7.5, undefined, undefined, undefined, undefined]);
    expect([v.volumes, v.aPlat]).toEqual([2, 4]);
    expect(legende({ bati: true, vue3D: v })).toContain("4 bâtiments à plat : hauteur non évaluée");
    expect(legende({ bati: true, vue3D: { volumes: 2, aPlat: 1 } })).toContain("1 bâtiment à plat : hauteur non évaluée");
    expect(legende({ vue3D: { volumes: 0, aPlat: 0 } })).toContain("Volumes : bâti voisin non lu");
  });

  it("la légende prend la couleur peinte de chaque rôle, zone d'étude comprise", () => {
    const html = legende({ voirie: true, bati: true, vegetation: true, eau: true, couleurs: { roads: "#111111", buildings: "#222222", vegetation: "#333333", water: "#444444", studyBoundary: "#555555" } });
    expect(html.match(/border-top-color:#111111/g)).toHaveLength(4);
    expect(html).toMatch(/data-gd-legende-bati[^]*?background:#222222/);
    expect(html).toMatch(/data-gd-legende-vegetation[^]*?background:#333333/);
    expect(html.match(/#444444/g)).toHaveLength(3);
    expect(html).toMatch(/data-gd-legende-zone-etude[^]*?border-top-color:#555555/);
    // Seuls les signes présents sur la carte sont listés.
    expect(legende({ voirie: true, eau: true, signes: new Set(["voirie:desserte", "eau:cours"]) }).match(/data-gd-legende-(voirie|eau)="[^"]*"/g)).toEqual(['data-gd-legende-voirie="desserte"', 'data-gd-legende-eau="cours"']);
    expect(legende({ voirie: true })).not.toContain("style=");
  });
});
