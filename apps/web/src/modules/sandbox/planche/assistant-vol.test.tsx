import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { accepterPlanDeVol, ajouterRectangle, modeleVide, proposerPlanDeVol, v3 } from "@parcours/sandbox-planche-model";
import { bilanProposition, changementsPresentation, planDeVolPropose, type PropositionPresentation } from "@parcours/sandbox-planche-model";
import { insecable, phraseDuree, SectionAssistantVol, texteDemandeAssistant, type EtatAssistantVol } from "./assistant-vol";

const dessin = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele;
const modele = accepterPlanDeVol(dessin, proposerPlanDeVol(dessin).plan);
const hostile = "<img src=x onerror=alert(1)>";
const etat = (o: Partial<EtatAssistantVol> = {}): EtatAssistantVol => {
  const presentation: PropositionPresentation = { demande: hostile, essai: 2, plans: [{ plan: 0, duree: 30, texte: hostile }], hypotheses: [hostile] };
  return {
    ouverte: true, setOuverte: () => {}, liste: [], branche: true, demande: "", setDemande: () => {}, raison: null, ecartes: [], basculer: () => {}, avis: null, occupe: false,
    disponibilite: () => ({ disponible: true, motif: null }), executer: () => {}, verifierIssue: () => {}, apercu: null, planAccepte: true,
    p: { id: "1", empreinte: "e", base: "b", expiration: 0, nomJeton: hostile, demande: { versionBase: 1, presentation }, perimee: false },
    lue: { gardee: presentation, changements: changementsPresentation(modele, presentation), parts: new Map(bilanProposition(modele, presentation).plans.map((x) => [x.plan, x])), acceptable: true, plan: planDeVolPropose(modele, presentation) },
    ...o,
  };
};
const rendu = (e: EtatAssistantVol) => renderToStaticMarkup(<SectionAssistantVol etat={e} titres={[{ titre: "Arrivée", saisi: false }]} bouton={(id, texte) => <button key={id} data-id={id}>{texte}</button>}
  ouvrirAgents={{ picto: { nom: "robot", source: "tabler", teinte: "camera" }, executer: () => {} }} brouillonDifferent={false} cachee={false} />);

describe("section « Assistant » du plan de vol", () => {
  it("affiche tout ce qui vient de l'assistant comme du texte, jamais interprété", () => {
    const html = rendu(etat());
    expect(html).not.toContain("<img");
    expect(html.split("&lt;img src=x onerror=alert(1)&gt;").length - 1).toBe(4);
    expect(html).toContain("essai 2 sur 3");
  });
  it("dit de quoi la durée est une part, et dans quel sens elle change", () => {
    expect(phraseDuree(0.08, 0.11)).toBe("Durée\u00a0: 11\u00a0% de la visite, au lieu de 8\u00a0%");
    expect(phraseDuree(0.081, 0.084)).toBe("Durée\u00a0: 8,4\u00a0% de la visite, au lieu de 8,1\u00a0%");
    expect(phraseDuree(0.08, 0.08001)).toContain("moins de 0,1");
  });
  it("ne laisse jamais un guillemet seul à la ligne", () => {
    for (const html of [rendu(etat()), rendu(etat({ p: null, lue: null })), rendu(etat({ p: null, lue: null, branche: false }))]) expect(html).not.toMatch(/« | »/);
  });
  it("garde une valeur et son unité sur la même ligne, à l'affichage seulement", () => {
    expect(insecable("Séjour de 45 m², porte de 90 cm, 2 045 m³ et 8 %")).toBe("Séjour de 45\u00a0m², porte de 90\u00a0cm, 2\u00a0045\u00a0m³ et 8\u00a0%");
    expect(insecable("3 murs, 2 baies, 45\nm")).toBe("3 murs, 2 baies, 45\nm");
  });
  it("dépassée : ni changements ni accord, la demande de la personne à recopier", () => {
    const html = rendu(etat({ raison: "perimee" }));
    expect(html).toContain("Proposition dépassée");
    expect(html).not.toContain("accepter-proposition-vol");
    expect(html).not.toContain("onerror");
    expect(html).toContain("Fermer");
    expect(html).not.toContain("Refuser");
  });
  it("la demande copiée porte l'identifiant et les outils, rien du lieu ni du nom du projet", () => {
    expect(texteDemandeAssistant("p1", " Plus calme ")).toBe("Plus calme\n\nPlanche Fadi p1. Lisez la présentation avec planche_presentation_lire, puis déposez votre proposition avec planche_presentation_proposer.");
  });
});
