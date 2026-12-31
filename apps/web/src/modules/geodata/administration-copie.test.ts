import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { instantFr, MOTIFS_COPIE, motifCopie, parMotif, phraseReste, phrasesCopie, resumeMotif, type EtatCopieRecu } from "./administration-copie-ops";
import { traductionsIncompletes } from "./aide-essai-traduction";
import { VueCopie } from "./panneaux/AdministrationCopie";

const recu = (o: Partial<NonNullable<EtatCopieRecu["etat"]>> = {}): EtatCopieRecu => ({
  active: true, etat: { depuis: "2026-12-25T21:05:00Z", enDefaut: true, panne: null, attendus: 5, effacementsRefuses: 0, nombre: 1, fichiers: [{ cle: "derives/v1/ombrage.tif", motif: "illisible", detail: "EACCES" }], ...o },
});
const sain = recu({ enDefaut: false, nombre: 0, fichiers: [] });
const html = (lu: EtatCopieRecu | null, erreur: string | null = null) => renderToStaticMarkup(createElement(VueCopie, { lu, erreur, onFermer: () => {}, onRelire: () => {} }));
const texte = (lu: EtatCopieRecu | null, erreur: string | null = null) => html(lu, erreur).replace(/<[^>]*>/g, " ");

describe("copie du terrain", () => {
  it("fichier illisible : nommé, avec son motif, son code et la date", () => {
    const t = texte(recu());
    for (const x of ["derives/v1/ombrage.tif", "Illisible sur le disque du serveur", "1 fichier nommé", "EACCES", "1 fichier en défaut.", "essaie de nouveau", "22:05"]) expect(t).toContain(x);
    expect(instantFr("x")).toBeNull();
  });
  it("fichiers rangés par motif, sections pliées à l'ouverture ; un motif inconnu reste dit", () => {
    const f = (cle: string, motif: string) => ({ cle, motif, detail: null });
    const fichiers = [f("a", "refuse"), f("b", "nouveau"), f("c", "illisible"), f("d", "refuse")];
    expect(parMotif(fichiers).map((g) => [g.titre, g.fichiers.map((x) => x.cle)])).toEqual([
      ["Illisible sur le disque du serveur", ["c"]], ["Refusé par le stockage de la copie", ["a", "d"]], ["Non évalué", ["b"]]]);
    const h = html(recu({ nombre: 4, fichiers }));
    expect(h.match(/<details/g)).toHaveLength(3);
    expect(h).not.toMatch(/<details[^>]* open/);
    expect(html(sain)).not.toContain("<details");
  });
  it("éteinte, jamais consignée, saine : dites, sans se confondre", () => {
    expect(texte({ active: false, etat: recu().etat })).not.toMatch(/ombrage|défaut\./);
    expect(texte({ active: true, etat: null })).toContain("Aucune passe complète");
    expect(phrasesCopie(sain)).toEqual(["Aucun fichier en défaut."]);
  });
  it("panne du stockage et exports non effacés ne disent jamais « aucun fichier en défaut »", () => {
    for (const o of [{ panne: "délai" }, { effacementsRefuses: 2 }]) expect(phrasesCopie(recu({ nombre: 0, fichiers: [], ...o })).join(" ")).not.toContain("Aucun fichier");
  });
  it("liste coupée : le reste est compté", () => {
    expect([phraseReste(50, 50), phraseReste(51, 50), phraseReste(60, 50)]).toEqual([null, "1 autre fichier en défaut n'est pas montré.", "10 autres fichiers en défaut ne sont pas montrés."]);
  });
  it("page : entrée et écran réservés au responsable de publication", () => {
    const page = readFileSync(new URL("./PageGeoData.tsx", import.meta.url), "utf8");
    expect(page).toContain('{administration === "copie" && responsablePublication && <AdministrationCopie');
    expect(page).toContain('...(responsablePublication ? [{ cle: "copie"');
  });
  it("tous les textes de l'écran existent en anglais", () => {
    const t = new Traducteur(en as Record<string, string>);
    expect(traductionsIncompletes((s) => t.traduire(s), [
      ...Object.keys(MOTIFS_COPIE).map(motifCopie), ...[recu({ panne: "x", effacementsRefuses: 1 }), recu({ nombre: 4 }), sain, { active: false, etat: null }, { active: true, etat: null }].flatMap(phrasesCopie),
      phraseReste(2, 1)!, phraseReste(5, 1)!, resumeMotif(1), resumeMotif(3),
      "Copie du terrain", "Réservé au responsable de publication. Le serveur garde un double des fichiers calculés du terrain ; un fichier en défaut n'empêche pas la copie des autres.",
      "État de la copie illisible :", "Lecture de l'état de la copie…", "Dernier changement d'état :", "Relire l'état",
    ])).toEqual([]);
    expect(motifCopie("inconnu")).toBe("Non évalué");
  });
});
