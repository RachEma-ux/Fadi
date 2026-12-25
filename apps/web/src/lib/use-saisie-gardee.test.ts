import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { brouillonGarde, cleBrouillonGarde, cleDeDemande, confierBrouillonGarde, demandePour, oublierSaisies, oublierSaisiesDe, saisieEnDanger, saisiePour, saisiesNonEnvoyees, viderBrouillonGarde } from "./saisie-gardee";
import { compterSaisiesAReprendre } from "./saisies-a-reprendre";
import { useBrouillonGarde, useSaisieGardee } from "./use-saisie-gardee";

function Champ({ valeur }: { valeur: string }) {
  const { etat } = useSaisieGardee(valeur, { cle: "essai:champ" });
  return createElement("input", { value: etat.saisie, readOnly: true });
}

describe("champ à saisie gardée, rendu sans navigateur", () => {
  beforeEach(oublierSaisies);
  it("affiche la valeur du serveur", () => {
    expect(renderToStaticMarkup(createElement(Champ, { valeur: "Zone I" }))).toContain('value="Zone I"');
  });
  it("affiche la saisie gardée quand il y en a une", () => {
    saisiePour("essai:champ", "Zone I").taper("Zone I secteur 5");
    expect(renderToStaticMarkup(createElement(Champ, { valeur: "Zone I" }))).toContain('value="Zone I secteur 5"');
  });
});

const VIDE = { texte: "", lecteurs: false };
let changer: (suite: typeof VIDE | ((c: typeof VIDE) => typeof VIDE)) => void;
function Commentaire({ cle }: { cle: string }) {
  const [v, set] = useBrouillonGarde(cle, VIDE, (x) => x.texte.trim() !== "");
  changer = set;
  return createElement("input", { value: v.texte, "data-lecteurs": String(v.lecteurs), readOnly: true });
}
const rendre = (cle: string) => renderToStaticMarkup(createElement(Commentaire, { cle }));

describe("brouillon gardé quand l'écran est quitté", () => {
  beforeEach(oublierSaisies);
  const cle = cleBrouillonGarde("p1", "commentaire", 3), autre = cleBrouillonGarde("p1", "commentaire", 4);
  it("se retrouve avec ses options, sous sa clé seulement", () => {
    rendre(cle);
    changer((c) => ({ ...c, texte: "À revoir", lecteurs: true }));
    expect(rendre(cle)).toMatch(/data-lecteurs="true".*value="À revoir"/);
    expect(rendre(autre)).toContain('value=""');
    expect([brouillonGarde(cle), brouillonGarde(autre)]).toEqual([true, false]);
  });
  it("une case cochée sans texte n'est ni gardée ni comptée", () => {
    rendre(cle);
    changer({ texte: "  ", lecteurs: true });
    expect([brouillonGarde(cle), saisieEnDanger()]).toEqual([false, false]);
    expect(rendre(cle)).toContain('data-lecteurs="false"');
  });
  it("après l'envoi : effacé écran fermé, sauf si la personne a continué d'écrire", () => {
    rendre(cle);
    changer({ texte: "Un", lecteurs: false });
    const envoye = (c: typeof VIDE) => c.texte === "Un";
    expect(viderBrouillonGarde(cle, envoye)).toBe(true);
    expect(rendre(cle)).toContain('value=""');
    changer({ texte: "Un et deux", lecteurs: false });
    expect(viderBrouillonGarde(cle, envoye)).toBe(false);
    expect(rendre(cle)).toContain('value="Un et deux"');
  });
  it("confié à la file des envois : recharger ne le perd pas ; rendu par elle, ou changé depuis, si", () => {
    rendre(cle);
    changer({ texte: "Un", lecteurs: false });
    expect(saisieEnDanger()).toBe(true);
    confierBrouillonGarde(cle, true);
    expect([saisieEnDanger(), brouillonGarde(cle)]).toEqual([false, true]);
    changer({ texte: "Un et deux", lecteurs: false });
    expect(saisieEnDanger()).toBe(true);
    changer({ texte: "Un", lecteurs: false });
    confierBrouillonGarde(cle, false);
    expect(saisieEnDanger()).toBe(true);
  });
  it("confié puis accepté : le même texte retapé est de nouveau protégé au rechargement", () => {
    rendre(cle);
    changer({ texte: "D'accord", lecteurs: false });
    confierBrouillonGarde(cle, true);
    expect(viderBrouillonGarde<typeof VIDE>(cle, (c) => c.texte === "D'accord")).toBe(true);
    changer({ texte: "D'accord", lecteurs: false });
    expect(saisieEnDanger()).toBe(true);
  });
  it("projet devenu inaccessible : ses saisies sont oubliées, pas celles des autres", () => {
    for (const p of ["p1", "p2"]) { rendre(cleBrouillonGarde(p, "demande")); changer({ texte: "x", lecteurs: false }); saisiePour(`etape:${p}:3:note`, "").taper("y"); }
    oublierSaisiesDe("p1");
    expect(saisiesNonEnvoyees().map((s) => s.cle)).toEqual(["brouillon:p2:demande", "etape:p2:3:note"]);
  });
  it("même demande renvoyée après un écran quitté : même clé ; contenu changé ou demande acceptée : une autre", () => {
    const a = cleDeDemande("d", { q: 1 });
    expect(cleDeDemande("d", { q: 1 })).toBe(a);
    const b = cleDeDemande("d", { q: 2 });
    expect(b).not.toBe(a);
    demandePour("d").demande = null;
    expect(cleDeDemande("d", { q: 2 })).not.toBe(b);
  });
});

describe("saisies à reprendre d'un projet", () => {
  const S = (...cles: string[]) => cles.map((cle) => ({ cle }));
  const ligne = (genre: "parcours" | "atelier" | "dessin", id: string, etape?: number) => ({ cle: genre === "parcours" ? `parcours:${id}:${etape}` : `${genre}:${id}`, genre, id, nom: "", nombre: 1, ...(etape ? { etape } : {}) });
  it("compte par écran, dans ce projet, sans doubler ce que le retour d'une session expirée annonce", () => {
    expect(compterSaisiesAReprendre("p1", S("etape:p1:3:a", "etape:p1:3:b", "etape:p2:3:a", "harmonie:p1:3:x", "brouillon:p1:message:c1"), null, ["c1", "c2"])).toBe(4);
    const retour = { acces: {}, lignes: [ligne("parcours", "p1", 3), ligne("atelier", "p1"), ligne("dessin", "d1"), ligne("parcours", "p2", 1)], jusqua: "" };
    expect(compterSaisiesAReprendre("p1", S("etape:p1:3:a"), retour, [])).toBe(2);
    expect(compterSaisiesAReprendre("p1", [], { ...retour, acces: { "parcours:p1:3": { etat: "refuse" }, "atelier:p1": { etat: "ouvert", nom: "" } } }, [])).toBe(1);
    expect(compterSaisiesAReprendre("p3", [], retour, [])).toBe(0);
  });
});
