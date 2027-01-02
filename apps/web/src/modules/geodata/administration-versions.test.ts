import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { traductionsIncompletes } from "./aide-essai-traduction";
import {
  effetDuGeste, effetDuLien, gestesPossibles, motifValable, phraseEtat, phraseLien, phrasesUtilisation, resumeSection, SECTIONS, versionPerimee, versionsDeCouches, versionsDeReliefs,
  type ReliefRecu, type VersionAdministree, type VersionCoucheRecue,
} from "./administration-versions-ops";
import { ErreurGeoData } from "./client";
import { PHRASES_LIEN_FERME } from "./liens-reliefs";
import { ConfirmationVersion, motifsDuRefus, VueVersions, type LecturesVersions } from "./panneaux/AdministrationVersions";

const couche = (o: Partial<VersionCoucheRecue> = {}): VersionCoucheRecue => ({
  id: "ver-fictive-1", libelle: "Édition 2026", etat: "publiee", licence: "CC BY 4.0", attribution: "Producteur fictif", prepareeLe: "2026-01-02T10:00:00Z",
  publieeLe: "2026-01-05T10:00:00Z", motifRetrait: null, couches: 1, empreinte: "0".repeat(64), controles: { ok: true }, source: { titre: "Routes fictives" }, utilisation: { cartes: 3, diagrammes: 1 }, ...o,
});
const relief = (o: Partial<ReliefRecu> = {}): ReliefRecu => ({
  id: "ter-fictif-1", remplacera: true, titre: "Relief fictif", produit: "MNT", etat: "accepte", etatLe: "2026-02-03T10:00:00Z", date: "2025", attribution: "Producteur fictif",
  licence: "Licence fictive", etiquette: null, motifRetrait: null, utilisation: { cartes: null, diagrammes: 0 }, ...o,
});
const premiere = (v: readonly VersionAdministree[]) => v[0]!;
const rien = () => {};
const vue = (lectures: LecturesVersions) => renderToStaticMarkup(createElement(VueVersions, { lectures, avis: null, zones: [], onOuvrirZones: rien, onFermer: rien, onFait: rien, onPerimee: rien }));
const lecture = (versions: readonly VersionAdministree[], total = versions.length) => ({ versions, total, erreur: null });

describe("B7-1 · publication des versions : règles de l'écran", () => {
  it("gestes selon l'état ; une version retirée n'en a plus ; un état inconnu est écarté", () => {
    expect(["preparation", "publiee", "retiree"].map((etat) => gestesPossibles(premiere(versionsDeCouches([couche({ etat })]))))).toEqual([["publier"], ["retirer"], []]);
    expect(["accepte", "publie", "remplace", "retire"].map((etat) => gestesPossibles(premiere(versionsDeReliefs([relief({ etat })])))))
      .toEqual([["publier"], ["retirer"], ["publier", "retirer"], []]);
    expect(versionsDeCouches([couche({ etat: "autre" })])).toEqual([]);
    expect(versionsDeReliefs([relief({ etat: "revue" })])).toEqual([]);
  });
  it("effet dit avant le geste : nombres au singulier et au pluriel, inconnu jamais zéro, retrait définitif", () => {
    expect(phrasesUtilisation({ cartes: 3, diagrammes: 1 })).toEqual(["3 cartes l'utilisent.", "1 diagramme l'utilise."]);
    expect(phrasesUtilisation({ cartes: 1, diagrammes: 0 })).toEqual(["1 carte l'utilise.", "Aucun diagramme ne l'utilise."]);
    expect(phrasesUtilisation(null).join()).toContain("Non évalué");
    expect(phrasesUtilisation({ cartes: null, diagrammes: 2 })[0]).toContain("Non évalué");
    for (const v of [premiere(versionsDeCouches([couche()])), premiere(versionsDeReliefs([relief({ etat: "publie" })]))]) {
      expect(effetDuGeste(v, "retirer")).toContain("Retrait définitif : cette version ne pourra plus être publiée.");
      expect(effetDuGeste(v, "retirer")).toContain("Rien n'est effacé.");
    }
    // Sans carte qui l'utilise, rien n'est dit de ces cartes ; un nombre inconnu le garde.
    const cartes = (n: number | null) => effetDuGeste(premiere(versionsDeCouches([couche({ utilisation: { cartes: n, diagrammes: 0 } })])), "retirer").some((t) => t.startsWith("Les cartes qui"));
    expect([cartes(0), cartes(2), cartes(null)]).toEqual([false, true, true]);
    expect(effetDuGeste(premiere(versionsDeReliefs([relief()])), "publier")[1]).toContain("remplace le relief publié");
    expect(effetDuGeste(premiere(versionsDeReliefs([relief({ remplacera: false })])), "publier")[1]).toBe("Aucun relief publié n'est remplacé.");
  });
  it("motif : 10 à 500 caractères, espaces autour ignorées", () => {
    expect(motifValable("  trop court ")).toBe("trop court");
    expect([motifValable("court"), motifValable(" ".repeat(20)), motifValable("x".repeat(501))]).toEqual([null, null, null]);
  });
  it("dates : couche retirée datée par sa publication ; date absente → Non évalué", () => {
    expect(phraseEtat({ famille: "couche", etat: "retiree", le: "2026-01-05T10:00:00Z" })).toMatch(/^Publiée le 05\.01\.2026|^Publiée le 5\.1\.2026/);
    expect(phraseEtat({ famille: "relief", etat: "retiree", le: null })).toBe("Date : Non évalué");
  });
  it("refus du serveur : ses motifs ; la dérogation est dite sans nom de réglage", () => {
    expect(motifsDuRefus(new ErreurGeoData(409, "publication_bloquee", "Publication bloquée.", { motifs: ["Contrôles de qualité non réussis."] }))).toEqual(["Contrôles de qualité non réussis."]);
    expect(motifsDuRefus(new ErreurGeoData(409, "derogation_requise", "GEODATA_X")).join()).not.toContain("GEODATA");
  });
});

describe("B7-1 · publication des versions : écran", () => {
  const couches = versionsDeCouches([couche(), couche({ id: "ver-fictive-2", etat: "preparation" }), couche({ id: "ver-fictive-3", etat: "retiree", motifRetrait: "Droits retirés" })]);
  it("sections pliées, aucun geste direct, aucun identifiant lisible", () => {
    const h = vue({ couche: lecture(couches), relief: lecture(versionsDeReliefs([relief()])) });
    // Une section par état ; la couche à publier est elle-même une carte pliée, avec ses références techniques pliées ; la couche publiée porte son relief relié, plié lui aussi.
    expect(h.match(/<details/g)).toHaveLength(SECTIONS.length + 3);
    expect(h).not.toMatch(/<details[^>]*open/);
    expect(h).not.toContain("data-gd-confirmer");
    expect(h).toContain("3 cartes l&#x27;utilisent.");
    expect(h).toContain("Droits retirés");
    const texte = h.replace(/<dl class="gd-publication-references">.*?<\/dl>/g, "").replace(/<[^>]*>/g, " ");
    expect(texte).not.toMatch(/ver-fictive|ter-fictif/);
    // Sans verdict lu, aucun bouton de publication ; seul le relief accepté offre le geste direct vers sa confirmation.
    expect(h).not.toContain("data-gd-publier");
    expect(h.match(/data-gd-geste="publier"/g)).toHaveLength(1);
  });
  it("échec d'une famille : dit, sans cacher l'autre ; liste coupée : dite", () => {
    const h = vue({ couche: { versions: [], total: 0, erreur: "Réseau indisponible" }, relief: lecture(versionsDeReliefs([relief()]), 1200) });
    expect(h).toContain("Couches illisibles");
    expect(h).toContain("Reliefs à publier");
    expect(h).toMatch(/Seules les 1 versions|sur 1\u202f200/);
  });
  it("deux temps : la confirmation reste fermée tant que le motif est trop court", () => {
    const c = (motif: string) => renderToStaticMarkup(createElement(ConfirmationVersion, {
      version: couches[0]!, geste: "retirer", motif, envoi: false, refus: [], onMotif: rien, onConfirmer: rien, onAbandon: rien }));
    expect(c("court")).toMatch(/<button[^>]*disabled[^>]*data-gd-confirmer/);
    expect(c("Droits retirés par le producteur")).not.toMatch(/<button[^>]*disabled[^>]*data-gd-confirmer/);
    expect(c("court")).toContain("Retrait définitif");
  });
  it("SRC-173 : un lien fermé dit pourquoi, et seul un relief publié et local se relie", () => {
    const ferme = { etat: "ferme", motif: "relief-retire", motifRetrait: "Source retirée par son producteur", titre: "Relief témoin" } as const;
    const publiees = versionsDeCouches([couche(), couche({ id: "ver-fictive-4", relief: ferme })]);
    const h = (reliable: boolean, etat = "publie") => vue({ couche: lecture(publiees), relief: lecture(versionsDeReliefs([relief({ etat, reliable })])) });
    expect(h(true)).toContain("Lien fermé : le relief a été retiré.");
    expect(h(true)).toContain("Source retirée par son producteur");
    expect(h(true)).toContain(phraseLien(null)[0]!.replaceAll("'", "&#x27;"));
    expect(h(true)).not.toMatch(/<button[^>]*disabled[^>]*data-gd-relier/);
    for (const sans of [h(false), h(true, "remplace")]) expect(sans.match(/<button[^>]*disabled[^>]*data-gd-relier/g)).toHaveLength(2);
    // Le lien fermé par le retrait du relief reste à retirer ou à remplacer ; sans lien, rien à retirer.
    expect(h(true).match(/data-gd-delier/g)).toHaveLength(1);
  });
  it("menu : chaque compte ne voit que les écrans de ses rôles", () => {
    const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "PageGeoData.tsx"), "utf8");
    expect(page).toContain('const responsablePublication = espace?.capacites.includes("publier-version") ?? false;');
    expect(page).toContain('{administration === "versions" && responsablePublication && <AdministrationVersions');
  });
});

it("B7-1 · tous les textes de l'écran existent en anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  const toutes = [...versionsDeCouches([couche(), couche({ etat: "preparation" }), couche({ etat: "retiree" })]),
    ...["accepte", "publie", "remplace", "retire"].flatMap((etat) => versionsDeReliefs([relief({ etat }), relief({ etat, remplacera: false })]))];
  const textes = [...new Set([
    ...SECTIONS.map((s) => s.titre), ...[0].map(resumeSection), ...toutes.map(phraseEtat), "Date : Non évalué",
    ...[null, { cartes: 0, diagrammes: 0 }, { cartes: 1, diagrammes: 1 }, { cartes: 12, diagrammes: 12 }, { cartes: null, diagrammes: 0 }].flatMap(phrasesUtilisation),
    ...toutes.flatMap((v) => gestesPossibles(v).flatMap((g) => effetDuGeste(v, g))),
    ...motifsDuRefus(new ErreurGeoData(409, "derogation_requise", "")),
    "Publication des versions", "Retour à la carte", "Réservé au responsable de publication. Publier et retirer demandent un motif et une confirmation ; rien n'est effacé.",
    "Lecture des couches…", "Lecture des reliefs…", "Couches illisibles :", "Reliefs illisibles :", "Licence :", "Motif du retrait :", "Non évalué", "Motif (obligatoire)",
    "Écrivez au moins 10 caractères. Le motif est gardé dans le journal avec votre compte et la date.", "Confirmer ce retrait", "Confirmer la publication", "Ne rien changer",
    "Publier cette version", "Republier cette version", "Retirer cette version", "Version publiée.", "Version retirée.",
    "Cette version a changé entre-temps : la liste est relue, vérifiez-la avant de recommencer.",
    "Seules les 200 versions les plus récentes sont affichées, sur 1\u202f250.",
    "Contrôles de qualité non réussis.", "Motif de publication obligatoire (10 à 500 caractères).",
    ...Object.values(PHRASES_LIEN_FERME), ...phraseLien(null),
    ...phraseLien({ etat: "ouvert", versionId: "x", empreinte: "x", produit: "MNT", titre: "x", emprise: [0, 0, 1, 1] }),
    ...effetDuLien("relier", true), ...effetDuLien("delier", true), "Relief relié", "Lien fermé", "Motif écrit :", "Relier à un relief", "Relier à un autre relief",
    "Retirer le lien", "Aucun relief publié ne peut être relié : il faut un fichier d’altitude local et le droit de calcul.", "Relief à relier", "Choisir un relief publié",
    "Confirmer le lien", "Confirmer le retrait du lien", "Ne rien changer", "Relief relié.", "Lien avec le relief retiré.",
    "Seule une version publiée se relie à un relief.", "Le calcul n’est pas autorisé pour ce relief.", "Ce relief n’a pas de fichier d’altitude local et attesté.",
    "Motif de retrait obligatoire (10 à 500 caractères).", "Seule une version publiée ou remplacée se retire.", "Version de terrain introuvable.", "Publication bloquée.",
    "Rôle GeoData requis pour cette action.", "Rôle GeoData « Responsable de publication » requis.", "Seule une version en préparation se publie.",
    "Version sans dérivés ni couverture : la traiter avant de la publier.",
  ])];
  expect(traductionsIncompletes((s) => t.traduire(s), textes)).toEqual([]);
});

describe("version changée pendant la confirmation", () => {
  const refus = (statut: number, code: string) => new ErreurGeoData(statut, code, "Refus");
  it("seul un changement d'état fait relire la liste ; un relief jamais traité garde la raison du serveur", () => {
    for (const [statut, code] of [[404, "introuvable"], [409, "version_modifiee"], [409, "deja_publiee"], [409, "version_retiree"], [409, "etat_incompatible"]] as const)
      expect(versionPerimee(refus(statut, code)), code).toBe(true);
    for (const code of ["relief_non_traite", "publication_bloquee"]) expect(versionPerimee(refus(409, code)), code).toBe(false);
    // Le code écrit par le serveur, lu dans sa source : les deux côtés ne peuvent pas diverger.
    const service = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../api/src/lib/geodata/terrain/services.ts"), "utf8");
    expect(service).toMatch(/"relief_non_traite", "Version sans dérivés ni couverture/);
  });
});
