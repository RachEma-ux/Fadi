import { describe, expect, it, vi } from "vitest";
import { FORMAT_K2, UNITES_F11_K2, lireContratK2, type ContratK2, type MesureF11K2 } from "./contrat-atelier-planche-k2.js";
import type { DroitsReferencesContrat } from "./droits-contrat.js";
import { cleReferenceModele, type ReferenceModele } from "./reference-modele.js";

const ref = { origine: "planche", id: "planche-temoin", revision: 9 } as const;
const variante = { origine: "atelier", id: "atelier-temoin", revision: "r2" } as const;
const lireReference = (reference: Readonly<ReferenceModele>) =>
  [ref, variante].find(item => cleReferenceModele(item) === cleReferenceModele(reference)) ?? null;
const droits: DroitsReferencesContrat<ReferenceModele> = { auteur: lireReference, destinataire: lireReference };
const paquet = (mesure: MesureF11K2): ContratK2 => ({
  format: FORMAT_K2, modele: ref, variantes: [{ id: "variante-b", modele: variante }],
  metres: [{ origine: "planche.f11", modele: ref, unites: UNITES_F11_K2, mesure }],
});

// Instantanés F11 du stock sur main : rectangle 2 × 3, extrusion à 2 et modèle vide.
const geometrie = { cle: "geometrie", genre: "geometrie", nom: "", occurrences: [], nombre: 1 } as const;
const origine = { x: 0, y: 0, z: 0 };
const ouvert: MesureF11K2 = {
  lignes: [{ ...geometrie, aretes: 10, faces: 6, nombreFaces: 1, volume: null, motifVolume: "non-solide" }],
  total: { nombre: 1, aretes: 10, faces: 6, nombreFaces: 1, volume: null, volumesEvalues: 0, nonEvalues: [""] },
  encombrement: { min: origine, max: { x: 2, y: 3, z: 0 } },
};
const solide: MesureF11K2 = {
  lignes: [{ ...geometrie, aretes: 28, faces: 32, nombreFaces: 6, volume: 12, motifVolume: null }],
  total: { nombre: 1, aretes: 28, faces: 32, nombreFaces: 6, volume: 12, volumesEvalues: 1, nonEvalues: [] },
  encombrement: { min: origine, max: { x: 2, y: 3, z: 2 } },
};
const vide: MesureF11K2 = {
  lignes: [],
  total: { nombre: 0, aretes: 0, faces: 0, nombreFaces: 0, volume: null, volumesEvalues: 0, nonEvalues: [] },
  encombrement: null,
};

describe("K2 — Atelier/Planche vers Studio", () => {
  it("transporte la capture F11 et relit le modèle et ses variantes pour les deux comptes", () => {
    const attendu = paquet(solide);
    const auteur = vi.fn(lireReference);
    const destinataire = vi.fn(lireReference);
    const resultat = lireContratK2(JSON.parse(JSON.stringify(attendu)), { auteur, destinataire });
    expect(resultat).toEqual({ ok: true, contrat: attendu });
    expect(auteur.mock.calls).toEqual([[ref], [variante]]);
    expect(destinataire.mock.calls).toEqual([[ref], [variante]]);
    if (resultat.ok) expect(resultat.contrat.metres[0]?.mesure.total).not.toBe(solide.total);
  });

  it("sépare le zéro mesuré, le volume non évalué et l'absence de capture", () => {
    expect(lireContratK2(paquet(ouvert), droits)).toEqual({ ok: true, contrat: paquet(ouvert) });
    expect(lireContratK2(paquet(vide), droits)).toEqual({ ok: true, contrat: paquet(vide) });
    // Tous les motifs du métré de la Planche passent ; un motif inconnu, non.
    const avec = (motifVolume: string) => paquet({ ...ouvert, lignes: [{ ...ouvert.lignes[0]!, motifVolume }] } as MesureF11K2);
    for (const motif of ["orientation-incoherente", "relation-coques-non-qualifiee"]) expect(lireContratK2(avec(motif), droits)).toMatchObject({ ok: true });
    expect(lireContratK2(avec("autre"), droits)).toEqual({ ok: false, erreur: "metre-invalide" });
    const sansCapture = { ...paquet(vide), metres: [] };
    expect(lireContratK2(sansCapture, droits)).toEqual({ ok: true, contrat: sansCapture });
  });

  it("refuse une version, une unité ou une révision incohérente sans modifier la capture", () => {
    const p = paquet(ouvert);
    const capture = p.metres[0]!;
    expect(lireContratK2({ ...p, format: "atelier-planche-vers-studio/2" }, droits)).toEqual({ ok: false, erreur: "format-inconnu" });
    expect(lireContratK2({ ...p, metres: [{ ...capture, unites: { ...capture.unites, faces: "cm2" } }] }, droits))
      .toEqual({ ok: false, erreur: "metre-invalide" });
    expect(lireContratK2({ ...p, metres: [{ ...capture, modele: { ...ref, revision: "9" } }] }, droits))
      .toEqual({ ok: false, erreur: "revision-metree-etrangere" });
    expect(lireContratK2({
      ...p, metres: [{ ...capture, mesure: { ...capture.mesure, total: { ...capture.mesure.total, volume: 0 } } }],
    }, droits)).toEqual({ ok: false, erreur: "metre-invalide" });
    expect(lireContratK2({ ...p, variantes: Array(2) }, droits)).toEqual({ ok: false, erreur: "variante-invalide" });
    expect(capture.mesure.total.volume).toBeNull();
  });

  it("refuse la lecture sans autorité", () => {
    expect(lireContratK2(paquet(solide), null)).toEqual({ ok: false, erreur: "droits-insuffisants" });
  });

  it.each(["auteur", "destinataire"] as const)("refuse une variante dont le droit %s a été retiré", cote => {
    const avecRetrait = { ...droits, [cote]: (reference: Readonly<ReferenceModele>) =>
      reference.id === variante.id ? null : lireReference(reference) };
    expect(lireContratK2(paquet(solide), avecRetrait)).toEqual({ ok: false, erreur: "droits-insuffisants" });
  });

  it.each(["auteur", "destinataire"] as const)("refuse la réponse du droit %s pour une autre révision", cote => {
    const revisionVoisine = { ...droits, [cote]: (reference: Readonly<ReferenceModele>) =>
      reference.id === ref.id ? { ...ref, revision: 10 } : lireReference(reference) };
    expect(lireContratK2(paquet(solide), revisionVoisine)).toEqual({ ok: false, erreur: "droits-insuffisants" });
  });
});
