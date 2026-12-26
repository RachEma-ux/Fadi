/**
 * Références à réparer (O72) : quand l'objet suivi par une cote disparaît, la fiche propose les points du même niveau proches
 * du dernier point connu. Rien n'est coché d'avance ; le choix est marqué dans le plan ; avant l'envoi, le modèle est relu et
 * un objet déplacé ou supprimé entre-temps est dit, jamais rattaché à son ancienne place.
 */
import { useEffect, useId, useMemo, useState } from "react";
import { extremitesCotation, pointCaracteristique, propositionsReparation, referenceExtremite, type Classe, type Commande, type ModeleAtelier, type OccurrenceQuelconque, type Point2, type PropositionReference, type Reference } from "@parcours/atelier-model";
import { Icon, type IconName } from "../../../../components/Icon";
import { etatUi } from "../etat-ui";
import { essayer, nomObjet, type Morceau } from "./modification/modele";
import { Alerte, Texte, type Envoyer } from "./modification/ModifierObjet";

const VISIBLES = 3;
const ICONES: Partial<Record<Classe, IconName>> = {
  mur: "studio-wall", porte: "studio-opening", fenetre: "studio-opening", ouverture: "studio-opening", "mur-rideau": "studio-snap-grid",
  dalle: "studio-flatten", toiture: "home", escalier: "stairs", poteau: "studio-solid-prism", poutre: "studio-structure", trame: "studio-snap-grid",
  piece: "studio-project-frame", espace: "studio-project-frame", zone: "studio-project-frame", esquisse: "studio-line", "bloc-occurrence": "studio-component",
  "segment-reseau": "studio-polyline", echelle: "studio-ladder",
};
const NOMS: Record<string, string> = {
  "arete-debut": "Extrémité de début", "arete-fin": "Extrémité de fin", axe: "Milieu de l'axe", "face-gauche": "Milieu de la face gauche", "face-droite": "Milieu de la face droite",
  centre: "Centre", contour: "Centre du contour", depart: "Point de départ", arrivee: "Point d'arrivée",
};
export function nomPoint(caracteristique: string): string {
  const i = /^(contour|sommet|segment)\[(\d+)\]$/.exec(caracteristique);
  return i ? `${i[1] === "segment" ? "Milieu du segment" : "Sommet"} ${Number(i[2]) + 1}` : NOMS[caracteristique] ?? "Autre point";
}
const metres = (v: number) => `${v.toFixed(2).replace(".", ",")} m`;
const cle = (p: { objetId: string; caracteristique: string }) => `${p.objetId} ${p.caracteristique}`;

/** Extrémité et dernier point d'une référence de cote ; `null` pour une référence qui n'est pas une extrémité de cote. */
export function extremiteDe(etat: ModeleAtelier, r: Reference): { bout: "a" | "b"; point: Point2 } | null {
  const bout = (["a", "b"] as const).find((b) => r.id === referenceExtremite(r.proprietaireId, b)), e = bout && extremitesCotation(etat, r.proprietaireId);
  return bout && e ? { bout, point: e[bout] } : null;
}
export function longueurCote(etat: ModeleAtelier, id: string): number | null {
  const e = extremitesCotation(etat, id);
  return e && Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
}

export interface Choix { objetId: string; caracteristique: string; x: number; y: number; nom: Morceau }
/** Ce qui est arrivé à l'objet choisi depuis le clic ; `null` s'il est toujours là, au même point. */
export function changement(etat: ModeleAtelier, choix: Choix): "supprime" | "deplace" | null {
  if (!etat.objets[choix.objetId]) return "supprime";
  const p = pointCaracteristique(etat, choix.objetId, choix.caracteristique);
  return !p || Math.hypot(p.x - choix.x, p.y - choix.y) > 1e-6 ? "deplace" : null;
}

function Extremite({ o, r, etat, desactive, onCommandes, onRelireModele }: { o: OccurrenceQuelconque; r: Reference; etat: ModeleAtelier; desactive: boolean; onCommandes: Envoyer; onRelireModele?: () => Promise<ModeleAtelier> }) {
  const groupe = useId();
  const [choix, setChoix] = useState<Choix | null>(null);
  const [perdu, setPerdu] = useState<{ nom: Morceau; quoi: "supprime" | "deplace" } | null>(null);
  const [toutes, setToutes] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const extremite = extremiteDe(etat, r);
  const propositions = useMemo<PropositionReference[]>(() => { const e = extremiteDe(etat, r); return e ? propositionsReparation(etat, r, e.point, o.niveauId) : []; }, [etat, r, o.niveauId]);
  const oublier = (c: Choix, quoi: "supprime" | "deplace") => { setChoix(null); setPerdu({ nom: c.nom, quoi }); };
  useEffect(() => { const quoi = choix && changement(etat, choix); if (choix && quoi) oublier(choix, quoi); }, [etat, choix]);
  // Le choix reste marqué dans le plan, aussi au téléphone où la fiche et le plan ne se voient pas ensemble.
  useEffect(() => {
    if (!choix) return;
    etatUi.set({ marque: { cle: r.id, objetId: choix.objetId, x: choix.x, y: choix.y } });
    return () => { if (etatUi.get().marque?.cle === r.id) etatUi.set({ marque: null }); };
  }, [choix, r.id]);

  const commande: Commande | null = choix && { type: "reference.reparer", params: { referenceId: r.id, objetId: choix.objetId, caracteristique: choix.caracteristique } };
  const essai = useMemo(() => (choix ? essayer(etat, o.id, [{ type: "reference.reparer", params: { referenceId: r.id, objetId: choix.objetId, caracteristique: choix.caracteristique } }]) : null), [choix, etat, o.id, r.id]);
  const avant = longueurCote(etat, o.id), apres = essai?.etat ? longueurCote(essai.etat, o.id) : null;
  const envoyer = async (rattacher: boolean) => {
    if (desactive || envoi || (rattacher && (!choix || !commande || essai?.refus))) return;
    setEnvoi(true);
    try {
      const relu = onRelireModele ? await onRelireModele() : etat;
      // Déjà réparée, libérée ou emportée par un autre membre : la fiche se met à jour, rien n'est envoyé.
      if (relu.references[r.id]?.etat !== "a-reparer") return;
      const quoi = rattacher && changement(relu, choix!);
      if (quoi) { oublier(choix!, quoi); return; }
      if (rattacher) await onCommandes([commande!], "Rattacher la cote", [o.id, choix!.objetId]);
      else await onCommandes([{ type: "reference.reparer", params: { referenceId: r.id, detacher: true } }], "Laisser libre une extrémité de la cote", [o.id]);
    } finally { setEnvoi(false); }
  };

  const titre = !extremite ? "Un rattachement ne suit plus d'objet" : extremite.bout === "a" ? "Le début de la cote ne suit plus d'objet" : "La fin de la cote ne suit plus d'objet";
  const visibles = toutes ? propositions : propositions.filter((p, i) => i < VISIBLES || (choix && cle(p) === cle(choix)));
  const reste = propositions.length - visibles.length;
  return (
    <div className="modifier-objet" data-reference={r.id} data-extremite={extremite?.bout}>
      <div className="modif-alerte est-reference">
        <p className="modif-alerte-titre"><Icon name="alerte" size={18} /><span id={groupe}>{titre}</span></p>
        <p>{r.objetId && etat.objets[r.objetId] ? "Le point suivi a changé sur son objet." : "L'objet suivi n'existe plus."} {extremite && <span>La cote garde sa dernière position.</span>}</p>
        {perdu && <Alerte attribut="proposition" titre={perdu.quoi === "supprime" ? "L'objet choisi a été supprimé" : "L'objet choisi a changé de place"}><p><strong><Texte m={perdu.nom} /></strong></p><p>Rien n'a été rattaché. Les propositions sont à jour.</p></Alerte>}
        {propositions.length > 0 && <>
          <p className="modif-sous-titre">Objets proches de ce point</p>
          <div role="radiogroup" aria-labelledby={groupe}>
            {visibles.map((p) => {
              const objet = etat.objets[p.objetId]!, coche = !!choix && cle(choix) === cle(p);
              return (
                <label key={cle(p)} className={`modif-proposition${coche ? " est-choisie" : ""}`} data-proposition={p.objetId} data-point-propose={p.caracteristique}>
                  <input type="radio" name={groupe} checked={coche} disabled={desactive || envoi} onChange={() => { const q = pointCaracteristique(etat, p.objetId, p.caracteristique); if (q) { setPerdu(null); setChoix({ objetId: p.objetId, caracteristique: p.caracteristique, x: q.x, y: q.y, nom: nomObjet(objet) }); } }} />
                  <Icon name={ICONES[objet.classe] ?? "cube"} size={18} />
                  <span><Texte m={nomObjet(objet)} /><small className="modif-aide"><span>{nomPoint(p.caracteristique)}</span><span> · </span><span>{p.distance < 0.005 ? "au même point" : `à ${metres(p.distance)}`}</span></small></span>
                </label>
              );
            })}
          </div>
          {(reste > 0 || toutes) && propositions.length > VISIBLES && <button type="button" className="modif-large" data-voir-autres aria-expanded={toutes} onClick={() => setToutes(!toutes)}>{toutes ? "Voir moins" : reste === 1 ? "Voir l'autre" : `Voir les ${reste} autres`}</button>}
        </>}
        {propositions.length === 0 && extremite && <p>Aucun objet de ce niveau à moins de 1 m de ce point. Un objet dessiné ici sera proposé.</p>}
        {essai?.refus && <p className="modif-refus"><Icon name="alerte" size={15} /><span>{essai.refus}</span></p>}
        {apres !== null && avant !== null && <p className="modif-effet" role="status" data-effet>{Math.abs(apres - avant) < 0.005 ? `La cote reste à ${metres(avant)}.` : `La cote passe de ${metres(avant)} à ${metres(apres)}.`}</p>}
        <div className="modif-boutons">
          <button type="button" data-laisser-libre disabled={desactive || envoi} onClick={() => void envoyer(false)}>Laisser libre</button>
          {propositions.length > 0 && <button type="button" className="est-principal" data-rattacher-reference disabled={!choix || !!essai?.refus || desactive || envoi} onClick={() => void envoyer(true)}><Icon name="attach" size={16} />Rattacher</button>}
        </div>
      </div>
    </div>
  );
}

export function ReparerReferences({ o, etat, desactive, onCommandes, onRelireModele }: { o: OccurrenceQuelconque; etat: ModeleAtelier; desactive: boolean; onCommandes: Envoyer; onRelireModele?: () => Promise<ModeleAtelier> }) {
  const references = Object.values(etat.references).filter((r) => r.proprietaireId === o.id && r.etat === "a-reparer").sort((u, v) => (u.id < v.id ? -1 : 1));
  if (!references.length) return null;
  return <section aria-label="Références à réparer" data-references-a-reparer={references.length}>{references.map((r) => <Extremite key={r.id} o={o} r={r} etat={etat} desactive={desactive} onCommandes={onCommandes} onRelireModele={onRelireModele} />)}</section>;
}
