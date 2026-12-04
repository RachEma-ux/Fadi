import { hauteurAFranchir, lireEscalierNatifParOccurrence, type ParametresTypologieEscalierV2, type DemandeSaisie, type Id, type Modele, type PaquetExtension, type ValeursSaisie, v3 } from "@parcours/sandbox-planche-model";
import { creerConfirmationEscalierDroitHote, type EtatHote, type FacesApercuEscalier } from "./escaliers-droit-confirmation-hote";
import type { ReponseActionPanneau } from "./extensions-installees";

export const ACTION_ESCALIER_DROIT_NATIF = "poser-droit-natif";
export const ACTION_POSER_ETUDE_ESCALIER = "poser-etude-native";
export const ACTION_LIRE_ETUDE_ESCALIER = "lire-etude-native";

// Même contrat JSON canonique que le registre système de livraison API, jamais un hash fourni par le Worker.
function canonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonique).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export async function empreinteEscaliersActifs(p: PaquetExtension): Promise<string | null> {
  try {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonique(p)));
    return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

export type ApercuConfirmationEscalier = Readonly<{ faces: FacesApercuEscalier; courant: () => boolean }>;

type ContextePose = {
  paquet: PaquetExtension; canalOfficiel: object; donnees: unknown; langue: string; lire: () => EtatHote;
  lirePreuve: () => Promise<string | null>;
  dialoguer: (d: DemandeSaisie, recapitulatif?: readonly string[], apercu?: ApercuConfirmationEscalier) => Promise<ValeursSaisie | null>;
  appliquerSiCourant: (attendu: EtatHote, suivant: Modele, occurrence: Id) => boolean;
};

export async function poserEscalierDroitDepuisCarte(o: ContextePose): Promise<ReponseActionPanneau> {
  const t = (fr: string, en: string) => o.langue === "en" ? en : fr;
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "pose_native_indisponible", detail });
  const preuveRefusee = () => refus(t("Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."));
  const horsContexte = () => refus(t("Ouvrez Escaliers sur cette Planche en édition.", "Open Stairs on this editable drawing."));
  const initial = o.lire();
  const courant = () => {
    const e = o.lire();
    return e.canalActif === o.canalOfficiel && !e.lectureSeule && e.racine &&
      e.planche === initial.planche && e.revision === initial.revision && e.modele === initial.modele;
  };
  if (!courant()) return horsContexte();
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || empreinte !== preuve) return preuveRefusee();
  if (!courant()) return horsContexte();
  const d = o.donnees as Record<string, unknown> | null;
  const w = d?.largeur, n = d?.contremarches, g = d?.giron;
  if (typeof w !== "number" || !Number.isFinite(w) || w <= 0 || w > 100 || typeof n !== "number" || !Number.isInteger(n) || n < 2 || n > 200 || typeof g !== "number" || !Number.isFinite(g) || g <= 0 || g > 10) return refus(t("Les paramètres de la carte sont invalides.", "The card parameters are invalid."));
  const niveaux = Object.values(initial.modele.annotations?.niveaux ?? {}).filter((niveau) => niveau.solFini !== undefined).sort((a,b) => a.altitude + a.solFini! - b.altitude - b.solFini!);
  if (niveaux.length < 2 || niveaux.length > 40) return refus(t("Deux à quarante niveaux finis sont nécessaires pour choisir le départ et l’arrivée.", "Two to forty finished levels are required to choose the start and arrival."));
  const choix = niveaux.map(({ id, nom }) => ({ valeur: id, libelle: nom.slice(0,60) }));
  const nombre = (id: string, libelle: string, valeur: number, min = -1e6, max = 1e6) => ({ genre:"nombre" as const, id, libelle, valeur, min, max, unite:"m" });
  const v = await o.dialoguer({ titre: t("Préparer la pose d’un droit natif", "Prepare native straight stair placement"), champs: [
    { genre:"choix", id:"depart", libelle:t("Niveau fini de départ","Start finished level"), valeur:choix[0]!.valeur, choix },
    { genre:"choix", id:"arrivee", libelle:t("Niveau fini d’arrivée","Arrival finished level"), valeur:choix[1]!.valeur, choix },
    nombre("piedX","X (départ / start)",0), nombre("piedY","Y (départ / start)",0),
    nombre("arriveeX","X (arrivée / arrival)",(n-1)*g), nombre("arriveeY","Y (arrivée / arrival)",0),
    nombre("paillasse",t("Paillasse","Waist slab"),0.18,0.01,10),
  ] });
  if (v === null) return { ok: true, resultat: { annule:true } };
  if (!courant()) return horsContexte();
  if (await o.lirePreuve() !== empreinte) return preuveRefusee();
  if (!courant()) return horsContexte();
  const lireNombre = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : NaN;
  const pose = creerConfirmationEscalierDroitHote(o);
  const p = pose.preparer({
    pied:v3(lireNombre(v.piedX),lireNombre(v.piedY),0), arrivee:v3(lireNombre(v.arriveeX),lireNombre(v.arriveeY),0),
    parametres:{ depart:String(v.depart ?? ""), arrivee:String(v.arrivee ?? ""), largeur:w, contremarches:n, paillasse:lireNombre(v.paillasse) },
  });
  if (!p) return refus(t("Pose refusée : vérifiez les niveaux, la volée et la paillasse.", "Placement declined: check the levels, flight and waist slab."));
  const fmt = new Intl.NumberFormat(o.langue === "en" ? "en" : "fr", { minimumFractionDigits: 3, maximumFractionDigits: 4 });
  const mesure = (fr: string, en: string, m: number) => `${t(fr, en)} : ${fmt.format(m)} m`;
  const hauteurSimulee = d?.hauteur;
  const recapitulatif = [
    `${t("Départ", "Start")}: ${p.depart}`,
    `${t("Arrivée", "Arrival")}: ${p.arrivee}`,
    mesure("Hauteur à franchir (niveaux finis)", "Rise (finished levels)", p.hauteur),
    ...(typeof hauteurSimulee === "number" && Number.isFinite(hauteurSimulee) && hauteurSimulee > 0 && hauteurSimulee <= 100
      ? [mesure("Hauteur simulée dans la carte", "Rise simulated in the card", hauteurSimulee)] : []),
    mesure("Longueur de volée", "Flight run", p.longueur),
    mesure("Hauteur de contremarche", "Riser height", p.contremarche),
    mesure("Giron", "Going", p.giron),
    mesure("Largeur", "Width", p.largeur),
    mesure("2h + g", "2h + g", 2 * p.contremarche + p.giron),
  ];
  try {
    const accord = await o.dialoguer({
      titre: t("Confirmer la pose d’un droit natif", "Confirm native straight stair placement"),
      champs: [{ genre:"case", id:"confirme", libelle:t("Créer un nouvel objet natif (sans percer de trémie)", "Create a new native object (without cutting an opening)"), valeur:false }],
    }, recapitulatif, { faces: p.faces, courant });
    if (accord === null) return { ok: true, resultat: { annule:true } };
    if (accord.confirme !== true) return refus(t("Cochez la confirmation de création dans la Planche.", "Confirm creation in Planche."));
    if (!courant()) return horsContexte();
    if (await o.lirePreuve() !== empreinte) return preuveRefusee();
    if (!courant() || !pose.confirmer(p.confirmation).ok) return horsContexte();
    return { ok: true, resultat: { annule:false } };
  } finally {
    pose.annuler();
  }
}


/** Réservé à l’action nommée de la carte officielle, sans droit générique dans le SDK. */
export async function poserEtudeEscalierDepuisCarte(o: ContextePose): Promise<ReponseActionPanneau> {
  const t = (fr: string, en: string) => o.langue === "en" ? en : fr;
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "pose_native_indisponible", detail });
  const paquet = () => refus(t("Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."));
  const contexte = () => refus(t("Ouvrez Escaliers sur cette Planche en édition.", "Open Stairs on this editable drawing."));
  const departAction = o.lire();
  const courant = () => {
    const e = o.lire();
    return e.planche === departAction.planche && e.revision === departAction.revision && e.modele === departAction.modele
      && e.canalActif === o.canalOfficiel && e.racine && !e.lectureSeule;
  };
  if (!courant()) return contexte();
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || preuve !== empreinte) return paquet();
  if (!courant()) return contexte();
  const d = o.donnees as { type?: unknown } | null;
  const type = d?.type;
  if (type !== "courbe" && type !== "helicoidal" && type !== "divergent") return refus(t("Typologie d’étude inconnue.", "Unknown study type."));

  const niveaux = Object.values(departAction.modele.annotations?.niveaux ?? {}).filter(v => Number.isFinite(v.altitude + (v.solFini ?? NaN)))
    .sort((a,b) => a.altitude + a.solFini! - b.altitude - b.solFini!);
  if (niveaux.length < 2 || niveaux.length > 40) return refus(t("Deux à quarante niveaux finis sont nécessaires.", "Two to forty finished levels are required."));
  const niveauxChoix = niveaux.map(n => ({ valeur: n.id, libelle: n.nom.slice(0,60) }));
  const nombre = (id: string, libelle: string, valeur: number, min: number, max: number, unite = "m") =>
    ({ genre: "nombre" as const, id, libelle, valeur, min, max, unite });
  const choix = (id: string, libelle: string, options: readonly (readonly [string, string])[]) =>
    ({ genre: "choix" as const, id, libelle, valeur: options[0]![0], choix: options.map(([valeur, libelle]) => ({ valeur, libelle })) });
  const typeNom = type === "courbe" ? t("courbe", "curved") : type === "helicoidal" ? t("hélicoïdal", "helical") : t("à double volée divergente", "bifurcating");
  const v = await o.dialoguer({ titre: t(`Confirmer l’étude : escalier ${typeNom}`, `Confirm study: ${typeNom} stair`), champs: [
    { genre:"choix", id:"depart", libelle:t("Niveau fini de départ","Start finished level"), valeur:niveauxChoix[0]!.valeur, choix:niveauxChoix },
    { genre:"choix", id:"arrivee", libelle:t("Niveau fini d’arrivée","Arrival finished level"), valeur:niveauxChoix[1]!.valeur, choix:niveauxChoix },
    nombre("piedX", t("X du départ", "Start X"), 0, -1e6, 1e6),
    nombre("piedY", t("Y du départ", "Start Y"), 0, -1e6, 1e6),
    nombre("orientation", t("Orientation", "Orientation"), 0, -360, 360, "°"),
    nombre("contremarches", t("Contremarches", "Risers"), type === "helicoidal" ? 24 : 16, 3, 150, ""),
    nombre("giron", t("Giron sur l’axe médian", "Going at centreline"), type === "helicoidal" ? 0.32 : 0.30, 0.01, 10),
    nombre("largeur", t("Largeur", "Width"), 1, 0.01, 100),
    nombre("epaisseur", t("Épaisseur de marche (géométrie d’étude)", "Tread thickness (study geometry)"), 0.10, 0.001, 1),
    choix("materiau", t("Matériau déclaré", "Declared material"), [
      ["bois",t("Bois","Timber")],["beton",t("Béton","Concrete")],["acier",t("Acier","Steel")],["mixte",t("Mixte","Mixed")],["autre",t("Autre","Other")],
    ]),
    choix("contexte", t("Contexte déclaré", "Declared context"), [["interieur",t("Intérieur","Interior")],["exterieur",t("Extérieur","Exterior")]]),
    ...(type === "divergent" ? [
      nombre("palierRang",t("Contremarches jusqu’au palier", "Risers up to the landing"), 8, 2, 148, ""),
      nombre("palierProfondeur",t("Profondeur du palier", "Landing depth"), 1.2, 0.01, 100),
    ] : [
      nombre("rayon",t("Rayon intérieur", "Inner radius"), type === "helicoidal" ? 0.35 : 1.5, 0.01, 100),
      choix("sens",t("Sens de montée","Direction of ascent"), [["gauche",t("Gauche","Left")],["droite",t("Droite","Right")]]),
      ...(type === "helicoidal" ? [nombre("degagement",t("Dégagement demandé entre tours", "Requested clearance between turns"), 2, 0.01, 20)] : []),
    ]),
    { genre:"case", id:"confirme", libelle:t("Créer une étude sans support ni garde-corps validés, sans trémie ni IFC", "Create a study without certified supports or guards, opening or IFC"), valeur:false },
  ] });
  if (v === null) return { ok: true, resultat: { annule: true } };
  if (v.confirme !== true) return refus(t("Confirmez la création de l’étude dans la Planche.", "Confirm creation of the study in Planche."));
  if (!courant()) return contexte();
  if (await o.lirePreuve() !== empreinte) return paquet();
  if (!courant()) return contexte();
  const lireNombre = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : NaN;
  const depart = String(v.depart ?? ""), arrivee = String(v.arrivee ?? "");
  const hauteurM = hauteurAFranchir(departAction.modele, depart, arrivee);
  if (hauteurM === null || !(hauteurM > 0)) return refus(t("Vérifiez l’ordre des niveaux finis.", "Check the order of the finished levels."));
  const materiau = v.materiau, environnement = v.contexte, sens = v.sens;
  if (materiau !== "bois" && materiau !== "beton" && materiau !== "acier" && materiau !== "mixte" && materiau !== "autre")
    return refus(t("Matériau déclaré invalide.", "Invalid declared material."));
  if (environnement !== "interieur" && environnement !== "exterieur") return refus(t("Contexte déclaré invalide.", "Invalid declared context."));
  if (type !== "divergent" && sens !== "gauche" && sens !== "droite") return refus(t("Sens de montée invalide.", "Invalid direction of ascent."));
  const commun = { hauteurM, contremarches:lireNombre(v.contremarches), largeurM:lireNombre(v.largeur), gironM:lireNombre(v.giron),
    epaisseurM:lireNombre(v.epaisseur), materiau, contexte:environnement } as const;
  const radial = { rayonInterieurM:lireNombre(v.rayon), sens: sens === "droite" ? "droite" as const : "gauche" as const };
  const parametres: ParametresTypologieEscalierV2 = type === "divergent"
    ? { ...commun, type, contremarchesAvantPalier:lireNombre(v.palierRang), profondeurPalierM:lireNombre(v.palierProfondeur) }
    : type === "helicoidal" ? { ...commun, ...radial, type, degagementEntreToursM:lireNombre(v.degagement) } : { ...commun, ...radial, type };
  const confirmation = creerConfirmationEscalierDroitHote(o);
  const p = confirmation.preparerEtudeV2({ parametres, pose: { depart, arrivee, xM:lireNombre(v.piedX), yM:lireNombre(v.piedY),
    angleRad:lireNombre(v.orientation) * Math.PI / 180 } });
  if (!p || !confirmation.confirmer(p.confirmation).ok) return refus(t("Étude refusée : vérifiez les niveaux, le giron, le rayon ou le palier.",
    "Study declined: check the levels, going, radius or landing."));
  return { ok:true, resultat:{ annule:false } };
}

/** Lecture seule de la sélection courante, pas de paramètre occurrence dans la demande de la carte. */
export async function lireEtudeEscalierDepuisCarte(o: {
  paquet: PaquetExtension; langue: string; lire: () => EtatHote; lirePreuve: () => Promise<string | null>;
  selection: () => readonly Id[]; panneauActif: () => boolean;
}): Promise<ReponseActionPanneau> {
  const t = (fr: string, en: string) => o.langue === "en" ? en : fr;
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "etude_native_indisponible", detail });
  const initial = o.lire();
  const s = o.selection();
  if (s.length !== 1 || !initial.racine || !o.panneauActif()) return refus(t("Sélectionnez une étude d’escalier à la racine.", "Select one stair study at the root."));
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || preuve !== empreinte) return refus(t("Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."));
  const apres = o.lire(), ids = o.selection();
  if (!o.panneauActif() || !apres.racine || apres.planche !== initial.planche || apres.modele !== initial.modele
    || apres.revision !== initial.revision || ids.length !== 1 || ids[0] !== s[0])
    return refus(t("La sélection ou la Planche a changé. Réessayez.", "The selection or drawing changed. Try again."));
  const r = lireEscalierNatifParOccurrence(apres.modele, s[0]!);
  if (r?.genre !== "v2-etude") return refus(t("La sélection n’est pas une étude d’escalier native.", "The selection is not a native stair study."));
  const p = r.objet.parametres;
  return { ok:true, resultat: { type:p.type, hauteurM:p.hauteurM, contremarches:p.contremarches, gironM:p.gironM, largeurM:p.largeurM,
    materiau:p.materiau, contexte:p.contexte, geometrie:r.geometrie, supports:r.supports, tremie:r.tremie } };
}
