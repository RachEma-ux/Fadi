import { type DemandeSaisie, type Id, type Modele, type PaquetExtension, type ValeursSaisie, v3 } from "@parcours/sandbox-planche-model";
import { creerConfirmationEscalierDroitHote, type EtatHote, type FacesApercuEscalier } from "./escaliers-droit-confirmation-hote";
import type { ReponseActionPanneau } from "./extensions-installees";

export const ACTION_ESCALIER_DROIT_NATIF = "poser-droit-natif";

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

export async function poserEscalierDroitDepuisCarte(o: {
  paquet: PaquetExtension; canalOfficiel: object; donnees: unknown; langue: string; lire: () => EtatHote;
  lirePreuve: () => Promise<string | null>;
  dialoguer: (d: DemandeSaisie, recapitulatif?: readonly string[], apercu?: ApercuConfirmationEscalier) => Promise<ValeursSaisie | null>;
  appliquerSiCourant: (attendu: EtatHote, suivant: Modele, occurrence: Id) => boolean;
}): Promise<ReponseActionPanneau> {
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
