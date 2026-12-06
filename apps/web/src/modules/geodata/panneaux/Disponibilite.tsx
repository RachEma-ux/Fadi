/**
 * Vue « Disponibilité » de l'onglet Source (programme « Source universelle », SU-4) : matrice territoire × sous-famille
 * calculée par le serveur à partir de la base (D-GD-29 : aucune taxonomie, source ni correspondance dans ce code).
 * Domaine → famille → sous-famille, repliables ; légende des états (motif + couleur + texte) ; fiche détaillée d'une
 * sous-famille (sources ordonnées, producteur, millésime, licence, droits, exploitation commerciale) ; emprises des
 * versions publiées concernées envoyées à la carte. Un état « inconnu » n'est jamais présenté comme une absence.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ETATS_DISPONIBILITE, LIBELLES_ETATS_DISPONIBILITE, LIBELLES_EXPLOITATION_COMMERCIALE, LIBELLES_MOTIFS_DISPONIBILITE, LIBELLES_USAGES, USAGES,
  type CelluleDisponibilite, type ComptesEtats, type EtatDisponibilite, type MatriceDisponibilite,
} from "@parcours/geodata-model";
import { api, type DisponibiliteRecue } from "../client";

export interface ZoneDisponibilite { readonly pays: string; readonly code: string | null; readonly rang: number | null }

const etatDroit = (e: string | undefined) => (e === "autorise" ? "autorisé" : e === "refuse" ? "refusé" : "non qualifié");
const lienHttps = (x: string | null) => { try { return x && new URL(x).protocol === "https:" ? x : null; } catch { return null; } };

function Pastille({ etat }: { etat: EtatDisponibilite | "hors-territoire" }) {
  return <span className="gd-dispo-pastille" data-etat={etat} aria-hidden="true" />;
}

/** Compteurs d'un niveau : nombre de sous-familles par état, jamais un pourcentage. */
function Comptes({ comptes }: { comptes: ComptesEtats }) {
  return <span className="gd-dispo-comptes">{ETATS_DISPONIBILITE.filter((e) => comptes[e] > 0).map((e) =>
    <span key={e} className="gd-dispo-compte" data-etat={e} title={LIBELLES_ETATS_DISPONIBILITE[e]}><Pastille etat={e} /><span className="sr-only">{LIBELLES_ETATS_DISPONIBILITE[e]}</span> <span>{comptes[e]}</span></span>)}</span>;
}

type Etat = { etat: "attente" } | { etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "pret"; r: DisponibiliteRecue };

export function Disponibilite({ zone, onEmprises }: {
  zone: ZoneDisponibilite | null; onEmprises: (emprises: readonly unknown[] | null) => void;
}) {
  const [etat, setEtat] = useState<Etat>({ etat: "attente" });
  const [reessai, setReessai] = useState(0);
  const [filtre, setFiltre] = useState<"" | EtatDisponibilite>("");
  const [choisie, setChoisie] = useState<string | null>(null);

  const pays = zone?.pays ?? null, code = zone?.code ?? null, rang = zone?.rang ?? null;
  useEffect(() => {
    if (!pays) { setEtat({ etat: "attente" }); return; }
    let vivant = true;
    setEtat({ etat: "chargement" });
    setChoisie(null);
    api.disponibilite(pays, code, rang)
      .then((r) => { if (vivant) setEtat({ etat: "pret", r }); })
      .catch((e: unknown) => { if (vivant) setEtat({ etat: "erreur", message: e instanceof Error ? e.message : "Erreur" }); });
    return () => { vivant = false; };
  }, [pays, code, rang, reessai]);

  const matrice = etat.etat === "pret" ? etat.r.matrice : null;
  const cellules = useMemo(() => new Map((matrice?.domaines ?? []).flatMap((d) => d.familles.flatMap((f) => f.cellules)).map((c) => [c.code, c])), [matrice]);
  const cellule = choisie ? cellules.get(choisie) ?? null : null;

  // Carte : emprises des versions publiées de la sous-famille ouverte ; rien sinon.
  useEffect(() => {
    if (!cellule || etat.etat !== "pret") { onEmprises(null); return; }
    const emprises = cellule.entrees.filter((e) => e.type === "publication" && e.etat !== "hors-territoire").map((e) => etat.r.emprises?.[e.ref]).filter((g) => !!g);
    onEmprises(emprises.length ? emprises : null);
  }, [cellule, etat, onEmprises]);
  useEffect(() => () => onEmprises(null), [onEmprises]);

  if (!zone) return <div className="gd-source-vide" data-gd-dispo-sans-territoire><p><strong>Aucun territoire sélectionné</strong></p><p>Choisissez un pays ou une unité dans la barre territoriale : la matrice se calcule pour ce territoire.</p></div>;
  if (etat.etat === "chargement" || etat.etat === "attente") return <p role="status">Calcul de la matrice…</p>;
  if (etat.etat === "erreur") return <div role="alert"><p>Impossible de calculer la matrice.</p><p>{etat.message}</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>;
  if (!matrice) return <div className="gd-source-vide" data-gd-dispo-vide><p><strong>Registre absent de la base</strong></p><p>La matrice se calcule à partir du registre universel chargé en base par la chaîne d’import ; l’interface n’en garde aucune copie.</p></div>;

  return <div className="gd-dispo" data-gd-dispo>
    <p><strong>Disponibilité pour</strong> <span translate="no" data-gd-dispo-territoire>{matrice.territoire.nom}</span></p>
    <p>Le territoire déclaré ne prouve pas la couverture locale.</p>
    {!etat.r.correspondances && <p role="note" data-gd-dispo-sans-correspondances>Correspondances des fiches absentes de la base : aucune donnée publiée n’est rattachée, aucun territoire déclaré n’est interprété.</p>}
    <ul className="gd-dispo-legende" aria-label="Légende des états">
      {ETATS_DISPONIBILITE.map((e) => <li key={e} data-etat={e}><Pastille etat={e} /> <span>{LIBELLES_ETATS_DISPONIBILITE[e]}</span> <span className="gd-dispo-nombre" data-gd-dispo-total={e}>{matrice.totaux[e]}</span></li>)}
    </ul>
    <p className="gd-dispo-note">Nombre de sous-familles par état ; aucun pourcentage n’est calculé.</p>
    <label>Afficher<select value={filtre} onChange={(e) => setFiltre(e.target.value as typeof filtre)} data-gd-dispo-filtre>
      <option value="">Tous les états</option>
      {ETATS_DISPONIBILITE.map((e) => <option key={e} value={e}>{LIBELLES_ETATS_DISPONIBILITE[e]}</option>)}
    </select></label>
    {cellule && <FicheSousFamille cellule={cellule} matrice={matrice} onFermer={() => setChoisie(null)} />}
    <div className="gd-dispo-arbre">
      {matrice.domaines.map((d) => {
        const familles = d.familles.map((f) => ({ f, cs: f.cellules.filter((c) => !filtre || c.etat === filtre) })).filter((x) => x.cs.length);
        if (!familles.length) return null;
        return <details key={d.code} data-gd-dispo-domaine={d.code}>
          <summary><span translate="no">{d.code} — {d.nom}</span> <Comptes comptes={d.comptes} /></summary>
          {familles.map(({ f, cs }) => <details key={f.code} className="gd-dispo-famille" data-gd-dispo-famille={f.code}>
            <summary><span translate="no">{f.code} — {f.nom}</span> <Comptes comptes={f.comptes} /></summary>
            <ul className="gd-dispo-cellules">{cs.map((c) => <li key={c.code}>
              <button type="button" aria-pressed={choisie === c.code} onClick={() => setChoisie(c.code)} data-gd-dispo-sous-famille={c.code} data-etat={c.etat}>
                <Pastille etat={c.etat} /> <span translate="no">{c.code} — {c.nom}</span> <span className="gd-dispo-etat">{LIBELLES_ETATS_DISPONIBILITE[c.etat]}</span>
              </button>
            </li>)}</ul>
          </details>)}
        </details>;
      })}
    </div>
  </div>;
}

function FicheSousFamille({ cellule, matrice, onFermer }: { cellule: CelluleDisponibilite; matrice: MatriceDisponibilite; onFermer: () => void }) {
  return <section className="gd-dispo-fiche" aria-label="Fiche de la sous-famille" data-gd-dispo-fiche={cellule.code}>
    <h3><span translate="no">{cellule.code} — {cellule.nom}</span></h3>
    <p><Pastille etat={cellule.etat} /> <strong>{LIBELLES_ETATS_DISPONIBILITE[cellule.etat]}</strong></p>
    {!cellule.entrees.length && <p>Aucune source n’est répertoriée pour cette sous-famille : sa disponibilité est inconnue, pas absente.</p>}
    {cellule.etat === "aucun" && cellule.entrees.length > 0 && <p>Aucune source répertoriée ne couvre ce territoire : la disponibilité y est inconnue, pas absente.</p>}
    {cellule.entrees.some((e) => e.type === "publication" && e.etat !== "hors-territoire") && <p>Emprises des données publiées affichées sur la carte.</p>}
    <ol className="gd-dispo-sources">
      {cellule.entrees.map((e) => {
        const p = e.type === "publication" ? matrice.publications[e.ref] : undefined;
        const s = e.type === "registre" ? matrice.sources[e.ref] : undefined;
        const droits = p?.droits ?? s?.droits;
        const commercial = p?.commercial ?? s?.commercial;
        const url = lienHttps(s?.urlDocumentaire ?? null);
        return <li key={`${e.type}-${e.ref}`} data-gd-dispo-entree={e.ref} data-etat={e.etat}>
          <p><Pastille etat={e.etat} /> <strong translate="no">{p ? p.titre : s ? `${s.producteur} — ${s.jeuOuService}` : e.ref}</strong></p>
          <dl>
            <dt>Nature</dt><dd>{p ? "Donnée publiée dans Fadi" : "Registre documentaire"}</dd>
            <dt>État</dt><dd>{LIBELLES_ETATS_DISPONIBILITE[e.etat]}</dd>
            <dt>Motif</dt><dd>{LIBELLES_MOTIFS_DISPONIBILITE[e.motif]}</dd>
            <dt>Producteur</dt><dd translate="no">{p?.producteur ?? s?.producteur}</dd>
            <dt>Millésime</dt><dd translate={p?.millesime ? "no" : undefined}>{p?.millesime ?? "non évalué"}</dd>
            {p && <><dt>Version de données</dt><dd translate="no">{p.libelleVersion}</dd></>}
            <dt>Licence</dt><dd translate="no">{p?.licence ?? s?.licenceIndicative}</dd>
            {s && <><dt>Territoire déclaré</dt><dd translate="no">{s.territoireDeclare}</dd><dt>Niveau de preuve</dt><dd translate="no">{s.niveauPreuve}</dd></>}
            {e.justification && <><dt>Rattachement</dt><dd translate="no">{e.justification}</dd></>}
            {commercial && <><dt>Usage commercial</dt><dd data-gd-dispo-commercial={commercial.etat}>{LIBELLES_EXPLOITATION_COMMERCIALE[commercial.motif]}</dd></>}
            {droits && <><dt>Droits par usage</dt><dd><ul className="gd-droits">{USAGES.map((u) => <li key={u} data-droit={droits[u]}>{LIBELLES_USAGES[u]} : {etatDroit(droits[u])}</li>)}</ul></dd></>}
          </dl>
          {url && <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Voir la documentation</a>}
        </li>;
      })}
    </ol>
    <button type="button" onClick={onFermer}>Fermer la fiche</button>
  </section>;
}
