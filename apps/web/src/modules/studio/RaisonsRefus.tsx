import { useEffect, useId, useState, type ReactNode } from "react";
import { LANGUE } from "../../lib/i18n";
import { horsEcran, phrase, PHRASE_REFUS, raisonsDuChamp, raisonsDuRefus, type RaisonSaisie } from "./refus-saisie";
import "./refus-saisie.css";

/**
 * Refus d'un formulaire Studio : chaque raison sous son champ, celles des champs absents de l'écran en liste.
 * `sous(champ)` se place après le champ, `lie(champ)` dans ses attributs, `reste()` une fois, après tous les champs.
 */
export interface RefusFormulaire {
  /** Lit le refus ; vrai quand le serveur a donné au moins une raison (la phrase générale suffit alors). */
  noter: (err: unknown) => boolean;
  /** Refus d’un contrôle fait à l’écran, avant l’envoi. */
  dire: (champ: string, raison: string) => void;
  effacer: () => void;
  lie: (champ: string) => { "aria-invalid"?: true; "aria-describedby"?: string; "data-studio-invalide"?: true };
  /** `dansEtiquette` : posé dans le `<label>` qui entoure le champ, il ne change pas le nom du champ (description seule). */
  sous: (champ: string, dansEtiquette?: boolean) => ReactNode;
  reste: () => ReactNode;
}

export function useRefusFormulaire(prefixe?: RegExp): RefusFormulaire {
  const base = useId();
  const [raisons, setRaisons] = useState<readonly RaisonSaisie[]>([]);
  // Le bouton d'envoi est souvent loin du champ, surtout au téléphone : le premier champ refusé revient à l'écran.
  useEffect(() => { if (raisons.length) document.querySelector<HTMLElement>(`[aria-describedby^="${base}-"]`)?.focus(); }, [raisons, base]);
  const montres: string[] = [];
  // Le nom technique d'une donnée sans libellé ne se montre pas : il va au journal du navigateur.
  useEffect(() => { const { inconnues } = horsEcran(raisons, montres); if (inconnues.length) console.warn("Refus sur une donnée non affichée", inconnues); }, [raisons]);
  const id = (champ: string) => `${base}-${champ}`;
  return {
    noter(err) {
      const lues = raisonsDuRefus(err).map((r) => (prefixe ? { ...r, chemin: r.chemin.replace(prefixe, "") } : r));
      setRaisons(lues);
      return lues.length > 0;
    },
    dire(champ, raison) { setRaisons([{ chemin: champ, raison: phrase(raison) }]); },
    effacer() { setRaisons([]); },
    lie: (champ) => (raisonsDuChamp(raisons, champ).length ? { "aria-invalid": true, "aria-describedby": id(champ), "data-studio-invalide": true } : {}),
    sous(champ, dansEtiquette) {
      montres.push(champ);
      const siennes = raisonsDuChamp(raisons, champ);
      return siennes.length === 0 ? null : <span id={id(champ)} className="studio-refus-champ" data-studio-refus-champ={champ} aria-hidden={dansEtiquette || undefined}>{siennes.map((r) => <span key={r}>{r}</span>)}</span>;
    },
    reste() {
      if (!raisons.length) return null;
      const { lignes } = horsEcran(raisons, montres);
      return <div role="alert" className="studio-refus" data-studio-refus>
        <p>{PHRASE_REFUS}</p>
        {lignes.length > 0 && <ul>{lignes.map((l) => <li key={`${l.nom}\u0000${l.raison}`} data-studio-refus-hors-champ>{l.nom && <span translate="no">{l.nom}{LANGUE === "en" ? ": " : " : "}</span>}<span>{l.raison}</span></li>)}</ul>}
      </div>;
    },
  };
}
