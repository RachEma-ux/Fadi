/**
 * Panneau « Feuilles » (cas 4 du catalogue des extensions, étape 6 : D7-F11-013, D7-F11-012, D7-F11-011 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/etape-6-feuilles-pdf.png`) : liste des feuilles (cochées pour le jeu
 * PDF), aperçu de la feuille choisie (cliquer une fenêtre de vue la choisit), champs de la feuille et du cartouche,
 * réglages de la fenêtre choisie ; barres : nouvelle feuille, supprimer, ajouter / supprimer une fenêtre, exporter la
 * feuille ou le jeu en PDF vectoriel, motif des noms de fichiers.
 */
import { ChampNombre } from "./champ-nombre";
import { filesDuModele, type ZeroProjet, type Balise, type ModificationFeuille, type CompositionFeuille, type ControlesImpression, type PropositionEchelleFormat, type RemplacementsFenetre, type CouleursSortie, type Feuille, type FenetreVue, type FormatCote, type Id, type LigneEchelle, type DefautLisibilite, type LignePlume, type PlanDeCoupe, type TableCalques, type ModificationFenetre, type Niveau, type ZoneCoupe, type CoupeVue, type LigneGabarit, type GenreGabarit, GENRES_GABARIT, type AxoVue, type GenreAxo, GENRES_AXO, ANGLES_CAVALIERE, RAPPORTS_CAVALIERE, ANGLES_PLANOMETRIQUE, axoParDefaut, type PerspectiveVue, APLATS_PERSPECTIVE, type ProfilVue, type ToitureVue, UNITES_PENTE, type CoteControle, valeurControle, referenceControle, type FenetreComposee, pointsDuChemin, type Modele, DESSUS_DEFAUT, DETAIL_OMIS_DEFAUT, hauteurDePlan, CHAMPS_ISO_13567, champsIso13567, nomIso13567, type ReglagesPermis, type Scene, type StyleSortie, COULEURS_SORTIE, ECHELLES_NORMALISEES, PERMIS_DEFAUT, STYLES_SORTIE, EPAISSEURS_TRAITS, ALLONGES, FORMATS_A, HAUTEURS_ISO_3098, ROULEAUX, dimensionsFeuille, TEXTES_DEFAUT, echelleNormalisee, formatA, libelleEchelle, lireLibelleEchelle, luminance, rvbDe, svgFeuille } from "@parcours/sandbox-planche-model";
import { Fragment, useEffect, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_FEUILLES, type Disponibilite, type IdCommandeFeuille } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { VueEchelleVraie } from "./echelle-vraie-vue";
import { apercuHabillagePapier, HabillageFeuilleUi, pointSurPapier, useHabillagePapier, type ActionsHabillagePapier } from "./habillage-feuille-ui";
import { AideReperage, ReperageFenetre, ReperageFeuille, toucherReperage, useSaisieReperage, type ActionsReperage, type DonneesReperage, type EtatReperage } from "./reperage-feuille-ui";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const nombre = (v: number): string => String(Math.round(v * 10) / 10).replace(".", separateur());
export type ChampsFeuille = { numero: string; nom: string; indice: string; projet: string; phase: string; date: string };
const champsDe = (f: Feuille | null): ChampsFeuille => ({ numero: f?.numero ?? "", nom: f?.nom ?? "", indice: f?.indice ?? "", projet: f?.cartouche.projet ?? "", phase: f?.cartouche.phase ?? "", date: f?.cartouche.date ?? "" });
const positionDe = (w: FenetreVue | null) => (w ? `${nombre(w.x)} ; ${nombre(w.y)}` : "");
const CHAMPS_FEUILLE = ["numero", "nom", "indice", "projet", "phase", "date"] as const;
const FORMATS_TABLE: readonly FormatCote[] = ["metres", "metres-mm", "centimetres"];
const PLUMES = ["coupe", "vu", "cache"] as const;
const lireMm = (v: string): number | null => {
  const n = Number(v.trim().replace(",", "."));
  return v.trim() && Number.isFinite(n) ? n : null;
};

/** (C2, D1a) Ligne de la table des échelles : unité, décimales et plumes, chaque champ appliqué en un pas. */
function LigneTableEchelles({ ligne, lecture, onChanger, onRetirer }: { ligne: LigneEchelle; lecture: boolean; onChanger: (l: LigneEchelle) => void; onRetirer: () => void }) {
  const cle = JSON.stringify(ligne.plumes);
  const texteDe = () => Object.fromEntries(PLUMES.map((k) => [k, String(ligne.plumes[k]).replace(".", separateur())])) as Record<(typeof PLUMES)[number], string>;
  const [plumes, setPlumes] = useState(texteDe);
  useEffect(() => setPlumes(texteDe()), [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const libelle = libelleEchelle(ligne.echelle);
  const valider = (k: (typeof PLUMES)[number]) => {
    const v = lireMm(plumes[k]);
    if (v === null || v === ligne.plumes[k]) return;
    onChanger({ ...ligne, plumes: { ...ligne.plumes, [k]: v } });
  };
  return (
    <tr data-planche-table-echelle={libelle}>
      <th scope="row" translate="no">{libelle}</th>
      <td>
        <select value={ligne.format} disabled={lecture} aria-label={t("planche.feuilles.table.format")} onKeyDown={arreter} onChange={(e) => onChanger({ ...ligne, format: e.target.value as FormatCote })} data-planche-table-champ="format">
          {FORMATS_TABLE.map((f) => <option key={f} value={f}>{t(`planche.feuilles.table.format.${f}`)}</option>)}
        </select>
      </td>
      <td>
        <select value={ligne.precision} disabled={lecture || ligne.format !== "metres"} aria-label={t("planche.feuilles.table.precision")} onKeyDown={arreter} onChange={(e) => onChanger({ ...ligne, precision: Number(e.target.value) })} data-planche-table-champ="precision">
          {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </td>
      {PLUMES.map((k) => (
        <td key={k}>
          <ChampNombre value={plumes[k]} disabled={lecture} inputMode="decimal" aria-label={t(`planche.feuilles.table.${k}`)} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(k); }} onBlur={() => valider(k)} onChange={(e) => setPlumes({ ...plumes, [k]: e.target.value })} data-planche-table-champ={k} />
        </td>
      ))}
      <td>
        <button type="button" disabled={lecture} title={t("planche.feuilles.table.retirer", { e: libelle })} aria-label={t("planche.feuilles.table.retirer", { e: libelle })} onClick={onRetirer} data-planche-table-retirer={libelle}>
          <Pictogramme picto={COMMANDES_FEUILLES.find((c) => c.id === "supprimer-fenetre")!.picto} />
        </button>
      </td>
    </tr>
  );
}

/** Gris d'une nouvelle ligne : celui que la sortie en niveaux de gris donne déjà à cette couleur (luminance), rien d'inventé. */
const grisActuel = (c: string): number => {
  const v = rvbDe(c);
  return v ? Math.round((1 - luminance(v)) * 1000) / 10 : 100;
};

/** (C2, D2b) Choix exclusif en pastilles (boutons radio), appliqué en un pas. */
function Pastilles<T extends string>({ nom, valeurs, valeur, lecture, libelle, onChoisir }: { nom: "style" | "couleurs"; valeurs: readonly T[]; valeur: T; lecture: boolean; libelle: (v: T) => string; onChoisir: (v: T) => void }) {
  return (
    <div className="planche-feuilles-pastilles" role="radiogroup" aria-label={t(`planche.feuilles.sortie.${nom}`)}>
      {valeurs.map((v) => (
        <label key={v} className={v === valeur ? "est-choisie" : undefined}>
          <input type="radio" name={`planche-sortie-${nom}`} value={v} checked={v === valeur} disabled={lecture} onKeyDown={arreter} onChange={() => onChoisir(v)} data-planche-sortie={`${nom}:${v}`} />
          {libelle(v)}
        </label>
      ))}
    </div>
  );
}

/** (C2, D2b) Ligne de la table de plumes : couleur de balise, plume (vide = traits de l'échelle) et gris (% de noir). */
function LigneTablePlumes({ ligne, noms, lecture, onChanger, onRetirer }: { ligne: LignePlume; noms: string; lecture: boolean; onChanger: (l: LignePlume) => void; onRetirer: () => void }) {
  const texteDe = () => ({ plume: ligne.plume === undefined ? "" : String(ligne.plume).replace(".", separateur()), gris: String(ligne.gris).replace(".", separateur()) });
  const [v, setV] = useState(texteDe);
  useEffect(() => setV(texteDe()), [ligne.plume, ligne.gris]); // eslint-disable-line react-hooks/exhaustive-deps
  const valider = (k: "plume" | "gris") => {
    if (k === "plume") {
      if (!v.plume.trim()) {
        if (ligne.plume !== undefined) onChanger({ couleur: ligne.couleur, gris: ligne.gris });
        return;
      }
      const n = lireMm(v.plume);
      if (n !== null && n !== ligne.plume) onChanger({ ...ligne, plume: n });
      return;
    }
    const n = lireMm(v.gris);
    if (n !== null && n !== ligne.gris) onChanger({ ...ligne, gris: n });
  };
  return (
    <tr data-planche-table-plume={ligne.couleur}>
      <th scope="row">
        <span className="planche-feuilles-pastille-couleur" style={{ background: ligne.couleur }} aria-hidden="true" /> <span translate="no">{ligne.couleur}</span>
        {noms && <small> {noms}</small>}
      </th>
      {(["plume", "gris"] as const).map((k) => (
        <td key={k}>
          <ChampNombre value={v[k]} disabled={lecture} inputMode="decimal" placeholder={k === "plume" ? t("planche.feuilles.plumes.plume-vide") : undefined} aria-label={t(`planche.feuilles.plumes.${k}`)} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(k); }} onBlur={() => valider(k)} onChange={(e) => setV({ ...v, [k]: e.target.value })} data-planche-plume-champ={k} />
        </td>
      ))}
      <td>
        <button type="button" disabled={lecture} title={t("planche.feuilles.plumes.retirer", { c: ligne.couleur })} aria-label={t("planche.feuilles.plumes.retirer", { c: ligne.couleur })} onClick={onRetirer} data-planche-plume-retirer={ligne.couleur}>
          <Pictogramme picto={COMMANDES_FEUILLES.find((c) => c.id === "supprimer-fenetre")!.picto} />
        </button>
      </td>
    </tr>
  );
}

/** (C2, D2c) Ligne de la table des calques : une balise, son calque de sortie (libre ou en champs ISO 13567), vide = son nom. */
function LigneTableCalques({ balise, calque, iso, lecture, onChanger }: { balise: string; calque: string; iso: boolean; lecture: boolean; onChanger: (calque: string) => void }) {
  const [libre, setLibre] = useState(calque);
  const [champs, setChamps] = useState(() => champsIso13567(calque) ?? { agent: "", element: "", presentation: "", statut: "" });
  useEffect(() => {
    setLibre(calque);
    setChamps(champsIso13567(calque) ?? { agent: "", element: "", presentation: "", statut: "" });
  }, [calque, iso]);
  const validerLibre = () => libre.trim() !== calque && onChanger(libre.trim());
  const validerIso = () => {
    const vide = Object.values(champs).every((v) => !v.replace(/-/g, "").trim());
    const nom = vide ? "" : nomIso13567(champs);
    if (nom === null) return onChanger(`${champs.agent}${champs.element}${champs.presentation}${champs.statut}?`);
    if (nom !== calque) onChanger(nom);
  };
  return (
    <tr data-planche-table-calque={balise}>
      <th scope="row">{balise}</th>
      {iso ? (
        CHAMPS_ISO_13567.map((c) => (
          <td key={c.id}>
            <input value={champs[c.id]} disabled={lecture} maxLength={c.longueur} size={c.longueur + 1} aria-label={`${balise} · ${t(`planche.feuilles.calques.iso.${c.id}`)}`} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerIso(); }} onBlur={validerIso} onChange={(e) => setChamps({ ...champs, [c.id]: e.target.value.toUpperCase() })} data-planche-calque-iso={c.id} />
          </td>
        ))
      ) : (
        <td colSpan={4}>
          <input value={libre} disabled={lecture} placeholder={balise} aria-label={t("planche.feuilles.calques.nom-de", { balise })} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerLibre(); }} onBlur={validerLibre} onChange={(e) => setLibre(e.target.value)} data-planche-calque-nom />
        </td>
      )}
      <td translate="no" data-planche-calque-sortie>{calque || balise}</td>
    </tr>
  );
}

/**
 * (C2, D1b) Dialogue « Imprimer à l'échelle » : papier fixé au format de la feuille, ajustement aucun, contrôles avant
 * l'envoi (échelles déclarées, mire, cadre). Les contrôles renseignent : rien n'est corrigé, rien n'est bloqué.
 */
function DialogueImpression({ feuille, dimensions, controles, onImprimer, onPdf, onAnnuler }: { feuille: Feuille; dimensions: { readonly largeur: number; readonly hauteur: number }; controles: ControlesImpression; onImprimer: () => void; onPdf: () => void; onAnnuler: () => void }) {
  const { largeur, hauteur } = dimensions;
  const format = nomFormatFeuille(feuille);
  const commande = COMMANDES_FEUILLES.find((x) => x.id === "imprimer-feuille")!;
  const ligne = (cle: "echelles" | "mire" | "cadre", ok: boolean, texte: string) => (
    <li className={ok ? "est-ok" : "est-alerte"} data-planche-impression-controle={cle} data-ok={ok ? "oui" : "non"}>
      <span>
        <IconeSandbox nom={ok ? "constatOk" : "constatAttention"} /> {t(`planche.feuilles.impression.${cle}`)}
      </span>
      <small>{texte}</small>
    </li>
  );
  return (
    <section className="planche-feuilles-impression" role="dialog" aria-modal="false" aria-labelledby="planche-impression-titre" data-planche-impression={feuille.id} onKeyDown={(e) => { arreter(e); if (e.key === "Escape") onAnnuler(); }}>
      <h4 id="planche-impression-titre">
        {t("planche.feuilles.impression.titre")} <kbd>{afficherRaccourci(commande.raccourci).replace(/^.*?,\s*(?=Maj\+M|Shift\+M)/, "")}</kbd>
      </h4>
      <p className="inspecteur-aide">{t("planche.feuilles.impression.aide")}</p>
      <dl>
        <dt>{t("planche.feuilles.impression.feuille")}</dt>
        <dd data-planche-impression-feuille>{t("planche.feuilles.impression.feuille-valeur", { numero: feuille.numero, format, sens: t(`planche.feuilles.sens.${feuille.sens}`), largeur: String(largeur), hauteur: String(hauteur) })}</dd>
        <dt>{t("planche.feuilles.impression.papier")}</dt>
        <dd>
          <select disabled value="feuille" aria-label={t("planche.feuilles.impression.papier")} data-planche-impression-papier>
            <option value="feuille">{t("planche.feuilles.impression.papier-valeur", { format, largeur: String(largeur), hauteur: String(hauteur) })}</option>
          </select>
        </dd>
        <dt>{t("planche.feuilles.impression.ajustement")}</dt>
        <dd data-planche-impression-ajustement>{t("planche.feuilles.impression.ajustement-aucun")}</dd>
      </dl>
      <h5>{t("planche.feuilles.impression.controles")}</h5>
      <ul>
        {ligne("echelles", controles.echelles.length > 0, controles.echelles.length ? t("planche.feuilles.impression.echelles-ok", { echelles: controles.echelles.join(", ") }) : t("planche.feuilles.impression.echelles-aucune"))}
        {ligne("mire", controles.mire, t(controles.mire ? "planche.feuilles.impression.mire-ok" : "planche.feuilles.impression.mire-absente"))}
        {ligne("cadre", controles.horsCadre.length === 0, controles.horsCadre.length ? t("planche.feuilles.impression.cadre-hors", { fenetres: controles.horsCadre.join(", ") }) : t("planche.feuilles.impression.cadre-ok"))}
      </ul>
      <div className="planche-feuilles-impression-actions">
        <button type="button" onClick={onAnnuler} data-planche-impression-annuler>{t("planche.feuilles.impression.annuler")}</button>
        <button type="button" onClick={onPdf} data-planche-impression-pdf>{t("planche.feuilles.impression.exporter")}</button>
        <button type="button" className="est-principal" onClick={onImprimer} data-planche-impression-imprimer autoFocus>{t("planche.feuilles.impression.imprimer")}</button>
      </div>
    </section>
  );
}

/** (C2, D3a) Champ en mètres (ou mm papier) : vide = valeur par défaut (affichée en indication), validé à Entrée ou à la sortie. */
function ChampValeur({ valeur, indication, lecture, onValider, donnee, libelle }: { valeur: number | undefined; indication: string; lecture: boolean; onValider: (v: number | undefined) => void; donnee: string; libelle: string }) {
  const texte = () => (valeur === undefined ? "" : String(valeur).replace(".", separateur()));
  const [v, setV] = useState(texte);
  useEffect(() => setV(texte()), [valeur]); // eslint-disable-line react-hooks/exhaustive-deps
  const valider = () => {
    if (!v.trim()) return valeur !== undefined && onValider(undefined);
    const n = lireMm(v);
    if (n === null) return setV(texte());
    if (n !== valeur) onValider(n);
  };
  return <ChampNombre value={v} placeholder={indication} aria-label={libelle} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(); }} onBlur={valider} onChange={(e) => setV(e.target.value)} data-planche-etage-champ={donnee} />;
}

const NATURES_FENETRE = ["scene", "plan-etage", "coupe", "axonometrie", "perspective", "toiture"] as const;

/** (C2, D3d) Réglages d'un profil en long : chemin (lu), profils en travers, référence altimétrique saisie. */
function ProfilFenetre({ p, modele, altitude, lecture, onModifier }: { p: ProfilVue; modele: Modele | null; altitude: boolean; lecture: boolean; onModifier: (p: ProfilVue) => void }) {
  const pts = modele ? pointsDuChemin(modele, p.chemin) : null;
  const longueur = pts ? pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i]!.x, q.y - pts[i]!.y), 0) : 0;
  const [pas, setPas] = useState(p.travers ? String(p.travers.pas).replace(".", separateur()) : "");
  const [largeur, setLargeur] = useState(p.travers ? String(p.travers.largeur).replace(".", separateur()) : "");
  const [reference, setReference] = useState(p.reference ?? "");
  const lire = (v: string) => {
    const n = Number(v.trim().replace(",", "."));
    return v.trim() && Number.isFinite(n) && n > 0 ? n : null;
  };
  const sans = (q: ProfilVue, k: "travers" | "reference"): ProfilVue => {
    const r = { ...q };
    delete (r as { travers?: unknown; reference?: unknown })[k];
    return r;
  };
  const validerTravers = () => {
    const a = lire(pas);
    const b = lire(largeur);
    if (!pas.trim() && !largeur.trim()) return p.travers && onModifier(sans(p, "travers"));
    if (a !== null && b !== null) onModifier({ ...p, travers: { pas: a, largeur: b } });
  };
  const validerReference = () => {
    const r = reference.trim();
    if (r === (p.reference ?? "")) return;
    onModifier(r ? { ...p, reference: r } : sans(p, "reference"));
  };
  return (
    <div className="planche-feuilles-etage" data-planche-profil={p.chemin.length}>
      <p className="planche-feuilles-champ est-large" data-planche-profil-chemin={pts ? pts.length : 0}>
        <span>{t("planche.feuilles.profil.chemin")}</span>
        <span>{pts ? t("planche.feuilles.profil.chemin-lu", { points: String(pts.length), longueur: nombre(longueur) }) : t("planche.feuilles.profil.chemin-perdu")}</span>
      </p>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.profil.pas")}</span>
        <ChampNombre value={pas} placeholder={t("planche.feuilles.profil.sans-travers")} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerTravers(); }} onBlur={validerTravers} onChange={(e) => setPas(e.target.value)} data-planche-profil-champ="pas" />
      </label>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.profil.largeur")}</span>
        <ChampNombre value={largeur} placeholder={t("planche.feuilles.profil.sans-travers")} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerTravers(); }} onBlur={validerTravers} onChange={(e) => setLargeur(e.target.value)} data-planche-profil-champ="largeur" />
      </label>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.profil.reference")}</span>
        <input value={reference} placeholder={t("planche.feuilles.profil.reference-vide")} maxLength={40} disabled={lecture} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerReference(); }} onBlur={validerReference} onChange={(e) => setReference(e.target.value)} data-planche-profil-champ="reference" />
      </label>
      <p className="inspecteur-aide" data-planche-profil-altitude={altitude ? "oui" : "non"}>{t(altitude ? "planche.feuilles.profil.aide-altitude" : "planche.feuilles.profil.aide-sans-altitude")}</p>
    </div>
  );
}

/** (C2, D3d) Réglages d'un plan de toiture : unité de pente, balise des descentes. */
function ToitureFenetre({ v, balises, lecture, onModifier }: { v: ToitureVue; balises: readonly Balise[]; lecture: boolean; onModifier: (v: ToitureVue) => void }) {
  return (
    <div className="planche-feuilles-etage" data-planche-toiture={v.unite}>
      <div className="planche-feuilles-champ est-large">
        <span>{t("planche.feuilles.toiture.unite")}</span>
        <div className="planche-feuilles-pastilles" role="radiogroup" aria-label={t("planche.feuilles.toiture.unite")}>
          {UNITES_PENTE.map((u) => (
            <label key={u} className={u === v.unite ? "est-choisie" : undefined}>
              <input type="radio" name="planche-toiture-unite" value={u} checked={u === v.unite} disabled={lecture} onKeyDown={arreter} onChange={() => onModifier({ ...v, unite: u })} data-planche-toiture-unite={u} />
              {t(`planche.feuilles.toiture.${u}`)}
            </label>
          ))}
        </div>
      </div>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.toiture.descentes")}</span>
        <select value={v.descentes ?? ""} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier(e.target.value ? { ...v, descentes: e.target.value } : { unite: v.unite })} data-planche-toiture-champ="descentes">
          <option value="">{t("planche.feuilles.coupe.non-designe")}</option>
          {balises.map((b) => <option key={b.id} value={b.id} translate="no">{b.nom}</option>)}
        </select>
      </label>
      <p className="inspecteur-aide" data-planche-toiture-aide>{t("planche.feuilles.toiture.aide")}</p>
    </div>
  );
}

/** (C2, D3c) Réglages d'une axonométrie : genre (pastilles), angle, rapport ou verticales selon le genre. */
function AxoFenetre({ a, lecture, onModifier }: { a: AxoVue; lecture: boolean; onModifier: (a: AxoVue) => void }) {
  const nombreAxo = (v: number) => String(v).replace(".", separateur());
  return (
    <div className="planche-feuilles-etage" data-planche-axo={a.genre}>
      <div className="planche-feuilles-champ est-large">
        <span>{t("planche.feuilles.axo.genre")}</span>
        <div className="planche-feuilles-pastilles" role="radiogroup" aria-label={t("planche.feuilles.axo.genre")}>
          {GENRES_AXO.map((g) => (
            <label key={g} className={g === a.genre ? "est-choisie" : undefined}>
              <input type="radio" name="planche-axo-genre" value={g} checked={g === a.genre} disabled={lecture} onKeyDown={arreter} onChange={() => onModifier(axoParDefaut(g as GenreAxo))} data-planche-axo-genre={g} />
              {t(`planche.feuilles.axo.${g}`)}
            </label>
          ))}
        </div>
      </div>
      {a.genre === "cavaliere" && (
        <>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.axo.angle")}</span>
            <select value={a.angle} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ ...a, angle: Number(e.target.value) })} data-planche-axo-champ="angle">
              {ANGLES_CAVALIERE.map((v) => <option key={v} value={v}>{v}°</option>)}
            </select>
          </label>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.axo.rapport")}</span>
            <select value={a.rapport} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ ...a, rapport: Number(e.target.value) })} data-planche-axo-champ="rapport">
              {RAPPORTS_CAVALIERE.map((v) => <option key={v} value={v}>{nombreAxo(v)}</option>)}
            </select>
          </label>
        </>
      )}
      {a.genre === "planometrique" && (
        <>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.axo.rotation")}</span>
            <select value={a.angle} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ ...a, angle: Number(e.target.value) })} data-planche-axo-champ="angle">
              {ANGLES_PLANOMETRIQUE.map((v) => <option key={v} value={v}>{v}° / {90 - v}°</option>)}
            </select>
          </label>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.axo.verticales")}</span>
            <select value={a.reduites ? "2/3" : "1"} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier(e.target.value === "2/3" ? { ...a, reduites: true } : { genre: a.genre, ...(a.angle !== undefined ? { angle: a.angle } : {}) })} data-planche-axo-champ="verticales">
              <option value="1">1</option>
              <option value="2/3">2/3</option>
            </select>
          </label>
        </>
      )}
      <p className="inspecteur-aide" data-planche-axo-aide>{t("planche.feuilles.axo.aide")}</p>
    </div>
  );
}

/** (C2, D3c) Réglages d'une coupe perspective : scène en perspective, plan de coupe, aplat noir ou gris. */
function PerspectiveFenetre({ v, scenes, plans, lecture, onModifier }: { v: PerspectiveVue; scenes: readonly Scene[]; plans: readonly PlanDeCoupe[]; lecture: boolean; onModifier: (v: PerspectiveVue) => void }) {
  return (
    <div className="planche-feuilles-etage" data-planche-perspective={v.aplat}>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.perspective.scene")}</span>
        <select value={v.scene} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ ...v, scene: e.target.value })} data-planche-perspective-champ="scene">
          {scenes.map((s) => <option key={s.id} value={s.id} translate="no">{s.nom}</option>)}
        </select>
      </label>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.perspective.plan")}</span>
        <select value={v.plan} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ ...v, plan: e.target.value })} data-planche-perspective-champ="plan">
          {plans.map((p) => <option key={p.id} value={p.id} translate="no">{p.nom}</option>)}
        </select>
      </label>
      <div className="planche-feuilles-champ est-large">
        <span>{t("planche.feuilles.perspective.aplat")}</span>
        <div className="planche-feuilles-pastilles" role="radiogroup" aria-label={t("planche.feuilles.perspective.aplat")}>
          {APLATS_PERSPECTIVE.map((x) => (
            <label key={x} className={x === v.aplat ? "est-choisie" : undefined}>
              <input type="radio" name="planche-perspective-aplat" value={x} checked={x === v.aplat} disabled={lecture} onKeyDown={arreter} onChange={() => onModifier({ ...v, aplat: x })} data-planche-perspective-aplat={x} />
              {t(`planche.feuilles.perspective.${x}`)}
            </label>
          ))}
        </div>
      </div>
      <p className="inspecteur-aide" data-planche-perspective-aide>{t("planche.feuilles.perspective.aide")}</p>
    </div>
  );
}

/** (C2, D3b) Réglages d'une fenêtre « Coupe » : plans (à décrochement si plusieurs), profondeur, terrain, gabarit. */
function CoupeFenetre({ c, plans, balises, lecture, onModifier }: { c: CoupeVue; plans: readonly PlanDeCoupe[]; balises: readonly Balise[]; lecture: boolean; onModifier: (c: CoupeVue) => void }) {
  const regler = (v: Partial<CoupeVue>) => {
    const n: { -readonly [K in keyof CoupeVue]?: CoupeVue[K] } = { ...c, ...v };
    for (const k of ["profondeur", "tn", "tf", "gabarit"] as const) if (n[k] === undefined || (k === "gabarit" && !n.gabarit?.length)) delete n[k];
    onModifier(n as CoupeVue);
  };
  const [ajout, setAjout] = useState<{ genre: GenreGabarit; valeur: string; pied: string; source: string }>({ genre: "hauteur", valeur: "", pied: "", source: "" });
  const [ajoutRefuse, setAjoutRefuse] = useState(false);
  const ajouterLigne = () => {
    const valeur = lireMm(ajout.valeur);
    const pied = ajout.pied.trim() ? lireMm(ajout.pied) : undefined;
    if (valeur === null || pied === null || (ajout.genre === "prospect" && !(valeur > 0))) return setAjoutRefuse(true);
    const l: LigneGabarit = { genre: ajout.genre, valeur, source: ajout.source.trim(), ...(ajout.genre === "prospect" && pied !== undefined ? { pied } : {}) };
    setAjout({ genre: ajout.genre, valeur: "", pied: "", source: "" });
    setAjoutRefuse(false);
    regler({ gabarit: [...(c.gabarit ?? []), l] });
  };
  const choixBalise = (k: "tn" | "tf") => (
    <label className="planche-feuilles-champ">
      <span>{t(`planche.feuilles.coupe.${k}`)}</span>
      <select value={c[k] ?? ""} disabled={lecture} onKeyDown={arreter} onChange={(e) => regler({ [k]: e.target.value || undefined })} data-planche-coupe-champ={k}>
        <option value="">{t("planche.feuilles.coupe.non-designe")}</option>
        {balises.map((b) => <option key={b.id} value={b.id} translate="no">{b.nom}</option>)}
      </select>
    </label>
  );
  return (
    <div className="planche-feuilles-etage" data-planche-coupe={c.plans.join(" ")}>
      <div className="planche-feuilles-champ est-large planche-feuilles-demi" role="group" aria-label={t("planche.feuilles.coupe.plans")}>
        <span>{t("planche.feuilles.coupe.plans")}</span>
        <div>
          {plans.map((p) => {
            const coche = c.plans.includes(p.id);
            const suivants = coche ? c.plans.filter((x) => x !== p.id) : [...c.plans, p.id];
            return (
              <label key={p.id} className="planche-feuilles-coche">
                <input type="checkbox" checked={coche} disabled={lecture || (coche && c.plans.length === 1)} onKeyDown={arreter} onChange={() => regler({ plans: suivants })} data-planche-coupe-plan={p.nom} />
                <span translate="no">{p.nom}</span>
              </label>
            );
          })}
          <small className="inspecteur-aide">{t(c.plans.length > 1 ? "planche.feuilles.coupe.decrochement" : "planche.feuilles.coupe.plans-aide")}</small>
        </div>
      </div>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.coupe.profondeur")}</span>
        <ChampValeur valeur={c.profondeur} indication={t("planche.feuilles.coupe.profondeur-plan")} lecture={lecture} onValider={(v) => regler({ profondeur: v })} donnee="profondeur" libelle={t("planche.feuilles.coupe.profondeur")} />
      </label>
      {choixBalise("tn")}
      {choixBalise("tf")}
      <p className="inspecteur-aide" data-planche-coupe-terrain={c.tn || c.tf ? "designe" : "non-designe"}>{t(c.tn || c.tf ? "planche.feuilles.coupe.terrain-aide" : "planche.feuilles.coupe.terrain-absent")}</p>
      <div className="planche-feuilles-champ est-large planche-feuilles-zones" role="group" aria-label={t("planche.feuilles.coupe.gabarit")} data-planche-coupe-gabarit={c.gabarit?.length ?? 0}>
        <span>{t("planche.feuilles.coupe.gabarit")}</span>
        <div>
          {(c.gabarit ?? []).map((l, i) => (
            <div key={i} className="planche-feuilles-zone" data-planche-gabarit-ligne={i}>
              <span>
                {t(`planche.feuilles.coupe.gabarit.${l.genre}`)} {String(l.valeur).replace(".", separateur())}
                {l.genre === "prospect" ? "" : " m"} <small>{l.source || t("planche.feuilles.coupe.non-evaluee")}</small>
              </span>
              <button type="button" disabled={lecture} onClick={() => regler({ gabarit: (c.gabarit ?? []).filter((_, j) => j !== i) })} data-planche-gabarit-retirer={i}>{t("planche.feuilles.etage.zone-retirer")}</button>
            </div>
          ))}
          <div className="planche-feuilles-zone">
            <select value={ajout.genre} disabled={lecture} aria-label={t("planche.feuilles.coupe.gabarit-genre")} onKeyDown={arreter} onChange={(e) => setAjout({ ...ajout, genre: e.target.value as GenreGabarit })} data-planche-gabarit-champ="genre">
              {GENRES_GABARIT.map((g) => <option key={g} value={g}>{t(`planche.feuilles.coupe.gabarit.${g}`)}</option>)}
            </select>
            <ChampNombre value={ajout.valeur} placeholder={t(`planche.feuilles.coupe.gabarit-valeur.${ajout.genre}`)} aria-label={t(`planche.feuilles.coupe.gabarit-valeur.${ajout.genre}`)} disabled={lecture} inputMode="decimal" onKeyDown={arreter} onChange={(e) => { setAjout({ ...ajout, valeur: e.target.value }); setAjoutRefuse(false); }} data-planche-gabarit-champ="valeur" />
            {ajout.genre === "prospect" && <ChampNombre value={ajout.pied} placeholder={t("planche.feuilles.coupe.gabarit-pied")} aria-label={t("planche.feuilles.coupe.gabarit-pied")} disabled={lecture} inputMode="decimal" onKeyDown={arreter} onChange={(e) => setAjout({ ...ajout, pied: e.target.value })} data-planche-gabarit-champ="pied" />}
            <input value={ajout.source} placeholder={t("planche.feuilles.coupe.gabarit-source")} aria-label={t("planche.feuilles.coupe.gabarit-source")} disabled={lecture} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") ajouterLigne(); }} onChange={(e) => setAjout({ ...ajout, source: e.target.value })} data-planche-gabarit-champ="source" />
            <button type="button" disabled={lecture || !ajout.valeur.trim()} onClick={ajouterLigne} data-planche-gabarit-ajouter>{t("planche.feuilles.coupe.gabarit-ajouter")}</button>
          </div>
          {ajoutRefuse && <small role="alert" className="planche-feuilles-alerte">{t("planche.feuilles.coupe.gabarit-refuse")}</small>}
          <small className="inspecteur-aide">{t("planche.feuilles.coupe.gabarit-aide")}</small>
        </div>
      </div>
    </div>
  );
}

/**
 * (C2, D3a) Nature de la vue (réglage de la fenêtre, sans raccourci) : Scène ou Plan d'étage (niveau, hauteur de coupe,
 * éléments hauts en tirets, zones à hauteur locale), sections ouvertes signalées, objet selon l'échelle.
 */
function NatureVueFenetre({ w, niveaux, plans, scenes, modele, altitudeEmplacement, numeroSource, balises, lecture, ouvertes, dessin, onDessiner, onModifier, onEchelleMax, onChoisirSource }: { w: FenetreVue; niveaux: readonly Niveau[]; plans: readonly PlanDeCoupe[]; scenes: readonly Scene[]; modele: Modele | null; altitudeEmplacement: boolean; numeroSource: number; balises: readonly Balise[]; lecture: boolean; onChoisirSource: (id: string) => void; ouvertes: number; dessin: boolean; onDessiner: () => void; onModifier: (v: ModificationFenetre) => void; onEchelleMax: (balise: Id, echelle: number | null) => void }) {
  const nature = w.nature ?? "scene";
  const e = w.nature === "plan-etage" ? w.etage : undefined;
  const niveau = e ? niveaux.find((n) => n.id === e.niveau) : undefined;
  const hauteur = e?.hauteur ?? (niveau ? hauteurDePlan(niveau) : undefined);
  const [saisie, setSaisie] = useState("");
  const [saisieRefusee, setSaisieRefusee] = useState(false);
  const regler = (v: Partial<NonNullable<FenetreVue["etage"]>>) => {
    if (!e) return;
    const n = { ...e, ...v };
    for (const k of ["hauteur", "dessus", "zones"] as const) if (n[k] === undefined || (k === "zones" && !n.zones?.length)) delete n[k];
    onModifier({ etage: n });
  };
  const ajouterZone = () => {
    const m = saisie.split(";").map((x) => lireMm(x));
    if (!e || m.length !== 4 || m.some((x) => x === null) || hauteur === undefined) return setSaisieRefusee(true);
    const [x0, y0, x1, y1] = m as number[];
    setSaisie("");
    setSaisieRefusee(false);
    regler({ zones: [...(e.zones ?? []), { contour: [{ x: x0!, y: y0! }, { x: x1!, y: y0! }, { x: x1!, y: y1! }, { x: x0!, y: y1! }], hauteur }] });
  };
  const modifierZone = (i: number, z: ZoneCoupe | null) => regler({ zones: (e?.zones ?? []).flatMap((x, j) => (j !== i ? [x] : z ? [z] : [])) });
  const choisir = (v: (typeof NATURES_FENETRE)[number]) => {
    const rien = { etage: undefined, coupeVue: undefined, axo: undefined, perspective: undefined, profil: undefined, toiture: undefined } as const;
    if (v === "toiture") return onModifier({ ...rien, nature: "toiture", toiture: { unite: "pourcent" } });
    if (v === "scene") return onModifier({ nature: undefined, ...rien });
    if (v === "coupe") return plans[0] && onModifier({ ...rien, nature: "coupe", coupeVue: { plans: [plans[0].id] } });
    if (v === "axonometrie") return onModifier({ ...rien, nature: "axonometrie", axo: axoParDefaut("isometrique") });
    if (v === "perspective") return enPerspective[0] && plans[0] && onModifier({ ...rien, nature: "perspective", perspective: { scene: enPerspective[0].id, plan: plans[0].id, aplat: "noir" } });
    const bas = niveaux[niveaux.length - 1];
    if (bas) onModifier({ ...rien, nature: "plan-etage", etage: { niveau: bas.id } });
  };
  const enPerspective = scenes.filter((s) => s.projection === "perspective");
  const indisponible = (v: (typeof NATURES_FENETRE)[number]) => (v === "plan-etage" && niveaux.length === 0) || (v === "coupe" && plans.length === 0) || (v === "perspective" && (plans.length === 0 || enPerspective.length === 0));
  const etendue = (z: ZoneCoupe) => {
    const xs = z.contour.map((p) => p.x);
    const ys = z.contour.map((p) => p.y);
    return t("planche.feuilles.etage.zone-etendue", { largeur: nombre(Math.max(...xs) - Math.min(...xs)), profondeur: nombre(Math.max(...ys) - Math.min(...ys)) });
  };
  return (
    <>
      <div className="planche-feuilles-champ est-large" data-planche-nature={nature}>
        <span>{t("planche.feuilles.nature")}</span>
        <div className="planche-feuilles-pastilles" role="radiogroup" aria-label={t("planche.feuilles.nature")}>
          {w.nature === "detail" || w.nature === "profil" || w.nature === "facade" ? (
            <label className="est-choisie">
              <input type="radio" name="planche-nature-vue" value={w.nature} checked disabled data-planche-nature-choix={w.nature} />
              {t(`planche.feuilles.nature.${w.nature}`)}
            </label>
          ) : (
            NATURES_FENETRE.map((v) => (
              <label key={v} className={v === nature ? "est-choisie" : undefined}>
                <input type="radio" name="planche-nature-vue" value={v} checked={v === nature} disabled={lecture || indisponible(v)} onKeyDown={arreter} onChange={() => choisir(v)} data-planche-nature-choix={v} />
                {t(`planche.feuilles.nature.${v}`)}
              </label>
            ))
          )}
        </div>
      </div>
      {nature === "scene" && niveaux.length === 0 && <p className="inspecteur-aide" data-planche-nature-sans-niveau>{t("planche.feuilles.nature.sans-niveau")}</p>}
      {nature === "scene" && plans.length === 0 && <p className="inspecteur-aide" data-planche-nature-sans-plan>{t("planche.feuilles.nature.sans-plan")}</p>}
      {nature === "scene" && plans.length > 0 && enPerspective.length === 0 && <p className="inspecteur-aide" data-planche-nature-sans-perspective>{t("planche.feuilles.nature.sans-perspective")}</p>}
      {w.profil && <ProfilFenetre key={w.id} p={w.profil} modele={modele} altitude={altitudeEmplacement} lecture={lecture} onModifier={(p) => onModifier({ profil: p })} />}
      {w.toiture && <ToitureFenetre v={w.toiture} balises={balises} lecture={lecture} onModifier={(x) => onModifier({ toiture: x })} />}
      {w.axo && <AxoFenetre a={w.axo} lecture={lecture} onModifier={(a) => onModifier({ axo: a })} />}
      {w.perspective && <PerspectiveFenetre v={w.perspective} scenes={enPerspective} plans={plans} lecture={lecture} onModifier={(p) => onModifier({ perspective: p })} />}
      {w.coupeVue && <CoupeFenetre c={w.coupeVue} plans={plans} balises={balises} lecture={lecture} onModifier={(c) => onModifier({ coupeVue: c })} />}
      {w.detail && (
        <div className="planche-feuilles-champ est-large planche-feuilles-lien" data-planche-detail={w.detail.repere}>
          <span>
            {t("planche.feuilles.detail.lie", { repere: String(w.detail.repere), fenetre: String(numeroSource) })}
            <small>{t("planche.feuilles.detail.aide")}</small>
          </span>
          <button type="button" onClick={() => onChoisirSource(w.detail!.source)} data-planche-detail-source>{t("planche.feuilles.detail.source")}</button>
        </div>
      )}
      {e && (
        <div className="planche-feuilles-etage" data-planche-etage={niveau?.nom ?? ""}>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.etage.niveau")}</span>
            <select value={e.niveau} disabled={lecture} onKeyDown={arreter} onChange={(x) => onModifier({ etage: { ...e, niveau: x.target.value } })} data-planche-etage-champ="niveau">
              {!niveau && <option value={e.niveau}>{t("planche.feuilles.etage.niveau-absent")}</option>}
              {niveaux.map((n) => <option key={n.id} value={n.id} translate="no">{n.nom}</option>)}
            </select>
          </label>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.etage.hauteur")}</span>
            <ChampValeur valeur={e.hauteur} indication={niveau ? nombre(hauteurDePlan(niveau)) : ""} lecture={lecture} onValider={(v) => regler({ hauteur: v })} donnee="hauteur" libelle={t("planche.feuilles.etage.hauteur")} />
          </label>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.etage.dessus")}</span>
            <ChampValeur valeur={e.dessus} indication={nombre(DESSUS_DEFAUT)} lecture={lecture} onValider={(v) => regler({ dessus: v })} donnee="dessus" libelle={t("planche.feuilles.etage.dessus")} />
          </label>
          <p className="inspecteur-aide">{t("planche.feuilles.etage.aide", { hauteur: hauteur === undefined ? "" : nombre(hauteur), dessus: nombre(e.dessus ?? DESSUS_DEFAUT) })}</p>
          <div className="planche-feuilles-champ est-large planche-feuilles-zones" role="group" aria-label={t("planche.feuilles.etage.zones")} data-planche-etage-zones={e.zones?.length ?? 0}>
            <span>{t("planche.feuilles.etage.zones")}</span>
            <div>
              {(e.zones ?? []).map((z, i) => (
                <div key={i} className="planche-feuilles-zone" data-planche-etage-zone={i}>
                  <span>{t("planche.feuilles.etage.zone", { numero: String(i + 1) })} <small>{etendue(z)}</small></span>
                  <ChampValeur valeur={z.hauteur} indication="" lecture={lecture} onValider={(v) => v !== undefined && modifierZone(i, { ...z, hauteur: v })} donnee={`zone-${i}`} libelle={t("planche.feuilles.etage.zone-hauteur", { numero: String(i + 1) })} />
                  <button type="button" disabled={lecture} onClick={() => modifierZone(i, null)} data-planche-etage-zone-retirer={i}>{t("planche.feuilles.etage.zone-retirer")}</button>
                </div>
              ))}
              <div className="planche-feuilles-zone">
                <button type="button" className={dessin ? "est-actif" : undefined} aria-pressed={dessin} disabled={lecture} onClick={onDessiner} data-planche-etage-dessiner>{t(dessin ? "planche.feuilles.etage.dessiner-fin" : "planche.feuilles.etage.dessiner")}</button>
                <ChampNombre value={saisie} placeholder={t("planche.feuilles.etage.saisie-indication")} aria-label={t("planche.feuilles.etage.saisie")} disabled={lecture} inputMode="decimal" onKeyDown={(x) => { arreter(x); if (x.key === "Enter") ajouterZone(); }} onChange={(x) => { setSaisie(x.target.value); setSaisieRefusee(false); }} data-planche-etage-saisie />
                <button type="button" disabled={lecture || !saisie.trim()} onClick={ajouterZone} data-planche-etage-ajouter>{t("planche.feuilles.etage.ajouter")}</button>
              </div>
              {saisieRefusee && <small role="alert" className="planche-feuilles-alerte">{t("planche.feuilles.etage.saisie-refusee")}</small>}
              <small className="inspecteur-aide">{t(dessin ? "planche.feuilles.etage.dessin-aide" : "planche.feuilles.etage.zones-aide")}</small>
            </div>
          </div>
        </div>
      )}
      {ouvertes > 0 && <p className="inspecteur-aide planche-feuilles-alerte" role="alert" data-planche-fenetre-ouvertes={ouvertes}>{t("planche.feuilles.ouvertes", { nombre: String(ouvertes) })}</p>}
      <details className="planche-feuilles-selon-echelle" data-planche-selon-echelle={w.detailOmis ?? ""}>
        <summary>{t("planche.feuilles.selon-echelle")}</summary>
        <label className="planche-feuilles-champ">
          <span>{t("planche.feuilles.selon-echelle.detail")}</span>
          <ChampValeur valeur={w.detailOmis} indication={nombre(nature === "plan-etage" ? DETAIL_OMIS_DEFAUT : 0)} lecture={lecture} onValider={(v) => onModifier({ detailOmis: v })} donnee="detail-omis" libelle={t("planche.feuilles.selon-echelle.detail")} />
        </label>
        {balises.length > 0 && (
          <table>
            <thead>
              <tr>
                <th scope="col">{t("planche.feuilles.remplacements.balise")}</th>
                <th scope="col">{t("planche.feuilles.selon-echelle.jusqua")}</th>
              </tr>
            </thead>
            <tbody>
              {balises.map((b) => (
                <tr key={b.id}>
                  <td translate="no">{b.nom}</td>
                  <td>
                    <select value={b.echelleMax === undefined ? "" : String(b.echelleMax)} disabled={lecture} aria-label={t("planche.feuilles.selon-echelle.jusqua-de", { nom: b.nom })} onKeyDown={arreter} onChange={(x) => onEchelleMax(b.id, x.target.value ? Number(x.target.value) : null)} data-planche-balise-echelle-max={b.nom}>
                      <option value="">{t("planche.feuilles.selon-echelle.toujours")}</option>
                      {b.echelleMax !== undefined && !echelleNormalisee(b.echelleMax) && <option value={String(b.echelleMax)}>{libelleEchelle(b.echelleMax)}</option>}
                      {ECHELLES_NORMALISEES.map((x) => <option key={x} value={String(x)}>{libelleEchelle(x)}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <small className="inspecteur-aide">{t("planche.feuilles.selon-echelle.aide")}</small>
      </details>
    </>
  );
}

/** (C2, D1d) Remplacements de la fenêtre : balises cachées, plume par balise, poché de la vue ; la scène reste inchangée. */
/** (C2, D4a, D7-F11-154, -179, R-015, -074) Cotes de la fenêtre : reprises du modèle, posées sur la feuille, niveaux, TN. */
function CotesFenetre({ w, wc, balises, lecture, onModifier, onRetirer }: { w: FenetreVue; wc: FenetreComposee; balises: readonly Balise[]; lecture: boolean; onModifier: (v: ModificationFenetre) => void; onRetirer: (orphelines: boolean) => void }) {
  const c = wc.cotes;
  if (!c) return null;
  const tn = w.coupeVue?.tn ? balises.find((b) => b.id === w.coupeVue!.tn) : undefined;
  return (
    <div className="planche-feuilles-etage" data-planche-cotes>
      <p className="planche-feuilles-section">{t("planche.feuilles.cotes.titre")}</p>
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.cotes.modele")}</span>
        <span>
          <input type="checkbox" checked={w.cotesModele !== false} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ cotesModele: e.target.checked ? undefined : false })} data-planche-cotes-modele />
          {" "}{t("planche.feuilles.cotes.reprendre")}{" "}
          <small data-planche-cotes-compte={`${c.reprises}/${c.nonReprises.length}`}>{t("planche.feuilles.cotes.compte", { reprises: String(c.reprises), non: String(c.nonReprises.length) })}</small>
        </span>
      </label>
      {c.nonReprises.length > 0 && <p className="inspecteur-aide" data-planche-cotes-non-reprises={c.nonReprises.length}>{t("planche.feuilles.cotes.non-reprises")}</p>}
      <p className="planche-feuilles-champ" data-planche-cotes-feuille={`${c.feuille}/${c.orphelines}`}>
        <span>{t("planche.feuilles.cotes.feuille")}</span>
        <span>
          {c.feuille}
          {c.orphelines > 0 && <small> {t("planche.feuilles.cotes.orphelines", { n: String(c.orphelines) })}</small>}
          {c.orphelines > 0 && <button type="button" disabled={lecture} onClick={() => onRetirer(true)} data-planche-cotes-retirer="orphelines">{t("planche.feuilles.cotes.retirer-orphelines")}</button>}
          {c.feuille > 0 && <button type="button" disabled={lecture} onClick={() => onRetirer(false)} data-planche-cotes-retirer="toutes">{t("planche.feuilles.cotes.retirer")}</button>}
        </span>
      </p>
      {w.nature === "coupe" && (
        <>
          <p className="planche-feuilles-champ" data-planche-cotes-chaines={(w.chainesNiveaux ?? []).length}>
            <span>{t("planche.feuilles.cotes.chaines")}</span>
            <span>
              {(w.chainesNiveaux ?? []).length}
              {(w.chainesNiveaux ?? []).length > 0 && <button type="button" disabled={lecture} onClick={() => onModifier({ chainesNiveaux: undefined })} data-planche-cotes-retirer="chaines">{t("planche.feuilles.cotes.retirer")}</button>}
            </span>
          </p>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.cotes.hauteur-tn")}</span>
            <input type="checkbox" checked={w.hauteurTN === true} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifier({ hauteurTN: e.target.checked ? true : undefined })} data-planche-cotes-hauteur-tn />
          </label>
          <p className="inspecteur-aide" data-planche-cotes-tn={tn ? "designe" : "absent"}>{tn ? t("planche.feuilles.cotes.tn-designe", { nom: tn.nom }) : t("planche.feuilles.cotes.tn-absent")}</p>
        </>
      )}
    </div>
  );
}

/**
 * (C2, D4b) Annotations automatiques d'une fenêtre (réglages, sans raccourci) : repères de coupe et de détail, étiquettes
 * de baies, escaliers, files de trame ; liste des files de trame du modèle (guides nommés dans Info entité).
 */
function AnnotationsFenetre({ w, files, lecture, onModifier }: { w: FenetreVue; files: readonly { readonly nom: string; readonly sens: "vertical" | "horizontal" }[]; lecture: boolean; onModifier: (v: ModificationFenetre) => void }) {
  const enPlan = w.nature === undefined || w.nature === "plan-etage";
  const puce = (cle: string, actif: boolean, changer: () => void, attr: string) => (
    <button type="button" className="planche-feuilles-puce" aria-pressed={actif} disabled={lecture} onClick={changer} data-planche-annotation={attr}>
      {t(cle as "planche.feuilles.annotations.reperes")}
    </button>
  );
  const verticales = files.filter((f) => f.sens === "vertical").map((f) => f.nom);
  const horizontales = files.filter((f) => f.sens === "horizontal").map((f) => f.nom);
  return (
    <div className="planche-feuilles-etage" data-planche-annotations>
      <p className="planche-feuilles-section">{t("planche.feuilles.annotations.titre")}</p>
      <div className="planche-feuilles-puces">
        {enPlan && puce("planche.feuilles.annotations.reperes", w.reperesCoupe !== false, () => onModifier({ reperesCoupe: w.reperesCoupe === false ? undefined : false }), "reperes")}
        {enPlan && puce("planche.feuilles.annotations.baies", w.etiquettesBaies === true, () => onModifier({ etiquettesBaies: w.etiquettesBaies ? undefined : true }), "baies")}
        {enPlan && puce("planche.feuilles.annotations.escaliers", w.escaliersPlan === true, () => onModifier({ escaliersPlan: w.escaliersPlan ? undefined : true }), "escaliers")}
        {puce("planche.feuilles.annotations.files", w.filesTrame === true, () => onModifier({ filesTrame: w.filesTrame ? undefined : true }), "files")}
      </div>
      {w.filesTrame && (
        <table className="planche-feuilles-files" data-planche-files={files.length}>
          <thead>
            <tr>
              <th>{t("planche.feuilles.annotations.files.file")}</th>
              <th>{t("planche.feuilles.annotations.files.guide")}</th>
              <th>{t("planche.feuilles.annotations.files.bulles")}</th>
            </tr>
          </thead>
          <tbody>
            {verticales.length > 0 && (
              <tr>
                <td translate="no">{verticales.join(", ")}</td>
                <td>{t("planche.feuilles.annotations.files.verticaux")}</td>
                <td>{t("planche.feuilles.annotations.files.haut")}</td>
              </tr>
            )}
            {horizontales.length > 0 && (
              <tr>
                <td translate="no">{horizontales.join(", ")}</td>
                <td>{t("planche.feuilles.annotations.files.horizontaux")}</td>
                <td>{t("planche.feuilles.annotations.files.gauche")}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      <p className="inspecteur-aide">{t(files.length ? "planche.feuilles.annotations.aide" : "planche.feuilles.annotations.aide-sans-file")}</p>
    </div>
  );
}

/** (C2, D4a, D7-F11-145) Cotes de contrôle de la feuille : valeur lue, formule et source saisies, détail au toucher. */
function ControlesFeuille({ controles, modele, zero, lecture, onModifier, onRetirer }: { controles: readonly CoteControle[]; modele: Modele | null; zero: ZeroProjet; lecture: boolean; onModifier: (id: string, v: Partial<Pick<CoteControle, "nom" | "formule" | "source">>) => void; onRetirer: (id: string) => void }) {
  const [ouverte, setOuverte] = useState<string | null>(null);
  if (!modele || controles.length === 0) return null;
  const sep = LANGUE_INTERFACE === "en" ? "." : ",";
  const ref = referenceControle(modele, zero);
  const coord = (id: Id) => {
    const p = modele.racine.sommets[id]?.position;
    return p ? `(${[p.x, p.y, p.z].map((v) => v.toFixed(2).replace(".", sep)).join(" ; ")})` : t("planche.feuilles.controles.non-renseigne");
  };
  const champ = (c: CoteControle, k: "nom" | "formule" | "source") => (
    <input defaultValue={c[k]} key={`${c.id}:${k}:${c[k]}`} maxLength={k === "nom" ? 80 : 200} disabled={lecture} placeholder={k === "source" ? t("planche.feuilles.controles.source-absente") : ""} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} onBlur={(e) => e.target.value !== c[k] && onModifier(c.id, { [k]: e.target.value })} data-planche-controle-champ={k} />
  );
  return (
    <fieldset className="planche-feuilles-controles" data-planche-controles={controles.length}>
      <legend>{t("planche.feuilles.controles.titre")}</legend>
      <table>
        <thead>
          <tr>
            <th scope="col">{t("planche.feuilles.controles.nom")}</th>
            <th scope="col">{t("planche.feuilles.controles.valeur")}</th>
            <th scope="col">{t("planche.feuilles.controles.formule")}</th>
            <th scope="col">{t("planche.feuilles.controles.source")}</th>
            <th scope="col" aria-label={t("planche.feuilles.controles.retirer")} />
          </tr>
        </thead>
        <tbody>
          {controles.map((c) => {
            const v = valeurControle(modele, c);
            return (
              <Fragment key={c.id}>
                <tr data-planche-controle={c.id} onClick={() => setOuverte(ouverte === c.id ? null : c.id)}>
                  <td>{champ(c, "nom")}</td>
                  <td data-planche-controle-valeur={v === null ? "" : v.toFixed(2)}>{v === null ? t("planche.feuilles.controles.non-renseigne") : `${v.toFixed(2).replace(".", sep)} m`}</td>
                  <td>{champ(c, "formule")}</td>
                  <td>{champ(c, "source")}</td>
                  <td>
                    <button type="button" disabled={lecture} onClick={(e) => { e.stopPropagation(); onRetirer(c.id); }} data-planche-controle-retirer={c.id}>{t("planche.feuilles.controles.retirer")}</button>
                  </td>
                </tr>
                {ouverte === c.id && (
                  <tr data-planche-controle-detail={c.id}>
                    <td colSpan={5}>
                      <small>
                        {t("planche.feuilles.controles.points", { a: coord(c.a), b: coord(c.b) })}
                        <br />
                        {ref.altitude === null ? t("planche.feuilles.controles.reference-absente") : t("planche.feuilles.controles.reference", { alt: ref.altitude.toFixed(2).replace(".", sep) })}
                        <br />
                        {t("planche.feuilles.controles.formule")} : {c.formule || t("planche.feuilles.controles.non-renseigne")} · {c.source || t("planche.feuilles.controles.source-absente")}
                      </small>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <p className="inspecteur-aide">{t("planche.feuilles.controles.aide")}</p>
    </fieldset>
  );
}

function RemplacementsFenetreVue({ w, balises, lecture, onModifier, onRevenir }: { w: FenetreVue; balises: readonly Balise[]; lecture: boolean; onModifier: (r: RemplacementsFenetre | undefined) => void; onRevenir: () => void }) {
  const r = w.remplacements ?? {};
  const [plumes, setPlumes] = useState<Record<string, string>>({});
  // Saisies en cours oubliées quand la fenêtre ou ses plumes changent (autre fenêtre, « Revenir à la scène », annuler).
  const clePlumes = `${w.id}:${JSON.stringify(r.plumes ?? [])}`;
  useEffect(() => setPlumes({}), [clePlumes]);
  const [ouvert, setOuvert] = useState(!!w.remplacements);
  const appliquer = (n: RemplacementsFenetre) => {
    const propre: RemplacementsFenetre = { ...(n.cachees?.length ? { cachees: n.cachees } : {}), ...(n.plumes?.length ? { plumes: n.plumes } : {}), ...(n.poche ? { poche: n.poche } : {}) };
    onModifier(Object.keys(propre).length ? propre : undefined);
  };
  const plumeDe = (id: string) => r.plumes?.find((x) => x.balise === id)?.plume;
  const validerPlume = (id: string) => {
    const brut = (plumes[id] ?? "").trim();
    const autres = (r.plumes ?? []).filter((x) => x.balise !== id);
    if (!brut) return appliquer({ ...r, plumes: autres });
    const n = Number(brut.replace(",", "."));
    if (!Number.isFinite(n)) return;
    appliquer({ ...r, plumes: [...autres, { balise: id, plume: n }] });
  };
  const resume = [r.cachees?.length ? t("planche.feuilles.remplacements.resume-cachees", { nombre: String(r.cachees.length) }) : "", r.plumes?.length ? t("planche.feuilles.remplacements.resume-plumes", { nombre: String(r.plumes.length) }) : "", r.poche ? t(`planche.feuilles.remplacements.poche.${r.poche}`) : ""].filter(Boolean).join(" ; ");
  return (
    <details className="planche-feuilles-remplacements" open={ouvert} onToggle={(e) => setOuvert(e.currentTarget.open)} data-planche-remplacements={resume}>
      <summary>
        {t("planche.feuilles.remplacements")}
        <small>{resume ? `${resume} ; ${t("planche.feuilles.remplacements.scene-intacte")}` : t("planche.feuilles.remplacements.aucun")}</small>
      </summary>
      {balises.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">{t("planche.feuilles.remplacements.balise")}</th>
              <th scope="col">{t("planche.feuilles.remplacements.cachee")}</th>
              <th scope="col">{t("planche.feuilles.remplacements.plume")}</th>
            </tr>
          </thead>
          <tbody>
            {balises.map((b) => {
              const cachee = r.cachees?.includes(b.id) ?? false;
              const p = plumeDe(b.id);
              return (
                <tr key={b.id} data-planche-remplacement-balise={b.nom}>
                  <th scope="row">
                    <span className="planche-feuilles-pastille-couleur" style={{ background: b.couleur }} aria-hidden="true" /> <span translate="no">{b.nom}</span>
                  </th>
                  <td>
                    <input type="checkbox" checked={cachee} disabled={lecture} aria-label={t("planche.feuilles.remplacements.cacher", { nom: b.nom })} onKeyDown={arreter} onChange={() => appliquer({ ...r, cachees: cachee ? (r.cachees ?? []).filter((x) => x !== b.id) : [...(r.cachees ?? []), b.id] })} data-planche-remplacement-cacher={b.nom} />
                  </td>
                  <td>
                    <ChampNombre
                      inputMode="decimal"
                      disabled={lecture || cachee}
                      placeholder={t("planche.feuilles.remplacements.plume-scene")}
                      aria-label={t("planche.feuilles.remplacements.plume-de", { nom: b.nom })}
                      value={plumes[b.id] ?? (p !== undefined ? String(p).replace(".", separateur()) : "")}
                      onChange={(e) => setPlumes({ ...plumes, [b.id]: e.target.value })}
                      onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerPlume(b.id); }}
                      onBlur={() => plumes[b.id] !== undefined && validerPlume(b.id)}
                      data-planche-remplacement-plume={b.nom}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <label className="planche-feuilles-champ">
        <span>{t("planche.feuilles.remplacements.poche")}</span>
        <select value={r.poche ?? ""} disabled={lecture} onKeyDown={arreter} onChange={(e) => appliquer({ ...r, poche: (e.target.value || undefined) as RemplacementsFenetre["poche"] })} data-planche-remplacement-poche>
          <option value="">{t("planche.feuilles.remplacements.poche.scene")}</option>
          <option value="gris">{t("planche.feuilles.remplacements.poche.gris")}</option>
          <option value="aucun">{t("planche.feuilles.remplacements.poche.aucun")}</option>
        </select>
      </label>
      <button type="button" disabled={lecture || !w.remplacements} onClick={onRevenir} data-planche-remplacements-revenir>{t("planche.feuilles.remplacements.revenir")}</button>
    </details>
  );
}

/** Nom affiché du format d'une feuille : « A3 », « A3×4 » (allongé) ou « Rouleau 594 mm ». */
export const nomFormatFeuille = (f: Feuille): string => (f.rouleau ? t("planche.feuilles.format.rouleau", { largeur: String(f.rouleau) }) : f.allonge ? `A${f.format}×${f.allonge}` : `A${f.format}`);
/** (C2, D1d) Valeur du choix de format : « A3 », « A3x3 » (allongé) ou « R594 » (rouleau). */
const valeurFormat = (f: Feuille) => (f.rouleau ? `R${f.rouleau}` : f.allonge ? `A${f.format}x${f.allonge}` : `A${f.format}`);
function depuisValeurFormat(v: string): ModificationFeuille {
  const r = /^R(\d+)$/.exec(v);
  if (r) return { rouleau: Number(r[1]) as NonNullable<Feuille["rouleau"]>, allonge: undefined };
  const a = /^A(\d)(?:x(\d))?$/.exec(v)!;
  return { format: Number(a[1]) as Feuille["format"], allonge: a[2] ? (Number(a[2]) as NonNullable<Feuille["allonge"]>) : undefined, rouleau: undefined };
}

export function PanneauFeuilles({
  habillagePapier,
  feuilles,
  choisie,
  composition,
  fenetre,
  cochees,
  scenes,
  modele,
  zero,
  altitudeEmplacement,
  plans,
  motifNoms,
  lecture,
  onChoisir,
  onCocher,
  onChoisirFenetre,
  onModifierFeuille,
  planTrio,
  onChoisirPlanTrio,
  onModifierFenetre,
  onMotifNoms,
  tableEchelles,
  onTableEchelles,
  tablePlumes,
  onTablePlumes,
  balises,
  tableCalques,
  onTableCalques,
  lisibilite,
  defautMontre,
  onAllerDefaut,
  onEmettreQuandMeme,
  onRevenirCorriger,
  impression,
  onImprimer,
  onImpressionPdf,
  onAnnulerImpression,
  echelleVraie,
  onQuitterEchelleVraie,
  propositions,
  onAppliquerProposition,
  onEffacerRemplacements,
  niveaux,
  cadrageDetail,
  onCadrerDetail,
  onAnnulerCadrage,
  cotation,
  onPoserCote,
  onPoserChaine,
  onInverserEscalier,
  reperage,
  donneesReperage,
  actionsReperage,
  onTerminerCotation,
  onRetirerCotes,
  onModifierControle,
  onRetirerControle,
  onEchelleMaxBalise,
  formatCote,
  executer,
  disponibilite,
  erreur,
  note,
}: {
  habillagePapier?: ActionsHabillagePapier;
  feuilles: readonly Feuille[];
  choisie: Feuille | null;
  composition: CompositionFeuille | null;
  fenetre: string | null;
  cochees: ReadonlySet<Id>;
  scenes: readonly Scene[];
  /** (C2, D3d) Modèle courant (chemin d'un profil) et altitude de l'Emplacement saisie ou non. */
  modele: Modele | null;
  /** ±0,00 du projet, hors du modèle. */
  zero: ZeroProjet;
  altitudeEmplacement: boolean;
  plans: readonly PlanDeCoupe[];
  motifNoms: string;
  lecture: boolean;
  onChoisir: (id: Id) => void;
  onCocher: (id: Id, coche: boolean) => void;
  onChoisirFenetre: (id: string | null) => void;
  onModifierFeuille: (v: ModificationFeuille) => void;
  /** (C2, D5) Plan de coupe des trois vues et du jeu : le seul plan, ou celui choisi ici ; `null` sinon. */
  planTrio: Id | null;
  onChoisirPlanTrio: (plan: Id | null) => void;
  onModifierFenetre: (v: ModificationFenetre | { position: string }) => void;
  onMotifNoms: (v: string) => void;
  /** (C2, D1a) Table des échelles du gabarit d'agence (réglage de la Planche). */
  tableEchelles: readonly LigneEchelle[];
  onTableEchelles: (lignes: readonly LigneEchelle[]) => void;
  /** (C2, D2b) Table de plumes de l'agence (réglage de la Planche) et balises du modèle. */
  tablePlumes: readonly LignePlume[];
  onTablePlumes: (lignes: readonly LignePlume[]) => void;
  balises: readonly Balise[];
  /** (C2, D2c) Table des calques de l'agence, défauts de lisibilité de la dernière émission ou du dernier contrôle. */
  tableCalques: TableCalques;
  onTableCalques: (t: TableCalques) => void;
  lisibilite: { readonly defauts: readonly (DefautLisibilite & { readonly feuille: string })[]; readonly peutEmettre: boolean } | null;
  defautMontre: number | null;
  onAllerDefaut: (i: number) => void;
  onEmettreQuandMeme: () => void;
  onRevenirCorriger: () => void;
  /** (C2, D1b) Dialogue « Imprimer à l'échelle » ouvert sur la feuille choisie : contrôles avant l'envoi. */
  impression: ControlesImpression | null;
  onImprimer: () => void;
  onImpressionPdf: () => void;
  onAnnulerImpression: () => void;
  /** (C2, D1c) Échelle vraie ouverte sur la feuille choisie. */
  echelleVraie: boolean;
  onQuitterEchelleVraie: () => void;
  /** (C2, D1d) Couples échelle et format proposés pour une fenêtre ; le choix s'applique en un pas. */
  propositions: { readonly fenetre: string; readonly couples: readonly PropositionEchelleFormat[] } | null;
  onAppliquerProposition: (p: PropositionEchelleFormat) => void;
  /** (C2, D1d) « Revenir à la scène » : efface les remplacements de la fenêtre choisie. */
  onEffacerRemplacements: () => void;
  /** (C2, D3a) Niveaux du document (plan d'étage) et échelle maximale d'une balise (objet selon l'échelle). */
  niveaux: readonly Niveau[];
  onEchelleMaxBalise: (balise: Id, echelle: number | null) => void;
  /** (C2, D3b) Fenêtre source d'un détail en cours de cadrage (deux coins sur l'aperçu). */
  cadrageDetail: string | null;
  onCadrerDetail: (cadre: { readonly min: { readonly x: number; readonly y: number }; readonly max: { readonly x: number; readonly y: number } }) => void;
  onAnnulerCadrage: () => void;
  /** Format de cote effectif de la Planche (style par défaut ou réglage), repris par une ligne ajoutée. */
  formatCote: FormatCote;
  /** (C2, D4a) Cotation sur l'aperçu : cote entre deux sommets ou verticale d'une chaîne des niveaux. */
  cotation: { readonly fenetre: string; readonly mode: "cote" | "niveaux" } | null;
  onPoserCote: (a: Id, b: Id) => void;
  onPoserChaine: (x: number) => void;
  /** (C2, D4b, D7-F11-190) Inverse le sens d'un escalier dans une fenêtre (toucher sa flèche sur l'aperçu). */
  onInverserEscalier: (fenetre: string, escalier: Id) => void;
  reperage: EtatReperage | null;
  donneesReperage: DonneesReperage;
  actionsReperage: ActionsReperage;
  onTerminerCotation: () => void;
  onRetirerCotes: (orphelines: boolean) => void;
  onModifierControle: (id: string, v: Partial<Pick<CoteControle, "nom" | "formule" | "source">>) => void;
  onRetirerControle: (id: string) => void;
  executer: (id: IdCommandeFeuille) => void;
  disponibilite: (id: IdCommandeFeuille) => Disponibilite;
  erreur: string | null;
  note: string | null;
}) {
  const habillage = useHabillagePapier(choisie, composition, habillagePapier, lecture || !!impression || echelleVraie);
  const [champs, setChamps] = useState<ChampsFeuille>(() => champsDe(choisie));
  const cle = choisie ? JSON.stringify([choisie.id, choisie.numero, choisie.nom, choisie.indice, choisie.cartouche]) : "";
  useEffect(() => setChamps(champsDe(choisie)), [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = choisie?.fenetres.find((x) => x.id === fenetre) ?? null;
  const wc = composition?.fenetres.find((x) => x.id === fenetre) ?? null;
  const [position, setPosition] = useState(positionDe(w));
  const clePos = w ? `${choisie?.id}:${w.id}:${w.x}:${w.y}` : "";
  useEffect(() => setPosition(positionDe(w)), [clePos]); // eslint-disable-line react-hooks/exhaustive-deps
  // (C2, D1a) Échelle hors série : saisie, puis confirmation explicite avant d'être appliquée.
  const [autre, setAutre] = useState<string | null>(null);
  const [erreurAutre, setErreurAutre] = useState(false);
  useEffect(() => { setAutre(null); setErreurAutre(false); }, [choisie?.id, w?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const autreLue = autre === null ? null : lireLibelleEchelle(autre);
  const confirmerAutre = () => {
    if (autreLue === null) return setErreurAutre(true);
    onModifierFenetre({ echelle: autreLue });
    setAutre(null);
    setErreurAutre(false);
  };
  const ligneFenetre = w ? tableEchelles.find((l) => Math.abs(l.echelle - w.echelle) < 1e-9) : undefined;
  const ajouterLigne = () => {
    if (!w || ligneFenetre) return;
    // Une ligne ajoutée reprend les réglages actuels (traits d'origine, format de cote effectif de la Planche, 2 décimales
    // en mètres) : rien d'inventé, rien ne change à l'ajout.
    onTableEchelles([...tableEchelles, { echelle: w.echelle, format: formatCote, precision: 2, plumes: { ...EPAISSEURS_TRAITS } }]);
  };
  const textes = choisie?.textes ?? TEXTES_DEFAUT;
  // (C2, D2b) Sorties : style, couleurs, réglages du Plan de permis.
  const style: StyleSortie = choisie?.sortie?.style ?? "ecran";
  const couleurs: CouleursSortie = choisie?.sortie?.couleurs ?? "noir-blanc";
  const permis: ReglagesPermis = choisie?.sortie?.permis ?? PERMIS_DEFAUT;
  const regler = (v: Partial<NonNullable<Feuille["sortie"]>>) => onModifierFeuille({ sortie: { ...(choisie?.sortie ?? {}), ...v } });
  const [coupePermis, setCoupePermis] = useState(String(permis.coupe).replace(".", separateur()));
  useEffect(() => setCoupePermis(String(permis.coupe).replace(".", separateur())), [permis.coupe, choisie?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const validerCoupePermis = () => {
    const n = lireMm(coupePermis);
    if (n !== null && n !== permis.coupe) regler({ permis: { ...permis, coupe: n } });
  };
  const couleursBalises = [...new Set(balises.map((b) => b.couleur.toLowerCase()))].filter((c) => !tablePlumes.some((l) => l.couleur === c));
  const nomsDeCouleur = (c: string) => balises.filter((b) => b.couleur.toLowerCase() === c).map((b) => b.nom).join(", ");
  const [couleurAjout, setCouleurAjout] = useState("");
  const defaut = lisibilite && defautMontre !== null ? lisibilite.defauts[defautMontre] : undefined;
  const zoneMontree = defaut && defaut.feuille === choisie?.id ? defaut.zone : null;
  const nomsBalises = [...new Set(balises.map((b) => b.nom))];
  const calqueDe = (nom: string) => tableCalques.lignes.find((l) => l.balise === nom)?.calque ?? "";
  const reglerCalque = (nom: string, calque: string) =>
    onTableCalques({ ...tableCalques, lignes: calque ? [...tableCalques.lignes.filter((l) => l.balise !== nom), { balise: nom, calque }].sort((a, b) => a.balise.localeCompare(b.balise, "fr")) : tableCalques.lignes.filter((l) => l.balise !== nom) });
  const enregistrerChamps = () => {
    if (!choisie) return;
    const avant = champsDe(choisie);
    if (CHAMPS_FEUILLE.every((c) => champs[c] === avant[c])) return;
    onModifierFeuille({ numero: champs.numero, nom: champs.nom, indice: champs.indice, cartouche: { projet: champs.projet, phase: champs.phase, date: champs.date } });
  };
  const bouton = (id: IdCommandeFeuille, classe = "", parametres: Record<string, string> = {}, avecRaccourci = false) => {
    const c = COMMANDES_FEUILLES.find((x) => x.id === id)!;
    const d = disponibilite(id);
    return (
      <button key={id} type="button" className={classe} disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(id)} data-planche-commande={id}>
        <Pictogramme picto={c.picto} /> {t(c.court, parametres)}
        {avecRaccourci ? ` (${afficherRaccourci(c.raccourci)})` : ""}
      </button>
    );
  };
  // (C2, D3a) Zone à hauteur locale dessinée sur l'aperçu : deux clics dans la fenêtre « Plan d'étage » (coins opposés).
  const [dessinZone, setDessinZone] = useState<{ readonly premier: { readonly x: number; readonly y: number } | null } | null>(null);
  useEffect(() => setDessinZone(null), [choisie?.id, w?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [premierCoinDetail, setPremierCoinDetail] = useState<{ readonly x: number; readonly y: number } | null>(null);
  // (C2, D4a) Premier sommet d'une cote posée dans la fenêtre.
  const [premierSommet, setPremierSommet] = useState<Id | null>(null);
  useEffect(() => setPremierSommet(null), [choisie?.id, cotation?.fenetre, cotation?.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // (C2, D4c) Repérage : saisie du mode en cours (note choisie, contour, flèche, symbole).
  const sourceDetail = w?.detail && choisie?.fenetres.find((f) => f.id === w.detail?.source);
  const detailActif = w?.nature === "detail" && wc && !wc.perimee && wc.largeur > 0 && wc.hauteur > 0 &&
    (sourceDetail?.nature === "coupe" || sourceDetail?.nature === "plan-etage") ? w.id : null;
  const saisie = useSaisieReperage(reperage, donneesReperage, detailActif);
  const toucherSommet = (id: Id) => {
    if (reperage && (reperage.mode === "point" || reperage.mode === "note") && reperage.fenetre) {
      const so = modele?.racine.sommets[id];
      if (!so) return;
      if (reperage.mode === "point") return actionsReperage.poserPoint(reperage.fenetre, so.position, id);
      if (saisie.note) actionsReperage.poserNote(reperage.fenetre, saisie.note, so.position);
      return;
    }
    if (cotation?.mode === "niveaux") {
      const cible = composition?.fenetres.find((f) => f.id === cotation.fenetre);
      const s = cible?.sommets?.find((q) => q.id === id);
      if (cible?.vue && s) onPoserChaine(cible.vue.x0 + (s.x - cible.x) / cible.vue.k);
      return;
    }
    if (!premierSommet) return setPremierSommet(id);
    if (id !== premierSommet) onPoserCote(premierSommet, id);
    setPremierSommet(null);
  };
  useEffect(() => setPremierCoinDetail(null), [cadrageDetail]);
  const choisirSurApercu = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!composition) return;
    const point = pointSurPapier(e.currentTarget.getBoundingClientRect(), { x:e.clientX,y:e.clientY }, composition);
    if (!point) return;
    const { x,y } = point;
    if (habillage.dessine) return habillage.ajouter(point);
    // (C2, D4a) Chaîne des niveaux : la verticale touchée sur la coupe (repère de la vue).
    const cible = cotation ? composition.fenetres.find((f) => f.id === cotation.fenetre) : undefined;
    if (cotation?.mode === "niveaux" && cible?.vue) return onPoserChaine(cible.vue.x0 + (x - cible.x) / cible.vue.k);
    if (cotation?.mode === "cote") return;
    if (reperage && toucherReperage(reperage, saisie, actionsReperage, composition.fenetres, x, y)) return;
    // (C2, D3b) Cadrage d'un détail : deux coins dans la fenêtre source.
    const source = cadrageDetail ? composition.fenetres.find((f) => f.id === cadrageDetail) : undefined;
    if (source?.repere) {
      const q = { x: source.repere.x0 + (x - source.x) / source.repere.k, y: source.repere.y1 - (y - source.y) / source.repere.k };
      if (!premierCoinDetail) return setPremierCoinDetail(q);
      const a = premierCoinDetail;
      setPremierCoinDetail(null);
      if (Math.abs(q.x - a.x) < 1e-3 || Math.abs(q.y - a.y) < 1e-3) return;
      const arrondi = (v: number) => Math.round(v * 1000) / 1000;
      return onCadrerDetail({ min: { x: arrondi(Math.min(a.x, q.x)), y: arrondi(Math.min(a.y, q.y)) }, max: { x: arrondi(Math.max(a.x, q.x)), y: arrondi(Math.max(a.y, q.y)) } });
    }
    if (dessinZone && w?.etage && wc?.repere) {
      const q = { x: wc.repere.x0 + (x - wc.x) / wc.repere.k, y: wc.repere.y1 - (y - wc.y) / wc.repere.k };
      if (!dessinZone.premier) return setDessinZone({ premier: q });
      const a = dessinZone.premier;
      const niveau = niveaux.find((n) => n.id === w.etage?.niveau);
      const h = w.etage.hauteur ?? (niveau ? hauteurDePlan(niveau) : undefined);
      setDessinZone(null);
      if (h === undefined || Math.abs(q.x - a.x) < 1e-3 || Math.abs(q.y - a.y) < 1e-3) return;
      const arrondi = (v: number) => Math.round(v * 100) / 100;
      const [x0, x1, y0, y1] = [arrondi(Math.min(a.x, q.x)), arrondi(Math.max(a.x, q.x)), arrondi(Math.min(a.y, q.y)), arrondi(Math.max(a.y, q.y))];
      onModifierFenetre({ etage: { ...w.etage, zones: [...(w.etage.zones ?? []), { contour: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], hauteur: h }] } });
      return;
    }
    const touche = composition.fenetres.find((f) => x >= f.x - 3 && x <= f.x + Math.max(f.largeur, 30) + 3 && y >= f.y - 3 && y <= f.y + f.hauteur + 8);
    onChoisirFenetre(touche?.id ?? null);
  };
  const champTexte = (c: (typeof CHAMPS_FEUILLE)[number]) => (
    <label key={c} className="planche-feuilles-champ">
      <span>{t(`planche.feuilles.champ.${c}`)}</span>
      <input value={champs[c]} disabled={lecture} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") enregistrerChamps(); }} onBlur={enregistrerChamps} onChange={(e) => setChamps({ ...champs, [c]: e.target.value })} data-planche-feuille-champ={c} />
    </label>
  );
  const resume = (f: Feuille) => {
    const d = dimensionsFeuille(f);
    const nom = nomFormatFeuille(f);
    return t("planche.feuilles.resume", { format: nom, sens: t(`planche.feuilles.sens.${f.sens}`), nombre: String(f.fenetres.length), indice: f.indice ? t("planche.feuilles.resume.indice", { indice: f.indice }) : "" }) + (f.rouleau ? "" : ` · ${Math.min(d.largeur, d.hauteur)} × ${Math.max(d.largeur, d.hauteur)}`);
  };
  return (
    <div className="planche-controle planche-feuilles" data-planche-feuilles={feuilles.length}>
      <p className="inspecteur-aide">{t("planche.feuilles.aide")}</p>
      {!echelleVraie && !impression && !lecture && feuilles.length <= 1 && (
        <details className="inspecteur-aide" data-planche-premiere-feuille>
          <summary>{t("planche.feuilles.guide.titre")}</summary>
          <ol>
            <li>{t("planche.feuilles.guide.creer")}</li>
            <li>{t("planche.feuilles.guide.vue")}</li>
            <li>{t("planche.feuilles.guide.cartouche")}</li>
            <li>{t("planche.feuilles.guide.sortie")}</li>
          </ol>
          <p role="status">{t(feuilles.length === 0 ? "planche.feuilles.guide.suite-creer" : !choisie?.fenetres.length ? "planche.feuilles.guide.suite-vue" : "planche.feuilles.guide.suite-sortie")}</p>
        </details>
      )}
      {echelleVraie && choisie && composition ? (
        <VueEchelleVraie feuille={choisie} composition={composition} onRevenir={onQuitterEchelleVraie} />
      ) : (
      <div className="planche-feuilles-corps">
        <div className="planche-feuilles-gauche">
          {feuilles.length === 0 ? (
            <p className="inspecteur-aide" data-planche-feuilles-vide>{t("planche.feuilles.vide")}</p>
          ) : (
            <ul className="planche-feuilles-liste" aria-label={t("planche.feuilles.liste")}>
              {feuilles.map((f) => (
                <li key={f.id} className={f.id === choisie?.id ? "est-choisi" : ""} data-planche-feuille={f.id}>
                  <input type="checkbox" checked={cochees.has(f.id)} onChange={(e) => onCocher(f.id, e.target.checked)} onKeyDown={arreter} aria-label={t("planche.feuilles.cocher")} data-planche-feuille-cocher={f.id} />
                  <button type="button" onClick={() => onChoisir(f.id)} aria-pressed={f.id === choisie?.id}>
                    <b translate="no">{`${f.numero}${f.nom ? ` · ${f.nom}` : ""}`}</b>
                    <small>{resume(f)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="planche-debit-barre planche-feuilles-pile" role="toolbar" aria-label={t("planche.feuilles.barre")}>
            {bouton("nouvelle-feuille")}
            {bouton("fiche-objet")}
            {bouton("habiller-feuille")}
            {bouton("supprimer-feuille")}
          </div>
        </div>
        <div className="planche-feuilles-scene">
          {habillage.actif && habillagePapier && <HabillageFeuilleUi etat={habillage} habillages={choisie?.habillages ?? []} fermer={habillagePapier.fermer} />}
          {composition && composition.fenetres.filter((f) => f.perimee).map((f) => (
            <p key={f.id} className="inspecteur-aide planche-feuilles-alerte" role="status" data-planche-fenetre-perimee={f.id}>
              {t("planche.feuilles.vue-perimee-alerte", { n: String(composition.fenetres.findIndex((w) => w.id === f.id) + 1) })}
            </p>
          ))}
          {!impression && choisie && !lecture && !choisie.fenetres.length && choisie.rouleau === undefined && (
            <details className="inspecteur-aide" data-planche-trio>
              <summary>{t("planche.feuilles.trio.titre")}</summary>
              <p>{t("planche.feuilles.trio.aide")}</p>
              {plans.length === 0 ? <p>{t("planche.feuilles.trio.sans-coupe")}</p> : (
                <>
                  <label>
                    {t("planche.feuilles.trio.source")}{" "}
                    <select value={planTrio ?? ""} onKeyDown={arreter} onChange={(e) => onChoisirPlanTrio(e.target.value || null)} data-planche-trio-coupe>
                      <option value="">{t("planche.feuilles.trio.choisir")}</option>
                      {plans.map((p) => <option key={p.id} value={p.id}>{p.nom || p.id}</option>)}
                    </select>
                  </label>
                  {bouton("installer-trio", "", {}, true)}
                  {bouton("preparer-jeu-trio", "", {}, true)}
                  <p>{t("planche.feuilles.jeu.aide")}</p>
                </>
              )}
            </details>
          )}
          {impression && choisie && <DialogueImpression feuille={choisie} dimensions={composition ?? dimensionsFeuille(choisie)} controles={impression} onImprimer={onImprimer} onPdf={onImpressionPdf} onAnnuler={onAnnulerImpression} />}
          {composition && <img alt={t("planche.feuilles.apercu")} title={t("planche.feuilles.apercu")} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgFeuille(habillage.actif ? apercuHabillagePapier(composition, habillage) : composition, { surligne: fenetre, zone: zoneMontree, zones: true, ouvertes: true, zonesCoupe: true }))}`} onClick={choisirSurApercu} className={dessinZone || cadrageDetail || reperage || habillage.dessine ? "est-dessin" : undefined} data-planche-feuille-apercu={choisie?.id} data-planche-apercu-dessin={dessinZone ? (dessinZone.premier ? "second" : "premier") : undefined} data-planche-apercu-detail={cadrageDetail ? (premierCoinDetail ? "second" : "premier") : undefined} />}
          {composition && (cotation || (reperage && (reperage.mode === "point" || reperage.mode === "note"))) && (
            <div className="planche-feuilles-accroches" style={{ aspectRatio: `${composition.largeur} / ${composition.hauteur}` }} data-planche-cotation={cotation?.mode ?? reperage?.mode}>
              {(() => {
                const vus = new Set<string>();
                return (composition.fenetres.find((f) => f.id === (cotation?.fenetre ?? reperage?.fenetre))?.sommets ?? []).filter((q) => {
                  const k = `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
                  if (vus.has(k)) return false;
                  vus.add(k);
                  return true;
                }).map((q) => (
                  <button key={q.id} type="button" className={premierSommet === q.id ? "est-choisi" : undefined} style={{ left: `${(q.x / composition.largeur) * 100}%`, top: `${(q.y / composition.hauteur) * 100}%` }} aria-label={q.id} onClick={() => toucherSommet(q.id)} data-planche-cote-sommet={q.id} />
                ));
              })()}
            </div>
          )}
          {composition && reperage && (reperage.mode === "surface" || reperage.mode === "fleche") && saisie.points.length > 0 && (
            <div className="planche-feuilles-accroches planche-feuilles-trace" style={{ aspectRatio: `${composition.largeur} / ${composition.hauteur}` }}>
              {saisie.points.map((q, i) => {
                const wc = composition.fenetres.find((f) => f.id === reperage.fenetre);
                const p = reperage.mode === "surface" && wc?.repere ? { x: wc.x + (q.x - wc.repere.x0) * wc.repere.k, y: wc.y + (wc.repere.y1 - q.y) * wc.repere.k } : q;
                return <span key={i} style={{ left: `${(p.x / composition.largeur) * 100}%`, top: `${(p.y / composition.hauteur) * 100}%` }} data-planche-reperage-trace={i} />;
              })}
            </div>
          )}
          {composition && !cotation && !reperage && !dessinZone && !cadrageDetail && composition.fenetres.some((f) => f.escaliers?.length) && (
            <div className="planche-feuilles-accroches planche-feuilles-escaliers" style={{ aspectRatio: `${composition.largeur} / ${composition.hauteur}` }}>
              {composition.fenetres.flatMap((f) =>
                (f.escaliers ?? []).map((e) => (
                  <button key={`${f.id}:${e.id}`} type="button" disabled={lecture} className={e.inverse ? "est-choisi" : undefined} style={{ left: `${(e.x / composition.largeur) * 100}%`, top: `${(e.y / composition.hauteur) * 100}%` }} aria-label={t("planche.feuilles.annotations.inverser")} title={t("planche.feuilles.annotations.inverser")} onClick={() => onInverserEscalier(f.id, e.id)} data-planche-escalier-fleche={`${f.id}:${e.id}`} data-planche-escalier-sens={e.inverse ? "descente" : "montee"} />
                )),
              )}
            </div>
          )}
          {cotation && (
            <p className="inspecteur-aide" data-planche-cotation-aide={premierSommet ? "second" : "premier"}>
              {premierSommet ? t("planche.feuilles.cotation.second") : t(cotation.mode === "cote" ? "planche.feuilles.note.coter-fenetre" : "planche.feuilles.note.coter-niveaux")} <button type="button" onClick={onTerminerCotation} data-planche-cotation-terminer>{t("planche.feuilles.cotation.terminer")}</button>
            </p>
          )}
          {reperage && <AideReperage etat={reperage} s={saisie} donnees={donneesReperage} actions={actionsReperage} />}
          {cadrageDetail && (
            <p className="inspecteur-aide" data-planche-cadrage-detail>
              {t("planche.feuilles.note.cadrer-detail")} <button type="button" onClick={onAnnulerCadrage} data-planche-cadrage-annuler>{t("planche.feuilles.detail.annuler")}</button>
            </p>
          )}
        </div>
        {choisie && (
          <div className="planche-feuilles-props">
            <fieldset>
              <legend>{t("planche.feuilles.feuille")}</legend>
              {CHAMPS_FEUILLE.slice(0, 3).map(champTexte)}
              <label className="planche-feuilles-champ">
                <span>{t("planche.feuilles.champ.format")}</span>
                <select value={valeurFormat(choisie)} disabled={lecture} onChange={(e) => onModifierFeuille(depuisValeurFormat(e.target.value))} onKeyDown={arreter} data-planche-feuille-champ="format">
                  <optgroup label={t("planche.feuilles.format.groupe-a")}>
                    {FORMATS_A.map((r) => <option key={r} value={`A${r}`}>{`A${r} · ${formatA(r).long} × ${formatA(r).court} mm`}</option>)}
                  </optgroup>
                  <optgroup label={t("planche.feuilles.format.groupe-allonges")}>
                    {FORMATS_A.flatMap((r) => (ALLONGES[r] ?? []).map((k) => {
                      const d = dimensionsFeuille({ format: r, sens: "portrait", allonge: k });
                      return <option key={`${r}x${k}`} value={`A${r}x${k}`}>{`A${r}×${k} · ${d.largeur} × ${d.hauteur} mm`}</option>;
                    }))}
                  </optgroup>
                  <optgroup label={t("planche.feuilles.format.groupe-rouleau")}>
                    {ROULEAUX.map((l) => <option key={l} value={`R${l}`}>{t("planche.feuilles.format.rouleau", { largeur: String(l) })}</option>)}
                  </optgroup>
                </select>
              </label>
              {choisie.rouleau && composition && (
                <p className="inspecteur-aide" data-planche-feuille-rouleau={choisie.sens === "paysage" ? composition.largeur : composition.hauteur}>
                  {t("planche.feuilles.format.longueur", { longueur: String(choisie.sens === "paysage" ? composition.largeur : composition.hauteur) })}
                </p>
              )}
              <label className="planche-feuilles-champ">
                <span>{t("planche.feuilles.champ.sens")}</span>
                <select value={choisie.sens} disabled={lecture} onChange={(e) => onModifierFeuille({ sens: e.target.value as Feuille["sens"] })} onKeyDown={arreter} data-planche-feuille-champ="sens">
                  <option value="paysage">{t("planche.feuilles.option.paysage")}</option>
                  <option value="portrait">{t("planche.feuilles.option.portrait")}</option>
                </select>
              </label>
              {CHAMPS_FEUILLE.slice(3).map(champTexte)}
              <label className="planche-feuilles-champ planche-feuilles-coche">
                <input type="checkbox" checked={choisie.mire !== false} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifierFeuille({ mire: e.target.checked })} data-planche-feuille-mire />
                <span>{t("planche.feuilles.champ.mire")}</span>
              </label>
              <label className="planche-feuilles-champ planche-feuilles-coche">
                <input type="checkbox" checked={choisie.reperes === true} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifierFeuille({ reperes: e.target.checked })} data-planche-feuille-reperes />
                <span>
                  {t("planche.feuilles.reperes")}
                  <small className="inspecteur-aide">{t("planche.feuilles.reperes.aide")}</small>
                </span>
              </label>
              <div className="planche-feuilles-champ planche-feuilles-textes" role="group" aria-label={t("planche.feuilles.textes")}>
                <span>{t("planche.feuilles.textes")}</span>
                {(["titres", "cotes"] as const).map((k) => (
                  <label key={k}>
                    {t(`planche.feuilles.champ.textes-${k}`)}{" "}
                    <select value={textes[k]} disabled={lecture || style === "permis"} onKeyDown={arreter} onChange={(e) => onModifierFeuille({ textes: { ...textes, [k]: Number(e.target.value) } })} data-planche-feuille-texte={k}>
                      {HAUTEURS_ISO_3098.map((h) => <option key={h} value={h}>{nombre(h)}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {style === "permis" && <p className="inspecteur-aide" data-planche-feuille-textes-permis>{t("planche.feuilles.sortie.textes-permis")}</p>}
            </fieldset>
            <fieldset className="est-sorties" data-planche-sorties={`${style}:${couleurs}`}>
              <legend>{t("planche.feuilles.sortie")}</legend>
              <div className="planche-feuilles-champ est-large">
                <span>{t("planche.feuilles.sortie.style")}</span>
                <Pastilles nom="style" valeurs={STYLES_SORTIE} valeur={style} lecture={lecture} libelle={(v) => t(`planche.feuilles.sortie.style.${v}`)} onChoisir={(v) => regler({ style: v })} />
              </div>
              <p className="inspecteur-aide">{t(`planche.feuilles.sortie.aide.${style}`)}</p>
              {style === "permis" && (
                <div className="planche-feuilles-champ est-large planche-feuilles-permis" role="group" aria-label={t("planche.feuilles.sortie.permis")} data-planche-permis>
                  <span>{t("planche.feuilles.sortie.permis")}</span>
                  <label>
                    {t("planche.feuilles.sortie.permis.coupe")}{" "}
                    <ChampNombre value={coupePermis} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerCoupePermis(); }} onBlur={validerCoupePermis} onChange={(e) => setCoupePermis(e.target.value)} data-planche-permis-champ="coupe" />
                  </label>
                  {(["titres", "cotes"] as const).map((k) => (
                    <label key={k}>
                      {t(`planche.feuilles.champ.textes-${k}`)}{" "}
                      <select value={permis[k]} disabled={lecture} onKeyDown={arreter} onChange={(e) => regler({ permis: { ...permis, [k]: Number(e.target.value) } })} data-planche-permis-champ={k}>
                        {HAUTEURS_ISO_3098.map((h) => <option key={h} value={h}>{nombre(h)}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <div className="planche-feuilles-champ est-large">
                <span>{t("planche.feuilles.sortie.couleurs")}</span>
                <Pastilles nom="couleurs" valeurs={COULEURS_SORTIE} valeur={couleurs} lecture={lecture} libelle={(v) => t(`planche.feuilles.sortie.couleurs.${v}`)} onChoisir={(v) => regler({ couleurs: v })} />
              </div>
              <p className="inspecteur-aide" data-planche-sortie-aide-couleurs>{t(tablePlumes.length ? "planche.feuilles.sortie.aide.table" : "planche.feuilles.sortie.aide.sans-table")}</p>
            </fieldset>
            {w && wc ? (
              <fieldset className="est-fenetre" data-planche-fenetre={w.id}>
                <legend>
                  {t("planche.feuilles.fenetre", { numero: String(choisie.fenetres.indexOf(w) + 1) })}
                  {w.remplacements && (
                    <span className="planche-feuilles-signe" title={t("planche.feuilles.remplacements.signe")} data-planche-fenetre-remplacee>
                      {" "}
                      <IconeSandbox nom="fenetreRemplacements" />
                    </span>
                  )}
                </legend>
                {!w.elevation && (
                  <NatureVueFenetre w={w} niveaux={niveaux} plans={plans} scenes={scenes} modele={modele} altitudeEmplacement={altitudeEmplacement} numeroSource={w.detail ? choisie.fenetres.findIndex((x) => x.id === w.detail!.source) + 1 : 0} onChoisirSource={onChoisirFenetre} balises={balises} lecture={lecture} ouvertes={(composition?.ouvertes ?? []).filter((o) => o.fenetre === w.id).length} dessin={dessinZone !== null} onDessiner={() => setDessinZone(dessinZone ? null : { premier: null })} onModifier={onModifierFenetre} onEchelleMax={onEchelleMaxBalise} />
                )}
                {w.elevation ? (
                  <p className="planche-feuilles-champ" data-planche-fenetre-elevation={w.elevation.nom}>{t("planche.feuilles.fenetre.elevation", { nom: w.elevation.nom })}</p>
                ) : w.nature ? null : (
                <label className="planche-feuilles-champ">
                  <span>{t("planche.feuilles.champ.scene")}</span>
                  <select value={w.scene ?? ""} disabled={lecture} onChange={(e) => onModifierFenetre({ scene: e.target.value || null })} onKeyDown={arreter} data-planche-fenetre-champ="scene">
                    <option value="">{t("planche.feuilles.scene.dessus")}</option>
                    {scenes.map((s) => <option key={s.id} value={s.id}>{s.projection === "parallele" ? t("planche.feuilles.scene.parallele", { nom: s.nom }) : s.nom}</option>)}
                  </select>
                </label>
                )}
                <label className="planche-feuilles-champ">
                  <span>{t("planche.feuilles.champ.echelle")}</span>
                  <select value={autre !== null ? "autre" : String(w.echelle)} disabled={lecture || w.nature === "facade"} onChange={(e) => { if (e.target.value === "autre") { setAutre(""); return; } setAutre(null); onModifierFenetre({ echelle: Number(e.target.value) }); }} onKeyDown={arreter} data-planche-fenetre-champ="echelle">
                    {!echelleNormalisee(w.echelle) && <option value={String(w.echelle)}>{t("planche.feuilles.echelle.hors-serie", { e: libelleEchelle(w.echelle) })}</option>}
                    {ECHELLES_NORMALISEES.map((x) => <option key={x} value={String(x)}>{libelleEchelle(x)}</option>)}
                    <option value="autre">{t("planche.feuilles.echelle.autre")}</option>
                  </select>
                </label>
                {propositions && propositions.fenetre === w.id && (
                  <div className="planche-feuilles-propositions" role="group" aria-label={t("planche.feuilles.propositions")} data-planche-propositions={propositions.couples.length}>
                    {propositions.couples.length === 0 ? (
                      <small className="planche-feuilles-alerte">{t("planche.feuilles.propositions-aucune")}</small>
                    ) : (
                      propositions.couples.map((p) => {
                        const actuel = Math.abs(p.echelle - w.echelle) < 1e-9 && p.format === choisie.format;
                        return (
                          <button key={`${p.echelle}-${p.format}`} type="button" className={actuel ? "est-actif" : undefined} aria-pressed={actuel} disabled={lecture} onClick={() => onAppliquerProposition(p)} data-planche-proposition={`${libelleEchelle(p.echelle)}:A${p.format}`}>
                            {t("planche.feuilles.proposition", { echelle: libelleEchelle(p.echelle), format: String(p.format), taux: String(Math.round(p.remplissage * 100)) })}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
                {autre !== null && (
                  <div className="planche-feuilles-champ planche-feuilles-autre" data-planche-fenetre-autre>
                    <label>
                      <span>{t("planche.feuilles.echelle.saisie")}</span>
                      <ChampNombre value={autre} autoFocus inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") confirmerAutre(); if (e.key === "Escape") setAutre(null); }} onChange={(e) => { setAutre(e.target.value); setErreurAutre(false); }} data-planche-fenetre-autre-saisie />
                    </label>
                    {autreLue !== null && <small role="status">{t("planche.feuilles.echelle.confirmation", { e: libelleEchelle(autreLue) })}</small>}
                    {erreurAutre && <small role="alert" className="planche-feuilles-alerte">{t("planche.feuilles.echelle.illisible")}</small>}
                    <button type="button" disabled={lecture} onClick={confirmerAutre} data-planche-fenetre-autre-confirmer>{t("planche.feuilles.echelle.confirmer")}</button>
                  </div>
                )}
                {!w.elevation && !w.nature && (
                <label className="planche-feuilles-champ">
                  <span>{t("planche.feuilles.champ.coupe")}</span>
                  <select value={w.coupe ?? ""} disabled={lecture} onChange={(e) => onModifierFenetre({ coupe: (e.target.value || null) as FenetreVue["coupe"] })} onKeyDown={arreter} data-planche-fenetre-champ="coupe">
                    <option value="">{t("planche.feuilles.coupe.active")}</option>
                    <option value="aucune">{t("planche.plan.coupe.aucune")}</option>
                    {plans.map((p) => <option key={p.id} value={p.id}>{t("planche.plan.coupe.plan", { nom: p.nom })}</option>)}
                  </select>
                </label>
                )}
                {w.lien && (
                  <div className="planche-feuilles-champ planche-feuilles-lien" data-planche-fenetre-lien={w.lien}>
                    <span>
                      <IconeSandbox nom="fenetreLiee" /> {t("planche.feuilles.lien", { numero: String(choisie.fenetres.findIndex((x) => x.id === w.lien) + 1) })}
                      <small>{t("planche.feuilles.lien-aide")}</small>
                    </span>
                    <button type="button" disabled={lecture} onClick={() => executer("lier-fenetres")} data-planche-fenetre-delier>{t("planche.feuilles.lien-rompre")}</button>
                  </div>
                )}
                <label className="planche-feuilles-champ">
                  <span>{t("planche.feuilles.champ.position")}</span>
                  <ChampNombre value={position} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") onModifierFenetre({ position }); }} onBlur={() => position !== positionDe(w) && onModifierFenetre({ position })} onChange={(e) => setPosition(e.target.value)} data-planche-fenetre-champ="position" />
                </label>
                <div className="planche-feuilles-champ">
                  <span>{t("planche.feuilles.champ.taille")}</span>
                  <span data-planche-fenetre-taille={`${Math.round(wc.largeur)}x${Math.round(wc.hauteur)}`}>{t("planche.feuilles.taille", { largeur: nombre(wc.largeur), hauteur: nombre(wc.hauteur) })}</span>
                </div>
                <label className="planche-feuilles-champ planche-feuilles-coche">
                  <input type="checkbox" checked={w.symboles === true} disabled={lecture} onKeyDown={arreter} onChange={(e) => onModifierFenetre({ symboles: e.target.checked })} data-planche-fenetre-champ="symboles" />
                  <span>{t("planche.feuilles.champ.symboles")}</span>
                </label>
                {!w.elevation && balises.length > 0 && (
                  <div className="planche-feuilles-champ planche-feuilles-demi" role="group" aria-label={t("planche.feuilles.demi")} data-planche-fenetre-demi={(w.demiTeinte ?? []).join(" ")}>
                    <span>{t("planche.feuilles.demi")}</span>
                    <div>
                      {balises.map((b) => {
                        const coche = w.demiTeinte?.includes(b.id) ?? false;
                        const suivantes = coche ? (w.demiTeinte ?? []).filter((x) => x !== b.id) : [...(w.demiTeinte ?? []), b.id];
                        return (
                          <label key={b.id} className="planche-feuilles-coche">
                            <input type="checkbox" checked={coche} disabled={lecture} onKeyDown={arreter} onChange={() => onModifierFenetre({ demiTeinte: suivantes.length ? suivantes : undefined })} data-planche-fenetre-demi-balise={b.nom} />
                            <span translate="no">{b.nom}</span>
                          </label>
                        );
                      })}
                      <small className="inspecteur-aide">{t("planche.feuilles.demi.aide")}</small>
                    </div>
                  </div>
                )}
                {!w.elevation && wc.cotes && <CotesFenetre w={w} wc={wc} balises={balises} lecture={lecture} onModifier={onModifierFenetre} onRetirer={onRetirerCotes} />}
                {!w.elevation && wc.cotes && (w.nature === undefined || w.nature === "plan-etage" || w.nature === "coupe") && <AnnotationsFenetre w={w} files={(modele ? filesDuModele(modele) : []).map((f) => ({ nom: f.guide.nom, sens: Math.abs(f.direction.y) >= Math.abs(f.direction.x) ? "vertical" : "horizontal" }))} lecture={lecture} onModifier={onModifierFenetre} />}
                {!w.elevation && <ReperageFenetre w={w} modele={modele} donnees={donneesReperage} lecture={lecture} onModifier={onModifierFenetre} actions={actionsReperage} />}
                {!w.elevation && (
                  <RemplacementsFenetreVue w={w} balises={balises} lecture={lecture} onModifier={(r) => onModifierFenetre({ remplacements: r })} onRevenir={onEffacerRemplacements} />
                )}
                {wc.nord && <p className="inspecteur-aide" data-planche-fenetre-nord={wc.nord}>{t(`planche.feuilles.nord.${wc.nord}`)}</p>}
                <p className="inspecteur-aide" data-planche-fenetre-table={ligneFenetre ? libelleEchelle(w.echelle) : ""}>{t(ligneFenetre ? "planche.feuilles.table.appliquee" : "planche.feuilles.table.sans-ligne", { e: libelleEchelle(w.echelle) })}</p>
                {wc.depasse && <p className="inspecteur-aide planche-feuilles-alerte" role="alert" data-planche-fenetre-depasse>{t(choisie.reperes ? "planche.feuilles.depasse-zone" : "planche.feuilles.depasse")}</p>}
                {wc.vide && !wc.perimee && <p className="inspecteur-aide">{t("planche.feuilles.vide-fenetre")}</p>}
              </fieldset>
            ) : (
              <p className="inspecteur-aide">{t("planche.feuilles.aucune-fenetre")}</p>
            )}
          </div>
        )}
      </div>
      )}
      {choisie && <ReperageFeuille feuille={choisie} modele={modele} donnees={donneesReperage} s={saisie} lecture={lecture} actions={actionsReperage} />}
      {choisie && <ControlesFeuille controles={choisie.controles ?? []} modele={modele} zero={zero} lecture={lecture} onModifier={onModifierControle} onRetirer={onRetirerControle} />}
      <details className="planche-feuilles-table" data-planche-table-echelles={tableEchelles.length} open={tableEchelles.length > 0 || undefined}>
        <summary>{t("planche.feuilles.table")}</summary>
        <p className="inspecteur-aide">{t("planche.feuilles.table.aide")}</p>
        {tableEchelles.length === 0 ? (
          <p className="inspecteur-aide" data-planche-table-vide>{t("planche.feuilles.table.vide")}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">{t("planche.feuilles.table.echelle")}</th>
                <th scope="col">{t("planche.feuilles.table.format")}</th>
                <th scope="col">{t("planche.feuilles.table.precision")}</th>
                {PLUMES.map((k) => <th key={k} scope="col">{t(`planche.feuilles.table.${k}`)}</th>)}
                <th scope="col" aria-label={t("planche.feuilles.table.retirer", { e: "" })} />
              </tr>
            </thead>
            <tbody>
              {tableEchelles.map((l) => (
                <LigneTableEchelles key={libelleEchelle(l.echelle)} ligne={l} lecture={lecture} onChanger={(n) => onTableEchelles(tableEchelles.map((x) => (x === l ? n : x)))} onRetirer={() => onTableEchelles(tableEchelles.filter((x) => x !== l))} />
              ))}
            </tbody>
          </table>
        )}
        {w && !ligneFenetre && (
          <button type="button" disabled={lecture} onClick={ajouterLigne} data-planche-table-ajouter={libelleEchelle(w.echelle)}>
            <Pictogramme picto={COMMANDES_FEUILLES.find((c) => c.id === "ajouter-fenetre")!.picto} /> {t("planche.feuilles.table.ajouter", { e: libelleEchelle(w.echelle) })}
          </button>
        )}
      </details>
      <details className="planche-feuilles-table" data-planche-table-plumes={tablePlumes.length} open={tablePlumes.length > 0 || undefined}>
        <summary>{t("planche.feuilles.plumes")}</summary>
        <p className="inspecteur-aide">{t("planche.feuilles.plumes.aide")}</p>
        {tablePlumes.length === 0 ? (
          <p className="inspecteur-aide" data-planche-plumes-vide>{t("planche.feuilles.plumes.vide")}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">{t("planche.feuilles.plumes.couleur")}</th>
                <th scope="col">{t("planche.feuilles.plumes.plume")}</th>
                <th scope="col">{t("planche.feuilles.plumes.gris")}</th>
                <th scope="col" aria-label={t("planche.feuilles.plumes.retirer", { c: "" })} />
              </tr>
            </thead>
            <tbody>
              {tablePlumes.map((l) => (
                <LigneTablePlumes key={l.couleur} ligne={l} noms={nomsDeCouleur(l.couleur)} lecture={lecture} onChanger={(n) => onTablePlumes(tablePlumes.map((x) => (x === l ? n : x)))} onRetirer={() => onTablePlumes(tablePlumes.filter((x) => x !== l))} />
              ))}
            </tbody>
          </table>
        )}
        {couleursBalises.length > 0 && (
          <div className="planche-feuilles-motif">
            <select value={couleurAjout} disabled={lecture} aria-label={t("planche.feuilles.plumes.choisir")} onKeyDown={arreter} onChange={(e) => setCouleurAjout(e.target.value)} data-planche-plumes-choix>
              <option value="">{t("planche.feuilles.plumes.choisir")}</option>
              {couleursBalises.map((c) => <option key={c} value={c}>{`${c} · ${nomsDeCouleur(c)}`}</option>)}
            </select>
            <button type="button" disabled={lecture || !couleurAjout} onClick={() => { onTablePlumes([...tablePlumes, { couleur: couleurAjout, gris: grisActuel(couleurAjout) }]); setCouleurAjout(""); }} data-planche-plumes-ajouter>
              <Pictogramme picto={COMMANDES_FEUILLES.find((c) => c.id === "ajouter-fenetre")!.picto} /> {t("planche.feuilles.plumes.ajouter")}
            </button>
          </div>
        )}
      </details>
      <details className="planche-feuilles-table" data-planche-table-calques={tableCalques.lignes.length} open={tableCalques.lignes.length > 0 || tableCalques.preregle !== undefined || undefined}>
        <summary>{t("planche.feuilles.calques")}</summary>
        <p className="inspecteur-aide">{t("planche.feuilles.calques.aide")}</p>
        <label className="planche-feuilles-motif">
          <span>{t("planche.feuilles.calques.preregle")}</span>
          <select value={tableCalques.preregle ?? ""} disabled={lecture} onKeyDown={arreter} onChange={(e) => onTableCalques({ ...(e.target.value ? { preregle: "iso-13567" as const } : {}), lignes: tableCalques.lignes })} data-planche-calques-preregle>
            <option value="">{t("planche.feuilles.calques.preregle.libre")}</option>
            <option value="iso-13567">{t("planche.feuilles.calques.preregle.iso")}</option>
          </select>
        </label>
        {nomsBalises.length === 0 ? (
          <p className="inspecteur-aide">{t("planche.feuilles.calques.sans-balise")}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">{t("planche.feuilles.calques.balise")}</th>
                {tableCalques.preregle === "iso-13567" ? CHAMPS_ISO_13567.map((c) => <th key={c.id} scope="col">{t(`planche.feuilles.calques.iso.${c.id}`)}</th>) : <th scope="col" colSpan={4}>{t("planche.feuilles.calques.nom")}</th>}
                <th scope="col">{t("planche.feuilles.calques.sortie")}</th>
              </tr>
            </thead>
            <tbody>
              {nomsBalises.map((nom) => (
                <LigneTableCalques key={nom} balise={nom} calque={calqueDe(nom)} iso={tableCalques.preregle === "iso-13567"} lecture={lecture} onChanger={(c) => reglerCalque(nom, c)} />
              ))}
            </tbody>
          </table>
        )}
      </details>
      {lisibilite && (
        <section className="planche-feuilles-lisibilite" role="alert" data-planche-lisibilite={lisibilite.defauts.length}>
          <h4>{t("planche.feuilles.lisibilite.titre", { nombre: String(lisibilite.defauts.length) })}</h4>
          <ol>
            {lisibilite.defauts.map((d, i) => (
              <li key={i} className={i === defautMontre ? "est-montre" : undefined} data-planche-defaut={d.genre}>
                <span>{t(`planche.feuilles.lisibilite.${d.genre}`, { detail: d.detail.replace(/(\d)\.(\d+ mm)/g, `$1${separateur()}$2`) })}</span>
                <button type="button" onClick={() => onAllerDefaut(i)} data-planche-defaut-aller={i}>{t("planche.feuilles.lisibilite.aller")}</button>
              </li>
            ))}
          </ol>
          <p className="inspecteur-aide">{t("planche.feuilles.lisibilite.aide")}</p>
          <div className="planche-feuilles-motif">
            {lisibilite.peutEmettre && <button type="button" onClick={onEmettreQuandMeme} data-planche-lisibilite-emettre>{t("planche.feuilles.lisibilite.emettre")}</button>}
            <button type="button" onClick={onRevenirCorriger} data-planche-lisibilite-revenir>{t("planche.feuilles.lisibilite.revenir")}</button>
          </div>
        </section>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.feuilles.barre")}>
        {bouton("ajouter-fenetre")}
        {bouton("supprimer-fenetre")}
        {bouton("proposer-echelle-format", "", {}, true)}
        {bouton("lier-fenetres", "", {}, true)}
        {bouton("extraire-detail", "", {}, true)}
        {bouton("profil-en-long", "", {}, true)}
        {bouton("coter-fenetre", "", {}, true)}
        {bouton("coter-niveaux", "", {}, true)}
        {bouton("cote-controle", "", {}, true)}
        {bouton("points-coordonnes", "", {}, true)}
        {bouton("noter-objet", "", {}, true)}
        {bouton("surface-hachuree", "", {}, true)}
        {bouton("poser-symbole", "", {}, true)}
        {bouton("exporter-feuille-pdf", "est-principal", {}, true)}
        {bouton("exporter-jeu-pdf", "", { nombre: String(cochees.size) })}
        {bouton("exporter-feuille-svg", "", {}, true)}
        {bouton("exporter-feuille-html", "", {}, true)}
        {bouton("controler-lisibilite", "", {}, true)}
        {bouton("imprimer-feuille", "", {}, true)}
        {bouton("echelle-vraie", "", {}, true)}
        <label className="planche-feuilles-motif">
          <span>{t("planche.feuilles.motif-fichiers")}</span>
          <input value={motifNoms} onChange={(e) => onMotifNoms(e.target.value)} onKeyDown={arreter} data-planche-feuilles-motif />
        </label>
      </div>
      {erreur && <p className="inspecteur-aide" role="alert" data-planche-feuilles-erreur>{erreur}</p>}
      <p className="inspecteur-aide">{t("planche.feuilles.note")}</p>
      {note && <p className="inspecteur-aide" role="status" data-planche-feuilles-note>{note}</p>}
    </div>
  );
}
