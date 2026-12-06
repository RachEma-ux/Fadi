import { describe, expect, it } from "vitest";
import { ajouterRectangle, metre, modeleVide, pousserTirer, type Metre } from "@parcours/sandbox-planche-model";
import { FORMAT_K2, UNITES_F11_K2, lireContratK2, type ContratK2 } from "./contrat-atelier-planche-k2";

const ref = { origine: "planche", id: "planche-temoin", revision: 9 } as const;
const variante = { origine: "atelier", id: "atelier-temoin", revision: "r2" } as const;
const paquet = (mesure: Metre): ContratK2 => ({
  format: FORMAT_K2, modele: ref, variantes: [{ id: "variante-b", modele: variante }],
  metres: [{ origine: "planche.f11", modele: ref, unites: UNITES_F11_K2, mesure }],
});
const plan = () => ajouterRectangle(modeleVide(), { x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 0, y: 3, z: 0 }).modele;

describe("K2 — Atelier/Planche vers Studio", () => {
  it("transporte sans recalcul la capture du métré F11 réel et lie les variantes à leurs révisions", () => {
    const m = plan();
    const f = Object.keys(m.racine.faces)[0]!;
    const capture = metre(pousserTirer(m, f, 2).modele, { portee: "tout" });
    const attendu = paquet(capture);
    expect(capture.total.volume).toBeCloseTo(12);
    const resultat = lireContratK2(JSON.parse(JSON.stringify(attendu)));
    expect(resultat).toEqual({ ok: true, contrat: attendu });
    if (resultat.ok) expect(resultat.contrat.metres[0]?.mesure.total).not.toBe(capture.total);
  });

  it("sépare le zéro d'une grandeur mesurée, le volume non évalué, et la capture absente", () => {
    const capture = metre(plan(), { portee: "tout" });
    expect(capture.lignes[0]).toMatchObject({ faces: 6, volume: null, motifVolume: "non-solide" });
    const vide = metre(modeleVide(), { portee: "tout" });
    expect(vide.total).toMatchObject({ faces: 0, volume: null });
    expect(lireContratK2(paquet(capture))).toEqual({ ok: true, contrat: paquet(capture) });
    expect(lireContratK2(paquet(vide))).toEqual({ ok: true, contrat: paquet(vide) });
    expect(lireContratK2({ ...paquet(vide), metres: [] }).ok).toBe(true);
  });

  it("refuse une version, une unité ou une révision de source incohérente sans modifier la capture", () => {
    const p = paquet(metre(plan(), { portee: "tout" }));
    const c = p.metres[0]!;
    expect(lireContratK2({ ...p, format: "atelier-planche-vers-studio/2" })).toEqual({ ok: false, erreur: "format-inconnu" });
    expect(lireContratK2({ ...p, metres: [{ ...c, unites: { ...c.unites, faces: "cm2" } }] })).toEqual({ ok: false, erreur: "metre-invalide" });
    expect(lireContratK2({ ...p, metres: [{ ...c, modele: { ...ref, revision: 10 } }] })).toEqual({ ok: false, erreur: "revision-metree-etrangere" });
    expect(lireContratK2({ ...p, metres: [{ ...c, mesure: { ...c.mesure, total: { ...c.mesure.total, volume: 0 } } }] })).toEqual({ ok: false, erreur: "metre-invalide" });
    expect(lireContratK2({ ...p, variantes: Array(2) })).toEqual({ ok: false, erreur: "variante-invalide" });
    expect(c.mesure.total.volume).toBeNull();
  });
});
