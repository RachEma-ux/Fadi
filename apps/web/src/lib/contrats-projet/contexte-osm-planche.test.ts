/**
 * GEO-OSM → F09.9 · bout en bout sans réseau : réponses Overpass **synthétiques** (identifiées comme telles) autour de
 * P.118, lues maille par maille, annoncées au catalogue, retenues par la Planche comme voirie (`highway`) et bâti
 * (`building`), servies par la réponse `objets-emprise` du cache, puis posées dans la Planche avec leur provenance.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  blocAnonymise, entreeCatalogueOsm, lireReponseOverpass, maillesDeEmprise, reponseObjetsEmpriseOsm, validerFicheConnecteur, type CoucheOsm,
  type LectureFicheConnecteur, type MailleLueOsm,
} from "@parcours/geodata-model";
import { modeleVide, poserContexteSite } from "@parcours/sandbox-planche-model";
import { coucheBati, coucheContexte, lireContexte } from "../../modules/sandbox/planche/contexte-geodata";

/** Fenêtre de P.118 (ouest, sud, est, nord), celle du connecteur GL-OSM. */
const EMPRISE = [-7.325328, 33.703494, -7.31399, 33.712969] as const;
const E = { latitude: 33.7082315, longitude: -7.319659, nord: 0 };
const T = new Date("2026-12-22T04:00:00Z");

/** Fiche de connecteur livrée (relue en PR), lue comme le fait l'API : octets, empreinte SHA-256, schéma. */
const OCTETS = readFileSync(new URL("../../../../../docs/geodata/sources/connecteurs/osm-contexte-emprise.json", import.meta.url));
const VALIDEE = validerFicheConnecteur(JSON.parse(OCTETS.toString("utf8")));
if (!VALIDEE.ok) throw new Error(VALIDEE.motif);
const FICHE: LectureFicheConnecteur = { etat: "valide", fiche: VALIDEE.fiche, empreinte: createHash("sha256").update(OCTETS).digest("hex") };

/** Réponse Overpass synthétique d'une maille : une voie résidentielle et un bâtiment de 9 m, au centre de la maille. */
function reponseSynthetique(couche: CoucheOsm, maille: string, [o, s, e, n]: readonly [number, number, number, number]): string {
  const cx = (o + e) / 2, cy = (s + n) / 2;
  const id = Math.abs(maille.split("_").reduce((a, b) => a * 7 + Number(b), 0));
  const elements = couche === "voirie"
    ? [{ type: "way", id, tags: { highway: "residential", name: "Voie témoin" }, geometry: [{ lon: o + 0.0005, lat: cy }, { lon: e - 0.0005, lat: cy }] }]
    : [{ type: "way", id, tags: { building: "house", height: "9" }, geometry: [[cx, cy], [cx + 0.0002, cy], [cx + 0.0002, cy + 0.0002], [cx, cy + 0.0002], [cx, cy]].map(([lon, lat]) => ({ lon, lat })) }];
  return JSON.stringify({ osm3s: { timestamp_osm_base: "2026-12-22T03:00:00Z" }, elements });
}

function lireCouche(couche: CoucheOsm, mailles: readonly string[]): MailleLueOsm[] {
  return mailles.map((m) => {
    const [i, j] = m.split("_").map(Number) as [number, number];
    const l = lireReponseOverpass(couche, reponseSynthetique(couche, m, [i / 100, j / 100, (i + 1) / 100, (j + 1) / 100]));
    if (l.etat !== "lue") throw new Error(l.motif);
    return { maille: m, etat: "lue", motif: null, lueLe: T.toISOString(), baseOsm: l.baseOsm, ficheEmpreinte: FICHE.etat === "valide" ? FICHE.empreinte : null, objets: l.objets };
  });
}

describe("GEO-OSM vers la Planche (F09.9), de bout en bout", () => {
  // Les mailles de l'emprise de P.118 peuvent s'étendre sur deux blocs : chacun est lu dans GeoData.
  const mailles = [...new Set([...maillesDeEmprise(EMPRISE)!, ...blocAnonymise(EMPRISE).mailles])];

  it("annonce les couches au catalogue, retenues comme voirie et bâti par la Planche", () => {
    const voirie = entreeCatalogueOsm("voirie", mailles, FICHE)!;
    const bati = entreeCatalogueOsm("bati", mailles, FICHE)!;
    expect(coucheContexte(voirie, EMPRISE)).toMatchObject({ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", attribution: "© contributeurs OpenStreetMap (ODbL)" });
    expect(coucheBati(voirie, EMPRISE)).toBeNull();
    expect(coucheBati(bati, EMPRISE)).toMatchObject({ coucheId: "osm-emprise-bati" });
    expect(coucheContexte(bati, EMPRISE)).toBeNull();
    expect(entreeCatalogueOsm("voirie", [], FICHE)).toBeNull();
  });

  it("refuse tant qu'une maille manque, puis pose voirie et bâti avec leur provenance", () => {
    const voirieLue = lireCouche("voirie", mailles);
    const batiLu = lireCouche("bati", mailles);
    const manque = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", EMPRISE, voirieLue.slice(1), 5000, T, FICHE);
    expect(manque.statut).toBe(409);

    const rv = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", EMPRISE, voirieLue, 5000, T, FICHE);
    const rb = reponseObjetsEmpriseOsm("bati", "osm-emprise-bati-lecture", EMPRISE, batiLu, 5000, T, FICHE);
    if (rv.statut !== 200 || rb.statut !== 200) throw new Error("réponse attendue");
    const lu = lireContexte(rv.corps, EMPRISE);
    const bati = lireContexte(rb.corps, EMPRISE);
    expect(lu.objets.every((o) => o.proprietes?.["highway"] === "residential")).toBe(true);
    expect(bati.objets.every((o) => o.proprietes?.["building"] === "house")).toBe(true);

    const r = poserContexteSite(modeleVide(), E, lu, 1000, "Contexte · OpenStreetMap", bati);
    if (!r.ok) throw new Error(r.erreur);
    expect(r.info.axes).toBeGreaterThan(0);
    expect(r.info.coucheId).toBe("osm-emprise-voirie");
    expect(r.info.attribution).toBe("© contributeurs OpenStreetMap (ODbL)");
    expect(r.info.bati).toMatchObject({ etat: "evalue", coucheId: "osm-emprise-bati" });
    if (r.info.bati.etat !== "evalue") throw new Error();
    expect(r.info.bati.emprises).toBeGreaterThan(0);
    expect(r.info.bati.hauteursEvaluees).toBe(r.info.bati.emprises);
    // Règle du 22.12.2026 : l'import garde la référence de la fiche en vigueur à la lecture (clé, empreinte, mention).
    if (FICHE.etat !== "valide") throw new Error();
    const reference = { cle: "osm-contexte-emprise", empreintes: [FICHE.empreinte], mention: "Contenu OpenStreetMap, non vérifié" };
    expect(r.info.ficheConnecteur).toEqual(reference);
    expect(r.info.bati.ficheConnecteur).toEqual(reference);
  });
});
