/**
 * GDE-L05 et L11 : export d'une révision enregistrée du diagramme (SVG, PDF, DXF, GLB).
 *
 * Le verdict vient du serveur : chaque choix de format ou de portée redemande un verdict ; pendant son calcul, Télécharger
 * reste inactif. Un refus liste chaque calque bloquant avec son motif, rien n'est omis en silence. La remise relit les droits
 * (409 relancer si la révision ou une source a changé, 410 expiré). Le fond cartographique n'est jamais inclus, et le fichier le dit.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import iconeGlb from "@tabler/icons/outline/file-3d.svg";
import type { FormatExportDiagramme, VueDiagramme } from "@parcours/geodata-model";
import { apiExportsDiagramme, ErreurGeoData, type ExportDiagrammeGlbRecu, type ExportDiagrammeRecu } from "../client";
import { telecharger } from "../export-png";
import { IconeTabler } from "./IconeTabler";
import { VueNommee } from "./diagramme/PointDeVue";
import { MESSAGES_EXPORT_GLB as texteGlb, MESSAGES_POINT_DE_VUE as texteVue } from "./diagramme/messages";

/** Raccourci de la commande (table unique `raccourcis.ts`, actif seulement diagramme ouvert). */
export const RACCOURCI_EXPORT_DIAGRAMME = "Alt+N";
export const LIBELLE_EXPORT_DIAGRAMME = "Exporter le diagramme";

const FORMATS: readonly { format: FormatExportDiagramme; icone: "file-type-svg" | "file-type-pdf" | "file-vector"; libelle: string; aide: string }[] = [
  { format: "svg", icone: "file-type-svg", libelle: "SVG multicouche", aide: "Un groupe par calque, dans l'ordre d'affichage." },
  { format: "pdf", icone: "file-type-pdf", libelle: "PDF", aide: "Une page vectorielle, cartouche et attributions compris." },
  { format: "dxf", icone: "file-vector", libelle: "DXF", aide: "Un calque DXF par calque du diagramme, en mètres (échelle locale approximative)." },
];
const MENTION = "Le fichier porte la mention « fond non inclus ».";

const EXPIRE = "Export expiré : relancez l'export.";

type Recu = ExportDiagrammeRecu | ExportDiagrammeGlbRecu;
type Etat =
  | { etape: "verdict" }
  | { etape: "recu"; recu: Recu }
  | { etape: "perime"; message: string }
  | { etape: "indisponible"; message: string }
  | { etape: "erreur"; message: string };

export function ExportDiagramme({ reference, calques, fermer, actualiser, espacementGlb, vueGlb }: {
  reference: { id: string; revision: number };
  /** Calques visibles de la révision, dans l'ordre d'affichage. */
  calques: readonly { coucheId: string; titre: string }[];
  fermer(): void;
  /** « Actualiser le diagramme » : ouvre les révisions, l'utilisateur décide. */
  actualiser(): void;
  /** Point de vue enregistré avec la révision : la caméra du fichier. Absent, celle de l'ouverture. */
  vueGlb?: VueDiagramme | undefined;
  /** Pose relue en axonométrie. Zéro correspond à la présentation rassemblée. */
  espacementGlb?: number | undefined;
}) {
  const titre = useId();
  const [format, choisirFormat] = useState<FormatExportDiagramme>("svg");
  const [portee, choisirPortee] = useState<"diagramme" | "calque">("diagramme");
  const [calque, choisirCalque] = useState(calques[0]?.coucheId ?? "");
  const [etat, changer] = useState<Etat>({ etape: "verdict" });
  const [verification, relancer] = useState(0);
  const courant = useRef<Recu | null>(null);
  const demandeGlb = useRef<{ cle: string; recu: Promise<ExportDiagrammeGlbRecu> } | null>(null);
  const [remise, signaler] = useState("");
  const [envoi, attendre] = useState(false);
  const entete = useRef<HTMLHeadingElement>(null);
  useEffect(() => { entete.current?.focus(); }, []);
  const cible = portee === "calque" ? calque || null : null;
  // Ne jamais afficher le reçu précédent sous une autre sélection, même pendant le nouveau POST.
  useLayoutEffect(() => {
    let actif = true;
    changer({ etape: "verdict" });
    attendre(false);
    signaler("");
    if (espacementGlb === undefined && portee === "calque" && !cible) return;
    let demande: Promise<Recu>;
    if (espacementGlb === undefined) {
      demandeGlb.current = null;
      demande = apiExportsDiagramme.demander(reference.id, reference.revision, format, cible);
    } else {
      const cle = JSON.stringify([reference.id, reference.revision, espacementGlb, verification]);
      if (demandeGlb.current?.cle !== cle)
        demandeGlb.current = { cle, recu: apiExportsDiagramme.demanderGlb(reference.id, reference.revision, espacementGlb) };
      demande = demandeGlb.current.recu;
    }
    demande.then(
      (recu) => { if (actif) changer({ etape: "recu", recu }); },
      (e: unknown) => {
        if (!actif) return;
        if (e instanceof ErreurGeoData && e.code === "indisponible") changer({ etape: "indisponible", message: e.message });
        else changer({ etape: "erreur", message: e instanceof Error ? e.message : "Export indisponible." });
      },
    );
    return () => { actif = false; courant.current = null; };
  }, [reference.id, reference.revision, format, portee, cible, verification, espacementGlb]);

  const recu = etat.etape === "recu" ? etat.recu : undefined;
  const autorise = recu?.etat === "autorise" && !!recu.fichier && !!recu.nomFichier;
  function invalider(message: string) {
    courant.current = null;
    attendre(false);
    signaler("");
    changer({ etape: "perime", message });
  }

  // Invalider la remise précédente avant le prochain affichage, même si sa réponse arrive en retard.
  useLayoutEffect(() => {
    if (recu?.etat !== "autorise") return;
    courant.current = recu;
    const echeance = Date.parse(recu.expireLe);
    let minuterie: number;
    function controler() {
      if (courant.current !== recu) return;
      const reste = echeance - Date.now();
      if (!Number.isFinite(reste) || reste <= 0) return invalider(EXPIRE);
      // La durée du reçu (30 jours) dépasse la limite d'un setTimeout du navigateur.
      minuterie = window.setTimeout(controler, Math.min(reste, 2_147_483_647));
    }
    controler();
    return () => { window.clearTimeout(minuterie); courant.current = null; };
  }, [recu]);

  async function telechargerFichier() {
    if (!recu?.fichier || !recu.nomFichier || courant.current !== recu || envoi) return;
    // Un onglet en veille peut avoir différé la minuterie.
    if (Date.now() >= Date.parse(recu.expireLe)) return invalider(EXPIRE);
    attendre(true);
    signaler("");
    try {
      const fichier = await apiExportsDiagramme.fichier(recu.fichier);
      if (courant.current !== recu) return;
      if (Date.now() >= Date.parse(recu.expireLe)) return invalider(EXPIRE);
      telecharger(fichier, recu.nomFichier);
      signaler(`Fichier téléchargé : ${recu.nomFichier}`);
    } catch (e) {
      if (courant.current !== recu) return;
      if (e instanceof ErreurGeoData) {
        if (e.statut === 409 || e.statut === 410) return invalider(e.message);
        if (e.statut === 404) return invalider("Export indisponible.");
      }
      signaler(e instanceof Error ? e.message : "Téléchargement impossible.");
    } finally {
      if (courant.current === recu) attendre(false);
    }
  }
  const choisi = FORMATS.find((f) => f.format === format)!;
  const glb = espacementGlb !== undefined;
  return <section className="gd-export-diagramme" aria-labelledby={titre} data-gd-export-diagramme={glb ? "glb" : true}>
    <h3 id={titre} ref={entete} tabIndex={-1}>
      {glb ? <img src={iconeGlb} alt="" width="18" height="18" /> : <IconeTabler nom="file-export" />}
      {glb ? texteGlb.commande : LIBELLE_EXPORT_DIAGRAMME}
    </h3>
    {glb ? <dl data-gd-pose-glb>
      <dt>{texteGlb.revision}</dt><dd>{reference.revision}</dd>
      <dt>{texteGlb.presentation}</dt><dd>{espacementGlb > 0 ? texteGlb.eclate : texteGlb.axonometrie}</dd>
      <dt>{texteVue.camera}</dt><dd data-gd-camera-glb>{vueGlb ? <VueNommee vue={vueGlb} /> : texteVue.ouverture}</dd>
      {espacementGlb > 0 && <><dt>{texteGlb.espacement}</dt>
        <dd translate="no">{espacementGlb.toLocaleString(document.documentElement.lang)}</dd></>}
    </dl> : <>
      <fieldset>
        <legend>Format</legend>
        <div className="gd-export-choix">
          {FORMATS.map((f) => <label key={f.format} data-gd-export-format={f.format}>
            <input type="radio" name={titre + "format"} checked={format === f.format} onChange={() => choisirFormat(f.format)} />
            <IconeTabler nom={f.icone} /> {f.libelle}
          </label>)}
        </div>
        <small>{`${choisi.aide} ${MENTION}`}</small>
      </fieldset>
      <fieldset>
        <legend>Portée</legend>
        <div className="gd-export-choix">
          <label data-gd-export-portee="diagramme">
            <input type="radio" name={titre + "portee"} checked={portee === "diagramme"} onChange={() => choisirPortee("diagramme")} />
            <IconeTabler nom="stack-front" /> Tout le diagramme
          </label>
          <label data-gd-export-portee="calque">
            <input type="radio" name={titre + "portee"} checked={portee === "calque"} disabled={!calques.length} onChange={() => choisirPortee("calque")} />
            <IconeTabler nom="square-rounded" /> Un calque seul
          </label>
        </div>
        {portee === "calque" && <label>Calque
          <select value={calque} onChange={(e) => choisirCalque(e.target.value)} data-gd-export-calque>
            {calques.map((k) => <option key={k.coucheId} value={k.coucheId} translate="no">{k.titre}</option>)}
          </select>
        </label>}
        {!calques.length && <small>Aucun calque visible : seule la zone peut être exportée.</small>}
      </fieldset>
    </>}
    <div className="gd-export-verdict" data-gd-export-verdict={etat.etape === "recu" ? etat.recu.etat : etat.etape} aria-live="polite">
      {etat.etape === "verdict" && <p role="status"><IconeTabler nom="loader-2" />
        {glb ? texteGlb.verifier : "Vérification des droits par le serveur"}</p>}
      {etat.etape === "indisponible" && <div role="alert">
        <p>{etat.message}</p>
        <button type="button" onClick={actualiser}><IconeTabler nom="bookmarks" /> Actualiser le diagramme</button>
      </div>}
      {etat.etape === "perime" && <div role="alert">
        <p data-gd-export-remise>{etat.message}</p>
        <button type="button" onClick={() => relancer(n => n + 1)}><IconeTabler nom="arrow-back-up" /> Vérifier à nouveau</button>
      </div>}
      {etat.etape === "erreur" && <p role="alert">{etat.message}</p>}
      {recu?.etat === "autorise" && <div className="gd-export-ok">
        {glb ? <strong>{texteGlb.attributions}</strong> : <>
          <strong><IconeTabler nom="circle-check" /> Export autorisé par le serveur</strong> <span>Révision</span> {recu.revision}
        </>}
        <ul>{recu.sources.map((s) => <li key={s.coucheId} translate="no">
          {glb ? <><strong>{s.titre}</strong><span>{s.attribution}</span><small>{s.licence}</small></>
            : <>{s.titre} / {s.licence} / {s.attribution}</>}
        </li>)}</ul>
        <small>Le serveur revérifie les droits au moment du téléchargement. Délai :{" "}
          <time dateTime={recu.expireLe}>{new Date(recu.expireLe).toLocaleDateString(document.documentElement.lang)}</time></small>
      </div>}
      {recu?.etat === "refuse" && <div role="alert" className="gd-export-refus">
        <strong>Export refusé.</strong> <span>Aucun fichier n'est produit.</span>
        <ul>{recu.refus.map((r, i) => <li key={(r.coucheId ?? "") + i} data-gd-export-refus={r.coucheId ?? "diagramme"}>
          <span translate={r.titreInterface ? undefined : "no"}>{r.titre}</span> : {r.motif}</li>)}</ul>
      </div>}
      {remise && <p role="status" data-gd-export-remise>{remise}</p>}
    </div>
    <div className="gd-diagramme-actions">
      <button type="button" disabled={!autorise || envoi} onClick={() => void telechargerFichier()} data-gd-export-telecharger>
        <IconeTabler nom="file-download" /> {glb ? texteGlb.telecharger : `Télécharger le ${format.toUpperCase()}`}</button>
      <button type="button" onClick={fermer}><IconeTabler nom="x" /> {texteGlb.ferme}</button>
    </div>
  </section>;
}
