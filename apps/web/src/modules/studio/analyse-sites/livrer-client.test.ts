import { describe, expect, it } from "vitest";
import { LIMITE_CARTES_IMPORTEES, LIMITE_RECIT_ABSENT, LIMITE_RESULTATS_SITE, LIMITE_ZONE_NON_MONTREE } from "@parcours/domain-model";
import dico from "../../../lib/i18n/en.json";
import {
  cartesRefusees, corpsPublication, dateForme, htmlPublication, limitesDesMesures, lirePublication, lirePublications, lireRattachement, lireSuspension, lireTransmissions,
  lireApercuPublication, messageRefus, surfaceZoneEtude, texteZoneEtude, projetAffiche, projetsModifiables, remiseCourante, titreAffiche,
} from "./livrer-client";
import { MESSAGES_RECIT } from "./messages-recit";
import { MESSAGES_LIVRER, MESSAGES_MESURES_PUBLIEES } from "./messages";

const E = "a".repeat(64);
const publication = (rapport: Record<string, unknown> = {}) => ({
  id: "12", publieLe: "2026-12-21T14:42:00Z", situation: "a-jour",
  publication: {
    format: "studio05.publication-site/1", etude: "7", etudeRevision: 3, projet: "p-1", empreinte: E,
    rapport: {
      cadre: { nom: "Quartier des Vergers", question: "Où <implanter> l’école ?", territoire: "Commune", phase: "Faisabilité", scenario: "B" },
      sources: [{ id: "v-1", empreinte: "e1", titre: "MNT" }],
      recit: [{ format: "studio05-recit/2", id: "c1", titre: "Situation", legende: "", mode: "Environnemental", vue: "Plan 2D",
        reference: { genre: "situation", zone: { id: "z1", revision: 2 } } }],
      limites: { obligatoires: [LIMITE_RESULTATS_SITE], declarees: ["Limite de l'auteur."] },
      conclusion: null, statuts: { examen: "non-examine", diffusion: "non-diffuse" },
      ...rapport,
    },
  },
});

describe("ASP-L14e · client de l'onglet Livrer", () => {
  it("lit le rattachement sans rien supposer, projet masqué compris", () => {
    expect(lireRattachement({ projet: null, lecture: false, ecriture: false, diffusion: false }))
      .toEqual({ projet: null, rattachee: false, lecture: false, ecriture: false, diffusion: false, nomme: null });
    // Forme complète renvoyée par le serveur pour une étude autonome.
    expect(lireRattachement({ projet: null, projetCode: null, projetNom: null, rattachee: false, lecture: false, ecriture: false, diffusion: false }))
      .toEqual({ projet: null, rattachee: false, lecture: false, ecriture: false, diffusion: false, nomme: null });
    expect(lireRattachement({ projet: null, rattachee: true, lecture: false, ecriture: false, diffusion: false })?.rattachee).toBe(true);
    expect(lireRattachement({ projet: "p-1", rattachee: true, lecture: true, ecriture: true, diffusion: false }))
      .toEqual({ projet: "p-1", rattachee: true, lecture: true, ecriture: true, diffusion: false, nomme: null });
    // Le projet lisible est nommé par le serveur avec le rattachement : Livrer ne lit pas la liste des projets.
    expect(lireRattachement({ projet: "p-1", projetCode: "P.118", projetNom: "Quartier des Vergers", rattachee: true, lecture: true, ecriture: true, diffusion: false })?.nomme)
      .toEqual({ code: "P.118", nom: "Quartier des Vergers" });
    expect(lireRattachement({ projet: null, projetCode: "P.118", projetNom: "Caché", rattachee: true, lecture: false, ecriture: false, diffusion: false })?.nomme)
      .toBeNull();
    expect(lireRattachement({ projet: "p-1", projetCode: 7, projetNom: "X", rattachee: true, lecture: true, ecriture: true, diffusion: false })?.nomme).toBeNull();
    expect(lireRattachement({ projet: "p-1", lecture: "oui", ecriture: true, diffusion: true })).toBeNull();
    expect(lireRattachement(null)).toBeNull();
  });

  it("ne propose au rattachement que les projets modifiables", () => {
    const projets = [
      { id: "p-1", code: "P.118", name: "Quartier des Vergers", role: "proprietaire" },
      { id: "p-2", code: "P.119", name: "Lecture", role: "lecteur" },
      { id: "p-3", code: "P.120", name: "Édition", role: "editeur" },
      { id: 4, code: "P.121", name: "Mal formé", role: "editeur" },
    ];
    expect(projetsModifiables(projets).map((p) => p.id)).toEqual(["p-1", "p-3"]);
    expect(projetsModifiables({})).toEqual([]);
    expect(projetAffiche({ code: "P.118", nom: "Quartier des Vergers" })).toBe("Quartier des Vergers (P.118)");
  });

  it("ignore les publications et transmissions mal formées, sans en inventer", () => {
    expect(lirePublications({ revisionCourante: 4, publications: [
      { id: "12", revision: 3, empreinte: E, publieLe: "2026-12-21T14:42:00Z" },
      { id: "x", revision: 3, empreinte: E, publieLe: "2026-12-21" },
      { id: "13", revision: 0, empreinte: E, publieLe: "2026-12-21" },
    ] })).toEqual({ revisionCourante: 4, publications: [{ id: "12", revision: 3, empreinte: E, publieLe: "2026-12-21T14:42:00Z", forme: null }] });
    const t = lireTransmissions({ transmissions: [
      { id: "5", decision: "s05-5", etat: "approuvee", creeLe: "2026-12-21", decideLe: "2026-12-21", motif: "Relu." },
      { id: "4", decision: "s05-4", etat: "inconnu", creeLe: "2026-12-21" },
    ] });
    expect(t).toEqual([{ id: "5", decision: "s05-5", etat: "approuvee", creeLe: "2026-12-21", decideLe: "2026-12-21", motif: "Relu." }]);
    expect(remiseCourante(t)?.decision).toBe("s05-5");
    expect(remiseCourante([])).toBeNull();
  });

  it("lit le motif d'une remise suspendue ; un code inconnu ou absent ne suppose rien", () => {
    expect(lireSuspension({ suspendue: "source_reference_unavailable", transmissions: [] })).toBe("source_reference_unavailable");
    expect(lireSuspension({ suspendue: "recit_reference_unavailable" })).toBe("recit_reference_unavailable");
    for (const v of [{ suspendue: null }, { suspendue: "autre" }, {}, null]) expect(lireSuspension(v)).toBeNull();
  });

  it("lit une publication figée complète et refuse un rapport incomplet", () => {
    const lu = lirePublication(publication());
    expect(lu?.rapport).toMatchObject({ etudeRevision: 3, empreinte: E, conclusion: null,
      recit: [{ id: "c1", titre: "Situation", legende: "", genre: "situation" }], declarees: ["Limite de l'auteur."] });
    expect(lirePublication(publication({ recit: undefined }))).toBeNull();
    expect(lirePublication(publication({ recit: [{ id: "c1", titre: "Sans référence" }] }))).toBeNull();
    expect(lirePublication(publication({ limites: { obligatoires: [{ code: "x" }], declarees: [] } }))).toBeNull();
    expect(lirePublication({ ...publication(), situation: "inconnue" })).toBeNull();
  });

  it("borne la rédaction comme le serveur, et ne transmet jamais une conclusion vide", () => {
    expect(corpsPublication(3, "  ", [" a ", ""], "u")).toEqual({ requestId: "u", revision: 3, conclusion: null, limites: ["a"], forme: false });
    expect(corpsPublication(3, "x".repeat(2001), [], "u")).toBeNull();
    expect(corpsPublication(3, "", Array(21).fill("l"), "u")).toBeNull();
  });

  it("traduit chaque refus du serveur en message, et liste les cartes du récit non relues", () => {
    expect(messageRefus("recit_reference_unavailable")).toBe(MESSAGES_LIVRER.refusRecit);
    expect(messageRefus("zone_non_publiable")).toBe(MESSAGES_LIVRER.refusZone);
    expect(messageRefus("transmission_pending")).toBe(MESSAGES_LIVRER.refusRemiseVivante);
    expect(messageRefus("inconnu")).toBe(MESSAGES_LIVRER.refusGenerique);
    expect(cartesRefusees({ cartes: [{ carte: "c2", genre: "resultat", motif: "resultat_non_enregistre" }, { carte: 3 }] }))
      .toEqual([{ carte: "c2", motif: "resultat_non_enregistre" }]);
    // Une mesure qui ne se publie pas : la couche est nommée, avec une phrase.
    expect(cartesRefusees({ cartes: [{ carte: "c2", genre: "resultat", motif: "export_refuse", couche: "Couche A" }] }))
      .toEqual([{ carte: "c2", motif: "export_refuse", phrase: MESSAGES_MESURES_PUBLIEES.refus.export_refuse, couche: "Couche A" }]);
    expect(cartesRefusees({ cartes: [{ carte: "c1", genre: "situation", motif: "zone_divergente" }] })).toEqual([{ carte: "c1", motif: "zone_divergente" }]);
  });

  it("exporte un HTML autonome, échappé, sans ressource externe, avec la mention « ce n’est pas une remise »", () => {
    const lu = lirePublication(publication());
    if (!lu) throw new Error("publication");
    const html = htmlPublication(lu, "P.118 · Quartier <des> Vergers");
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("Où &lt;implanter&gt; l’école ?");
    expect(html).toContain("P.118 · Quartier &lt;des&gt; Vergers");
    expect(html).not.toMatch(/<script|https?:\/\/|src=/);
    expect(html).toContain(MESSAGES_LIVRER.exportPasRemise);
    expect(html).toContain(LIMITE_RESULTATS_SITE.texte);
    // E66 : la zone citée sans nom ni surface figés n'entre pas dans le fichier ; la limite écrite le dit, une fois.
    expect(html.split(LIMITE_ZONE_NON_MONTREE.texte)).toHaveLength(2);
    expect(html).not.toContain("z1");
    const servie = lirePublication(publication({ limites: { obligatoires: [LIMITE_ZONE_NON_MONTREE], declarees: [] } }))!;
    expect(servie.rapport.obligatoires).toEqual([LIMITE_ZONE_NON_MONTREE]);
  });

  it("E90 : lit l'état de la forme de chaque publication, et n'exporte le dessin que si elle est montrée", () => {
    const contour = [[[[-50, -25], [50, -25], [50, 25], [-50, 25], [-50, -25]]]];
    const lue = (forme: unknown) => lirePublication({ ...(publication({ zoneEtude: { nom: "Zone nord", surfaceM2: 5000 } }) as object), forme })!;
    const html = htmlPublication(lue(contour), "P.118");
    expect(html).toContain('<path d="M10 180L310 180L310 30L10 30Z"');
    expect(html).toContain("20\u00a0m");
    expect(html).not.toMatch(/<script|https?:\/\/|src=/);
    for (const forme of [undefined, null, [[[[0, 0], [1, 1], [0, 0]]]]]) expect(htmlPublication(lue(forme), "P.118")).not.toContain("<figure");
    const liste = (forme: unknown) => lirePublications({ publications: [{ id: "1", revision: 1, empreinte: E, publieLe: "2026-12-21", forme }] }).publications[0]?.forme;
    expect(liste({ etat: "montree" })).toEqual({ etat: "montree" });
    expect(liste({ etat: "retiree", retireeLe: "2026-12-31T23:30:00Z" })).toEqual({ etat: "retiree", retireeLe: "2026-12-31T23:30:00Z" });
    expect(liste({ etat: "retiree" })).toBeNull();
    // Date lue à l'heure suisse : 23 h 30 UTC est déjà le lendemain.
    expect(dateForme("2026-12-31T23:30:00Z")).toBe("01.01.2027");
    expect(corpsPublication(3, "", [], "u", true)).toMatchObject({ forme: true });
    expect(messageRefus("forme_indisponible")).toBe(MESSAGES_LIVRER.refusForme);
  });

  it("lit et exporte la zone d'étude d'une publication par son nom et sa surface seulement", () => {
    const lu = lirePublication(publication({ zoneEtude: { nom: "Zone <nord>", surfaceM2: 1235 } }));
    expect(lu?.rapport.zoneEtude).toEqual({ nom: "Zone <nord>", surfaceM2: 1235 });
    expect(htmlPublication(lu!, "P.118")).not.toContain(LIMITE_ZONE_NON_MONTREE.texte);
    expect(htmlPublication(lu!, "P.118")).toContain("<p>Zone d’étude : Zone &lt;nord&gt;, 1\u202f235 m²</p>");
    expect(lirePublication(publication({ zoneEtude: { nom: "Z", surfaceM2: -1 } }))).toBeNull();
    expect(lirePublication(publication())?.rapport.zoneEtude).toBeNull();
  });

  it("listes vides du HTML exporté accordées à leur rubrique : sources, récit (« Aucun. »), limites", () => {
    const lu = lirePublication(publication({ sources: [], recit: [], limites: { obligatoires: [], declarees: [] } }));
    const html = htmlPublication(lu!, "P.118");
    expect(html).toContain(`<h2>${MESSAGES_LIVRER.sources}</h2>\n<p>Aucune source retenue.</p>`);
    expect(html).toContain(`<h2>${MESSAGES_LIVRER.recit}</h2>\n<p>Aucun.</p>`);
    expect(html).toContain(`<h2>${MESSAGES_LIVRER.limites}</h2>\n<p>Aucune.</p>`);
  });

  it("affiche une carte sans titre par le libellé par défaut de son genre, sans l'inventer dans le rapport (ASP-L14b3)", () => {
    const resultat = { format: "studio05-recit/2", id: "c2", titre: "", legende: "", mode: "Environnemental", vue: "Plan 2D",
      reference: { genre: "resultat", resultat: { id: "r-1", revision: "1" }, representation: { id: "p-1", revision: "1" } } };
    const lue = lirePublication(publication({ recit: [resultat], limites: { obligatoires: [], declarees: [] } }));
    expect(lue?.rapport.recit).toEqual([{ id: "c2", titre: "", legende: "", genre: "resultat" }]);
    expect(titreAffiche(lue!.rapport.recit[0]!)).toBe(MESSAGES_RECIT.titresDefaut.resultat);
    expect(htmlPublication(lue!, "P.118")).toContain(`<strong>${MESSAGES_RECIT.titresDefaut.resultat}</strong>`);
    // Un genre inconnu n'est pas affiché comme une carte : le rapport est refusé.
    expect(lirePublication(publication({ recit: [{ ...resultat, reference: { genre: "autre" } }] }))).toBeNull();
  });

  it("publie la valeur d'une mesure citée, sa méthode, sa date et ses limites, ou « Non évalué : motif » (ASP-L16-7)", () => {
    const carte = { format: "studio05-recit/2", id: "c-res", titre: "", legende: "", mode: "Environnemental", vue: "Plan 2D",
      reference: { genre: "resultat", resultat: { id: "res-1", revision: "1" }, representation: { id: "rep-1", revision: "1" } } };
    const mesure = {
      carte: "c-res", resultat: { id: "res-1", revision: "1" }, methode: { id: "emprise-couche-sur-perimetre", revision: "1" }, projection: "EPSG:6933",
      mesureLe: "2026-12-22T15:00:00.000Z", sources: [{ id: "gdver_1", revision: "b".repeat(64) }],
      valeurs: [{ grandeur: "pourcentage", valeur: 62.7712, unite: "%" }, { grandeur: "denominateur", valeur: 40215.585, unite: "m2" }],
      limites: ["mesure descriptive de couverture polygonale"], perimetre: "zone-etude", periode: "2024", couverture: null,
    };
    const avec = (resultats?: unknown) => lirePublication(publication({ recit: [carte], limites: { obligatoires: [], declarees: [] }, resultats }));
    const lue = avec([mesure])!;
    expect(lue.rapport.mesures[0]).toMatchObject({
      methode: "Emprise d’une couche dans le périmètre, version 1", limites: ["Mesure descriptive de couverture polygonale"],
      valeurs: [{ libelle: "Part du périmètre", texte: "62,77 %" }, { libelle: "Surface du périmètre mesuré", texte: "40\u202f216 m²" }],
      references: ["res-1 / 1", "emprise-couche-sur-perimetre/1 / EPSG:6933", "gdver_1 / " + "b".repeat(64)],
    });
    const html = htmlPublication(lue, "P.118");
    for (const t of ["<dd>62,77 %</dd>", "22.12.26 16:00", "<li>Mesure descriptive de couverture polygonale</li>", "gdver_1"]) expect(html).toContain(t);
    expect(limitesDesMesures({ mesures: [lue.rapport.mesures[0]!, lue.rapport.mesures[0]!] }))
      .toEqual(["Mesure descriptive de couverture polygonale", MESSAGES_MESURES_PUBLIEES.couvertureInconnue]);
    // Période de la couche, ou « Non évaluée » ; le périmètre mesuré est nommé par son rôle.
    expect(html).toContain("<dt>Périmètre mesuré</dt><dd>Zone d’étude</dd><dt>Période de la couche</dt><dd>2024</dd>");
    expect(htmlPublication(avec([{ ...mesure, periode: null }])!, "P.118")).toContain("<dt>Période de la couche</dt><dd>Non évaluée</dd>");
    expect(avec([{ ...mesure, perimetre: "contexte" }])).toBeNull();
    // Une très petite surface n'est jamais arrondie à zéro ; zéro reste zéro.
    const surface = (valeur: number) => avec([{ ...mesure, valeurs: [{ grandeur: "numerateur", valeur, unite: "m2" }] }])!.rapport.mesures[0]!.valeurs![0]!.texte;
    expect([surface(0.2), surface(0.6), surface(0)]).toEqual(["moins de 1 m²", "1 m²", "0 m²"]);
    // Publication d'avant ce lot, puis mesure enregistrée illisible : jamais un zéro ni un vide.
    expect(htmlPublication(avec()!, "P.118")).toContain(MESSAGES_MESURES_PUBLIEES.nonFigee);
    expect(htmlPublication(avec([{ ...mesure, valeurs: null }])!, "P.118")).toContain(MESSAGES_MESURES_PUBLIEES.illisible);
    expect(avec([{ ...mesure, valeurs: [{ grandeur: "pourcentage", valeur: "62", unite: "%" }] }])).toBeNull();
    expect(avec([{ ...mesure, mesureLe: "hier" }])).toBeNull();
  });

  it("a une traduction anglaise pour chaque texte de l'onglet et chaque limite posée par le serveur", () => {
    const en = dico as Record<string, string>;
    const textes = [...Object.values(MESSAGES_LIVRER), ...Object.values(MESSAGES_MESURES_PUBLIEES).flatMap((m) => typeof m === "string" ? [m] : Object.values(m)),
      LIMITE_RECIT_ABSENT.texte, LIMITE_CARTES_IMPORTEES.texte, LIMITE_RESULTATS_SITE.texte, LIMITE_ZONE_NON_MONTREE.texte]
      .filter((t) => /[a-zà-ÿ]{2}/i.test(t));
    expect(textes.filter((t) => !en[t])).toEqual([]);
  });
});

describe("aperçu de publication (zone d'étude)", () => {
  it("lit un motif avant l'envoi, et ignore une réponse mal formée", () => {
    expect(lireApercuPublication({ publiable: true })).toEqual({ publiable: true, zoneEtude: null, forme: null });
    expect(lireApercuPublication({ publiable: true, zoneEtude: { nom: "Zone nord", surfaceM2: 1235 } }))
      .toEqual({ publiable: true, zoneEtude: { nom: "Zone nord", surfaceM2: 1235 }, forme: null });
    expect(lireApercuPublication({ publiable: true, zoneEtude: { nom: "Zone nord", surfaceM2: 1.5 } })).toBeNull();
    expect(texteZoneEtude({ nom: "Zone nord", surfaceM2: 1235 }, "fr-FR")).toBe("Zone d’étude : Zone nord, 1\u202f235 m²");
    // À l'écran, la surface s'écrit à la française, quelle que soit la langue : le traducteur la convertit.
    expect(surfaceZoneEtude({ nom: "Zone nord", surfaceM2: 1235 })).toBe("1\u202f235\u00a0m²");
    expect(surfaceZoneEtude({ nom: "Zone nord", surfaceM2: null })).toBe(MESSAGES_LIVRER.surfaceNonEvaluee);
    expect(texteZoneEtude({ nom: "Zone nord", surfaceM2: null }, "fr-FR")).toBe(MESSAGES_LIVRER.zoneEtudeNonEvaluee.replace("{0}", "Zone nord"));
    expect(lireApercuPublication({ publiable: false, motif: "zone_non_publiable", message: "x" })).toEqual({ publiable: false, motif: "zone_non_publiable" });
    expect(lireApercuPublication({ publiable: false })).toBeNull();
    expect(lireApercuPublication(null)).toBeNull();
    expect(lireApercuPublication({ publiable: "oui" })).toBeNull();
  });
});
