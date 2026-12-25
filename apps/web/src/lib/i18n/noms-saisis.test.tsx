/**
 * Un nom saisi (local, scène, station du plan de vol, étage) n'est jamais traduit : un local nommé « Entrée » reste
 * « Entrée » en anglais, alors que le mot « Entrée » écrit par Fadi se traduit selon son sens. Un essai par endroit où
 * un tel nom s'affiche, puis un relevé de tout le code de l'application : un nouvel endroit sans protection échoue ici.
 */
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import { citer } from "./index";
import { Traducteur } from "./traduire";
import { BandeauLecturePlanDeVol, FrisePlanDeVol, PanneauPlanDeVol } from "../../modules/sandbox/planche/panneau-plan-de-vol";

const RACINE = new URL("../../", import.meta.url);
const tr = new Traducteur(en as Record<string, string>);
const lire = (f: string) => readFileSync(new URL(f, RACINE), "utf8");
const arbre = (f: string, s = lire(f)) => ts.createSourceFile(f, s, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const net = (s: string) => s.replace(/\s+/g, " ").trim();

/** L'expression est dans un élément `translate="no"` (elle-même, ou un parent dans le même fichier). */
function protege(n: ts.Node): boolean {
  // `nomSaisi(…)` (Infos sur l'objet) rend lui-même un élément `translate="no"`.
  if (ts.isJsxExpression(n) && /^nomSaisi\(/.test(n.expression?.getText() ?? "")) return true;
  for (let p: ts.Node | undefined = n; p; p = p.parent) {
    const o = ts.isJsxElement(p) ? p.openingElement : ts.isJsxSelfClosingElement(p) ? p : null;
    if (o?.attributes.properties.some((a) => /^(translate="no"|\{\.\.\.\{ translate: "no" \}\})$/.test(a.getText()))) return true;
  }
  return false;
}

/** Toutes les expressions JSX affichées (enfants d'un élément) d'un fichier. */
function expressions(f: ts.SourceFile): ts.JsxExpression[] {
  const r: ts.JsxExpression[] = [];
  const voir = (n: ts.Node): void => {
    if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent)) r.push(n);
    ts.forEachChild(n, voir);
  };
  voir(f);
  return r;
}

const PL = "modules/sandbox/planche/";
const AT = "modules/atelier/nouveau/";
/** Endroit, fichier, expression affichée, nombre de fois. */
const ENDROITS: [string, string, string, number?][] = [
  ["Planche, son de la présentation : plan de vol", `${PL}panneau-ambiance.tsx`, "p.titre"],
  ["Planche, présentation : titre du plan et points", `${PL}lecteur-presentation.tsx`, "titrePlanLecteur(x)"],
  ["Planche, présentation : titre du plan courant", `${PL}lecteur-presentation.tsx`, "titrePlanLecteur(p)"],
  ["Planche, feuille : choix de la scène d'une fenêtre", `${PL}panneau-feuilles.tsx`, 's.projection === "parallele" ? t("planche.feuilles.scene.parallele", { nom: s.nom }) : s.nom'],
  ["Planche, feuille de chantier : choix de la vue", `${PL}panneau-chantier-feuille.tsx`, "w.titre"],
  ["Planche, garde-corps : niveau", `${PL}panneau-garde-corps.tsx`, 'niveau ? (niveaux[niveau]?.nom ?? niveau) : "—"'],
  ["Planche, menuiseries : niveau", `${PL}panneau-menuiseries.tsx`, 'l.niveau?.nom ?? "—"'],
  ["Planche, réseaux : local d'un appareil", `${PL}panneau-reseaux.tsx`, 'l.nomLocal ?? <i>{t("planche.reseaux.nomenclature.hors-local")}</i>'],
  ["Planche, échange IFC : étage du fichier", `${PL}panneaux-l6.tsx`, 'b.nom ?? t("planche.echange.sans-etage")'],
  ["Planche, infos sur l'entité : niveau", `${PL}panneaux-objets.tsx`, "`${x.nom} (${nombreEcran(texteAltitude(x.altitude, separateur))} m)`"],
  ["Planche, surfaces par catégorie : niveau", `${PL}planche-c3-surfaces.tsx`, "nom"],
  ["Planche, visite : départ et destination", `${PL}visite-immersive.tsx`, "nomLocal(l.id)", 2],
  ["Planche, visite : local en cours", `${PL}visite-immersive.tsx`, "nomLocal(localCourant.id)"],
  ["Planche, visite : étage en cours", `${PL}visite-immersive.tsx`, "nomNiveau(localCourant.niveau)"],
  ["Planche, visite : étage d'arrivée", `${PL}visite-immersive.tsx`, "nomNiveau(arrivee.niveau)"],
  ["Atelier, documents : niveau d'une vue", `${AT}documents/Documents.tsx`, "n.nom", 2],
  ["Atelier, documents : vue placée sur une feuille", `${AT}documents/Documents.tsx`, "etat.definitions[v.vueId]?.nom ?? v.vueId"],
  ["Atelier, documents : centre d'une vue placée", `${AT}documents/Documents.tsx`, "libelle"],
  ["Atelier, informations du modèle : niveaux", `${AT}panneaux/Affichage.tsx`, "n.nom"],
  ["Atelier, automatisation : niveau", `${AT}panneaux/Automatisation.tsx`, "n.nom"],
  ["Atelier, bouton Plan : liste des niveaux", `${AT}panneaux/BoutonPlan.tsx`, "n.nom"],
  ["Atelier, échanges : niveau d'import", `${AT}panneaux/Echanges.tsx`, "n.nom"],
  ["Atelier, éditeur de script : niveau", `${AT}panneaux/EditeurScript.tsx`, "n.nom"],
  ["Atelier, graphes : niveau", `${AT}panneaux/Graphes.tsx`, "n.nom"],
  ["Atelier, inspecteur : nom de l'objet", `${AT}panneaux/Inspecteur.tsx`, 'params["nom"] as string'],
  ["Atelier, inspecteur : niveau de l'objet", `${AT}panneaux/Inspecteur.tsx`, "etat.niveaux[o.niveauId]!.nom"],
  ["Atelier, inspecteur : choix d'un niveau", `${AT}panneaux/Inspecteur.tsx`, "n.nom", 3],
  ["Atelier, inspecteur : niveau d'arrivée", `${AT}panneaux/Inspecteur.tsx`, "x.nom"],
  ["Atelier, inspecteur : niveau actif", `${AT}panneaux/Inspecteur.tsx`, "niveau.nom"],
  ["Atelier, inspecteur : dalle d'une trémie", `${AT}panneaux/Inspecteur.tsx`, "d.params.nom ?? d.id"],
  ["Atelier, inspecteur : pièce d'une zone", `${AT}panneaux/Inspecteur.tsx`, "p.nom"],
  ["Atelier, inspecteur : étage d'une pièce de la zone", `${AT}panneaux/Inspecteur.tsx`, "niveau(p.niveauId)"],
  ["Atelier, inspecteur : sous-zone", `${AT}panneaux/Inspecteur.tsx`, "z.nom"],
  ["Atelier, inspecteur : pièce à rattacher", `${AT}panneaux/Inspecteur.tsx`, "c.affiche"],
  ["Atelier, inspecteur : espace programmé", `${AT}panneaux/Inspecteur.tsx`, "r.space.name", 2],
  ["Atelier, navigateur : choix d'un niveau", `${AT}panneaux/Navigateur.tsx`, "n.nom", 3],
  ["Atelier, navigateur : étage d'un ensemble partagé", `${AT}panneaux/Navigateur.tsx`, "etat.niveaux[e.params.niveauId]!.nom"],
  ["Atelier, navigateur : étage d'un ensemble personnel", `${AT}panneaux/Navigateur.tsx`, "etat.niveaux[e.niveauId]!.nom"],
  ["Atelier, références : niveau du projet source", `${AT}panneaux/ReferencesExternes.tsx`, "r.representation?.niveauSourceNom ?? r.params.niveauSourceId"],
  ["Atelier, références : choix d'un niveau", `${AT}panneaux/ReferencesExternes.tsx`, "n.nom", 2],
  ["Atelier, solide exact : niveau", `${AT}panneaux/SolideExact.tsx`, "etat.niveaux[r.operation.niveauId]?.nom ?? r.operation.niveauId"],
  ["Atelier, plan : nom d'une pièce", `${AT}plan2d/rendu.tsx`, "o.params.code ? `${o.params.code} · ${o.params.nom}` : o.params.nom"],
  ["Atelier, Planche du projet : niveau de référence", `${AT}planche/menu-planche.tsx`, "n.nom"],
  ["Atelier, Planche du projet : scènes", `${AT}planche/panneaux-objets.tsx`, "s.nom"],
  ["Programmation, liens : espace", "modules/programmation/ProgrammeLinks.tsx", "r.space.name"],
  ["Programmation, liens : étage de la zone", "modules/programmation/ProgrammeLinks.tsx", "room.levelName", 2],
  ["Programmation, liens : zone", "modules/programmation/ProgrammeLinks.tsx", "room.name", 2],
  ["Revue de conception : niveaux", "modules/atelier/DesignReview.tsx", "f.name", 2],
  ["Analyses : niveaux", "modules/analyses/AnalysesModule.tsx", "l.name"],
  ["Analyses : espaces de circulation", "modules/analyses/AnalysesModule.tsx", "s.name"],
  ["Studio, bâtiment : liste des niveaux", "modules/studio/batiment/PanneauBatiment.tsx", "n.nom", 2],
  ["Studio, bâtiment : choix d'un niveau", "modules/studio/batiment/PanneauBatiment.tsx", "`${n.nom} — ${nombreEcran(m(n.cote))}`"],
  ["Studio, architecture : niveau", "modules/studio/planche2d/architecture/PanneauArchitecture.tsx", "n.nom"],
  ["Bibliothèque : espace", "modules/bibliotheque/BuildingLibraryPage.tsx", "s.name"],
  ["Bibliothèque : espace principal", "modules/bibliotheque/BuildingLibraryPage.tsx", "r.name"],
];

describe("Noms saisis : plan de vol de la Planche", () => {
  const rien = () => {};
  const lignes = [{ titre: "Entrée", detail: "Entrée · room 1 · 12.5 m²", plage: "0,00–0,50", vignette: null }];
  it("liste des plans : titre et détail protégés", () => {
    const h = renderToStaticMarkup(<PanneauPlanDeVol lignes={lignes} courant={0} onChoisir={rien} sautes="" avertissement={null} portes={null} entree="" onEntree={rien} accepte lecture={false} onArreter={rien} onPleinEcran={rien} executer={rien} disponibilite={() => ({ disponible: true }) as never} />);
    expect(h).toContain('<b translate="no">Entrée</b>');
    expect(h).toContain('<small translate="no">Entrée · room 1 · 12.5 m²</small>');
  });
  it("frise : l'infobulle d'un plan est protégée", () => {
    const h = renderToStaticMarkup(<FrisePlanDeVol plages={[{ debut: 0, fin: 1 }]} titres={["Entrée"]} courant={0} progression={null} onChoisir={rien} onSeparation={rien} modifiable={false} />);
    expect(h).toMatch(/<button[^>]*title="[^"]*Entrée[^"]*"[^>]*translate="no"/);
  });
  it("bandeau de lecture : plan en cours protégé", () => {
    const h = renderToStaticMarkup(<BandeauLecturePlanDeVol i={0} n={2} titre="Entrée" enPause={false} onPrecedent={rien} onPause={rien} onSuivant={rien} />);
    expect(h).toMatch(/<span data-planche-vol-bandeau-plan="true" translate="no">[^<]*Entrée/);
  });
  it.each([
    ["station du plan de vol", /el\.setAttribute\("aria-label", titre\);[\s\S]{0,140}el\.setAttribute\("translate", "no"\)/],
    ["étiquette d'un local", /plancheEtiquetteLocal"\] = l\.local\.id;[\s\S]{0,160}el\.setAttribute\("translate", "no"\)/],
    ["repère d'un niveau", /planche-etiquette-niveau";\s*el\.setAttribute\("translate", "no"\)/],
  ])("vue 3D : %s", (_e, motif) => expect(lire(`${PL}vue-planche.ts`)).toMatch(motif));
  it.each([
    ["sol et plinthes : local lu", `${PL}panneau-sol-plinthes.tsx`, '<td data-planche-sol-plinthes-local={s.local} translate="no">'],
    ["zones thermiques : choix du local", `${PL}panneau-zones-thermiques.tsx`, '<option key={l.local.id} value={l.local.id} translate="no">'],
  ])("%s", (_e, fichier, texte) => expect(lire(fichier)).toContain(texte));
  it("menu Caméra : une scène est un nom saisi, une commande de Fadi se traduit", () => {
    expect(lire(`${PL}Planche.tsx`)).toContain("cmd(`scene-${sc.id}`, sc.nom, () => appliquerScene(sc), { nomSaisi: true })");
    expect(lire("modules/sandbox/panneaux/MenusBandeau.tsx")).toContain('translate={x.genre === "commande" && x.nomSaisi ? "no" : undefined}');
  });
});

describe("Noms saisis : un essai par endroit", () => {
  it.each(ENDROITS)("%s", (_endroit, fichier, expression, fois = 1) => {
    const trouvees = expressions(arbre(fichier)).filter((e) => net(e.expression!.getText()) === expression);
    expect(trouvees.length).toBeGreaterThanOrEqual(fois);
    // Le même texte d'expression peut désigner autre chose dans le fichier : au moins `fois` endroits protégés.
    expect(trouvees.filter(protege).length).toBeGreaterThanOrEqual(fois);
  });
  it.each([
    ["Atelier : nom du plan", `${AT}plan2d/Plan2D.tsx`, 'citer(etat.niveaux[ui.niveauId]?.nom ?? "")'],
    ["Programmation : zone à lier", "modules/programmation/ProgrammeLinks.tsx", "`Zone à lier à ${citer(r.space.name)}`"],
    ["Bibliothèque : quantité et surface", "modules/bibliotheque/BuildingLibraryPage.tsx", "${citer(s.name)}"],
  ])("%s : nom cité dans l'attribut", (_e, fichier, texte) => expect(lire(fichier)).toContain(texte));
});

describe("Noms saisis : phrases et sens du mot « Entrée »", () => {
  it.each([
    ["Niveau « Entrée »", "Level “Entrée”"],
    ["Niveau « Entrée » (copie de « Bureau »)", "Level “Entrée” (copy of “Bureau”)"],
    ["Retirer « Entrée » de la zone", "Remove “Entrée” from the zone"],
    ["Retirer la sous-zone « Entrée »", "Remove the sub-zone “Entrée”"],
    ["Rattacher « Entrée (Bureau) » à la zone", "Attach “Entrée (Bureau)” to the zone"],
    ["3 entités importées de plan.dxf sur « Entrée ».", "3 entities imported from plan.dxf on “Entrée”."],
    [`Plan du niveau ${citer("Entrée", "en")} ; outil mur`, "Plan of level “Entrée”"],
    [`Zone à lier à ${citer("Entrée", "en")}`, "Zone to link to “Entrée”"],
    [`Surface ${citer("Entrée", "en")}`, "Area “Entrée”"],
  ])("%s", (fr, anglais) => expect(tr.traduire(fr)).toContain(anglais));
  it("« Entrée » écrit par Fadi reste traduit : arrivée d'un réseau, touche du clavier, accès du logement", () => {
    expect(tr.traduire("Entrée")).toBe("Inlet");
    expect(tr.traduire("Entrée termine")).toBe("Enter finishes");
    expect(tr.traduire("Entrée du logement")).toBe("Dwelling entrance");
  });
});

describe("Noms saisis : relevé de toute l'application", () => {
  it("aucun nom de local, de scène ou d'étage affiché sans protection", () => {
    const fautes: string[] = [];
    const LISTE = /(niveaux|niveauxOrdonnes\(\w+\)|scenes\w*|locaux|rooms|floors|levels|etages)\b[^;]*$/i;
    const DIRECT = /(niveau\w*|scene|local|etage|room|level|floor)(\[[^\]]*\]|\([^)]*\))?[!?]*\.(nom|name)\b|\bnom(Niveau|Local|Scene|Etage)\(/i;
    const parcourir = (d: string): void => {
      for (const e of readdirSync(new URL(d, RACINE), { withFileTypes: true })) {
        if (e.isDirectory()) parcourir(`${d}${e.name}/`);
        else if (e.name.endsWith(".tsx") && !e.name.includes(".test.")) {
          for (const x of expressions(arbre(`${d}${e.name}`))) {
            const texte = net(x.expression!.getText());
            // Un bloc qui contient d'autres éléments est relevé par ses propres enfants ; `t(…)` pose le nom dans sa phrase, « … » le cite.
            if (/<[A-Za-z>]|=>|\bt\(|« \$\{/.test(texte) || protege(x)) continue;
            let liste = "";
            for (let p: ts.Node | undefined = x; p; p = p.parent) if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === "map") { liste = net(p.expression.expression.getText()); break; }
            if (DIRECT.test(texte) || (/^\w+\.(nom|name)$/.test(texte) && LISTE.test(liste))) fautes.push(`${d}${e.name}:${x.getSourceFile().getLineAndCharacterOfPosition(x.getStart()).line + 1} ${texte}`);
          }
        }
      }
    };
    parcourir("modules/");
    parcourir("routes/");
    expect(fautes).toEqual([]);
  }, 60_000);
});
