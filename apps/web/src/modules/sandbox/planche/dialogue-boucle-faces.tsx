import { boucleFaces, contexteDuChemin, appliquer, positionsFace, type Id, type Modele, type Vec3 } from "@parcours/sandbox-planche-model";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "../messages";

interface Props {
  readonly modele: Modele;
  readonly chemin: readonly Id[];
  readonly face: Id;
  readonly arete?: Id;
  readonly apercu: (contours: readonly (readonly Vec3[])[]) => void;
  readonly selectionner: (ids: readonly Id[]) => void;
  readonly fermer: () => void;
}

export function DialogueBoucleFaces({ modele, chemin, face, arete, apercu, selectionner, fermer }: Props) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const [choix, setChoix] = useState<Id | undefined>(arete);
  const premier = useMemo(() => boucleFaces(modele, face, { chemin }), [modele, face, chemin]);
  const resultat = useMemo(() => choix ? boucleFaces(modele, face, { chemin, arete: choix }) : premier, [modele, face, chemin, choix, premier]);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => { if (d?.open) d.close(); };
  }, []);
  useEffect(() => {
    const c = resultat.ok ? contexteDuChemin(modele, chemin) : null;
    const contours = c && resultat.ok ? resultat.faces.flatMap(id => {
      const f = c.contexte.faces[id];
      return f ? [positionsFace(c.contexte, f).exterieur.map(p => c.M ? appliquer(c.M,p) : p)] : [];
    }) : [];
    apercu(contours);
    return () => apercu([]);
  }, [resultat, modele, chemin, apercu]);
  return <dialog ref={dialog} className="planche-recherche planche-dialogue" data-planche-boucle-faces
    aria-label={t("planche.boucle-faces.titre")} onCancel={e => { e.preventDefault(); fermer(); }}
    onKeyDown={e => e.stopPropagation()}>
    <h3>{t("planche.boucle-faces.titre")}</h3>
    {!premier.ok && premier.motif === "ambigue" && <div className="planche-debit-barre">
      {premier.aretes.map((a, i) => <button key={a} type="button" aria-pressed={choix === a} data-planche-boucle-arete={i+1}
        onClick={() => setChoix(a)}>{t("planche.boucle-faces.choix", { numero: String(i+1) })}</button>)}
    </div>}
    <p role="status" data-planche-boucle-resultat={resultat.ok ? resultat.faces.length : resultat.motif}>
      {resultat.ok ? t("planche.boucle-faces.compte", { nombre: String(resultat.faces.length) }) : t(`planche.boucle-faces.motif.${resultat.motif}`)}
    </p>
    <div className="planche-debit-barre">
      <button type="button" disabled={!resultat.ok} data-planche-boucle-valider onClick={() => resultat.ok && selectionner(resultat.faces)}>
        {t("planche.boucle-faces.valider")}
      </button>
      <button type="button" data-planche-boucle-annuler onClick={fermer}>{t("planche.boucle-faces.annuler")}</button>
    </div>
  </dialog>;
}
