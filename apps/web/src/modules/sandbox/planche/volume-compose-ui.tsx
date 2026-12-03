/**
 * Volume composé (famille F04 « Solides et booléens », lot 1 ; maquettes f04-lot1a, f04-lot1b, f04-lot1c validées le
 * 29.11.2026, point 40) : case « Garder les volumes modifiables » dans la vue, encart du volume ouvert, recours d'une
 * retouche refusée. Affichage seulement : les opérations sont celles du modèle (`volume-compose.ts`).
 */
import type { CleMessage } from "../messages";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDE_FINALISER_VOLUME } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

/** Maquette f04-lot1a : case dans la vue, pendant Union, Soustraction et Intersection ; décochée par défaut. */
export function OptionVolumesModifiables({ coche, lecture, onBasculer }: { readonly coche: boolean; readonly lecture: boolean; readonly onBasculer: (coche: boolean) => void }) {
  return (
    <label className="planche-volume-option" onPointerDown={(e) => e.stopPropagation()} data-planche-volume-option>
      <input type="checkbox" checked={coche} disabled={lecture} onChange={(e) => onBasculer(e.target.checked)} />
      {t("planche.volume.option")}
    </label>
  );
}

export interface SourceAffichee {
  readonly id: string;
  readonly nom: string;
  readonly role: "base" | "union" | "soustraction" | "intersection";
}

/** Maquette f04-lot1b : encart du volume composé ouvert (sources numérotées, rôle, entrée et sortie). */
export function EncartVolumeOuvert({ sources }: { readonly sources: readonly SourceAffichee[] }) {
  return (
    <aside className="planche-volume-encart" aria-label={t("planche.volume.encart.titre")} onPointerDown={(e) => e.stopPropagation()} data-planche-volume-encart>
      <b>{t("planche.volume.encart.titre")}</b> · {t("planche.volume.encart.nombre", { nombre: String(sources.length) })}
      <ol>
        {sources.map((s) => (
          <li key={s.id} data-planche-volume-source={s.id} data-role={s.role}>
            {s.nom} — {s.role === "soustraction" ? <b className="planche-volume-retiree">{t("planche.volume.role.soustraction")}</b> : t(`planche.volume.role.${s.role}` as CleMessage)}
          </li>
        ))}
      </ol>
      <p>{t("planche.volume.encart.outils")}</p>
      <p>
        <b>{t("planche.volume.encart.sortie")}</b> {t("planche.volume.encart.sortie-avant")}
        <kbd>{t("planche.volume.encart.echap")}</kbd>
        {t("planche.volume.encart.sortie-apres")}
      </p>
      <p className="planche-volume-gris">{t("planche.volume.encart.entree")}</p>
    </aside>
  );
}

/** Maquette f04-lot1c : recours d'une retouche refusée sur un volume composé fermé. */
export function RecoursRetoucheVolume({ lecture, onOuvrir, onFinaliser }: { readonly lecture: boolean; readonly onOuvrir: () => void; readonly onFinaliser: () => void }) {
  return (
    <span className="planche-volume-recours" data-planche-volume-recours>
      <button type="button" className="est-principal" disabled={lecture} onClick={onOuvrir} data-planche-volume-ouvrir>
        {t("planche.volume.ouvrir")}
      </button>
      {/* Règle d'or : Finaliser est une commande complète (icône propre, menu Outils, raccourci de la porte Modification). */}
      <button
        type="button"
        disabled={lecture}
        onClick={onFinaliser}
        title={`${t(COMMANDE_FINALISER_VOLUME.libelle)} (${afficherRaccourci(COMMANDE_FINALISER_VOLUME.raccourci)})`}
        data-planche-volume-finaliser
        data-planche-commande={COMMANDE_FINALISER_VOLUME.id}
      >
        <Pictogramme picto={COMMANDE_FINALISER_VOLUME.picto} /> {t(COMMANDE_FINALISER_VOLUME.court)}
      </button>
    </span>
  );
}
