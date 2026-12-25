import type { Composition, EtatDroit } from "@parcours/geodata-model";
import type { CarteRecue, CoucheRecue, ExportRecu, Fond } from "../client";
import { qualifierEchange, qualifierSources } from "../etat/qualification-sorties";
import { IconeTabler } from "./IconeTabler";

function Valeur({ texte }: { texte: string | null }) {
  return texte?.trim() ? <span translate="no">{texte}</span> : <span>non évaluée</span>;
}

function Droit({ etat }: { etat: EtatDroit }) {
  if (etat === "autorise") return <span>autorisé</span>;
  if (etat === "refuse") return <span>refusé</span>;
  return <span>non évaluée</span>;
}

export function SourcesCarte(p: {
  carte: CarteRecue;
  couches: ReadonlyMap<string, CoucheRecue>;
  fond: Fond | undefined;
}) {
  const sources = qualifierSources(p.carte, p.couches);
  return (
    <section className="gd-qualification" data-gd-sources-carte>
      <h3 className="gd-case"><IconeTabler nom="license" />Droits déclarés</h3>
      <p><strong translate="no">{p.carte.nom}</strong>{" "}<span>Révision</span>{" "}{p.carte.revision}</p>
      <p><span>Fond de carte</span>{" "}<Valeur texte={p.fond?.libelle ?? null} /></p>
      {sources.length === 0 && <p>Aucune couche visible.</p>}
      {sources.map(s => (
        <details key={s.coucheId} data-gd-source-visible={s.coucheId}>
          <summary><Valeur texte={s.titre ?? s.coucheId} />{" "}<Valeur texte={s.version ?? s.versionId} /></summary>
          {s.motif && <p className="gd-alerte">{s.motif}</p>}
          <dl>
            <dt>Version enregistrée</dt><dd translate="no">{s.versionId}</dd>
            <dt>Licence</dt><dd><Valeur texte={s.licence} /></dd>
            <dt>Attribution</dt><dd><Valeur texte={s.attribution} /></dd>
            <dt>Repère de la source</dt><dd><Valeur texte={s.crsSource} /></dd>
            <dt>Export de composition</dt><dd><Droit etat={s.composition} /></dd>
            <dt>Téléchargement des données</dt><dd><Droit etat={s.telechargement} /></dd>
          </dl>
        </details>
      ))}
    </section>
  );
}

export function SourcesExportees({ sources }: Pick<ExportRecu, "sources">) {
  return (
    <section className="gd-qualification" data-gd-sources-exportees>
      <h3>Sources de cet export</h3>
      {!sources.length && <p>Aucune source transmise.</p>}
      {sources.map((s, i) => (
        <details key={i}>
          <summary><Valeur texte={s.titre} />{" "}<Valeur texte={s.version} /></summary>
          <dl>
            <dt>Licence</dt><dd><Valeur texte={s.licence} /></dd>
            <dt>Attribution</dt><dd><Valeur texte={s.attribution} /></dd>
            <dt>Période</dt><dd><Valeur texte={s.periode} /></dd>
          </dl>
        </details>
      ))}
    </section>
  );
}

/** Reprise des objets par Studio 05 et par la Planche (X-200) : ce qui part, ce qui ne part pas, et pourquoi. */
export function EchangeVectoriel(p: { composition: Composition; couches: ReadonlyMap<string, CoucheRecue> }) {
  const lignes = qualifierEchange(p.composition, p.couches);
  return (
    <section className="gd-formulaire gd-qualification" data-gd-echange-vectoriel>
      <h3 className="gd-case"><IconeTabler nom="vector" />Échange vectoriel</h3>
      {lignes.length === 0 && <p>Aucune couche visible.</p>}
      {lignes.map((l) => (
        <details key={l.coucheId} data-gd-echange-couche={l.coucheId} data-gd-echange-etat={l.motif ? "refuse" : "possible"}>
          <summary className="gd-echange-ligne">
            <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
            <span className="gd-echange-nom"><Valeur texte={l.titre ?? l.coucheId} /></span>
            <span className="gd-echange-etat"><IconeTabler nom={l.motif ? "alert-triangle" : "circle-check"} />{l.motif ? "Non transmissible" : "Transmissible"}</span>
          </summary>
          {l.motif ? <p className="gd-alerte">{l.motif}</p> : (
            <dl>
              <dt>Version enregistrée</dt><dd><Valeur texte={l.version} /></dd>
              <dt>Dans Studio 05</dt><dd>Par un jeu de contexte, onglet « Mettre à disposition »</dd>
              <dt>Dans la Planche</dt><dd>{l.planche === "voirie" ? "Voirie, autour de l'emplacement" : l.planche === "bati" ? "Bâti, autour de l'emplacement" : "Non reprise : seuls la voirie et le bâti qualifiés le sont"}</dd>
            </dl>
          )}
        </details>
      ))}
      {lignes.some((l) => !l.motif) && (
        <dl>
          <dt>Transmis</dt><dd>Géométrie exacte (WGS 84, longitude puis latitude), nom, propriétés publiées, source, licence, attribution</dd>
          <dt>Non transmis</dt><dd>Couleurs et styles, propriétés non publiées</dd>
        </dl>
      )}
      <p className="gd-discret">Le serveur vérifie de nouveau les droits à chaque lecture.</p>
    </section>
  );
}
