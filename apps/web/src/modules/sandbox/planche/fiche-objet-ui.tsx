/** Section F10.C2.1 du panneau Feuilles : l’aperçu n’écrit aucune feuille. */
import { useState } from "react";
import { ECHELLES_NORMALISEES, FICHES_OBJET_MAX, preparerFichesObjet, svgFeuille, type Id, type LibellesFeuille, type Modele, type ResultatFichesObjet } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

type Pret = Extract<ResultatFichesObjet, { ok: true }>;

export function FicheObjetUi({ modele, selection, libelles, projet, lecture, onFermer, onPreparer, onPdf }: {
  readonly modele: Modele;
  readonly selection: readonly Id[];
  readonly libelles: LibellesFeuille;
  readonly projet: string;
  readonly lecture: boolean;
  readonly onFermer: () => void;
  readonly onPreparer: (apercu: Pret) => void;
  readonly onPdf: (ids: readonly Id[]) => void;
}) {
  const visibles = Object.values(modele.racine.occurrences).filter(o =>
    !o.masquee && (!o.balise || modele.annotations?.balises[o.balise]?.visible !== false)
  );
  const catalogue = visibles.filter(o => modele.definitions[o.definition]?.genre === "composant");
  const seules = visibles.filter(o => selection.includes(o.id));
  const [mode,setMode] = useState<"selection" | "catalogue">(seules.length === 1 ? "selection" : "catalogue");
  const [choisies,setChoisies] = useState<readonly Id[]>(() => catalogue.filter(o => selection.includes(o.id)).map(o => o.id));
  const [plan,setPlan] = useState("");
  const [echelle,setEchelle] = useState(20);
  const [apercu,setApercu] = useState<{ readonly source: Modele; readonly resultat: ResultatFichesObjet } | null>(null);
  const [cible,setCible] = useState(0);
  const [livrees,setLivrees] = useState<readonly Id[]>([]);
  const choix = mode === "selection" ? seules.map(o => o.id) : choisies;
  const plans = Object.values(modele.annotations?.plansDeCoupe ?? {});
  const selectionValide = choix.length <= FICHES_OBJET_MAX && (mode === "selection" ? choix.length === 1 : choix.length > 0);
  const peutVerifier = !lecture && selectionValide && plans.some(p => p.id === plan);
  const invalider = () => { setApercu(null); setCible(0); setLivrees([]); };
  const verifier = (e: number) => {
    if (!peutVerifier) return;
    setEchelle(e); setCible(0); setLivrees([]);
    setApercu({ source: modele, resultat: preparerFichesObjet(modele, { mode, occurrences: choix, plan, echelle: e, projet,
      titre: t("planche.feuilles.fiche.titre-page") }, libelles) });
  };
  const resultat = apercu?.source === modele ? apercu.resultat : null;
  const page = resultat?.ok ? resultat.pages[cible] : null;
  const livreesDisponibles = livrees.length > 0 && livrees.every(id => !!modele.annotations?.feuilles?.[id]);
  const preparer = () => {
    if (!peutVerifier || !resultat?.ok) return;
    if (mode === "selection" && resultat.pages[0]?.occurrence !== seules[0]?.id) return;
    onPreparer(resultat);
    setLivrees(resultat.pages.map(p => p.fiche.id)); setApercu(null);
  };

  return (
    <fieldset className="planche-feuilles-champ" data-planche-fiche-objet onKeyDown={e => e.stopPropagation()}>
      <legend>{t("planche.feuilles.fiche-objet")}</legend>
      <p className="inspecteur-aide">{t("planche.feuilles.fiche.aide")}</p>
      <label className="planche-feuilles-champ">
        {t("planche.feuilles.fiche.source")}
        <select value={mode} onChange={e => { setMode(e.target.value === "catalogue" ? "catalogue" : "selection"); invalider(); }} data-planche-fiche-mode>
          <option value="selection">{t("planche.feuilles.fiche.selection")}</option>
          <option value="catalogue">{t("planche.feuilles.fiche.catalogue")}</option>
        </select>
      </label>
      {mode === "catalogue" && <ul className="planche-feuilles-liste">
        {catalogue.map(o => <li key={o.id}><label>
          <input type="checkbox" checked={choisies.includes(o.id)} disabled={lecture || (!choisies.includes(o.id) && choisies.length >= FICHES_OBJET_MAX)}
            onChange={e => { setChoisies(e.target.checked ? [...choisies,o.id] : choisies.filter(id => id !== o.id)); invalider(); }} data-planche-fiche-composant={o.id} />
          <span translate="no">{o.repere ? o.repere + " · " : ""}{o.nom || modele.definitions[o.definition]?.nom || o.id}</span>
        </label></li>)}
      </ul>}
      {!selectionValide && <p role="status">{t(mode === "selection" ? "planche.feuilles.fiche.erreur.selection" : "planche.feuilles.fiche.choisir-composants")}</p>}
      <label className="planche-feuilles-champ">
        {t("planche.feuilles.fiche.plan")}
        <select value={plan} onChange={e => { setPlan(e.target.value); invalider(); }} data-planche-fiche-plan>
          <option value="">{t("planche.feuilles.fiche.choisir-plan")}</option>
          {plans.map(p => <option key={p.id} value={p.id}>{p.nom || p.id}</option>)}
        </select>
      </label>
      <label className="planche-feuilles-champ">
        {t("planche.feuilles.echelle")}
        <select value={echelle} onChange={e => { setEchelle(Number(e.target.value)); invalider(); }} data-planche-fiche-echelle>
          {ECHELLES_NORMALISEES.map(e => <option key={e} value={e}>{e >= 1 ? `1:${e}` : `${1 / e}:1`}</option>)}
        </select>
      </label>
      <div className="planche-debit-barre">
        <button type="button" disabled={!peutVerifier} onClick={() => verifier(echelle)} data-planche-fiche-verifier>{t("planche.feuilles.fiche.verifier")}</button>
        <button type="button" disabled={!peutVerifier || !page || (mode === "selection" && page.occurrence !== seules[0]?.id)} onClick={preparer} data-planche-fiche-preparer>{t("planche.feuilles.fiche.preparer")}</button>
        {livreesDisponibles && <button type="button" onClick={() => onPdf(livrees)} data-planche-fiche-pdf>{t("planche.feuilles.fiche.pdf")}</button>}
        <button type="button" onClick={onFermer}>{t("planche.feuilles.fiche.fermer")}</button>
      </div>
      {resultat && !resultat.ok && <div role="status">
        <p>{t(`planche.feuilles.fiche.erreur.${resultat.erreur}`)}{resultat.occurrence ? ` (${resultat.occurrence})` : ""}</p>
        {resultat.proposition !== undefined && <button type="button" onClick={() => verifier(resultat.proposition!)}>{t("planche.feuilles.fiche.proposition", { echelle: String(resultat.proposition) })}</button>}
      </div>}
      {apercu && apercu.source !== modele && <p role="status">{t("planche.feuilles.fiche.perimee")}</p>}
      {page && resultat?.ok && <div>
        <label className="planche-feuilles-champ">
          {t("planche.feuilles.fiche.page")}
          <select value={cible} onChange={e => setCible(Number(e.target.value))} data-planche-fiche-page>
            {resultat.pages.map((p,i) => <option key={p.occurrence} value={i}>{`${i+1} · ${p.donnees.designation ?? p.occurrence}`}</option>)}
          </select>
        </label>
        <img alt={t("planche.feuilles.fiche.alt")} style={{ width: "100%" }} data-planche-fiche-apercu
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgFeuille(page.composition))}`} />
      </div>}
    </fieldset>
  );
}
