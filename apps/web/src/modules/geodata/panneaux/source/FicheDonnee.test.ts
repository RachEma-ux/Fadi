import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { calculerMatriceDisponibilite, lireDroits, type PublicationPourMatrice } from "@parcours/geodata-model";
import type { RegistreSourcesRecu, SourceRegistreRecue } from "../../client";
import { FicheDonnee, type FicheDonneeProps } from "./FicheDonnee";

function source(id: string, territoire: string): SourceRegistreRecue {
  return {
    id, producteur: "Producteur témoin", jeu_ou_service: id, territoire_declare: territoire,
    niveau_preuve: "D", preuve: "Témoin", acces: "", formats: "CSV", url_documentaire: null,
    licence_indicative: "", limites: "", statut: "", verification_connecteur: "", couverture_effective: "verifiee",
    stockage_effectif: "", droits: { consultation: "autorise", export: "refuse" }, politique_candidate: [],
    autorisation_exploitation: false, taxonomie: ["A01.01"],
  };
}

const registre: RegistreSourcesRecu = {
  schema: "test", date: null, statut: null, taxonomieReference: null, empreinte: "v1", chargeLe: "",
  niveauxPreuve: [{ code: "D", libelle: "Preuve documentaire témoin" }],
  domaines: [{ code: "A", nom: "Domaine témoin" }],
  familles: [{ code: "A01", domaine: "A", nom: "Famille témoin" }],
  sousFamilles: [{
    code: "A01.01", famille: "A01", nom: "Sous-famille témoin", exemples: "Attribut témoin",
    limite_specifique: "Limite documentée", action: "Vérification requise",
    pistes: [{ source_id: "Seconde", ordre: 2 }, { source_id: "Première", ordre: 1 }],
  }],
  sources: [source("Seconde", "Territoire témoin"), source("Première", "Indéterminé")], total: 2,
};

function matrice(publications: PublicationPourMatrice[] = []) {
  return calculerMatriceDisponibilite({
    territoire: { pays: "MA", code: null, rang: null, nom: "Territoire témoin" },
    domaines: registre.domaines, familles: registre.familles, sousFamilles: registre.sousFamilles,
    territoiresDeclares: [{ valeur: "Territoire témoin", portee: "pays", pays: ["MA"], justification: "Test" }],
    liens: [{ sousFamille: "A01.01", source: "Seconde", ordre: 2 }, { sousFamille: "A01.01", source: "Première", ordre: 1 }],
    sources: registre.sources.map((s) => ({
      id: s.id, producteur: s.producteur, jeuOuService: s.jeu_ou_service, territoireDeclare: s.territoire_declare,
      licenceIndicative: s.licence_indicative, niveauPreuve: s.niveau_preuve, couvertureEffective: s.couverture_effective,
      urlDocumentaire: s.url_documentaire, droits: lireDroits(s.droits),
    })),
    publications, liensFiches: [{ fiche: "témoin", sousFamille: "A01.01", justification: "Test" }],
  });
}

const projections = {
  regroupements: { registreRevision: "v1" },
  references: [{ id: "Première", natures: [
    { code: "N04", provenance: "Origine principale" },
    { code: "N07", provenance: "Origine supplémentaire" },
  ] }],
};

function rendu(props: Partial<FicheDonneeProps> = {}) {
  return renderToStaticMarkup(createElement(FicheDonnee, {
    code: "A01.01", registre, matrice: matrice(), projections, retenue: false,
    onRetour: vi.fn(), onOuvrirFournisseur: vi.fn(), ...props,
  }));
}

describe("SRC-2b, fiche de donnée", () => {
  it("conserve l’ordre du registre même lorsque SU-4 donne la priorité à la seconde piste", () => {
    const lecture = matrice();
    const entrees = lecture.domaines[0]?.familles[0]?.cellules[0]?.entrees;
    expect(entrees?.map((e) => e.ref)).toEqual(["Seconde", "Première"]);
    const html = rendu({ matrice: lecture });
    expect(html).toMatch(/data-gd-piste="Première".*data-etat="candidat".*data-gd-piste="Seconde".*data-etat="verifie"/);
    expect(html).toContain("Il ne classe ni la qualité ni la précision.");
    expect(html).toMatch(/Origine principale.*Origine supplémentaire.*Preuve documentaire témoin/);
    expect(html).toContain("Limite documentée");
    expect(html).toContain("Vérification requise");
    expect(html).toContain("Usages refusés <strong>1</strong>");
    expect(html).toContain("Usages non qualifiés <strong>6</strong>");
  });

  it("ne devine ni rang, ni disponibilité, ni qualité quand une ancienne réponse omet des champs", () => {
    const sousFamilles = [{ code: "A01.01", famille: "A01", nom: "Ancienne réponse" }];
    const html = rendu({ registre: { ...registre, sousFamilles }, matrice: null });
    expect(html).toContain("L’ordre des pistes est indisponible");
    expect(html).not.toContain("data-gd-piste=");
    expect(html).toContain("Disponibilité Non évalué");
    expect(html).toContain("Aperçu Non évalué");
    expect(html).toContain("Non évalué : la disponibilité n’a pas été lue.");
  });

  it("écarte les liens et sources retirés même si la matrice contient encore leur référence", () => {
    const html = rendu({ registre: { ...registre, sources: [source("Seconde", "Territoire témoin")] } });
    expect(html).not.toContain("Première");
    expect(html).toContain('data-gd-piste="Seconde"');
    const sansLien = registre.sousFamilles.map((s) => ({ ...s, pistes: [] }));
    expect(rendu({ registre: { ...registre, sousFamilles: sansLien } })).not.toContain("data-gd-piste=");
    expect(rendu({ registre: { ...registre, sousFamilles: [] } })).toContain("ne figure plus");
  });

  it("écarte les natures et provenances d’une autre révision", () => {
    const html = rendu({ projections: { ...projections, regroupements: { registreRevision: "v2" } } });
    expect(html).not.toContain("Origine principale");
    expect(html).not.toContain("N07");
    expect(html).toContain("Preuve documentaire témoin");
  });

  it("réserve l’aperçu aux publications consultables présentes sur le territoire, sans lecture implicite", () => {
    const version = {
      fiche: "témoin", versionId: "v-test", coucheId: "c-test", titre: "Publication témoin", producteur: "Témoin",
      libelleVersion: "Édition témoin", millesime: null, licence: "", attribution: "", qualification: "qualifiee",
      droits: lireDroits({ consultation: "autorise" }), raster: false, objetsDansTerritoire: true, empriseIntersecte: true,
    };
    const ouvrir = vi.fn();
    const html = rendu({ matrice: matrice([version]), onOuvrirPublication: ouvrir, prioriteContextuelle: "Instruction documentée" });
    expect(html).toContain('Aperçu <span translate="no">Publication témoin</span>');
    expect(html).toContain("Instruction documentée");
    expect(html).toContain("Qualifiée");
    // Qualité : seulement ce que la fiche de la source déclare ; sinon « non évalué » avec sa raison.
    expect(html).toContain("Non évalué : la source ne déclare ni précision ni limite.");
    const declaree = rendu({ matrice: matrice([{ ...version, precision: "Grille de 90 m" }]) });
    expect(declaree).toContain("Précision et limites déclarées par la source");
    expect(declaree).toMatch(/<strong translate="no">Publication témoin<\/strong><p translate="no">Grille de 90 m<\/p>/);
    expect(declaree).toMatch(/<details class="gd-fd-qualite"[^>]*>/);
    expect(declaree).not.toMatch(/<details[^>]* open/);
    expect(rendu({ matrice: matrice([{ ...version, qualification: "provisoire" }]) })).toContain("Provisoire");
    expect(ouvrir).not.toHaveBeenCalled();
    for (const ecart of [{ droits: lireDroits({}) }, { objetsDansTerritoire: false, empriseIntersecte: false }]) {
      const cache = rendu({ matrice: matrice([{ ...version, ...ecart }]), onOuvrirPublication: ouvrir });
      expect(cache).not.toContain("Publication témoin");
      expect(cache).not.toContain("Qualifiée");
      expect(cache).toContain("Aperçu Non évalué");
      expect(cache).toContain("Non évalué : aucune version publiée à consulter sur ce territoire.");
    }
  });
});
