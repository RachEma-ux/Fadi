/**
 * (F12, lot 7b, maquette f12-lot7d) « Décliner un coloris » d'une matière texturée (bibliothèque, image déposée ou
 * paramétrique) : teinte, saturation et luminosité, par curseurs ou champs, aperçu en direct (vignette « après » et faces
 * sélectionnées dans la vue) ; « Créer le coloris » écrit une nouvelle matière qui partage l'image (même empreinte, aucun
 * poids en plus), en un pas. Les curseurs partent du neutre, qui ne change rien : aucune valeur n'est proposée.
 */

import { ChampNombre } from "./champ-nombre";
import { useEffect, useState } from "react";
import {
  BORNES_COLORIS,
  REGLAGES_COLORIS,
  colorisNeutre,
  nomMatierePris,
  filtreCssColoris,
  type Coloris,
  type Materiau,
  type Modele,
  type ReglageColoris,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { fondVignette } from "./section-texture";

export type ReglagesColoris = Pick<Coloris, ReglageColoris>;

export interface PropsDeclinerColoris {
  readonly modele: Modele;
  readonly source: Materiau;
  /** Faces sélectionnées (« Appliquer à la sélection » les attend). */
  readonly selectionFaces: number;
  /** Aperçu dans la vue : la matière déclinée sur les faces sélectionnées ; `null` retire l'aperçu. */
  readonly onApercu: (x: { readonly source: string; readonly reglages: ReglagesColoris; readonly nom: string } | null) => void;
  /** Écrit le coloris (et l'applique à la sélection si `peindre`) ; message d'erreur ou `null`. */
  readonly onCreer: (source: string, nom: string, reglages: ReglagesColoris, peindre: boolean) => string | null;
  readonly onFermer: () => void;
}

const NEUTRE: ReglagesColoris = { teinte: 0, saturation: 100, luminosite: 100 };
const UNITE: Record<ReglageColoris, string> = { teinte: "°", saturation: "%", luminosite: "%" };

export function DeclinerColoris({ modele, source, selectionFaces, onApercu, onCreer, onFermer }: PropsDeclinerColoris) {
  // Un coloris d'un coloris part des réglages de la matière choisie (ils s'appliquent toujours à l'image partagée).
  const depart: ReglagesColoris = source.coloris ? { teinte: source.coloris.teinte, saturation: source.coloris.saturation, luminosite: source.coloris.luminosite } : NEUTRE;
  const [r, setR] = useState<ReglagesColoris>(depart);
  const [champs, setChamps] = useState<Record<ReglageColoris, string>>({ teinte: String(depart.teinte), saturation: String(depart.saturation), luminosite: String(depart.luminosite) });
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    onApercu({ source: source.id, reglages: r, nom });
  }, [r, nom, source.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onApercu(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const regler = (k: ReglageColoris, v: number) => {
    const b = BORNES_COLORIS[k];
    const x = Math.min(b.max, Math.max(b.min, Math.round(v)));
    setR((avant) => ({ ...avant, [k]: x }));
    setChamps((avant) => ({ ...avant, [k]: String(x) }));
    setErreur(null);
  };
  const saisir = (k: ReglageColoris, texte: string) => {
    setChamps((avant) => ({ ...avant, [k]: texte }));
    const v = Number(texte.replace(",", ".").replace("−", "-"));
    const b = BORNES_COLORIS[k];
    if (texte.trim() !== "" && Number.isFinite(v) && v >= b.min && v <= b.max) setR((avant) => ({ ...avant, [k]: v }));
  };
  const neutre = colorisNeutre(r);
  const attente = neutre ? t("planche.coloris.attente.neutre") : !nom.trim() ? t("planche.coloris.attente.nom") : nomMatierePris(modele, nom) ? t("planche.coloris.erreur.nom-pris") : null;
  const creer = (peindre: boolean) => {
    if (attente) return;
    const e = onCreer(source.id, nom, r, peindre);
    setErreur(e);
  };
  // « avant » : la matière telle qu'elle s'affiche ; « après » : la même image avec les réglages en cours.
  const fond = fondVignette(modele, source);
  return (
    <section className="planche-coloris" data-planche-coloris={source.id}>
      <h5>{t("planche.coloris.titre", { nom: source.nom })}</h5>
      <div className="planche-coloris-vignettes">
        <span className="planche-coloris-vignette" style={fond} role="img" aria-label={t("planche.coloris.vignette-avant", { nom: source.nom })} data-planche-coloris-avant />
        <span className="planche-coloris-vignette" style={{ ...fond, filter: filtreCssColoris(r) }} role="img" aria-label={t("planche.coloris.vignette-apres")} data-planche-coloris-apres={filtreCssColoris(r)} />
        <small>
          {t("planche.coloris.avant")} · {t("planche.coloris.apres")}
          <br />
          {t("planche.coloris.meme-image")}
        </small>
      </div>
      {REGLAGES_COLORIS.map((k) => (
        <div key={k} className="planche-coloris-reglage">
          <span>{t(`planche.coloris.${k}`)}</span>
          <input
            type="range"
            min={BORNES_COLORIS[k].min}
            max={BORNES_COLORIS[k].max}
            step={1}
            value={r[k]}
            onChange={(e) => regler(k, Number(e.target.value))}
            aria-label={t("planche.coloris.curseur", { reglage: t(`planche.coloris.${k}`) })}
            data-planche-coloris-curseur={k}
          />
          <label className="planche-coloris-valeur">
            <ChampNombre
              inputMode="decimal"
              value={champs[k]}
              onChange={(e) => saisir(k, e.target.value)}
              onBlur={() => setChamps((avant) => ({ ...avant, [k]: String(r[k]) }))}
              aria-label={t("planche.coloris.champ", { reglage: t(`planche.coloris.${k}`) })}
              data-planche-coloris-champ={k}
            />
            {UNITE[k]}
          </label>
        </div>
      ))}
      <label className="planche-coloris-nom">
        {t("planche.coloris.nom")}
        <input value={nom} maxLength={80} onChange={(e) => { setNom(e.target.value); setErreur(null); }} data-planche-coloris-nom />
      </label>
      <div className="planche-coloris-actions">
        <button type="button" className="est-principal" disabled={!!attente} onClick={() => creer(false)} data-planche-coloris-creer>
          {t("planche.coloris.creer")}
        </button>
        <button type="button" disabled={!!attente || selectionFaces === 0} title={selectionFaces === 0 ? t("planche.coloris.selection-vide") : undefined} onClick={() => creer(true)} data-planche-coloris-appliquer>
          {t("planche.coloris.appliquer")}
        </button>
        <button type="button" onClick={onFermer} data-planche-coloris-fermer>
          {t("planche.coloris.fermer")}
        </button>
      </div>
      {attente && <small className="inspecteur-aide" data-planche-coloris-attente>{attente}</small>}
      {erreur && <p className="planche-matieres-erreur" role="alert" data-planche-coloris-erreur>{erreur}</p>}
      <p className="planche-coloris-note">{t("planche.coloris.note")}</p>
    </section>
  );
}
