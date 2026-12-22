import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modeleVide, positionPartagee, modifierAnnotations, qualiteChoisie, REGLAGES_DEFAUT, type Modele } from "@parcours/sandbox-planche-model";
import { annuler, enregistrer, enregistrerZero, historiqueInitial, joindreZero, retablir, type EtatZero } from "./historique";
import { t } from "../messages";
import { cleZeroSession, lireZeroSession, systemeVerticalFige } from "./session-dessin";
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

it("±0,00 pas encore lu du compte : dit « non lu », jamais « non déclaré », et ne se modifie pas", () => {
  const html = renderToStaticMarkup(<SectionZeroProjet nonLu lecture={false} reference={null} qualite={null} erreur={false} onReference={() => {}} onQualite={() => {}} />);
  expect(html).toContain('data-planche-zero="non-lu"');
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-planche-zero-valeur/);
  expect(html).not.toContain('data-planche-zero="non-declare"');
});

it("session partagée : le ±0,00 est en lecture seule, avec son motif", () => {
  const rendu = (session: boolean) => renderToStaticMarkup(<SectionZeroProjet session={session ? t(cleZeroSession({ altitude: 42.84, systemeVertical: "", statut: null }, false)) : null} lecture={session} reference={42.84} qualite={null} erreur={false} onReference={() => {}} onQualite={() => {}} />);
  expect(rendu(true)).toContain("Quittez la session partagée pour modifier le ±0,00.");
  expect(rendu(true).match(/ disabled=""/g)).toHaveLength(3);
  expect(rendu(true)).not.toContain("Cliquez-la");
  expect(rendu(true)).toContain("Une seule valeur");
  expect(rendu(false)).toContain("Cliquez-la");
  expect(rendu(false)).not.toContain("session partagée");
});

describe("±0,00 transmis aux participants d'une session", () => {
  it("lu tel que l'hôte l'a déclaré ; rien d'autre ne passe ; absent = non transmis, jamais 0", () => {
    expect(lireZeroSession({ altitude: 42.84, systemeVertical: "EGM2008", statut: "estimee", e: 1, latitude: 33 })).toEqual({ altitude: 42.84, systemeVertical: "EGM2008", statut: "estimee" });
    expect(lireZeroSession({ altitude: 0, systemeVertical: "", statut: null })).toEqual({ altitude: 0, systemeVertical: "", statut: null });
    expect(lireZeroSession({ altitude: null, systemeVertical: "", statut: null })).toEqual({ altitude: null, systemeVertical: "", statut: null });
    for (const v of [undefined, null, {}, { altitude: "42" }, { altitude: Number.NaN }]) expect(lireZeroSession(v)).toBeNull();
  });

  it("le motif distingue transmis, non évalué et non transmis", () => {
    expect(t(cleZeroSession({ altitude: 0, systemeVertical: "", statut: null }, false))).toContain("Tous les participants voient la même valeur.");
    expect(t(cleZeroSession({ altitude: 0, systemeVertical: "", statut: null }, true))).toBe("Valeur de l’hôte, en lecture seule.");
    expect(t(cleZeroSession({ altitude: null, systemeVertical: "", statut: null }, false))).toContain("Non évalué");
    expect(t(cleZeroSession(null, true))).toContain("non transmis");
  });

  it("une opération ne pose pas un autre système vertical que celui d'avant ; le reste du point de base passe", () => {
    const sansPoint = modeleVide(), ngm = avecPoint("NGM"), egm = avecPoint("EGM2008");
    const r = systemeVerticalFige(sansPoint, ngm);
    expect(r.ecarte).toBe(true);
    expect(r.modele.annotations?.reglages?.pointDeBase).toEqual({ e: 1, n: 2, systeme: "EPSG:26191", rotation: 0 });
    expect(systemeVerticalFige(egm, ngm).modele.annotations?.reglages?.pointDeBase?.systemeVertical).toBe("EGM2008");
    expect(systemeVerticalFige(ngm, ngm)).toEqual({ modele: ngm, ecarte: false });
    expect(systemeVerticalFige(ngm, sansPoint)).toEqual({ modele: sansPoint, ecarte: false });
  });

  it("la position déjà contenue dans le dessin est annoncée à l'hôte", () => {
    expect(positionPartagee(modeleVide())).toBeNull();
    expect(positionPartagee(avecPoint("NGM"))).toBe("point");
    const lieu = { latitude: 33.6, longitude: -7.1, nord: 0 } as NonNullable<NonNullable<Modele["annotations"]>["reglages"]>["emplacement"];
    const avec = (m: Modele) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), emplacement: lieu }; }).modele;
    expect(positionPartagee(avec(modeleVide()))).toBe("emplacement");
    expect(positionPartagee(avec(avecPoint("NGM")))).toBe("les-deux");
  });
});
