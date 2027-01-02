import { beforeEach, describe, expect, it } from "vitest";
import { oublierSaisies, saisiePour } from "../../../../lib/saisie-gardee";
import { cleFormulaire, etudeQuittee, formulaireCommence, noterEtudeQuittee, noterVueQuittee, oublierFormulaires, vueQuittee } from "./etude-quittee";

const CLE = "studio06:etude:1:contenu";
const commencer = (nom: Parameters<typeof cleFormulaire>[1], etude = CLE) => saisiePour<unknown>(cleFormulaire(etude, nom), null).taper({ saisie: "commencé" });

describe("Studio 06 · étude quittée avec une saisie non enregistrée", () => {
  beforeEach(oublierSaisies);

  it("se retrouve tant qu'une saisie ou un formulaire de cette étude attend", () => {
    noterEtudeQuittee({ cle: CLE });
    expect(etudeQuittee()).toBeNull();
    commencer("poste", "studio06:etude:2:contenu");
    expect(etudeQuittee()).toBeNull();
    commencer("poste");
    expect(etudeQuittee()).toEqual({ cle: CLE });
    oublierFormulaires(CLE);
    expect(etudeQuittee()).toBeNull();
    saisiePour(CLE, "lue").taper("changée");
    expect(etudeQuittee()).toEqual({ cle: CLE });
  });

  it("garde l'onglet et le scénario quittés avec elle seulement", () => {
    noterVueQuittee(CLE, { onglet: "analyser", scenario: "B" });
    expect(vueQuittee(CLE)).toBeNull();
    commencer("taux");
    noterVueQuittee(CLE, { onglet: "analyser", scenario: "B" });
    expect(vueQuittee(CLE)).toEqual({ onglet: "analyser", scenario: "B" });
  });

  it("le texte de publication suit sa propre règle", () => {
    commencer("publication");
    oublierFormulaires(CLE);
    expect(formulaireCommence(CLE)).toBe(true);
  });

  it("rien ne reste après la déconnexion", () => {
    commencer("poste");
    noterEtudeQuittee({ cle: CLE });
    noterVueQuittee(CLE, { onglet: "analyser", scenario: "B" });
    oublierSaisies();
    commencer("poste");
    expect(etudeQuittee()).toBeNull();
    expect(vueQuittee(CLE)).toBeNull();
  });
});
