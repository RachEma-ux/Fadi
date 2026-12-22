/**
 * GEO-OSM · rendu de la rubrique « Contexte OpenStreetMap (lu à l'emprise) » et de sa légende (maquette visée le
 * 22.12.2026, retouches 1 à 4). Lectures synthétiques, identifiées comme telles.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MOTIFS_OSM } from "@parcours/geodata-model";
import type { LectureOsmRecue, MailleOsmRecue } from "../client";
import { doitLire, ETAT_OSM_INITIAL, nonEvaluees, polygonesNonEvalues, resumeOsm, TEXTE_CONFIDENTIALITE_OSM, type EtatCoucheOsm } from "../contexte-osm-ops";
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
const rendre = (p: Parameters<typeof CarteCoucheOsm>[0]) => renderToStaticMarkup(createElement(CarteCoucheOsm, p));
const rien = () => undefined;

describe("GEO-OSM, carte d'une couche", () => {
  it("résumé d'une ligne, détail plié par défaut, attribution liée à la page de droits d'auteur", () => {
    const html = rendre({ couche: "voirie", etat: etat({ lecture: lecture(MAILLES.map((m, k) => maille(m, { cache: k < 4 }))) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain("9 maille(s) lue(s) sur 9, dont 4 en cache ; 1 objet(s).");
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
    expect(html).toContain("Requêtes de votre espace aujourd&#x27;hui : 12 (quota commun du fournisseur : 50 par jour).");
    expect(html).toContain(TEXTE_CONFIDENTIALITE_OSM);
  });

  it("tout état « Non évaluée » reste visible sans déplier, avec son motif", () => {
    const l = lecture([...MAILLES.slice(0, 7).map((m) => maille(m)), maille(MAILLES[7]!, { etat: "non-evaluee", motif: MOTIFS_OSM.budget, nbObjets: 0 }), maille(MAILLES[8]!, { etat: "non-evaluee", motif: MOTIFS_OSM.budget, nbObjets: 0 })]);
    const html = rendre({ couche: "voirie", etat: etat({ lecture: l }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain(`Non évaluée : ${MOTIFS_OSM.budget} (2 maille(s)`);
    expect(nonEvaluees(l)).toEqual([{ motif: MOTIFS_OSM.budget, mailles: 2 }]);
    expect(polygonesNonEvalues(l)).toHaveLength(2);
  });

  it("site privé actif : le bouton « Lire par emprise anonymisée » et le texte exact restent visibles sans déplier", () => {
    const l = lecture(MAILLES.map((m) => maille(m, { etat: "non-evaluee", motif: MOTIFS_OSM.sitePrive, nbObjets: 0 })), { sitePriveActif: true });
    const html = rendre({ couche: "bati", etat: etat({ lecture: l }), zoom: 15, sitePriveActif: true, onBasculer: rien, onLireBloc: rien });
    expect(html).toContain("Lire par emprise anonymisée");
    expect(html).toContain("Site privé actif : rien n&#x27;est lu à la vue.");
    expect(html).toContain(TEXTE_CONFIDENTIALITE_OSM);
    expect(html).toContain('data-tabler="world"');
  });

  it("zoom insuffisant : le résumé le dit et aucune lecture n'est demandée", () => {
    expect(resumeOsm("bati", etat(), 14)).toBe("Visible à partir du zoom 15.");
    expect(doitLire("bati", etat(), 14, [-7.32, 33.69, -7.29, 33.72])).toBe(false);
    expect(doitLire("bati", etat(), 15, [-7.32, 33.69, -7.29, 33.72])).toBe(true);
    expect(doitLire("voirie", etat({ lecture: lecture([]) }), 14, [-7.32, 33.69, -7.29, 33.72])).toBe(false);
  });

  it("rubrique : deux couches, chacune avec sa propre icône", () => {
    const html = renderToStaticMarkup(createElement(RubriqueContexteOsm, { etats: { voirie: ETAT_OSM_INITIAL, bati: ETAT_OSM_INITIAL }, zoom: 12, sitePriveActif: false, onBasculer: rien, onLireBloc: rien }));
    expect(html).toContain("Contexte OpenStreetMap (lu à l&#x27;emprise)");
    expect(html).toContain('data-tabler="road"');
    expect(html).toContain('data-tabler="building"');
    expect(html).toContain("Ajouter à la carte");
  });
});

describe("GEO-OSM, légende", () => {
  it("voirie par classe, avec une ligne « Classe non évaluée » à part, bâti et mailles non évaluées", () => {
    const html = renderToStaticMarkup(createElement(LegendeOsm, { voirie: true, bati: true, nonEvaluees: true }));
    for (const t of ["Voie principale", "Voie secondaire", "Desserte", "Classe non évaluée", "Bâti voisin", "Maille non évaluée"]) expect(html).toContain(t);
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
      expect(html).toContain(`Non évaluée : ${motif} (9 maille(s)`);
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
    expect(html).toContain(`Non évaluée : ${motif} (9 maille(s)`);
    expect(html).toContain("Fournisseur refusé par la configuration : hôte overpass.exemple.test absent de la fiche de source.");
    expect(html).not.toContain("aucun fournisseur configuré");
  });
});

describe("GEO-OSM, règle d'or de la carte d'une couche (revue E-27, P2-5)", () => {
  const touche = (key: string, x: Partial<Parameters<typeof commandeCarteOsm>[0]> = {}) => commandeCarteOsm({ key, altKey: false, ctrlKey: false, metaKey: false, saisie: false, ...x });
  it("chaque commande a son icône et son raccourci déclaré (aria-keyshortcuts), lettres distinctes, sans Alt", () => {
    expect(Object.values(RACCOURCIS_CARTE_OSM)).toEqual(["A", "L", "F"]);
    const html = rendre({ couche: "voirie", etat: etat({ active: false }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(html).toMatch(/aria-keyshortcuts="A" data-gd-osm-basculer="voirie"><svg[^]*Ajouter à la carte/);
    expect(html).toMatch(/aria-keyshortcuts="F" data-gd-osm-detail="voirie"><svg[^]*Fiche de la couche/);
    const actif = rendre({ couche: "voirie", etat: etat({ lecture: lecture(MAILLES.map((m) => maille(m))) }), zoom: 14, sitePriveActif: false, onBasculer: rien, onLireBloc: rien });
    expect(actif).toMatch(/aria-keyshortcuts="A" data-gd-osm-basculer="voirie"><svg[^]*Retirer de la carte/);
    const prive = rendre({ couche: "voirie", etat: etat({ lecture: null }), zoom: 14, sitePriveActif: true, onBasculer: rien, onLireBloc: rien });
    expect(prive).toMatch(/aria-keyshortcuts="L" data-gd-osm-lire-bloc="voirie"><svg[^]*Lire par emprise anonymisée/);
    expect(prive).toContain('aria-keyshortcuts="A L F"');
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
