import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, lireDefinitionDiagramme, type Composition, type DecoupageRendu } from "@parcours/geodata-model";
import { ErreurGeoData, api, type CoucheRecue, type ZoneRecue } from "../../client";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { initial } from "../../etat/revisions-diagramme";
import { DessinDiagramme } from "../DessinDiagramme";
import { DecoupageZone } from "./DecoupageZone";
import { appliquerDecoupage, bilanDecoupage, definitionGardee, motifRefus, phrasesBilan, preparerDecoupage, SANS_SURFACE, toleranceZone } from "./decoupage-ops";

// Données fictives.
const couche = (id: string, extra: object = {}): CoucheRecue => ({ id, titre: id, typeGeometrie: "polygone", nombreObjets: 1200,
  version: { id: id + "-v", empreinte: "a".repeat(64), droits: DROITS_IMPORT_PERSONNEL, crsSource: "CRS84", qualification: { etat: "qualifiee" } }, ...extra }) as unknown as CoucheRecue;
const carte: Composition = { ...COMPOSITION_INITIALE, couches: ["sol", "bati"].map(coucheId =>
  ({ coucheId, versionId: coucheId + "-v", visible: true, opacite: 1, filtre: null, style: { mode: "categories" as const } })) };
const zone = { id: "z1", nom: "Quartier témoin", revision: 3, geometrieReparee: false, provenanceDetail: null } as unknown as ZoneRecue;
const origine = { id: "c1", revision: 7, composition: carte };
const lues = (...c: CoucheRecue[]) => new Map(c.map(x => [x.id, x]));
const base = { zone, carte, origine, couches: lues(couche("sol"), couche("bati")), gabarit: { ok: true } as const };
const motif = (extra: object) => { const r = preparerDecoupage({ ...base, ...extra }); return r.ok ? null : [r.motif, r.couche?.coucheId]; };
const reference = { id: "b".repeat(64), version: "3", empreinte: "c".repeat(64), empreinteEntrees: "d".repeat(64), artefacts: [] };
const objet = (coucheId: string, code: string, contact = false) => ({ coucheId, code, contact });
const rendu = (objets: ReturnType<typeof objet>[], coupes = {}, aireCouverteM2: number | null = 10): DecoupageRendu =>
  ({ reference, resultat: { aireZoneM2: 20, aireCouverteM2, objets }, coupes });

describe("B8 · découper à la zone", () => {
  it("demande un calcul que le contrat accepte, puis garde sa référence", () => {
    const p = preparerDecoupage(base);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const garde = definitionGardee(p.entree, rendu([]))!;
    expect(lireDefinitionDiagramme(garde)).toEqual(garde);
    expect(garde).toMatchObject({ demande: { zone: { zoneId: "z1", revision: 3 }, composition: { carteId: "c1", revision: 7 } }, decoupage: { mode: "zone", tolerance: 0 } });
    const etat = appliquerDecoupage({ ...initial(carte), preuveInvalidee: "zone" }, garde);
    expect(etat.preuveInvalidee).toBeUndefined();
    expect(etat.feuille).toMatchObject({ gabarit: "superposition", terrain: null });
  });
  it("dit le motif, et la couche en cause", () => {
    const [sol, bati] = carte.couches;
    const avec = (k: object) => { const c = { ...carte, couches: [sol!, { ...bati!, ...k }] }; return { carte: c, origine: { ...origine, composition: c } }; };
    expect(motif({ origine: undefined })![0]).toMatch(/carte enregistrée/);
    expect(motif({ origine: { ...origine, composition: { ...carte, couches: [sol!] } } })![0]).toMatch(/diffèrent/);
    expect(motif({ zone: { ...zone, geometrieReparee: true } })![0]).toMatch(/réparé/);
    expect(motif(avec({ visible: false }))).toEqual([expect.stringMatching(/Affichez/), "bati"]);
    expect(motif(avec({ filtre: { propriete: "a", operateur: "egal", valeur: "1" } }))![0]).toMatch(/filtre/);
    for (const [extra, attendu] of [
      [{ typeGeometrie: "raster" }, /image/], [{ nombreObjets: 0 }, /aucun objet/],
      [{ version: { ...couche("bati").version, qualification: { etat: "provisoire" } } }, /pas qualifiée/],
      [{ version: { ...couche("bati").version, crsSource: "EPSG:2056" } }, /coordonnées/],
      [{ version: { ...couche("bati").version, droits: { ...DROITS_IMPORT_PERSONNEL, telechargement: "refuse" } } }, /refusé par les conditions/],
    ] as const) expect(motif({ couches: lues(couche("sol"), couche("bati", extra)) })).toEqual([expect.stringMatching(attendu), "bati"]);
    expect(motif({ couches: lues(couche("sol", { typeGeometrie: "point" }), couche("bati", { typeGeometrie: "ligne" })) })![0]).toBe(SANS_SURFACE);
    expect(motif({ gabarit: { ok: false, motif: "repere" } })![0]).toBe("Repère ou échelle indisponible.");
  });
  it("lit la flèche d'une zone circulaire", () => {
    expect(toleranceZone('gde-cercle/1:{"toleranceM":0.5}')).toBe(0.5);
    expect(toleranceZone("gde-cercle/1:abîmé")).toBe(0);
    expect(toleranceZone("Dessin")).toBe(0);
  });
  it("compte les objets gardés, coupés et au contact, sans confondre", () => {
    const b = bilanDecoupage(rendu([objet("sol", "1"), objet("sol", "2"), objet("sol", "3", true), objet("bati", "1")], { sol: 1 }), ["bati", "sol"]);
    expect(b).toEqual({ empeche: null, couches: [{ coucheId: "bati", gardes: 1, coupes: 0, contacts: 0 }, { coucheId: "sol", gardes: 2, coupes: 1, contacts: 1 }] });
    expect(bilanDecoupage(rendu([]), ["sol"]).empeche).toMatch(/^Zone vide/);
    expect(bilanDecoupage(rendu([objet("sol", "1")]), ["sol", "bati"]).empeche).toMatch(/Une couche n'a aucun objet/);
    expect(bilanDecoupage(rendu([objet("sol", "1")], {}, null), ["sol"]).empeche).toBe(SANS_SURFACE);
  });
  it("traduit chaque refus du serveur, sans code à l'écran", () => {
    const dico = new Traducteur(en as Record<string, string>), t = (s: string) => dico.traduire(s);
    for (const code of ["indisponible", "crs", "couche_vide", "geometrie", "budget", "delai", "definition", "annule"]) {
      const phrase = motifRefus(new ErreurGeoData(422, code, code));
      expect(phrase).not.toMatch(/_/);
      expect(t(phrase)).not.toBe(phrase);
    }
    expect(motifRefus(new Error("x"))).toMatch(/n'a pas abouti/);
  });
  it("phrases accordées, traduites en anglais", () => {
    const dico = new Traducteur(en as Record<string, string>), t = (s: string) => dico.traduire(s);
    const p = (n: number, coupes = 0, contacts = 0, total?: number) => phrasesBilan({ coucheId: "a", gardes: n, coupes, contacts }, total, String);
    expect(p(1, 1, 1, 1)).toEqual(["1 objet dans la zone, sur 1 dans la couche", "1 objet coupé : seule sa partie dans la zone est gardée", "1 objet touche seulement le bord de la zone"]);
    expect([...p(12, 3, 2, 40), ...p(1, 1, 1, 9), ...p(0), ...p(1), ...p(5)].map(t)).toEqual([
      "12 objects in the zone, out of 40 in the layer", "3 objects cut: only their part inside the zone is kept", "2 objects only touch the zone edge",
      "1 object in the zone, out of 9 in the layer", "1 object cut: only its part inside the zone is kept", "1 object only touches the zone edge",
      "No object in the zone", "1 object in the zone", "No object cut", "5 objects in the zone", "No object cut"]);
  });
  it("section pliée : résumé, commande, aucun appel ni enregistrement à l'affichage", () => {
    const appel = vi.spyOn(api, "decouper");
    const garder = vi.fn();
    const props = { ...base, definition: undefined, nom: () => "Sol", changeGabarit: false, enregistre: false, reserver: () => () => {}, garder };
    const html = renderToStaticMarkup(createElement(DecoupageZone, props));
    expect(html).toMatch(/^<details(?![^>]*\sopen)/);
    expect(html).toContain("Non découpé");
    expect(html).toMatch(/<button type="button" aria-busy="false" data-gd-decouper="">/);
    expect(renderToStaticMarkup(createElement(DecoupageZone, { ...props, origine: undefined }))).toMatch(/<button type="button" disabled=""/);
    const p = preparerDecoupage(base);
    const definition = p.ok ? definitionGardee(p.entree, rendu([]))! : undefined;
    expect(renderToStaticMarkup(createElement(DecoupageZone, { ...props, definition }))).toMatch(/data-gd-decoupage="garde".*Enregistrez le brouillon/);
    expect(renderToStaticMarkup(createElement(DecoupageZone, { ...props, definition, enregistre: true }))).toContain("Découpage enregistré avec le diagramme.");
    expect(appel).not.toHaveBeenCalled();
    expect(garder).not.toHaveBeenCalled();
  });
  it("le plan d'un diagramme découpé est limité au contour de la zone, un autre ne l'est pas", () => {
    const lu = { zone, emprise: [6, 46, 6.1, 46.1], plan: { chemins: ["M0 0L220 0L220 220Z"], barreMetres: 10 }, couches: new Map() };
    const p = preparerDecoupage(base);
    const definition = p.ok ? definitionGardee(p.entree, rendu([]))! : undefined;
    const dessin = (etat: object) => renderToStaticMarkup(createElement(DessinDiagramme, { notes: { visibles: [] }, terrain: undefined,
      lu, etat, mode: "rectangle", refuser: () => {} } as unknown as Parameters<typeof DessinDiagramme>[0]));
    const coupe = dessin({ ...initial(carte), definition });
    const id = /<clipPath id="([^"]+)"/.exec(coupe)?.[1];
    expect(id).toBeTruthy();
    expect(coupe.replaceAll("&quot;", '"')).toContain(`clip-path:url("#${id}")`);
    expect(dessin(initial(carte))).not.toContain("<clipPath");
  });
});
