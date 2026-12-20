/** Prototype Planche interne : aucun RPC, aucun export SDK, aucune connexion à un Worker. */
import { appliquer, matriceMonde, peindreOccurrences, contexte, positionsFace, empreinteEscalier, hauteurAFranchir, poserEscalier, poserObjetEscalierV2, modifierObjetEscalierV2, poserEscalierV2AvecGardeEtude, type ChoixGardeEtudeEscalierV2, estParametresObjetEscalierV2, type ImplantationEscalierV2, type ParametresTypologieEscalierV2, type Id, type Modele, type ParametresEscalier, type Vec3 } from "@parcours/sandbox-planche-model";

declare const marqueConfirmation: unique symbol;
type Confirmation = Readonly<{ [marqueConfirmation]: true }>;
export type EtatHote = Readonly<{
  planche: object;           // Identité de l'instance réelle, pas un id fourni dans une action.
  revision: number;          // Epoch monotone de l'hôte (pas le compteur Undo réutilisable).
  canalActif: object | null; // Référence interne de la carte active, jamais un nom ni un outil enregistré.
  modele: Modele;
  lectureSeule: boolean;
  racine: boolean;
}>;
/** Jeton propre à la Planche ouverte. Une nouvelle copie de l’index (autosauvegarde, horodatage) ne change pas de dessin. */
export function creerIdentitePlancheEscaliers(): (id: string) => object {
  let courante: { id: string } | undefined;
  return (id) => {
    if (courante?.id !== id) courante = { id };
    return courante;
  };
}

type Saisie = Readonly<{ pied: Vec3; arrivee: Vec3; parametres: ParametresEscalier; matiere?:Id }>;
export type FacesApercuEscalier = readonly Readonly<{ exterieur: readonly Vec3[]; trous: readonly (readonly Vec3[])[] }>[];
type SaisieV2 = Readonly<{ pose: ImplantationEscalierV2; parametres: ParametresTypologieEscalierV2; matiere?: Id; gardeEtude?: ChoixGardeEtudeEscalierV2; natif?: true; sourceCourbe?: Id; edition?: { id: Id; signature: string } }>;
type Proposition = Readonly<{
  confirmation: Confirmation; // Reste dans la fermeture du dialogue natif, jamais dans postMessage.
  hauteur: number;
  longueur: number;
  contremarche: number;
  giron: number;
  largeur: number;
  faces: FacesApercuEscalier;
  empreinte: readonly Vec3[]; // Mètres, utile au seul aperçu natif existant.
  depart: string;
  arrivee: string;
}>;
type Issue = Readonly<{ ok: true; id: Id }> | Readonly<{ ok: false; motif: "confirmation_absente" | "contexte_change" }>;

export function creerConfirmationEscalierDroitHote(o: {
  canalOfficiel: object; // Référence créée par le code hôte officiel, jamais déduite de fiche.id.
  lire: () => EtatHote;
  appliquerSiCourant: (attendu: EtatHote, suivant: Modele, occurrence: Id) => boolean;
}) {
  let ouverte: { jeton: Confirmation; etat: EtatHote; modele: Modele; id: Id; occurrence: Id } | null = null;
  const autorise = (e: EtatHote): boolean => e.canalActif === o.canalOfficiel && e.racine && !e.lectureSeule;
  const atomique = (a: EtatHote, b: EtatHote): boolean => a.planche === b.planche && a.revision === b.revision && a.modele === b.modele && a.canalActif === b.canalActif;
  const borne = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e6;
  return {
    preparer(s: Saisie): Proposition | null {
      ouverte = null;
      const etat = o.lire();
      if (!autorise(etat)) return null;
      if (![s.pied.x, s.pied.y, s.pied.z, s.arrivee.x, s.arrivee.y, s.arrivee.z].every(borne)) return null;
      const longueur = Math.hypot(s.arrivee.x - s.pied.x, s.arrivee.y - s.pied.y);
      if (longueur <= 1e-3) return null;
      const p = s.parametres;
      const ds = etat.modele.annotations?.niveaux?.[p.depart];
      const as = etat.modele.annotations?.niveaux?.[p.arrivee];
      const H = hauteurAFranchir(etat.modele, p.depart, p.arrivee);
      if (!ds || !as || ds.solFini === undefined || as.solFini === undefined || H === null || H <= 0 || !borne(H)) return null;
      if (![ds.altitude + ds.solFini, as.altitude + as.solFini].every(borne)) return null;
      if (!borne(p.largeur) || p.largeur <= 0 || !borne(p.paillasse) || p.paillasse <= 0 ||
          !Number.isInteger(p.contremarches) || p.contremarches < 2 || p.contremarches > 200) return null;
      const saisie = { pied: { ...s.pied }, arrivee: { ...s.arrivee }, parametres: { ...p, ...(p.contexteV2 ? { contexteV2: { ...p.contexteV2 } } : {}) } };
      const empreinte = empreinteEscalier({ a: saisie.pied, b: saisie.arrivee, largeur: p.largeur }, ds.altitude + ds.solFini);
      if (!empreinte.every(({x,y,z}) => [x,y,z].every(borne))) return null;
      const r = poserEscalier(etat.modele, saisie.pied, saisie.arrivee, saisie.parametres);
      if (!r.ok) return null;
      const escalier = r.modele.annotations?.escaliers?.[r.id];
      if (!escalier) return null;
      const occurrence = r.modele.racine.occurrences[escalier.occurrence];
      if (!occurrence) return null;
      const c = contexte(r.modele, occurrence.id);
      const enMonde = (points: readonly Vec3[]) => points.map((pt) => appliquer(occurrence.transformation, pt));
      const faces = Object.values(c.faces).map((face) => {
        const { exterieur, trous } = positionsFace(c, face);
        return { exterieur: enMonde(exterieur), trous: trous.map(enMonde) };
      });
      const jeton = Object.freeze({}) as Confirmation;
      if(s.matiere&&!Object.hasOwn(etat.modele.annotations?.materiaux??{},s.matiere))return null;
      const modele=s.matiere?peindreOccurrences(r.modele,[escalier.occurrence],s.matiere).modele:r.modele;
      ouverte = { jeton, etat, modele, id: r.id, occurrence: escalier.occurrence };
      return { confirmation: jeton, hauteur: H, longueur, contremarche: H / p.contremarches,
        giron: longueur / (p.contremarches - 1), largeur: p.largeur, faces, empreinte, depart: ds.nom, arrivee: as.nom };
    },
    /** Même canal d'accord hôte, pas une capacité exposée au Worker. */
    preparerEtudeV2(s: SaisieV2): Readonly<{ confirmation: Confirmation; depart: string; arrivee: string; hauteur: number; faces:FacesApercuEscalier }> | null {
      ouverte = null;
      const etat = o.lire();
      if (!autorise(etat) || !estParametresObjetEscalierV2(s.parametres)) return null;
      const p = s.pose;
      if (![p.xM, p.yM, p.angleRad].every(borne)) return null;
      const ds = etat.modele.annotations?.niveaux?.[p.depart], as = etat.modele.annotations?.niveaux?.[p.arrivee];
      const H = hauteurAFranchir(etat.modele, p.depart, p.arrivee);
      if (!ds || !as || H === null || H <= 0 || !borne(H) || Math.abs(H - s.parametres.hauteurM) > 1e-6) return null;
      const r = s.edition ? modifierObjetEscalierV2(etat.modele, s.edition.id, s.parametres, s.edition.signature)
        : s.gardeEtude
        ? poserEscalierV2AvecGardeEtude(etat.modele, s.parametres, p, s.gardeEtude)
        : poserObjetEscalierV2(etat.modele, s.parametres, p, s.natif ? 2 : 1, s.sourceCourbe);
      if (!r.ok) return null;
      const jeton = Object.freeze({}) as Confirmation;
      if(s.matiere&&!Object.hasOwn(etat.modele.annotations?.materiaux??{},s.matiere))return null;
      const modele=s.matiere?peindreOccurrences(r.modele,[r.occurrence],s.matiere).modele:r.modele;
      ouverte = { jeton, etat, modele, id: r.id, occurrence: r.occurrence };
      const faces: {exterieur:Vec3[];trous:Vec3[][]}[]=[];
      for(const enfant of Object.values(contexte(modele,r.occurrence).occurrences)){
        const mat=matriceMonde(modele,enfant.id);
        if(!mat)continue;
        const ctx=contexte(modele,enfant.id);
        for(const f of Object.values(ctx.faces)){
          const pos=positionsFace(ctx,f);
          const monde=(points:readonly Vec3[])=>points.map(p=>appliquer(mat,p));
          faces.push({exterieur:monde(pos.exterieur),trous:pos.trous.map(monde)});
        }
      }
      return { confirmation: jeton, hauteur: H, depart: ds.nom, arrivee: as.nom,faces };
    },
    annuler(): void { ouverte = null; },
    confirmer(jeton: Confirmation): Issue {
      if (!ouverte || ouverte.jeton !== jeton) return { ok: false, motif: "confirmation_absente" };
      const { etat, modele, id, occurrence } = ouverte;
      ouverte = null; // Un usage réel au plus, y compris en cas de refus.
      const courant = o.lire();
      if (!autorise(courant) || !atomique(etat, courant)) return { ok: false, motif: "contexte_change" };
      if (!o.appliquerSiCourant(etat, modele, occurrence)) return { ok: false, motif: "contexte_change" };
      return { ok: true, id };
    },
  };
}
