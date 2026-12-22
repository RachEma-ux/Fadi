import { expect, describe, it } from "vitest";
import { MESSAGES_PROBLEME_DELEGATION, STUDIO_LIMITES_EXIGENCES, StudioValidationError, validerExigences } from "@parcours/atelier-model";
import { ApiError } from "../../lib/api";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { ErreurExigences } from "./exigences/api-exigences";
import { LIBELLE_REFUS_ENREGISTRE } from "./quantites/quantites-vue";
import { horsEcran, phrase, PHRASE_NON_AFFICHEE, PHRASE_REFUS, raisonsDuChamp, raisonsDuRefus } from "./refus-saisie";

const exigence = { id: "e1", libelle: "Volume", metrique: { type: "total", grandeur: "volume-net" }, comparaison: "<=", valeur: 1, unite: "m3", source: "Programme" };
const refusModele = (e: unknown) => {
  try { validerExigences([e], "exigences"); } catch (x) { if (x instanceof StudioValidationError) return new ErreurExigences(400, "invalid_input", x.message, { error: "invalid_input", message: x.message, path: x.path }); }
  throw new Error("refus attendu");
};

describe("raisons d'un refus de saisie", () => {
  it("lit une raison par champ, sans doublon ni entrée mal formée", () => {
    const e = new ApiError(400, "invalid_input", null, { raisons: [{ chemin: "pieces.0.name", raison: "Valeur obligatoire." }, { chemin: "pieces.1.name", raison: "Valeur obligatoire." }, { chemin: 3 }, null] });
    const r = raisonsDuRefus(e);
    expect(raisonsDuChamp(r, "pieces")).toEqual(["Valeur obligatoire."]);
    expect(raisonsDuChamp(r, "piece")).toEqual([]);
  });
  it("retire le chemin technique de la phrase d'une règle du modèle", () => {
    const r = raisonsDuRefus(refusModele({ ...exigence, libelle: "x".repeat(STUDIO_LIMITES_EXIGENCES.libelle + 1) }));
    expect(r).toEqual([{ chemin: "exigences.0.libelle", raison: `Libellé de ${STUDIO_LIMITES_EXIGENCES.libelle} caractères au plus.` }]);
  });
  it("ne lit rien d'un conflit, d'un refus de droit ou d'une panne", () => {
    for (const e of [new ApiError(409, "archived", null, { error: "archived" }), new ApiError(403, "forbidden"), new TypeError("réseau"), null]) expect(raisonsDuRefus(e)).toEqual([]);
  });
  it("rattache au champ un refus qui ne porte qu'un code et une phrase", () => {
    expect(raisonsDuRefus(new ApiError(400, "invalid_input", null, { error: "invalid_input", code: "piece_invalide", message: "Fichier illisible" }))).toEqual([{ chemin: "pieces", raison: "Fichier illisible." }]);
    expect(raisonsDuRefus(new ApiError(400, "motif_trop_long", null, { error: "motif_trop_long", message: "Motif de 2000 caractères au plus." }))).toEqual([{ chemin: "motif", raison: "Motif de 2000 caractères au plus." }]);
    expect(raisonsDuRefus(new ApiError(400, "invalid_input", null, { error: "invalid_input", code: "unknown_objects", message: "Objet absent" }))).toEqual([]);
  });
  it("chaque phrase a son anglais", () => {
    const t = new Traducteur(en);
    const serveur = ["Valeur obligatoire.", "Nombre attendu.", "Valeur non valide.", "200 caractères au plus.", "2 caractères au moins.", "Un seul élément au plus.", "5 éléments au plus.", "2 éléments au moins.", "Choisissez au moins un élément.",
      "Valeur maximale : 100.", "Valeur minimale : 0.", "Valeur inférieure à 3 attendue.", "Valeur supérieure à 0 attendue.", "Format non reconnu.", "Choix non reconnu.", "Champ non reconnu.", PHRASE_REFUS, ...Object.values(LIBELLE_REFUS_ENREGISTRE).map(phrase), ...Object.values(MESSAGES_PROBLEME_DELEGATION).map(phrase)];
    const modele = [{ libelle: "" }, { libelle: "x".repeat(9999) }, { libelle: " a" }, { source: "x".repeat(9999) }, { valeur: Number.NaN }, { comparaison: "?" }, { tolerance: 1 }, { comparaison: "=", tolerance: -1 },
      { metrique: { type: "objet", objetId: "", grandeur: "volume-net" } }, { metrique: { type: "total", grandeur: "volume-net", calqueId: "x".repeat(200) } }, { origine: { reference: "x".repeat(9999) } }]
      .flatMap((x) => raisonsDuRefus(refusModele({ ...exigence, ...x }))).map((r) => r.raison);
    const manque = [...serveur, ...modele].filter((p) => t.traduire(p) === p);
    expect(manque).toEqual([]);
  });
});

describe("raisons des champs absents de l'écran", () => {
  const raison = "Valeur obligatoire.";
  it("un champ connu porte son libellé, un champ inconnu jamais son nom technique", () => {
    const r = horsEcran([{ chemin: "titre", raison }, { chemin: "exigences.1.libelle", raison }, { chemin: "definition.niveau.z", raison }, { chemin: "revisionId", raison }, { chemin: "motif", raison }], ["motif"], "fr");
    expect(r.lignes).toEqual([{ nom: "Titre", raison }, { nom: "Libellé (exigence 2)", raison }, { nom: "", raison: PHRASE_NON_AFFICHEE }]);
    expect(r.inconnues.map((x) => x.chemin)).toEqual(["definition.niveau.z", "revisionId"]);
    expect((en as Record<string, string>)[PHRASE_NON_AFFICHEE]).toBeTruthy();
  });
  it("le libellé suit la langue ; une règle sans champ garde sa phrase", () => {
    expect(horsEcran([{ chemin: "titre", raison }, { chemin: "", raison }], [], "en").lignes).toEqual([{ nom: "Title", raison }, { nom: "", raison }]);
  });
});
