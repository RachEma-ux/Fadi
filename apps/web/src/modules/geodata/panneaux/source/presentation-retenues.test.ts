import { describe, expect, it } from "vitest";
import { lireDroits, type EtatDroit } from "@parcours/geodata-model";
import { couchesRetenuesPourPresentation } from "./presentation-retenues";

const couche = (id: string, versionId: string, etat = "publiee", consultation: EtatDroit = "autorise", tuiles: EtatDroit = "autorise") => ({
  id,
  version: { id: versionId, etat, droits: lireDroits({ consultation, tuiles }) },
});
const reference = (coucheId: string, versionId: string) => ({ coucheId, versionId });

describe("Présentation des couches retenues dans Source", () => {
  it("garde les seules versions retenues, dans l'ordre des références et sans doublon", () => {
    const lecture = [couche("a", "a1"), couche("b", "b1"), couche("c", "c1")];
    const retenues = [reference("b", "b1"), reference("a", "a1"), reference("b", "b1")];

    expect(couchesRetenuesPourPresentation(retenues, lecture, "carte")).toEqual([lecture[1], lecture[0]]);
  });

  it("n'utilise ni une version de remplacement ni une couche qui n'a pas été relue", () => {
    const retenues = [reference("a", "a1"), reference("b", "b1")];
    const lecture = [couche("a", "a2"), couche("autre-couche", "b1")];

    expect(couchesRetenuesPourPresentation(retenues, lecture, "tableau")).toEqual([]);
  });

  it("écarte les versions retirées ou en préparation, même avec des droits de consultation", () => {
    const retenues = [reference("a", "a1"), reference("b", "b1")];
    const lecture = [couche("a", "a1", "retiree"), couche("b", "b1", "preparation")];

    expect(couchesRetenuesPourPresentation(retenues, lecture, "tableau")).toEqual([]);
  });

  it("demande le droit de consultation pour les deux modes", () => {
    const retenues = [reference("a", "a1"), reference("b", "b1")];
    const lecture = [couche("a", "a1", "publiee", "refuse"), couche("b", "b1", "publiee", "inconnu")];

    expect(couchesRetenuesPourPresentation(retenues, lecture, "carte")).toEqual([]);
    expect(couchesRetenuesPourPresentation(retenues, lecture, "tableau")).toEqual([]);
  });

  it("garde distincts les droits de consultation du Tableau et de tuiles de la Carte", () => {
    const retenues = [reference("a", "a1"), reference("b", "b1"), reference("c", "c1")];
    const lecture = [couche("a", "a1", "publiee", "autorise", "refuse"), couche("b", "b1", "publiee", "autorise", "inconnu"), couche("c", "c1")];

    expect(couchesRetenuesPourPresentation(retenues, lecture, "carte")).toEqual([lecture[2]]);
    expect(couchesRetenuesPourPresentation(retenues, lecture, "tableau")).toEqual(lecture);
  });

  it("écarte un couple relu à la fois publié et retiré, quel que soit l'ordre des relectures (SRC-5b)", () => {
    const ref = { coucheId: "c", versionId: "v" };
    const publiee = { id: "c", version: { id: "v", etat: "publiee", droits: lireDroits({ consultation: "autorise", tuiles: "autorise" }) } };
    const retiree = { ...publiee, version: { ...publiee.version, etat: "retiree" } };

    expect(couchesRetenuesPourPresentation([ref], [publiee, retiree], "carte")).toEqual([]);
    expect(couchesRetenuesPourPresentation([ref], [retiree, publiee], "tableau")).toEqual([]);
  });
});
