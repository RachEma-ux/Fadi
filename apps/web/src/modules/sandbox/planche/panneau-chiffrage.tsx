import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  coefficientChiffrageValide, formatMontantChiffrage, PORTEES_CHIFFRAGE, surfaceAncienneRegle,
  type AffectationChiffrage, type CoefficientChiffrage, type EstimationChiffrage, type LigneChiffrable, type PorteeChiffrage,
} from "@parcours/sandbox-planche-model";
import { LOCALE, NOMBRES } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { requeteChiffrage } from "./chiffrage-client";
import { SectionPliable } from "./section-pliable";
import "./panneau-chiffrage.css";

type Projet = { id: string; code: string; name: string; role: string };
type Bordereau = { revision: string; date: string; devise: string; sha256: string };
type Detail = Bordereau & { prix: { code: string; libelle: string; unite: string; prixUnitaire: string; source: string }[] };
type Ligne = Omit<LigneChiffrable, "chemins">;
type Vue = { portee: PorteeChiffrage; bordereau: string; devise: string; date: string; empreinteBordereau: string; regleSurface?: number; calcul: EstimationChiffrage };
type Publie = Vue & { id: string; partageLe: string; peutRetirer: boolean };
type Lecteur = { nom: string | null; role: "proprietaire" | "editeur" | "lecteur" | "support" };
/** Métré classé seulement : le partage est-il ouvert, qui lira, et quels codes ne sont pas dans le bordereau. */
type Apercu = { vue: Vue; empreinteApercu: string; partageOuvert?: boolean; lecteurs?: Lecteur[]; horsBordereau?: string[] };
type PlancheSource = { planche: string; version: number; incarnation: string };
const cle = (k: string): CleMessage => `planche.chiffrage.${k}` as CleMessage;
const mot = (k: string, valeurs?: Record<string, string>) => t(cle(k), valeurs);
const unite = (v: string) => v === "pièce" ? mot("piece") : v;
const porteeNom = (p: PorteeChiffrage) => mot("portee." + p);
const couverture = (evalues: number, nombre: number) => mot(evalues === 1 ? "couverture-singulier" : "couverture", { evalues: String(evalues), nombre: String(nombre) });
/** Date déclarée du bordereau (AAAA-MM-JJ), écrite dans le format de la langue. */
const jour = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(LOCALE);
const montant = (valeur: string | null, devise: string) => valeur === null ? mot("non-evalue") : `${formatMontantChiffrage(valeur, NOMBRES)}\u00a0${devise}`;
const nonEvalues = (n: number) => mot(n === 1 ? "non-evalues-singulier" : "non-evalues", { n: String(n) });

class RefusChiffrage extends Error {
  constructor(readonly code: string, readonly valeurs?: { readonly nombre: number; readonly limite: number }) { super(code); }
}
async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const r = await requeteChiffrage(url, options);
  if (!r.ok) {
    const b = await r.json().catch(() => ({})) as { error?: string; motif?: string; nombre?: number; limite?: number };
    throw new RefusChiffrage(b.error === "bordereau_invalide" && b.motif === "doublon" ? "doublon" : b.error ?? "reseau",
      typeof b.nombre === "number" && typeof b.limite === "number" ? { nombre: b.nombre, limite: b.limite } : undefined);
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}
const post = <T,>(url: string, valeur: unknown, signal?: AbortSignal) => api<T>(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(valeur), ...(signal ? { signal } : {}),
});
const MSG_ERREUR: Record<string, string> = {
  planche_changee: "planche-changee", apercu_change: "planche-changee", portee_indisponible: "portee-indisponible", publication_classee_desactivee: "publication-classee-desactivee",
  chiffrage_occupe: "serveur-occupe", chiffrage_deja_en_cours: "deja-en-cours", chiffrage_indisponible: "calcul-interrompu", chiffrage_delai: "calcul-trop-long",
  forbidden: "interdit", bordereau_invalide: "csv-invalide", doublon: "csv-doublon", invalid_input: "saisie-invalide",
  "export-indisponible": "export-indisponible", affectations_invalides: "saisie-invalide", format_csv_requis: "csv-invalide",
};
const tropDeLignes = (e: unknown) => e instanceof RefusChiffrage && e.code === "trop_de_lignes" && e.valeurs ? e.valeurs : null;
const messageErreur = (e: unknown) => tropDeLignes(e)
  ? mot("trop-de-lignes", { nombre: tropDeLignes(e)!.nombre.toLocaleString(NOMBRES), limite: tropDeLignes(e)!.limite.toLocaleString(NOMBRES) }) : mot(e instanceof RefusChiffrage ? (MSG_ERREUR[e.code] ?? "reseau") : "reseau");
const estAnnule = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

function Calcul({ vue }: { readonly vue: Vue }) {
  const r = vue.calcul, classe = vue.portee === "metre-classe";
  const total = <dl className="chiffrage-total">
    {r.lots.map(l => <div key={l.lot}><dt translate="no">{l.lot}</dt><dd>{montant(l.montant, vue.devise)} <small>{couverture(l.evalues, l.nombre)}</small></dd></div>)}
    <div><dt>{mot("sous-total")}</dt><dd>{montant(r.sousTotal, vue.devise)}</dd></div>
    {r.coefficient && <><div><dt>{mot("coefficient")}</dt><dd>{formatMontantChiffrage(r.coefficient.valeur, NOMBRES)}</dd></div><div><dt>{mot("motif")}</dt><dd translate="no">{r.coefficient.motif}</dd></div></>}
    <div className="chiffrage-total-final"><dt><span>{mot(r.evalues === r.nombre ? "total" : "total-partiel")}</span>{r.evalues !== r.nombre && <small>{nonEvalues(r.nombre - r.evalues)}</small>}</dt><dd>{montant(r.total, vue.devise)}</dd></div>
  </dl>;
  return <>
    <p>{mot("revision", { n: vue.bordereau, date: jour(vue.date), devise: vue.devise })}</p>
    <p className="chiffrage-avis">{couverture(r.evalues, r.nombre)}</p>
    {surfaceAncienneRegle(vue.portee, vue.regleSurface, r.postes) && <p className="chiffrage-avis" role="note" data-chiffrage-regle-surface="">{mot("regle-surface")}</p>}
    {!classe && total}
    <ol className="chiffrage-postes">{r.postes.map((l, i) =>
      <li key={i}>
        <strong>{l.libelle ? <span translate="no">{l.libelle}</span> : classe ? <span className="chiffrage-non-partage">{mot("libelle-non-partage")}</span> : mot("poste", { type: mot("origine." + l.genre), n: String(i + 1) })}</strong>
        {classe && <span translate="no">{mot("lot-code", { lot: l.lot, code: l.code || mot("non-evalue") })}</span>}
        <span>{mot("quantite-lue", { valeur: l.quantite === null ? mot("non-evaluee") : `${formatMontantChiffrage(l.quantite, NOMBRES)}\u00a0${unite(l.unite)}` })}</span>
        {l.code && !classe && <span translate="no">{mot("code-source", { code: l.code, source: l.sourcePrix ?? mot("non-evalue") })}</span>}
        {l.prixUnitaire !== null && <span>{mot("prix-lu", { valeur: montant(l.prixUnitaire, vue.devise) })}</span>}
        {classe && l.sourcePrix && <span translate="no">{mot("source-prix", { source: l.sourcePrix })}</span>}
        <span>{mot("montant", { valeur: montant(l.montant, vue.devise) })}</span>
        {l.motifsQuantite?.length ? l.motifsQuantite.map(m =>
          <span key={m} className="chiffrage-avis">{t(`planche.metre-classe.motif.${m}`)}</span>)
          : l.motif && <span className="chiffrage-avis">{mot("raison." + l.motif)}</span>}
      </li>
    )}</ol>
    {classe && total}
  </>;
}

export function PanneauChiffrage({ source, classe, lecture, telecharger }: { readonly source: PlancheSource | null; /** Le dessin a déjà un métré classé. */ readonly classe: boolean; readonly lecture: boolean; readonly telecharger: (fichier: Blob, nom: string) => void }) {
  const listeCodesId = useId();
  const [projets, setProjets] = useState<Projet[]>([]);
  const [projet, choisirProjet] = useState("");
  const [portee, choisirPortee] = useState<PorteeChiffrage>("debit");
  /** Tant que la portée n'est pas choisie, un dessin trop grand pour la première passe au métré classé. */
  const porteeChoisie = useRef(false);
  const [bordereaux, setBordereaux] = useState<Bordereau[]>([]);
  const [projetLu, setProjetLu] = useState("");
  const [revision, choisirRevision] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [mesure, setMesure] = useState<"aucune" | "encours" | "faite" | { readonly refus: string; readonly tropDeLignes: boolean }>("aucune");
  const [essai, setEssai] = useState(0);
  const [affectations, setAffectations] = useState<Record<string, AffectationChiffrage>>({});
  const [valeurCoef, setValeurCoef] = useState("");
  const [motifCoef, setMotifCoef] = useState("");
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [confirme, setConfirme] = useState(false);
  const [estimatifs, setEstimatifs] = useState<Publie[]>([]);
  const [retirer, setRetirer] = useState<string | null>(null);
  const [avis, setAvis] = useState("");
  const [erreur, setErreur] = useState("");
  const [charge, setCharge] = useState(false);
  const [relecture, setRelecture] = useState(0);
  const [date, setDate] = useState("");
  const [devise, setDevise] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const base = `/projects/${encodeURIComponent(projet)}/sandbox/chiffrage`;
  const ecrit = !lecture && projets.some(p => p.id === projet && (p.role === "proprietaire" || p.role === "editeur"));
  const planche = source?.planche;
  const version = source?.version;
  const incarnation = source?.incarnation;

  useEffect(() => {
    const controle = new AbortController();
    void api<Projet[]>("/projects", { signal: controle.signal })
      .then(l => setProjets(l.filter(p => p.role !== "support")))
      .catch(e => { if (!estAnnule(e)) setErreur(messageErreur(e)); });
    return () => controle.abort();
  }, []);
  useEffect(() => {
    const controle = new AbortController();
    if (projet) void Promise.all([
      api<{ bordereaux: Bordereau[] }>(base + "/bordereaux", { signal: controle.signal }),
      api<{ estimatifs: Publie[] }>(base + "/estimatifs", { signal: controle.signal }),
    ]).then(([b, e]) => { setBordereaux(b.bordereaux); setEstimatifs(e.estimatifs); setProjetLu(projet); })
      .catch(e => { if (!estAnnule(e)) setErreur(messageErreur(e)); });
    return () => controle.abort();
  }, [base, projet, relecture]);
  useEffect(() => {
    const controle = new AbortController();
    if (projet && revision) void api<{ bordereau: Detail }>(base + "/bordereaux/" + encodeURIComponent(revision), { signal: controle.signal })
      .then(x => setDetail(x.bordereau))
      .catch(e => { if (!estAnnule(e)) setErreur(messageErreur(e)); });
    return () => controle.abort();
  }, [base, projet, revision]);
  useEffect(() => {
    const controle = new AbortController();
    setLignes([]); setAffectations({}); setApercu(null); setConfirme(false);
    const demandee = !!(projet && planche && version && incarnation);
    setMesure(demandee ? "encours" : "aucune");
    if (demandee) void post<{ lignes: Ligne[] }>(base + "/estimatifs/lignes", { planche, version, incarnation, portee }, controle.signal)
      .then(r => { setLignes(r.lignes); setMesure("faite"); })
      .catch(e => {
        if (estAnnule(e)) return;
        if (!porteeChoisie.current && portee === "debit" && e instanceof RefusChiffrage && e.code === "portee_indisponible") choisirPortee("metre-classe");
        else setMesure({ refus: messageErreur(e), tropDeLignes: tropDeLignes(e) !== null });
      });
    return () => controle.abort();
  }, [base, projet, planche, version, incarnation, portee, essai]);

  const effacerApercu = () => { setApercu(null); setConfirme(false); setErreur(""); setAvis(""); };
  const changer = (l: Ligne, a: AffectationChiffrage | null) => {
    effacerApercu();
    setAffectations(form => {
      const suivant = { ...form };
      if (a) suivant[l.id] = a; else delete suivant[l.id];
      return suivant;
    });
  };
  const choisirClassement = (ligne: Ligne, garder: boolean) => {
    if (!ligne.classement) return;
    effacerApercu();
    setAffectations(form => {
      const suivant = { ...form };
      for (const l of lignes) {
        if (!l.classement || l.classement.categorie !== ligne.classement?.categorie) continue;
        if (!garder) delete suivant[l.id];
        else suivant[l.id] = { id: l.id, unite: l.grandeurs[0]?.unite ?? "", lot: l.classement.lot, code: l.classement.code, ...(form[l.id]?.libellePartage ? { libellePartage: form[l.id]!.libellePartage } : {}) };
      }
      return suivant;
    });
  };
  const action = async (fn: () => Promise<void>) => {
    setErreur(""); setAvis(""); setCharge(true);
    try { await fn(); } catch (e) { setErreur(messageErreur(e)); }
    finally { setCharge(false); }
  };
  const coefficient: CoefficientChiffrage | null = valeurCoef.trim() || motifCoef.trim()
    ? { valeur: valeurCoef.trim().replace(",", "."), motif: motifCoef.trim() } : null;
  const a = Object.values(affectations).map(x => {
    const y = { id: x.id, unite: x.unite, code: x.code, lot: x.lot.trim() };
    return x.libellePartage?.trim() ? { ...y, libellePartage: x.libellePartage.trim() } : y;
  });
  const brouillon = source && revision && detail?.revision === revision && a.length && a.every(x => x.lot) &&
    (coefficient === null || coefficientChiffrageValide(coefficient))
    ? { ...source, portee, bordereau: revision, affectations: portee === "metre-classe" ? a.map(x => "libellePartage" in x ? { id: x.id, libellePartage: x.libellePartage } : { id: x.id }) : a, coefficient } : null;
  const importer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!fichier || !date || !devise || !ecrit) return;
    const formulaire = e.currentTarget;
    void action(async () => {
      const x = await api<{ bordereau: Bordereau }>(base + "/bordereaux?" + new URLSearchParams({ date, devise }), {
        method: "POST", headers: { "Content-Type": "text/csv" }, body: fichier,
      });
      effacerApercu(); setDetail(null); choisirRevision(x.bordereau.revision); setFichier(null); setDate(""); setDevise("");
      formulaire.reset(); setRelecture(n => n + 1); setAvis(mot("importe"));
    });
  };
  const refusMesure = typeof mesure === "object" ? mesure.refus : null;
  const passerAuMetreClasse = typeof mesure === "object" && mesure.tropDeLignes && classe;
  const sansLignes = mesure === "faite" && lignes.length === 0 ? mot(portee === "metres" ? "sans-lignes" : `sans-lignes.${portee}`) : null;
  const sansBordereau = projetLu === projet && bordereaux.length === 0;
  const revisionLue = bordereaux.find(b => b.revision === revision);
  const coefficientInvalide = coefficient !== null && !coefficientChiffrageValide(coefficient);
  // À remplir : le bordereau est choisi et aucun poste n'est encore retenu.
  const aRetenir = detail !== null && a.length === 0;
  const abrege = (texte: string) => <span className="est-abregeable">{texte}</span>;
  const resumeQuantites = <><span>{porteeNom(portee)}, </span><span>{refusMesure !== null ? mot("non-evalue") : mesure === "encours" ? mot("calcul-encours") : sansLignes ?? mot("postes-retenus", { n: String(a.length), nombre: String(lignes.length) })}</span></>;
  return <section className="panneau-chiffrage" data-planche-chiffrage="">
    <label>{mot("projet")}<select data-chiffrage-projet="" value={projet} disabled={charge} onChange={e => {
      effacerApercu(); setBordereaux([]); setEstimatifs([]); setRetirer(null); setDetail(null);
      setDate(""); setDevise(""); setFichier(null); choisirRevision(""); choisirProjet(e.target.value);
    }}><option value="">{mot("choisir-projet")}</option>{projets.map(p => <option value={p.id} key={p.id}>{`${p.code} ${p.name}`.trim()}</option>)}</select></label>
    {avis && <p role="status">{avis}</p>}
    {erreur && <p role="alert">{erreur}</p>}
    {projet && <>
      {ecrit && <SectionPliable key={`importer-${projet}`} nom="importer" titre={mot("importer")} resume={abrege(fichier?.name ?? mot("importer.resume"))} resultat={sansBordereau || undefined}><form onSubmit={importer}>
        <label>{mot("csv")}<input type="file" accept=".csv,text/csv" onChange={e => setFichier(e.target.files?.[0] ?? null)} /></label>
        <label>{mot("date")}<input type="date" value={date} required onChange={e => setDate(e.target.value)} /></label>
        <label>{mot("devise")}<input value={devise} required minLength={3} maxLength={3} pattern="[A-Z]{3}" onChange={e => setDevise(e.target.value.toUpperCase())} /></label>
        <button type="submit" disabled={!fichier || !date || devise.length !== 3 || charge}>{mot("charger-csv")}</button>
      </form></SectionPliable>}
      <SectionPliable key={`bordereau-${projet}`} nom="bordereau" titre={mot("bordereau")} alerte={projetLu === projet && !revision}
        resume={abrege(revisionLue ? mot("revision", { n: revisionLue.revision, date: jour(revisionLue.date), devise: revisionLue.devise }) : mot(sansBordereau ? "sans-bordereau" : "a-choisir"))}
        resultat={(projetLu === projet && !revision && !sansBordereau) || undefined}>
        <label>{mot("bordereau")}<select data-chiffrage-bordereau="" value={revision} disabled={charge} onChange={e => { effacerApercu(); setAffectations({}); setDetail(null); choisirRevision(e.target.value); }}>
          <option value="">{mot("choisir-bordereau")}</option>{bordereaux.map(b => <option key={b.revision} value={b.revision}>{mot("revision", { n: b.revision, date: jour(b.date), devise: b.devise })}</option>)}
        </select></label>
        {!bordereaux.length && <p>{mot("sans-bordereau")}</p>}
        {detail && <p>{mot("source", { date: jour(detail.date), devise: detail.devise })}</p>}
      </SectionPliable>
      {source ? <>
        <SectionPliable key={`quantites-${projet}`} nom="quantites" titre={mot("quantites")} alerte={refusMesure !== null} resume={resumeQuantites}
          resultat={refusMesure !== null ? mesure : aRetenir || undefined}>
        <p>{mot("version-source", { n: String(source.version) })}</p>
        <label>{mot("portee")}<select value={portee} data-chiffrage-portee="" disabled={charge} onChange={e => { effacerApercu(); porteeChoisie.current = true; choisirPortee(e.target.value as PorteeChiffrage); }}>
          {PORTEES_CHIFFRAGE.map(p => <option key={p} value={p}>{porteeNom(p)}</option>)}
        </select></label>
        {mesure === "encours" && <p role="status" data-chiffrage-mesure="encours">{mot("calcul-encours")}</p>}
        {refusMesure !== null && <p role="alert" data-chiffrage-mesure="refusee">{refusMesure} {mot("quantites-non-evaluees")} {passerAuMetreClasse
          ? <button type="button" disabled={charge} data-chiffrage-ouvrir-classe="" onClick={() => { effacerApercu(); porteeChoisie.current = true; choisirPortee("metre-classe"); }}>{mot("ouvrir-metre-classe")}</button>
          : typeof mesure === "object" && !mesure.tropDeLignes && <button type="button" disabled={charge} onClick={() => { effacerApercu(); setEssai(n => n + 1); }}>{mot("reessayer")}</button>}</p>}
        {sansLignes && <p data-chiffrage-sans-lignes="">{sansLignes}</p>}
        {detail && <datalist id={listeCodesId}>{detail.prix.map(p =>
          <option key={p.code} value={p.code} label={`${p.libelle} ${unite(p.unite)} ${montant(p.prixUnitaire, detail.devise)}`} />
        )}</datalist>}
        {detail && portee === "metre-classe" && a.length > 0 && <p data-chiffrage-libelle-aide="">{mot("libelle-partage-aide")}</p>}
        {detail && lignes.map((l, i) => {
          const x = affectations[l.id];
          if (l.classement) {
            const g = l.grandeurs[0];
            const evaluable = g?.quantite != null;
            const regroupe = l.classement;
            const ligneEvaluee = lignes.some(a => a.classement?.categorie === regroupe.categorie && !a.classement.horsQuantite);
            return <fieldset className="chiffrage-ligne" key={l.id} data-chiffrage-classe={l.id}>
              <legend translate="no">{l.libelle}</legend>
              <p><span translate="no">{regroupe.lot} / {regroupe.code}</span>
                {g && <><br />{evaluable ? `${formatMontantChiffrage(g.quantite!, NOMBRES)}\u00a0${unite(g.unite)}` : mot("non-evalue")}</>}
              </p>
              {l.motifsQuantite?.map(m => <p key={m} className="chiffrage-avis">{t(`planche.metre-classe.motif.${m}`)}</p>)}
              {!regroupe.horsQuantite || !ligneEvaluee ? <label className="chiffrage-case">
                <input type="checkbox" checked={!!x} disabled={charge} onChange={e => choisirClassement(l, e.target.checked)}/>{mot("retenir")}
              </label> : <p data-chiffrage-suit-classement="">{mot("suit-classement")}</p>}
              {x && <label>{mot("libelle-partage")}<input data-chiffrage-libelle={l.id} value={x.libellePartage ?? ""} disabled={charge} maxLength={200} onChange={e => changer(l, { ...x, libellePartage: e.target.value })} /></label>}
            </fieldset>;
          }
          return <fieldset key={l.id} className="chiffrage-ligne">
            <legend>{l.libelle || mot("poste", { type: mot("origine." + l.origine), n: String(i + 1) })}</legend>
            <label className="chiffrage-case"><input type="checkbox" disabled={charge} checked={!!x} onChange={e => changer(l, e.target.checked ? { id: l.id, unite: "", lot: "", code: null } : null)} />{mot("retenir")}</label>
            {x && <>
              <label>{mot("grandeur")}<select value={x.unite} disabled={charge} onChange={e => changer(l, { ...x, unite: e.target.value })}>
                <option value="">{mot("choisir-grandeur")}</option>{l.grandeurs.map(g => <option key={g.unite} value={g.unite}>{`${unite(g.unite)} ${g.quantite === null ? mot("non-evalue") : formatMontantChiffrage(g.quantite, NOMBRES)}`}</option>)}
              </select></label>
              <label>{mot("prix")}<input list={listeCodesId} value={x.code ?? ""} disabled={charge} maxLength={120}
                onChange={e => changer(l, { ...x, code: e.target.value || null })} /></label>
              <label>{mot("lot")}<input value={x.lot} disabled={charge} maxLength={120} onChange={e => changer(l, { ...x, lot: e.target.value })} /></label>
              <label>{mot("libelle-partage")}<input value={x.libellePartage ?? ""} disabled={charge} maxLength={200} onChange={e => changer(l, { ...x, libellePartage: e.target.value })} /></label>
            </>}
            {x?.unite === "m²" && l.motifsQuantite?.map(m => <p key={m} className="chiffrage-avis">{t(`planche.metre-classe.motif.${m}`)}</p>)}
          </fieldset>;
        })}
        </SectionPliable>
        <SectionPliable key={`coefficient-${projet}`} nom="coefficient" titre={mot("coefficient")} alerte={coefficientInvalide} resultat={coefficientInvalide || undefined}
          resume={abrege(!coefficient ? mot("coefficient.aucun") : coefficientInvalide ? mot("coefficient.a-completer") : `${formatMontantChiffrage(coefficient.valeur, NOMBRES)}, ${coefficient.motif}`)}>
        <label>{mot("coefficient")}<input inputMode="decimal" disabled={charge} value={valeurCoef} maxLength={25} onChange={e => { effacerApercu(); setValeurCoef(e.target.value); }} /></label>
        <label>{mot("motif")}<input disabled={charge} value={motifCoef} maxLength={240} onChange={e => { effacerApercu(); setMotifCoef(e.target.value); }} /></label>
        {coefficientInvalide && <p>{mot("coefficient-invalide")}</p>}
        </SectionPliable>
        <button type="button" disabled={charge || !brouillon || a.some(x => !x.unite)} onClick={() => { if (!brouillon) return; void action(async () => {
          setApercu(null); setConfirme(false); setApercu(await post<Apercu>(base + "/estimatifs/apercu", brouillon));
        }); }}>{mot("apercu")}</button>
      </> : <p>{mot("sans-source")}</p>}
      {apercu && <div data-chiffrage-apercu=""><SectionPliable nom="apercu" titre={mot("avant-partage")} resultat={apercu}
        resume={<><span>{montant(apercu.vue.calcul.total, apercu.vue.devise)}, </span><span>{couverture(apercu.vue.calcul.evalues, apercu.vue.calcul.nombre)}</span></>}>
        <p>{mot("perimetre-partage")}</p>
        {ecrit && apercu.lecteurs && <div data-chiffrage-lecteurs="">
          <strong>{mot("lecteurs", { n: String(apercu.lecteurs.length) })}</strong>
          {apercu.lecteurs.length === 0 ? <p>{mot("lecteurs.vide")}</p> : <ul>{apercu.lecteurs.map((l, i) => <li key={i}>{l.role === "support" ? mot("lecteurs.support")
            : <><span translate={l.nom ? "no" : undefined}>{l.nom ?? mot("lecteurs.sans-nom")}</span>, {mot("lecteurs.role." + l.role)}</>}</li>)}</ul>}
          <p>{mot("lecteurs.futurs")}</p>
          <p data-chiffrage-classement-part="">{apercu.horsBordereau?.length ? mot("classement-part-codes", { codes: apercu.horsBordereau.join(", ") }) : mot("classement-part")}</p>
        </div>}
        <Calcul vue={apercu.vue} />
        {ecrit && portee === "metre-classe" && !apercu.partageOuvert && <>
          <p className="chiffrage-avis" data-chiffrage-classe-desactive="">{mot("publication-classee-desactivee")}</p>
          <button type="button" disabled>{mot("partager")}</button>
        </>}
        {ecrit && (portee !== "metre-classe" || apercu.partageOuvert) && <>
          <label className="chiffrage-case"><input type="checkbox" checked={confirme} disabled={charge} onChange={e => setConfirme(e.target.checked)} />{mot(portee === "metre-classe" ? "confirmer-classe" : "confirmer")}</label>
          <button type="button" className="chiffrage-principal" disabled={!confirme || charge || !brouillon} onClick={() => { if (!brouillon) return; void action(async () => {
            await post(base + "/estimatifs", { brouillon, confirmation: true, empreinteApercu: apercu.empreinteApercu });
            effacerApercu(); setRelecture(n => n + 1); setAvis(mot("partage"));
          }); }}>{mot("partager")}</button>
        </>}
      </SectionPliable></div>}
      <SectionPliable key={`partages-${projet}`} nom="partages" titre={mot("partages")} resume={estimatifs.length === 0 ? mot("sans-partage") : estimatifs.length === 1 ? mot("partages.un") : mot("partages.nombre", { n: String(estimatifs.length) })}>
        {estimatifs.length === 0 && <p>{mot("sans-partage")}</p>}
        {estimatifs.map(e => <div key={e.id} data-chiffrage-partage={e.id}><SectionPliable nom={`partage-${e.id}`} titre={mot("partage-titre", { n: e.id, portee: porteeNom(e.portee) })}
          resume={<><span>{montant(e.calcul.total, e.devise)}, </span><span>{couverture(e.calcul.evalues, e.calcul.nombre)}</span></>}>
          <p>{mot("partage-le", { date: new Date(e.partageLe).toLocaleDateString(LOCALE) })}</p>
          <Calcul vue={e} />
          <button type="button" disabled={charge} data-chiffrage-export="" onClick={() => { void action(async () => {
            const r = await requeteChiffrage(base + "/estimatifs/" + encodeURIComponent(e.id) + "/csv");
            if (!r.ok || r.headers.get("Content-Type")?.split(";")[0] !== "text/csv") {
              throw new RefusChiffrage(r.status === 403 || r.status === 404 ? "export-indisponible" : "reseau");
            }
            telecharger(await r.blob(), `chiffrage-${e.id}.csv`);
          }); }}>{mot("export-csv")}</button>
          {!lecture && e.peutRetirer && (retirer !== e.id
            ? <button type="button" disabled={charge} onClick={() => setRetirer(e.id)}>{mot("retirer")}</button>
            : <div><p>{mot("retirer-note")}</p>
              <button type="button" disabled={charge} onClick={() => setRetirer(null)}>{mot("annuler")}</button>
              <button type="button" className="chiffrage-principal" disabled={charge} onClick={() => { void action(async () => {
                await api(base + "/estimatifs/" + encodeURIComponent(e.id), { method: "DELETE" });
                setEstimatifs(l => l.filter(x => x.id !== e.id)); setRetirer(null); setAvis(mot("retire"));
              }); }}>{mot("retirer-confirmer")}</button>
            </div>)}
        </SectionPliable></div>)}
      </SectionPliable>
    </>}
  </section>;
}
