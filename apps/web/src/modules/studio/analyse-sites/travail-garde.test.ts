import { afterEach, describe, expect, it } from "vitest";
import { cadragesNonEnregistres, declarerCadrage } from "../../../lib/cadrage-studio05";
import { oublierSaisies } from "../../../lib/saisie-gardee";
import { couleursInitialesPresentation } from "./palette-presentation";
import { cadrageGarde, fondDe, FOND_VIERGE, poidsBrouillonHistorique, signature, travailGarde, type ContenuEtude, type TravailEtude } from "./travail-garde";

const cadre = { nom: "", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
const contenu = (plus: Partial<ContenuEtude["configuration"]> = {}, reste: Partial<ContenuEtude> = {}): ContenuEtude => ({
  configuration: {
    schema: "studio05-brouillon/1", cadre, revision: 0, references: [], poids: poidsBrouillonHistorique, contraintes: true, mode: "Environnemental", vue: "Perspective",
    couleurs: couleursInitialesPresentation, recit: [], formulaire: cadre, famille: undefined, globe: undefined, referenceSite: undefined, ...plus,
  },
  sources: [], selectionContexte: null, contexteIndisponible: false, ...reste,
});
const travail = (plus: Partial<TravailEtude>): TravailEtude => ({ formulaire: { ...cadre, nom: "Cour" }, formulaireEnregistre: cadre, versionLiee: null, importe: false, ...plus }) as TravailEtude;

afterEach(oublierSaisies);

describe("ce qu'un rechargement perdrait en plus des textes de Cadrer", () => {
  it("une étude vierge n'a rien ; ses textes et sa façon d'être regardée ne comptent pas", () => {
    expect(fondDe(contenu())).toBe(FOND_VIERGE);
    expect(fondDe(contenu({ cadre: { ...cadre, nom: "Cour" }, formulaire: { ...cadre, nom: "Cour" }, revision: 2, mode: "Technique", vue: "Plan 2D", famille: 3 }))).toBe(FOND_VIERGE);
  });
  it("une couleur, un récit, une source ou une zone comptent", () => {
    expect(fondDe(contenu({ couleurs: { ...couleursInitialesPresentation, Eau: "#000000" } }))).not.toBe(FOND_VIERGE);
    expect(fondDe(contenu({ references: [{ id: "a", titre: "A", empreinte: "x" }] }))).not.toBe(FOND_VIERGE);
    expect(fondDe(contenu({}, { selectionContexte: { site: { id: "1", revision: "1" }, zones: [] } as never }))).not.toBe(FOND_VIERGE);
  });
  it("l'ordre des clés est sans effet", () => expect(signature({ a: 1, b: { c: 2, d: 3 } })).toBe(signature({ b: { d: 3, c: 2 }, a: 1 })));
});

describe("travail gardé, écran quitté", () => {
  it("il revient au même compte seulement, et part avec lui", () => {
    travailGarde("a").taper(travail({}));
    expect(travailGarde("a").etat().saisie?.formulaire.nom).toBe("Cour");
    expect(travailGarde("b").etat().saisie).toBeNull();
    oublierSaisies();
    expect(travailGarde("a").etat().saisie).toBeNull();
  });
  it("la session expire alors que l'écran est fermé : le cadrage reste à mettre de côté, jamais celui d'un fichier importé", () => {
    declarerCadrage("a", () => cadrageGarde("a"));
    travailGarde("a").taper(travail({ versionLiee: { id: "12", revision: 3, sources: [] } }));
    expect(cadragesNonEnregistres("a").map((c) => [c.etude, c.formulaire.nom])).toEqual([["12", "Cour"]]);
    expect(cadragesNonEnregistres("b")).toEqual([]);
    travailGarde("a").taper(travail({ importe: true }));
    expect(cadragesNonEnregistres("a")).toEqual([]);
    oublierSaisies();
    expect(cadrageGarde("a")).toBeNull();
  });
});
