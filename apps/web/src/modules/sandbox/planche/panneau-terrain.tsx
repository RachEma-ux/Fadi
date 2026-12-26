/**
 * Panneau « Terrain du site » (cas 4, lot C3, étape 1 : D6-F8-040, D6-S-005, D6-S-009 ; maquettes
 * `cas-4/maquettes/c3-etape-1a-terrain.png` et `c3-etape-1b-altitude-grille.png`, point 50 validé par Roch le 29.11.2026).
 * Présentation seulement : la lecture dans GeoData et la pose (un pas) sont faites par la Planche.
 */
import type { InfoTerrainSite, ProduitTerrainSite, SourceTerrainLue } from "@parcours/sandbox-planche-model";
import { referenceVerticaleDe } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { afficherRaccourci } from "./outils-planche";

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export interface SaisieTerrain {
  readonly largeur: string;
  readonly profondeur: string;
  readonly pas: string;
  readonly produit: ProduitTerrainSite;
  readonly pasCotes: string;
}

export interface PropsPanneauTerrain {
  readonly saisie: SaisieTerrain;
  readonly centre: { readonly latitude: number; readonly longitude: number } | null;
  readonly plan: { readonly nx: number; readonly ny: number; readonly triangles: number } | null;
  readonly zero: number | null;
  readonly systemeVertical: string | null;
  /** Aucun MNT au centre, mais un MNS (recette F09) : le dire plutôt que « GeoData ne couvre pas ce lieu ». */
  readonly mnsSeul?: boolean;
  /** Source lue au centre (avant chargement) ou celle du terrain chargé. */
  readonly source: SourceTerrainLue | null;
  readonly charge: InfoTerrainSite | null;
  /** Le relief en place a été posé avant que son crédit soit gardé en entier. */
  readonly creditAReprendre: boolean;
  readonly progression: { readonly n: number; readonly total: number } | null;
  readonly erreur: string | null;
  readonly note: string | null;
  readonly lecture: boolean;
  readonly altitudeActive: boolean;
  readonly raccourcis: { readonly altitude: string; readonly grille: string };
  readonly separateur: "." | ",";
  readonly onSaisie: (s: SaisieTerrain) => void;
  readonly onCharger: () => void;
  readonly onAnnuler: () => void;
  readonly onModifierEmplacement: () => void;
  readonly onAltitude: () => void;
  readonly onGrille: () => void;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** États de qualité d'une source de terrain GeoData (codes) : jamais affichés bruts. */
const ETATS_QUALITE = ["conforme", "non-conforme", "sans-cible", "non-evaluee"] as const;
type EtatQualite = (typeof ETATS_QUALITE)[number];
const estEtatQualite = (v: unknown): v is EtatQualite => typeof v === "string" && (ETATS_QUALITE as readonly string[]).includes(v);

/** Date de la fiche : « données du 2026-01-01 » si c'est une date, sinon le texte de la fiche tel quel, présenté comme tel. */
function dateSource(date: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(date) ? t("planche.terrain.version.date", { date: date.slice(0, 10) }) : t("planche.terrain.version.date-texte", { date });
}

export function PanneauTerrain(p: PropsPanneauTerrain) {
  const n = (x: number, d = 2) => x.toFixed(d).replace(".", p.separateur);
  const s = p.saisie;
  const champ = (cle: "largeur" | "profondeur" | "pas" | "pasCotes", desactive = false) => (
    <input
      value={s[cle]}
      inputMode="decimal"
      disabled={p.lecture || desactive}
      onKeyDown={(e) => {
        arreter(e);
        if (e.key === "Enter") (cle === "pasCotes" ? p.onGrille : p.onCharger)();
        if (e.key === "Escape") p.onAnnuler();
      }}
      onChange={(e) => p.onSaisie({ ...s, [cle]: e.target.value })}
      data-planche-terrain-saisie={cle}
    />
  );
  const src = p.source;
  const ref = src ? referenceVerticaleDe(src) : null;
  const memeRef = !!(ref && p.systemeVertical && ref.toUpperCase().replace(/[\s_\-.]+/g, "").includes(p.systemeVertical.toUpperCase().replace(/[\s_\-.]+/g, "")));
  const etatQualite = src ? ((src.qualite as { etat?: unknown } | null)?.etat ?? src.qualite) : null;
  const qualite = estEtatQualite(etatQualite) ? t(`planche.terrain.qualite.${etatQualite}`) : texte(etatQualite);
  // Latitude et longitude signées en hémisphères : 7,1167 O, jamais « -7,1167 E ».
  const hemisphere = (v: number, plus: "nord" | "est", moins: "sud" | "ouest") => t(`planche.terrain.point.${v < 0 ? moins : plus}`, { v: n(Math.abs(v), 4) });
  const attribution = src ? texte(src.attribution) : null;
  const date = src ? (texte(src.date) ?? texte(src.publieeLe)) : null;
  const enCours = p.progression !== null;
  return (
    <div className="planche-controle planche-scinder planche-terrain" data-planche-terrain={p.charge ? "charge" : "reglage"}>
      <p className="inspecteur-aide">{t("planche.terrain.intro", { produit: t(`planche.terrain.intro.${s.produit}`) })}</p>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.terrain.reglages")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t("planche.terrain.centre")}</td>
            <td data-planche-terrain-centre={p.centre ? "oui" : "non"}>
              {p.centre ? t("planche.terrain.centre.valeur", { lat: hemisphere(p.centre.latitude, "nord", "sud"), lon: hemisphere(p.centre.longitude, "est", "ouest") }) : <span className="planche-terrain-nev">{t("planche.terrain.centre.absent")}</span>}{" "}
              <button type="button" onClick={p.onModifierEmplacement} data-planche-terrain-emplacement>
                {t("planche.terrain.modifier")}
              </button>
            </td>
          </tr>
          <tr className="sel">
            <td>{t("planche.terrain.emprise")}</td>
            <td className="planche-reduire-saisie">
              {champ("largeur")} × {champ("profondeur")} {t("planche.terrain.emprise.vue")}
            </td>
          </tr>
          <tr>
            <td>{t("planche.terrain.pas")}</td>
            <td className="planche-reduire-saisie" data-planche-terrain-compte={p.plan ? p.plan.nx * p.plan.ny : ""}>
              {champ("pas")} {p.plan ? t("planche.terrain.pas.compte", { nx: String(p.plan.nx), ny: String(p.plan.ny), triangles: String(p.plan.triangles) }) : "m"}
            </td>
          </tr>
          <tr>
            <td>{t("planche.terrain.produit")}</td>
            <td>
              <span className="planche-terrain-bascule">
                {(["MNT", "MNS"] as const).map((v) => (
                  <button key={v} type="button" className={s.produit === v ? "est-principal" : undefined} aria-pressed={s.produit === v} disabled={p.lecture} onClick={() => p.onSaisie({ ...s, produit: v })} data-planche-terrain-produit={v}>
                    {t(`planche.terrain.produit.${v}`)}
                  </button>
                ))}
              </span>
            </td>
          </tr>
          <tr>
            <td>{t("planche.terrain.cotes")}</td>
            <td data-planche-terrain-zero={p.zero ?? ""}>{p.zero !== null ? t("planche.terrain.cotes.valeur", { systeme: p.systemeVertical?.trim() || t("planche.terrain.non-declare"), zero: n(p.zero) }) : <span className="planche-terrain-nev">{t("planche.terrain.cotes.absent")}</span>}</td>
          </tr>
        </tbody>
      </table>
      <table className="planche-scinder-table" data-planche-terrain-source={src?.versionId ?? ""}>
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.terrain.source")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t("planche.terrain.version")}</td>
            <td>{src ? [texte(src.titre) ?? src.versionId, date ? dateSource(date) : ""].filter(Boolean).join(" · ") : <span className="planche-terrain-nev">{t("planche.terrain.non-evalue")}</span>}</td>
          </tr>
          <tr>
            <td>{t("planche.terrain.reference")}</td>
            <td data-planche-terrain-reference={ref ? (memeRef ? "meme" : "autre") : ""}>
              {ref ? (memeRef ? t("planche.terrain.reference.meme", { ref }) : <span className="planche-terrain-nev">{t("planche.terrain.reference.autre", { ref, systeme: p.systemeVertical ?? t("planche.terrain.non-declare") })}</span>) : <span className="planche-terrain-nev">{t("planche.terrain.non-evalue")}</span>}
            </td>
          </tr>
          <tr>
            <td>{t("planche.terrain.qualite")}</td>
            <td>{qualite ?? <span className="planche-terrain-nev">{t("planche.terrain.non-evalue")}</span>}</td>
          </tr>
          <tr>
            <td>{t("planche.terrain.lacunes")}</td>
            <td data-planche-terrain-lacunes={p.charge ? p.charge.lacunes : ""} className={p.charge && p.charge.lacunes > 0 ? "planche-terrain-nev" : undefined}>
              {p.charge ? (p.charge.lacunes > 0 ? t("planche.terrain.lacunes.valeur", { n: String(p.charge.lacunes) }) : t("planche.terrain.lacunes.aucune")) : t("planche.terrain.lacunes.avant")}
            </td>
          </tr>
          <tr>
            <td>{t("planche.terrain.attribution")}</td>
            <td>{attribution ?? <span className="planche-terrain-nev">{t("planche.terrain.non-evalue")}</span>}</td>
          </tr>
        </tbody>
      </table>
      {p.creditAReprendre && (
        <p className="planche-reduire-note" role="note" data-planche-terrain-credit-ancien>
          {t("planche.terrain.credit-ancien")}
          {p.charge?.cotes?.length ? ` ${t("planche.terrain.credit-ancien.cotes")}` : ""}
          {p.charge?.leve ? ` ${t("planche.terrain.credit-ancien.leve")}` : ""}
        </p>
      )}
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={p.lecture || enCours || !p.plan || !p.centre} onClick={p.onCharger} data-planche-terrain-charger>
          {t("planche.terrain.charger")}
        </button>
        <button type="button" onClick={p.onAnnuler} data-planche-terrain-annuler>
          {t("planche.terrain.annuler")}
        </button>
        {p.progression && (
          <span className="planche-volume-indicatif" data-planche-terrain-progression>
            {t("planche.terrain.statut.lecture", { n: String(p.progression.n), total: String(p.progression.total) })}
          </span>
        )}
      </div>
      {p.erreur ? (
        <p className="planche-reduire-note planche-terrain-erreur" role="alert" data-planche-terrain-erreur>
          {p.erreur}
        </p>
      ) : p.mnsSeul ? (
        <p className="planche-reduire-note planche-terrain-erreur" data-planche-terrain-mns-seul>
          {t("planche.terrain.mns-seul")}
        </p>
      ) : p.note ? (
        <p className="planche-reduire-note" data-planche-terrain-note>
          {p.note}
        </p>
      ) : (
        <p className="planche-reduire-note">{t("planche.terrain.note")}</p>
      )}
      <p className="inspecteur-aide">{t("planche.terrain.touches")}</p>
      {p.charge && (
        <table className="planche-scinder-table" data-planche-terrain-lire>
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.terrain.lire")}</th>
            </tr>
          </thead>
          <tbody>
            <tr className={p.altitudeActive ? "sel" : undefined}>
              <td>{t("planche.terrain.commande.altitude-terrain")}</td>
              <td>
                <button type="button" aria-pressed={p.altitudeActive} onClick={p.onAltitude} data-planche-terrain-altitude>
                  {afficherRaccourci(p.raccourcis.altitude)}
                </button>{" "}
                {t("planche.terrain.altitude.ligne")}
              </td>
            </tr>
            <tr>
              <td>{t("planche.terrain.commande.grille-cotes-terrain")}</td>
              <td className="planche-reduire-saisie">
                <button type="button" disabled={p.lecture} onClick={p.onGrille} data-planche-terrain-grille>
                  {afficherRaccourci(p.raccourcis.grille)}
                </button>{" "}
                {t("planche.terrain.grille.ligne")} {champ("pasCotes")} {t("planche.terrain.grille.groupe")}
              </td>
            </tr>
          </tbody>
        </table>
      )}
      {p.charge && <p className="inspecteur-aide">{t("planche.terrain.lire.note")}</p>}
    </div>
  );
}
