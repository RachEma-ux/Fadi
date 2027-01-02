import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { adapterAnglais, outilsExport, REMPLACEMENTS_ANGLAIS } from "../../../scripts/parcelle-anglais.mjs";
import dictionnaire from "./parcelle-en.json";
import { Traducteur } from "./traduire";

/** Outil Parcelle en anglais : chaque texte de l'outil est au dictionnaire, un nom saisi n'est jamais traduit. */
const html = readFileSync(new URL("../../../public/parcelle/index.html", import.meta.url), "utf8");
const t = new Traducteur(dictionnaire);
const normal = (s: string) => s.replace(/\s+/g, " ").trim();
const cles = Object.keys(dictionnaire).map(normal);
const decoder = (s: string) => s.replace(/&#10;/g, "\n").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
/** Texte français probable : lettre accentuée, mot de liaison, ou deux mots dont le premier porte une majuscule. */
const francais = (s: string) => /[éèêàùçôîÉÈÀ’]|\s(de|la|le|les|un|une|des|du|et|à|est|en|sur|pas)\s/.test(s) || /^[A-Z][a-zé]+ [a-z]/.test(s);

/** Textes du contrat d'échange Design Parcel : consignes de son modèle, lues par un logiciel, jamais affichées. */
const CONTRAT = /V13|ExtendedData|NUMÉRO-PARCELLE|^Dupliquer ce Placemark|^Modes recommandés|^L'objet route|^Peut être dérivé|^Les lignes de cote, lignes|^Statuts universels|^Source values retained|^Parcelle-1\.html doit écrire/;
/** Champ du contrat nommé devant un contrôle (« setback.rule : … ») : une valeur du gabarit. */
const CHEMIN = /^\.?[a-z_]+(?:\.[a-z_]+)* : /;
/** Outils offerts à un assistant du navigateur (WebMCP) : jamais affichés. */
const HORS_ECRAN = new Set(["Aucun argument attendu.", "Lire la parcelle", "Lire les coordonnées et les mesures du contour actuellement valide. Ne retourne jamais la clé satellite.", "Remplacer les bornes", "Valider puis remplacer toutes les coordonnées visibles et tracer la parcelle. Remplace les modifications non exportées."]);

describe("outil Parcelle en anglais", () => {
  it("chaque texte fixe de la page est traduit", () => {
    const corps = html.slice(html.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
    const textes = [...[...corps.matchAll(/>([^<]+)</g)].map((m) => m[1]!), ...[...corps.matchAll(/(?:aria-label|title|placeholder)="([^"]+)"/g)].map((m) => m[1]!)].map((x) => normal(decoder(x)));
    const manquants = [...new Set(textes)].filter((x) => /[A-Za-zÀ-ÿ]{2}/.test(x) && francais(x) && !cles.includes(x));
    expect(manquants).toEqual([]);
  });

  it("chaque texte écrit par le programme est au dictionnaire, entier ou comme partie d'un gabarit", () => {
    const manquants = new Set<string>();
    for (const m of html.matchAll(/<script(?: data-source="([^"]*)")?[^>]*>([\s\S]*?)<\/script>/g)) {
      if (/^<script type="text\/plain"/.test(m[0]) || /^vendor\//.test(m[1] ?? "")) continue;
      const voir = (n: ts.Node): void => {
        const morceaux = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? [n.text] : ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((q) => q.literal.text)] : [];
        for (const x of morceaux.flatMap((s) => s.split(/<[^>]*>/)).map((s) => normal(s).replace(CHEMIN, " : "))) {
          if (/[A-Za-zÀ-ÿ]{2}/.test(x) && francais(x) && !CONTRAT.test(x) && !HORS_ECRAN.has(x) && !cles.some((k) => k.includes(x))) manquants.add(x);
        }
        ts.forEachChild(n, voir);
      };
      voir(ts.createSourceFile("x.js", m[2]!, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
    }
    expect([...manquants]).toEqual([]);
  });

  it("les textes composés se lisent en anglais, nombres compris", () => {
    for (const [fr, en] of [
      ["4 bornes · contour fermé", "4 points · closed outline"],
      ["2 voies riveraines · à confirmer", "2 adjoining roads · to be confirmed"],
      ["Axe calculé · Voie principale · longueur 28,50 m · Distance estimée ≈ 6 m", "Computed centreline · Voie principale · length 28.50 m · Estimated distance ≈ 6 m"],
      ["1 345,50 m² · périmètre 150,00 m", "1,345.50 m² · perimeter 150.00 m"],
      ["Borne 3 : nom requis (32 caractères maximum).", "Point 3: name required (32 characters at most)."],
      ["Source : fichier importé « Voirie.kml » · coordonnées modifiées", "Source: imported file “Voirie.kml” · coordinates changed"],
      ["À confirmer : référentiel et source", "To be confirmed: reference system and source"],
      ["5 couches affichées sur 6", "5 layers shown of 6"],
      ["Collecte interrompue : Quota MapTiler atteint. Réessayez après le renouvellement du quota.", "Collection stopped: MapTiler quota reached. Try again once the quota is renewed."],
      ["road.R1.road_width : largeur strictement positive requise.", "road.R1.road_width: a strictly positive width is required."],
    ] as const) expect(normal(t.traduire(fr.replace("1 345", "1\u202f345"))), fr).toBe(en);
  });

  it("un nom saisi identique à un libellé reste tel quel", () => {
    for (const nom of ["Source", "Voie principale", "Référence", "Hauteur 12,5"]) {
      expect(t.traduire(`Supprimer la parcelle ${nom}`)).toBe(`Delete plot ${nom}`);
      expect(t.traduire(`Confirmer ${nom}`)).toBe(`Confirm ${nom}`);
      expect(t.traduire(`Nouveau fichier créé : ${nom}.`)).toBe(`New file created: ${nom}.`);
      expect(t.traduire(`Deux bornes portent le nom « ${nom} ».`)).toBe(`Two points are named “${nom}”.`);
    }
  });

  it("les fichiers exportés : libellés de l'outil traduits, noms saisis et valeurs du contrat intacts", () => {
    const kml = '<Placemark id="parcel-boundary"><name>Parcelle à renseigner</name></Placemark><Placemark><name>Source</name><description>Source EPSG:26191 ; aire plane 1000.0000 m². Position indicative, non valable pour implantation.</description></Placemark><name>Axe calculé · Rue &amp; Source</name>';
    const en = outilsExport(() => (x: string) => t.traduire(x)), fr = outilsExport(() => undefined);
    expect(en.kml(kml).replace(/\u00a0/g, " ")).toBe('<Placemark id="parcel-boundary"><name>Plot to be filled in</name></Placemark><Placemark><name>Source</name><description>Source EPSG:26191; plane area 1000.0000 m². Indicative position, not valid for setting out.</description></Placemark><name>Computed centreline · Rue &amp; Source</name>');
    expect(fr.kml(kml)).toBe(kml);
    const rapport = { name: "Référence", method: "Somme des côtés.", status: "PROVIDED", qa: { blocking: ["road : donnée source requise."], notes: ["road. : bords/axe calculables automatiquement seulement pour une section droite parallèle ; autres géométries conservées."] }, source: "CRS métrique sélectionné", crs: { source: "Relevé du géomètre" } };
    expect(en.objet(rapport)).toEqual({ name: "Référence", method: "Sum of the sides.", status: "PROVIDED", qa: { blocking: ["road: source data required."], notes: ["road.: edges and centreline are computed automatically only for a straight parallel section; other geometries are kept."] }, source: "Selected metric CRS", crs: { source: "Relevé du géomètre" } });
    expect(fr.objet(rapport)).toEqual(rapport);
    expect([en.coordonnee(300000.5), fr.coordonnee(300000.5)]).toEqual(["300000.5", "300000,5"]);
  });

  it("le document publié porte l'adaptation, et l'extraction la rejoue", () => {
    let origine = html;
    for (const [ancre, remplacement] of [...REMPLACEMENTS_ANGLAIS].reverse()) {
      expect(origine.split(remplacement).length, ancre.slice(0, 60)).toBe(2);
      origine = origine.replace(remplacement, () => ancre);
    }
    expect(adapterAnglais(origine)).toBe(html);
  });
});
