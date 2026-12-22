import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modeleVide, modifierAnnotations, qualiteChoisie, REGLAGES_DEFAUT, type Modele } from "@parcours/sandbox-planche-model";
import { annuler, enregistrer, enregistrerZero, historiqueInitial, joindreZero, retablir, type EtatZero } from "./historique";
import { EtiquetteVise, SectionZeroProjet } from "./panneaux-l5";

const zero = (altitudeRef: number | null, systemeVertical = "", statut: "declaree" | "estimee" | null = null): EtatZero =>
  ({ altitudeRef, altitudeQualite: systemeVertical || statut ? { systemeVertical, statut } : null });
const avecPoint = (systemeVertical: string): Modele =>
  modifierAnnotations(modeleVide(), (a) => { a.reglages = { ...REGLAGES_DEFAUT, pointDeBase: { e: 1, n: 2, systeme: "EPSG:26191", systemeVertical, rotation: 0 } }; }).modele;

describe("±0,00 du projet dans l'historique", () => {
  it("le système du ±0,00 et celui du point de base forment un seul pas, annulé et rétabli ensemble", () => {
    const ancien = avecPoint("NGM"), nouveau = avecPoint("EGM2008");
    const h = enregistrerZero(historiqueInitial(ancien), nouveau, "±0,00", zero(42.84, "NGM"), zero(42.84, "EGM2008", "estimee"));
    expect(h.passe).toHaveLength(1);
    expect(h.present.zero?.avant).toEqual(zero(42.84, "NGM"));
    const retour = annuler(h)!;
    expect(retour.present.modele).toBe(ancien);
    expect(retour.futur[0]?.zero).toEqual({ avant: zero(42.84, "NGM"), apres: zero(42.84, "EGM2008", "estimee") });
    expect(retablir(retour)!.present).toBe(h.present);
  });

  it("le ±0,00 change sans point de base : un pas quand même ; sans changement : aucun", () => {
    const m = modeleVide();
    const h = historiqueInitial(m);
    expect(enregistrerZero(h, m, "±0,00", zero(null), zero(42.84)).passe).toHaveLength(1);
    expect(enregistrerZero(h, m, "±0,00", zero(42.84, "NGM"), zero(42.84, "NGM"))).toBe(h);
  });

  it("l'altitude reçue avec l'Emplacement rejoint son pas, et une correction de mesure la garde", () => {
    const h = joindreZero(enregistrer(historiqueInitial(modeleVide()), avecPoint("NGM"), "Emplacement"), zero(null), zero(42.84));
    expect(h.passe).toHaveLength(1);
    expect(h.present.zero).toEqual({ avant: zero(null), apres: zero(42.84) });
    expect(enregistrer(h, avecPoint("EGM2008"), "Emplacement", true).present.zero).toEqual(h.present.zero);
  });
});

it("altitude sans système déclaré : « non évalué », jamais « NGF »", () => {
  const html = renderToStaticMarkup(<EtiquetteVise z={3} reference={42.84} />);
  expect(html).toContain("45,84 (système non évalué)");
  expect(html).not.toContain("NGF");
  expect(renderToStaticMarkup(<EtiquetteVise z={3} reference={42.84} systemeVertical="EGM2008" />)).toContain("45,84 EGM2008");
});

it("en désaccord, choisir un statut ne tranche pas ; saisir un système, si", () => {
  const desaccord = { zero: "EGM2008", point: "NGM" };
  expect(qualiteChoisie({ systemeVertical: "", statut: "estimee" }, desaccord)).toEqual({ qualite: { systemeVertical: "EGM2008", statut: "estimee" }, aligner: false });
  expect(qualiteChoisie({ systemeVertical: "NGM", statut: null }, desaccord)).toEqual({ qualite: { systemeVertical: "NGM", statut: null }, aligner: true });
  expect(qualiteChoisie({ systemeVertical: "", statut: null }, null)).toEqual({ qualite: { systemeVertical: "", statut: null }, aligner: true });
});

it("session partagée : le ±0,00 est en lecture seule, avec son motif", () => {
  const rendu = (session: boolean) => renderToStaticMarkup(<SectionZeroProjet session={session} lecture={session} reference={42.84} qualite={null} erreur={false} onReference={() => {}} onQualite={() => {}} />);
  expect(rendu(true)).toContain("Quittez la session partagée pour modifier le ±0,00.");
  expect(rendu(true).match(/ disabled=""/g)).toHaveLength(3);
  expect(rendu(false)).not.toContain("session partagée");
});
