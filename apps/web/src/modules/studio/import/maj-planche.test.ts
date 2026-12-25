/** « Mettre à jour depuis la Planche » (IP-2) : trois sections pliées, objets nommés, Studio gardé par défaut, traductions. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StudioChangementMaj, StudioDesaccordMaj, StudioObjetMaj } from "@parcours/atelier-model";
import { applyStudioCommands, newStudioDocument } from "@parcours/atelier-model";
import { ApiError } from "../../../lib/api";
import { SourcePlanche } from "./DialogueImportPlanche";
import { ApercuMajPlanche } from "./MajPlanche";
import { messageRefusMaj, nommer, nomVarianteMaj, nonConfirmee, varianteSansMaj, resumeMaj, sansCouleursSuivies, valeurDe, type ApercuMaj } from "./maj-planche-client";
import { copiesMontrees, messageLectureImpossible, PLANCHE_OCCUPEE, type CopieDePlanche } from "./planche-client";
import { importInterrompu, portePlanche, sourcePlanche, type ImportPret } from "./planche-client";

const objet = (cle: string, type: string, over: Partial<StudioObjetMaj> = {}): StudioObjetMaj => ({ cle, type, nom: null, hote: null, niveau: null, ...over });
const ch = (cle: string, type: string, etat: StudioChangementMaj["etat"], over: Partial<StudioChangementMaj> = {}): StudioChangementMaj => ({ ...objet(cle, type), etat, proprietes: [], ...over });
const FENETRE = ch("architecture:f", "fenetre", "ajoute", { hote: { type: "wall", nom: "Façade" }, niveau: "Rez" });
const LARGEUR: StudioDesaccordMaj = { ids: ["m1"], genre: "propriete", objet: objet("architecture:p", "porte", { nom: "P12" }), lies: [], propriete: { nom: "width", studio: 3.55, planche: 3.7 }, prendre: false };
const RETRAIT: StudioDesaccordMaj = { ids: ["r1", "r2"], genre: "retire-planche", objet: objet("architecture:m", "wall", { nom: "Refend" }), lies: [objet("dimensions:c", "dimensions"), objet("dimensions:d", "dimensions")], propriete: null, prendre: false };
const apercu = (over: Partial<ApercuMaj> = {}): ApercuMaj => ({
  planche: { id: "p1", nom: "Maison", version: 2, enregistreeLe: "2026-12-22T08:05:00.000Z" }, copieLe: "2026-12-22T06:27:00.000Z", baseRevisionId: "r", empreinte: "a".repeat(64), canWrite: true, memeVersion: false, convertisseurChange: false, plancheChangee: true, nonCopies: { nombre: 0, volumes: 0 }, sourceEnDouble: false,
  suivra: [FENETRE], reste: [], desaccords: [], ...over,
});
const rendu = (a: ApercuMaj, prendre: string[] = []) => renderToStaticMarkup(createElement(ApercuMajPlanche, { a, prendre, surChoix: () => undefined }));
const texte = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("Mettre à jour depuis la Planche", () => {
  it("volumes sans classe restés dans la Planche : comptés, sans ligne quand il n'y en a pas", () => {
    expect(texte(rendu(apercu({ nonCopies: { nombre: 2, volumes: 2 } })))).toContain("2 volumes sans classe restent dans la Planche : ils peuvent venir du terrain importé.");
    expect(texte(rendu(apercu({ nonCopies: { nombre: 1, volumes: 1 } })))).toContain("1 volume sans classe reste dans la Planche");
    expect(texte(rendu(apercu({ nonCopies: { nombre: 3, volumes: 1 } })))).toContain("3 éléments sans classe restent dans la Planche : ils peuvent venir du terrain importé.");
    expect(rendu(apercu())).not.toContain("data-studio-maj-non-copies");
  });

  it("import interrompu : reconnu à ses objets sans « Source », annoncé et terminé depuis la même ligne", () => {
    const niveau = { toolId: "studio.niveau.definir" as const, params: { id: "n1-pl-0123abcd", nom: "Rez", cote: 0 } };
    const vide = newStudioDocument("d"), doc = applyStudioCommands(vide, [niveau]);
    expect([portePlanche(vide), portePlanche(doc), importInterrompu(vide, [niveau]), importInterrompu(doc, [niveau])]).toEqual([false, true, false, true]);
    const ligne = renderToStaticMarkup(createElement(SourcePlanche, { doc, misesAJour: [{ id: "p1", nom: "Maison", version: 1, enregistreeLe: "2026-12-22T08:05:00.000Z", interrompu: true }], surMettreAJour: () => undefined }));
    expect(texte(ligne)).toContain("Import interrompu : Maison");
    expect(texte(ligne)).toContain("Terminer l’import");
    const html = rendu(apercu({ copieLe: null, suivra: [] }));
    expect(html).toContain("data-studio-maj-interrompu");
    expect(html).not.toContain("data-studio-maj-rien");
    expect(html).not.toContain("copie du");
  });

  it("import interrompu avec des éléments à vérifier : case décochée, comptée et nommée, à la place de la phrase", () => {
    const html = rendu(apercu({ copieLe: null, nonCopies: { nombre: 2, volumes: 1 }, aVerifier: { nombre: 2, volumes: 1, noms: ["Banc", "Entrée"] } }));
    expect(html).toMatch(/data-studio-maj-verifier="2"><input type="checkbox"\/>/);
    expect(texte(html)).toContain("Copier aussi 2 éléments sans classe");
    expect(texte(html)).toContain("Banc, Entrée");
    expect(html).not.toContain("data-studio-maj-non-copies");
  });

  it("Planche inscrite deux fois : l'aperçu le dit, un seul bouton « Mettre à jour »", () => {
    expect(rendu(apercu())).not.toContain("data-studio-maj-source-double");
    const reparer = texte(rendu(apercu({ sourceEnDouble: true, suivra: [], plancheChangee: false })));
    expect(reparer).toContain("L’import est à réparer.");
    expect(reparer).toContain("La mise à jour n’en garde qu’une");
    expect(reparer).not.toContain("version plus récente");
    const source = { type: "source" as const, format: "planche" as const, nomFichier: "Maison", recuLe: "2026-12-22T06:30:00.000Z", planche: { id: "p1" } };
    const doc = { ...newStudioDocument("d"), sources: [{ ...source, id: "s1" }, { ...source, id: "s2" }] } as unknown as Parameters<typeof SourcePlanche>[0]["doc"];
    const html = renderToStaticMarkup(createElement(SourcePlanche, { doc, misesAJour: [{ id: "p1", nom: "Maison", version: 1, enregistreeLe: "2026-12-22T08:05:00.000Z" }], surMettreAJour: () => undefined }));
    expect(html.match(/data-studio-source-maj/g)).toHaveLength(1);
  });

  it("tout suit la Planche : « À trancher » n'est pas montré, les sections sont pliées", () => {
    const html = rendu(apercu({ reste: [ch("architecture:x", "wall", "ajoute")] }));
    expect(html.match(/data-studio-maj="(\w+)"/g)).toEqual(['data-studio-maj="suivra"', 'data-studio-maj="reste"']);
    expect(html).not.toMatch(/À trancher|<details[^>]* open/);
    expect(texte(html)).toContain("1 fenêtre ajoutée");
    expect(texte(html)).toContain("1 mur dessiné dans Studio");
    expect(texte(html)).toContain("Fenêtre, mur « Façade », Rez : ajoutée");
  });

  it("désaccords : Studio coché au départ, valeurs des deux côtés, un seul choix pour un mur et ses deux cotes", () => {
    const html = rendu(apercu({ desaccords: [LARGEUR, RETRAIT] })), t = texte(html);
    expect(t).toContain("2 désaccords : Studio est gardé si vous ne changez rien");
    expect(t).toMatch(/Porte « P12 » : largeur.*Garder Studio : 3,55 m.*Prendre la Planche : 3,70 m/);
    expect(t).toContain("Mur « Refend » : retiré de la Planche, lié dans Studio à 2 cotes");
    expect(html.match(/<input(?=[^>]*checked)[^>]*data-studio-maj-choix="studio"/g)).toHaveLength(2);
    expect(rendu(apercu({ desaccords: [RETRAIT] }), ["r1", "r2"])).toMatch(/<input(?=[^>]*checked)[^>]*data-studio-maj-choix="planche"/);
  });

  it("rien de nouveau, convertisseur changé : dit en clair", () => {
    expect(rendu(apercu({ suivra: [] }))).toContain("data-studio-maj-rien");
    expect(rendu(apercu())).not.toContain("data-studio-maj-rien");
    expect(rendu(apercu({ convertisseurChange: true }))).toContain("data-studio-maj-convertisseur");
    // Planche inchangée : l'écran ne parle ni de version plus récente, ni de différences du dessin.
    const meme = texte(rendu(apercu({ suivra: [], memeVersion: true, convertisseurChange: true })));
    expect(meme).toContain("La Planche n’a pas changé depuis cette copie : c’est Fadi qui la convertit mieux.");
    expect(meme).toContain("Rien ne change dans cette copie");
    expect(meme).not.toMatch(/plus récente|du dessin/);
    // Les angles mieux dessinés ont leur section, avec les volumes ; une coupe changée dans la Planche reste avec le reste.
    const coupe = { cle: "architecture:m9", type: "wall", nom: null, hote: null, niveau: null, etat: "modifie" as const, proprietes: [{ nom: "bouts", studio: undefined, planche: undefined }] };
    const angles = { suivra: [coupe], coupes: { cles: [coupe.cle], volumeAvant: 12.5, volumeApres: 12.5 } }, html = rendu(apercu({ ...angles, convertisseurChange: true }));
    expect(html).toMatch(/data-studio-maj="angles".*Angles des murs mieux dessinés.*volumes inchangés.*12,500 m³.*12,500 m³/s);
    expect(html).not.toContain('data-studio-maj="suivra"');
    expect(rendu(apercu({ ...angles, convertisseurChange: true, coupes: { ...angles.coupes, volumeApres: 12.6 } }))).toContain("volumes à comparer");
    // Un angle qui garde son bout est nommé ; l'écran ne dit plus « Rien ne change ».
    const garde = rendu(apercu({ suivra: [], memeVersion: true, convertisseurChange: true, boutsGardes: [objet("architecture:a", "wall", { nom: "Mur nord", niveau: "Rez" }), objet("architecture:b", "wall", { niveau: "Étage" }), objet("architecture:c", "wall", { niveau: "Étage" })] }));
    expect(garde).toMatch(/data-studio-maj="bouts-gardes".*Angles gardés comme dans Studio.*3 murs.*n’y tient pas.*<p>Une baie posée.*<\/p><ul><li>.*Mur nord.*, Rez.*2 × .*Mur.*, Étage/s);
    expect(garde).not.toContain("data-studio-maj-rien");
    expect(rendu(apercu({ ...angles, convertisseurChange: false }))).toMatch(/data-studio-maj="suivra".*coupe des bouts/s);
  });

  it("noms, accords, valeurs ; la couleur qui part avec son objet n'est pas comptée", () => {
    expect(nommer(objet("architecture:a", "wall", { nom: "Mur nord" })).map((m) => m.texte)).toEqual(["Mur nord"]);
    expect(nommer(objet("architecture:p", "porte", { hote: { type: "wall", nom: "Mur" } })).map((m) => m.texte).join("")).toBe("Porte, mur");
    expect(resumeMaj([ch("a:1", "slab", "supprime"), ch("a:2", "slab", "supprime"), ch("a:3", "inconnu", "modifie")], false)).toEqual([{ quantite: "2 dalles", etat: "retirées" }, { quantite: "1 objet", etat: "modifié" }]);
    expect(sansCouleursSuivies([ch("architecture:q", "column", "supprime"), ch("scenes:couleur-q", "appearance", "supprime"), ch("scenes:couleur-z", "appearance", "supprime")]).map((x) => x.cle)).toEqual(["architecture:q", "scenes:couleur-z"]);
    expect([valeurDe("thickness", 0.3), valeurDe("rotation", 90), valeurDe("color", "#aabbcc"), valeurDe("axis", undefined)]).toEqual(["0,30 m", null, "#aabbcc", null]);
  });

  it("refus : jamais un code brut, et l'écriture incertaine se rejoue", () => {
    for (const [statut, error] of [[409, "stale_revision"], [409, "copie_introuvable"], [404, "not_found"], [500, "interne"]] as const) expect(messageRefusMaj(new ApiError(statut, error, null, { error }))).not.toContain(error);
    expect(messageRefusMaj(new TypeError("fetch"))).toContain("Réessayez");
    const quota = new ApiError(429, "quota_exceeded", "Quota atteint.", { error: "quota_exceeded" }), occupee = new ApiError(429, "planche_occupee", null, { error: "planche_occupee" });
    for (const dire of [messageRefusMaj, messageLectureImpossible]) expect([dire(quota), dire(occupee)]).toEqual(["Quota atteint.", PLANCHE_OCCUPEE]);
  });

  it("ligne « Source » : le bouton seulement si la Planche est plus récente", () => {
    const r = { planche: { id: "p1", nom: "Maison", version: 1, enregistreeLe: "2026-12-22T05:00:00.000Z" }, convertisseur: "planche-studio/1", statut: "pret", empreinteSha256: "a".repeat(64), commandes: [], objets: 1, bilan: { repris: [], converti: [], absent: [] } } as ImportPret;
    const doc = applyStudioCommands(newStudioDocument("d"), [{ toolId: "studio.source.declarer", params: sourcePlanche(r, "s", "2026-12-22T06:20:00.000Z") }]);
    const ligne = (id: string) => renderToStaticMarkup(createElement(SourcePlanche, { doc, misesAJour: [{ id, nom: "Maison", version: 2, enregistreeLe: "" }], surMettreAJour: () => undefined }));
    expect(ligne("p1")).toContain("data-studio-source-maj");
    expect(ligne("autre")).not.toContain("data-studio-source-maj");
  });

  it("copies d'un projet : cinq montrées, le reste sur demande ; nom proposé dans la limite d'un nom de variante", () => {
    const copies = Array.from({ length: 7 }, (_, i): CopieDePlanche => ({ etude: { id: "e", nom: "É", varianteInitialeId: "v0" }, variante: { id: `v${i}`, nom: `V${i}` }, copieLe: null, etat: "ancienne" }));
    expect(copiesMontrees(copies, false)).toEqual({ visibles: copies.slice(0, 5), reste: 2 });
    expect(copiesMontrees(copies.slice(0, 5), false).reste).toBe(0);
    expect(copiesMontrees(copies, true)).toEqual({ visibles: copies, reste: 0 });
    expect(nomVarianteMaj("Initiale", "2026-12-22T08:05:00.000Z")).toBe("Initiale, Planche du 22 déc. 2026");
    expect(nomVarianteMaj("x".repeat(200), "2026-12-22T08:05:00.000Z")).toHaveLength(160);
  });

  it("réponse perdue ou panne : non confirmée ; variante créée sans sa mise à jour : retrouvée", () => {
    const refus = (statut: number, corps: Record<string, unknown>) => new ApiError(statut, String(corps.error), null, corps);
    for (const e of [new TypeError("réseau"), refus(500, { error: "interne" }), refus(502, {})]) expect([nonConfirmee(e), messageRefusMaj(e)]).toEqual([true, "Mise à jour non confirmée. Réessayez : rien n’est fait en double."]);
    expect(nonConfirmee(refus(409, { error: "stale_revision" }))).toBe(false);
    expect(varianteSansMaj(refus(409, { error: "variante_sans_maj", variantId: "v2" }))).toBe("v2");
    for (const e of [new TypeError("réseau"), refus(409, { error: "stale_revision", variantId: "v2" }), refus(409, { error: "variante_sans_maj" })]) expect(varianteSansMaj(e)).toBeNull();
  });
});
