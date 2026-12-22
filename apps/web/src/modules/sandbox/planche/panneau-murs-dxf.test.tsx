/** Extension plomada, M3 · panneau « Murs depuis un DXF » : lecture bornée, décisions vivantes, confirmation, rendu. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MAX_OCTETS_DXF_MURS, modeleVide, poserPropositionDxf, type PropositionDxf } from "@parcours/sandbox-planche-model";
import { confirmationRestantes, contourProposition, decisionsVivantes, lireFichierDxf, PanneauMursDxf } from "./panneau-murs-dxf";
import { CATALOGUE, t } from "../messages";

const mur = (id: string, genres: readonly ("porte" | "fenetre" | "non-qualifiee")[] = []): PropositionDxf => ({
  id, a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, epaisseur: 0.2, longueur: 4, ecart: 0,
  baies: genres.map((genre, i) => ({ genre, distance: 0.5 + i * 1.5, largeur: 0.9 })),
});
const props = (lecture = false) => ({
  lecture, modele: modeleVide(), separateur: "," as const, reglagesScan: { epaisseurMin: "0,08", epaisseurMax: "0,50", longueur: "0,50" },
  altitude: 0, niveau: null, poser: vi.fn(), montrer: vi.fn(), cadrer: vi.fn(), onFermer: vi.fn(), mobile: false,
});

describe("M3 · murs depuis un DXF, panneau", () => {
  it("un fichier trop lourd est refusé sans être lu", async () => {
    const f = { size: MAX_OCTETS_DXF_MURS + 1, text: vi.fn(async () => "") };
    expect(await lireFichierDxf(f)).toEqual({ ok: false, raison: "taille" });
    expect(f.text).not.toHaveBeenCalled();
  });
  it("un DXF binaire est refusé avec son motif", async () => {
    const f = { size: 30, text: vi.fn(async () => "AutoCAD Binary DXF\r\n\u001a\u0000") };
    expect(await lireFichierDxf(f)).toEqual({ ok: false, raison: "binaire" });
  });
  it("« Accepter les restantes » demande confirmation sur téléphone, et partout avec une baie non qualifiée", () => {
    expect(confirmationRestantes([mur("d1"), mur("d2", ["porte", "fenetre"])], false)).toBe(false);
    expect(confirmationRestantes([mur("d1"), mur("d2")], true)).toBe(true);
    expect(confirmationRestantes([mur("d1"), mur("d2", ["non-qualifiee"])], false)).toBe(true);
  });
  it("un mur accepté puis annulé repasse en attente ; un écart reste écarté", () => {
    const p = mur("d1");
    const r = poserPropositionDxf(modeleVide(), p, { hauteur: 2.5, baie: null, altitude: 0, niveau: null });
    if (!r.ok) throw new Error(r.erreur);
    const dec = { d1: "accepte", d2: "ecarte" } as const;
    expect(decisionsVivantes(dec, { d1: r.mur }, r.modele)).toEqual(dec);
    expect(decisionsVivantes(dec, { d1: r.mur }, modeleVide())).toEqual({ d2: "ecarte" });
  });
  it("le contour suit l'axe et l'épaisseur relevés", () => {
    const c = contourProposition(mur("d1"), 1);
    expect(c.map((q) => [q.x, q.y, q.z])).toEqual([[0, -0.1, 1], [4, -0.1, 1], [4, 0.1, 1], [0, 0.1, 1]]);
  });
  it("à l'ouverture : bouton de fichier avec son icône, rien d'autre tant qu'aucun fichier n'est lu", () => {
    const html = renderToStaticMarkup(createElement(PanneauMursDxf, props()));
    expect(html).toContain('data-planche-murs-dxf="fichier"');
    expect(html).toContain("data-planche-murs-dxf-fichier");
    expect(html).toContain(t("planche.murs-dxf.choisir"));
    expect(html).toContain("<svg");
    expect(html).not.toContain("data-planche-murs-dxf-chercher");
  });
  it("en lecture seule, le choix du fichier est désactivé", () => {
    const html = renderToStaticMarkup(createElement(PanneauMursDxf, props(true)));
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-planche-murs-dxf-fichier/);
  });
  it("chaque texte du panneau existe en français et en anglais, et diffère", () => {
    const cles = Object.keys(CATALOGUE.fr).filter((k) => k.startsWith("planche.murs-dxf.") || k === "panneau.murs-dxf");
    expect(cles.length).toBeGreaterThan(50);
    for (const k of cles) expect(CATALOGUE.en[k as keyof typeof CATALOGUE.en], k).not.toBe(CATALOGUE.fr[k as keyof typeof CATALOGUE.fr]);
  });
});
