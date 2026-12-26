/**
 * Zones thermiques, parois typées, constructions et export vers la simulation énergétique (famille F17, lot 7 ; maquettes
 * `analyses/familles/F17-Analyses/maquettes/f17-lot7/` a à d, validation 107). Sections du panneau Locaux (pas de nouveau
 * panneau) et boîte d'export. Le calcul est dans `zones-thermiques.ts` (paquet du modèle) ; ici, l'affichage seul.
 */
import type { ApercuGbxml, Construction, GenreParoi, Id, MesureLocal, MesureZoneThermique, Paroi } from "@parcours/sandbox-planche-model";
import { GENRES_PAROI } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_LOCAUX, type Disponibilite } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { SectionPliable } from "./section-pliable";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const deux = (v: number): string => v.toFixed(2).replace(".", separateur());

/** Couleur et lettre de chaque genre de paroi (couleurs reprises de la palette des Couleurs d'analyse et de l'interface). */
export const AFFICHAGE_GENRE: Readonly<Record<GenreParoi, { readonly couleur: string; readonly lettre: string }>> = {
  exterieure: { couleur: "#b3261e", lettre: "E" },
  interieure: { couleur: "#5ec962", lettre: "I" },
  adjacente: { couleur: "#9a6a00", lettre: "A" },
  mitoyenne: { couleur: "#6a746f", lettre: "M" },
  "contre-terre": { couleur: "#440154", lettre: "T" },
  toiture: { couleur: "#2f6fd6", lettre: "R" },
  "plancher-bas": { couleur: "#1b4d42", lettre: "B" },
  "plancher-intermediaire": { couleur: "#3b528b", lettre: "P" },
};
/** Couleur d'une zone : palette des Couleurs d'analyse (#534), dans l'ordre des zones. */
const PALETTE_ZONES = ["#21918c", "#3b528b", "#5ec962", "#440154", "#fde725"] as const;
export const couleurZone = (rang: number): string => PALETTE_ZONES[rang % PALETTE_ZONES.length]!;

const Pastille = ({ couleur }: { couleur: string }) => <span className="planche-zones-pastille" style={{ background: couleur }} aria-hidden="true" />;

const commande = (id: "zones-thermiques" | "exporter-energie") => COMMANDES_LOCAUX.find((c) => c.id === id)!;

// ———————————————————————————————————————————————————————————— Zones (maquette f17-lot7a)

export function SectionZonesThermiques({
  zones,
  choisis,
  zoneChoisie,
  lecture,
  former,
  onChoisirZone,
  onFormer,
  onRenommer,
  onRetirer,
  onSupprimer,
  erreur,
}: {
  zones: readonly MesureZoneThermique[];
  /** Numéros des locaux choisis (vue ou tableau). */
  choisis: readonly string[];
  zoneChoisie: Id | null;
  lecture: boolean;
  former: Disponibilite;
  onChoisirZone: (id: Id) => void;
  onFormer: () => void;
  onRenommer: (id: Id, nom: string) => void;
  onRetirer: () => void;
  onSupprimer: () => void;
  erreur: string | null;
}) {
  const [renommage, setRenommage] = useState<{ id: Id; nom: string } | null>(null);
  const m2 = (v: number | null) => (v === null ? t("planche.zones.non-evaluee") : `${deux(v)} m²`);
  const m3 = (v: number | null) => (v === null ? t("planche.locaux.non-evalue") : `${deux(v)} m³`);
  const c = commande("zones-thermiques");
  const sansZone = zoneChoisie === null || lecture;
  return (
    <section className="planche-zones" data-planche-zones={zones.length}>
      <SectionPliable nom="zones-thermiques" titre={t("planche.zones.titre")} alerte={erreur !== null} resume={erreur ? t(`planche.zones.erreur.${erreur}` as never) : t(zones.length === 0 ? "planche.section.zones.aucune" : zones.length === 1 ? "planche.section.zones.un" : "planche.section.zones", { n: String(zones.length) })}>
      {zones.length > 0 && (
        <table className="planche-debit-table planche-locaux-table">
          <thead>
            <tr>
              <th>{t("planche.zones.colonne.zone")}</th>
              <th>{t("planche.zones.colonne.locaux")}</th>
              {(["surface", "volume", "shab"] as const).map((k) => <th key={k} className="planche-locaux-n">{t(`planche.zones.colonne.${k}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {zones.map((z, i) => (
              <tr key={z.zone.id} tabIndex={0} aria-selected={z.zone.id === zoneChoisie} className={z.zone.id === zoneChoisie ? "est-choisi" : ""} onClick={() => onChoisirZone(z.zone.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onChoisirZone(z.zone.id))} data-planche-zone={z.zone.id}>
                <td translate="no">
                  <Pastille couleur={couleurZone(i)} />
                  {renommage?.id === z.zone.id ? (
                    <input
                      className="planche-zones-nom"
                      value={renommage.nom}
                      autoFocus
                      aria-label={t("planche.zones.champ.nom")}
                      onClick={arreter}
                      onChange={(e) => setRenommage({ id: z.zone.id, nom: e.target.value })}
                      onKeyDown={(e) => {
                        arreter(e);
                        if (e.key === "Enter") (onRenommer(z.zone.id, renommage.nom), setRenommage(null));
                        if (e.key === "Escape") setRenommage(null);
                      }}
                      onBlur={() => (onRenommer(z.zone.id, renommage.nom), setRenommage(null))}
                      data-planche-zone-nom
                    />
                  ) : (
                    <b translate="no">{z.zone.nom}</b>
                  )}
                </td>
                <td translate="no">{z.locaux.map((l) => l.local.numero).join(", ")}</td>
                <td className="planche-locaux-n" data-planche-zone-surface={z.surface ?? "non-evaluee"}>{m2(z.surface)}</td>
                <td className="planche-locaux-n" data-planche-zone-volume={z.volume ?? "non-evalue"}>{m3(z.volume)}</td>
                <td className="planche-locaux-n" data-planche-zone-shab={z.habitable ?? "non-evaluee"}>{m2(z.habitable)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.zones.titre")}>
        <button type="button" className="est-principal" disabled={!former.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${former.motif ? ` — ${t(former.motif as never)}` : ""}`} aria-label={t(c.libelle)} onClick={onFormer} data-planche-commande="zones-thermiques">
          <Pictogramme picto={c.picto} /> {t("planche.zones.former")} <small>{afficherRaccourci(c.raccourci)}</small>
        </button>
        <button type="button" disabled={sansZone} onClick={() => { const z = zones.find((x) => x.zone.id === zoneChoisie); if (z) setRenommage({ id: z.zone.id, nom: z.zone.nom }); }} data-planche-zone-action="renommer">{t("planche.zones.renommer")}</button>
        <button type="button" disabled={sansZone || choisis.length === 0} onClick={onRetirer} data-planche-zone-action="retirer">{t("planche.zones.retirer")}</button>
        <button type="button" disabled={sansZone} onClick={onSupprimer} data-planche-zone-action="supprimer">{t("planche.zones.supprimer")}</button>
      </div>
      {choisis.length > 0 && <p className="inspecteur-aide" data-planche-zones-choisis={choisis.length}>{t("planche.zones.choisis", { nombre: String(choisis.length), numeros: choisis.join(", ") })}</p>}
      {erreur && <p className="inspecteur-aide" role="alert" data-planche-zones-erreur={erreur}>{t(`planche.zones.erreur.${erreur}` as never)}</p>}
      <p className="inspecteur-aide">{t("planche.zones.note")}</p>
      </SectionPliable>
    </section>
  );
}

// ———————————————————————————————————————————————————————————— Parois (maquette f17-lot7b)

export const nomParoi = (p: Paroi, numero: (id: Id) => string): string =>
  p.position === "sol" ? t("planche.zones.paroi.sol") : p.position === "plafond" ? t("planche.zones.paroi.plafond") : p.secteur ? t("planche.zones.paroi.mur", { secteur: p.secteur }) : t("planche.zones.paroi.mur-numero", { numero: numero(p.local) });

export function SectionParois({
  locaux,
  localChoisi,
  zoneDe,
  parois,
  paroiChoisie,
  lecture,
  numero,
  onChoisirLocal,
  onChoisirParoi,
  onGenre,
  onConfirmerTout,
  onRendre,
  sansParoi,
  onOublier,
}: {
  locaux: readonly MesureLocal[];
  localChoisi: Id | null;
  zoneDe: (id: Id) => string | null;
  parois: readonly Paroi[];
  paroiChoisie: string | null;
  lecture: boolean;
  numero: (id: Id) => string;
  onChoisirLocal: (id: Id) => void;
  onChoisirParoi: (cle: string) => void;
  onGenre: (cle: string, genre: GenreParoi | null) => void;
  onConfirmerTout: () => void;
  onRendre: () => void;
  /** Confirmations qui n'ont plus leur paroi, par local (`null` : local supprimé). */
  sansParoi: readonly { readonly local: Id | null; readonly nombre: number; readonly aConfirmer: boolean }[];
  onOublier: () => void;
}) {
  const fermes = locaux.filter((l) => l.etat === "ferme");
  const perdues = sansParoi.reduce((n, x) => n + x.nombre, 0);
  if (fermes.length === 0 && perdues === 0) return null;
  const aConfirmer = parois.filter((p) => p.confirmation === null).length;
  const resume = perdues > 0
    ? t(aConfirmer > 0 ? "planche.section.parois.perdues" : "planche.section.parois.perdues-seules", { n: String(perdues), c: String(aConfirmer) })
    : t(parois.length === 0 ? "planche.section.parois.aucune" : parois.length === 1 ? "planche.section.parois.un" : "planche.section.parois", { n: String(parois.length), c: String(aConfirmer) });
  const baiesDe = parois.filter((p) => p.baies.length > 0);
  const choisie = parois.find((p) => p.cle === paroiChoisie) ?? null;
  return (
    <section className="planche-zones" data-planche-parois={parois.length}>
      <SectionPliable nom="parois" titre={t("planche.zones.parois")} resume={resume} alerte={perdues > 0}>
      {perdues > 0 && (
        <div className="planche-avis-objet" data-planche-parois-perdues={perdues}>
          <IconeSandbox nom="constatAttention" />
          <div>
            <p role="status"><b>{t(perdues === 1 ? "planche.zones.perdues.un" : "planche.zones.perdues", { n: String(perdues) })}</b><br />{t("planche.zones.perdues.suite")}</p>
            <ul>
              {sansParoi.map((x) => {
                const l = x.local === null ? undefined : locaux.find((y) => y.local.id === x.local)?.local;
                return (
                  <li key={x.local ?? ""} data-planche-parois-perdues-local={x.local ?? "supprime"}>
                    {l ? <b translate="no">{l.numero} · {l.nom}</b> : <b>{t(x.local === null ? "planche.zones.perdues.supprime" : "planche.zones.perdues.ailleurs")}</b>}
                    {t(x.aConfirmer ? "planche.zones.perdues.a-confirmer" : "planche.zones.perdues.nombre", { n: String(x.nombre) })}
                  </li>
                );
              })}
            </ul>
            <div className="planche-debit-barre">
              <button type="button" disabled={lecture} onClick={onOublier} data-planche-parois-oublier>{t("planche.zones.oublier")}</button>
            </div>
          </div>
        </div>
      )}
      {fermes.length > 0 && <>
      <label className="planche-debit-champ">
        <span>{t("planche.zones.local")}</span>
        <select value={localChoisi ?? ""} onChange={(e) => onChoisirLocal(e.target.value)} data-planche-parois-local>
          {fermes.map((l) => {
            const z = zoneDe(l.local.id);
            return <option key={l.local.id} value={l.local.id}>{z ? t("planche.zones.local.option", { numero: l.local.numero, nom: l.local.nom, zone: z }) : t("planche.zones.local.option-hors", { numero: l.local.numero, nom: l.local.nom })}</option>;
          })}
        </select>
      </label>
      <table className="planche-debit-table planche-locaux-table">
        <thead>
          <tr>
            {(["paroi", "propose", "retenu"] as const).map((k) => <th key={k}>{t(`planche.zones.paroi.colonne.${k}`)}</th>)}
            {(["orientation", "aire"] as const).map((k) => <th key={k} className="planche-locaux-n">{t(`planche.zones.paroi.colonne.${k}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {parois.map((p) => (
            <tr key={p.cle} className={p.cle === paroiChoisie ? "est-choisi" : ""} onClick={() => onChoisirParoi(p.cle)} data-planche-paroi-ligne={p.cle} data-genre={p.genre} data-etat={p.confirmation ? "confirmee" : "proposee"}>
              <td>{nomParoi(p, numero)}</td>
              <td><Pastille couleur={AFFICHAGE_GENRE[p.proposition].couleur} />{t(`planche.zones.genre.${p.proposition}`)}</td>
              <td>
                <select
                  value={p.confirmation ?? ""}
                  disabled={lecture}
                  onClick={arreter}
                  onChange={(e) => onGenre(p.cle, e.target.value === "" ? null : (e.target.value as GenreParoi))}
                  aria-label={t("planche.zones.paroi.colonne.retenu")}
                  data-planche-paroi-genre={p.cle}
                >
                  <option value="">{t("planche.zones.a-confirmer")}</option>
                  {GENRES_PAROI.map((g) => <option key={g} value={g}>{t(`planche.zones.genre.${g}`)}</option>)}
                </select>
              </td>
              <td className="planche-locaux-n">{p.position !== "verticale" ? "—" : p.azimut === null ? t("planche.zones.non-evaluee") : `${p.secteur} ${Math.round(p.azimut)}°`}</td>
              <td className="planche-locaux-n">{p.aire === null ? t("planche.zones.non-evaluee") : `${deux(p.aire)} m²`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="planche-zones-dl">
        {(baiesDe.length ? baiesDe : [null]).map((p, k) => (
          <div key={p?.cle ?? k}>
            <dt>{t("planche.zones.baies", { paroi: p ? nomParoi(p, numero) : "—" })}</dt>
            <dd>{p ? p.baies.map((b) => t("planche.zones.baie", { repere: b.repere ?? "?", genre: t(`planche.zones.baie.${b.genre}`), largeur: deux(Math.hypot(b.contour[1]!.x - b.contour[0]!.x, b.contour[1]!.y - b.contour[0]!.y)), hauteur: deux(b.contour[2]!.z - b.contour[1]!.z) })).join(" ; ") : t("planche.zones.baies.aucune")}</dd>
          </div>
        ))}
        <div>
          <dt>{t("planche.zones.masques")}</dt>
          <dd>{t("planche.zones.non-evalues")}</dd>
        </div>
      </dl>
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.zones.parois")}>
        <button type="button" className="est-principal" disabled={lecture || parois.every((p) => p.confirmation !== null)} onClick={onConfirmerTout} data-planche-parois-confirmer>{t("planche.zones.confirmer-tout")}</button>
        <button type="button" disabled={lecture || !choisie || choisie.confirmation === null} onClick={onRendre} data-planche-parois-rendre>{t("planche.zones.rendre")}</button>
      </div>
      <p className="inspecteur-aide">{t("planche.zones.parois.note")}</p>
      </>}
      </SectionPliable>
    </section>
  );
}

// ———————————————————————————————————————————————————————————— Constructions (maquette f17-lot7c)

export function SectionConstructions({
  constructions,
  choisie,
  onChoisir,
  lecture,
  onConductivite,
  erreur,
}: {
  constructions: readonly { readonly construction: Construction; readonly parois: number }[];
  choisie: number;
  onChoisir: (rang: number) => void;
  lecture: boolean;
  onConductivite: (matiere: string, valeur: string, source: string) => boolean;
  erreur: string | null;
}) {
  const courante = constructions[Math.min(choisie, constructions.length - 1)] ?? null;
  const sansLambda = courante?.construction.couches.find((c) => c.matiere && !c.conductivite)?.matiere ?? courante?.construction.couches.find((c) => c.matiere)?.matiere ?? null;
  const [matiere, setMatiere] = useState<string | null>(null);
  const cible = matiere ?? sansLambda;
  const [valeur, setValeur] = useState("");
  const [source, setSource] = useState("");
  useEffect(() => setMatiere(null), [choisie]);
  if (constructions.length === 0) return null;
  return (
    <section className="planche-zones" data-planche-constructions={constructions.length}>
      <SectionPliable nom="constructions" titre={t("planche.zones.constructions")} alerte={erreur !== null} resume={erreur ? t(`planche.zones.erreur.${erreur}` as never) : t(constructions.length === 0 ? "planche.section.constructions.aucune" : constructions.length === 1 ? "planche.section.constructions.un" : "planche.section.constructions", { n: String(constructions.length) })}>
      <table className="planche-debit-table planche-locaux-table">
        <thead>
          <tr>
            <th>{t("planche.zones.construction.colonne.nom")}</th>
            <th>{t("planche.zones.construction.colonne.origine")}</th>
            <th className="planche-locaux-n">{t("planche.zones.construction.colonne.epaisseur")}</th>
            <th className="planche-locaux-n">{t("planche.zones.construction.colonne.parois")}</th>
          </tr>
        </thead>
        <tbody>
          {constructions.map((c, i) => (
            <tr key={`${c.construction.nom}-${i}`} className={courante === c ? "est-choisi" : ""} onClick={() => onChoisir(i)} data-planche-construction={c.construction.nom}>
              <td translate="no">{courante === c ? <b translate="no">{c.construction.nom}</b> : c.construction.nom}</td>
              <td>{t(`planche.zones.construction.origine.${c.construction.origine}`)}</td>
              <td className="planche-locaux-n">{`${deux(c.construction.epaisseur)} m`}</td>
              <td className="planche-locaux-n">{c.parois}</td>
            </tr>
          ))}
          <tr>
            <td>{t("planche.zones.construction.planchers")}</td>
            <td colSpan={3}>{t("planche.zones.construction.planchers.note")}</td>
          </tr>
        </tbody>
      </table>
      {courante && (
        <>
          <h4 className="planche-zones-titre">{t("planche.zones.couches", { nom: courante.construction.nom })}</h4>
          <table className="planche-debit-table planche-locaux-table">
            <thead>
              <tr>
                <th>{t("planche.zones.couche.colonne.matiere")}</th>
                <th className="planche-locaux-n">{t("planche.zones.construction.colonne.epaisseur")}</th>
                <th className="planche-locaux-n">{t("planche.zones.couche.colonne.lambda")}</th>
                <th>{t("planche.zones.couche.colonne.source")}</th>
              </tr>
            </thead>
            <tbody>
              {courante.construction.couches.map((c, i) => (
                <tr key={i} className={c.matiere !== null && c.matiere === cible ? "est-choisi" : ""} onClick={() => c.matiere && setMatiere(c.matiere)} data-planche-couche={c.matiere ?? ""}>
                  <td translate="no">{c.matiere ?? t("planche.zones.couche.sans-nom")}</td>
                  <td className="planche-locaux-n">{deux(c.epaisseur)}</td>
                  <td className="planche-locaux-n" data-planche-couche-lambda={c.conductivite ? c.conductivite.valeur : "non-renseignee"}>{c.conductivite ? <b>{deux(c.conductivite.valeur)}</b> : t("planche.zones.non-renseignee")}</td>
                  <td translate="no">{c.conductivite?.source ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {cible && (
            <div className="planche-debit-reglages">
              <label className="planche-debit-champ">
                <span>{t("planche.zones.lambda.champ", { matiere: cible })}</span>
                <input value={valeur} disabled={lecture} inputMode="decimal" placeholder={t("planche.zones.lambda.unite")} onKeyDown={arreter} onChange={(e) => setValeur(e.target.value)} data-planche-lambda-valeur />
              </label>
              <label className="planche-debit-champ">
                <span>{t("planche.zones.source.champ")}</span>
                <input value={source} disabled={lecture} placeholder={t("planche.zones.source.obligatoire")} onKeyDown={arreter} onChange={(e) => setSource(e.target.value)} data-planche-lambda-source />
              </label>
              <div className="planche-debit-barre">
                <button type="button" className="est-principal" disabled={lecture} onClick={() => { if (onConductivite(cible, valeur, source)) (setValeur(""), setSource("")); }} data-planche-lambda-enregistrer>{t("planche.zones.lambda.enregistrer")}</button>
              </div>
            </div>
          )}
        </>
      )}
      {erreur && <p className="inspecteur-aide" role="alert" data-planche-constructions-erreur={erreur}>{t(`planche.zones.erreur.${erreur}` as never)}</p>}
      <p className="inspecteur-aide">{t("planche.zones.constructions.note")}</p>
      </SectionPliable>
    </section>
  );
}

// ———————————————————————————————————————————————————————————— Export (maquette f17-lot7d)

export interface MotifRefusAffiche {
  readonly texte: string;
  readonly local: Id | null;
  readonly erreur: string;
}

export function DialogueExportEnergie({
  niveaux,
  coches,
  apercu,
  origine,
  nord,
  refus,
  onCocher,
  onMotif,
  onExporter,
  onFermer,
}: {
  niveaux: readonly { readonly id: Id; readonly nom: string; readonly locaux: number }[];
  coches: ReadonlySet<Id>;
  apercu: ApercuGbxml | null;
  origine: string;
  nord: string;
  refus: readonly MotifRefusAffiche[];
  onCocher: (id: Id, coche: boolean) => void;
  onMotif: (local: Id) => void;
  onExporter: () => void;
  onFermer: () => void;
}) {
  const c = commande("exporter-energie");
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div className="planche-recherche planche-dialogue planche-filtre" role="dialog" aria-modal="true" aria-label={t("planche.zones.export.titre")} onKeyDown={(e) => { arreter(e); if (e.key === "Escape") onFermer(); }} data-planche-export-energie>
        <h3>
          <Pictogramme picto={c.picto} /> {t("planche.zones.export.titre")} <small>{afficherRaccourci(c.raccourci)}</small>
        </h3>
        {niveaux.map((n) => (
          <label key={n.id} className="planche-zones-coche">
            <input type="checkbox" checked={coches.has(n.id)} onChange={(e) => onCocher(n.id, e.target.checked)} data-planche-export-niveau={n.id} /> {t("planche.zones.export.niveau", { nom: n.nom, nombre: String(n.locaux) })}
          </label>
        ))}
        <dl className="planche-zones-dl">
          <div><dt>{t("planche.zones.export.format")}</dt><dd>{t("planche.zones.export.format.valeur")}</dd></div>
          <div><dt>{t("planche.zones.export.origine")}</dt><dd data-planche-export-origine>{origine}</dd></div>
          <div><dt>{t("planche.zones.export.nord")}</dt><dd>{nord}</dd></div>
          {apercu && (
            <>
              <div><dt>{t("planche.zones.export.espaces")}</dt><dd data-planche-export-espaces={apercu.espaces}>{t("planche.zones.export.espaces.valeur", { espaces: String(apercu.espaces), zones: String(apercu.zones), hors: String(apercu.horsZone) })}</dd></div>
              <div><dt>{t("planche.zones.export.surfaces")}</dt><dd data-planche-export-surfaces={apercu.surfaces}>{`${apercu.surfaces} / ${apercu.ouvertures}`}</dd></div>
              <div><dt>{t("planche.zones.export.constructions")}</dt><dd>{apercu.constructions}</dd></div>
            </>
          )}
        </dl>
        {refus.length > 0 && (
          <div className="planche-zones-refus" role="alert" data-planche-export-refus={refus.map((r) => r.erreur).join(" ")}>
            <b>{t("planche.zones.export.refuse")}</b>{" "}
            {refus.map((r, i) => (
              <span key={i}>
                {i > 0 ? " ; " : ""}
                {r.local ? (
                  <button type="button" className="planche-zones-motif" onClick={() => onMotif(r.local!)} data-planche-export-motif={r.local}>{r.texte}</button>
                ) : (
                  r.texte
                )}
              </span>
            ))}
            . {t("planche.zones.export.refus.aide")}
          </div>
        )}
        {apercu && apercu.constats.length > 0 && (
          <p className="inspecteur-aide" data-planche-export-constats={apercu.constats.map((x) => x.cle).join(" ")}>
            {t("planche.zones.export.constats")} {apercu.constats.map((x) => t(`planche.zones.export.constat.${x.cle}`, { nombre: String(x.nombre) })).join(" ; ")}.
          </p>
        )}
        <p className="inspecteur-aide">{t("planche.zones.export.note")}</p>
        <div className="planche-filtre-actions">
          <button type="button" className="est-principal" disabled={refus.length > 0 || !apercu} onClick={onExporter} data-planche-export-exporter>{t("planche.zones.export.exporter")}</button>
          <button type="button" onClick={onFermer} data-planche-export-annuler>{t("planche.zones.export.annuler")}</button>
        </div>
      </div>
    </div>
  );
}

// ———————————————————————————————————————————————————————————— Surcouches de la vue (maquettes f17-lot7b et f17-lot7c)

/** Légende des parois, en surcouche de la vue (lettre et couleur ; tirets : proposée, plein : confirmée). */
export function LegendeParois() {
  return (
    <div className="planche-f17-legende" data-planche-legende-parois>
      <b>{t("planche.zones.parois")}</b>
      {GENRES_PAROI.map((g) => (
        <div key={g} className="planche-f17-legende-classe">
          <span className="planche-zones-lettre" style={{ color: AFFICHAGE_GENRE[g].couleur, borderColor: AFFICHAGE_GENRE[g].couleur }}>{AFFICHAGE_GENRE[g].lettre}</span>
          {t(`planche.zones.genre.${g}`)}
        </div>
      ))}
      <small>{t("planche.zones.legende.note")}</small>
    </div>
  );
}

/** Coupe de la construction choisie, de l'extérieur (à gauche) vers l'intérieur du local, épaisseurs à l'échelle. */
export function CoupeConstruction({ construction, local }: { construction: Construction; local: string }) {
  const total = construction.epaisseur > 0 ? construction.epaisseur : 1;
  return (
    <div className="planche-f17-legende planche-zones-coupe" data-planche-coupe-construction={construction.nom}>
      <b>{t("planche.zones.coupe.titre", { nom: construction.nom, local })}</b>
      <div className="planche-zones-coupe-rang">
        <span>{t("planche.zones.coupe.ext")}</span>
        <div className="planche-zones-coupe-couches">
          {construction.couches.map((c, i) => (
            <div key={i} className="planche-zones-coupe-couche" style={{ flexGrow: c.epaisseur / total }} title={c.matiere ?? t("planche.zones.couche.sans-nom")}>
              <small translate="no">{c.matiere ?? t("planche.zones.couche.sans-nom")}</small>
              <small>{`${deux(c.epaisseur)} m`}</small>
            </div>
          ))}
        </div>
        <span translate="no">{local}</span>
      </div>
      <small>{t("planche.zones.coupe.epaisseur", { epaisseur: deux(construction.epaisseur) })}</small>
    </div>
  );
}
