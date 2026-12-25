import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT, type ReglagesPlanche } from "./annotations.js";
import { ajouterRectangle, grouper, baliserOccurrences, masquerEntites, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { webpSansMetadonnees } from "./images-sans-metadonnees.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { NOM_BALISE_OMBRES } from "./ombres-capturees.js";
import { exporterAvisSurfaces, figerDossierConsultation, lireDossierConsultation, verifierAvisSurfaces, finVisiteMax, finVisiteRecevable, type RubriqueConsultation } from "./planche-c3-consultation.js";
import { copieDeConsultation } from "./planche-c3-copie-servie.js";
import { copieSansPosition } from "./copie-sans-position.js";
import { releverSurfaces, saisirSurface } from "./planche-c3-surfaces.js";
import { lireUrbanisme, saisirUrbanisme } from "./planche-c3-urbanisme.js";
import { ajouterRegleHauteur, definirEnveloppe, enveloppeDe } from "./enveloppe.js";
import { v3 } from "./vecteur.js";
import { poserBaie } from "./baies.js";
import { poserMurs } from "./murs.js";
import { creerPointVisite, pointsVisiteDe, type AncrePoint, type SaisiePoint } from "./points-visite.js";
import { ouvrirMarcheClient, type PlaceVisite } from "./visite-client.js";

/** Valeurs fictives : aucun lieu réel. */
const POSITION = { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 1.054, adresse: "TEMOIN-LIEU" };
const TEMOINS_POSITION = ["1.234567", "2.345678", "77.125", "1.054", "TEMOIN-LIEU", "6543.21"];

function dessin(): Modele {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
  const n = ajouterNiveau(sol, { nom: "NIVEAU-TEMOIN", altitude: 0, hauteur: 3 });
  if (!n.ok) throw Error(n.erreur);
  const l = creerLocal(n.modele, Object.keys(sol.racine.faces)[0]!, { numero: "1", nom: "LOCAL-TEMOIN" });
  if (!l.ok) throw Error(l.erreur);
  let m = saisirSurface(l.modele, "p", { genre: "part", local: l.id, categorie: "SU", source: "SOURCE-TEMOIN", pourcentage: 75 })!;
  m = saisirUrbanisme(m, "r1", { genre: "regle", grandeur: "Emprise", unite: "m²", source: "REGLE-TEMOIN", sens: "maximum", valeur: 30 })!;
  m = saisirUrbanisme(m, "r2", { genre: "regle", grandeur: "Hauteur", unite: "m", source: "REGLE-NON-CITEE", sens: "maximum", valeur: 9 })!;
  m = saisirUrbanisme(m, "v1", { genre: "variante", nom: "VARIANTE-TEMOIN", grandeur: "Emprise", unite: "m²", source: "Note", mesure: 20, regle: "r1" })!;
  const repere = { repere: "cadastral", reference: "REPERE-TEMOIN", unite: "m" } as const;
  m = saisirUrbanisme(m, "p1", { genre: "permis", permis: "PERMIS-TEMOIN", point: "P", commun: repere, origine: repere, autorise: 1, realise: 1, source: "S", conversion: null, tolerance: null, sourceTolerance: "" })!;
  const h = ajouterRegleHauteur(m, "HAUTEUR-TEMOIN");
  if (!h.ok) throw Error(h.erreur);
  const objet = (m0: Modele, nom: string, x: number, z: number) => {
    const rect = ajouterRectangle(m0, v3(x, 0, z), v3(2, 0, 0), v3(0, 2, 0));
    return grouper(rect.modele, Object.keys(rect.modele.racine.faces).filter((f) => !m0.racine.faces[f]), { nom });
  };
  const g = objet(objet(h.modele, "MAISON", 10, 3).modele, "OMBRE-TEMOIN", 20, 0);
  const b = modifierAnnotations(g.modele, (a, id) => {
    const k = id("b");
    a.balises[k] = { id: k, nom: NOM_BALISE_OMBRES, couleur: "#333333", visible: true };
    a.reglages = { ...REGLAGES_DEFAUT, ...a.reglages, emplacement: POSITION, pointDeBase: { e: 1234.56, n: 6543.21, systeme: "FICTIF", rotation: 0 } } as unknown as ReglagesPlanche;
    a.locaux["l-prive"] = { id: "l-prive", numero: "9", nom: "LOCAL-NON-CITE", face: "aucune" };
    return k;
  });
  return baliserOccurrences(b.modele, [g.occurrence], b.extra).modele;
}
const M = dessin();
const lien = (rubriques: RubriqueConsultation[], position = false) => figerDossierConsultation(M, { revision: "rev", rubriques, ...(position ? { position: true as const, planche: "pm1" } : {}) })!;
const servie = (m: Modele, accordee = false, depot = false): Modele => {
  const r = copieDeConsultation(m, "Maison", { accordee, depot });
  if (!r.ok) throw Error(r.motif);
  return r.modele;
};
const SURFACES = ["LOCAL-TEMOIN", "SOURCE-TEMOIN", "NIVEAU-TEMOIN"], CAPACITE = ["REGLE-TEMOIN", "VARIANTE-TEMOIN", "HAUTEUR-TEMOIN"], OMBRES = ["OMBRE-TEMOIN", NOM_BALISE_OMBRES];
const JAMAIS = ["REGLE-NON-CITEE", "PERMIS-TEMOIN", "REPERE-TEMOIN", "LOCAL-NON-CITE", "pm1"];
const contient = (m: Modele) => { const t = JSON.stringify(m); return (x: string) => t.includes(x); };

describe("ce qu'un lien de consultation envoie", () => {
  it.each<[RubriqueConsultation[], string[], string[]]>([
    [[], [], [...SURFACES, ...CAPACITE, ...OMBRES]],
    [["surfaces"], SURFACES, [...CAPACITE, ...OMBRES]],
    [["capacite"], CAPACITE, [...SURFACES, ...OMBRES]],
    [["surfaces", "capacite", "ombres"], [...SURFACES, ...CAPACITE], OMBRES],
  ])("rubriques cochées %j, sans position", (rubriques, presents, absents) => {
    // `true` : même un accord du serveur ne sert pas une position que l'auteur n'a pas cochée.
    for (const accordee of [false, true]) {
      const c = servie(lien(rubriques), accordee), lu = contient(c);
      expect(presents.filter((x) => !lu(x))).toEqual([]);
      expect([...absents, ...JAMAIS, ...TEMOINS_POSITION].filter(lu)).toEqual([]);
      expect(Object.keys(c.racine.faces)).toEqual(Object.keys(M.racine.faces));
      expect(lireDossierConsultation(c)?.rubriques ?? []).toEqual(rubriques.filter((r) => r !== "ombres"));
    }
  });

  it("position cochée et accordée : servie avec l'étude d'ombres ; cochée sans accord : rien", () => {
    const m = lien(["ombres"], true);
    const avec = contient(servie(m, true));
    expect([...TEMOINS_POSITION, ...OMBRES].filter((x) => !avec(x))).toEqual([]);
    expect([...SURFACES, ...CAPACITE, ...JAMAIS].filter(avec)).toEqual([]);
    const sans = contient(servie(m, false));
    expect([...TEMOINS_POSITION, ...OMBRES, ...JAMAIS].filter(sans)).toEqual([]);
    expect(lireDossierConsultation(servie(lien([], true), true))).toEqual({ revision: "rev", rubriques: [], position: true });
  });

  it("la copie rangée se relit à l'identique, et garde seule de quoi relire le droit", () => {
    for (const [m, accordee] of [[lien(["surfaces", "capacite"]), false], [lien(["surfaces", "ombres"], true), true]] as const) {
      const depot = servie(m, accordee, true);
      expect(servie(JSON.parse(JSON.stringify(depot)) as Modele, accordee)).toEqual(servie(m, accordee));
      expect(lireDossierConsultation(depot)?.planche).toBe(accordee ? "pm1" : undefined);
    }
  });

  it("le relevé et l'avis du maître d'ouvrage restent ceux du dessin", () => {
    const c = servie(lien(["surfaces"]));
    expect(releverSurfaces(c)).toEqual(releverSurfaces(M));
    const creeLe = "2026-01-02T12:00:00.000Z";
    const avis = exporterAvisSurfaces(c, creeLe, { signataire: "Essai", date: "2026-01-03", decision: "valider", observation: "" })!;
    expect(verifierAvisSurfaces(c, creeLe, M, avis)).toMatchObject({ signataire: "Essai" });
  });

  it("capacité : les règles citées suivent leurs variantes ; un contrôle changé par un objet retiré n'est pas envoyé", () => {
    expect(lireUrbanisme(servie(lien(["capacite"])))?.variantes.map((v) => v.etat)).toEqual(["satisfait"]);
    // L'enveloppe est l'objet retiré lui-même.
    const e = definirEnveloppe(lien(["capacite"]), Object.values(M.racine.occurrences).find((o) => o.balise)!.id);
    if (!e.ok) throw Error(e.erreur);
    expect(enveloppeDe(servie(e.modele))).toEqual({ objet: null, controle: false, regles: [] });
  });

  it("une coordonnée écrite dans une rubrique cochée refuse la copie, jamais dans une rubrique non cochée", () => {
    const m = saisirSurface(M, "c", { genre: "citation", categorie: "SU", source: "X = 111111,11 Y = 222222,22", document: "notice", surface: 1 })!;
    const essai = (rubriques: RubriqueConsultation[]) => copieDeConsultation(figerDossierConsultation(m, { revision: "r", rubriques }), "Maison", { accordee: false });
    expect(essai(["surfaces"])).toMatchObject({ ok: false, motif: "texte-coordonnees" });
    expect(essai(["capacite"]).ok).toBe(true);
    expect(copieDeConsultation(M, "X = 111111,11 Y = 222222,22", { accordee: false })).toMatchObject({ ok: false, motif: "texte-coordonnees" });
    expect(copieDeConsultation({ racine: 3 }, "Maison", { accordee: false })).toEqual({ ok: false, motif: "illisible" });
  });

  it("un nom qui répète, écrit court, l'emplacement du dessin refuse la copie ; une mesure reste", () => {
    const avec = (nom: string, m = M) => copieDeConsultation(m, nom, { accordee: false });
    for (const nom of ["Site 2.35, 1.23", "1,23/2,35", "2.346 ; 1.234", "1.2 degrés nord, 2.3 est"]) expect(avec(nom), nom).toMatchObject({ ok: false, motif: "texte-coordonnees" });
    for (const nom of ["Dalle 5.35, 1.23", "Lot 2.35"]) expect(avec(nom).ok, nom).toBe(true);
    // Sans emplacement : un point à l'ouest ou au sud se reconnaît à son seul signe, deux niveaux ou deux mesures restent.
    const nu = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
    for (const nom of ["Site -20.12, 30.76", "-20.12/30.76", "30.760 ; -20.120", "30,76 / −20,12", "+30.76 / -20.12", "-20.12\t30.76", "30.760000001 -20.12", "(30.76)(-20.12)"]) expect(avec(nom, nu), nom).toMatchObject({ ok: false, motif: "texte-coordonnees" });
    for (const nom of ["Niveaux -3.20 / 4.50", "+12.50 / -6.40", "Coupe 12.50, 30.76", "Pente -12.50 / 30.76 m"]) expect(avec(nom, nu).ok, nom).toBe(true);
    const calque = modifierAnnotations(M, (a) => { a.balises["b-n"] = { id: "b-n", nom: "Site 2.35, 1.23", couleur: "#333333", visible: true }; return null; }).modele;
    expect(avec("Maison", calque)).toMatchObject({ ok: false, motif: "texte-coordonnees" });
  });

  it.each([
    "2.35 - 1.23", "2.35 – 1.23", "2.35 — 1.23", "2.35 _ 1.23", "2.35 · 1.23", "2.35 :: 1.23", "(2.35)(1.23)", "2.35\u200b\u00a01.23", "002.35, 01.23", "2.35e0, 1.23e0", "23.5e-1 / 123e-2",
    "٢٫٣٥ , ١٫٢٣", "２．３５，１．２３", "۲.۳۵ / ۱.۲۳", "२.३५, १.२३", "2.35\t1.23", "2‚35, 1‚23", "2·35, 1·23", "2،35 / 1،23", "2.35 / 2 / 1.23", "2.35 (1) 1.23", "2.35 (relevé du premier point) 1.23",
  ])("écriture reconnue : %s", (nom) => { expect(copieDeConsultation(M, nom, { accordee: false })).toMatchObject({ ok: false, motif: "texte-coordonnees" }); });

  it("un lieu déclaré seulement en coordonnées projetées est reconnu en degrés quand le serveur le calcule", () => {
    const nu = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
    expect(copieDeConsultation(nu, "Site 30.76, 20.12", { accordee: false }).ok).toBe(true);
    expect(copieDeConsultation(nu, "Site 30.76, 20.12", { accordee: false, connus: [[-20.1234, 30.7654]] })).toMatchObject({ ok: false, motif: "texte-coordonnees" });
  });

  it("surfaces : seuls les niveaux qui situent un local cité sont envoyés", () => {
    const n = ajouterNiveau(M, { nom: "NIVEAU-NON-CITE", altitude: 9, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    const c = servie(figerDossierConsultation(n.modele, { revision: "r", rubriques: ["surfaces"] })!);
    expect(Object.values(c.annotations?.niveaux ?? {}).map((x) => x.nom)).toEqual(["NIVEAU-TEMOIN"]);
  });

  it("les projets relevés par le serveur restent dans la copie rangée, jamais dans la copie servie", () => {
    const depot = copieDeConsultation(lien([], true), "Maison", { accordee: true, depot: true, projets: ["proj-1"] });
    if (!depot.ok) throw Error(depot.motif);
    expect(lireDossierConsultation(depot.modele)?.projets).toEqual(["proj-1"]);
    expect(JSON.stringify(servie(depot.modele, true))).not.toContain("proj-1");
    // Un relevé écrit par le navigateur ne compte pas : le serveur pose le sien.
    const forge = figerDossierConsultation(M, { revision: "r", rubriques: [], position: true, planche: "pm1", projets: ["forge"] })!;
    const range = copieDeConsultation(forge, "Maison", { accordee: true, depot: true, projets: [] });
    expect(range.ok && lireDossierConsultation(range.modele)?.projets).toEqual([]);
  });

  it("la copie montrée aux membres n'a pas non plus les ombres capturées", () => {
    const c = copieSansPosition(M);
    expect(c.ok && OMBRES.filter(contient(c.modele))).toEqual([]);
  });
});

it("WebP : les métadonnées partent, l'image reste, l'en-tête ne les annonce plus", () => {
  const bloc = (nom: string, d: number[]) => [...[...nom].map((c) => c.charCodeAt(0)), d.length, 0, 0, 0, ...d, ...(d.length % 2 ? [0] : [])];
  const riff = (...blocs: number[][]) => { const c = blocs.flat(); return Uint8Array.from([...bloc("RIFF", []).slice(0, 4), c.length + 4, 0, 0, 0, ...[..."WEBP"].map((x) => x.charCodeAt(0)), ...c]); };
  const vp8x = (drapeaux: number) => bloc("VP8X", [drapeaux, 0, 0, 0, 1, 0, 0, 1, 0, 0]), image = bloc("VP8L", [1, 2, 3]);
  expect(webpSansMetadonnees(riff(vp8x(0b00111110), bloc("ICCP", [9]), image, bloc("EXIF", [7, 7]), bloc("XMP ", [8])))).toEqual(riff(vp8x(0b00010010), image));
  expect(webpSansMetadonnees(riff(bloc("EXIF", [1])))).toBeNull();
  expect(webpSansMetadonnees(Uint8Array.of(1, 2, 3))).toBeNull();
});

describe("visite virtuelle d'un lien", () => {
  /** Deux locaux reliés par une porte, et un grand local ailleurs, sans passage. Noms fictifs. */
  function etage(nomLocal = "SALLE-TEMOIN"): Modele {
    const n = ajouterNiveau(modeleVide(), { nom: "REZ-TEMOIN", altitude: 0, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    let m = n.modele;
    for (const [nom, x, l] of [[nomLocal, 0, 4], ["BUREAU-TEMOIN", 4.2, 4]] as const) {
      const sol = ajouterRectangle(m, v3(x, 0, 0), v3(l, 0, 0), v3(0, 4, 0)).modele;
      const c = creerLocal(sol, Object.keys(sol.racine.faces).find((f) => !m.racine.faces[f])!, { numero: String(x), nom, hauteur: 3 });
      if (!c.ok) throw Error(c.erreur);
      m = c.modele;
    }
    const mur = poserMurs(m, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" });
    if (!mur.ok) throw Error("mur");
    const porte = poserBaie(mur.modele, mur.ids[0]!, { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" });
    if (!porte.ok) throw Error("porte");
    return porte.modele;
  }
  const pose = (m: Modele, rubriques: RubriqueConsultation[]) => figerDossierConsultation(m, { revision: "rev", rubriques })!;
  const NOMS = ["REZ-TEMOIN", "SALLE-TEMOIN", "BUREAU-TEMOIN"];

  it("décochée : aucune donnée de déplacement, même si le navigateur en envoie", () => {
    const m = pose(etage(), []);
    const force = { ...m, annotations: { ...m.annotations!, visiteClient: servie(pose(etage(), ["visite"]), false, true).annotations!.visiteClient! } };
    for (const depot of [true, false]) {
      const c = servie(force, false, depot), lu = contient(c);
      expect(c.annotations?.visiteClient).toBeUndefined();
      expect(NOMS.filter(lu)).toEqual([]);
    }
  });

  it("cochée : sols, passages et noms seulement ; ni locaux, ni murs, ni surfaces ; relue à l'identique", () => {
    const depot = servie(pose(etage(), ["visite"]), false, true);
    const c = servie(JSON.parse(JSON.stringify(depot)) as Modele);
    expect(c).toEqual(JSON.parse(JSON.stringify(depot)));
    expect(NOMS.filter((x) => !contient(c)(x))).toEqual([]);
    expect(Object.keys(c.annotations!.locaux ?? {})).toEqual([]);
    expect(Object.keys(c.annotations!.murs ?? {})).toEqual([]);
    expect(Object.keys(c.annotations!.visiteClient!).sort()).toEqual(["depart", "hauteurOeil", "locaux", "montees", "niveaux", "sols"]);
    expect(Object.values(c.annotations!.niveaux ?? {}).map((n) => Object.keys(n).sort())).toEqual([["altitude", "hauteur", "id", "nom"]]);
  });

  it("le serveur dérive lui-même : une donnée de visite reçue du navigateur est ignorée à la création", () => {
    const vraie = servie(pose(etage(), ["visite"]), false, true).annotations!.visiteClient!;
    const m = pose(etage(), ["visite"]);
    const forgee = { ...vraie, locaux: [{ nom: "FORGE" }, { nom: "FORGE" }] };
    expect(servie({ ...m, annotations: { ...m.annotations!, visiteClient: forgee } }, false, true).annotations!.visiteClient).toEqual(vraie);
  });

  it("un champ inconnu ne passe pas ; un nom qui situe le terrain refuse la copie ; sans local, un motif", () => {
    const depot = servie(pose(etage(), ["visite"]), false, true);
    const v = depot.annotations!.visiteClient!;
    const avec = (x: object) => copieDeConsultation({ ...depot, annotations: { ...depot.annotations!, visiteClient: { ...v, ...x } } }, "Maison", { accordee: false });
    const r = avec({ nord: "TEMOIN-NORD", locaux: v.locaux.map((l) => ({ ...l, prive: "TEMOIN-NORD" })) });
    expect(r.ok && contient(r.modele)("TEMOIN-NORD")).toBe(false);
    expect(avec({ sols: [] })).toMatchObject({ ok: false });
    expect(copieDeConsultation(pose(etage("X = 111111,11 Y = 222222,22"), ["visite"]), "Maison", { accordee: false, depot: true })).toMatchObject({ ok: false, motif: "texte-coordonnees" });
    expect(copieDeConsultation(pose(etage("X = 111111,11 Y = 222222,22"), []), "Maison", { accordee: false, depot: true }).ok).toBe(true);
    expect(copieDeConsultation(pose(modeleVide(), ["visite"]), "Maison", { accordee: false, depot: true })).toMatchObject({ ok: false, motif: "visite-indisponible" });
  });

  it("un bâtiment trop grand pour la page du client est refusé à la création, avec son motif", () => {
    let m = modeleVide();
    for (let k = 0; k < 5; k++) {
      const n = ajouterNiveau(m, { nom: `N${k}`, altitude: 3.5 * k, hauteur: 3 });
      if (!n.ok) throw Error(n.erreur);
      const sol = ajouterRectangle(n.modele, v3(0, 0, 3.5 * k), v3(150, 0, 0), v3(0, 120, 0)).modele;
      const c = creerLocal(sol, Object.keys(sol.racine.faces).find((f) => !m.racine.faces[f])!, { numero: String(k), nom: `P${k}`, hauteur: 3 });
      if (!c.ok) throw Error(c.erreur);
      m = c.modele;
    }
    for (const accordee of [false, true]) expect(copieDeConsultation(pose(m, ["visite"]), "Maison", { accordee, depot: true })).toMatchObject({ ok: false, motif: "visite-trop-grande" });
  }, 30_000);

  it("un objet du site ne laisse aucune trace dans la visite : à la racine, dans un groupe, position montrée ou non", () => {
    const nu = etage();
    const visite = (m: Modele, position: boolean) => {
      const d = figerDossierConsultation(m, { revision: "rev", rubriques: ["visite"], ...(position ? { position, planche: "p", projets: [] } : {}) })!;
      return servie(d, position, true).annotations!.visiteClient!;
    };
    const trace = ajouterRectangle(nu, v3(2, 0, 0.5), v3(0, 3, 0), v3(0, 0, 2)).modele;
    const nouveaux = (k: "faces" | "aretes") => Object.keys(trace.racine[k]).filter((i) => !nu.racine[k][i]);
    const groupe = grouper(trace, [...nouveaux("faces"), ...nouveaux("aretes")]);
    const id = groupe.occurrence!;
    const situe: Modele = { ...groupe.modele, racine: { ...groupe.modele.racine, occurrences: { ...groupe.modele.racine.occurrences, [id]: { ...groupe.modele.racine.occurrences[id]!, donnees: { terrain: { source: "x" } } } } } };
    const imbrique = grouper(situe, [id]);
    const attendue = visite(nu, false).sols;
    expect(visite(groupe.modele, false).sols, "un objet ordinaire, lui, compte").not.toEqual(attendue);
    for (const m of [situe, imbrique.modele]) for (const position of [false, true]) expect(visite(m, position).sols).toEqual(attendue);
  });

  /** L'étage, avec des points dans l'ordre donné : sur le mur, ou sur la pièce de ce nom. */
  function avecPoints(...points: readonly (Partial<SaisiePoint> & { readonly nom: string; readonly piece?: string })[]): Modele {
    let m = etage();
    for (const { piece, ...p } of points) {
      const local = Object.values(m.annotations!.locaux!).find((l) => l.nom === piece);
      const ancre: AncrePoint = local ? { genre: "local", id: local.id } : { genre: "mur", id: Object.keys(m.annotations!.murs!)[0]!, part: 0.5, hauteur: 1.5, cote: "gauche" };
      const r = creerPointVisite(m, ancre, { texte: "", lien: "", ...p });
      if (!r.ok) throw Error(r.erreur);
      m = r.modele;
    }
    return m;
  }

  it("points de visite : seuls ceux que l'auteur montre, sans identifiant ; rien des autres, à la création comme à la lecture", () => {
    const m = pose(avecPoints(
      { nom: "POINT-MONTRE", texte: "TEXTE-MONTRE", lien: "https://exemple.com/montre", montrer: true },
      { nom: "POINT-PRIVE", texte: "TEXTE-PRIVE", lien: "https://prive.example.com/x" },
      { nom: "ETAPE-MONTREE", piece: "SALLE-TEMOIN", montrer: true },
      { nom: "ETAPE-PRIVEE", piece: "BUREAU-TEMOIN" },
    ), ["visite"]);
    const depot = servie(m, false, true), c = servie(JSON.parse(JSON.stringify(depot)) as Modele);
    expect(c).toEqual(JSON.parse(JSON.stringify(depot)));
    expect(c.annotations!.pointsClient).toEqual([
      { nature: "point", nom: "POINT-MONTRE", texte: "TEXTE-MONTRE", lien: "https://exemple.com/montre", position: expect.any(Object), dimensions: expect.any(Object), local: expect.any(String), niveau: "REZ-TEMOIN" },
      { nature: "etape", nom: "ETAPE-MONTREE", texte: "", lien: "", position: expect.any(Object), dimensions: expect.any(Object), local: "SALLE-TEMOIN", niveau: "REZ-TEMOIN" },
    ]);
    for (const x of ["POINT-PRIVE", "TEXTE-PRIVE", "prive.example.com", "ETAPE-PRIVEE", "pointsVisite", ...pointsVisiteDe(m).map((p) => `"${p.id}"`)]) expect(contient(depot)(x), x).toBe(false);
    // Case décochée : aucun point, même montré, même envoyé tout fait par le navigateur.
    for (const d of [true, false]) expect(contient(servie(pose({ ...m, annotations: { ...m.annotations!, pointsClient: depot.annotations!.pointsClient! } }, []), false, d))("MONTRE"), String(d)).toBe(false);
  });

  it("points de visite : le serveur les dérive lui-même et retire celui qui dit le lieu, sans fermer le lien", () => {
    const m = pose(avecPoints({ nom: "POINT-MONTRE", montrer: true }, { nom: "POINT-SITUE", texte: "X = 111111,11 Y = 222222,22", montrer: true }), ["visite"]);
    const depot = servie(m, false, true), vrais = depot.annotations!.pointsClient!;
    expect(vrais.map((p) => p.nom)).toEqual(["POINT-MONTRE"]);
    // L'auteur l'apprend à la création ; ni la copie rangée ni la lecture sans compte ne le disent.
    const cree0 = copieDeConsultation(m, "Maison", { accordee: false, depot: true });
    expect(cree0).toMatchObject({ ok: true, pointsRetenus: ["POINT-SITUE"] });
    expect(contient(depot)("POINT-SITUE")).toBe(false);
    expect(copieDeConsultation(depot, "Maison", { accordee: false })).not.toHaveProperty("pointsRetenus");
    const mur = Object.values(m.annotations!.murs!)[0]!.occurrence;
    expect(copieDeConsultation(masquerEntites(m, [mur]).modele, "Maison", { accordee: false, depot: true })).toMatchObject({ ok: true, pointsRetenus: ["POINT-MONTRE", "POINT-SITUE"] });
    const force = (points: unknown, d: boolean) => copieDeConsultation({ ...(d ? m : depot), annotations: { ...(d ? m : depot).annotations!, pointsClient: points } }, "Maison", { accordee: false, depot: d });
    const forge = { ...vrais[0]!, nom: "FORGE", prive: "TEMOIN" };
    const cree = force([forge], true), lu = force([forge, { ...forge, nom: "SITUE", texte: "X = 111111,11 Y = 222222,22" }], false);
    expect(cree.ok && cree.modele.annotations!.pointsClient).toEqual(vrais);
    // Copie rangée avant une règle plus stricte : le point qui dit le lieu et le champ inconnu ne sortent pas.
    expect(lu.ok && lu.modele.annotations!.pointsClient).toEqual([{ ...vrais[0]!, nom: "FORGE" }]);
    for (const x of [{}, [{ ...forge, lien: "http://exemple.com" }], [{ ...forge, position: { x: 0, y: 0 } }], [{ ...forge, dimensions: { hauteur: "3" } }], Array(201).fill(forge)]) expect(force(x, false).ok).toBe(false);
  });

  it("avec les surfaces : les niveaux des deux rubriques restent", () => {
    const c = servie(pose(etage(), ["visite", "surfaces"]), false, true);
    expect(Object.values(c.annotations!.niveaux ?? {}).map((n) => n.nom)).toEqual(["REZ-TEMOIN"]);
  });

  it("date de fin : obligatoire, du jour même à 90 jours", () => {
    expect(finVisiteMax("2026-12-25")).toBe("2027-03-25");
    expect([null, "2026-12-24", "2027-03-26"].map((d) => finVisiteRecevable(d, "2026-12-25"))).toEqual([false, false, false]);
    expect(["2026-12-25", "2027-03-25"].map((d) => finVisiteRecevable(d, "2026-12-25"))).toEqual([true, true]);
  });

  it("le client marche d'un local à l'autre par la porte, jamais à travers le mur", () => {
    const w = ouvrirMarcheClient(servie(pose(etage(), ["visite"]), false, true).annotations!.visiteClient!)!;
    expect([w.nomNiveau(w.depart), w.nomLocal(w.depart)]).toEqual(["REZ-TEMOIN", "SALLE-TEMOIN"]);
    const aller = (y: number) => {
      let p: PlaceVisite = { sol: 0, point: v3(2, y, 0) };
      for (let i = 0; i < 40; i++) p = w.avancer(p, { x: 0.1, y: 0 }) ?? p;
      return w.nomLocal(p);
    };
    expect(aller(1.5)).toBe("BUREAU-TEMOIN");
    expect(aller(3)).toBe("SALLE-TEMOIN");
    expect(w.escaliers(w.depart)).toEqual([]);
  });
});
