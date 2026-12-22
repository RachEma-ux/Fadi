import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EntreeRecit } from "@parcours/domain-model";
import { RecitEtude, type RecitEtudeProps } from "./RecitEtude";
import { MESSAGES_RECIT, MOTIFS_RECIT } from "./messages-recit";

const situation: EntreeRecit = { format: "studio05-recit/2", id: "c-1", titre: "Situation (témoin)", legende: "Texte saisi.",
  mode: "Territorial / SIG", vue: "Plan 2D", reference: { genre: "situation", zone: { id: "z-1", revision: 2 } } };
const importee: EntreeRecit = { titre: "Morphologie bâtie", mode: "Volumétrique", vue: "Axonométrie" };
const rendre = (p: Partial<RecitEtudeProps>) => renderToStaticMarkup(createElement(RecitEtude, {
  recit: [], modifier: () => {}, vueCourante: { etat: "sans_reference" }, relire: async () => ({ etat: "disponible" as const }), ...p,
}));

describe("ASP-L13b · éditeur du récit", () => {
  it("récit vide : rien à lire, aucune vue adossée", () => {
    const html = rendre({});
    expect(html).toContain(MESSAGES_RECIT.vide);
    expect(html).toContain("0 carte sur 24");
    expect(html).toMatch(/<button type="button" class="as-primary" disabled=""><svg[^>]*data-tabler-icon="plus"/);
    expect(html).toMatch(/<button type="button" disabled=""><svg[^>]*data-tabler-icon="player-play"/);
    expect(html).toContain(MESSAGES_RECIT.sansReference);
  });
  it("affiche le texte de l'auteur comme tel et la carte importée sans référence", () => {
    const html = rendre({ recit: [situation, importee], vueCourante: { etat: "disponible", reference: { genre: "situation", zone: { id: "z-1", revision: 3 } },
      mode: "Territorial / SIG", vue: "Plan 2D", libelle: "situation de la zone, révision 3" } });
    expect(html).toContain("2 cartes sur 24");
    expect(html).toContain(MESSAGES_RECIT.texteAuteur);
    expect(html).toContain('translate="no" class="as-recit-legende">Texte saisi.</p>');
    expect(html).toContain(MESSAGES_RECIT.importee);
    expect(html).toContain("Situation de la zone, révision 2");
    expect(html).toContain('data-recit-carte="importee"');
    expect(html).toMatch(/<button type="button" disabled=""><svg[^>]*data-tabler-icon="arrow-up"/);
    expect(html).toMatch(/<button type="button"><svg[^>]*data-tabler-icon="player-play"/);
  });
  it("un titre vide n'est pas inventé : libellé par défaut traduit, à l'affichage seulement", () => {
    const sansTitre: EntreeRecit = { ...situation, id: "c-2", titre: "" } as EntreeRecit;
    const html = rendre({ recit: [sansTitre, situation] });
    expect(html).toContain(`<span data-recit-titre-defaut="">${MESSAGES_RECIT.titresDefaut.situation}</span>`);
    expect(html).toContain('<span translate="no">Situation (témoin)</span>');
    expect(html).not.toContain('translate="no">' + MESSAGES_RECIT.titresDefaut.situation);
  });
  it("n'emploie aucun symbole Unicode proscrit dans l'interface", () => {
    const textes = [...Object.values(MESSAGES_RECIT).flatMap(v => typeof v === "string" ? [v] : Object.values(v)), ...Object.values(MOTIFS_RECIT)];
    for (const t of textes) expect(t).not.toMatch(/[→›·…×■°‹«»]/);
    const source = readFileSync(new URL("./RecitEtude.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/[→›·…×■°]/);
  });
});
