import { describe, expect, it } from "vitest";
import en from "../../../../lib/i18n/en.json";
import { Brouillons } from "./brouillons";
import { MESSAGES_CADRE, MESSAGES_QUITTER } from "./messages";

describe("Studio 06 · quitter une étude dont la saisie n'est pas enregistrée", () => {
  it("un formulaire commencé compte jusqu'à sa fermeture, chacun pour soi", () => {
    const b = new Brouillons();
    const poste = { onglet: "analyser", section: "analyser-postes", bloc: "[data-studio-poste-formulaire]" } as const;
    expect([b.aucun(), b.premier()]).toEqual([true, null]);
    const fermerPoste = b.ajouter(poste), fermerTaux = b.ajouter({ ...poste, section: "analyser-flux" });
    expect(b.premier()).toEqual(poste);
    fermerPoste();
    expect(b.aucun()).toBe(false);
    fermerTaux();
    expect(b.aucun()).toBe(true);
    expect(b.enCours()).toEqual({ formulaire: false, publication: false });
    b.ajouter({ onglet: "publier", section: "publier-formulaire", bloc: "[data-studio-publier-redaction]" });
    expect(b.enCours()).toEqual({ formulaire: false, publication: true });
    b.ajouter(poste);
    expect(b.enCours()).toEqual({ formulaire: true, publication: true });
  });

  it("chaque texte de la fenêtre et de ses suites a sa traduction", () => {
    const dictionnaire = en as Record<string, string>;
    for (const t of [...Object.values(MESSAGES_QUITTER), MESSAGES_CADRE.envoiNonConfirme, MESSAGES_CADRE.creationArchivee]) expect(dictionnaire[t], t).toBeTruthy();
  });
});
