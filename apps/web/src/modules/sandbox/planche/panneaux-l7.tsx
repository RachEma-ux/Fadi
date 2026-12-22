/**
 * Cas 2 du catalogue, lot 7 (27 novembre 2026) : panneaux des versions, selon les maquettes acceptées le 27 novembre.
 * - « Versions et jalons » : statut et indice de révision, version courante, jalons figés pliés par jour, ouverts en
 *   lecture ou restaurés, variantes dérivées, registre des émissions et partages (n° 38, 40, 62, 76) ;
 * - « Comparer » : deux états, objets ajoutés, supprimés et modifiés, surlignage dans la vue 3D (n° 33, 41, 48) ;
 * - « Brouillon » : essai sans toucher l'original, puis appliquer, garder comme variante ou abandonner (n° 73, 76) ;
 * - « Fiche du projet » : saisie une fois, reprise dans les pièces émises (n° 109).
 * Aucune donnée : tout vient de la Planche, de ses jalons ou de la saisie ; un champ vide reste « non renseigné ».
 */
import { useEffect, useState } from "react";
import { CHAMPS_FICHE, empreinteCourte, secondTemps, texteAltitudeZero, type ChampFiche, type Comparaison, type Emission, type FicheProjet, type Jalon, type ObjetCompare, type Revision } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { LANGUE_INTERFACE, t, tn, type CleMessage } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_VERSION, type Disponibilite, type IdCommandeVersion } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { formaterTaille } from "./informations-planche";
import type { SortJalon } from "./planches-client";
import { heureJalon, jalonsParJour, restaurationOccupee, type EtatRestauration, type OffreRestauration } from "./restauration-jalon";
import { SectionPliable } from "./section-pliable";
import "./versions-jalons.css";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const commande = (id: IdCommandeVersion) => COMMANDES_VERSION.find((c) => c.id === id)!;
const dateCourte = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
export { dateCourte as dateVersion };

/** Raccourci affiché dans le titre d'un panneau du lot 7 (maquettes : « Versions et jalons  Ctrl+Maj+Espace, V »). */
export const RACCOURCI_PANNEAU_L7: Readonly<Record<string, string>> = {
  "versions-jalons": commande("versions").raccourci,
  comparer: commande("comparer").raccourci,
  brouillon: commande("brouillon").raccourci,
  "fiche-projet": commande("fiche-projet").raccourci,
};

/** Bouton d'une commande du lot 7 : libellé, raccourci en info-bulle, motif d'indisponibilité. */
/** `decrit` : identifiant du motif écrit sous le bouton. */
function BoutonVersion({ id, libelle, d, onClick, principal = false, attribut, decrit }: { id: IdCommandeVersion; libelle: string; d: Disponibilite; onClick: () => void; principal?: boolean; attribut: string; decrit?: string }) {
  const c = commande(id);
  return (
    <button
      type="button"
      className={principal ? "planche-bouton-principal" : undefined}
      disabled={!d.disponible}
      title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`}
      aria-keyshortcuts={c.raccourci.replace(/Maj/g, "Shift").replace(/Espace/g, "Space").replace(/, /g, " ")}
      aria-describedby={decrit && d.motif ? decrit : undefined}
      onClick={onClick}
      {...{ [attribut]: "" }}
    >
      <Pictogramme picto={c.picto} /> {libelle} {principal && <small className="planche-versions-raccourci-bouton">{afficherRaccourci(secondTemps(c.raccourci) ?? c.raccourci)}</small>}
    </button>
  );
}

export interface VarianteAffichee {
  readonly id: string;
  readonly nom: string;
  readonly jalon: string | null;
  readonly creeA: string;
}

const MOTIF_SORT: Readonly<Record<Exclude<SortJalon, "range">, CleMessage>> = {
  taille: "planche.version.jalon-sort.taille",
  refus: "planche.version.jalon-sort.refus",
  attente: "planche.version.jalon-sort.attente",
  ailleurs: "planche.version.jalon-sort.ailleurs",
};
const SortDuJalon = ({ sort }: { sort: SortJalon | undefined }) =>
  sort && sort !== "range" ? <small className="planche-versions-sort" data-planche-versions-sort={sort}>{t(MOTIF_SORT[sort])}</small> : null;

/** Version courante, telle que le serveur la rend ; `taille` : `null` tant qu'elle n'est pas lue. */
export interface VersionCourante {
  readonly numero: number;
  readonly date: string;
  readonly taille: number | null;
}

const altitudeZero = (v: number | null) => (v === null ? t("planche.version.restaurer.zero-absent") : t("planche.version.restaurer.zero-valeur", { valeur: texteAltitudeZero(v, LANGUE_INTERFACE === "en" ? "." : ",") }));

/** Restauration d'un jalon : confirmation, refus ou résultat. Les noms saisis ne sont jamais traduits. */
function CarteRestauration({ etat, onConfirmer, onFermer }: { etat: EtatRestauration; onConfirmer: () => void; onFermer: () => void }) {
  const nom = etat.jalon.nom;
  if (etat.phase === "faite") {
    return (
      <div className="planche-restauration" role="status" data-planche-restauration="faite">
        <b translate="no"><IconeSandbox nom="coche" /> <span>{t("planche.version.restaurer.faite", { nom })}</span></b>
        <p translate="no">{t(etat.cree ? "planche.version.restaurer.faite.garde" : "planche.version.restaurer.faite.garde-deja", { garde: etat.garde.nom })}</p>
        <p>{t("planche.version.restaurer.faite.annuler", { raccourci: afficherRaccourci("Ctrl+Z") })}</p>
      </div>
    );
  }
  if (etat.phase === "echec") {
    return (
      <div className="planche-restauration est-refus" role="alert" data-planche-restauration="echec">
        <b><IconeSandbox nom="constatAttention" /> <span>{t("planche.version.restaurer.echec")}</span></b>
        <p>{t(`planche.version.restaurer.echec.${etat.cause}`)}</p>
        <div className="planche-restauration-choix">
          <button type="button" onClick={onFermer} disabled={etat.occupe} data-planche-restauration-annuler>{t("planche.version.restaurer.annuler")}</button>
          <button type="button" onClick={onConfirmer} disabled={etat.occupe} data-planche-restauration-confirmer>{t("planche.version.restaurer.reessayer")}</button>
        </div>
      </div>
    );
  }
  if (etat.identique) {
    return (
      <div className="planche-restauration" role="status" data-planche-restauration="identique">
        <p translate="no">{t("planche.version.restaurer.identique", { nom })}</p>
        <button type="button" onClick={onFermer} data-planche-restauration-annuler>{t("planche.version.restaurer.fermer")}</button>
      </div>
    );
  }
  return (
    <div className="planche-restauration" role="group" aria-label={t("planche.version.restaurer.question", { nom })} data-planche-restauration="question">
      <b translate="no">{t("planche.version.restaurer.question", { nom })}</b>
      <p translate="no" data-planche-restauration-garde>{etat.garde ? t("planche.version.restaurer.garde-deja", { garde: etat.garde.nom }) : t("planche.version.restaurer.garde")}</p>
      <p translate="no">{t("planche.version.restaurer.effet", { nom })}</p>
      {etat.zero && <p translate="no" data-planche-restauration-zero>{t("planche.version.restaurer.zero", { projet: altitudeZero(etat.zero.projet), jalon: altitudeZero(etat.zero.jalon) })}</p>}
      <div className="planche-restauration-choix">
        <button type="button" onClick={onFermer} disabled={etat.occupe} data-planche-restauration-annuler>{t("planche.version.restaurer.annuler")}</button>
        <button type="button" className="est-principal" onClick={onConfirmer} disabled={etat.occupe} autoFocus data-planche-restauration-confirmer>{t("planche.version.restaurer.confirmer")}</button>
      </div>
    </div>
  );
}

export function PanneauVersions({
  revision,
  statuts,
  onRevision,
  lecture,
  courante,
  jalons,
  sorts = null,
  choisi,
  onChoisir,
  onPoserJalon,
  onDeriver,
  lu,
  onLire,
  offre,
  restauration,
  onRestaurer,
  onConfirmerRestauration,
  onFermerRestauration,
  variantes,
  emissions,
  onDestinataire,
  origine,
  onOuvrirOrigine,
  disponibilite,
}: {
  revision: Revision | null;
  statuts: readonly string[];
  onRevision: (r: Revision) => void;
  lecture: boolean;
  /** `null` : le serveur n'a pas confirmé ce dessin. */
  courante: VersionCourante | null;
  jalons: readonly Jalon[];
  /** Contenu de chaque jalon sur le compte ; `null` : pas encore su. Seul ce qui n'y est pas se dit. */
  sorts?: ReadonlyMap<string, SortJalon> | null;
  choisi: string | null;
  onChoisir: (id: string) => void;
  /** Pose d'un jalon : son nom se tape ensuite dans Mesures (réglage interactif, aucun champ ajouté au panneau). */
  onPoserJalon: () => void;
  onDeriver: (jalon: Jalon) => void;
  /** Jalon ouvert en lecture (« Consultation seule »), sinon `null`. */
  lu: string | null;
  onLire: (jalon: Jalon) => void;
  offre: OffreRestauration;
  restauration: EtatRestauration | null;
  onRestaurer: (jalon: Jalon) => void;
  onConfirmerRestauration: () => void;
  onFermerRestauration: () => void;
  variantes: readonly VarianteAffichee[];
  emissions: readonly Emission[];
  onDestinataire: (id: string, destinataire: string) => void;
  origine: string | null;
  onOuvrirOrigine: (() => void) | null;
  disponibilite: (id: IdCommandeVersion) => Disponibilite;
}) {
  const [statut, setStatut] = useState(revision?.statut ?? "");
  const [indice, setIndice] = useState(revision?.indice ?? "");
  useEffect(() => {
    setStatut(revision?.statut ?? "");
    setIndice(revision?.indice ?? "");
  }, [revision?.statut, revision?.indice]);
  const valider = () => {
    if (statut.trim() !== (revision?.statut ?? "") || indice.trim() !== (revision?.indice ?? "")) onRevision({ statut, indice });
  };
  const jours = jalonsParJour(jalons);
  const consulter = disponibilite("consultation"), occupee = restaurationOccupee(restauration);
  // Le jour du jalon choisi (posé, restauré ou touché) s'ouvre ; les autres restent comme la personne les a laissés.
  const [ouverts, setOuverts] = useState<Readonly<Record<string, boolean>>>({});
  const jourChoisi = jours.find((d) => d.jalons.some((j) => j.id === choisi))?.jour ?? null;
  useEffect(() => { if (jourChoisi) setOuverts((o) => ({ ...o, [jourChoisi]: true })); }, [jourChoisi, choisi]);
  const nomJalon = (id: string | null) => jalons.find((j) => j.id === id)?.nom ?? null;
  const ligne = (j: Jalon) => [heureJalon(j.date), j.statut || t("planche.version.ligne.sans-statut"), j.indice ? t("planche.version.ligne.indice", { indice: j.indice }) : ""].filter(Boolean).join(" · ");
  return (
    <div className="planche-accrochage planche-versions" data-planche-versions>
      {origine && (
        <p className="planche-versions-origine" data-planche-versions-origine>
          {origine} {onOuvrirOrigine && <button type="button" className="planche-lien-bouton" onClick={onOuvrirOrigine} data-planche-versions-ouvrir-origine>{t("planche.version.ouvrir-origine")}</button>}
        </p>
      )}
      <label className="planche-accrochage-champ">
        {t("planche.version.statut")}
        <input list="planche-versions-statuts" value={statut} disabled={lecture} onChange={(e) => setStatut(e.target.value)} onBlur={valider} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(); }} data-planche-versions-statut />
        <datalist id="planche-versions-statuts">{statuts.map((s) => <option key={s} value={s} />)}</datalist>
      </label>
      <label className="planche-accrochage-champ">
        {t("planche.version.indice")}
        <input value={indice} disabled={lecture} onChange={(e) => setIndice(e.target.value)} onBlur={valider} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(); }} data-planche-versions-indice />
      </label>
      <p className="inspecteur-aide">{t("planche.version.statuts.note")}</p>
      <div className="planche-debit-barre planche-gabarit-barre" role="toolbar" aria-label={t("planche.version.versions")}>
        <BoutonVersion id="poser-jalon" libelle={t("planche.version.poser-jalon")} principal d={disponibilite("poser-jalon")} onClick={onPoserJalon} attribut="data-planche-versions-poser" />
      </div>
      <SectionPliable nom="version-courante" titre={t("planche.version.courante")}
        resume={<span className="planche-versions-resume" translate="no" data-planche-versions-courante>{courante ? t("planche.version.courante.resume", { numero: courante.numero.toLocaleString(NOMBRES), date: dateCourte(courante.date) }) : t("planche.version.courante.inconnue")}</span>}>
        <dl className="planche-accrochage-genres">
          <div className="planche-accrochage-ligne"><dt>{t("planche.version.courante.numero")}</dt><dd>{courante ? courante.numero.toLocaleString(NOMBRES) : t("planche.version.non-evalue")}</dd></div>
          <div className="planche-accrochage-ligne"><dt>{t("planche.version.courante.date")}</dt><dd>{courante ? dateCourte(courante.date) : t("planche.version.non-evalue")}</dd></div>
          <div className="planche-accrochage-ligne"><dt>{t("planche.version.courante.taille")}</dt><dd translate="no" data-planche-versions-taille>{courante && courante.taille !== null ? formaterTaille(courante.taille) : t("planche.version.non-evalue")}</dd></div>
        </dl>
      </SectionPliable>
      <h4>{t("planche.version.jalons")}</h4>
      <p className="inspecteur-aide planche-versions-regle"><IconeSandbox nom="menuInformations" /><span>{t("planche.version.regle")}</span></p>
      {jalons.length === 0 && <p className="inspecteur-aide">{t("planche.version.aucun-jalon")}</p>}
      <div data-planche-versions-jalons>
        {jours.map((d) => (
          <SectionPliable key={d.jour} nom={`jour-${d.jour}`} titre={d.jour} etat={{ ouverte: ouverts[d.jour] ?? false, poser: (o) => setOuverts((x) => (x[d.jour] === o ? x : { ...x, [d.jour]: o })) }}
            resume={<span className="planche-versions-resume" translate="no">{tn("planche.version.jour", d.jalons.length, { nom: d.jalons[0]!.nom })}</span>}>
            <ul className="planche-versions-liste planche-versions-jour">
              {d.jalons.map((j) => {
                const actif = j.id === choisi;
                return (
                  <li key={j.id} className={actif ? "planche-versions-choisi" : undefined} data-planche-versions-jalon={j.id} data-planche-versions-jalon-empreinte={empreinteCourte(j.empreinte)}>
                    <button type="button" className="planche-versions-ligne" aria-pressed={actif} onClick={() => onChoisir(j.id)}>
                      <span>
                        <b translate="no">{j.nom}</b>
                        <small translate="no">{ligne(j)}</small>
                        <SortDuJalon sort={sorts?.get(j.id)} />
                      </span>
                    </button>
                    {actif && restauration?.phase === "faite" && restauration.jalon.id === j.id && <CarteRestauration etat={restauration} onConfirmer={onConfirmerRestauration} onFermer={onFermerRestauration} />}
                    {actif && (restauration && restauration.phase !== "faite" && restauration.jalon.id === j.id ? (
                      <CarteRestauration etat={restauration} onConfirmer={onConfirmerRestauration} onFermer={onFermerRestauration} />
                    ) : (
                      <div className="planche-versions-actions">
                        <BoutonVersion id="consultation" libelle={t(lu === j.id ? "planche.version.fermer-lecture" : "planche.version.ouvrir-lecture")} d={consulter} decrit="planche-versions-motif-lecture" onClick={() => onLire(j)} attribut="data-planche-versions-lire" />
                        {consulter.motif && <small id="planche-versions-motif-lecture" data-planche-versions-motif-lecture>{t(consulter.motif)}</small>}
                        {offre.offerte && (
                          <>
                            <BoutonVersion id="restaurer-jalon" libelle={t("planche.version.restaurer")} d={{ disponible: offre.motif === null && !occupee, motif: offre.motif }} decrit="planche-versions-motif" onClick={() => onRestaurer(j)} attribut="data-planche-versions-restaurer" />
                            {offre.motif && <small id="planche-versions-motif" data-planche-versions-motif>{t(offre.motif)}</small>}
                          </>
                        )}
                        <button type="button" onClick={() => onDeriver(j)} data-planche-versions-deriver>{t("planche.version.deriver")}</button>
                      </div>
                    ))}
                    {actif && (
                      <SectionPliable nom={`references-${j.id}`} titre={t("planche.version.references")} resume={t("planche.version.references.resume")}>
                        <dl className="planche-accrochage-genres">
                          <div className="planche-accrochage-ligne"><dt>{t("planche.version.references.empreinte")}</dt><dd translate="no" title={j.empreinte} data-planche-versions-empreinte>{empreinteCourte(j.empreinte)}</dd></div>
                          <div className="planche-accrochage-ligne"><dt>{t("planche.version.references.objets")}</dt><dd>{j.objets.toLocaleString(NOMBRES)}</dd></div>
                        </dl>
                      </SectionPliable>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionPliable>
        ))}
      </div>
      <SectionPliable nom="variantes-derivees" titre={t("planche.version.variantes")} resume={variantes.length ? tn("planche.version.variantes.resume", variantes.length) : t("planche.version.variantes.aucune")}>
        <ul className="planche-versions-liste">
          {variantes.map((v) => (
            <li key={v.id} data-planche-versions-variante={v.id}>
              <span className="planche-versions-ligne">
                <span>
                  <b translate="no">{v.nom}</b>
                  <small>{dateCourte(v.creeA)}{v.jalon ? ` · ${t("planche.version.derivee", { nom: nomJalon(v.jalon) ?? v.jalon })}` : ""}</small>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </SectionPliable>
      <SectionPliable nom="registre-emissions" titre={t("planche.version.registre")} resume={emissions.length ? tn("planche.version.registre.resume", emissions.length) : t("planche.version.registre.aucune")}>
        {emissions.length === 0 && <p className="inspecteur-aide">{t("planche.version.aucune-emission")}</p>}
        <ul className="planche-versions-registre" data-planche-versions-registre>
          {emissions.map((e) => (
            <li key={e.id} data-planche-versions-emission={e.id}>
              <span>
                {dateCourte(e.date)} · {e.jalon ?? t("planche.version.etat-courant")}{e.indice ? ` (${e.indice})` : ""} · {e.format} · {t(`planche.version.genre.${e.genre}`)}
              </span>
              <input
                aria-label={t("planche.version.destinataire")}
                placeholder={t("planche.version.non-renseigne")}
                defaultValue={e.destinataire ?? ""}
                disabled={lecture}
                onBlur={(x) => { if ((x.target.value.trim() || null) !== e.destinataire) onDestinataire(e.id, x.target.value); }}
                onKeyDown={arreter}
                data-planche-versions-destinataire
              />
            </li>
          ))}
        </ul>
      </SectionPliable>
    </div>
  );
}

export interface ChoixComparaison {
  readonly id: string;
  readonly libelle: string;
}

const COULEUR_ETAT: Readonly<Record<ObjetCompare["etat"], string>> = { ajoute: "planche-diff-ajoute", supprime: "planche-diff-supprime", modifie: "planche-diff-modifie" };

export function PanneauComparer({
  choix,
  depuis,
  vers,
  onDepuis,
  onVers,
  comparaison,
  refus,
  surligner,
  onSurligner,
}: {
  choix: readonly ChoixComparaison[];
  depuis: string;
  vers: string;
  onDepuis: (id: string) => void;
  onVers: (id: string) => void;
  comparaison: Comparaison | null;
  refus: string | null;
  surligner: boolean;
  onSurligner: (v: boolean) => void;
}) {
  const objets = comparaison ? [...comparaison.ajoutes, ...comparaison.supprimes, ...comparaison.modifies] : [];
  const libre = comparaison?.geometrieLibre;
  return (
    <div className="planche-accrochage planche-versions" data-planche-comparer>
      <label className="planche-accrochage-champ">
        {t("planche.comparer.depuis")}
        <select value={depuis} onChange={(e) => onDepuis(e.target.value)} onKeyDown={arreter} data-planche-comparer-depuis>
          {choix.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
        </select>
      </label>
      <label className="planche-accrochage-champ">
        {t("planche.comparer.vers")}
        <select value={vers} onChange={(e) => onVers(e.target.value)} onKeyDown={arreter} data-planche-comparer-vers>
          {choix.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
        </select>
      </label>
      <p className="inspecteur-aide">{t("planche.comparer.note")}</p>
      {refus && <p className="planche-echange-avertissement" role="alert" data-planche-comparer-refus>{refus}</p>}
      {comparaison && (
        <>
          <h4>{t("planche.comparer.differences")}</h4>
          <dl className="planche-accrochage-genres" data-planche-comparer-resume>
            {(["ajoutes", "supprimes", "modifies"] as const).map((k) => (
              <div className="planche-accrochage-ligne" key={k}>
                <dt><span className={`planche-diff-pastille ${COULEUR_ETAT[k === "ajoutes" ? "ajoute" : k === "supprimes" ? "supprime" : "modifie"]}`} /> {t(`planche.comparer.${k}`)}</dt>
                <dd data-planche-comparer-compte={k}>{comparaison[k].length}</dd>
              </div>
            ))}
          </dl>
          {libre && libre.ajoutees + libre.supprimees + libre.modifiees > 0 && <p className="inspecteur-aide" data-planche-comparer-libre>{t("planche.comparer.libre", { ajoutees: String(libre.ajoutees), supprimees: String(libre.supprimees), modifiees: String(libre.modifiees) })}</p>}
          <h4>{t("planche.comparer.objets")}</h4>
          {objets.length === 0 && <p className="inspecteur-aide">{t("planche.comparer.aucune")}</p>}
          <ul className="planche-versions-registre" data-planche-comparer-objets>
            {objets.map((o) => (
              <li key={`${o.etat}-${o.id}`} data-planche-comparer-objet={o.etat}>
                <span>
                  <span translate="no">{o.nom}</span> <small>{t(`planche.comparer.etat.${o.etat}`)}{o.aspects.length ? ` · ${o.aspects.map((a) => t(`planche.comparer.aspect.${a}`)).join(", ")}` : ""}</small>
                </span>
              </li>
            ))}
          </ul>
          <label className="planche-echange-case">
            <input type="checkbox" checked={surligner} onChange={(e) => onSurligner(e.target.checked)} data-planche-comparer-surligner /> {t("planche.comparer.surligner")}
          </label>
          <p className="inspecteur-aide">{t("planche.comparer.note-regle")}</p>
        </>
      )}
    </div>
  );
}

export interface EtatBrouillon {
  readonly original: string;
  readonly commence: string;
  readonly ajoutes: number;
  readonly modifies: number;
  readonly supprimes: number;
}

export function PanneauBrouillon({
  brouillon,
  nomPlanche,
  lecture,
  onEssayer,
  onAppliquer,
  onGarder,
  onAbandonner,
  variantes,
  nomJalon,
  onOuvrir,
  disponibilite,
}: {
  brouillon: EtatBrouillon | null;
  nomPlanche: string;
  lecture: boolean;
  onEssayer: () => void;
  onAppliquer: () => void;
  onGarder: () => void;
  onAbandonner: () => void;
  variantes: readonly VarianteAffichee[];
  nomJalon: (id: string) => string;
  onOuvrir: (id: string) => void;
  disponibilite: (id: IdCommandeVersion) => Disponibilite;
}) {
  return (
    <div className="planche-accrochage planche-versions" data-planche-brouillon>
      {brouillon ? (
        <>
          <dl className="planche-accrochage-genres" data-planche-brouillon-etat>
            <div className="planche-accrochage-ligne"><dt>{t("planche.brouillon.original")}</dt><dd>{brouillon.original}</dd></div>
            <div className="planche-accrochage-ligne"><dt>{t("planche.brouillon.commence")}</dt><dd>{dateCourte(brouillon.commence)}</dd></div>
            <div className="planche-accrochage-ligne"><dt>{t("planche.brouillon.changements")}</dt><dd data-planche-brouillon-changements>{t("planche.brouillon.resume", { ajoutes: String(brouillon.ajoutes), modifies: String(brouillon.modifies), supprimes: String(brouillon.supprimes) })}</dd></div>
          </dl>
          <div className="planche-debit-barre planche-gabarit-barre" role="toolbar" aria-label={t("panneau.brouillon")}>
            <BoutonVersion id="appliquer-brouillon" libelle={t("planche.brouillon.appliquer")} principal d={disponibilite("appliquer-brouillon")} onClick={onAppliquer} attribut="data-planche-brouillon-appliquer" />
            <BoutonVersion id="garder-brouillon" libelle={t("planche.brouillon.garder")} d={disponibilite("garder-brouillon")} onClick={onGarder} attribut="data-planche-brouillon-garder" />
            <BoutonVersion id="abandonner-brouillon" libelle={t("planche.brouillon.abandonner")} d={disponibilite("abandonner-brouillon")} onClick={onAbandonner} attribut="data-planche-brouillon-abandonner" />
          </div>
        </>
      ) : (
        <>
          <p className="inspecteur-aide">{t("planche.brouillon.note")}</p>
          <div className="planche-debit-barre planche-gabarit-barre" role="toolbar" aria-label={t("panneau.brouillon")}>
            <BoutonVersion id="brouillon" libelle={t("planche.brouillon.essayer")} principal d={lecture ? { disponible: false, motif: "planche.debit.motif.lecture" } : { disponible: true, motif: null }} onClick={onEssayer} attribut="data-planche-brouillon-essayer" />
          </div>
        </>
      )}
      <h4>{t("planche.brouillon.variantes", { nom: brouillon?.original ?? nomPlanche })}</h4>
      {variantes.length === 0 && <p className="inspecteur-aide">{t("planche.brouillon.aucune-variante")}</p>}
      <ul className="planche-versions-registre" data-planche-brouillon-variantes>
        {variantes.map((v) => (
          <li key={v.id} data-planche-brouillon-variante={v.id}>
            <button type="button" className="planche-lien-bouton" onClick={() => onOuvrir(v.id)} translate="no">{v.nom}</button>
            <small>{v.jalon ? t("planche.brouillon.depuis-jalon", { jalon: nomJalon(v.jalon) }) : t("planche.brouillon.depuis-etat", { date: dateCourte(v.creeA).slice(0, 10) })}</small>
          </li>
        ))}
      </ul>
      <p className="inspecteur-aide">{t("planche.brouillon.note-variante")}</p>
    </div>
  );
}

const LIBELLE_CHAMP: Readonly<Record<ChampFiche, CleMessage>> = {
  projet: "planche.fiche.projet",
  numero: "planche.fiche.numero",
  maitreOuvrage: "planche.fiche.maitreOuvrage",
  adresse: "planche.fiche.adresse",
  parcelle: "planche.fiche.parcelle",
  auteur: "planche.fiche.auteur",
};

export function PanneauFicheProjet({ fiche, lecture, onFiche }: { fiche: FicheProjet; lecture: boolean; onFiche: (f: FicheProjet) => void }) {
  const [brouillon, setBrouillon] = useState<FicheProjet>(fiche);
  useEffect(() => setBrouillon(fiche), [fiche]);
  const valider = () => {
    if (CHAMPS_FICHE.some((c) => (brouillon[c] ?? "").trim() !== (fiche[c] ?? ""))) onFiche(brouillon);
  };
  return (
    <div className="planche-accrochage planche-versions" data-planche-fiche>
      <p className="inspecteur-aide">{t("planche.fiche.note")}</p>
      {CHAMPS_FICHE.map((c) => (
        <label className="planche-accrochage-champ" key={c}>
          {t(LIBELLE_CHAMP[c])}
          <input
            value={brouillon[c] ?? ""}
            placeholder={t("planche.version.non-renseigne")}
            className={brouillon[c] ? undefined : "planche-fiche-vide"}
            disabled={lecture}
            onChange={(e) => setBrouillon({ ...brouillon, [c]: e.target.value })}
            onBlur={valider}
            onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(); }}
            data-planche-fiche-champ={c}
          />
        </label>
      ))}
      <h4>{t("planche.fiche.reprise")}</h4>
      <ul className="planche-versions-registre">
        <li>{t("planche.fiche.reprise.ifc")}</li>
        <li>{t("planche.fiche.reprise.plan")}</li>
        <li>{t("planche.fiche.reprise.jalons")}</li>
      </ul>
      <p className="inspecteur-aide">{t("planche.fiche.note-fin")}</p>
    </div>
  );
}
