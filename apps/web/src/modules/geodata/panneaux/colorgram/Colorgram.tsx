import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent, Ref } from 'react';
import { heureSuisse } from '../../contexte-osm-ops';
import { ErreurColorgram } from './colorgram-hote';
import { IconeTabler } from '../IconeTabler';

export type Hex = `#${string}`;
export type Role = 'ground' | 'vegetation' | 'water' | 'roads' | 'buildings' | 'studyBoundary';
type MoodParameters = { hue: number; saturation: number; lightness: number };
export type Color = { readonly id: string; readonly hex: Hex; readonly locked: boolean };
export type Palette<Mood extends string = string> = {
  readonly schemaVersion: 1;
  readonly colors: readonly Color[];
  readonly mood: Mood;
  readonly bindings: Readonly<Record<Role, string | null>>;
};
type Edit<Mood extends string> =
  | { type: 'modifier'; id: string; hex: Hex }
  | { type: 'verrouiller'; id: string; locked: boolean }
  | { type: 'choisirAmbiance'; mood: Mood }
  | { type: 'affecter'; role: Role; id: string | null }
  | { type: 'generer'; parameters: MoodParameters; random: () => number }
  | { type: 'melanger'; id: string; parameters: MoodParameters; random: () => number }
  | { type: 'ajouter'; id: string; parameters: MoodParameters; random: () => number }
  | { type: 'supprimer'; id: string }
  | { type: 'charger'; palette: Palette<Mood>; newId: () => string }
  | { type: 'origine' };

/** Libellés d’interface des 23 identifiants d’ambiance de CG-A ; l’identifiant reste la valeur de l’option. */
const MOOD_LABELS: Readonly<Record<string, string>> = {
  Auto: 'Automatique', Concrete: 'Béton', Brick: 'Brique', Wood: 'Bois', Metal: 'Métal', Mono: 'Monochrome',
  Soft: 'Doux', Light: 'Clair', Dark: 'Sombre', Warm: 'Chaud', Cold: 'Froid', Pastel: 'Pastel', Vintage: 'Rétro',
  Spring: 'Printemps', Summer: 'Été', Autumn: 'Automne', Winter: 'Hiver', Earth: 'Terre', Nature: 'Nature',
  Sky: 'Ciel', Sea: 'Mer', Sunset: 'Coucher de soleil', Night: 'Nuit',
};
export const libelleAmbiance = (mood: string, t: Translate): string => (MOOD_LABELS[mood] ? t(MOOD_LABELS[mood]) : mood);

type NamedPalette<Mood extends string> = { id: string; name: string; palette: Palette<Mood> };
type Snapshot = { id: string; at: string; action: string };
type Translate = (source: string) => string;
type EyeDropperWindow = Window & {
  EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> };
};
type Operation = () => void | Promise<void>;
type Session<Mood extends string> = {
  draft: Palette<Mood>;
  applied: Palette<Mood>;
  history: readonly Snapshot[];
  cursor: number;
};

/** L’hôte exécute les commandes de CG-A et remplace les snapshots de façon atomique.
 * Les opérations asynchrones rejettent en cas d’échec et laissent le dernier état valide visible.
 */
export type ColorgramProps<Mood extends string> = {
  session: Session<Mood>;
  moods: readonly Mood[];
  moodParameters: (mood: Mood) => MoodParameters | undefined;
  random: () => number;
  catalog: readonly NamedPalette<Mood>[];
  personal: readonly NamedPalette<Mood>[];
  /** Palettes de démonstration favorites. */
  favorites: readonly string[];
  /** Palettes privées favorites (GWS-534) ; absent : l’étoile n’est pas proposée sur les palettes privées. */
  personalFavorites?: readonly string[];
  defaults: Readonly<Record<Role, Hex>>;
  unavailable?: Partial<Record<Role, 'NO_GEOMETRY' | 'PROTECTED' | 'UNSUPPORTED' | 'NOT_READ'>>;
  shades: (hex: Hex) => readonly Hex[];
  onEdit: (edit: Edit<Mood>, action: string) => void | Promise<void>;
  /** Index cible inclusif. L’hôte restaure le snapshot en une transaction. */
  onHistory: (cursor: number) => void | Promise<void>;
  onApply: Operation;
  onSavePalette: (name: string, palette: Palette<Mood>) => void | Promise<void>;
  onDeletePalette: (id: string) => void | Promise<void>;
  /** GWS-533 : renommer une palette privée (révision attendue relue par l'hôte). */
  onRenamePalette?: (id: string, name: string) => void | Promise<void>;
  onFavorite: (id: string, favorite: boolean, personal: boolean) => void | Promise<void>;
  onClose: () => void;
  translate?: Translate;
  /** Avis de l’hôte (persistance, conflit, réseau, carte non enregistrée), affiché au pied du panneau. */
  notice?: { texte: string; erreur: boolean } | null;
  /** États du catalogue lu en base (CG-C) : « vide » est un état normal, dit comme tel, jamais remplacé. */
  catalogState?: { ambiances: CatalogState; palettes: CatalogState };
  /** Style enregistré avec la carte (carte enregistrée seulement) : action distincte d’« Appliquer ». */
  mapStyle?: { saved: boolean; onSave: Operation; onReset: Operation };
};
type CatalogState = 'chargement' | 'chargees' | 'vide' | 'erreur';
const catalogMessages: Record<Exclude<CatalogState, 'chargees'>, string> = {
  chargement: 'Chargement du catalogue…',
  vide: 'Aucune palette de démonstration en base.',
  erreur: 'Catalogue indisponible.',
};

/** Libellés des rôles (aussi repris par l'image exportée, GWS-557). */
export const LIBELLES_ROLES_COLORGRAM: Record<Role, string> = {
  ground: 'Sol', vegetation: 'Végétation', water: 'Eau', roads: 'Voirie',
  buildings: 'Bâtiments', studyBoundary: 'Contour de la zone',
};
const reasons = {
  NO_GEOMETRY: 'Géométrie absente',
  PROTECTED: 'Style protégé',
  UNSUPPORTED: 'Non pris en charge',
  /** Contexte OpenStreetMap jamais lu ici : rien ne dit que l’objet n’existe pas. */
  NOT_READ: 'Non lu',
};
const roleKeys = Object.keys(LIBELLES_ROLES_COLORGRAM) as Role[];
const tabs = ['Éditer', 'Bibliothèque', 'Mes palettes', 'Historique'] as const;

function luminance(hex: Hex) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const srgb = Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16) / 255;
    const linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    return sum + weight * linear;
  }, 0);
}

export function ColorgramWheel({ colors, expanded, controls, onClick, buttonRef, label, shortcut }: {
  colors: readonly Color[];
  expanded: boolean;
  controls: string;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  label: string;
  shortcut: string;
}) {
  const stops = colors.map(({ hex }, i) =>
    `${hex} ${i * 100 / colors.length}% ${(i + 1) * 100 / colors.length}%`);
  return (
    <button ref={buttonRef} type="button" className="gd-outil gd-colorgram-wheel" title={label} aria-label={label}
      data-gd-barre-outil="colorgram" aria-keyshortcuts={shortcut} aria-expanded={expanded} aria-controls={expanded ? controls : undefined} onClick={onClick}>
      <span style={{ background: `conic-gradient(${stops.join(',')})` }} />
    </button>
  );
}

function Swatches({ colors }: { colors: readonly Color[] }) {
  return <span className="gd-colorgram-strip" aria-hidden="true">
    {colors.map(({ id, hex }) => <span key={id} style={{ backgroundColor: hex }} />)}
  </span>;
}

function ColorRow({ color, index, assigned, t, shades, canRemove, busy, canShuffle, onHex, onLock, onShuffle, onRemove, onCopy, onPick }: {
  color: Color;
  index: number;
  assigned: string;
  t: Translate;
  shades: (hex: Hex) => readonly Hex[];
  canRemove: boolean;
  canShuffle: boolean;
  busy: boolean;
  /** Rend `true` quand l’hôte a accepté la modification. */
  onHex: (hex: Hex) => Promise<boolean | undefined> | void;
  onLock: () => void;
  onShuffle: () => void;
  onRemove: () => void;
  onCopy: () => void;
  onPick: (() => void) | undefined;
}) {
  const [shadesOpen, setShadesOpen] = useState(false);
  const [error, setError] = useState(false);
  const shadeId = useId();
  const disabled = busy || color.locked;
  const label = `${t('Couleur')} ${index + 1}`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('hex')).trim().toUpperCase();
    const hex = (value.startsWith('#') ? value : `#${value}`) as Hex;
    if (!/^#[0-9A-F]{6}$/.test(hex)) {
      setError(true);
      return;
    }
    setError(false);
    if (!disabled && hex !== color.hex) onHex(hex);
  }
  return (
    <li className="gd-colorgram-color">
      <input type="color" title={color.hex} className="gd-colorgram-chip" aria-label={`${t('Choisir')} · ${label}`}
        defaultValue={color.hex} key={color.hex} disabled={disabled}
        ref={(node) => {
          if (!node) return;
          // Native input previews locally. A committed change adds one history entry.
          node.onchange = () => {
            const hex = node.value.toUpperCase() as Hex;
            if (disabled || hex === color.hex) return;
            // Un échec garde le brouillon de l’hôte : la pastille revient à la couleur qui fait foi.
            void Promise.resolve(onHex(hex)).then((ok) => {
              if (!ok) node.value = color.hex.toLowerCase();
            });
          };
        }} />
      <div className="gd-colorgram-color-body">
        <div className="gd-colorgram-row">
          <form key={color.hex} onSubmit={submit} className="gd-colorgram-row">
            <input aria-label={`HEX · ${label}`} aria-invalid={error} name="hex" maxLength={7}
              className="gd-colorgram-hex" defaultValue={color.hex} disabled={disabled}
              onChange={() => setError(false)} spellCheck={false} />
            <button disabled={disabled}>{t('Valider')}</button>
          </form>
          <button type="button" className="gd-colorgram-cadenas" aria-pressed={color.locked} aria-label={`${t('Verrouiller')} · ${label}`}
            title={t(color.locked ? 'Déverrouiller' : 'Verrouiller')} disabled={busy} onClick={onLock}>
            <IconeTabler nom={color.locked ? 'lock' : 'lock-open'} />
          </button>
          <button type="button" disabled={disabled || !canShuffle} onClick={onShuffle}>{t('Mélanger')}</button>
          {onPick && <button type="button" disabled={disabled} onClick={onPick}>{t('Pipette')}</button>}
          <button type="button" onClick={onCopy}>{t('Copier')}</button>
          <button type="button" aria-expanded={shadesOpen && !color.locked} aria-controls={shadeId}
            disabled={disabled} onClick={() => setShadesOpen(!shadesOpen)}>{t('Nuances')}</button>
          <button type="button" disabled={disabled || !canRemove} onClick={onRemove}>{t('Retirer')}</button>
        </div>
        <small>{assigned || t('Non affectée')}</small>
        {error && <small role="alert">{t('Saisissez six chiffres hexadécimaux.')}</small>}
      </div>
      <div id={shadeId} className="gd-colorgram-shades" hidden={!shadesOpen || color.locked}>
        {shadesOpen && !color.locked && shades(color.hex).map((hex, i) => (
          <button type="button" key={i} title={hex} aria-label={hex} aria-pressed={hex === color.hex}
            style={{ backgroundColor: hex }} disabled={disabled} onClick={() => onHex(hex)} />
        ))}
      </div>
    </li>
  );
}

export function ColorgramPanel<Mood extends string>({ id, ...props }: ColorgramProps<Mood> & { id: string }) {
  const { session, moods, catalog, personal, favorites, personalFavorites, defaults, unavailable, translate: t = (source) => source } = props;
  const { draft, cursor, history } = session;
  const [tab, setTab] = useState(0);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('catalog');
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  // Après « Enregistrer le nom » ou « Annuler », le focus revient sur « Renommer » de la même palette.
  const [refocus, setRefocus] = useState<string | null>(null);
  useEffect(() => {
    if (!refocus) return;
    document.querySelector<HTMLButtonElement>(`[data-gd-colorgram-renommer-ouvrir="${CSS.escape(refocus)}"]`)?.focus();
    setRefocus(null);
  }, [refocus]);
  // Le formulaire fermé, la carte suivante remonte sous le doigt : un double appui n'y charge ni n'y supprime rien.
  const renameClosedAt = useRef(-Infinity);
  const closeRename = (paletteId: string) => { renameClosedAt.current = performance.now(); setRenaming(null); setRefocus(paletteId); };
  const ignoreDoubleTap = (event: MouseEvent) => {
    if (event.detail === 0 || performance.now() - renameClosedAt.current > 500) return;
    if ((event.target as Element).closest('form, [data-gd-colorgram-renommer-ouvrir]')) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const tablist = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { applied } = session;
  const dirty = draft.mood !== applied.mood || draft.colors.length !== applied.colors.length
    || draft.colors.some(({ id, hex, locked }, index) => {
      const previous = applied.colors[index];
      return id !== previous?.id || hex !== previous.hex || locked !== previous.locked;
    }) || roleKeys.some((role) => draft.bindings[role] !== applied.bindings[role]);
  const locked = draft.colors.some((color) => color.locked);
  const last = draft.colors.at(-1);
  const parameters = props.moodParameters(draft.mood);

  function lightness(role: Role) {
    return luminance(draft.colors.find(({ id }) => id === draft.bindings[role])?.hex ?? defaults[role]);
  }

  const groundLight = lightness('ground');
  const lowContrast = (['studyBoundary', 'buildings'] as const).filter((role) => {
    if (unavailable?.ground || unavailable?.[role]) return false;
    const light = lightness(role);
    return (Math.max(groundLight, light) + 0.05) / (Math.min(groundLight, light) + 0.05) < 3;
  });

  useEffect(() => heading.current?.focus(), []);

  async function run(operation: Operation, success = '', failure = 'Action impossible. Réessayez.') {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      await operation();
      if (success) setMessage(t(success));
      return true;
    } catch (error) {
      setMessage(error instanceof ErreurColorgram ? t(error.message) : t(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function edit(command: Edit<Mood>, label: string, success?: string) {
    return run(() => props.onEdit(command, label), success);
  }

  function pick(id: string) {
    const EyeDropper = (window as EyeDropperWindow).EyeDropper;
    if (!EyeDropper) return;
    return run(async () => {
      let hex: string;
      try {
        ({ sRGBHex: hex } = await new EyeDropper().open());
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        throw error;
      }
      await props.onEdit({ type: 'modifier', id, hex: hex.toUpperCase() as Hex }, 'Modifier une couleur');
    });
  }

  function copy(text: string) {
    return run(() => navigator.clipboard.writeText(text), 'Copié.', 'Copie impossible.');
  }

  function keydown(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      props.onClose();
      return;
    }
    const target = event.target;
    if (target instanceof HTMLElement &&
      (target.isContentEditable || target.closest('input, textarea, select'))) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.stopPropagation();
      const next = cursor + (event.shiftKey ? 1 : -1);
      if (next >= 0 && next < history.length) void run(() => props.onHistory(next));
    }
  }

  function tabKeys(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (tab + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': next = (tab + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    setTab(next);
    tablist.current?.querySelectorAll('button')[next]?.focus();
  }

  const undoRedo = <div className="gd-colorgram-row">
    <button type="button" disabled={busy || cursor <= 0}
      onClick={() => void run(() => props.onHistory(cursor - 1))}>{t('Annuler la modification')}</button>
    <button type="button" disabled={busy || cursor >= history.length - 1}
      onClick={() => void run(() => props.onHistory(cursor + 1))}>{t('Rétablir la modification')}</button>
  </div>;

  function cards(items: readonly NamedPalette<Mood>[], privatePalette: boolean) {
    if (items.length === 0) return <p>{t('Aucune palette.')}</p>;
    return <ul className={privatePalette ? 'gd-colorgram-cards gd-colorgram-cards-privees' : 'gd-colorgram-cards'} onClickCapture={ignoreDoubleTap}>
      {items.map(({ id: paletteId, name: title, palette }) => {
        const favorite = (privatePalette ? personalFavorites ?? [] : favorites).includes(paletteId);
        const star = (!privatePalette || personalFavorites) && <button type="button" className="gd-colorgram-favori" aria-pressed={favorite} disabled={busy}
          aria-label={`${t('Favori')} · ${title}`} title={t('Favori')} data-gd-colorgram-favori={paletteId}
          onClick={() => void run(() => props.onFavorite(paletteId, !favorite, privatePalette))}>
          <IconeTabler nom={favorite ? 'star-filled' : 'star'} />
        </button>;
        return <li key={paletteId}>
          <button type="button" className="gd-colorgram-load" disabled={busy} onClick={async () => {
            const loaded = await edit({ type: 'charger', palette, newId: () => crypto.randomUUID() },
              'Charger une palette', locked ? 'Palette chargée avec conservation des verrous.' : 'Palette chargée.');
            if (loaded) {
              setTab(0);
              tablist.current?.querySelector('button')?.focus();
            }
          }}>
            <Swatches colors={palette.colors} />
            <strong translate="no">{title}</strong>
            <small>{libelleAmbiance(palette.mood, t)}</small>
          </button>
          {privatePalette && <div className="gd-colorgram-actions-privees">
            {/* GWS-533 : « Supprimer » en tête, jamais à la place d'un bouton du renommage (un double appui ne supprime rien). */}
            <button type="button" disabled={busy || renaming?.id === paletteId} aria-label={`${t('Supprimer')} · ${title}`}
              onClick={() => void run(() => props.onDeletePalette(paletteId))}>{t('Supprimer')}</button>
            {star}
            {renaming?.id === paletteId
              ? <form className="gd-colorgram-renommer" data-gd-colorgram-renommer={paletteId} onSubmit={async (event) => {
                  event.preventDefault();
                  const value = renaming.value.trim();
                  if (!value || !props.onRenamePalette) return;
                  if (await run(() => props.onRenamePalette!(paletteId, value), 'Palette renommée.')) closeRename(paletteId);
                }}>
                  <input aria-label={`${t('Nouveau nom de la palette')} · ${title}`} value={renaming.value} maxLength={80} autoFocus
                    onChange={(event) => setRenaming({ id: paletteId, value: event.target.value })}
                    onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeRename(paletteId); } }} />
                  <span className="gd-colorgram-row">
                    <button disabled={busy || !renaming.value.trim() || renaming.value.trim() === title}>{t('Enregistrer le nom')}</button>
                    <button type="button" disabled={busy} onClick={() => closeRename(paletteId)}>{t('Annuler')}</button>
                  </span>
                </form>
              : props.onRenamePalette && <button type="button" disabled={busy} aria-label={`${t('Renommer')} · ${title}`} data-gd-colorgram-renommer-ouvrir={paletteId}
                  onClick={() => setRenaming({ id: paletteId, value: title })}>{t('Renommer')}</button>}
          </div>}
          {!privatePalette && star}
        </li>;
      })}
    </ul>;
  }

  const catalogView = catalog.filter(({ palette }) => !filter || palette.mood === filter);
  if (sort === 'reverse') catalogView.reverse();
  if (sort === 'favorite') catalogView.sort((a, b) =>
    Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)));

  return <section id={id} className="gd-colorgram" aria-labelledby={`${id}-title`} onKeyDown={keydown}>
    <header className="gd-colorgram-row gd-colorgram-header">
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>Colorgram</h2>
      <button type="button" aria-label={t('Fermer Colorgram')} onClick={props.onClose}><IconeTabler nom="x" /></button>
    </header>
    <div ref={tablist} className="gd-colorgram-tabs" role="tablist" aria-label="Colorgram" onKeyDown={tabKeys}>
      {tabs.map((label, index) => <button key={label} type="button" role="tab"
        id={`${id}-tab-${index}`} aria-controls={`${id}-view-${index}`} aria-selected={tab === index}
        tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)}>{t(label)}</button>)}
    </div>
    <div className="gd-colorgram-content">
      {tabs.map((label, index) => <div key={label} role="tabpanel" id={`${id}-view-${index}`}
        aria-labelledby={`${id}-tab-${index}`} hidden={tab !== index} tabIndex={0}>
        {index === 0 && <>
          <Swatches colors={draft.colors} />
          <div className="gd-colorgram-row gd-colorgram-actions">
            <select aria-label={t('Ambiance')} value={draft.mood} disabled={busy}
              onChange={(event) => void edit({ type: 'choisirAmbiance', mood: event.target.value as Mood }, 'Changer l’ambiance')}>
              {moods.map((mood) => <option key={mood} value={mood}>{libelleAmbiance(mood, t)}</option>)}
            </select>
            <button type="button" className="gd-colorgram-primary" disabled={busy || !parameters || draft.colors.every((c) => c.locked)}
              onClick={() => parameters && void edit({ type: 'generer', parameters, random: props.random }, 'Générer')}>{t('Générer')}</button>
            {undoRedo}
          </div>
          {!parameters && <p>{t(props.catalogState?.ambiances === 'vide'
            ? 'Aucune ambiance en base : génération indisponible.'
            : props.catalogState?.ambiances === 'chargement' ? 'Chargement du catalogue…' : 'Paramètres d’ambiance indisponibles.')}</p>}
          <div className="gd-colorgram-row gd-colorgram-header">
            <h3>{t('Couleurs')} · {draft.colors.length}/10</h3>
            <button type="button" disabled={busy || !parameters || draft.colors.length >= 10}
              onClick={() => parameters && void edit({ type: 'ajouter', id: crypto.randomUUID(), parameters, random: props.random }, 'Ajouter une couleur')}>
              {t('Ajouter')}
            </button>
            <button type="button" disabled={busy || draft.colors.length <= 2 || last?.locked}
              onClick={() => last && void edit({ type: 'supprimer', id: last.id }, 'Retirer une couleur')}>{t('Retirer la dernière')}</button>
          </div>
          <ol className="gd-colorgram-list">
            {draft.colors.map((color, i) => <ColorRow key={color.id} color={color} index={i} t={t}
              busy={busy} canShuffle={!!parameters} canRemove={draft.colors.length > 2} shades={props.shades}
              assigned={roleKeys.filter((role) => draft.bindings[role] === color.id).map((role) => t(LIBELLES_ROLES_COLORGRAM[role])).join(' · ')}
              onHex={(hex) => edit({ type: 'modifier', id: color.id, hex }, 'Modifier une couleur')}
              onLock={() => void edit({ type: 'verrouiller', id: color.id, locked: !color.locked },
                color.locked ? 'Déverrouiller' : 'Verrouiller')}
              onShuffle={() => parameters && void edit({ type: 'melanger', id: color.id, parameters, random: props.random }, 'Mélanger')}
              onRemove={() => void edit({ type: 'supprimer', id: color.id }, 'Retirer une couleur')}
              onPick={typeof window !== 'undefined' && (window as EyeDropperWindow).EyeDropper
                ? () => void pick(color.id) : undefined}
              onCopy={() => void copy(color.hex)} />)}
          </ol>
          <h3>{t('Affectations')}</h3>
          {roleKeys.map((role) => {
            const reason = unavailable?.[role];
            return <label key={role} className="gd-colorgram-role">
              <span>{t(LIBELLES_ROLES_COLORGRAM[role])}{reason && <small>{t(reasons[reason])}</small>}</span>
              <select value={draft.bindings[role] ?? ''} disabled={busy}
                onChange={(event) => void edit({ type: 'affecter', role, id: event.target.value || null }, 'Modifier une affectation')}>
                <option value="">{t('Défaut natif')} · {defaults[role]}</option>
                {draft.colors.map((c, i) => <option key={c.id} value={c.id}>{i + 1} · {c.hex}</option>)}
              </select>
            </label>;
          })}
          {lowContrast.length > 0 && <p className="gd-colorgram-contrast">
            {t('Contraste avec le sol inférieur à 3:1')} · {lowContrast.map((role) => t(LIBELLES_ROLES_COLORGRAM[role])).join(' · ')}
          </p>}
          <div className="gd-colorgram-row gd-colorgram-actions">
            <button type="button" disabled={busy || locked} onClick={() => void edit({ type: 'origine' }, 'Origine')}>{t('Origine')}</button>
            <button type="button" onClick={() => void copy(draft.colors.map(({ hex }) => hex).join(', '))}>{t('Copier la palette')}</button>
          </div>
        </>}
        {index === 1 && <>
          <div className="gd-colorgram-row">
            <select aria-label={t('Filtrer par ambiance')} value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="">{t('Toutes les ambiances')}</option>
              {moods.map((mood) => <option key={mood} value={mood}>{libelleAmbiance(mood, t)}</option>)}
            </select>
            <select aria-label={t('Trier les palettes')} value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="catalog">{t('Ordre du catalogue')}</option>
              <option value="favorite">{t('Favoris d’abord')}</option>
              <option value="reverse">{t('Ordre inverse')}</option>
            </select>
          </div>
          {props.catalogState && props.catalogState.palettes !== 'chargees'
            ? <p>{t(catalogMessages[props.catalogState.palettes])}</p>
            : cards(catalogView, false)}
        </>}
        {index === 2 && <>
          <form className="gd-colorgram-row" onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) void run(async () => {
              await props.onSavePalette(name.trim(), draft);
              setName('');
            }, 'Palette enregistrée.');
          }}>
            <input aria-label={t('Nom de la palette')} placeholder={t('Nom de la palette')}
              maxLength={80} value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
            <button disabled={busy || !name.trim()}>{t('Enregistrer la palette')}</button>
          </form>
          {cards([...personal].sort((a, b) => Number(!!personalFavorites?.includes(b.id)) - Number(!!personalFavorites?.includes(a.id))), true)}
          <h3>{t('Favoris de la bibliothèque')}</h3>
          {cards(catalog.filter(({ id: paletteId }) => favorites.includes(paletteId)), false)}
        </>}
        {index === 3 && <>
          {undoRedo}
          <ol reversed className="gd-colorgram-list">
            {history.map((entry, i) => <li key={entry.id} className="gd-colorgram-history">
              <div><strong>{t(entry.action)}</strong><br />
                <time dateTime={entry.at}>{heureSuisse(entry.at)}</time></div>
              {cursor === i ? <span aria-current="step">{t('État actuel')}</span>
                : <button type="button" disabled={busy} onClick={() => void run(() => props.onHistory(i))}>{t('Restaurer')}</button>}
            </li>).reverse()}
          </ol>
        </>}
      </div>)}
    </div>
    <footer className="gd-colorgram-footer">
      <p role="status">{message || t(dirty ? 'Brouillon modifié' : 'Palette appliquée')}</p>
      <button type="button" className="gd-colorgram-primary" disabled={busy || !dirty}
        onClick={() => void run(props.onApply, 'Palette appliquée')}>{t('Appliquer')}</button>
      {props.mapStyle && <div className="gd-colorgram-row gd-colorgram-map-style">
        <button type="button" disabled={busy}
          onClick={() => void run(props.mapStyle!.onSave, 'Style enregistré avec la carte.')}>{t('Enregistrer le style avec la carte')}</button>
        <button type="button" disabled={busy || !props.mapStyle.saved}
          onClick={() => void run(props.mapStyle!.onReset, 'La carte reprend les couleurs natives.')}>{t('Couleurs natives pour la carte')}</button>
      </div>}
      {props.notice && <p className={props.notice.erreur ? 'gd-colorgram-notice gd-colorgram-contrast' : 'gd-colorgram-notice'}
        role={props.notice.erreur ? 'alert' : 'note'}>{t(props.notice.texte)}</p>}
    </footer>
  </section>;
}
