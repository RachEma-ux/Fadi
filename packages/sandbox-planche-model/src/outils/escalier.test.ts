/** Outil Escalier (cas 4, lot C1, étape 4c) : deux clics, longueur tapée, refus nommés. */
import { describe, expect, it } from "vitest";
import { escaliersDuModele } from "../escaliers.js";
import { modeleVide, type Modele } from "../geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "../niveaux.js";
import { ERREUR_ESCALIER_PARAMETRES, MOTIFS_ERREUR_ESCALIER, arriveeTapee, machineEscalier, type EtatEscalier } from "./escalier.js";
import { clic, partie, saisie, survol } from "./essais-formes.js";

function niveaux(solFini: boolean): { m: Modele; r1: string; r2: string } {
  const ok = <T,>(r: { ok: true; modele: Modele; id: string } | { ok: false } | T) => r as { ok: true; modele: Modele; id: string };
  const a = ok(ajouterNiveau(modeleVide(), { nom: "R+1", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+2", altitude: 3, hauteur: 3 }));
  let m = b.modele;
  if (solFini) m = ok(modifierSolFini(ok(modifierSolFini(m, a.id, 0)).modele, b.id, 0)).modele;
  return { m, r1: a.id, r2: b.id };
}
const avec = (m: Modele, depart: string, arrivee: string) => {
  const p = partie<EtatEscalier>(machineEscalier, m);
  const base = p.ctx;
  p.ctx = () => ({ ...base(), parametresEscalier: { depart, arrivee, largeur: 1, contremarches: 16, paillasse: 0.18 } });
  return p;
};

describe("outil Escalier", () => {
  it("deux clics : pied puis arrivée, un pas « Escalier »", () => {
    const { m, r1, r2 } = niveaux(true);
    const p = avec(m, r1, r2).jouer(clic(0, 0), clic(4.2, 0));
    expect(p.operations).toEqual(["Escalier"]);
    expect(escaliersDuModele(p.modele)).toHaveLength(1);
  });

  it("longueur tapée dans la direction du curseur", () => {
    const { m, r1, r2 } = niveaux(true);
    const p = avec(m, r1, r2).jouer(clic(0, 0), survol(1, 0), saisie("4.5"));
    const [e] = escaliersDuModele(p.modele);
    expect(Math.hypot(e!.b.x - e!.a.x, e!.b.y - e!.a.y)).toBeCloseTo(4.5, 9);
  });

  it("longueur tapée : la direction du curseur est ramenée en plan (curseur accroché plus haut que le pied)", () => {
    const b = arriveeTapee({ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 3 }, 5)!;
    expect(Math.hypot(b.x, b.y)).toBeCloseTo(5, 9);
    expect(arriveeTapee({ x: 1, y: 1, z: 0 }, { x: 1, y: 1, z: 2 }, 3)).toBeNull();
  });

  it("niveaux sans sol fini : non évaluée, rien de posé ; sans paramètres : refus ; Échap", () => {
    const { m, r1, r2 } = niveaux(false);
    const p = avec(m, r1, r2).jouer(clic(0, 0), clic(4, 0));
    expect(p.operations).toEqual([]);
    expect(p.etat.erreur).toBe(MOTIFS_ERREUR_ESCALIER["non-evaluee"]);
    const q = partie<EtatEscalier>(machineEscalier, m).jouer(clic(0, 0));
    expect(q.etat.erreur).toBe(ERREUR_ESCALIER_PARAMETRES);
    const s = avec(m, r1, r2).jouer(clic(0, 0), { genre: "echap" });
    expect(s.etat.pied).toBeNull();
  });
});
