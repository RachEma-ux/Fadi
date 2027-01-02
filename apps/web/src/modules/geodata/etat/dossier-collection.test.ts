import { describe, expect, it, vi } from "vitest";
import type { ExportRecu } from "../client";
import { attributionsDossier, fichierDossier, preparerDossier } from "./dossier-collection";

const verdict = (carteId: string, autre: Partial<ExportRecu> = {}): ExportRecu => ({ id: "x", carteId, etat: "autorise", carteRevision: 4, refus: [], fiche: null, expireLe: "",
  attributions: ["Source A", "Fond"], sources: [{ titre: "Couche", version: "V1", licence: "L", attribution: "Source A", periode: null }], ...autre });
const collection = { nom: "Atlas / nord", description: "d", revision: 2, cartes: [
  { id: "a", nom: "A", etat: "active" as const }, { id: "b", nom: "B", etat: "active" as const }, { id: "c", nom: "C", etat: "archivee" as const }, { id: "e", nom: "E", etat: "active" as const },
] };
const lectures = (autre = {}) => ({
  carte: vi.fn(async (id: string) => { if (id === "e") throw new Error("Panne"); return { nom: id.toUpperCase(), revision: 4 }; }),
  exporter: vi.fn(async (id: string) => (id === "b" ? verdict(id, { etat: "refuse", sources: [], attributions: ["ne doit pas sortir"], refus: [{ coucheId: "k", titre: "Prix", motif: "Export refusé." }] }) : verdict(id))),
  renonce: () => false, onAvance: vi.fn(), maintenant: () => new Date("2026-12-25T20:00:00Z"), ...autre,
});

describe("dossier d'une collection (GWS-481)", () => {
  it("garde l'ordre, les sources des cartes autorisées et le motif des autres ; une carte archivée n'est pas demandée", async () => {
    const l = lectures();
    const d = (await preparerDossier(collection, l))!;
    expect(d.cartes.map((c) => [c.id, c.etat, c.sources.length, c.motifs.length])).toEqual([["a", "autorisee", 1, 0], ["b", "refusee", 0, 1], ["c", "archivee", 0, 0], ["e", "non-lue", 0, 1]]);
    expect(d.cartes[1]!.motifs).toEqual([{ titre: "Prix", motif: "Export refusé." }]);
    expect(l.carte.mock.calls.map(([id]) => id)).toEqual(["a", "b", "e"]);
    expect(l.exporter).toHaveBeenCalledWith("a", 4);
    expect(l.onAvance.mock.calls.flat()).toEqual([1, 2, 3, 4]);
    expect(attributionsDossier(d)).toEqual(["Source A", "Fond"]);
    expect(d.prepareLe).toBe("2026-12-25T20:00:00.000Z");
  });
  it("s'arrête quand l'appelant renonce, sans rendre de dossier partiel", async () => {
    let lues = 0;
    const l = lectures({ renonce: () => lues >= 1, onAvance: () => { lues++; } });
    expect(await preparerDossier(collection, l)).toBeNull();
    expect(l.carte).toHaveBeenCalledTimes(1);
  });
  it("nom de fichier sans barre ni espace, jamais vide", () => {
    const nommer = (nom: string) => fichierDossier({ nom, description: "", revision: 1, prepareLe: "", cartes: [] });
    expect(nommer("Atlas / nord été")).toBe("geodata-collection-Atlas-nord-été.html");
    expect(nommer("///")).toBe("geodata-collection-sans-titre.html");
  });
});
