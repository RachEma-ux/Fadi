/**
 * Panneau « Références » (cas 4 du catalogue des extensions, lot C4, étape 3 : D10-F14-024, D10-F23a-011 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-3-reference.png`) : liste des références (maquettes reçues,
 * jamais fusionnées), placement (modifiable déverrouillée), opacité, unité des fichiers OBJ / STL, contrôle de
 * récolement avec la tolérance déclarée ; barre : charger, recharger, verrouiller, masquer, contrôler, supprimer.
 */
import type { PlacementReference, Reference, ResultatRecolement } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_REFERENCES, type Disponibilite, type IdCommandeReference } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import type { PlancheServeur } from "./planches-client";
import { dateHistorique } from "./section-historique-objet";
import { DELAI_RELECTURE_MS } from "./file-relectures";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const nombre = (v: number, d = 2, max = d): string => v.toLocaleString(NOMBRES, { minimumFractionDigits: d, maximumFractionDigits: max, useGrouping: false });
/** « 12,4 » ou « 12.4 » → 12,4 ; "" → null ; illisible → undefined. */
const lireNombre = (s: string): number | null | undefined => {
  const v = s.trim().replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export type UniteReference = "m" | "cm" | "mm";
export const ECHELLES_UNITE: Readonly<Record<UniteReference, number>> = { m: 1, cm: 0.01, mm: 0.001 };

export function PanneauReferences({
  references,
  choisie,
  etats,
  onReessayerStep,
  lecture,
  unite,
  recolement,
  onChoisir,
  onUnite,
  onPlacement,
  onOpacite,
  onTolerance,
  executer,
  disponibilite,
  erreur,
  note,
  planchesCompte = null,
  choixPlanche = null,
  onPrendrePlanche = () => undefined,
  onRechargerPlanche = () => undefined,
}: {
  references: readonly Reference[];
  choisie: Reference | null;
  /** État du fichier de chaque référence à la relecture. */
  etats: Readonly<Record<string, "chargee" | "lecture" | "introuvable" | "step-occupe" | "step-indisponible" | "travailleur-indisponible" | "delai" | "non-pris-en-charge">>;
  /** F15.3 : relance sur place la relecture d'un STEP après une erreur passagère (429, 503, réseau). */
  onReessayerStep?: (id: string) => void;
  lecture: boolean;
  unite: UniteReference;
  recolement: { readonly reference: string; readonly tolerance: number | null; readonly resultat: ResultatRecolement } | null;
  onChoisir: (id: string) => void;
  onUnite: (u: UniteReference) => void;
  onPlacement: (p: PlacementReference) => void;
  onOpacite: (v: number) => void;
  onTolerance: (v: number | null) => void;
  executer: (id: IdCommandeReference) => void;
  disponibilite: (id: IdCommandeReference) => Disponibilite;
  erreur: string | null;
  note: string | null;
  /** (F19, lot 3) Planches du compte sur le serveur (dernière version de chaque source) ; `null` = non lues. */
  planchesCompte?: readonly PlancheServeur[] | null;
  /** (F19, lot 3) Choix de la Planche à prendre : fermé, en lecture, illisible, ou la liste (refusées comprises). */
  choixPlanche?: null | "lecture" | "erreur" | readonly { readonly fiche: PlancheServeur; readonly refusee: boolean }[];
  onPrendrePlanche?: (id: string) => void;
  onRechargerPlanche?: (id: string) => void;
}) {
  const [champs, setChamps] = useState({ x: "", y: "", z: "", rotation: "" });
  const [tolerance, setTolerance] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const cle = choisie ? JSON.stringify([choisie.id, choisie.placement, choisie.tolerance]) : "";
  useEffect(() => {
    const p = choisie?.placement;
    setChamps(p ? { x: nombre(p.x, 3, 6), y: nombre(p.y, 3, 6), z: nombre(p.z, 3, 6), rotation: nombre((p.rotation * 180) / Math.PI, 3, 6) } : { x: "", y: "", z: "", rotation: "" });
    setTolerance(choisie?.tolerance != null ? nombre(choisie.tolerance * 100, 1, 4) : "");
    setLocal(null);
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const verrou = lecture || !choisie || choisie.verrouille;
  const enregistrerPlacement = () => {
    if (!choisie) return;
    const v = { x: lireNombre(champs.x), y: lireNombre(champs.y), z: lireNombre(champs.z), r: lireNombre(champs.rotation) };
    if ([v.x, v.y, v.z, v.r].some((n) => n === undefined || n === null)) return setLocal(t("planche.references.erreur.position"));
    setLocal(null);
    const p = { x: v.x!, y: v.y!, z: v.z!, rotation: (v.r! * Math.PI) / 180 };
    const a = choisie.placement;
    const proche = (u: number, w: number) => Math.abs(u - w) < 1e-9;
    if (!(proche(p.x, a.x) && proche(p.y, a.y) && proche(p.z, a.z) && Math.abs(p.rotation - a.rotation) < 1e-9)) onPlacement(p);
  };
  const enregistrerTolerance = () => {
    const v = lireNombre(tolerance);
    if (v === undefined || (v !== null && (v < 0.01 || v > 1000))) return setLocal(t("planche.references.erreur.tolerance"));
    setLocal(null);
    const m = v === null ? null : v / 100;
    if (m !== (choisie?.tolerance ?? null)) onTolerance(m);
  };
  const bouton = (id: IdCommandeReference, classe = "") => {
    const c = COMMANDES_REFERENCES.find((x) => x.id === id)!;
    const d = disponibilite(id);
    const inverse = (id === "verrouiller-reference" && choisie?.verrouille) || (id === "afficher-reference" && choisie && !choisie.visible);
    const libelle = inverse ? t(id === "verrouiller-reference" ? "planche.references.deverrouiller" : "planche.references.montrer") : t(c.libelle);
    const court = inverse ? t(id === "verrouiller-reference" ? "planche.references.court.deverrouiller" : "planche.references.court.montrer") : t(c.court);
    return (
      <button key={id} type="button" className={classe} disabled={!d.disponible} title={`${libelle} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={libelle} onClick={() => executer(id)} data-planche-commande={id}>
        <Pictogramme picto={c.picto} /> {court} ({afficherRaccourci(c.raccourci)})
      </button>
    );
  };
  const r = recolement && choisie && recolement.reference === choisie.id ? recolement : null;
  const cm = (v: number) => nombre(v * 100, 1);
  return (
    <div className="planche-controle planche-fonds planche-references" data-planche-references={references.length}>
      {references.length === 0 ? (
        <p className="inspecteur-aide" data-planche-references-vide>{t("planche.references.vide")}</p>
      ) : (
        <ul className="planche-fonds-liste">
          {references.map((x) => (
            <li key={x.id} className={x.id === choisie?.id ? "est-choisi" : ""} data-planche-reference={x.id} data-etat={etats[x.id] ?? "lecture"} data-version={x.version}>
              <button type="button" onClick={() => onChoisir(x.id)} aria-pressed={x.id === choisie?.id}>
                <b translate="no">{x.nom}</b>
                <span className={`planche-fonds-etat ${x.verrouille && x.visible ? "est-cale" : "est-non-cale"}`}>{t(!x.visible ? "planche.references.etat.masquee" : x.verrouille ? "planche.references.etat.verrouillee" : "planche.references.etat.libre", { version: String(x.version) })}</span>
                <small data-planche-reference-source={x.source?.planche}>
                  {x.source
                    ? t(x.source.extraite ? "planche.references.planche.detail-extraite" : "planche.references.planche.detail", { version: String(x.source.version), date: dateHistorique(x.source.modifieLe), triangles: x.triangles.toLocaleString(NOMBRES) })
                    : t("planche.references.detail", { format: x.format.toUpperCase(), triangles: x.triangles.toLocaleString(NOMBRES), date: x.chargeLe.split("-").reverse().join("."), empreinte: x.fichier.empreinte.slice(0, 12) })}
                  {etats[x.id] === "non-pris-en-charge" ? <span data-planche-reference-non-prise-en-charge>{` · ${t("planche.references.format-non-pris-en-charge")}`}</span> : etats[x.id] === "lecture" ? ` · ${t("planche.references.lecture")}` : etats[x.id] === "introuvable" ? ` · ${t(x.source ? "planche.references.planche.introuvable" : "planche.references.introuvable")}` : ""}
                  {etats[x.id] === "step-occupe" && <small data-planche-reference-step-occupe>{t("planche.fabricant.step.erreur.step_occupe")}</small>}
                  {etats[x.id] === "step-indisponible" && <small data-planche-reference-step-indisponible>{t("planche.fabricant.step.erreur.step_indisponible")}</small>}
                  {etats[x.id] === "travailleur-indisponible" && <small>{t("planche.import.travailleur.indisponible")}</small>}
                  {etats[x.id] === "delai" && <small data-planche-reference-delai>{t("planche.references.delai", { minutes: String(DELAI_RELECTURE_MS / 60_000) })}</small>}
                </small>
              </button>
              {(etats[x.id] === "step-occupe" || etats[x.id] === "step-indisponible" || etats[x.id] === "delai") && onReessayerStep && (
                <button type="button" disabled={lecture} data-planche-reference-reessayer={x.id} onClick={() => onReessayerStep(x.id)}>
                  {t("planche.references.step.reessayer")}
                </button>
              )}
              {(() => {
                // (F19, lot 3) Version plus récente de la Planche source : rien ne change tout seul.
                const d = x.source ? planchesCompte?.find((p) => p.id === x.source!.planche) : undefined;
                if (!x.source || !d || d.version <= x.source.version) return null;
                return (
                  <div className="planche-references-nouvelle" data-planche-reference-nouvelle={d.version}>
                    <span className="planche-references-badge">{t("planche.references.planche.nouvelle", { version: String(d.version) })}</span>
                    <button type="button" disabled={lecture} onClick={() => { onChoisir(x.id); onRechargerPlanche(x.id); }} data-planche-reference-recharger-planche={x.id}>{t("planche.references.planche.recharger", { version: String(d.version) })}</button>
                  </div>
                );
              })()}
            </li>
          ))}
        </ul>
      )}
      {choisie && (
        <div className="planche-fonds-fiche" data-planche-reference-fiche={choisie.id}>
          <fieldset className="planche-references-placement" disabled={verrou}>
            <legend>{t("planche.references.placement")}</legend>
            {(["x", "y", "z", "rotation"] as const).map((k) => (
              <label key={k}>
                <span>{k === "rotation" ? t("planche.references.rotation") : `${k.toUpperCase()} (m)`}</span>
                <input value={champs[k]} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") enregistrerPlacement(); }} onBlur={enregistrerPlacement} onChange={(e) => setChamps({ ...champs, [k]: e.target.value })} data-planche-reference-placement={k} />
              </label>
            ))}
          </fieldset>
          {choisie.verrouille && <p className="inspecteur-aide">{t("planche.references.aide-verrou")}</p>}
          <label className="planche-fonds-opacite">
            <span>{t("planche.references.opacite")}</span>
            <input type="range" min={10} max={100} step={5} value={Math.round(choisie.opacite * 100)} disabled={lecture} onKeyDown={arreter} onChange={(e) => onOpacite(Number(e.target.value) / 100)} data-planche-reference-opacite /> {Math.round(choisie.opacite * 100)} %
          </label>
        </div>
      )}
      <label className="planche-fonds-longueur">
        <span>{t("planche.references.unite")}</span>
        <select value={unite} disabled={lecture} onKeyDown={arreter} onChange={(e) => onUnite(e.target.value as UniteReference)} data-planche-reference-unite>
          {(["m", "cm", "mm"] as const).map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>
      </label>
      <p className="inspecteur-aide">{t("planche.references.unite-ifc")}</p>
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.references.barre")}>
        {bouton("charger-reference")}
        {bouton("reference-planche")}
        {bouton("recharger-reference")}
        {bouton("verrouiller-reference")}
        {bouton("afficher-reference")}
        {bouton("supprimer-reference")}
      </div>
      {choixPlanche !== null && (
        <div className="planche-references-choix" role="listbox" aria-label={t("planche.references.reference-planche")} data-planche-choix-planche={typeof choixPlanche === "string" ? choixPlanche : choixPlanche.length}>
          <p className="planche-references-choix-titre">{t("planche.references.planche.choix")} ({afficherRaccourci(COMMANDES_REFERENCES.find((c) => c.id === "reference-planche")!.raccourci)})</p>
          {choixPlanche === "lecture" ? (
            <p className="inspecteur-aide">{t("planche.references.planche.lecture-liste")}</p>
          ) : choixPlanche === "erreur" ? (
            <p className="inspecteur-aide">{t("planche.references.planche.erreur-liste")}</p>
          ) : choixPlanche.length === 0 ? (
            <p className="inspecteur-aide">{t("planche.references.planche.aucune")}</p>
          ) : (
            choixPlanche.map(({ fiche, refusee }) => (
              <button key={fiche.id} type="button" role="option" aria-selected={false} disabled={refusee || lecture} className={refusee ? "est-refusee" : ""} onClick={() => onPrendrePlanche(fiche.id)} data-planche-choix-planche-entree={fiche.id} data-refusee={refusee || undefined}>
                <span translate="no">{fiche.nom}</span>
                <small>{refusee ? t("planche.references.planche.refusee") : t("planche.references.planche.version", { version: String(fiche.version), date: dateHistorique(fiche.modifieLe) })}</small>
              </button>
            ))
          )}
        </div>
      )}
      <h4 className="planche-fonds-titre">{t("planche.references.recolement")}</h4>
      <div className="planche-fonds-auteur">
        <label>
          <span>{t("planche.references.tolerance")}</span>
          <input value={tolerance} inputMode="decimal" disabled={lecture || !choisie} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") enregistrerTolerance(); }} onBlur={enregistrerTolerance} onChange={(e) => setTolerance(e.target.value)} data-planche-reference-tolerance /> cm
        </label>
        {bouton("controler-recolement", "est-principal")}
      </div>
      {r && (
        <div className="planche-fonds-recue" data-planche-recolement={r.resultat.horsTolerance === null ? "non-juge" : String(r.resultat.horsTolerance.length)}>
          <p>
            <b>{t("planche.references.resultat", { points: r.resultat.points.toLocaleString(NOMBRES), moyen: r.resultat.moyen === null ? "—" : cm(r.resultat.moyen), max: r.resultat.max === null ? "—" : cm(r.resultat.max) })}</b>
          </p>
          {r.resultat.horsTolerance === null ? (
            <p>{t("planche.references.non-juge")}</p>
          ) : r.resultat.horsTolerance.length === 0 ? (
            <p>{t("planche.references.dans-tolerance", { tolerance: cm(r.tolerance ?? 0) })}</p>
          ) : (
            <p>
              <b className="est-ecart">{t("planche.references.hors-tolerance", { nombre: String(r.resultat.horsTolerance.length), tolerance: cm(r.tolerance ?? 0) })}</b> :{" "}
              {r.resultat.horsTolerance.slice(0, 12).map((x) => `+${cm(x.ecart)} cm`).join(" · ")}
              {r.resultat.horsTolerance.length > 12 ? " · …" : ""}
            </p>
          )}
        </div>
      )}
      <p className="inspecteur-aide">{t("planche.references.aide-recolement")}</p>
      {(local ?? erreur) && <p className="planche-message" role="alert" data-planche-references-erreur>{local ?? erreur}</p>}
      {note && <p className="inspecteur-aide" data-planche-references-note>{note}</p>}
      <p className="inspecteur-aide">{t("planche.references.aide")}</p>
    </div>
  );
}
