import { describe, expect, it } from "vitest";
import { ajouterCarteRecit, FORMAT_CARTE_RECIT } from "@parcours/domain-model";
import { relireRecit, vueCouranteRecit } from "./recit-raccord";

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
    expect(await relire([])(ref)).toEqual({ etat: "indisponible", motif: "indisponible" });
    expect(appels).toEqual(["/geodata/api/zones", "/geodata/api/zones", "/geodata/api/zones"]);
    expect(await relire([zone(2)])({ genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "p", revision: "1" } }))
      .toEqual({ etat: "indisponible", motif: "indisponible" });
  });
});
