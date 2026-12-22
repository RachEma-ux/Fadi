import { useEffect, useState } from "react";
import { formatMontantChiffrage, type ColonneComparatif, type PorteeChiffrage } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { requeteChiffrage } from "./chiffrage-client";

export type SourceComparaisonChiffrage = { planche: string; version: number; incarnation: string };
type Projet = { id: string; code: string; name: string; role: string };
type Estimatif = { id: string; portee: PorteeChiffrage; bordereau: string };
type Comparaison = { devise: string; colonnes: { variante: string | null; montant: string | null; motif: "couverture" | "calcul" | "regle-surface" | null }[] };
type Etat<T> = { cle: string; valeur: T };
const attendre = async <T,>(url: string, signal: AbortSignal, corps?: unknown): Promise<T> => {
  const r = await requeteChiffrage(url, corps === undefined ? { signal } : {
    method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
};
const compare = (k: string, valeurs?: Record<string, string>) => t(`planche.chiffrage.comparer.${k}` as CleMessage, valeurs);

export function utiliserComparaisonChiffrage(source: SourceComparaisonChiffrage | null) {
  const [projets, setProjets] = useState<Projet[]>([]);
  const [projet, setProjet] = useState("");
  const [estimatif, setEstimatif] = useState("");
  const [estimations, setEstimations] = useState<Etat<Estimatif[]> | null>(null);
  const [couts, setCouts] = useState<Etat<Comparaison> | null>(null);
  const [erreur, setErreur] = useState("");
  const [uid, reessai] = useState(0);
  const planche = source?.planche, version = source?.version, incarnation = source?.incarnation;
  const sourceKey = JSON.stringify([projet, planche, version, incarnation, uid]);
  const calculKey = JSON.stringify([sourceKey, estimatif]);
  const base = "/projects/" + encodeURIComponent(projet) + "/sandbox/chiffrage/estimatifs/";
  useEffect(() => {
    if (!planche) return;
    const ctrl = new AbortController();
    void attendre<Projet[]>("/projects", ctrl.signal)
      .then(p => setProjets(p.filter(x => x.role !== "support")))
      .catch(() => { if (!ctrl.signal.aborted) setErreur("projets"); });
    return () => ctrl.abort();
  }, [planche, uid]);
  useEffect(() => {
    if (!projet || !planche || !version || !incarnation) return;
    const ctrl = new AbortController();
    void attendre<{ sources: Estimatif[] }>(base + "comparaison-sources", ctrl.signal, { planche, version, incarnation })
      .then(x => { if (!ctrl.signal.aborted) setEstimations({ cle: sourceKey, valeur: x.sources }); })
      .catch(() => { if (!ctrl.signal.aborted) setErreur(sourceKey); });
    return () => ctrl.abort();
  }, [base, projet, planche, version, incarnation, sourceKey]);
  const disponibles = estimations?.cle === sourceKey ? estimations.valeur : undefined;
  const choisi = disponibles?.some(x => x.id === estimatif) ? estimatif : "";
  useEffect(() => {
    if (!projet || !planche || !version || !incarnation || !choisi) return;
    const ctrl = new AbortController();
    void attendre<Comparaison>(base + "comparer", ctrl.signal, { planche, version, incarnation, estimatif: choisi })
      .then(x => { if (!ctrl.signal.aborted) setCouts({ cle: calculKey, valeur: x }); })
      .catch(() => { if (!ctrl.signal.aborted) setErreur(calculKey); });
    return () => ctrl.abort();
  }, [base, projet, planche, version, incarnation, choisi, calculKey]);
  const refus = erreur === "projets" || erreur === sourceKey || erreur === calculKey;
  const controle = !source ? <p className="inspecteur-aide">{compare("sauvegarde")}</p> : <fieldset data-chiffrage-comparaison="">
    <legend>{compare("cout")}</legend>
    <label>{compare("projet")} <select value={projet} onChange={e => { setProjet(e.target.value); setEstimatif(""); setErreur(""); }} data-chiffrage-comparaison-projet="">
      <option value="">{t("planche.chiffrage.choisir-projet")}</option>
      {projets.map(p => <option key={p.id} value={p.id} translate="no">{p.code} · {p.name}</option>)}
    </select></label>{" "}
    {projet && <label>{compare("estimatif")} <select value={choisi} onChange={e => { setEstimatif(e.target.value); setErreur(""); }} data-chiffrage-comparaison-estimatif="">
      <option value="">{compare("choisir")}</option>
      {disponibles?.map(v => <option key={v.id} value={v.id}>{compare("option", { id: v.id, bordereau: v.bordereau, portee: t(`planche.chiffrage.portee.${v.portee}` as CleMessage) })}</option>)}
    </select></label>}
    <p className="inspecteur-aide">{compare("regle")}</p>
    {projet && disponibles?.length === 0 && <p role="status">{compare("vide")}</p>}
    {refus && <p role="status">{compare("echec")}{" "}<button type="button" onClick={() => { setErreur(""); reessai(i => i + 1); }}>{compare("actualiser")}</button></p>}
    {!refus && projet && (!disponibles || (choisi && couts?.cle !== calculKey)) && <p role="status">{compare("chargement")}</p>}
  </fieldset>;

  return { controle, comparaison: source && choisi && !refus && couts?.cle === calculKey ? couts.valeur : null };
}

export function LigneCoutVariantes({ colonnes, comparaison }: { colonnes: readonly ColonneComparatif[]; comparaison: Comparaison | null }) {
  const base = comparaison?.colonnes.find(c => c.variante === null)?.montant;
  return <tr data-planche-comparatif-ligne="cout">
    <td>{compare("cout")}</td>
    {colonnes.map(c => {
      const l = comparaison?.colonnes.find(x => x.variante === c.variante);
      const valeur = l?.montant;
      const ecartee = !!c.variante && valeur != null && base != null && valeur !== base;
      return <td key={c.variante ?? "base"} data-chiffrage-cout={valeur ?? ""} className={ecartee ? "planche-variantes-ecart" : undefined}>
        {valeur != null && comparaison ? `${formatMontantChiffrage(valeur, NOMBRES)} ${comparaison.devise}` :
          <span title={l?.motif ? compare(l.motif) : undefined}>{t("planche.chiffrage.non-evalue")}</span>}
      </td>;
    })}
  </tr>;
}
