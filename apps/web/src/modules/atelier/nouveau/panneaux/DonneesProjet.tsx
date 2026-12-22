/**
 * O60 / O61 — outils de l'inspecteur « Importer un catalogue sourcé » et « Famille de pièces » (maquette visée le
 * 22.12.2026). Sections pliées avec icône et résumé ; aucune valeur fournie par Fadi : le catalogue vient du fichier
 * (source, édition, page sur chaque ligne, D-180), la famille des paramètres saisis. Une commande par geste, annulable.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DOMAINES_CATALOGUE, ENTETES_CATALOGUE, FICHIER_GABARIT, modeleCatalogueVide, type Commande, type DomaineCatalogue, type ModeleAtelier, type ParamsFamille } from "@parcours/atelier-model";
import { Icon, type IconName } from "../../../../components/Icon";
import { NOMBRES } from "../../../../lib/i18n";
import { type EtatUi } from "../etat-ui";
import {
  cataloguesDuProjet, construireFamille, ecartEnClair, effetsTailleActive, famillesDuProjet, LIBELLES_DOMAINE, libelleColonne, lireCatalogue, REFUS_MONTRES, saisieDepuis,
  valeursDesTailles, type FamilleSaisie, type LectureCatalogue, type MotifFamille,
} from "./donnees-projet-ops";
import "./donnees-projet.css";

type OnCommandes = ((commandes: Commande[], label: string) => void) | undefined;
interface Props { etat: ModeleAtelier; ui: EtatUi; readOnly: boolean; onCommandes?: OnCommandes }
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
const fmt = (v: number) => v.toLocaleString(NOMBRES, { maximumFractionDigits: 3 });

/** Section pliée de l'inspecteur : icône, titre, résumé d'une ligne. */
function Section({ icone, titre, resume, ouverte = false, enfants, attr }: { icone: IconName; titre: string; resume: ReactNode; ouverte?: boolean; enfants: ReactNode; attr: string }) {
  return (
    <details className="dp-section" open={ouverte} {...{ [attr]: "" }}>
      <summary><Icon name="chevron-right" size={16} className="dp-chevron" /><Icon name={icone} /><span className="dp-titres"><span className="dp-titre">{titre}</span><span className="dp-resume">{resume}</span></span></summary>
      <div className="dp-corps">{enfants}</div>
    </details>
  );
}

/** Les deux outils ; une seule ligne d'insertion dans l'inspecteur. */
export function OutilsDonneesProjet(p: Props) {
  if (p.ui.outil === "catalogue-source") return <OutilCatalogueSource {...p} />;
  if (p.ui.outil === "famille-pieces") return <OutilFamillePieces {...p} />;
  return null;
}

// ——— O60 : importer un catalogue sourcé ———

export function OutilCatalogueSource({ etat, readOnly, onCommandes }: Props) {
  const [domaine, setDomaine] = useState<DomaineCatalogue>("structure");
  const [nom, setNom] = useState("");
  const [fichier, setFichier] = useState<{ nom: string; texte: string; lecture: LectureCatalogue } | null>(null);
  const [importe, setImporte] = useState<string | null>(null);
  const cats = cataloguesDuProjet(etat);
  const rapport = fichier?.lecture.etat === "lu" ? fichier.lecture.rapport : null;
  const refus = rapport?.refus ?? [];
  const pret = !!rapport && rapport.importable && rapport.retenues.length > 0 && !!nom.trim();
  const telechargerModele = () => {
    const url = URL.createObjectURL(new Blob([modeleCatalogueVide(domaine)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = FICHIER_GABARIT[domaine]; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const choisir = async (f: File | undefined) => {
    if (!f) return;
    const texte = await f.text();
    setImporte(null);
    setFichier({ nom: f.name, texte, lecture: lireCatalogue(texte) });
    if (!nom.trim()) setNom(f.name.replace(/\.[^.]+$/, ""));
  };
  const importer = () => {
    if (!onCommandes || !pret || !fichier) return;
    onCommandes([{ type: "catalogue.importer", params: { nom: nom.trim(), csv: fichier.texte, ontologie: domaine } }], `Catalogue ${nom.trim()}`);
    setImporte(nom.trim());
    setFichier(null);
    setNom("");
  };
  const resumeFichier = !fichier ? "Aucun fichier choisi" : fichier.lecture.etat === "entete" ? "Fichier refusé" : refus.length ? `${refus.length} ligne${refus.length > 1 ? "s" : ""} refusée${refus.length > 1 ? "s" : ""}` : `${rapport!.retenues.length} ligne${rapport!.retenues.length > 1 ? "s" : ""} retenue${rapport!.retenues.length > 1 ? "s" : ""}`;
  const colonnesApercu = rapport ? rapport.colonnes : [];
  return (
    <section className="dp-outil" aria-label="Importer un catalogue sourcé" data-outil-catalogue-source>
      <Section icone="studio-catalog" titre="Catalogue à importer" resume={<><span>{LIBELLES_DOMAINE[domaine]}</span><span> · </span><span>{resumeFichier}</span></>} ouverte enfants={<>
        <label className="dp-champ"><span>Domaine</span>
          <select value={domaine} onChange={(e) => setDomaine(e.target.value as DomaineCatalogue)} data-catalogue-domaine>{DOMAINES_CATALOGUE.map((d) => <option key={d} value={d}>{LIBELLES_DOMAINE[d]}</option>)}</select></label>
        <label className="dp-champ"><span>Nom du catalogue</span>
          <input value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} onKeyDown={stop} data-catalogue-nom /></label>
        <p className="dp-consigne" data-catalogue-consigne>Chaque ligne porte sa source, son édition (date) et sa page : colonnes « source », « edition » et « page ». Fadi ne fournit aucune valeur.</p>
        <p className="dp-consigne"><span>Colonnes du modèle :</span> <span translate="no">{ENTETES_CATALOGUE[domaine].join(" ; ")}</span></p>
        <div className="dp-boutons">
          <button type="button" onClick={telechargerModele} data-catalogue-modele><Icon name="file" />Télécharger un modèle vide</button>
          <label className="dp-bouton" data-catalogue-choisir><Icon name="upload" /><span>Choisir le fichier</span>
            <input type="file" accept=".csv,text/csv" disabled={readOnly} onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = ""; }} data-catalogue-fichier /></label>
        </div>
        {fichier && <p className="dp-fichier"><Icon name="file" size={16} /><span translate="no">{fichier.nom}</span></p>}
        {importe && <p className="dp-ok" role="status" data-catalogue-importe><Icon name="circle-check" /><span><span>Catalogue importé :</span> <span translate="no">{importe}</span><span>. « Annuler » le retire.</span></span></p>}
      </>} attr="data-catalogue-section-fichier" />
      {fichier?.lecture.etat === "entete" && (
        <div className="dp-erreur" role="alert" data-catalogue-entete>
          <Icon name="circle-x" />
          <span>{fichier.lecture.fichierVide ? <span>Le fichier est vide.</span> : <><span>Première ligne : il manque la colonne</span> <b>{libelleColonne(fichier.lecture.colonne ?? "")}</b><span>. Partez du modèle vide.</span></>}</span>
        </div>
      )}
      {rapport && refus.length > 0 && (
        <div className="dp-erreur" role="alert" data-catalogue-refus={refus.length}>
          <Icon name="circle-x" />
          <div>
            <p><b>Catalogue refusé : rien n'est importé.</b></p>
            <p><span>Lignes fautives :</span> <span>{refus.length}</span><span>, sur</span> <span>{rapport.lignes}</span><span>.</span>{refus.length > REFUS_MONTRES && <> <span>Les 20 premières :</span></>}</p>
            <ul className="dp-refus">
              {refus.slice(0, REFUS_MONTRES).map((r) => (
                <li key={r.ligne} data-catalogue-refus-ligne={r.ligne}>
                  <span className="dp-refus-tete"><span>Ligne</span> <span>{r.ligne}</span></span>
                  <span className="dp-refus-motif">{r.ecarts.map((e, k) => <span key={k}>{k > 0 && <span> · </span>}{ecartEnClair(e).map((m, j) => "texte" in m ? <span key={j}>{j > 0 ? " " : ""}{m.texte}</span> : <span key={j} translate="no">{` ${m.valeur}`}</span>)}</span>)}</span>
                  <span className="dp-refus-cellules" translate="no">{r.cellules.join(" ; ")}</span>
                </li>
              ))}
            </ul>
            <p>Corrigez le fichier, puis choisissez-le à nouveau.</p>
          </div>
        </div>
      )}
      {rapport && rapport.retenues.length > 0 && (
        <Section icone="search" titre="Aperçu du fichier" resume={<><span>{rapport.retenues.length}</span><span> lignes retenues · source et édition citées</span></>} ouverte={!refus.length} attr="data-catalogue-apercu" enfants={
          <div className="dp-tableau-defile">
            <table className="dp-tableau">
              <thead><tr><th>Ligne</th>{colonnesApercu.map((c) => <th key={c}>{libelleColonne(c)}</th>)}</tr></thead>
              <tbody translate="no">{rapport.retenues.slice(0, 5).map((l) => <tr key={l.numero}><td>{l.numero}</td>{colonnesApercu.map((c) => <td key={c}>{l.valeurs[c] === null ? "—" : typeof l.valeurs[c] === "number" ? fmt(l.valeurs[c] as number) : String(l.valeurs[c])}</td>)}</tr>)}</tbody>
            </table>
            {rapport.retenues.length > 5 && <p className="dp-consigne"><span>Les 5 premières lignes, sur</span> <span>{rapport.retenues.length}</span><span>.</span></p>}
          </div>} />
      )}
      <div className="dp-boutons dp-pied">
        <button type="button" className="dp-principal" disabled={readOnly || !onCommandes || !pret} onClick={importer} data-catalogue-importer><Icon name="check" />Importer</button>
      </div>
      <Section icone="book" titre="Catalogues du projet" resume={cats.length ? <><span>{cats.length}</span><span>{cats.length > 1 ? " catalogues" : " catalogue"}</span></> : "Aucun catalogue importé"} attr="data-catalogue-liste" enfants={
        cats.length ? <ul className="dp-liste">{cats.map((c) => {
          const lignes = (c.params as { lignes?: { source: { source: string; edition: string } }[] }).lignes ?? [];
          const dom = (c.params as { ontologie?: string | null }).ontologie as DomaineCatalogue | null;
          const sources = [...new Set(lignes.map((l) => `${l.source.source}, ${l.source.edition}`))];
          return <li key={c.id}><b translate="no">{c.nom}</b><span>{dom && LIBELLES_DOMAINE[dom] ? LIBELLES_DOMAINE[dom] : "Domaine non déclaré"}</span><span><span>{lignes.length}</span><span> lignes</span></span><span className="dp-consigne" translate="no">{sources.slice(0, 2).join(" ; ")}{sources.length > 2 ? " …" : ""}</span></li>;
        })}</ul> : <p className="dp-consigne">Aucun catalogue importé.</p>} />
    </section>
  );
}

// ——— O61 : famille de pièces ———

const VIDE: FamilleSaisie = { nom: "", parametres: [{ nom: "", expression: "", unite: "" }], tailles: [], active: null };

function MotifEnClair({ m }: { m: MotifFamille }) {
  const n = (x: string) => <b translate="no">{x}</b>;
  switch (m.code) {
    case "nom-famille": return <span>Donnez un nom à la famille.</span>;
    case "nom-parametre": return <><span>Nom de paramètre</span> {n(m.nom || "—")}<span> : lettres sans accent, chiffres et « _ », sans espace.</span></>;
    case "double": return <><span>Deux paramètres portent le nom</span> {n(m.nom)}<span>.</span></>;
    case "formule-vide": return <>{n(m.nom)}<span> : saisissez une valeur ou une formule.</span></>;
    case "taille-sans-nom": return <span>Chaque taille a besoin d'un nom.</span>;
    case "taille-double": return <><span>Deux tailles portent le nom</span> {n(m.nom)}<span>.</span></>;
    case "valeur": return <><span>Taille</span> {n(m.taille)}<span>, </span>{n(m.parametre)}<span> : </span><b translate="no">{`« ${m.brut} »`}</b><span> n'est pas un nombre.</span></>;
    case "boucle": return <><span>Les formules se citent en boucle :</span> {n(m.chemin)}<span>.</span></>;
    case "inconnu": return <><span>La formule de</span> {n(m.parametre)} <span>cite</span> {n(m.cite)}<span>, qui n'est pas un paramètre de la famille.</span></>;
    case "division": return <><span>La formule de</span> {n(m.parametre)} <span>divise par zéro.</span></>;
    case "illisible": return <><span>La formule de</span> {n(m.parametre)} <span>n'est pas lisible : nombres, noms de paramètres, + − * / et parenthèses.</span></>;
  }
}

export function OutilFamillePieces({ etat, readOnly, onCommandes }: Props) {
  const familles = famillesDuProjet(etat);
  const [familleId, setFamilleId] = useState<string>("");
  const [saisie, setSaisie] = useState<FamilleSaisie>(VIDE);
  const [message, setMessage] = useState<string | null>(null);
  const existante = familleId ? etat.definitions[familleId] : undefined;
  useEffect(() => {
    setSaisie(existante ? saisieDepuis(existante.nom, existante.params as unknown as ParamsFamille) : VIDE);
    setMessage(null);
    // Une autre famille choisie, ou la même rechargée après « Annuler » : la saisie repart du modèle.
  }, [familleId, existante?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const construite = useMemo(() => construireFamille(saisie), [saisie]);
  const valeurs = useMemo(() => valeursDesTailles(construite.ok ? construite.params : null), [construite]);
  const unite = (p: string) => saisie.parametres.find((x) => x.nom.trim() === p)?.unite.trim() ?? "";
  const activeAvant = existante ? ((existante.params as unknown as ParamsFamille).active ?? null) : null;
  const effets = existante && saisie.active !== activeAvant ? effetsTailleActive(etat, existante.id) : null;
  const maj = (f: (s: FamilleSaisie) => FamilleSaisie) => { setSaisie(f); setMessage(null); };
  const enregistrer = () => {
    if (!onCommandes || !construite.ok) return;
    onCommandes([{ type: "famille.definir", params: { ...(existante ? { id: existante.id } : {}), nom: saisie.nom.trim(), parametres: construite.params.parametres, configurations: construite.params.configurations, active: construite.params.active } }], `Famille ${saisie.nom.trim()}`);
    setMessage(saisie.nom.trim());
  };
  const noms = saisie.parametres.map((p) => p.nom.trim()).filter(Boolean);
  return (
    <section className="dp-outil" aria-label="Famille de pièces" data-outil-famille-pieces>
      <label className="dp-champ"><span>Famille</span>
        <select value={familleId} onChange={(e) => setFamilleId(e.target.value)} data-famille-choix>
          <option value="">Nouvelle famille</option>
          {familles.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
        </select></label>
      <label className="dp-champ"><span>Nom de la famille</span><input value={saisie.nom} maxLength={80} onChange={(e) => maj((s) => ({ ...s, nom: e.target.value }))} onKeyDown={stop} data-famille-nom /></label>
      <Section icone="studio-property-set" titre="Paramètres" resume={noms.length ? <span translate="no">{noms.join(" · ")}</span> : "Aucun paramètre"} ouverte={!existante} attr="data-famille-parametres" enfants={<>
        <p className="dp-consigne">Une valeur (25) ou une formule qui cite d'autres paramètres (a * 2). L'unité est celle que vous saisissez.</p>
        {saisie.parametres.map((p, i) => (
          <div className="dp-ligne-parametre" key={i} data-famille-parametre={i}>
            <label className="dp-champ"><span>Nom</span><input value={p.nom} maxLength={40} onChange={(e) => maj((s) => ({ ...s, parametres: s.parametres.map((q, k) => (k === i ? { ...q, nom: e.target.value } : q)) }))} onKeyDown={stop} data-famille-parametre-nom /></label>
            <label className="dp-champ"><span>Valeur ou formule</span><input value={p.expression} maxLength={120} onChange={(e) => maj((s) => ({ ...s, parametres: s.parametres.map((q, k) => (k === i ? { ...q, expression: e.target.value } : q)) }))} onKeyDown={stop} data-famille-parametre-formule /></label>
            <label className="dp-champ dp-unite"><span>Unité</span><input value={p.unite} maxLength={12} onChange={(e) => maj((s) => ({ ...s, parametres: s.parametres.map((q, k) => (k === i ? { ...q, unite: e.target.value } : q)) }))} onKeyDown={stop} data-famille-parametre-unite /></label>
            <button type="button" className="dp-icone" aria-label="Retirer le paramètre" title="Retirer le paramètre" onClick={() => maj((s) => ({ ...s, parametres: s.parametres.filter((_, k) => k !== i) }))} data-famille-parametre-retirer><Icon name="studio-delete" /></button>
          </div>
        ))}
        <button type="button" onClick={() => maj((s) => ({ ...s, parametres: [...s.parametres, { nom: "", expression: "", unite: "" }] }))} data-famille-parametre-ajouter><Icon name="plus" />Ajouter un paramètre</button>
      </>} />
      <Section icone="studio-component" titre="Tailles" resume={saisie.tailles.length ? <><span>{saisie.tailles.length}</span><span>{saisie.tailles.length > 1 ? " tailles" : " taille"}</span>{saisie.active && <><span> · active :</span> <span translate="no">{saisie.active}</span></>}</> : "Aucune taille"} ouverte attr="data-famille-tailles" enfants={<>
        <p className="dp-consigne">Une case vide prend la valeur ou la formule du paramètre ; la valeur calculée s'affiche à côté.</p>
        <div className="dp-tableau-defile">
          <table className="dp-tableau dp-tailles">
            <thead><tr><th>Active</th><th>Taille</th>{noms.map((n) => <th key={n} translate="no">{n}</th>)}<th><span className="dp-invisible">Retirer</span></th></tr></thead>
            <tbody>{saisie.tailles.map((t, i) => (
              <tr key={i} data-famille-taille={t.nom}>
                <td><label className="dp-radio" aria-label={`Taille active : ${t.nom || i + 1}`}><input type="radio" name="famille-active" checked={!!t.nom.trim() && saisie.active === t.nom.trim()} onChange={() => maj((s) => ({ ...s, active: t.nom.trim() || null }))} data-famille-taille-active /></label></td>
                <td><input className="dp-court" value={t.nom} maxLength={30} aria-label="Nom de la taille" onChange={(e) => maj((s) => ({ ...s, active: s.active === t.nom.trim() ? e.target.value.trim() || null : s.active, tailles: s.tailles.map((q, k) => (k === i ? { ...q, nom: e.target.value } : q)) }))} onKeyDown={stop} data-famille-taille-nom /></td>
                {noms.map((n) => {
                  const calc = valeurs?.[t.nom.trim()]?.[n];
                  const saisi = t.valeurs[n] ?? "";
                  return <td key={n}><span className="dp-valeur">
                    <input className="dp-court" value={saisi} inputMode="decimal" aria-label={`${n}, taille ${t.nom}`} placeholder={calc !== undefined ? fmt(calc) : ""} onChange={(e) => maj((s) => ({ ...s, tailles: s.tailles.map((q, k) => (k === i ? { ...q, valeurs: { ...q.valeurs, [n]: e.target.value } } : q)) }))} onKeyDown={stop} data-famille-valeur={n} />
                    <span className="dp-calcule" data-famille-calcule={n}>{calc !== undefined ? `${saisi.trim() ? "" : "= "}${fmt(calc)}${unite(n) ? ` ${unite(n)}` : ""}` : unite(n)}</span>
                  </span></td>;
                })}
                <td><button type="button" className="dp-icone" aria-label="Retirer la taille" title="Retirer la taille" onClick={() => maj((s) => ({ ...s, active: s.active === t.nom.trim() ? null : s.active, tailles: s.tailles.filter((_, k) => k !== i) }))} data-famille-taille-retirer><Icon name="studio-delete" /></button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <button type="button" onClick={() => maj((s) => ({ ...s, tailles: [...s.tailles, { nom: "", valeurs: {} }] }))} data-famille-taille-ajouter><Icon name="plus" />Ajouter une taille</button>
      </>} />
      {!construite.ok && (saisie.nom.trim() || noms.length > 0) && <p className="dp-erreur" role="alert" data-famille-motif={construite.motif.code}><Icon name="circle-x" /><span><MotifEnClair m={construite.motif} /></span></p>}
      {effets && <p className="dp-attention" role="note" data-famille-effets={effets.pieces}><Icon name="info" /><span>
        {effets.pieces > 0 ? <><span>Pièces posées qui changent :</span> <b>{effets.pieces}</b><span>.</span></> : <span>Aucune pièce posée ne dépend de cette famille.</span>}
        {effets.regles > 0 && <> <span>Règles de la famille rejugées :</span> <b>{effets.regles}</b><span>.</span></>}
      </span></p>}
      {message && <p className="dp-ok" role="status" data-famille-enregistree><Icon name="circle-check" /><span><span>Famille enregistrée :</span> <span translate="no">{message}</span><span>. « Annuler » revient en arrière.</span></span></p>}
      <div className="dp-boutons dp-pied">
        <button type="button" className="dp-principal" disabled={readOnly || !onCommandes || !construite.ok} onClick={enregistrer} data-famille-enregistrer><Icon name="studio-save" />Enregistrer la famille</button>
      </div>
    </section>
  );
}
