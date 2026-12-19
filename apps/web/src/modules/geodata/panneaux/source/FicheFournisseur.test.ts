import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LIBELLES_USAGES, USAGES } from "@parcours/geodata-model";
import { api, type RegistreSourcesRecu, type SourceRegistreRecue } from "../../client";
import { FicheFournisseur, type FicheFournisseurProps } from "./FicheFournisseur";

const source: SourceRegistreRecue = {
  id: "ref-test", producteur: "Producteur témoin", jeu_ou_service: "Produit témoin",
  territoire_declare: "Territoire témoin", url_documentaire: "https://example.org/documentation",
  niveau_preuve: "D", preuve: "Document témoin", acces: "Accès témoin", formats: "Format témoin",
  licence_indicative: "Licence témoin", limites: "Limite témoin", statut: "Statut témoin",
  verification_connecteur: "non_testee", couverture_effective: "inconnue", stockage_effectif: "inconnu",
  droits: { consultation: "autorise", stockage: "refuse", calcul: "invalide" }, politique_candidate: ["Hybride"],
  autorisation_exploitation: false, taxonomie: ["B01.01", "A01.01", "A01.02", "A01.01"],
};
const registre: RegistreSourcesRecu = {
  schema: "test", date: null, statut: null, taxonomieReference: null, empreinte: "empreinte-test", chargeLe: "",
  niveauxPreuve: [{ code: "D", libelle: "Preuve témoin" }],
  domaines: [{ code: "A", nom: "Domaine A" }, { code: "B", nom: "Domaine B" }],
  familles: [{ code: "A01", domaine: "A", nom: "Famille A" }, { code: "B01", domaine: "B", nom: "Famille B" }],
  sousFamilles: [
    { code: "A01.01", famille: "A01", nom: "Premier usage" },
    { code: "A01.02", famille: "A01", nom: "Deuxième usage" },
    { code: "B01.01", famille: "B01", nom: "Autre domaine" },
    { code: "B01.02", famille: "B01", nom: "Sans rattachement" },
  ],
  total: 1, sources: [source],
};

function rendre(options: Partial<FicheFournisseurProps> = {}) {
  return renderToStaticMarkup(createElement(FicheFournisseur, {
    sourceId: source.id, registre, zone: null, retenue: false, onRetour: vi.fn(), onOuvrirDonnee: vi.fn(),
    projections: {
      regroupements: { registreRevision: registre.empreinte },
      references: [{ id: source.id, natures: [
        { code: "N04", provenance: "Nature témoin principale" },
        { code: "N07", provenance: "Nature témoin secondaire" },
      ] }],
    },
    ...options,
  }));
}

afterEach(() => vi.restoreAllMocks());

describe("SRC-2c — fiche fournisseur et produit", () => {
  it("sépare natures, preuve et couverture, sans déduire de couverture du territoire déclaré", () => {
    const html = rendre();
    expect(html).toContain("Producteur témoin");
    expect(html).toContain("Produit témoin");
    expect(html).toMatch(/N04.*Nature témoin principale.*N07.*Nature témoin secondaire/);
    expect(html).toContain("Preuve témoin");
    expect(html).toContain("Territoire témoin");
    expect(html).toContain("Couverture effective</dt><dd>Inconnue");
    expect(html).toContain("Connecteur</dt><dd>Non testé");
    expect(html).toContain("sans autorisation d’exploitation");
    expect(html).toContain("Limite témoin");
  });

  it("rend huit droits distincts avec motifs, y compris pour une valeur invalide ou absente", () => {
    const html = rendre();
    for (const usage of USAGES) expect(html).toContain(LIBELLES_USAGES[usage]);
    expect(html.match(/data-droit="/g)).toHaveLength(8);
    expect(html.match(/data-droit="autorise"/g)).toHaveLength(1);
    expect(html.match(/data-droit="refuse"/g)).toHaveLength(1);
    expect(html.match(/data-droit="inconnu"/g)).toHaveLength(6);
    expect(html).toContain("Stockage : refusé par les conditions de la source");
    expect(html).toContain("Calcul : droit non qualifié pour cette source");
    expect(html).toContain("Usage commercial : droit non qualifié pour cette source");
  });

  it("regroupe les sous-familles de la référence par domaine en dédupliquant leurs codes", () => {
    const html = rendre();
    expect(html).toContain("Sous-familles rattachées (3)");
    expect(html).toContain("Domaines (2)");
    expect(html.match(/data-gd-sous-famille=/g)).toHaveLength(3);
    expect(html).toMatch(/Domaine A.*Premier usage.*Deuxième usage.*Domaine B.*Autre domaine/);
    expect(html).not.toContain("Sans rattachement");
  });

  it("laisse au parent le contrôle de la retenue et n’active aucune action lors de la lecture", () => {
    const diagnostic = vi.spyOn(api, "diagnosticSource");
    const plans = vi.spyOn(api, "plansAcquisition");
    const creation = vi.spyOn(api, "creerPlanAcquisition");
    const onRetenir = vi.fn();
    const html = rendre({ onRetenir });
    expect(html).toContain("Revenir aux résultats");
    expect(html).toContain("data-gd-source-diagnostic");
    expect(html).toContain("data-gd-plan-preparer");
    expect(html).toContain('href="https://example.org/documentation"');
    expect(html).toContain('referrerPolicy="no-referrer"');
    expect(html).toContain(">Retenir</button>");
    expect(rendre({ retenue: true })).toContain('aria-pressed="true" disabled="">Retenue</button>');
    expect(rendre({ motif: "Rétention bloquée" })).toContain("Rétention bloquée");
    expect(diagnostic).not.toHaveBeenCalled();
    expect(plans).not.toHaveBeenCalled();
    expect(creation).not.toHaveBeenCalled();
    expect(onRetenir).not.toHaveBeenCalled();
  });

  it.each([null, "http://example.org", "javascript:alert(1)", "https://a:b@example.org"])(
    "explique l’absence de documentation exploitable pour %s", (url) => {
      const html = rendre({ registre: { ...registre, sources: [{ ...source, url_documentaire: url }] } });
      expect(html).not.toContain("href=");
      expect(html).toContain("Aucun lien de documentation HTTPS disponible.");
    },
  );

  it("ne propose pas les actions d’un autre produit après retrait de la référence", () => {
    const html = rendre({ sourceId: "absente" });
    expect(html).toContain("Référence indisponible.");
    expect(html).not.toContain("Produit témoin");
    expect(html).not.toContain("data-gd-plan-preparer");
    expect(html).not.toContain("data-gd-source-diagnostic");
  });
});
