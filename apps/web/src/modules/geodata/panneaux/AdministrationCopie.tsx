/** Écran « Copie du terrain » du responsable de publication (☰ › Administration GeoData), en lecture seule. */
import { useCallback, useEffect, useState } from "react";
import { instantFr, parMotif, phraseReste, phrasesCopie, resumeMotif, type EtatCopieRecu } from "../administration-copie-ops";
import { apiAdministration } from "../client";
import { texteErreur } from "./ConfirmationGeste";
import { IconeTabler } from "./IconeTabler";

/** Contenu de l'écran, sans lecture réseau. */
export function VueCopie(p: { readonly lu: EtatCopieRecu | null; readonly erreur: string | null; readonly onFermer: () => void; readonly onRelire: () => void }) {
  const etat = p.lu?.active ? p.lu.etat : null;
  const reste = etat ? phraseReste(etat.nombre, etat.fichiers.length) : null;
  return (
    <section className="gd-ecran-gabarits gd-administration" role="dialog" aria-modal="false" aria-labelledby="gd-copie-titre" data-gd-administration-copie>
      <div className="gd-gabarits-entete">
        <h2 id="gd-copie-titre"><IconeTabler nom="stack-2" /> Copie du terrain</h2>
        <button type="button" onClick={p.onFermer} data-gd-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Réservé au responsable de publication. Le serveur garde un double des fichiers calculés du terrain ; un fichier en défaut n'empêche pas la copie des autres.</p>
      {p.erreur && <p role="alert" className="gd-alerte">État de la copie illisible : <span>{p.erreur}</span></p>}
      {!p.lu && !p.erreur && <p className="gd-discret">Lecture de l'état de la copie…</p>}
      {p.lu && <div role="status">{phrasesCopie(p.lu).map((x) => <p key={x}>{x}</p>)}</div>}
      {etat && <p className="gd-discret">Dernier changement d'état : <span translate="no">{instantFr(etat.depuis) ?? "—"}</span></p>}
      {/* Pliées par défaut, comme les sections des autres écrans d'administration : l'état et « Relire » restent à la vue. */}
      {etat && parMotif(etat.fichiers).map((g) => (
        <details key={g.titre} className="gd-carte-couche" data-gd-fichiers-en-defaut>
          <summary className="gd-jeu-sommaire">
            <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
            <span className="gd-jeu-texte"><span className="gd-jeu-titre">{g.titre}</span><span className="gd-discret">{resumeMotif(g.fichiers.length)}</span></span>
          </summary>
          <ul className="gd-liste">
            {g.fichiers.map((f) => (
              <li key={`${f.cle} ${f.motif}`} className="gd-carte-couche">
                <strong translate="no">{f.cle}</strong>
                {f.detail && <p className="gd-discret" translate="no">{f.detail}</p>}
              </li>
            ))}
          </ul>
        </details>
      ))}
      {reste && <p className="gd-discret">{reste}</p>}
      <div className="gd-actions"><button type="button" onClick={p.onRelire} data-gd-relire><IconeTabler nom="rotate-clockwise" /> Relire l'état</button></div>
    </section>
  );
}

export function AdministrationCopie(p: { readonly onFermer: () => void }) {
  const [lu, setLu] = useState<EtatCopieRecu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const charger = useCallback(async () => {
    try { setLu(await apiAdministration.copie()); setErreur(null); } catch (e) { setErreur(texteErreur(e)); }
  }, []);
  useEffect(() => { void charger(); }, [charger]);
  return <VueCopie lu={lu} erreur={erreur} onFermer={p.onFermer} onRelire={() => void charger()} />;
}
