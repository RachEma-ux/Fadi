/**
 * Panneau « Feuilles » (cas 4 du catalogue des extensions, étape 6 : D7-F11-013, D7-F11-012, D7-F11-011 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/etape-6-feuilles-pdf.png`) : liste des feuilles (cochées pour le jeu
 * PDF), aperçu de la feuille choisie (cliquer une fenêtre de vue la choisit), champs de la feuille et du cartouche,
 * réglages de la fenêtre choisie ; barres : nouvelle feuille, supprimer, ajouter / supprimer une fenêtre, exporter la
 * feuille ou le jeu en PDF vectoriel, motif des noms de fichiers.
 */
import { type Balise, type ModificationFeuille, type CompositionFeuille, type ControlesImpression, type PropositionEchelleFormat, type RemplacementsFenetre, type CouleursSortie, type Feuille, type FenetreVue, type FormatCote, type Id, type LigneEchelle, type DefautLisibilite, type LignePlume, type PlanDeCoupe, type TableCalques, type ModificationFenetre, type Niveau, type ZoneCoupe, DESSUS_DEFAUT, DETAIL_OMIS_DEFAUT, hauteurDePlan, CHAMPS_ISO_13567, champsIso13567, nomIso13567, type ReglagesPermis, type Scene, type StyleSortie, COULEURS_SORTIE, ECHELLES_NORMALISEES, PERMIS_DEFAUT, STYLES_SORTIE, EPAISSEURS_TRAITS, ALLONGES, FORMATS_A, HAUTEURS_ISO_3098, ROULEAUX, dimensionsFeuille, TEXTES_DEFAUT, echelleNormalisee, formatA, libelleEchelle, lireLibelleEchelle, luminance, rvbDe, svgFeuille } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_FEUILLES, type Disponibilite, type IdCommandeFeuille } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { VueEchelleVraie } from "./echelle-vraie-vue";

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
          <input value={plumes[k]} disabled={lecture} inputMode="decimal" aria-label={t(`planche.feuilles.table.${k}`)} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(k); }} onBlur={() => valider(k)} onChange={(e) => setPlumes({ ...plumes, [k]: e.target.value })} data-planche-table-champ={k} />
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
          <input value={v[k]} disabled={lecture} inputMode="decimal" placeholder={k === "plume" ? t("planche.feuilles.plumes.plume-vide") : undefined} aria-label={t(`planche.feuilles.plumes.${k}`)} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(k); }} onBlur={() => valider(k)} onChange={(e) => setV({ ...v, [k]: e.target.value })} data-planche-plume-champ={k} />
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
function ChampNombre({ valeur, indication, lecture, onValider, donnee, libelle }: { valeur: number | undefined; indication: string; lecture: boolean; onValider: (v: number | undefined) => void; donnee: string; libelle: string }) {
  const texte = () => (valeur === undefined ? "" : String(valeur).replace(".", separateur()));
  const [v, setV] = useState(texte);
  useEffect(() => setV(texte()), [valeur]); // eslint-disable-line react-hooks/exhaustive-deps
  const valider = () => {
    if (!v.trim()) return valeur !== undefined && onValider(undefined);
    const n = lireMm(v);
    if (n === null) return setV(texte());
    if (n !== valeur) onValider(n);
  };
  return <input value={v} placeholder={indication} aria-label={libelle} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(); }} onBlur={valider} onChange={(e) => setV(e.target.value)} data-planche-etage-champ={donnee} />;
}

const NATURES_FENETRE = ["scene", "plan-etage"] as const;

/**
 * (C2, D3a) Nature de la vue (réglage de la fenêtre, sans raccourci) : Scène ou Plan d'étage (niveau, hauteur de coupe,
 * éléments hauts en tirets, zones à hauteur locale), sections ouvertes signalées, objet selon l'échelle.
 */
function NatureVueFenetre({ w, niveaux, balises, lecture, ouvertes, dessin, onDessiner, onModifier, onEchelleMax }: { w: FenetreVue; niveaux: readonly Niveau[]; balises: readonly Balise[]; lecture: boolean; ouvertes: number; dessin: boolean; onDessiner: () => void; onModifier: (v: ModificationFenetre) => void; onEchelleMax: (balise: Id, echelle: number | null) => void }) {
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
    if (v === "scene") return onModifier({ nature: undefined, etage: undefined });
    const bas = niveaux[niveaux.length - 1];
    if (bas) onModifier({ nature: "plan-etage", etage: { niveau: bas.id } });
  };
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
          {NATURES_FENETRE.map((v) => (
            <label key={v} className={v === nature ? "est-choisie" : undefined}>
              <input type="radio" name="planche-nature-vue" value={v} checked={v === nature} disabled={lecture || (v === "plan-etage" && niveaux.length === 0)} onKeyDown={arreter} onChange={() => choisir(v)} data-planche-nature-choix={v} />
              {t(`planche.feuilles.nature.${v}`)}
            </label>
          ))}
        </div>
      </div>
      {nature === "scene" && niveaux.length === 0 && <p className="inspecteur-aide" data-planche-nature-sans-niveau>{t("planche.feuilles.nature.sans-niveau")}</p>}
      {e && (
        <div className="planche-feuilles-etage" data-planche-etage={niveau?.nom ?? ""}>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.etage.niveau")}</span>
            <select value={e.niveau} disabled={lecture} onKeyDown={arreter} onChange={(x) => onModifier({ etage: { ...e, niveau: x.target.value } })} data-planche-etage-champ="niveau">
              {!niveau && <option value={e.niveau}>{t("planche.feuilles.etage.niveau-absent")}</option>}
              {niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
            </select>
          </label>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.etage.hauteur")}</span>
            <ChampNombre valeur={e.hauteur} indication={niveau ? nombre(hauteurDePlan(niveau)) : ""} lecture={lecture} onValider={(v) => regler({ hauteur: v })} donnee="hauteur" libelle={t("planche.feuilles.etage.hauteur")} />
          </label>
          <label className="planche-feuilles-champ">
            <span>{t("planche.feuilles.etage.dessus")}</span>
            <ChampNombre valeur={e.dessus} indication={nombre(DESSUS_DEFAUT)} lecture={lecture} onValider={(v) => regler({ dessus: v })} donnee="dessus" libelle={t("planche.feuilles.etage.dessus")} />
          </label>
          <p className="inspecteur-aide">{t("planche.feuilles.etage.aide", { hauteur: hauteur === undefined ? "" : nombre(hauteur), dessus: nombre(e.dessus ?? DESSUS_DEFAUT) })}</p>
          <div className="planche-feuilles-champ est-large planche-feuilles-zones" role="group" aria-label={t("planche.feuilles.etage.zones")} data-planche-etage-zones={e.zones?.length ?? 0}>
            <span>{t("planche.feuilles.etage.zones")}</span>
            <div>
              {(e.zones ?? []).map((z, i) => (
                <div key={i} className="planche-feuilles-zone" data-planche-etage-zone={i}>
                  <span>{t("planche.feuilles.etage.zone", { numero: String(i + 1) })} <small>{etendue(z)}</small></span>
                  <ChampNombre valeur={z.hauteur} indication="" lecture={lecture} onValider={(v) => v !== undefined && modifierZone(i, { ...z, hauteur: v })} donnee={`zone-${i}`} libelle={t("planche.feuilles.etage.zone-hauteur", { numero: String(i + 1) })} />
                  <button type="button" disabled={lecture} onClick={() => modifierZone(i, null)} data-planche-etage-zone-retirer={i}>{t("planche.feuilles.etage.zone-retirer")}</button>
                </div>
              ))}
              <div className="planche-feuilles-zone">
                <button type="button" className={dessin ? "est-actif" : undefined} aria-pressed={dessin} disabled={lecture} onClick={onDessiner} data-planche-etage-dessiner>{t(dessin ? "planche.feuilles.etage.dessiner-fin" : "planche.feuilles.etage.dessiner")}</button>
                <input value={saisie} placeholder={t("planche.feuilles.etage.saisie-indication")} aria-label={t("planche.feuilles.etage.saisie")} disabled={lecture} inputMode="decimal" onKeyDown={(x) => { arreter(x); if (x.key === "Enter") ajouterZone(); }} onChange={(x) => { setSaisie(x.target.value); setSaisieRefusee(false); }} data-planche-etage-saisie />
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
          <ChampNombre valeur={w.detailOmis} indication={nombre(nature === "plan-etage" ? DETAIL_OMIS_DEFAUT : 0)} lecture={lecture} onValider={(v) => onModifier({ detailOmis: v })} donnee="detail-omis" libelle={t("planche.feuilles.selon-echelle.detail")} />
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
                  <td>{b.nom}</td>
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
function RemplacementsFenetreVue({ w, balises, lecture, onModifier, onRevenir }: { w: FenetreVue; balises: readonly Balise[]; lecture: boolean; onModifier: (r: RemplacementsFenetre | undefined) => void; onRevenir: () => void }) {
  const r = w.remplacements ?? {};
  const [plumes, setPlumes] = useState<Record<string, string>>({});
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
                    <span className="planche-feuilles-pastille-couleur" style={{ background: b.couleur }} aria-hidden="true" /> {b.nom}
                  </th>
                  <td>
                    <input type="checkbox" checked={cachee} disabled={lecture} aria-label={t("planche.feuilles.remplacements.cacher", { nom: b.nom })} onKeyDown={arreter} onChange={() => appliquer({ ...r, cachees: cachee ? (r.cachees ?? []).filter((x) => x !== b.id) : [...(r.cachees ?? []), b.id] })} data-planche-remplacement-cacher={b.nom} />
                  </td>
                  <td>
                    <input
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
  feuilles,
  choisie,
  composition,
  fenetre,
  cochees,
  scenes,
  plans,
  motifNoms,
  lecture,
  onChoisir,
  onCocher,
  onChoisirFenetre,
  onModifierFeuille,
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
  onEchelleMaxBalise,
  executer,
  disponibilite,
  erreur,
  note,
}: {
  feuilles: readonly Feuille[];
  choisie: Feuille | null;
  composition: CompositionFeuille | null;
  fenetre: string | null;
  cochees: ReadonlySet<Id>;
  scenes: readonly Scene[];
  plans: readonly PlanDeCoupe[];
  motifNoms: string;
  lecture: boolean;
  onChoisir: (id: Id) => void;
  onCocher: (id: Id, coche: boolean) => void;
  onChoisirFenetre: (id: string | null) => void;
  onModifierFeuille: (v: ModificationFeuille) => void;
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
  executer: (id: IdCommandeFeuille) => void;
  disponibilite: (id: IdCommandeFeuille) => Disponibilite;
  erreur: string | null;
  note: string | null;
}) {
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
    // Une ligne ajoutée reprend les réglages actuels (traits d'origine, cotes en mètres à 2 décimales) : rien d'inventé.
    onTableEchelles([...tableEchelles, { echelle: w.echelle, format: "metres", precision: 2, plumes: { ...EPAISSEURS_TRAITS } }]);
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
  const choisirSurApercu = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!composition) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * composition.largeur;
    const y = ((e.clientY - r.top) / r.height) * composition.hauteur;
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
            {bouton("supprimer-feuille")}
          </div>
        </div>
        <div className="planche-feuilles-scene">
          {impression && choisie && <DialogueImpression feuille={choisie} dimensions={composition ?? dimensionsFeuille(choisie)} controles={impression} onImprimer={onImprimer} onPdf={onImpressionPdf} onAnnuler={onAnnulerImpression} />}
          {composition && <img alt={t("planche.feuilles.apercu")} title={t("planche.feuilles.apercu")} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgFeuille(composition, { surligne: fenetre, zone: zoneMontree, zones: true, ouvertes: true, zonesCoupe: true }))}`} onClick={choisirSurApercu} className={dessinZone ? "est-dessin" : undefined} data-planche-feuille-apercu={choisie?.id} data-planche-apercu-dessin={dessinZone ? (dessinZone.premier ? "second" : "premier") : undefined} />}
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
                    <input value={coupePermis} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") validerCoupePermis(); }} onBlur={validerCoupePermis} onChange={(e) => setCoupePermis(e.target.value)} data-planche-permis-champ="coupe" />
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
                  <NatureVueFenetre w={w} niveaux={niveaux} balises={balises} lecture={lecture} ouvertes={(composition?.ouvertes ?? []).filter((o) => o.fenetre === w.id).length} dessin={dessinZone !== null} onDessiner={() => setDessinZone(dessinZone ? null : { premier: null })} onModifier={onModifierFenetre} onEchelleMax={onEchelleMaxBalise} />
                )}
                {w.elevation ? (
                  <p className="planche-feuilles-champ" data-planche-fenetre-elevation={w.elevation.nom}>{t("planche.feuilles.fenetre.elevation", { nom: w.elevation.nom })}</p>
                ) : w.nature === "plan-etage" ? null : (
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
                  <select value={autre !== null ? "autre" : String(w.echelle)} disabled={lecture} onChange={(e) => { if (e.target.value === "autre") { setAutre(""); return; } setAutre(null); onModifierFenetre({ echelle: Number(e.target.value) }); }} onKeyDown={arreter} data-planche-fenetre-champ="echelle">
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
                      <input value={autre} autoFocus inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") confirmerAutre(); if (e.key === "Escape") setAutre(null); }} onChange={(e) => { setAutre(e.target.value); setErreurAutre(false); }} data-planche-fenetre-autre-saisie />
                    </label>
                    {autreLue !== null && <small role="status">{t("planche.feuilles.echelle.confirmation", { e: libelleEchelle(autreLue) })}</small>}
                    {erreurAutre && <small role="alert" className="planche-feuilles-alerte">{t("planche.feuilles.echelle.illisible")}</small>}
                    <button type="button" disabled={lecture} onClick={confirmerAutre} data-planche-fenetre-autre-confirmer>{t("planche.feuilles.echelle.confirmer")}</button>
                  </div>
                )}
                {!w.elevation && w.nature !== "plan-etage" && (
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
                  <input value={position} disabled={lecture} inputMode="decimal" onKeyDown={(e) => { arreter(e); if (e.key === "Enter") onModifierFenetre({ position }); }} onBlur={() => position !== positionDe(w) && onModifierFenetre({ position })} onChange={(e) => setPosition(e.target.value)} data-planche-fenetre-champ="position" />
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
                            <span>{b.nom}</span>
                          </label>
                        );
                      })}
                      <small className="inspecteur-aide">{t("planche.feuilles.demi.aide")}</small>
                    </div>
                  </div>
                )}
                {!w.elevation && (
                  <RemplacementsFenetreVue w={w} balises={balises} lecture={lecture} onModifier={(r) => onModifierFenetre({ remplacements: r })} onRevenir={onEffacerRemplacements} />
                )}
                {wc.nord && <p className="inspecteur-aide" data-planche-fenetre-nord={wc.nord}>{t(`planche.feuilles.nord.${wc.nord}`)}</p>}
                <p className="inspecteur-aide" data-planche-fenetre-table={ligneFenetre ? libelleEchelle(w.echelle) : ""}>{t(ligneFenetre ? "planche.feuilles.table.appliquee" : "planche.feuilles.table.sans-ligne", { e: libelleEchelle(w.echelle) })}</p>
                {wc.depasse && <p className="inspecteur-aide planche-feuilles-alerte" role="alert" data-planche-fenetre-depasse>{t(choisie.reperes ? "planche.feuilles.depasse-zone" : "planche.feuilles.depasse")}</p>}
                {wc.vide && <p className="inspecteur-aide">{t("planche.feuilles.vide-fenetre")}</p>}
              </fieldset>
            ) : (
              <p className="inspecteur-aide">{t("planche.feuilles.aucune-fenetre")}</p>
            )}
          </div>
        )}
      </div>
      )}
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
