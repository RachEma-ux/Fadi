import { COMMANDES_REPERES } from "./commandes-reperes";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OUTILS, RACCOURCIS_NAVIGATEUR, REGISTRE_SANDBOX, normaliserRaccourci, outilParId, troisTemps } from "@parcours/sandbox-planche-model";
import { OUTILS_TROIS_TEMPS, commandeDuTroisiemeTemps } from "./registre-commandes";
import { BARRES, FAMILLES, OBJET_DE, SECTIONS, barreDe, groupesOutils, libelleOperation, premierOutil } from "./barres-outils";
import { CATALOGUE } from "../messages";
import { COMMANDES_CONTEXTE, COMMANDES_NAVIGATEUR, COMMANDES_OBJETS, COMMANDES_VUE, COMMANDE_DETACHER_LIEN, COMMANDE_FINALISER_VOLUME, COMMANDES_HISTORIQUE, COMMANDES_REFERENCES, COMMANDES_RESERVATION, commandeObjet, raccourcisObjets } from "./commandes-objets";
import { RACCOURCIS_FADI, afficherRaccourci, commenceSaisie, nomOutil, outilDuClavier, outilsBarre, pictoOutil, raccourciClavier, raccourciOutil, sectionsGrille, titreOutil, type Cle } from "./outils-planche";
import { clePictogramme, type Pictogramme as DescriptionPictogramme } from "@parcours/sandbox-planche-model";
import { ICONES_INTERFACE, type IconeInterface } from "../pictogrammes/interface";

/** Clé comparable d'un pictogramme (lot 3 : objets, plus des caractères). */
const k = (p: DescriptionPictogramme): string => clePictogramme(p);
const ki = (nom: IconeInterface): string => clePictogramme({ source: "tabler", nom: ICONES_INTERFACE[nom] });

/** Outils présents dans la Planche : rail de gauche, grille « … » (y compris le menu contextuel offert dans la grille). */
const outilsPlanche = () => {
  const ids = new Set<string>([...outilsBarre().map((o) => o.id), ...sectionsGrille(OUTILS, () => true).flatMap((s) => s.outils.map((o) => o.id))]);
  return OUTILS.filter((o) => ids.has(o.id));
};

/** Événement clavier d'un raccourci canonique (« Alt+Maj+P ») : Maj met la lettre en capitale, comme le navigateur. */
function evenement(r: string, options: { mac?: boolean } = {}): Cle {
  const morceaux = r.split("+");
  const touche = morceaux[morceaux.length - 1]!;
  const shiftKey = morceaux.includes("Maj");
  const altKey = morceaux.includes("Alt");
  const ctrlKey = morceaux.includes("Ctrl");
  const lettre = /^[A-Z]$/.test(touche);
  let key = touche === "Espace" ? " " : shiftKey ? touche.toUpperCase() : touche.toLowerCase();
  // macOS : Option change le caractère produit (Alt + Maj + P → « ∏ ») ; seule la touche physique dit la lettre.
  if (options.mac && altKey && lettre) key = "∏";
  return { key, code: lettre ? `Key${touche}` : undefined, ctrlKey, shiftKey, altKey };
}

/** Raccourcis propres à la Planche (Planche.tsx), hors catalogue : ils ne doivent jamais être repris. */
const RESERVES_PLANCHE = ["G", "K", "Ctrl+Z", "Ctrl+Maj+Z", "Ctrl+Y", "Ctrl+G", "Ctrl+A", "Ctrl+Maj+I", "Ctrl+C", "Ctrl+X", "Ctrl+V", "Ctrl+S", "Ctrl+K", "Maj+S"].map(normaliserRaccourci);

describe("Barres d'opérations (D-198) — correspondance outil → ① Créer · ② Modifier · ③ Mesurer / annoter", () => {
  it("couvre chaque outil de la Planche, et seulement des identifiants du catalogue", () => {
    const planche = outilsPlanche();
    expect(planche.length).toBe(OUTILS.length);
    for (const o of planche) expect(OBJET_DE[o.id], o.id).toBeDefined();
    for (const id of Object.keys(OBJET_DE)) expect(outilParId(id), id).not.toBeNull();
    for (const [objet, b] of Object.entries(BARRES)) for (const s of SECTIONS) for (const id of b[s.cle]) expect(outilParId(id), `${objet}.${s.cle}: ${id}`).not.toBeNull();
  });

  it("trois sections, toujours dans le même ordre, aucune vide ; l'outil figure dans sa propre barre", () => {
    expect(SECTIONS.map((s) => s.cle)).toEqual(["creer", "modifier", "mesurer"]);
    for (const o of OUTILS) {
      const b = barreDe(o.id)!;
      expect(b.map((s) => s.cle)).toEqual(["creer", "modifier", "mesurer"]);
      for (const s of b) expect(s.outils.length, `${o.id}.${s.cle}`).toBeGreaterThan(0);
      expect(b.flatMap((s) => s.outils.map((x) => x.id)), o.id).toContain(o.id);
      // Une opération n'apparaît qu'une fois dans une barre.
      const ids = b.flatMap((s) => s.outils.map((x) => x.id));
      expect(new Set(ids).size, o.id).toBe(ids.length);
    }
    expect(barreDe("inconnu")).toBeNull();
    // Extensions : une barre d'opérations ne montre que les outils offerts.
    const sansProfile = barreDe("pousser-tirer", OUTILS.filter((o) => o.id !== "profile"))!.flatMap((s) => s.outils.map((o) => o.id));
    expect(barreDe("pousser-tirer")!.flatMap((s) => s.outils.map((o) => o.id))).toContain("profile");
    expect(sansProfile).not.toContain("profile");
  });

  it("exemple de la demande : Ligne", () => {
    const [creer, modifier, mesurer] = barreDe("ligne")!.map((s) => s.outils.map((o) => o.id));
    expect(creer).toEqual(expect.arrayContaining(["ligne", "main-levee", "arc-2-points"]));
    expect(modifier).toEqual(expect.arrayContaining(["deplacer", "pousser-tirer", "decalage", "diviser", "faire-pivoter", "echelle", "gomme"]));
    expect(mesurer).toEqual(expect.arrayContaining(["metre", "cotation", "rapporteur"]));
  });

  it("chaque élément a son propre pictogramme et un raccourci ; libellé « Nom — raccourci »", () => {
    const pictos = new Map<string, string>();
    for (const o of OUTILS) {
      const p = k(pictoOutil(o.id));
      expect(p, o.id).toMatch(/^(tabler|fadi):[a-z0-9-]+$/);
      expect(pictos.has(p), `${o.id} partage le pictogramme ${p} avec ${pictos.get(p)}`).toBe(false);
      pictos.set(p, o.id);
      expect(raccourciOutil(o), o.id).not.toBeNull();
    }
    expect(libelleOperation(outilParId("ligne")!)).toBe("Ligne — L");
    expect(libelleOperation(outilParId("main-levee")!)).toBe("Main levée — Maj+L");
    expect(titreOutil(outilParId("polygone")!, null)).toBe("Polygone (Maj+P)");
    // En anglais, nom et raccourci dans la langue de l'écran (avis P3 : « Sélectionner (Espace) », « Zoom étendu (Maj+Z) »).
    expect(titreOutil(outilParId("selection")!, null, "en")).toBe("Select (Space)");
    expect(titreOutil(outilParId("zoom-etendu")!, null, "en")).toBe(`Zoom Extents (${afficherRaccourci(raccourciOutil(outilParId("zoom-etendu")!)!, "en")})`);
    expect(titreOutil(outilParId("zoom-etendu")!, null, "en")).not.toMatch(/Maj|étendu/);
  });

  it("groupes par famille dans l'ordre du catalogue ; recherche ; Entrée prend le meilleur résultat", () => {
    const g = groupesOutils();
    expect(g.map((x) => x.famille)).toEqual(FAMILLES.map((f) => f.id));
    expect(g.flatMap((x) => x.outils).length).toBe(OUTILS.length);
    expect(groupesOutils("rect").flatMap((x) => x.outils.map((o) => o.id))).toEqual(["rectangle", "rectangle-pivote"]);
    expect(groupesOutils("zzz")).toEqual([]);
    expect(premierOutil("ligne")?.id).toBe("ligne");
    expect(premierOutil("pivot")?.id).toBe("rectangle-pivote");
    expect(premierOutil("freehand")?.id).toBe("main-levee");
    expect(premierOutil("  ")).toBeNull();
  });
});

describe("Couche de raccourcis Fadi (écart déclaré, D-198)", () => {
  it("le relevé n'est pas touché : la couche Fadi ne vise que les outils sans raccourci relevé, et tous", () => {
    for (const [id] of Object.entries(RACCOURCIS_FADI)) expect(outilParId(id)?.raccourci, id).toBeNull();
    for (const o of OUTILS.filter((x) => x.raccourci === null)) expect(RACCOURCIS_FADI[o.id], o.id).toBeDefined();
  });

  it("aucune collision : entre outils, avec les touches de la Planche, avec la frappe au champ Mesures", () => {
    const vus = new Map<string, string>();
    for (const o of OUTILS) {
      const r = normaliserRaccourci(raccourciOutil(o)!);
      expect(vus.has(r), `${o.id} et ${vus.get(r)} : ${r}`).toBe(false);
      vus.set(r, o.id);
      expect(RESERVES_PLANCHE, `${o.id} : ${r}`).not.toContain(r);
    }
    for (const [id, r] of Object.entries(RACCOURCIS_FADI)) {
      // Lot C1, étape 2 : un outil rangé dans le menu par familles (Baie : Ctrl+Maj+Espace, Maj+B, B) se tape en trois
      // temps ; sa touche est contrôlée par le routage du menu (test suivant).
      if (troisTemps(r)) continue;
      const e = evenement(r);
      expect(commenceSaisie(e.key), `${id} : ${r} commencerait une saisie`).toBe(false);
      // Forme : Maj + lettre ou Alt + Maj + lettre ; Ctrl + Maj + lettre depuis la phase 1 (lot 1, outil Interagir),
      // toutes les lettres des deux premières formes étant prises — jamais une combinaison que garde le navigateur.
      // Ctrl + Alt + Maj + F1 à F12 depuis le lot C4 (outil Calage) : toutes les formes à lettre sont prises (écart déclaré).
      expect(/^((Alt|Ctrl)\+)?Maj\+[A-Z]$/.test(r) || /^Ctrl\+Alt\+Maj\+F([1-9]|1[0-2])$/.test(r), r).toBe(true);
      expect(RACCOURCIS_NAVIGATEUR, `${id} : ${r}`).not.toContain(r);
    }
  });

  it("chaque raccourci active son outil au clavier (catalogue et couche Fadi), y compris Option sur macOS", () => {
    for (const o of OUTILS) {
      const r = raccourciOutil(o)!;
      const t3 = troisTemps(r);
      if (t3) expect(commandeDuTroisiemeTemps(t3.famille, evenement(t3.touche), OUTILS_TROIS_TEMPS)?.id, `${o.id} : ${r}`).toBe(o.id);
      else expect(outilDuClavier(evenement(r))?.id, `${o.id} : ${r}`).toBe(o.id);
    }
    expect(raccourciClavier(evenement("Alt+Maj+P", { mac: true }))).toBe("Alt+Maj+P");
    expect(outilDuClavier(evenement("Alt+Maj+M", { mac: true }))?.id).toBe("marcher");
    // Comportement relevé inchangé : L reste Ligne, Maj + Espace reste Lasso, Maj + W reste Zoom fenêtre.
    expect(outilDuClavier(evenement("L"))?.id).toBe("ligne");
    expect(outilDuClavier(evenement("Maj+Espace"))?.id).toBe("lasso");
    expect(outilDuClavier(evenement("Maj+W"))?.id).toBe("zoom-fenetre");
    // Chaîne des profilés (lot L12) : Maj + Q et Alt + Maj + Q, jusque-là libres.
    expect(outilDuClavier(evenement("Maj+Q"))?.id).toBe("profile");
    expect(outilDuClavier(evenement("Alt+Maj+Q"))?.id).toBe("profiles-aretes");
    expect(outilDuClavier(evenement("Maj+J"))?.id).toBe("ajuster");
  });
});

describe("Barres d'outils — langue de l'interface écrite par le code (Planche détachée, D-163)", () => {
  it("noms d'outils et raccourcis : français du catalogue, anglais de référence", () => {
    expect(nomOutil(outilParId("main-levee")!, "fr")).toBe("Main levée");
    expect(nomOutil(outilParId("main-levee")!, "en")).toBe("Freehand");
    expect(afficherRaccourci("Maj+L", "fr")).toBe("Maj+L");
    expect(afficherRaccourci("Maj+L", "en")).toBe("Shift+L");
    expect(afficherRaccourci("Alt+Maj+P", "en")).toBe("Alt+Shift+P");
    expect(afficherRaccourci("Maj+Espace", "en")).toBe("Shift+Space");
    expect(afficherRaccourci("Ctrl+Maj+E", "en")).toBe("Ctrl+Shift+E");
  });
  it("familles et sections ont leur libellé dans les deux langues du catalogue de messages", () => {
    for (const cle of [...FAMILLES.map((f) => f.cle), ...SECTIONS.map((s) => s.message)]) {
      expect(CATALOGUE.fr[cle], cle).toBeTruthy();
      expect(CATALOGUE.en[cle], cle).toBeTruthy();
    }
    expect(CATALOGUE.en["outils.famille.dessin"]).toBe("Draw");
    expect(CATALOGUE.en["outils.section.mesurer"]).toBe("Measure / annotate");
  });
});

describe("Règle d'or de la Planche (D-202, AGENTS.md) — icône propre, barre appropriée, raccourci clavier", () => {
  it("chaque outil a sa propre icône, figure dans sa famille d'« Outils ▾ » et dans sa barre d'opérations, et a un raccourci", () => {
    const familles = new Map(groupesOutils().flatMap((g) => g.outils.map((o) => [o.id, g.famille] as const)));
    const icones = new Map<string, string>();
    const raccourcis = new Map<string, string>();
    for (const o of OUTILS) {
      // 1. Icône propre, jamais partagée.
      const icone = k(pictoOutil(o.id));
      expect(icone, `${o.id} : icône manquante`).toMatch(/^(tabler|fadi):[a-z0-9-]+$/);
      expect(icones.get(icone), `${o.id} partage son icône ${icone}`).toBeUndefined();
      icones.set(icone, o.id);
      // 2. Barre appropriée : sa famille dans « Outils ▾ » et sa barre d'opérations, où il figure lui-même.
      expect(familles.get(o.id), `${o.id} : absent d'« Outils ▾ »`).toBe(o.famille);
      expect(barreDe(o.id)?.flatMap((s) => s.outils.map((x) => x.id)), `${o.id} : absent de sa barre d'opérations`).toContain(o.id);
      // 3. Raccourci clavier, unique.
      const r = raccourciOutil(o);
      expect(r, `${o.id} : aucun raccourci clavier`).not.toBeNull();
      const n = normaliserRaccourci(r as string);
      expect(raccourcis.get(n), `${o.id} partage le raccourci ${r}`).toBeUndefined();
      raccourcis.set(n, o.id);
    }
  });
});

/**
 * Commandes de la Planche (menu contextuel de `Planche.tsx`) : la règle d'or s'y applique à leur livraison dans le
 * registre unique. Tant qu'une commande n'a pas encore son icône, sa barre et son raccourci, elle figure ici avec le lot
 * qui doit les lui donner (programme D-202) ; aucune commande ne peut apparaître au menu sans être inscrite.
 */
const COMMANDES_EN_ATTENTE: Readonly<Record<string, "O-1" | "O-2" | "O-3" | "L9">> = {
  // Modifier (ouvrir l'objet) : son raccourci naturel (Entrée) dépend du routage par focus du registre (lot 9).
  modifier: "L9",
  "adoucir-lisser": "L9",
  "afficher-tout": "L9",
  "aligner-vue": "L9",
  coller: "L9",
  coque: "L9",
  effacer: "L9",
  info: "L9",
  intersection: "L9",
  "inverser-faces": "L9",
  masquer: "L9",
  "orienter-faces": "L9",
  "texture-unique": "L9",
  "zoom-selection": "L9",
};

describe("Règle d'or — commandes du menu de la Planche (D-202)", () => {
  it("chaque commande du menu contextuel est inscrite, avec le lot qui lui donnera icône, barre et raccourci", () => {
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    const ids = new Set([...source.matchAll(/entrees\.push\(\{ id: "([a-z-]+)"/g)].map((m) => m[1]!).filter((id) => id !== "rien"));
    expect(ids.size).toBeGreaterThan(0);
    // Chantier Axes : « Aligner les axes » et « Changer les axes » sont les commandes de repère aligner-repere et
    // origine-composant (icône, barre « Axes et repères », raccourci).
    // F19, lot 2 : « Historique de l'objet » (icône, « Outils ▾ », Ctrl+Maj+Espace, Maj+L, H).
    const livrees = new Set<string>([...COMMANDES_OBJETS, ...COMMANDES_NAVIGATEUR, COMMANDE_DETACHER_LIEN, ...COMMANDES_REPERES, ...COMMANDES_HISTORIQUE, ...COMMANDES_REFERENCES.filter((c) => c.id === "extraire-planche-liee"), ...COMMANDES_RESERVATION].map((c) => c.id));
    // Lot 6 : « Diviser » du menu lance l'outil Diviser, qui a son icône, sa barre et son raccourci (règle d'or des outils).
    const outils = new Set<string>(["diviser"].filter((id) => OUTILS.some((o) => o.id === id)));
    expect(source).toContain('entrees.push({ id: "diviser", libelle: t("planche.menu.diviser"), grise: readOnly, action: () => choisirOutil("diviser") });');
    for (const id of ids) expect(COMMANDES_EN_ATTENTE[id] ?? (livrees.has(id) ? "livrée" : outils.has(id) ? "outil" : undefined), `commande « ${id} » au menu sans icône, barre ni raccourci, et absente de la liste`).toBeDefined();
    for (const id of livrees) expect(COMMANDES_EN_ATTENTE[id], `« ${id} » est livrée : la retirer de la liste d'attente`).toBeUndefined();
    for (const id of Object.keys(COMMANDES_EN_ATTENTE)) expect(ids.has(id), `« ${id} » n'est plus au menu : la retirer de la liste`).toBe(true);
  });
});

describe("Règle d'or — commandes d'objet livrées (Objets O-1, D-203)", () => {
  it("Grouper, Créer un composant, Éclater, Rendre unique, Diviser en segments : icône propre, place dans la barre d'actions, raccourci sans collision", () => {
    const pictosOutils = new Set(OUTILS.map((o) => k(pictoOutil(o.id))));
    const typesNavigateur = [ki("typeComposant"), ki("typeGroupe")];
    const pictos = new Set<string>();
    for (const c of COMMANDES_OBJETS) {
      expect(pictosOutils.has(k(c.picto)), `${c.id} partage son icône avec un outil`).toBe(false);
      expect(typesNavigateur, `${c.id} reprend l'icône d'un type d'objet du Navigateur`).not.toContain(k(c.picto));
      expect(pictos.has(k(c.picto)), `${c.id} partage son icône`).toBe(false);
      pictos.add(k(c.picto));
    }
    // Raccourcis : uniques entre eux, jamais celui d'un outil ; Ctrl+Maj+G n'est pris par aucune touche de la Planche.
    const outils = new Set(OUTILS.map((o) => raccourciOutil(o)).filter((r): r is string => r !== null).map(normaliserRaccourci));
    const objets = raccourcisObjets();
    expect(new Set(objets).size).toBe(objets.length);
    for (const r of objets) expect(outils.has(r), `raccourci ${r} déjà pris par un outil`).toBe(false);
    for (const c of COMMANDES_OBJETS) {
      if (c.id === "groupe" || c.id === "composant") continue;
      expect(RESERVES_PLANCHE, `${c.id} reprend une touche de la Planche`).not.toContain(normaliserRaccourci(c.raccourci));
    }
    expect(commandeObjet("rendre-unique").raccourci).toBe("Alt+Maj+U");
    // Barre d'actions : les trois commandes y sont rendues depuis la même liste.
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    expect(source).toContain("...COMMANDES_OBJETS.map((c) =>");
    expect(source).toContain('"data-planche-commande": c.id');
    // « Outils ▾ » : groupe « Objets » alimenté par la même liste ; nom visible sous l'icône dans la barre d'actions.
    // Lot 5 : la liste est nommée (`commandesListe`, reprise par les favoris et regroupements de la grille).
    expect(source).toMatch(/const commandesListe = \[\s*\.\.\.COMMANDES_OBJETS\.map\(\(c\) =>/);
    expect(source).toContain("commandes={commandesListe}");
    expect(source).toContain("texte: t(c.court)");
    // Lot 9 : les raccourcis passent par le registre unique (touche physique sous Alt, disponibilité de la famille).
    expect(source).toContain("const commande = commandeDuClavier(e);");
    expect(source).toContain("if (c.contextuelle && !d.disponible) return [];");
  });
});

describe("Règle d'or — commandes du contexte d'édition (Objets O-2, D-203)", () => {
  it("Fermer et Fermer tout : icône propre, place dans le fil d'Ariane, raccourci sans collision", () => {
    const pictos = new Set([...OUTILS.map((o) => k(pictoOutil(o.id))), ...COMMANDES_OBJETS.map((c) => k(c.picto)), ki("typeComposant"), ki("typeGroupe")]);
    for (const c of COMMANDES_CONTEXTE) {
      expect(pictos.has(k(c.picto)), `${c.id} partage son icône`).toBe(false);
      pictos.add(k(c.picto));
    }
    const outils = new Set(OUTILS.map((o) => raccourciOutil(o)).filter((r): r is string => r !== null).map(normaliserRaccourci));
    const tous = raccourcisObjets();
    expect(new Set(tous).size).toBe(tous.length);
    for (const c of COMMANDES_CONTEXTE) {
      const r = normaliserRaccourci(c.raccourci);
      expect(outils.has(r), `raccourci ${r} déjà pris par un outil`).toBe(false);
      expect(RESERVES_PLANCHE).not.toContain(r);
    }
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    expect(source).toContain("{COMMANDES_CONTEXTE.map((c) => (");
    expect(source).toContain('data-planche-fil');
  });
});

describe("Règle d'or — Détacher le lien (Objets O-2, revue)", () => {
  it("icône propre, bouton nommé dans la barre d'état (toucher), « Outils ▾ », raccourci sans collision", () => {
    const pictos = new Set([...OUTILS.map((o) => k(pictoOutil(o.id))), ...COMMANDES_OBJETS.map((c) => k(c.picto)), ...COMMANDES_CONTEXTE.map((c) => k(c.picto)), ki("typeComposant"), ki("typeGroupe")]);
    expect(pictos.has(k(COMMANDE_DETACHER_LIEN.picto))).toBe(false);
    const outils = new Set(OUTILS.map((o) => raccourciOutil(o)).filter((r): r is string => r !== null).map(normaliserRaccourci));
    const r = normaliserRaccourci(COMMANDE_DETACHER_LIEN.raccourci);
    expect(outils.has(r)).toBe(false);
    expect(RESERVES_PLANCHE).not.toContain(r);
    const tous = raccourcisObjets();
    expect(new Set(tous).size).toBe(tous.length);
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    expect(source).toContain("data-planche-commande={COMMANDE_DETACHER_LIEN.id}");
    expect(source).toContain("{ id: COMMANDE_DETACHER_LIEN.id, picto: COMMANDE_DETACHER_LIEN.picto");
  });
});

describe("Règle d'or — commandes du Navigateur (Objets O-4, D-206)", () => {
  it("Nouveau groupe vide, Déplacer vers un groupe…, Renommer : icône propre, barre du Navigateur et « Outils ▾ », raccourci sans collision", () => {
    const pictos = new Set([...OUTILS.map((o) => k(pictoOutil(o.id))), ...COMMANDES_OBJETS.map((c) => k(c.picto)), ...COMMANDES_CONTEXTE.map((c) => k(c.picto)), ki("typeComposant"), ki("typeGroupe"), ki("cibler"), ki("visible"), ki("masque"), ki("fermer")]);
    for (const c of COMMANDES_NAVIGATEUR) {
      expect(pictos.has(k(c.picto)), `${c.id} partage son icône`).toBe(false);
      pictos.add(k(c.picto));
    }
    const outils = new Set(OUTILS.map((o) => raccourciOutil(o)).filter((r): r is string => r !== null).map(normaliserRaccourci));
    const tous = raccourcisObjets();
    expect(new Set(tous).size).toBe(tous.length);
    for (const c of COMMANDES_NAVIGATEUR) {
      const r = normaliserRaccourci(c.raccourci);
      expect(outils.has(r), `raccourci ${r} déjà pris par un outil`).toBe(false);
      expect(RESERVES_PLANCHE).not.toContain(r);
    }
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    expect(source).toContain("commandes={commandesNavigateur()}");
    expect(source).toContain("...commandesNavigateur(),");
    const navigateur = readFileSync(new URL("./panneaux-objets.tsx", import.meta.url), "utf8");
    expect(navigateur).toContain("data-planche-navigateur-barre");
    // F05.2 (revue F2 de #866) : Remonter a son icône Tabler, sa place dans la barre du Navigateur et sa lettre de famille
    // (porte Modification Maj+Q, lettre M), la même icône dans le menu de ligne.
    const remonter = COMMANDES_NAVIGATEUR.find((c) => c.id === "remonter-navigateur");
    expect(remonter?.picto).toMatchObject({ source: "tabler", nom: "corner-left-up" });
    expect(remonter?.raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, M");
    expect(navigateur).toContain("<Pictogramme picto={PICTO_REMONTER} />");
    expect(source).toContain('if (id === "remonter-navigateur")');
  });
});

describe("Règle d'or — commandes de vue (Objets O-5, D-207)", () => {
  it("Isoler et Masquer le reste du modèle : icône propre, barre d'actions / fil d'Ariane et « Outils ▾ », raccourci sans collision", () => {
    const pictos = new Set([...OUTILS.map((o) => k(pictoOutil(o.id))), ...[...COMMANDES_OBJETS, ...COMMANDES_CONTEXTE, ...COMMANDES_NAVIGATEUR].map((c) => k(c.picto)), ki("typeComposant"), ki("typeGroupe"), ki("cibler"), ki("visible"), ki("masque"), ki("fermer")]);
    for (const c of COMMANDES_VUE) {
      expect(pictos.has(k(c.picto)), `${c.id} partage son icône`).toBe(false);
      pictos.add(k(c.picto));
    }
    const outils = new Set(OUTILS.map((o) => raccourciOutil(o)).filter((r): r is string => r !== null).map(normaliserRaccourci));
    const tous = raccourcisObjets();
    expect(new Set(tous).size).toBe(tous.length);
    for (const c of COMMANDES_VUE) {
      const r = normaliserRaccourci(c.raccourci);
      expect(outils.has(r), `raccourci ${r} déjà pris par un outil`).toBe(false);
      expect(RESERVES_PLANCHE).not.toContain(r);
    }
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    expect(source).toContain("...commandesVue(),");
    expect(source).toContain('.filter((c) => c.id === "isoler" && c.motif === null)');
    expect(source).toContain('COMMANDES_VUE.filter((c) => c.id === "masquer-reste")');
  });
});

describe("Règle d'or — Finaliser le volume composé (famille F04, lot 1, relecture Codex)", () => {
  it("icône propre, bouton nommé dans la barre d'état (recours), « Outils ▾ », raccourci de la porte Modification", () => {
    const autres = REGISTRE_SANDBOX.filter((e) => e.id !== COMMANDE_FINALISER_VOLUME.id);
    expect(autres.map((e) => k(e.pictogramme))).not.toContain(k(COMMANDE_FINALISER_VOLUME.picto));
    expect(troisTemps(COMMANDE_FINALISER_VOLUME.raccourci)).toEqual({ famille: "modification", touche: "F" });
    const r = normaliserRaccourci(COMMANDE_FINALISER_VOLUME.raccourci);
    expect(autres.map((e) => (e.raccourci === null ? null : normaliserRaccourci(e.raccourci)))).not.toContain(r);
    expect(RESERVES_PLANCHE).not.toContain(r);
    const ui = readFileSync(new URL("./volume-compose-ui.tsx", import.meta.url), "utf8");
    expect(ui).toContain("data-planche-commande={COMMANDE_FINALISER_VOLUME.id}");
    expect(ui).toContain("<Pictogramme picto={COMMANDE_FINALISER_VOLUME.picto} />");
    const source = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    expect(source).toContain("{ id: COMMANDE_FINALISER_VOLUME.id, picto: COMMANDE_FINALISER_VOLUME.picto");
    expect(source).toContain('c.famille === "volume-compose"');
  });
});
