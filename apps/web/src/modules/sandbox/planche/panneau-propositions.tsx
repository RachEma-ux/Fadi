import { useEffect, useRef, useState } from "react";
import type { Pictogramme as Picto } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { MAX_OCTETS_PROPOSITION_LOCALE, type ApercuPropositionLocale, type EchecPropositionLocale } from "./propositions-locales";

type Retour = ApercuPropositionLocale | EchecPropositionLocale;
const LIBELLE_ERREUR = {
  fichier: "planche.propositions.fichier",
  invalide: "planche.propositions.invalide",
  execution: "planche.propositions.execution",
  vide: "planche.propositions.vide",
  lecture: "planche.propositions.lecture",
  perimee: "planche.propositions.perimee",
  deja: "planche.propositions.deja",
} as const;

export function PanneauPropositions({ picto, lecture, lire, appliquer, fermer }: {
  readonly picto: Picto;
  readonly lecture: boolean;
  readonly lire: (texte: string) => Retour;
  readonly appliquer: (apercu: ApercuPropositionLocale) => EchecPropositionLocale | { readonly ok: true };
  readonly fermer: () => void;
}) {
  const [retour, setRetour] = useState<Retour | null>(null);
  const [appliquee, setAppliquee] = useState(false);
  const sequence = useRef(0);
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => { champ.current?.focus(); return () => { sequence.current++; }; }, []);

  const choisir = async (fichier: File) => {
    const id = ++sequence.current;
    setRetour(null);
    setAppliquee(false);
    if (fichier.size > MAX_OCTETS_PROPOSITION_LOCALE) {
      setRetour({ ok: false, raison: "fichier" });
      return;
    }
    try {
      const texte = await fichier.text();
      if (sequence.current === id) setRetour(lire(texte));
    } catch { if (sequence.current === id) setRetour({ ok: false, raison: "fichier" }); }
  };

  return (
    <section className="planche-panneau planche-agents" data-planche-panneau="propositions" aria-label={t("panneau.propositions")}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); fermer(); } }}>
      <header className="canevas-panneau-tete">
        <h3><Pictogramme picto={picto} />{t("panneau.propositions")}</h3>
        <button type="button" className="canevas-fermer" onClick={fermer} aria-label={t("panneau.fermer", { titre: t("panneau.propositions") })}><IconeSandbox nom="fermer" /></button>
      </header>
      <div className="canevas-panneau-corps planche-agents-corps">
        <p>{t("planche.propositions.aide")}</p>
        <label>{t("planche.propositions.importer")}<input ref={champ} type="file" accept=".json,application/json" onChange={(e) => {
          const f = e.currentTarget.files?.item(0);
          e.currentTarget.value = "";
          if (f && e.nativeEvent.isTrusted) void choisir(f);
        }} /></label>
        {retour?.ok && (
          <div data-planche-proposition-apercu>
            <h4>{retour.proposition.nom}</h4>
            <p>{t("planche.propositions.bilan", { crees: String(retour.bilan.crees.length), modifies: String(retour.bilan.modifies.length), effaces: String(retour.bilan.effaces.length) })}</p>
            <ol>{retour.proposition.actions.map((a, i) => <li key={i}>{a.action} : <code>{JSON.stringify(a.params)}</code></li>)}</ol>
            {retour.proposition.hypotheses.length > 0 && <><h5>{t("planche.propositions.hypotheses")}</h5><ul>
              {retour.proposition.hypotheses.map((h, i) => <li key={i}>{h.texte} : {h.motif}</li>)}
            </ul></>}
            {lecture && <p role="status">{t("planche.propositions.lecture")}</p>}
            <button type="button" onClick={fermer}>{t("planche.propositions.rejeter")}</button>
            <button type="button" disabled={lecture} onClick={(e) => {
              if (!e.nativeEvent.isTrusted) return;
              const r = appliquer(retour);
              if (r.ok) { setRetour(null); setAppliquee(true); } else setRetour(r);
            }} data-planche-proposition-appliquer>{t("planche.propositions.appliquer")}</button>
          </div>
        )}
        {retour?.ok === false && <p role="alert">{t(LIBELLE_ERREUR[retour.raison])}{retour.detail && ` ${retour.detail}`}</p>}
        {appliquee && <p role="status">{t("planche.propositions.appliquee")}</p>}
      </div>
    </section>
  );
}
