import { describe, expect, it } from "vitest";
import type { ZoneRecue } from "../client";
import { MESSAGES_DIAGRAMME_ADRESSE as MA, RETOUR_PAR_DEFAUT, revenirDiagrammeAdresse, situerDiagrammeAdresse, type DiagrammeOuvert } from "./diagramme-adresse";

const zone = (id: string, revision: number, nature: ZoneRecue["nature"] = "zone"): ZoneRecue => ({
  id, nature, nom: "Zone", texte: "", provenance: "dessin", revision, geometrieReparee: false,
  geometrie: { type: "Polygon", coordinates: [] }, aireM2: null, avertissement: "", creeLe: "2026-12-22T08:00:00Z",
});
const d: DiagrammeOuvert = { id: "gdd_7", revision: 3, zoneId: "gdzone_1", zoneRevision: 2, retour: "etude" };

describe("GDE-L12d · diagramme ouvert depuis son adresse directe", () => {
  it("attend la lecture des zones du lecteur avant de conclure", () => {
    expect(situerDiagrammeAdresse(d, [], false)).toEqual({ etat: "lecture" });
    // R1-060 : lecture des zones en échec → motif dit, pas d'attente sans fin ; relue avec succès, la situation reprend.
    expect(situerDiagrammeAdresse(d, [], false, undefined, false, true)).toEqual({ etat: "indisponible", motif: "zones" });
    expect(MA.zones).toMatch(/liste des zones/);
  });

  it("zone listée à sa révision : le diagramme est relu avant tout dialogue (r1), puis ouvert", () => {
    const z = zone("gdzone_1", 2);
    expect(situerDiagrammeAdresse(d, [zone("autre", 2), z], true)).toEqual({ etat: "verifier", zone: z });
    expect(situerDiagrammeAdresse(d, [z], true, "ok")).toEqual({ etat: "ouvrir", zone: z });
  });

  it("r1 · diagramme absent ou hors droits : même avis que la zone illisible, sans dialogue ; échec de lecture dit à part", () => {
    const z = zone("gdzone_1", 2);
    expect(situerDiagrammeAdresse(d, [z], true, "refus")).toEqual({ etat: "indisponible", motif: "acces" });
    // G7-023 : hors d'une liste limitée aux plus récentes, l'absence de la zone n'est pas un manque de droits.
    expect(situerDiagrammeAdresse(d, [], true, undefined, true)).toEqual({ etat: "indisponible", motif: "liste" });
    expect(situerDiagrammeAdresse(d, [], true)).toEqual(situerDiagrammeAdresse(d, [z], true, "refus"));
    expect(situerDiagrammeAdresse(d, [z], true, "echec")).toEqual({ etat: "indisponible", motif: "echec" });
    // La zone changée l'emporte : aucune relecture du diagramme n'est demandée sur une autre révision.
    expect(situerDiagrammeAdresse(d, [zone("gdzone_1", 3)], true, "ok")).toEqual({ etat: "indisponible", motif: "zone" });
  });

  it("r1 · retour : l'historique seulement si Fadi a posé l'état à la navigation, sinon l'adresse par défaut", () => {
    const fenetre = (state: unknown) => {
      const appels: string[] = [];
      return { appels, f: { history: { state, back: () => appels.push("back") }, location: { assign: (u: string) => appels.push(u) } } as never };
    };
    // Arrivée depuis l'étude (lien « Ouvrir dans GeoData ») : retour par l'historique, page rechargée comprise (état gardé).
    const etude = fenetre({ usr: { diagrammeGeoData: "etude" }, key: "k" });
    revenirDiagrammeAdresse("etude", etude.f);
    expect(etude.appels).toEqual(["back"]);
    // Onglet neuf, autre site, lien collé : aucun état de Fadi → adresse par défaut, jamais about:blank.
    for (const state of [null, undefined, {}, { usr: null }, { usr: { diagrammeGeoData: "portfolio" } }, "x"]) {
      const w = fenetre(state);
      revenirDiagrammeAdresse("etude", w.f);
      expect(w.appels, JSON.stringify(state)).toEqual([RETOUR_PAR_DEFAUT.etude]);
    }
    const portfolio = fenetre(null);
    revenirDiagrammeAdresse("portfolio", portfolio.f);
    expect(portfolio.appels).toEqual([RETOUR_PAR_DEFAUT.portfolio]);
    const sans = fenetre({ usr: { diagrammeGeoData: "etude" } });
    revenirDiagrammeAdresse(null, sans.f);
    expect(sans.appels).toEqual([]);
  });

  it("refuse une zone absente des droits du lecteur, ou qui n'est qu'une annotation", () => {
    expect(situerDiagrammeAdresse(d, [], true)).toEqual({ etat: "indisponible", motif: "acces" });
    expect(situerDiagrammeAdresse(d, [zone("gdzone_1", 2, "annotation")], true)).toEqual({ etat: "indisponible", motif: "acces" });
  });

  it("refuse une zone modifiée depuis la publication, sans la substituer", () => {
    expect(situerDiagrammeAdresse(d, [zone("gdzone_1", 3)], true)).toEqual({ etat: "indisponible", motif: "zone" });
  });

  it("donne un message clair pour chaque refus et un retour vers chaque page d'origine", () => {
    expect(MA.acces).toMatch(/^Diagramme indisponible : /);
    expect(MA.zone).toMatch(/^Diagramme indisponible : /);
    expect(MA.acces).not.toBe(MA.zone);
    expect(MA.echec).not.toBe(MA.acces);
    expect(Object.keys(RETOUR_PAR_DEFAUT).sort()).toEqual(["etude", "portfolio"]);
  });
});

describe("GDE-L12d · motif d'un diagramme non ouvert (relecture E-27, P2-1)", () => {
  it("dit le vrai motif d'un 409 et d'un 422, et garde « réessayez » pour une panne", async () => {
    const { lectureDepuisErreur } = await import("./diagramme-adresse");
    const { ErreurGeoData } = await import("../client");
    expect(lectureDepuisErreur(new ErreurGeoData(409, "actualisation_requise", "", { cause: "couche" }))).toEqual({ motif: "edition" });
    expect(lectureDepuisErreur(new ErreurGeoData(409, "actualisation_requise", "", { cause: "composition" }))).toEqual({ motif: "composition" });
    expect(lectureDepuisErreur(new ErreurGeoData(409, "actualisation_requise", "", { cause: "zone", revisionZone: 2 }))).toEqual({ motif: "zone" });
    expect(lectureDepuisErreur(new ErreurGeoData(422, "resultat_indisponible", "", { motif: "preuve_alteree" }))).toEqual({ motif: "preuve" });
    expect(lectureDepuisErreur(new ErreurGeoData(422, "feuille_indisponible", "", { motif: "couches" }))).toEqual({ motif: "feuille" });
    expect(lectureDepuisErreur(new ErreurGeoData(404, "not_found", ""))).toBe("refus");
    // P3 (relecture de 702bee2c) : une cause inconnue de cet écran reste « inconnue », jamais une cause fausse.
    expect(lectureDepuisErreur(new ErreurGeoData(409, "actualisation_requise", "", { cause: "nouvelle" }))).toEqual({ motif: "inconnu" });
    expect(lectureDepuisErreur(new ErreurGeoData(409, "autre_conflit", ""))).toEqual({ motif: "inconnu" });
    expect(lectureDepuisErreur(new ErreurGeoData(422, "nouveau_code", ""))).toEqual({ motif: "inconnu" });
    for (const e of [new ErreurGeoData(500, "interne", ""), new ErreurGeoData(0, "reseau", ""), new Error("x")]) expect(lectureDepuisErreur(e)).toBe("echec");
    for (const motif of ["edition", "composition", "preuve", "feuille", "inconnu"] as const) {
      expect(situerDiagrammeAdresse(d, [zone("gdzone_1", 2)], true, { motif })).toEqual({ etat: "indisponible", motif });
      expect(MA[motif]).not.toBe(MA.echec);
    }
  });
});
