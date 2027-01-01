import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EntreeRecit } from "@parcours/domain-model";
import dico from "../../../lib/i18n/en.json";
import { MESSAGES_RECIT, MOTIFS_DOSSIER } from "./messages-recit";
import { faitReferenceDossier, phraseRelecture, RecitDossier } from "./RecitDossier";
import { motifDossier, type RelectureImpression } from "./relecture-impression";

const diagramme = { format: "geospatial-diagram/1" as const, id: "gdd_1", revision: 3, zone: { id: "z1", revision: 1 }, empreinte: "a".repeat(64) };
const cartes: EntreeRecit[] = [
  { format: "studio05-recit/2", id: "c-1", titre: "Superposition (témoin)", legende: "Texte saisi.", mode: "Territorial / SIG", vue: "Plan 2D",
    reference: { genre: "diagramme", diagramme } },
  { titre: "Morphologie bâtie", mode: "Volumétrique", vue: "Axonométrie" },
  { format: "studio05-recit/2", id: "c-2", titre: "", legende: "", mode: "Territorial / SIG", vue: "Plan 2D",
    reference: { genre: "situation", zone: { id: "z-1", revision: 2 } } },
  { format: "studio05-recit/2", id: "c-3", titre: "", legende: "", mode: "Environnemental", vue: "Plan 2D",
    reference: { genre: "resultat", resultat: { id: "41", revision: "4" }, representation: { id: "41", revision: "4" } } },
];
const rendre = (recit: EntreeRecit[]) => renderToStaticMarkup(createElement(RecitDossier, { recit }));

describe("Livrer · récit du dossier imprimé (maquette visée)", () => {
  it("présente les seules cartes à référence, numérotées dans l'ordre de l'auteur, avec leur fait et le texte de l'auteur", () => {
    const html = rendre(cartes);
    expect(html.match(/data-dossier-carte="([^"]+)"/g)).toEqual(['data-dossier-carte="c-1"', 'data-dossier-carte="c-2"', 'data-dossier-carte="c-3"']);
    expect(html).toContain('<strong><span translate="no">Superposition (témoin)</span></strong>');
    expect(html).toContain(`<strong>${MESSAGES_RECIT.titresDefaut.situation}</strong>`);
    expect(html).toContain(`<strong>${MESSAGES_RECIT.titresDefaut.resultat}</strong>`);
    expect(html).toContain('<span translate="no">Mode </span><span>Territorial / SIG</span><span translate="no">, vue </span><span>Plan 2D</span>');
    expect(html).toContain("Diagramme GeoData publié, révision 3, zone révision 1");
    expect(html).toContain("Situation de la zone, révision 2");
    expect(html).toContain("Ratio spatial enregistré, résultat révision 4");
    expect(html).toContain('<p translate="no">Texte saisi.</p>');
    expect(html).not.toContain("Morphologie bâtie");
    expect(html).toContain("1 carte importée, sans référence enregistrée, ne figure pas au dossier.");
    // Aucun symbole Unicode de séparation dans le dossier.
    expect(html).not.toMatch(/[·•›→…×]/);
  });

  it("récit vide, ou fait seulement de cartes importées", () => {
    expect(rendre([])).toContain(MESSAGES_RECIT.dossierVide);
    expect(rendre([])).not.toContain("data-dossier-importees");
    const importees = rendre([cartes[1]!, { titre: "Trajectoires solaires", mode: "Environnemental", vue: "Perspective" }]);
    expect(importees).toContain(MESSAGES_RECIT.dossierVide);
    expect(importees).toContain("2 cartes importées, sans référence enregistrée, ne figurent pas au dossier.");
  });

  it("à l'impression, une carte périmée garde sa place et son texte, dit pourquoi ; le dossier date sa relecture (STU-674)", () => {
    const relecture: RelectureImpression = { relueLe: "2026-12-25T20:30:00.000Z", cartes: 3, perimees: [{ carte: "c-1", genre: "diagramme", motif: "zone_divergente" }] };
    const html = renderToStaticMarkup(createElement(RecitDossier, { recit: cartes, relecture }));
    expect(html.match(/data-dossier-perimee="[^"]+"/g)).toEqual(['data-dossier-perimee="c-1"']);
    expect(html).toContain("<strong>Référence périmée.</strong> <span>La zone a changé depuis l’enregistrement de cette carte.</span>");
    expect(html).toContain('<p translate="no">Texte saisi.</p>');
    expect(html).toContain("Références relues à l’impression, le 25.12.2026 à 21 h 30. 1 sur 3 ne se relit plus.");
    expect(html).not.toMatch(/[·•›→…×]/);
    // Hors impression, rien n'est affirmé ; un récit sans carte à référence n'a rien à relire.
    expect(rendre(cartes)).not.toMatch(/périmée|relues/);
    expect(renderToStaticMarkup(createElement(RecitDossier, { recit: [], relecture: { ...relecture, cartes: 0, perimees: [] } }))).not.toContain("relues");
    expect(phraseRelecture({ ...relecture, perimees: [] })).toContain("Toutes se relisent.");
    expect(phraseRelecture({ ...relecture, perimees: [relecture.perimees[0]!, { carte: "c-2", genre: "situation", motif: "zone_absente" }] })).toContain("2 sur 3 ne se relisent plus.");
  });

  it("motif du dossier : par genre, et une phrase générale pour un motif inconnu", () => {
    expect(motifDossier({ carte: "c", genre: "diagramme", motif: "preuve_alteree" })).toBe(MOTIFS_DOSSIER.diagramme_divergent);
    expect(motifDossier({ carte: "c", genre: "resultat", motif: "empreinte_divergente" })).toBe(MOTIFS_DOSSIER.mesure_divergente);
    for (const motif of ["toString", "droit_indisponible"]) expect(motifDossier({ carte: "c", genre: "resultat", motif })).toBe(MOTIFS_DOSSIER.autre);
    for (const cle of [...Object.values(MOTIFS_DOSSIER), MESSAGES_RECIT.dossierPerimee, MESSAGES_RECIT.dossierRelu, MESSAGES_RECIT.dossierReluUne,
      MESSAGES_RECIT.dossierReluPlusieurs, MESSAGES_RECIT.dossierNonRelu]) expect((dico as Record<string, string>)[cle], cle).toBeTruthy();
  });

  it("chaque texte du dossier a sa traduction", () => {
    const en = dico as Record<string, string>;
    for (const cle of [MESSAGES_RECIT.titre, MESSAGES_RECIT.dossierVide, MESSAGES_RECIT.dossierImporteeUne, MESSAGES_RECIT.dossierImporteesPlusieurs,
      MESSAGES_RECIT.genres.situation, MESSAGES_RECIT.genres.diagramme, MESSAGES_RECIT.genres.resultat, "Territorial / SIG", "Plan 2D"]) {
      expect(en[cle], cle).toBeTruthy();
    }
    expect(faitReferenceDossier({ genre: "situation", zone: { id: "z", revision: 7 } })).toBe("Situation de la zone, révision 7");
  });
});
