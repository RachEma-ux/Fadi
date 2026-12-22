/** Extension plomada, M3 · panneau « Murs depuis un DXF » : lecture bornée, décisions vivantes, confirmation, rendu. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MAX_OCTETS_DXF_MURS, modeleVide, poserPropositionDxf, type PropositionDxf } from "@parcours/sandbox-planche-model";
import { confirmationRestantes, contourProposition, decisionsVivantes, filtrerCalques, lireFichierDxf, PanneauMursDxf, propositionMontree, SEUIL_RECHERCHE_CALQUES } from "./panneau-murs-dxf";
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
  it("un DXF binaire est refusé avec son motif, après une lecture hors du fil principal", async () => {
    const f = { size: 30, text: vi.fn(async () => "AutoCAD Binary DXF\r\n\u001a\u0000") };
    const r = await lireFichierDxf(f);
    if ("ok" in r) throw new Error("lecture attendue");
    expect(await r.issue).toEqual({ genre: "fini", resultat: { ok: false, raison: "binaire" } });
  });
  it("M3-r1 : la lecture est annulable (Arrêter) et rend null", async () => {
    const f = { size: 40, text: vi.fn(async () => "0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nM\n10\n0\n20\n0\n11\n1\n21\n0\n0\nENDSEC\n0\nEOF\n") };
    const r = await lireFichierDxf(f);
    if ("ok" in r) throw new Error("lecture attendue");
    r.annuler();
    expect(await r.issue).toBeNull();
  });
  it("M3-r1 : au-delà de 12 calques, un filtre par nom (casse et accents ignorés)", () => {
    expect(SEUIL_RECHERCHE_CALQUES).toBe(12);
    const l = [{ nom: "A-MUR-Porteur" }, { nom: "A-Fenêtre" }, { nom: "Cotes" }];
    expect(filtrerCalques(l, "mur").map((c) => c.nom)).toEqual(["A-MUR-Porteur"]);
    expect(filtrerCalques(l, "FENETRE").map((c) => c.nom)).toEqual(["A-Fenêtre"]);
    expect(filtrerCalques(l, "  ")).toHaveLength(3);
  });
  it("M3-r1 : le panneau n'arrête pas les touches à sa racine (Ctrl+Z reste actif), seulement dans ses champs", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./panneau-murs-dxf.tsx", import.meta.url), "utf8");
    const racine = src.slice(src.indexOf('<div className="planche-controle planche-scinder planche-murs-dxf"'));
    expect(racine.slice(0, racine.indexOf(">"))).not.toContain("onKeyDown");
    expect((src.match(/onKeyDown=\{arreter\}/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
  it("M3-r1 : espace insécable avant « ? » dans la confirmation", () => {
    expect(CATALOGUE.fr["planche.murs-dxf.confirmer"]).toMatch(/\u00a0\?$/);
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
  it("mur à plusieurs traits : toute la bande avant le choix, puis l'épaisseur choisie et son axe", () => {
    // Traits à 0, 0,20 et 0,30 m ; le mur lu est celui de 10 cm, axe à 0,25.
    const p: PropositionDxf = { ...mur("d1"), a: { x: 0, y: 0.25 }, b: { x: 4, y: 0.25 }, epaisseur: 0.1, epaisseurs: [{ epaisseur: 0.1, decalage: 0 }, { epaisseur: 0.2, decalage: -0.15 }, { epaisseur: 0.3, decalage: -0.1 }] };
    const faces = (choix?: number) => [...new Set(contourProposition(propositionMontree(p, choix), 0).map((q) => Math.round(q.y * 1000) / 1000))];
    expect(faces()).toEqual([0, 0.3]);
    expect(faces(0)).toEqual([0.2, 0.3]);
    expect(faces(1)).toEqual([0, 0.2]);
    expect(faces(2)).toEqual([0, 0.3]);
    expect(propositionMontree(mur("d2"), undefined)).toEqual(mur("d2"));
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
