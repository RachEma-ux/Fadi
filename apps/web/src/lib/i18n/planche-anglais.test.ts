/**
 * Planche en anglais : chaque consigne de la barre d'aide et chaque nom d'outil du catalogue a sa traduction dans le
 * dictionnaire anglais (`lib/i18n/en.json`). Un mot identique dans les deux langues (« Zoom ») y est déclaré tel quel ;
 * une consigne ou un nom ajouté sans traduction fait échouer cet essai.
 */
import { describe, expect, it } from "vitest";
import { LIBELLES, LIBELLES_MODE_ALT, LIBELLE_DEPUIS_POINT, LIBELLE_LIGNE_CONTRAINTE, LIBELLE_PLAN_CONTRAINT, OUTILS } from "@parcours/sandbox-planche-model";
import { readFileSync, readdirSync } from "node:fs";
import { estCite, Traducteur } from "./traduire";
import en from "./en.json";
import { citer } from "./index";
import { CATALOGUE } from "../../modules/sandbox/messages";

const dico = en as Record<string, string>;
const tr = new Traducteur(dico);
const normal = (s: string) => s.replace(/\s+/g, " ").trim();
const cles = new Set(Object.keys(dico).map(normal));
/** Traduit : déclaré au dictionnaire, ou rendu autrement par le traducteur (motif, morceaux). */
const traduit = (s: string) => cles.has(normal(s)) || tr.traduire(s) !== s.replace(/(\d),(\d)/g, "$1.$2");

describe("Planche en anglais : barre d'aide et noms d'outils", () => {
  it("chaque consigne du catalogue des outils a sa traduction", () => {
    const consignes = [...new Set(OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c))];
    expect(consignes.length).toBeGreaterThanOrEqual(145);
    expect(consignes.filter((c) => !traduit(c))).toEqual([]);
  });
  it("chaque nom d'outil a sa traduction", () => {
    expect(OUTILS.map((o) => o.libelle).filter((n) => !traduit(n))).toEqual([]);
  });
  it("une consigne traduite ne garde aucun mot français courant", () => {
    const francais = /\b(Cliquez|Sélectionnez|Saisissez|saisissez|faites glisser|Maj\b|Flèches|élément|arête|le centre|ou)\b/;
    const restes = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c).map((c) => tr.traduire(c)).filter((t) => francais.test(t));
    expect(restes).toEqual([]);
  });
});

describe("Planche en anglais, lot 2", () => {
  it("(a) une valeur entre guillemets ne se traduit jamais : la matière « Béton » reste « Béton »", () => {
    expect(dico["Béton"]).toBe("Concrete");
    expect(tr.traduire("« Béton »")).toBe("« Béton »");
    expect(tr.traduire("“Béton”")).toBe("“Béton”");
    // Capturée par un motif entre guillemets : recopiée.
    const t = new Traducteur({ ...dico, "Matière « {0} » appliquée": "Material “{0}” applied" });
    expect(t.traduire("Matière « Béton » appliquée")).toBe("Material “Béton” applied");
    // En morceau d'un texte composé (message de la Planche déjà en anglais) : recopiée.
    expect(tr.traduire("Material · “Béton”")).toBe("Material · “Béton”");
    // Hors guillemets, un mot du dictionnaire se traduit toujours.
    expect(tr.traduire("Béton")).toBe("Concrete");
    expect(estCite("« A » et « B »")).toBe(false);
  });
  it("(a) un nom de balise XML vient du fichier lu : il ne se traduit jamais", () => {
    expect(dico["Mur"]).toBe("Wall");
    expect(tr.traduire("Balise <Mur> non fermée.")).toBe("Unclosed <Mur> tag.");
    expect(tr.traduire("Balise <Mur> non terminée.")).toBe("Unterminated <Mur> tag.");
    expect(tr.traduire("Balise fermante inattendue : </Mur>.")).toBe("Unexpected closing tag: </Mur>.");
    expect(tr.traduire("Attribut « Nom » non fermé dans <Mur>.")).toBe("Unclosed attribute “Nom” in <Mur>.");
    expect(tr.traduire("Attribut « Nom » sans guillemets dans <Mur>.")).toBe("Attribute “Nom” without quotes in <Mur>.");
  });
  it("(a) les noms saisis s'affichent dans un élément translate=\"no\" (listes, pastilles, boutons, après une icône)", () => {
    // Tout enfant JSX `{x.nom}` / `{x.name}` de la Planche est dans un élément `translate="no"` (une icône, une pastille
    // ou une autre valeur peuvent le précéder) : une balise nommée « Escalier » ne devient pas « Staircase ».
    const dossier = new URL("../../modules/sandbox/planche/", import.meta.url);
    const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
    const ouvert = /translate="no"[^<>]*>[^<>]*(?:<[^<>]*\/>[^<>]*)*$/;
    // Exceptions, chacune avec son motif : noms d'outils et d'extensions (textes de Fadi, traduits comme tels) et noms
    // déjà dans un parent `translate="no"` que la lecture ligne à ligne ne voit pas.
    const EXCEPTIONS: Record<string, string> = {
      "BoutonOutils.tsx": "nom d'outil (texte de Fadi)",
      "PanneauPersonnaliser.tsx": "nom d'outil ou de barre (texte de Fadi)",
      "panneau-bibliotheque-matieres.tsx": "bibliothèque des matières : pile des extensions (F12), traitée avec elle",
      "menu-planche.tsx": "nom d'extension ou d'entrée de menu (texte de Fadi)",
      "Planche.tsx:c.nom": "nom d'outil (texte de Fadi)",
      "Planche.tsx:r.nom": "nom d'outil récent (texte de Fadi)",
      "Planche.tsx:outilExtensionActif.nom": "nom d'outil d'extension (texte de Fadi)",
      "panneau-locaux.tsx:z.nom": "dans `<td translate=\"no\">`",
      "planche-c3-site.tsx:fiche.nom": "dans `<button translate=\"no\">`",
    };
    const fautes: string[] = [];
    let marques = 0;
    for (const f of fichiers) {
      const s = readFileSync(new URL(f, dossier), "utf8");
      for (const m of s.matchAll(/\{([\w.?!\[\]]+\.(?:nom|name))\}/g)) {
        if (s[m.index - 1] === "$") continue;
        const avant = s.slice(Math.max(0, m.index - 400), m.index);
        const k = avant.trimEnd();
        if (!k || "=(,:?[`+&|".includes(k[k.length - 1]!)) continue; // expression, pas un enfant JSX
        if (ouvert.test(avant)) { marques++; continue; }
        if (EXCEPTIONS[f] || EXCEPTIONS[`${f}:${m[1]}`]) continue;
        fautes.push(`${f}:${s.slice(0, m.index).split("\n").length} ${m[1]}`);
      }
    }
    expect(fautes).toEqual([]);
    expect(marques).toBeGreaterThanOrEqual(120);
    const objets = readFileSync(new URL("panneaux-objets.tsx", dossier), "utf8");
    expect(objets).toContain('"typeComposant" : "typeGroupe"} /> <span translate="no">{n.nom}</span>');
  });
  it("(a) un nom saisi dans un aria-label est cité, donc jamais traduit", () => {
    expect(tr.traduire(`Visible — ${citer("Escalier", "en")}`)).toBe("Visible — “Escalier”");
    expect(citer("Escalier", "fr")).toBe("«\u00a0Escalier\u00a0»");
    const l4 = readFileSync(new URL("../../modules/sandbox/planche/panneaux-l4.tsx", import.meta.url), "utf8");
    expect(l4.match(/— \$\{b\.nom\}/g) ?? []).toEqual([]);
  });
  it("(b, e) aucune consigne traduite ne reprend une formule de l'autre logiciel", () => {
    const formules = /\bToggle\b|\bCycle\b|Click to set center of|Paint All|Sample Material|Sample Tag/;
    const consignes = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c);
    expect(consignes.map((c) => tr.traduire(c)).filter((t) => formules.test(t))).toEqual([]);
    expect(consignes.filter((c) => /\bCycle\b/.test(c))).toEqual([]);
  });
  it("(e) aucune traduction ne recopie une phrase de la consigne d'origine relevée", () => {
    const morceaux = (s: string) => s.split(/\s*\|\s*|(?<=[.;])\s+/).map((x) => x.trim().replace(/[.;]$/, "").toLowerCase()).filter((x) => x.split(/\s+/).length >= 4);
    const copies: string[] = [];
    for (const o of OUTILS) {
      if (o.statutReleve === "fadi") continue;
      for (const e of o.etapes) {
        if (!e.consigne || !e.consigneSketchUp) continue;
        const origine = new Set(morceaux(e.consigneSketchUp));
        for (const m of morceaux(tr.traduire(e.consigne))) if (origine.has(m)) copies.push(`${o.id} : ${m}`);
      }
    }
    expect(copies).toEqual([]);
  });
  it("(e) aucun texte affiché du catalogue ne nomme l'autre logiciel ni ne cite ses messages", () => {
    const textes = OUTILS.flatMap((o) => [o.libelle, o.apresFin, ...o.etapes.flatMap((e) => [e.consigne, e.libelleMesures]), ...o.modificateurs.map((m) => m.effet)]).filter((x): x is string => !!x);
    const nomme = /SketchUp|Curve segments|OuterShell|Default material|Select first/;
    expect(textes.filter((x) => nomme.test(x) || nomme.test(tr.traduire(x)))).toEqual([]);
  });
  it("(c) libellés du champ Mesures et étiquettes d'inférence traduits", () => {
    const mesures = [...new Set(OUTILS.flatMap((o) => o.etapes.map((e) => e.libelleMesures)).filter((x): x is string => !!x))];
    expect(mesures.filter((m) => !traduit(m))).toEqual([]);
    const inferences = [...Object.values(LIBELLES), ...Object.values(LIBELLES_MODE_ALT), LIBELLE_DEPUIS_POINT, LIBELLE_LIGNE_CONTRAINTE, LIBELLE_PLAN_CONTRAINT].map((l) => l.fr).filter(Boolean);
    expect(inferences.filter((m) => !traduit(m))).toEqual([]);
    expect(tr.traduire("Point mesuré · écart au point visé 12 mm")).toBe("Measured point · 12 mm from the aimed point");
  });
  it("(d) une traduction par sens : la touche Entrée n'est jamais « Inlet », l'outil Onglet est « Mitre »", () => {
    const avecEntree = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c && /Entrée/.test(c));
    expect(avecEntree.length).toBeGreaterThan(0);
    expect(avecEntree.map((c) => tr.traduire(c)).filter((t) => /Inlet/.test(t))).toEqual([]);
    expect(tr.traduire("Tapez la valeur ; Entrée : appliquer.")).not.toMatch(/Inlet/);
    expect(dico["Entrée"]).toBe("Inlet");
    expect(dico["Onglet"]).toBe("Mitre");
    expect(dico["Onglets"]).toBe("Mitres");
    // Le sens « onglet d'écran » ne passe que par des clés composées.
    expect(Object.entries(dico).filter(([fr, en]) => /^Onglets? de /.test(fr) && /Mitre|Miter/.test(en))).toEqual([]);
  });
});

describe("Planche en anglais, lot 3 : valeurs entre guillemets", () => {
  it("une valeur entre guillemets n'est jamais traduite, sans exception (gabarits « choix de Fadi » retirés)", () => {
    expect(tr.traduire("Thème « Porte » affiché")).not.toMatch(/Door/);
    expect(tr.traduire("Calque « Porte » verrouillé.")).not.toMatch(/Door/);
  });
  it("Planche : toute valeur mise entre guillemets dans un texte français est un nom, un identifiant ou une saisie (relevé revu)", () => {
    // Relevé du 22.12.2026 : aucune n'est un choix de liste de Fadi. Une nouvelle valeur entre guillemets doit être revue
    // ici : nom saisi (reste tel quel) ou choix de Fadi (à passer par t(), hors guillemets).
    const revues = new Set<string>(["FORMAT_GABARIT", "FORMAT_PAQUET_EXTENSION", "String(a.action)", "String(e)", "String(p)", "String(v)", "autre", "b[\"nom\"]", "balise.nom", "c[\"valeur\"]", "cle", "cle.slice(0, 40)", "d[champ]", "depuisSite", "e.id", "e.ref", "e.valeurs[e.repartition]", "etat.texte", "etat.texte.replace(/\\s+/g, \" \").trim()", "ev.texte", "f.nom", "fmt ?? \"absent\"", "g", "hors", "horsFiche", "horsP", "id", "k", "ligne", "lu.id", "modele.attributs[\"unit\"]", "modele.type", "n", "nom", "nomCourant", "o", "o.jalon.nom", "occ.nom", "p", "p.fiche.id", "p.nom", "pa", "pid", "propre(o.jeu)", "propre(o.planche)", "q.nom", "r", "r.categorie", "r.type", "s", "t", "texte", "texte.slice(i, i + 30)", "type", "uri", "v", "v.balise", "version || \"absente\"", "x.fiche.id", "x.id"]);
    const dossiers = ["../../modules/sandbox/", "../../../../../packages/sandbox-planche-model/src/"].map((d) => new URL(d, import.meta.url));
    const trouvees = new Set<string>();
    const parcourir = (u: URL) => {
      for (const e of readdirSync(u, { withFileTypes: true })) {
        if (e.isDirectory()) parcourir(new URL(`${e.name}/`, u));
        else if (/\.tsx?$/.test(e.name) && !e.name.includes(".test.")) for (const m of readFileSync(new URL(e.name, u), "utf8").matchAll(/[«“] ?\$\{([^}]{1,80})\}/g)) trouvees.add(m[1]!);
      }
    };
    dossiers.forEach(parcourir);
    expect([...trouvees].filter((x) => !revues.has(x)).sort()).toEqual([]);
  });
});

describe("Planche en anglais, lot 3 : panneau Instructeur, noms d'opération, interface web", () => {
  const instructeur = [...new Set(OUTILS.flatMap((o) => [o.apresFin, ...o.modificateurs.map((m) => m.effet)]).filter((x): x is string => !!x))];
  it("chaque effet de touche et chaque texte « après la fin » du panneau Instructeur a sa traduction", () => {
    expect(instructeur.length).toBeGreaterThanOrEqual(180);
    expect(instructeur.filter((x) => !traduit(x))).toEqual([]);
  });
  it("le panneau Instructeur ne renvoie plus aux outils, commandes ou offres de l'autre logiciel", () => {
    const renvois = /\b(Select|Move|Subtract|Undo|Look Around|autofold)\b|offre gratuite|documentation officielle/;
    expect(instructeur.filter((x) => renvois.test(x))).toEqual([]);
  });
  it("noms d'opération : traduits à l'affichage, enregistrés et envoyés en session en français", () => {
    const planche = readFileSync(new URL("../../modules/sandbox/planche/Planche.tsx", import.meta.url), "utf8");
    for (const x of ["afficherOperation(l.operation)", "operation: afficherOperation(opAnnuler)", "operation: afficherOperation(opRetablir)", "const libelle = afficherOperation(libelleEnregistre);"]) expect(planche).toContain(x);
    // L'historique et la session reçoivent le libellé en français, quelle que soit la langue de l'écran (P2-2).
    expect(planche).toContain('poserHistorique(h, { sourceGeste: "annuler", libelle: t("planche.annule", { operation: op ?? "" }, "fr") });');
    expect(planche).toContain('poserHistorique(h, { sourceGeste: "retablir", libelle: t("planche.retabli", { operation: op ?? "" }, "fr") });');
    expect(planche).toContain('const libelle = t(cleSession, { operation: origine }, "fr");');
    // Un nom saisi dans un nom d'opération reste tel quel ; le reste se traduit.
    const t2 = new Traducteur({ ...dico, "Renommer « {0} »": "Rename “{0}”" });
    expect(t2.traduire("Renommer « Béton »")).toBe("Rename “Béton”");
    expect(tr.traduire("Déplacer")).toBe("Move");
  });
  it("textes de l'interface web de la Planche relevés : traduits", () => {
    for (const x of ["Échec du réseau.", "Décodeur LAZ indisponible.", "Choisissez exactement un fichier .gltf ou .glb et ses compagnons.", "Au plus 50 Planches dans ce navigateur.", "Aucun objet avec une représentation dans ce fichier IFC.", "à chaque appui", "épaisseur d'aile", "12 lignes de débit"]) expect(traduit(x), x).toBe(true);
  });
});


describe("Planche en anglais, avis P3 : le catalogue anglais ne repasse pas par la traduction", () => {
  it("un texte du catalogue anglais reste tel quel (« Close » ne devient pas « Closed ») ; ses milliers passent à l'anglaise", () => {
    const sans = new Traducteur(dico);
    expect(sans.traduire("Close")).toBe("Closed"); // le dictionnaire lit « Close » comme français
    const anglais = new Set(Object.values(CATALOGUE.en).filter((x) => !/\{\w+\}/.test(x)).map((x) => x.trim()));
    const avec = new Traducteur(dico, anglais);
    for (const x of ["Close", "Location", "Surface", "New Planche"]) expect(avec.traduire(x, true), x).toBe(x);
    expect(avec.traduire(CATALOGUE.en["planche.metre-classe.fermer"], true)).toBe("Close");
    expect(avec.traduire(CATALOGUE.en["planche.reserves.erreur.description"], true)).toBe("Description: 2,000 characters at most.");
    // Tout le catalogue : aucun mot changé, seuls les milliers en espace fine deviennent des virgules.
    const changes = [...anglais].filter((x) => avec.traduire(x, true) !== x.replace(/(\d)[\u202f\u00a0](?=\d{3})/g, "$1,"));
    expect(changes).toEqual([]);
    // Un texte français hors catalogue se traduit toujours.
    expect(avec.traduire("Déplacer", true)).toBe("Move");
    // Hors de la Planche (GeoData, Programmation…), la liste ne joue pas : même anglais avant et après son chargement.
    for (const x of ["Location", "Surface", "Sort", "Modification", "Points", "Provenance", "Organisation", "Close"]) expect(avec.traduire(x), x).toBe(sans.traduire(x));
    expect(avec.traduire("Location")).toBe("Rental");
  });
  it("le catalogue de la Planche se déclare en anglais seulement", () => {
    const src = readFileSync(new URL("../../modules/sandbox/messages.ts", import.meta.url), "utf8");
    expect(src).toContain('if (LANGUE_INTERFACE === "en") declarerTextesAnglais(');
  });
});

describe("Planche en anglais, avis P3 : Instructeur", () => {
  it("modes et touches dans la langue de l'écran ; ni relevé direct ni texte de référence affichés", () => {
    const planche = readFileSync(new URL("../../modules/sandbox/planche/Planche.tsx", import.meta.url), "utf8");
    expect(planche).toContain('<kbd translate="no">{afficherRaccourci(m.touche)}</kbd>');
    expect(planche).toContain('maintenu: "planche.instructeur.mode.maintenu"');
    expect(CATALOGUE.en["planche.instructeur.mode.maintenu"]).toBe("held");
    const textes = Object.values(CATALOGUE.en).join("\n") + Object.values(CATALOGUE.fr).join("\n");
    expect(textes).not.toMatch(/observed live|Instructor text, effect not observed|observé en direct|texte de l'Instructeur, effet non constaté/);
  });
});
