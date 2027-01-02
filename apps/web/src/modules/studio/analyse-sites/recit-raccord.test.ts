import { describe, expect, it } from "vitest";
import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ajouterCarteRecit, FORMAT_CARTE_RECIT, resultatDepuisRatio } from "@parcours/domain-model";
import { enregistrerMesureEtude, lectureMesure, relireRecit, vueCouranteRecit } from "./recit-raccord";
import { saisieCarteRecit } from "./RecitEtude";

// Zone carrée construite par une fonction (aucune coordonnée réelle écrite en dur).
const anneau = (x: number, y: number, d: number) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
const zone = (revision: number) => ({ id: "z-1", revision, nom: "Zone témoin", nature: "zone", etat: "active", crs: "EPSG:4326",
  geometrie: { type: "Polygon", coordinates: [anneau(0.1, 0.1, 0.01)] }, provenance: "dessin", provenanceDetail: null, avertissement: "", texte: "" });
const selection = { site: { id: "s-1", revision: "1" }, zones: [{ role: "zone-etude" as const, zone: { id: "z-1", revision: "2" } }] };

describe("ASP-L13c · raccord du Récit à l'étude", () => {
  it("rend citable la zone d'étude retenue, et rien d'autre", () => {
    const v = vueCouranteRecit(selection, false, "Territorial / SIG", "Plan 2D");
    expect(v).toMatchObject({ etat: "disponible", reference: { genre: "situation", zone: { id: "z-1", revision: 2 } }, mode: "Territorial / SIG", vue: "Plan 2D" });
    expect(v).not.toHaveProperty("titre");
    expect(vueCouranteRecit(selection, true, "Territorial / SIG", "Plan 2D")).toEqual({ etat: "sans_reference" });
    expect(vueCouranteRecit(null, false, "Territorial / SIG", "Plan 2D")).toEqual({ etat: "sans_reference" });
    expect(vueCouranteRecit({ ...selection, zones: [{ role: "zone-etude", zone: { id: "z-1", revision: "abc" } }] }, false, "Territorial / SIG", "Plan 2D"))
      .toEqual({ etat: "sans_reference" });
  });
  it("ajoute la vue courante une fois, puis refuse le doublon", () => {
    const v = vueCouranteRecit(selection, false, "Territorial / SIG", "Plan 2D");
    if (v.etat !== "disponible") throw new Error("vue attendue");
    const carte = (id: string) => ({ format: FORMAT_CARTE_RECIT, id, titre: "", legende: "", mode: v.mode, vue: v.vue, reference: v.reference });
    const un = ajouterCarteRecit([], carte("c-1"));
    expect(un.ok).toBe(true);
    if (!un.ok) return;
    expect(ajouterCarteRecit(un.recit, carte("c-2"))).toEqual({ ok: false, motif: "doublon" });
  });
  it("relit la situation à chaque appel et donne le motif d'une zone changée", async () => {
    const appels: string[] = [];
    const relire = (zones: unknown[]) => relireRecit(async chemin => { appels.push(chemin); return { zones }; });
    const ref = { genre: "situation" as const, zone: { id: "z-1", revision: 2 } };
    expect((await relire([zone(2)])(ref)).etat).toBe("disponible");
    expect(await relire([zone(3)])(ref)).toEqual({ etat: "indisponible", motif: "zone_divergente" });
    // Renommée seulement : le contour est celui de la révision citée. Redessinée ensuite : la carte est périmée.
    expect((await relire([{ ...zone(4), revisionContour: 1 }])(ref)).etat).toBe("disponible");
    expect(await relire([{ ...zone(4), revisionContour: 3 }])(ref)).toEqual({ etat: "indisponible", motif: "zone_divergente" });
    expect(await relire([])(ref)).toEqual({ etat: "indisponible", motif: "indisponible" });
    expect(appels).toEqual(Array.from({ length: 5 }, () => "/geodata/api/zones"));
    // G7-023 : zone absente d'une liste limitée aux plus récentes : dite hors de la liste, jamais « non autorisée ».
    const limitee = (zones: unknown[]) => relireRecit(async () => ({ zones, limite: 500, tronque: true }));
    expect(await limitee([])(ref)).toEqual({ etat: "indisponible", motif: "zone_hors_liste" });
    expect(await limitee([zone(3)])(ref)).toEqual({ etat: "indisponible", motif: "zone_divergente" });
    expect(await relire([zone(2)])({ genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "p", revision: "1" } }))
      .toEqual({ etat: "indisponible", motif: "mesure_absente" });
  });
});

// Mesure de ratio construite par le modèle de domaine (valeurs témoins, aucune donnée réelle).
const resultatTemoin = resultatDepuisRatio({
  resultatId: "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b", etude: { id: "42", revision: "2" },
  executionId: "9d1b0c4a-1f2e-4d3c-8b7a-6e5f4d3c2b1a", empreinteEntrees: "b".repeat(64),
  entrees: { zone: { id: "z-1", revision: 2 }, couche: { id: "c-1", version: "v-1", empreinte: "a".repeat(64) } },
  mesure: { etat: "mesure", numerateurM2: 48, denominateurM2: 96, nonClasseM2: 48, pourcentage: 50 },
  limites: [],
});
const attendu = { id: resultatTemoin.resultat.id, revision: "1" };
const mesureRecit = { resultat: attendu, representation: { id: "p-1", revision: "1" } };
const lu = (autre: Record<string, unknown> = {}) => ({
  etat: "disponible", resultat: resultatTemoin, enregistreLe: "2026-12-21T15:00:00.000Z",
  provenance: { zone: { id: "z-1", revision: 2 }, couche: { id: "c-1", version: "v-1", empreinte: "a".repeat(64) }, sourceId: "src-1" },
  ...autre,
});
const html = (n: ReactNode) => renderToStaticMarkup(createElement(Fragment, null, n));

describe("ASP-L15d · mesure enregistrée dans le Récit", () => {
  it("cite la dernière mesure enregistrée plutôt que la zone, et l'ajoute une fois", () => {
    const v = vueCouranteRecit(selection, false, "Environnemental", "Perspective", mesureRecit);
    expect(v).toMatchObject({ etat: "disponible", reference: { genre: "resultat", ...mesureRecit }, libelle: "Ratio spatial enregistré, résultat révision 1" });
    const un = ajouterCarteRecit([], saisieCarteRecit(v));
    expect(un.ok && un.recit[0]).toMatchObject({ titre: "", reference: { genre: "resultat" } });
    if (!un.ok) return;
    expect(ajouterCarteRecit(un.recit, saisieCarteRecit(v))).toEqual({ ok: false, motif: "doublon" });
    expect(ajouterCarteRecit([], saisieCarteRecit({ etat: "sans_reference" }))).toEqual({ ok: false, motif: "sans_reference" });
  });
  it("montre les valeurs enregistrées, sans recalcul, et les faits relus", () => {
    const r = lectureMesure(lu(), attendu);
    if (r.etat !== "disponible") throw new Error("lecture attendue");
    expect(r.faits).toEqual({
      editeur: "Ratio spatial enregistré, résultat révision 1, zone révision 2",
      lecteur: "Ratio spatial enregistré, résultat révision 1, zone révision 2, enregistré le 21.12.2026",
    });
    expect(html(r.apercu)).toContain("50 %");
    const lecteur = html(r.apercuLecteur);
    expect(lecteur).toContain("Origine de cette valeur");
    expect(lecteur).toContain("96 m<sup>2</sup>");
    expect(lecteur).toContain("src-1 / c-1 / v-1");
    // Projection de calcul de la méthode, la zone gardant son repère WGS 84 (revue L15, P3-6).
    expect(lecteur).toContain("emprise-couche-sur-perimetre / 1 / EPSG:6933");
    expect(lecteur).not.toMatch(/[\u2192\u203a\u00b7\u2026\u00d7\u25a0\u00b0\u00b2]/);
  });
  it("donne un motif neutre à toute lecture refusée ou inattendue", () => {
    const motif = (m: unknown) => lectureMesure({ etat: "indisponible", motif: m }, attendu);
    expect(motif("absent")).toEqual({ etat: "indisponible", motif: "mesure_absente" });
    expect(motif("zone_divergente")).toEqual({ etat: "indisponible", motif: "zone_divergente" });
    expect(motif("empreinte_divergente")).toEqual({ etat: "indisponible", motif: "mesure_divergente" });
    expect(motif("preuve_alteree")).toEqual({ etat: "indisponible", motif: "mesure_divergente" });
    expect(motif("inconnu")).toEqual({ etat: "indisponible", motif: "indisponible" });
    expect(lectureMesure(undefined, attendu)).toEqual({ etat: "indisponible", motif: "indisponible" });
    expect(lectureMesure(lu(), { ...attendu, revision: "2" })).toEqual({ etat: "indisponible", motif: "indisponible" });
    expect(lectureMesure(lu({ provenance: {} }), attendu)).toEqual({ etat: "indisponible", motif: "indisponible" });
  });
  it("conserve la mesure par ses seules entrées, avec une requête neuve à chaque envoi", async () => {
    const envois: { chemin: string; corps: Record<string, unknown> }[] = [];
    const poster = (async (chemin: string, init?: RequestInit) => {
      envois.push({ chemin, corps: JSON.parse(String(init?.body)) });
      return { resultat: { resultat: attendu }, representation: { representation: mesureRecit.representation } };
    }) as never;
    const entrees = { zone: { id: "z-1", revision: 2 }, couche: { id: "c-1", version: "v-1", empreinte: "a".repeat(64) } };
    const enregistrer = enregistrerMesureEtude("Environnemental", "Perspective", poster);
    expect(await enregistrer({ id: "42", revision: 3 }, entrees, new AbortController().signal)).toEqual(mesureRecit);
    await enregistrer({ id: "42", revision: 3 }, entrees, new AbortController().signal);
    expect(envois[0]!.chemin).toBe("/studio05/api/studies/42/versions/3/resultats");
    expect(envois[0]!.corps).toMatchObject({ ...entrees, vue: "Perspective", mode: "Environnemental" });
    expect(Object.keys(envois[0]!.corps).sort()).toEqual(["couche", "mode", "requeteId", "vue", "zone"]);
    expect(envois[0]!.corps.requeteId).not.toBe(envois[1]!.corps.requeteId);
    const incomplet = enregistrerMesureEtude("", "Perspective", (async () => ({ resultat: {} })) as never);
    await expect(incomplet({ id: "42", revision: 3 }, entrees, new AbortController().signal)).rejects.toThrow();
  });
  it("relit la carte dans son étude enregistrée", async () => {
    const appels: [string, unknown][] = [];
    const relire = relireRecit(undefined, { etude: "42", poster: async (chemin, corps) => { appels.push([chemin, corps]); return { lectures: [lu()] }; } });
    const ref = { genre: "resultat" as const, ...mesureRecit };
    expect((await relire(ref)).etat).toBe("disponible");
    expect(appels).toEqual([["/studio05/api/studies/42/resultats/relecture", { cartes: [mesureRecit] }]]);
  });
});
