import { describe, expect, it, vi } from "vitest";
import type { FenetreComposee } from "@parcours/sandbox-planche-model";
import { toucherReperage, type ActionsReperage, type SaisieReperage } from "./reperage-feuille-ui";

const fenetres: FenetreComposee[] = ["source", "detail"].map((id) => ({
  id, x: 30, y: 20, largeur: 120, hauteur: 120, echelle: 5, titre: id, depasse: false, vide: false,
}));
const etat = { mode: "symbole", fenetre: "detail" } as const;
function scenario(lierAuDetail: boolean, detailActif: string | null = "detail") {
  const actions = { poserSymbole: vi.fn(), poserSymboleLie: vi.fn() } as unknown as ActionsReperage;
  const s = {
    detailActif, lierAuDetail, setHorsDetail: vi.fn(),
    symboleChoisi: { nom: "Repère", taille: 2, reel: true },
  } as unknown as SaisieReperage;
  return { s, actions };
}

describe("D5a : clic en mode de pose d'un symbole", () => {
  it("conserve la pose papier et le choix d'échelle historique", () => {
    const { s, actions } = scenario(false);
    expect(toucherReperage(etat, s, actions, fenetres, 30.14, 25.34)).toBe(true);
    expect(actions.poserSymbole).toHaveBeenCalledWith({ nom: "Repère", x: 30.1, y: 25.3, taille: 2, rotation: 0, fenetre: "source" });
    expect(actions.poserSymboleLie).not.toHaveBeenCalled();
  });
  it("lie au détail actif même si une autre fenêtre est superposée", () => {
    const { s, actions } = scenario(true);
    toucherReperage(etat, s, actions, fenetres, 31.123, 25.321);
    expect(actions.poserSymboleLie).toHaveBeenCalledWith("detail", { nom: "Repère", x: 31.123, y: 25.321, rotation: 0, taille: 2 }, true);
    expect(actions.poserSymbole).not.toHaveBeenCalled();
  });
  it.each([{ actif: "detail", x: 8 }, { actif: null, x: 50 }])("refuse le hors-cadre ou le détail disparu (%j)", ({ actif, x }) => {
    const { s, actions } = scenario(true, actif);
    expect(toucherReperage(etat, s, actions, fenetres, x, 40)).toBe(true);
    expect(s.setHorsDetail).toHaveBeenCalledWith(true);
    expect(actions.poserSymbole).not.toHaveBeenCalled();
    expect(actions.poserSymboleLie).not.toHaveBeenCalled();
  });
});
