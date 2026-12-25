import { useEffect, useId, useRef } from "react";
import { entreeCommande } from "@parcours/sandbox-planche-model";
import { PROFILS_RENDU, type ProfilRendu } from "../../../lib/moteur-3d/profils";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";

export const COMMANDE_PROFILS_RENDU = entreeCommande("profils-rendu");

interface Props {
  readonly ouvert: boolean;
  readonly profil: ProfilRendu;
  readonly planDeVol: boolean;
  /** Changement de profil dû à un autre réglage, dit à côté de la pastille. */
  readonly avis?: string | null;
  readonly onOuvrir: () => void;
  readonly onFermer: () => void;
  readonly onChoisir: (profil: ProfilRendu) => void;
  readonly origineFocus?: () => HTMLElement | null;
}

export function SelecteurProfilsRendu({ ouvert, profil, planDeVol, avis, onOuvrir, onFermer, onChoisir, origineFocus }: Props) {
  const id = useId();
  const racine = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const depuisBouton = useRef(false);
  const rendreFocusAuBouton = useRef(false);
  const fermerRef = useRef<() => void>(() => {});

  const fermer = (technique = false) => {
    const origine = technique || depuisBouton.current ? null : origineFocus?.();
    depuisBouton.current = false;
    rendreFocusAuBouton.current = !origine?.isConnected;
    if (technique) onChoisir("technique");
    onFermer();
    if (origine?.isConnected) origine.focus({ preventScroll: true });
  };
  fermerRef.current = fermer;

  useEffect(() => {
    if (!ouvert) {
      if (rendreFocusAuBouton.current) bouton.current?.focus({ preventScroll: true });
      rendreFocusAuBouton.current = false;
      return;
    }
    const conteneur = racine.current;
    const w = conteneur?.ownerDocument.defaultView;
    conteneur?.querySelector<HTMLInputElement>("input:checked:not(:disabled)")?.focus({ preventScroll: true });
    const surEchap = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      fermerRef.current();
    };
    w?.addEventListener("keydown", surEchap, true);
    return () => w?.removeEventListener("keydown", surEchap, true);
  }, [ouvert]);

  const libelle = t(`planche.profils.${profil}`);
  return (
    <div ref={racine} className="planche-profils-rendu" data-planche-profils data-planche-profil={profil} onKeyDown={(e) => e.stopPropagation()}>
      {ouvert ? (
        <section className="planche-profils-rendu-panneau" role="dialog" aria-labelledby={id}>
          <header>
            <h3 id={id}>{t("commande.profils-rendu")}</h3>
            <button type="button" translate="no" onClick={() => fermer()}>{t("planche.profils.fermer")}</button>
          </header>
          <p data-planche-profils-note>{t("planche.profils.note")}</p>
          <div role="radiogroup" aria-labelledby={id}>
            {PROFILS_RENDU.map((choix) => {
              const indisponible = choix === "cinematique" && !planDeVol;
              return (
                <label key={choix} className="planche-profils-rendu-choix">
                  <input type="radio" name={id} checked={profil === choix} disabled={indisponible}
                    aria-label={t(`planche.profils.${choix}`)} aria-describedby={indisponible ? `${id}-${choix} ${id}-vol` : `${id}-${choix}`}
                    onChange={() => onChoisir(choix)} />
                  <span>
                    {t(`planche.profils.${choix}`)}
                    <small id={`${id}-${choix}`}>{t(`planche.profils.${choix}.detail`)}</small>
                  </span>
                </label>
              );
            })}
          </div>
          {!planDeVol && <p id={`${id}-vol`}>{t("planche.profils.vol-indisponible")}</p>}
          <button type="button" className="planche-profils-rendu-retour" onClick={() => fermer(true)}>{t("planche.profils.retour")}</button>
        </section>
      ) : (
        <button ref={bouton} type="button" className="planche-profils-rendu-etat" aria-haspopup="dialog" data-planche-commande={COMMANDE_PROFILS_RENDU.id}
          aria-label={t("planche.profils.etat", { profil: libelle })}
          onClick={() => { depuisBouton.current = true; onOuvrir(); }}>
          <Pictogramme picto={COMMANDE_PROFILS_RENDU.pictogramme} />
          {libelle}
        </button>
      )}
      <p className="planche-profils-rendu-avis" role="status" data-planche-profils-avis>{ouvert ? null : avis}</p>
    </div>
  );
}
