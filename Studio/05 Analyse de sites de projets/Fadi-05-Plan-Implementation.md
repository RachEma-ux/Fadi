# Studio 05 — Analyse de sites de projets: implementation plan

**Faithful reproduction of the approved interface**

**Version:** 1.0 — 8 December 2026, Europe/Zurich.  
**Requested destination:** `Studio/05 Analyse de sites de projets/`.  
**Scope:** the complete approved Studio 05 interface, including the new interactive **00 Globe-Map** tab and all six existing tabs.  
**Status:** implementation specification and delivery plan. The approved mockup is the visual and interaction baseline; the production module and its analytical methods still require implementation and acceptance.  
**Repository inspected:** `RachEma-ux/Fadi`, `main@8903e1296a538d17cfeadc2229ecba6b8803696d`.  
**Companion:** [Fadi-05-Reference-Manifest.json](Fadi-05-Reference-Manifest.json), containing the frozen reference identity, tokens, navigation, catalogues of UI elements, and asset fingerprints.

### Reading guide

| Topic | Section |
| --- | --- |
| Scope and binding fidelity rules | [1. Delivery objective](#1-delivery-objective-and-fidelity-rule) |
| Exact colours, type, dimensions and responsive rules | [4. Design system](#4-exact-design-system) |
| All seven screens and actions | [5. Screen specification](#5-screen-by-screen-implementation-specification) |
| Sixteen analyses and shared representation capacity | [6. Coverage](#6-analytical-and-representation-coverage) |
| Current-code reuse, contracts, data and persistence | [7. Architecture](#7-production-architecture-and-code-integration), [8. Contracts](#8-domain-model-api-and-lifecycle), [9. Data](#9-data-migration-and-catalogue-delivery), [10. Persistence](#10-persistence-import-export-and-recovery) |
| Sequenced work and exit gates | [12. Delivery lots](#12-delivery-lots-dependencies-and-exit-gates) |
| Visual and functional acceptance | [13. Acceptance plan](#13-acceptance-and-test-plan) |
| Complete inventories and capture states | [Appendix A](#appendix-a--frozen-navigation-and-analysis-bindings), [B](#appendix-b--modes-and-views), [C](#appendix-c--traceability-of-all-34-ui-boards), [D](#appendix-d--all-36-gde-families-and-qualification), [E](#appendix-e--minimum-golden-state-capture-set) |

## 1. Delivery objective and fidelity rule

Implement Studio 05 as an autonomous Fadi workspace that reproduces the approved mockup's conception, information hierarchy, design, colour system, typography, spacing, visual assets, responsive behaviour and interactions. Fidelity applies to the whole module: opening the globe, framing a study, selecting data, exploring the sixteen analysis families, comparing scenarios, composing representations and delivering a report.

The approved file is **Fadi-05-Analyse-de-sites-Maquette-interactive.html**, version 1, 14,622,784 bytes, SHA-256:

```text
d958710fc9c2dd3197726e19ea38be4f4dcba026cc507aed3248e8072cd8e9d8
```

[Open the approved reference][R1]. Its embedded assets and styles are the reference for this plan. The live [ArchiMap Data section][R2] supplies the external provenance of the globe concept; a future change to that website does not silently change the approved Fadi design.

### 1.1 Mandatory invariants

| ID | Requirement |
| --- | --- |
| FID-01 | Preserve the seven tabs in this exact order: **00 Globe-Map, 01 Cadrer, 02 Données, 03 Analyser, 04 Comparer, 05 Présenter, 06 Livrer**. |
| FID-02 | Preserve the existing six tab identifiers and numbers; Globe-Map is added before Cadrer. A new study opens Globe-Map, and a returning study restores its saved valid tab. |
| FID-03 | Reproduce the approved dark interface, orange accent, grayscale globe, nearly square cards, thin borders, restrained density and original visual hierarchy. |
| FID-04 | Reproduce the functional globe. Rotation, zoom, selection, search, categories and source inspection must operate; the globe cannot be delivered as a screenshot. |
| FID-05 | Preserve the complete inventories: 16 analysis families, 10 modes, 9 views, 34 UI boards, 6 source-role cards and the 36-family GDE reference. |
| FID-06 | Preserve the meanings of controls and data. A reference catalogue, imported data, a prepared definition, a computed result and a published result are distinct objects. |
| FID-07 | Keep styles and camera changes separate from scientific results. Changing colours, the camera or exploded-view spacing causes zero new analytical jobs. |
| FID-08 | Preserve the existing Fadi navigation and 21-step Parcours workflow. Studio 05 is an autonomous module, not a fifth Planche domain or an obligatory Parcours step. |
| FID-09 | Keep reference data in the dedicated database and expose it through APIs. The standalone HTML's embedded catalogue is an acceptance fixture, not a production fallback. |
| FID-10 | An intentional visual or behavioural deviation requires a recorded reason, before/after evidence and explicit design acceptance. Refactoring alone is not a reason to redesign. |

The December 2026 concept documents described six tabs. This plan applies the owner's subsequently approved **seven-tab** interface to that navigation specification. The sixteen ASP delivery lots, the sixteen analytical families and the existing GDE requirements retain their identities. [R1], [R3], [R4], [R5], [R6]

### 1.2 Three separately verifiable outcomes

1. **Interface parity:** the approved screens, content structure, controls and local interactions are reproduced using deterministic fixtures.
2. **Connected product:** persistence, GeoData references, source qualification, permissions, jobs and delivery use Fadi services.
3. **Analytical qualification:** each advertised method has its own numerical, provenance and use-suitability evidence.

All three outcomes are required for their respective production capabilities. Approval of the mockup establishes the design baseline; it does not establish the numerical accuracy of future calculations.

## 2. Observed baseline and implementation boundary

### 2.1 What the approved mockup actually does

The HTML contains five embedded font faces, 45 visual assets, five JSON blocks and five executable JavaScript blocks. It implements seven-tab navigation, a real interactive globe, configuration import/export, local state restoration, source selection, parameter editing, scenario weighting, semantic colour editing and locks, story editing, report composition and local delivery manifests. Exact inventories and fingerprints are in the companion manifest. [R1]

The analysis, mode and view illustrations are reference images. Selecting a view does not transform a project model; preparing an analysis does not run its scientific method. The guide offers predefined actions; it is not an implemented AI analysis service. The report and transfer controls currently produce local artefacts rather than remote publication. These distinctions must remain visible while real services are connected.

The current palette undo/redo stacks survive tab changes within the session but are not saved or included in exported configuration. The current selected palette, locks, saved palettes and story are saved. Production persistence must explicitly specify this difference and provide durable representation revisions; it must not claim to have inherited a durable undo history from the HTML.

### 2.2 What the current repository provides

The inspected executable Studio navigation provides Sandbox plus the four Planche domains `dessin`, `bim`, `visualisation` and `documentation`. It does not yet provide the autonomous Studio 05 route or the Globe-Map workspace. Shared calculation and 3D services already exist on the inspected commit, as do GeoData contracts, a shared project-site service, terrain functions, solar functions, composition/Colorgram mechanisms and a presentation player. Their existence is an integration starting point, not proof that Studio 05 already works. [R7], [R8], [R9], [R10], [R11], [R12], [R16]

Implementation must reuse these foundations through public contracts and host injection. Existing module boundaries prohibit direct Studio imports of private GeoData or Sandbox UI. The shared calculation and 3D layers must also remain independent of each other; orchestration belongs to the host. [R7], [R17]

### 2.3 Scope of the present document

This plan specifies the work, dependencies, evidence and acceptance criteria. Its publication does not alter application code, import a live catalogue, migrate a database, run a project analysis, change production or mark an existing Studio programme obligation as completed.

## 3. Information architecture and user journeys

### 3.1 Stable common frame

Preserve the approved FADI/Studio identity, study title, action row, main tabs, study/scenario context bar, saved-state indicator, help/catalogue access and footer actions. All approved module controls must remain available when the workspace is hosted inside the native Fadi shell. Compare the module content at the same effective width; the outer application navigation is a separate, already existing responsibility.

The title, selected scenario, active tab, source state and save state remain coherent across screens. Main tabs use one ordered registry for rendering, keyboard traversal, URL handling, restoration and tests. No individual screen may maintain a divergent copy of the navigation order.

### 3.2 Principal journeys to deliver

| Journey | Sequence and expected continuity |
| --- | --- |
| Explore a territory | Open Globe-Map → rotate or search → select country/local notice → inspect provenance → `Reprendre dans Cadrer`. Territory intent is carried forward without inventing a parcel or importing data. |
| Start a site study | Open 05 directly or from a qualified GeoData/site reference → Cadrer → define question and perimeter roles → save a study independently of a building project. |
| Prepare inputs | Données → choose source versions → inspect coverage, suitability and rights → see analyses that are available or blocked, with reasons. |
| Run an analysis | Analyser → choose one of 16 families → set method-specific parameters → validate inputs → run through the shared calculation service → inspect result and origin. |
| Revise a scenario | Change a definition or obstacle revision → affected results become stale → rerun → retain previous revision and comparisons. |
| Compare alternatives | Comparer → choose A/B/C or actual scenario revisions → align bases → set criteria/weights and hard constraints → inspect values, missing data and sensitivity. |
| Compose an explanation | Présenter → choose mode and view → style with Colorgram → add a result-backed view to the story → reorder and annotate. |
| Deliver evidence | Livrer → select report sections → review provenance and limits → generate a versioned report → publish/hand off through an authorised recipient contract. |
| Continue later | Save → close → reopen on another authorised session → restore study, selections, representation and saved camera; show pending or conflicting changes honestly. |
| Use the module without pointer gestures | Navigate tabs, search territories, select sources, edit parameters, compose and export entirely by keyboard and accessible controls. |

All tabs remain directly accessible. The numbered sequence communicates the workflow without forcing a wizard or locking previous screens.

## 4. Exact design system

### 4.1 Colour tokens

These values are extracted from the approved HTML. They are required values, not approximate colour suggestions. Map them to a scoped Studio 05 theme using the existing token infrastructure. Do not globally recolour other Fadi modules. [R1]

| Source token | Role | Exact value |
| --- | --- | --- |
| `--bg` | Main background | `#0e0e0f` |
| `--bg2` | Secondary surface, rails and inspector | `#131315` |
| `--card` | Card/control surface | `#17171a` |
| `--tx` | Main text | `#eceae6` |
| `--mut` | Secondary text | `#8a8a86` |
| `--dim` | Decorative separators/dim details | `#555552` |
| `--acc` | Active state and primary accent | `#e8802e` |
| `--accx` | Text on orange primary action | `#140f0a` |
| `--accw` | Accent surface tint | `rgba(232,128,46,.09)` |
| `--line` | Standard border | `rgba(255,255,255,.1)` |
| `--line2` | Strong border | `rgba(255,255,255,.22)` |
| `--r` | Standard corner radius | `2px` |

Preserve control hover surface `#202023`, primary hover `#f18e3d`, field border `#686865` and the dark amber notice border `#694324`. Orange identifies selection and action. A loading, restricted or partial state must also have text and/or an icon; colour alone must not carry its meaning.

### 4.2 Typography and hierarchy

Use **Inter** with the supplied 400, 600, 700 and 800 faces; use **Geist Mono 400** for numbering, technical labels, overlines and compact metadata. Preserve the font files through their manifest hashes. Font substitution is a visible change and must not be accepted as equivalent without comparison.

| Element | Approved desktop treatment |
| --- | --- |
| Body | 14 px, line-height 1.5, Inter |
| FADI wordmark | 29 px, weight 800, letter-spacing −1.7 px, orange |
| Main heading | 28 px, weight 700, heading line-height 1.22, letter-spacing −.03em |
| Secondary heading | 22 px; third-level heading 16 px |
| Main tab | 13 px; active weight 600; tab number 10 px Geist Mono |
| Context bar | 11 px; save label 10 px |
| Eyebrow | 10 px Geist Mono, uppercase, tracking .12em |
| Main explanatory text | Final cascade uses 13 px for page/panel/source/modal paragraphs |
| Analysis rail and inspector | Final cascade uses 12 px for navigation, parameter values and inspector copy |
| Globe title | `clamp(27px,3.2vw,40px)`, tracking −.045em |
| Globe metrics | 32 px figures and 9 px uppercase mono labels; figures 27 px on phone |

Copy the effective CSS cascade, including later accessibility overrides. At widths ≤540 px the final main-tab font is **12 px** and its minimum height **48 px**; the earlier 10 px/47 px rule is overridden. Reproducing only the first declaration would be a regression.

### 4.3 Layout, controls and surfaces

| Element | Required geometry and treatment |
| --- | --- |
| Header | 80 px high, horizontal padding 28 px, gap 34 px; study heading divider and truncation preserved. |
| Main navigation | Tabs minimum 56 px; 2 px orange active underline; horizontal overflow remains usable. |
| Context bar | Minimum 43 px; padding 11 px 28 px; saved-state indicator aligned to the end. |
| Wide screens | Maximum content width 1440 px; normal wide-page padding 32 px 36 px 40 px. |
| Analysis workspace | `218px minmax(0,1fr) 274px`; rail left, scene centre, inspector right. |
| Analysis body | Padding 27 px 24 px 24 px; preserve scene title, controls, figure, alternatives and metadata sequence. |
| Main buttons | Minimum 42 px, padding 10 px 16 px, 12 px weight 600, radius 2 px; phone primary targets minimum 44 px. |
| Compact/icon controls | Reproduce approved visual dimensions; extend hit areas when necessary without moving the visible chrome. |
| Fields | Dark background, 1 px `#686865` border, minimum 38 px, 2 px radius; visible labels and help. |
| Focus | 2 px orange outline, 4 px offset; never clipped by a scrolling panel. |
| Icons | Approved line icons, normally 17 × 17 px, stroke 1.5, round caps and joins; retain semantic identity. |
| Reference image stage | White image surface within the dark frame, `object-fit: contain`; preserve original composition and captions. |
| Report | White paper treatment inside the dark workspace; A4 print, 16 mm page margins, separate print stylesheet. |

Screen-specific desktop grids are also part of the baseline: Cadrer `minmax(0,1.65fr) minmax(290px,1fr)` with a 24 px gap; four perimeter cards with a 10 px gap; Données three equal columns with a 16 px gap; Comparer three scenario columns with a 13 px gap and lower panels `1.3fr 1fr` with a 22 px gap; Présenter `262px minmax(0,1fr)` with a 22 px gap; Colorgram `340px minmax(0,1fr)` with a 26 px gap; story three columns with an 18 px gap; Livrer `290px minmax(0,1fr)` with a 24 px gap. Dialogs use `min(960px, calc(100vw - 36px))`, maximum height 88 vh, and the approved dark backdrop `rgba(0,0,0,.75)` with 3 px blur.

Spacing must follow the actual component geometry in the reference, not a new global spacing scale applied mechanically. Preserve the specific 8/9/10/12/14/16/18/20/22/24/28/32/36 px choices where they affect composition.

### 4.4 Responsive behaviour

| Breakpoint | Required shared-interface behaviour |
| --- | --- |
| ≥1600 px | Analysis columns become 238 px / fluid / 300 px; centre horizontal padding 36 px; scene minimum height 430 px and image maximum 590 px. |
| ≤1180 px | Analysis uses 190 px rail + content; inspector moves below the centre in two columns; rail spans both rows. Source cards use two columns. |
| ≤820 px | Header 70 px; tab numbers disappear; rails and inspector are collapsed; named mobile controls expose them. Inspector opens as an inline bordered panel. Context wraps, scene caption stacks, major two-column sections become one. |
| ≤540 px | Header 72 px; horizontal tab scrolling; final 12 px/48 px tab style; one-column source cards, scenarios, story and report; presentation choices become a two-column button grid. Preserve final larger-copy overrides. |
| Reduced motion | Remove nonessential transitions, animation and smooth scrolling. No globe autorotation. |
| Print | Hide application chrome, print the report in black on white, retain provenance and prevent avoidable chapter/figure breaks. |

Globe-Map has its own validated layout thresholds and must not inherit the analysis grid accidentally:

| Effective module width | Globe/source columns | Globe height | Source panel |
| --- | --- | ---: | --- |
| ≥1500 px | `minmax(0,1.42fr) minmax(350px,1fr)` | 600 px | Maximum 600 px, internal scrolling |
| 1101–1499 px | Same | 560 px | Maximum 560 px, padding 22 px |
| 821–1100 px | `minmax(0,1.15fr) minmax(330px,1fr)` | 520 px | Maximum 520 px, padding 18 px |
| 521–820 px | Globe above full-width sources | 440 px | Natural height, padding 20 px |
| ≤520 px | Stacked layout | 365 px | Natural height, padding 16 px; touch guidance |

Globe page padding is 34 px 36 px 32 px normally, 28 px 24 px at ≤1100 px, and 25 px 16 px at ≤520 px. Preserve all three metric columns without clipping their labels.

### 4.5 Semantic colours and scientific representations

The default editable presentation palette is: **bâti `#c8c0b4`, végétation `#a1b59a`, eau `#b5d3d6`, voirie `#e5e2db`**. Preserve the four roles, colour inputs, locks, reset, saved palettes, preview and legend.

Keep this semantic palette separate from numerical colour scales. A scientific scale retains its unit, range, classification version, missing-data representation and provenance. Changing a presentation colour cannot change a classification value, a threshold, an obstacle or a computed metric. An analytical reclassification is a definition change and is handled explicitly.

### 4.6 Visual assets and attribution

The companion manifest lists all 45 embedded images with format, dimensions, size and SHA-256, plus all five fonts. Use it to prevent accidental substitutions, crop changes, lossy re-exports or missing images during extraction. Store approved visual references as versioned artefacts with attribution and reuse conditions. Use local packaged UI fonts where permitted; business/reference imagery and datasets follow the existing asset/database delivery chain.

Keep the original reference images in the design-review and demonstration fixtures. As real study views become available, populate the same scene frames with result-backed renderings and correct captions. Do not pass off an ArchiMap image as a calculated view of the user's site. If an asset cannot be used in production, record the exact replacement and obtain design acceptance before changing the baseline.

## 5. Screen-by-screen implementation specification

### 5.1 00 Globe-Map

Preserve the screen order: **DATA / GLOBE-MAP** → **Data from around the world** → introduction and ArchiMap reference → three metrics → globe and source panel → attribution/catalogue export/status feedback. Categories remain **Buildings / Geography / Environment** in the approved French interface.

The metrics **+195 / +2.5B / +535** are explicitly attributed to the selected ArchiMap reference snapshot of 8 December 2026. They are not Fadi-connected-data totals. The snapshot contains 362 territorial notices, 45 national and 317 local; 17 common providers; 329 deduplicated runtime markers; and 239 display geometries. These are different counting units. Category membership has 2 Buildings, 10 Geography and 7 Environment common entries, with overlaps between categories. [R1], [R2]

**Rendering:** Canvas background `#0e0e0f`; ocean shades `#1d1d20`, `#171719`, `#101012`; land `#303034`; borders `#4b4b50` at .45 px; selected land `#62472f`, outline `#e8802e` at 1.4 px; markers `#d7d6d2`, active `#efa15c`; labels `#aaa9a5`, active `#f3e7dc`. Preserve the orthographic globe, subtle graticule, label collision handling and sphere-edge clipping. Draw the selected country after shading so a small country remains visible.

| Control or gesture | Observable contract |
| --- | --- |
| Mouse drag / one-finger drag | Rotate continuously; a completed drag does not trigger a click selection. |
| Wheel / two-finger pinch | Zoom within .72–5; pinch does not select a country or scroll the whole page accidentally. |
| Zoom buttons | Multiply/divide zoom by 1.2. |
| Keyboard on globe | Arrows rotate, Shift increases the step, `+`/`−` zoom, Home/0 restores camera, Enter/Space selects at the centre. |
| Recenter | Restore longitude −55°, latitude 22°, zoom 1 while retaining the selected country/source and its detail panel. |
| Hover / selection | Show bounded tooltip and highlight. Country selection opens Buildings and zooms to 1.8; local marker selection chooses the correct notice and zooms to 2.2. |
| Search | Accent-insensitive country/city search, French/English country names and codes, prefix priority, maximum 24 results; visible empty/no-match states. |
| Search keyboard | Down enters results; Enter chooses first; arrows traverse; Escape closes and restores focus; outside click closes. |
| Categories | Switch among the three categories while retaining camera and country; returning to Buildings restores country detail. |
| National/local selector | Select the intended notice without losing keyboard focus or mixing previous-country details. |
| Bâtiments / Parcelles / Voirie | Render the correct attribute declarations, producers, years and source details. |
| Source accordion | Show title, declared licence, attribution and source link; missing links are explicit. |
| `Toutes les sources` | Clear country/source selection, show common providers and focus search; retain the camera. |
| `Reprendre dans Cadrer` | Copy country or `city · country` into the territory intent, save it, activate Cadrer and announce the action. No automatic data import or legal parcel creation. |
| Catalogue export | Export the selected full catalogue version and its provenance separately from study configuration. |

Building declarations include use, floors, construction year, height, footprint, units, floor-area ratio and building-coverage ratio. Parcel declarations include identifier, area, land category, zoning, value and transactions. Roads distinguish surveyed surfaces, width attributes and absent specific data. Preserve **Référencé**, **Dérivé** and **Non déclaré**. A source-declared `O` is not independent verification. An absent value is not zero. A country with no national notice keeps an explicit common-source view; never invent Morocco-specific coverage from the catalogue.

### 5.2 01 Cadrer

Preserve **Une étude, un contexte clair.**, the study form, scenario selection, four perimeter cards, reference visual, contextual guidance and actions. Fields cover study name, question, territory, phase and perimeter intent. Save and configuration import must update the same study state used elsewhere.

The four perimeter roles are **Parcelle juridique**, **Zone d’étude**, **Contexte** and **Zone de comparaison**. In production, each has a stable identity, geometry/reference, revision, coordinate frame and provenance. A catalogue country or a manually typed territory is an intent, not an official cadastral parcel. Support multiple polygons and holes when the study needs them; do not force them into a single-ring shared-site field.

`Enregistrer le cadrage` persists a definition revision. The next-data action opens Données. Invalid required input is explained beside the field without destroying the entered form. Import validates first, previews a conflict if it replaces existing work, then applies atomically.

Preserve the actual form arrangement: the context image and perimeter cards are on the left; **Cadrage de l’étude** is on the right. `Nom de l’étude` is required and limited to 150 characters; question to 1500; territory to 150. Phase choices are **Opportunité, Faisabilité, Conception, Évaluation** and scenario choices A/B/C. The approved context image is `building-use-map.webp`; its title is **Contexte et usages du site**. The five form fields save together, while inspector controls elsewhere can save immediately.

### 5.3 02 Données

Preserve **Savoir sur quoi repose l’étude.**, search, selected count, source-card grid, retained-source checkboxes and source-details affordances. Preserve the six roles: **GeoData — références territoriales; Terrain — relief et levé; BIM — modèle du projet et contexte; Climat — périodes et stations de référence; Mobilité — réseau et franchissements; Règlements — textes applicables**.

Each real source shows producer, dataset/version, observation/publication date, coverage, resolution, units, CRS/vertical datum where relevant, transformation history, fitness for the chosen question, usage rights and access status. Technical availability, suitability and permission remain separate. Keep official HCP references as the priority for applicable Moroccan statistical data under the existing GeoData policy. [R3], [R4]

Selecting a source creates a versioned reference, not a copied invisible dataset. Show the difference between source not connected, linked but unqualified, qualified and ready, restricted, stale and failed. Preserve selected sources during filtering. Empty database results remain empty with a useful next action; no embedded catalogue is substituted.

Preserve the lower qualification table with **Origine et version**, **Aptitude à l’usage**, **Droits par opération** and **État de la référence**, plus the title action **Voir les échanges**. The design fixture initially selects the first three role cards and displays `N / 6 retenues`; production counts actual retained references while preserving the same visual hierarchy.

### 5.4 03 Analyser

Preserve the three-part workspace, grouped family rail/search, active-family title, explanatory text, mode/view controls, central stage, alternate references, metadata below the scene and parameter inspector. At smaller widths, preserve the named controls that open the family chooser and inspector.

All sixteen family entries remain visible with their exact short labels, order and grouping. Each family supplies its question, required inputs, method, parameters, availability, outputs and limits. The default reference state is **09 Trajectoires solaires**, mode **Environnemental**, view **Perspective**, using the approved solar illustration. A fresh module still opens Globe-Map first; this is the retained analysis selection when the user enters Analyser.

The approved inspector exposes date/time/period controls for families 09/10, mobility/duration controls for family 07, and the other families’ specific readonly input expectations. Production methods may add validated resolution and obstacle controls within the same visual structure where required. Preserve the distinction between **préparer** a definition and **calculer** a result. The current reference/running/partial/stale/restricted/error presentations become views of real orthogonal statuses, not a freely editable scientific status selector in production.

Every computed value offers its origin: input versions, method/version, parameters, units, coordinate frames, run and result revision. A source or method gap explains what is missing. It never produces a plausible-looking numeric result as a fallback.

Capture the actual selection overrides in parity tests: choosing family **03** opens **Plan 2D** although its catalogue declares Coupe; **09** opens **Perspective** although its catalogue declares Axonométrie; **11** initially uses `wind-analysis.webp` before its catalogue illustration. Analyser's mode/view choice and selected reference image are separate state: selectors do not recompute a static picture. The real renderer later consumes those choices explicitly.

Families 09/10 show date, civil time and **Instant choisi / Journée type / Période annuelle**, initially 2026-06-21, 12:00 and Instant choisi. Family 07 offers **Marche / Vélo / Transports publics** and **5 / 10 / 15 / 20 / 30 minutes**, initially Marche and 15. Other families retain their three specific readonly input/expectation pairs. Do not expose stored `resolution` or `obstacles` as if editable controls already existed in every reference screen.

### 5.5 04 Comparer

Preserve **Trois variantes. Les mêmes questions.**, A/B/C scenario cards, reference comparison composition, criteria sliders, totals, hard-constraint control and explanatory panels. Default weights are **exposition 35, accessibilité 30, paysage 20, terrassement 15**; hard constraints are enabled.

Bind each scenario to a specific definition and result set. Show the common basis and deliberate differences: geometry, period, method, resolution, data version and coverage. Do not silently normalise incomparable inputs. Keep original values alongside any documented normalisation.

Define the weight-total rule explicitly; preserve visible feedback rather than silently modifying a different slider. Hard constraints cannot be compensated by a good weighted score. Missing criteria remain unavailable; the scoring method declares whether and how comparison can proceed. The sensitivity view must identify a ranking that changes under reasonable weight changes. Placeholder graphics remain labelled until qualified results exist.

The approved variant names are **A — Volume compact**, **B — Barre orientée**, **C — Programme mixte**. The weight controls are independent integers from 0 to 100; the displayed total is in points and relative weighting is announced, including the all-zero case. Preserve that rule rather than automatically forcing a 100-point total. The reference table is **Les preuves avant le classement** with Conformité/Exposition/Accessibilité rows. Its placeholders are À vérifier/À calculer/À qualifier. The stored hard-constraint display flag is not a working evaluator in the prototype; production must connect its visible action and retain all constraints in the method regardless of presentation visibility.

### 5.6 05 Présenter

Preserve **Donner une lecture au projet.** and the four sections **Modes**, **Vues**, **Colorgram**, **Récit**. The 10 modes and 9 views are listed in Appendix B and the manifest; do not merge or rename them during componentisation.

Mode and view describe the interpretation and camera/display composition of a result. Where a view requires an unavailable producer, show the exact limitation while retaining the catalogue entry. `Rayons X`, `Éclaté` and `Empilement` change presentation state; they cannot silently modify analytical geometry or measured altitudes.

Colour operations preserve the four semantic roles, locks, reset, undo/redo, saved palettes and preview. Locked roles stay unchanged during palette application. Undo and redo have explicit availability and no cross-study leakage. The prototype keeps at most 40 undo entries, 20 saved palettes and 24 story cards; preserve these visible boundaries for parity, and define any production change explicitly.

Story cards retain image/view, title, caption, mode and ordering. Add, edit, move and remove operations must be reproducible; each real card references a result and representation revision. Use the existing C2 presentation capability through a neutral adapter rather than importing its private Sandbox UI or creating a second player. Narrative progression and phenomenon time remain independent.

Preserve the empty-state invitation **Commencez par une vue.** and **Choisir une analyse**, disabled move controls at list ends, duplicate-add feedback and the caption dialog (required title, maximum 180 characters; caption maximum 1200). Do not invent rename/delete controls for saved personal palettes: the approved UI offers save and apply, with palette names up to 60 characters. The Colorgram preview is a real fictional SVG schematic, `viewBox="0 0 640 490"`, with its own legend; it does not recolour reference images.

### 5.7 06 Livrer

Preserve **Un dossier que l’on peut relire.**, the report-paper layout, section controls, export actions and delivery destinations. Preserve the four options **context**, **sources**, **story** and **limits**, configuration JSON export, HTML report and browser print/PDF flow.

The production report includes study question, perimeter roles, source versions/rights, methods and parameters, results and comparisons, figures, observations, uncertainties, exclusions, author/reviewer metadata and publication revision. A number in a paragraph, table and figure resolves to the same result. A scientific result must not become orphaned when a caption changes.

Prepare versioned handoffs to **06**, **Parcours**, **00/01** and **04** using their declared responsibilities. 05 remains the producer of site-analysis quantities; 06 owns their economic valuation; 00/01 owns its geometry changes; 04 may compose a wider dossier. Publication and transmission are explicit, permission-checked operations with a recipient and receipt. A local exported manifest must not be labelled as a successful remote delivery.

In the reference, **Portée de la démonstration** is a checked, non-editable option and import forces `report.limits=true`. Preserve mandatory limitations in fixtures and in production reports. The in-app paper is white with `#1a1a1a` text, 35 px 40 px padding, a 5 px orange top rule and minimum height 650 px. The standalone HTML export has a separate Arial/900 px style profile; it is not visually identical to the preview. Preserve and test both approved output profiles, sharing content and provenance. A future unification is a separate design change. PDF remains the browser print flow unless a separately validated direct exporter is added.

### 5.8 Shared secondary interactions

Reproduce the 34-board catalogue, search/filtering, routing to its destination, architecture/help/reference modals, image enlargement and configuration actions. Preserve Escape, focus containment/restoration, scroll behaviour, named close actions and status announcements. The 36-family GDE catalogue remains a capability reference with truthful states. The guided assistant retains its current deterministic shortcuts until a separately specified assistant capability exists.

| Shared action | Approved destination or behaviour |
| --- | --- |
| FADI brand | Open Analyser with family 09; this differs deliberately from the fresh-session Globe-Map default. |
| Click study title | Open Cadrer. |
| Help `?` | Open usage explanation and guided sequence. |
| `Exporter JSON` | Export current configuration. |
| `Cahier UI · 34` | Open searchable board catalogue. |
| Saved-state action | Explain storage and offer export/import/reset. Reset requires its existing confirmation and export opportunity. |
| `3D + Compute · GDE partagé` | Explain shared service responsibilities. |
| `Illustrations & sources` | Open reference and attribution catalogue. |
| Image enlargement | Offer **Image entière** and **Taille native**, using actual image width and a scrollable viewport capped at 65 vh. |
| Toast | Polite live announcement, bottom centre, 3500 ms in the parity fixture. |

New remote publication/transmission controls are connected in L14; the existing local manifest action must not silently send anything when replaying the mockup journey.

## 6. Analytical and representation coverage

### 6.1 Sixteen families: required production contracts

| ID / approved rail label | Minimum inputs and method boundary | Required output and acceptance focus | Primary lot |
| --- | --- | --- | --- |
| 01 Sources et qualité | Perimeters, exact source versions, coverage, dates, usage decisions | Provenance/sufficiency report; missing, stale and restricted inputs distinguished | L02–L03 |
| 02 Parcelles et repères | Declared parcel, study zones, CRS, control points and transformations | Qualified geometries and explicit frame conversions; holes/multipolygons preserved | L02/L04 |
| 03 Terrain et coupes | Numeric terrain/levelling source, vertical datum and sampling rule | Elevations, slope and measured profiles; NoData preserved | L04 |
| 04 Morphologie bâtie | Building footprints, heights and classification revisions | Built/open structure with known coverage; absence of data never interpreted as open space | L04–L05 |
| 05 Usages et paysage | Land/building use, vegetation, observations and dated categories | Qualified distributions and landscape context; unknown categories visible | L04/L06 |
| 06 Ratios spatiaux | Valid geometries and a versioned ratio definition | Numerator, denominator, unit, coverage and overlap treatment; no division by missing/zero area | L05 |
| 07 Mobilité et accès | Dated traversable network, modes, access points and impedances | Direct/network distance or travel time, explicitly identified; qualified isochrones only | L08 |
| 08 Équipements et services | Dated facilities, categories, opening/service scope and accessibility | Documented offer and relationships to site; distance does not imply service capacity | L08 |
| 09 Trajectoires solaires | Location, date, civil time/time zone, north and method version | Astronomical altitude/azimuth and trajectories with conventions | L07 |
| 10 Ombres et exposition | Solar trajectory, obstacle/receptor revisions and temporal sampling | Geometric masks, shadows and potential exposure duration; energy excluded unless its own method is supplied | L07 |
| 11 Champs environnementaux | Qualified fields, period, resolution, uncertainty and method | Fit-for-purpose values/representations under E0–E3 policy; gaps retained | L09 |
| 12 Eau et risques | Hydrology/terrain/risk sources, applicable date and spatial scope | Source-backed indicators and limitations; risk overlay is not a hydrological simulation | L10 |
| 13 Règles et contraintes | Applicable documents, clauses, jurisdiction and geometry | Traceable constraints and checks; assumptions separated from legal conclusions | L10 |
| 14 Implantation et Harmonie | Programme, scenario, context, constraints and declared criteria | Reasoned alternatives and trade-offs tied to evidence; no implied compliance | L11–L12 |
| 15 Scénarios et comparaison | Comparable result sets, normalisation, weights and missing-data policy | Differences, hard-constraint outcomes and sensitivity; reproducible scoring where justified | L12 |
| 16 Synthèse et rapport | Reviewed results, figures, observations, limits and usage rights | Versioned report, manifest and consistent references across all outputs | L14 |

Full display titles, icons, default mode/view and image mappings are frozen in the manifest. The rows above define implementation responsibilities and do not assert that all methods currently exist. [R1], [R4]

### 6.2 GDE, 3D and method reuse

GDE is a shared capacity across the 3D and calculation services. Preserve the 36 documented families and their current evidence distinctions. The existing contour renderer is not proof of 36 implemented thematic diagrams. Each family needs a registry entry for producer, data prerequisites, 2D/3D support, export support, availability and acceptance evidence. The audit row numbers in Appendix D are reading references, not canonical product IDs. [R5]

Reuse the neutral solar functions in the existing Planche implementation through an adapter, keeping object-writing commands inside their original module. Separate astronomical trajectory, geometric occultation, potential duration and energetic radiation. Civil time, timezone, north, vertical reference, obstacle revision and sampling interval belong to the reproducible definition.

For environmental fields retain the existing evidence policy: E0 illustrative without numerical values, numeric legend or animation; E1 indicative with allowed values/legend; E2/E3 may allow animation when the data supports it. Evidence level is derived from evidence, not chosen as a cosmetic option. Scale suitability, spatial/temporal coverage and uncertainty remain independent dimensions. [R4], [R6]

## 7. Production architecture and code integration

### 7.1 Responsibility graph

```mermaid
flowchart TD
  G["GeoData: qualified sources"] --> D["05: study definition"]
  S["Shared site service"] --> D
  D --> C["Shared calculation service"]
  C --> R["Versioned analytical result"]
  R --> V["GDE and presentation adapter"]
  P["Camera, palette and story"] --> V
  V --> L["05: report and publication"]
  R --> L
  L --> H["Authorised recipients"]
```

A presentation edit flows to the representation adapter; it does not feed back into the calculation definition. GeoData remains responsible for source acquisition and qualification. Studio owns the study, its result revisions and its representations. Parcours receives selected published evidence without rerunning Studio calculations.

### 7.2 Concrete integration map

The existing paths below must be rechecked on the implementation branch. Proposed names are explicitly marked; they are not files claimed to exist today.

| Concern | Existing boundary to reuse | Required extension |
| --- | --- | --- |
| Studio entry | `apps/web/src/modules/studio/console/cartes.ts`, Studio shell and route parser | Add an autonomous 05 card and lazy workspace route; preserve the four Planche domains and their behaviour. |
| New UI | Studio module boundary | Proposed `apps/web/src/modules/studio/analyse-sites/`: shell, seven screen components, common panels, hooks and API adapter. |
| Contracts | `packages/domain-model`, `packages/geodata-model`, `packages/atelier-model` according to ownership | Versioned site/study/result/representation contracts and validators; no geometry in React components. |
| Sites | `packages/domain-model/src/site-projet.ts`, `apps/web/src/lib/sites/client.ts`, `apps/api/src/routes/sites.ts` | Reuse site identity, revisions and references; add an explicit Study 05 link where needed. Do not duplicate the site registry. |
| GeoData | `packages/geodata-model/src/reference-site.ts`, existing API/source services | Compatible `/2` spatial reference and catalogue endpoints; keep `/1` intact. |
| Source registry | `apps/api/src/lib/geodata/registre-sources.ts`, `apps/api/src/routes/geodata/registre-sources.ts`, `packages/geodata-model/src/registre/registre-sources.ts` | Reconcile the external reference with the canonical registry and add versioned geographic/category relations and API projections; no competing provider registry. |
| Globe display | Shared visual-service boundary | Port the validated orthographic Canvas behaviour as a narrow display adapter; host supplies data and callbacks. No new global scene or calculation infrastructure. |
| Calculation | `apps/web/src/lib/calcul/` | Use scheduler, worker protocol, cancellation and transfer mechanisms; add method adapters and persistent result identity. |
| 3D | `apps/web/src/lib/moteur-3d/` | Use public reader/navigation/resources/camera contracts through host injection. |
| GeoData cartography | Private `modules/geodata/carte` and its MapLibre renderer | Extract a neutral adapter only if necessary. Do not directly import the private module; current API has no globe projection mode. |
| Presentation | C2 player currently in `modules/sandbox/planche/lecteur-presentation.tsx` | Separate reusable player contract/core from Sandbox icons/messages before consumption in 05. |
| Persistence/API | Existing Studio/API repository and revision conventions | Proposed study, result, representation and publication endpoints/tables within the same modular application and database. |
| Translations | `apps/web/src/lib/i18n/en.json` and relevant existing catalogues | French UI source labels plus complete English translations; identifiers are language-independent. |

The proposed UI decomposition is `AnalyseSitesWorkspace`, `StudyHeader`, `StudyTabs`, `StudyContextBar`, `GlobeMapScreen`, `CadrerScreen`, `DonneesScreen`, `AnalyserScreen`, `ComparerScreen`, `PresenterScreen`, `LivrerScreen`, `AnalysisRail`, `ParameterInspector`, `SourceDetails`, `SceneFrame`, `PaletteEditor`, `StoryEditor` and `ReportPreview`. Reuse existing primitives when their rendered output matches the baseline; avoid introducing a UI library whose default spacing or style changes the design.

### 7.3 Routing and state ownership

Extend the strict Studio route union/parser rather than accepting arbitrary unknown parameters. Use a dedicated autonomous analysis branch, proposed `/studio/analyse-sites/…`, following the repository's existing path conventions and workspace checks. Deep links identify study, tab and optional selected result/representation with validated IDs. The implementation lot must define exact route patterns and backward/forward behaviour before coding.

For reference, the existing standalone tool route is `/studio/console/outil?domaine=dessin&planche=2d`, while existing study variants use `/studio/projets/:projectId/etudes/:studyId/variantes/:variantId`. A compatible proposed saved-study address is `/studio/analyse-sites/etudes/:studyId?onglet=globe-map`. Its study has no fabricated project context. Add a new Console card type rather than widening `DomaineStudio`; update the existing five-card test to account for six cards 00–05 while still asserting exactly four legacy Planche domains. [R8], [R14]

Update the host’s project-dependent guards as part of that route change: the current `StudioShell` expects a `projectId` for recognised routes outside home/console/unknown and renders `FilProjet`/`BadgeRole` accordingly. The autonomous 05 branch must bypass those assumptions and open without any project-loading request. Test the absence of that request as well as the visible screen. [R19]

The server owns study revisions, source references, results and publications. The workspace store owns current navigation and optimistic edit intent. Each renderer owns only transient drawing/gesture resources. The host owns orchestration between services. There is one source of truth per datum; a source panel and globe selection must not diverge into two independent study states.

### 7.4 Shared infrastructure constraints

The calculation layer's existing fingerprint is a session-local, noncryptographic optimisation using revision identity/FNV-1a. Reuse it for its documented purpose. Persisted scientific identity requires canonical content hashes and versions, including geometry/data references, method, parameters, units, frames and transformations; do not reuse the session fingerprint as a durable proof. [R11]

Keep `lib/calcul` and `lib/moteur-3d` independent. The host passes results to a representation adapter. Maintain the existing boundary validator and require it to pass before merging a production implementation.

## 8. Domain model, API and lifecycle

### 8.1 Required versioned contracts

| Contract | Owner and use |
| --- | --- |
| `geodata.reference-site/1` | Existing point/reference format; supported unchanged. |
| `geodata.reference-site/2` | Proposed GeoData reference for typed multiperimeters, polygon/multipolygon references, frames, versions, qualification and exclusions. |
| `fadi.site-context/1` | Stable neutral site/parcel/context DTO; preserves declared versus measured values and coordinate transformations. |
| `fadi.private-transfer/1` | Authenticated use/transfer request; a payload or hash alone does not confer rights. |
| `studio.study-definition/1` | Study question, scenarios, perimeter/source references, method, parameters and assumptions. |
| `studio.analysis-result/1` | Immutable result revision, numeric/geometry outputs, units, provenance, quality, coverage and limitations. |
| `studio.representation/1` | Result references, camera, style, legends, annotations, view composition and narrative state. |
| `studio.parcours-handoff/1` | Publication revision, recipient/use, evidence, artefact manifest, permission references and receipt. |
| `studio.globe-catalogue-reference/1` | Proposed reference to a catalogue ID/version, display geometry version, snapshot date and attribution. |

All names except the existing `/1` reference are target contracts to align with current package conventions during ASP-L02. Validation must be shared across client/server where appropriate. The API is the authority for access, revisions and accepted writes. [R4], [R6]

### 8.2 Definition, result and representation

**Definition:** identity, workspace, owner/ACL, question, perimeter roles, source revisions, scenario, method/version, parameters, units, frames and assumptions. Changing a calculation dependency creates a new revision and marks affected results stale.

**Result:** definition revision, input hash, method/version, execution ID/attempt, completion status, values/geometries/units, coverage, uncertainty, provenance and limitations. A late result is engaged only if the expected revision, input hash and active attempt still match.

**Representation:** result references, mode/view, camera, palette and role locks, legends, annotation, layer order/visibility and narrative sequence. Changing it never rewrites the underlying result or physical geometry.

**Publication:** immutable references to reviewed definitions/results/representations and generated artefacts, access decisions and delivery metadata. Editing after publication starts a new working revision; it does not mutate an issued report.

### 8.3 Orthogonal statuses

| Dimension | Examples that must remain distinct |
| --- | --- |
| Input sufficiency | Draft, ready, insufficient inputs |
| Execution | Not started, queued, running, completed, failed, cancelled |
| Coverage | Complete for the declared scope, partial |
| Currency | Current for retained inputs, stale |
| Review | Not reviewed, under review, accepted, rejected |
| Publication | Unpublished, published, withdrawn, superseded |
| Availability | Accessible, restricted, inaccessible, source unavailable |
| Synchronisation | Saved, unsaved, saving, retry required, conflict |

A partial result may also be stale. An unavailable source is not automatically scientifically false. A successful job is not automatically reviewed or published. Present concise user-facing labels while keeping these dimensions in the model.

### 8.4 API behaviours to implement

Use existing Fadi authentication, workspace scoping, revision checks and error envelopes. Specify operations for create/read/update/archive study; list/qualify source references; read a catalogue version; submit/cancel/query an analysis; read result provenance; save representation; create report/publication; and prepare/confirm a handoff. Exact endpoint names are set in ASP-L02 against existing conventions.

Every update carries an expected revision. Conflicts return the existing conflict semantics, preserve the user's unsaved edits and offer a deliberate reconciliation. Duplicate submissions use an idempotency key. Pagination/search must not alter source identity. Every result response includes its definition revision and current/stale relation. Error replies identify a useful action without exposing internal implementation details in the normal UI.

## 9. Data migration and catalogue delivery

### 9.1 From standalone fixture to database-backed product

The reference HTML is self-contained for design review. Production follows the repository's mandatory **UI ↔ dedicated database** rule. Store the original approved catalogue artefact and its hash through the qualified import/archive chain; normalise providers, territorial notices, declarations, source links, licence statements, geometry/marker references, categories and metrics into versioned records. Serve them through the API. Do not ship the 14.6 MB document as the app, inject its business JSON into the compiled bundle, embed the live external site, or fetch provider scripts to execute in the client. [R7]

The database import must be reproducible and idempotent for a version. Keep raw source files in the existing archive mechanism (`geodata_fichiers` where applicable), preserving provenance. The production client can cache API responses only under the established access/version policy; an empty or failed API must not fall back to bundled reference data.

Reuse the canonical source registry's existing archive, full validation, transactional loading, SHA-256 idempotence and withdrawn-record policy. `GET /geodata/api/registre-sources` already returns an explicit absent-register state, and source diagnostics evaluate admissibility without activating acquisition. Add the globe-specific projections/relationships after reconciling IDs; do not assume all ArchiMap fields are already present. Browsing or importing a reference notice must leave exploitation/connector activation unchanged. [R15], [R18]

The current loader maintains a **current projection**, not immutable catalogue history: an existing archive path can be updated and source/relationship rows are upserted. ASP-L03 must add version-addressable snapshots within the canonical archive/registry, with stable artefact references and explicit retention. Acceptance: import catalogue v2, reopen a study pinned to v1, resolve its original source metadata and display geometry, and reevaluate current access permissions. A successful current-register import alone does not satisfy this requirement. [R15]

### 9.2 Catalogue integrity

Keep stable country IDs independent of translated labels, and stable provider/notice IDs independent of display names. Preserve category overlap. Store dates, declared years, `derived` flags, missing attributes and source conditions without upgrading them to verified Fadi claims. The +535 count has its own distinct-provider rule; preserve its definition and snapshot, not merely the displayed number.

Validate country/source relationships, duplicate IDs, coordinates, links and display geometry version at import. Preserve unknown/missing values explicitly. An update creates a new catalogue version and a diff; it does not silently rewrite a study's retained references.

### 9.3 Geographic geometry

The approved globe uses generalised Natural Earth/world-atlas 2.0.2, 1:50m geography. It is display geography, not cadastral or analytical geometry. Keep dataset/dependency provenance and licence notices with the versioned artefact.

Preserve the validated shared-arc simplification pipeline and its safety checks. The repaired Honduras fixture is mandatory: a collapsed/reversed small polygon previously represented almost the whole sphere. Validate winding and spherical area for every ring/polygon, restore original arcs for degenerate/complement or excessive-distortion cases, and retain shared borders. Include Monaco, Saint-Martin, Sint Maarten, Australia/Ashmore-Cartier and Switzerland. Merge duplicate `036` country geometry rather than overwriting it; assign explicit stable IDs to nonstandard regions rather than collapsing missing IDs to `000`.

### 9.4 Source rights and private use

Use existing permission decisions separately for consultation, calculation, derived storage, sharing, download and export. Study ACLs and source licences answer different questions. Recheck current access before result retrieval, export and handoff, including cached/generated artefacts. Keep private study material scoped to the authorised workspace.

The catalogue's licence text is a declaration associated with that provider/version. It does not authorise every Fadi use automatically. Source-specific conditions remain attached; aggregate or derivative outputs do not automatically become shareable. These are implementation obligations of the existing Fadi model, not new global approval steps for writing this plan.

## 10. Persistence, import, export and recovery

### 10.1 State to retain

Persist study/form values, selected scenario, source references, parameters, prepared definitions, analytical results and their states, active family/mode/view, palette/locks/saved palettes, story order/content, report options and last valid navigation. Persist Globe-Map longitude, latitude, zoom, category, country, source notice and detail tab with its catalogue version.

The renderer must expose its current state synchronously. Capture it before unmount and page exit, including when a wheel-save debounce is pending. UI recentering retains country/source selection. Switching categories retains the camera. Returning to a tab must not recreate default state over a saved selection.

### 10.2 Compatibility with the approved prototype

Support import of the known `fadi05-prototype`, schema version 1, including files created before Globe-Map existed. Missing globe state receives defaults; invalid enum/ID/numeric values are rejected or normalised with a clear report. Validate longitude −180…180, latitude −85…85, zoom .72…5 and finite numbers; do not accept a source notice belonging to a different country.

Import the prototype's UI intent and reference selections as such. Its `prepared` entries, display state and reference pictures are not accepted scientific results. Resolve source identifiers to actual versioned catalogue records, or retain an explicit unresolved reference. Never fabricate a project geometry from a text territory.

Keep a clear export distinction: **study configuration**, **catalogue snapshot**, **analytical results**, **presentation package**, **report/publication** and **handoff manifest**. Include format/version/provenance. The current local key `fadi05-illustration-v1` is a prototype source for migration, not a new production database.

### 10.3 Save and failure semantics

Use existing remote persistence and approved local recovery capabilities. State visibly whether a change is saved remotely, retained only locally, pending or conflicted. Do not show the successful saved indicator solely because a localStorage write succeeded. Debounce representation preferences without losing final changes; critical definition/publication operations have explicit acknowledgements.

Recover from interrupted saves, quota failure, server rejection and stale revisions without discarding form input. Keep durable representation revisions separate from an optional per-session undo stack. Cache availability never removes current access checks.

### 10.4 Explicit prototype-to-production corrections

| Observed prototype limitation | Required production treatment; approved controls remain |
| --- | --- |
| Source selections use array indices | Map legacy indices to fixed role/reference identities during import; store stable source and revision IDs afterwards. |
| Story UIDs regenerate on import | Give production story entries stable identity; imported references retain provenance and order without replacing existing artefacts accidentally. |
| Undo/redo restores a whole palette, even for a subsequently locked role | Keep this in the historical parity fixture; target rule is that current locks protect colours during every edit, including undo/redo. Document this integrity correction and test its history behaviour. |
| Scientific changes invalidate only the active family's prepared flag | Invalidate actual dependent results using their input/method graph; retain previous results as historical/stale. |
| Date/time checks only validate string shape | Validate real calendar values, time zones, ambiguous/nonexistent civil times and the selected solar-time convention. |
| One simulated display-state selector | Use real independent job, coverage, currency and access states behind the same banners. |
| Local success can be mistaken for remote save | Keep local-only wording until server acknowledgement; preserve edits and retry information. |
| Preview and standalone report differ in style | Maintain two named baseline style profiles and test each; share report data, not an unsupported claim of pixel identity. |

These corrections are explicit requirements of the production specification. They do not authorise an unrecorded visual redesign or a change to the frozen reference file.

## 11. Accessibility, performance and operational quality

### 11.1 Accessibility while preserving the design

Use semantic tabs with selected state and roving focus, named buttons, visible labels, keyboard-operable accordions/dialogs, focus restoration and restrained live announcements. Preserve the skip link. Keyboard traversal wraps through all seven tabs; Home/End use the actual registry. Search and source controls provide the same catalogue access without dragging the globe.

Validate text contrast, non-text control visibility, 200% text zoom, 400% reflow, focus at panel boundaries, native-select behaviour, screen-reader announcements, reduced motion and touch target areas. Use larger invisible hit areas when that preserves the visual baseline. If contrast or reflow requires a visible change, document the precise exception and approve it; do not silently alter the palette or declare full conformance from an automated scan.

Canvas failure must leave searchable catalogue/source text and a useful rendering message. Loss of advanced rendering must leave readable results, legends and provenance. Test the globe's scoped keyboard/application role with actual assistive technology so it does not trap navigation outside the canvas.

### 11.2 Lifecycle and performance

Lazy-load the autonomous workspace and globe resources. Fetch catalogue/geometry once per version under cache policy. Avoid reparsing an entire catalogue or recreating all React controls during a pointer move. Coalesce drawing with requestAnimationFrame, cap display pixel ratio as the approved renderer does, observe resize, and avoid an idle animation loop.

On unmount cancel frames and wheel timers, release pointer capture, disconnect observers and remove listeners. A renderer exception must not disable the source/search panel. An old network or job reply must not overwrite a newer selection or revision.

Initial performance targets for measurement on named reference devices: meaningful cached Globe-Map controls within 2 seconds; globe interaction p95 frame time ≤33 ms on the reference desktop and ≤50 ms on the reference phone; no monotonic retained-memory/listener growth after 20 enter/leave cycles. These are proposed acceptance budgets, not measured results of this document. Align stricter existing Fadi budgets during ASP-L00 and record browser, viewport, DPR, device and network profile with evidence.

### 11.3 Useful observability

Record study/revision, source version, operation/result IDs, status transitions, cancellation, stale-result rejection, save conflicts and renderer lifecycle errors. Keep sensitive source contents out of logs. A diagnostic counter must demonstrate that palette/camera changes create zero new analytical jobs. Normal product screens use user-facing terms; internal contract names belong in diagnostics.

## 12. Delivery lots, dependencies and exit gates

Preserve **ASP-L00–ASP-L15** and **J0–J6** from the Studio 05 concept. Globe-Map is integrated into those lots rather than creating a competing programme. All lots below are planned; no completion is inferred from this document.

| Lot / gate | Work package and concrete deliverables | Depends on | Exit evidence |
| --- | --- | --- | --- |
| ASP-L00 / J0 | Freeze approved HTML/manifest; inventory current code, routes, UI boundaries, source/asset rights; capture deterministic golden states; record exact reuse/adapters and budgets. | Approved reference | Reference hash matches; all seven tabs, 34 boards and inventories mapped; current branch/CI state recorded. |
| ASP-L01 / J0 | Autonomous Console entry, strict routes, project-free host guards, lazy workspace, common frame, seven tabs, responsive layout and shared tokens; Globe-Map renderer/search/category UI with review fixtures. | L00 | Pixel/layout review and all seven-tab navigation pass; direct opening makes no project-loading request; native Studio/Parcours unchanged. |
| ASP-L02 / J0 | Site/source/study/result/representation/transfer contracts, `/1` compatibility, globe catalogue DTO/import schema and rights; public host adapters. | L00 | Contract/compatibility/permission tests; no private-module import or frame ambiguity. |
| ASP-L03 / J0 | Study/version persistence, expected-revision writes, prototype migration, catalogue import/API with version-addressable snapshots, camera/palette/story recovery and conflict UI. | L01–L02 | Save/close/reopen and JSON migration pass; v1 references still resolve after v2 import under current rights; empty database has no embedded fallback. |
| ASP-L04 / J1 | Terrain, context, perimeter roles, coordinates, measured profiles, built morphology/landscape inputs through existing GeoData/site services. | L02–L03 | Holes/multipolygons, vertical datum, NoData and reference-vs-measured area cases pass. |
| ASP-L05 / J1 | Versioned ratio definitions, overlap/union/coverage rules, numerical geometry checks and visible result provenance. | L04 | Synthetic truth cases, zero/missing denominator, gaps and overlap tests; numerical tolerances documented. |
| ASP-L06 / J2 | Shared GDE adapters/capability registry, modes/views, semantic Colorgram and immutable representation/result relationship. | L02–L03; results as available | Approved mode/view/palette UI; zero recalculation on style; exact result identity across views. |
| ASP-L07 / J2 | Neutral solar reuse and separate astronomical/shadow/duration/radiation method boundaries; temporal parameters and obstacles. | L04 + shared calculation contract | Reference positions/masks/timezone cases; scientific scope and accuracy evidence. |
| ASP-L08 / J3 | Mobility, network access, equipment/service studies with qualified data and method availability. | L04 | Direct/network/time distinction, network gaps, accessibility and provenance cases. |
| ASP-L09 / J3 | Environmental field adapters, E0–E3 rendering policy, resolution/scale/period qualification and missing-data rules. | L02/L04/L06 | Evidence-policy and out-of-coverage cases; no invented simulation. |
| ASP-L10 / J3 | Water/risk/regulatory source-backed analyses, clauses, date/scope and noncompensable constraints. | L02/L04 | Traceable clauses/scenarios and unavailable-method states; qualified output only. |
| ASP-L11 / J4 | Versioned links with 00/01/Sandbox and site scenarios; retain author ownership and physical/display-state separation. | L03–L04 | Explicit transfer, revision conflict, unchanged source model and coordinate checks. |
| ASP-L12 / J4 | Comparable scenario sets, weights/hard constraints, transparent normalisation, sensitivity and Harmonie explanations. | L05; relevant L07–L11 results | Reproducible comparison; missing values and changing ranking explained. |
| ASP-L13 / J5 | Neutral C2 integration, story editing, timed presentation, keyboard/touch/reduced-motion and restored representation state. | L06/L12 | Story round-trip, direct navigation, back/forward and independent phenomenon/narrative time. |
| ASP-L14 / J5 | Report generation, reviewed publication, exports, rights-aware manifests and recipient receipts for 06/Parcours/00–01/04. | L03/L12/L13 | Text/table/figure consistency, immutable publication, current-rights export and receiver contract tests. |
| ASP-L15 / J6 | Full design/functional/data/accessibility/performance regression and an authorised private P.118 case when available. | Relevant prior lots | Acceptance matrix complete with evidence; no unqualified capability advertised; release checklist fulfilled. |

### 12.1 Delivery sequence

**First reviewable increment:** L00 plus L01 visual parity, the complete working Globe-Map interactions, Cadrer continuity and faithful fixtures. This increment proves the interface.

**First connected increment:** L02–L03, database-backed catalogue, real source/site references and durable study recovery. It proves the product boundary and data lifecycle.

**First analytical increment:** L04–L07 for terrain/ratios/solar and initial GDE representations, each with independent numerical acceptance. Later specialised families proceed when their data/method prerequisites are ready; missing inputs block only the affected capability.

**Complete study-to-report increment:** L08–L14 add remaining qualified analyses, comparison, narration and publication. L15 verifies the integrated user journeys and approved design on real devices.

No calendar estimate is treated as a commitment without team capacity and qualified data availability. Each implementation PR should represent a reviewable vertical slice with UI, contract, persistence and evidence, rather than an inventory of empty controls.

### 12.2 Responsibility and review

Assign one owner for the shared shell/tokens, one for contracts/database integration, and explicit owners for method adapters and validation. Shared files have a single integrator at a time. Design review checks the frozen mockup; domain review checks meaning and method evidence; engineering review checks boundaries, persistence and failure behaviour. These reviews answer different questions and must not be collapsed into one screenshot approval.

## 13. Acceptance and test plan

### 13.1 Deterministic visual baseline

Capture the approved HTML and the implementation using the same effective module width, browser/version, DPR, fonts, language, fixture content and saved state. Wait for fonts, images, catalogue and renderer readiness. Disable nonessential motion and fix globe camera/selection. Mask only approved volatile fields such as a timestamp; never mask missing panels, the globe, captions or source state.

Required baseline viewports: **1920×1080, 1440×1000, 1024×768, 768×1024, 390×844 and 360×800**. Check ±1 px around **520, 540, 820, 1100, 1180, 1500 and 1600 px** to catch conflicting CSS transitions. At narrow widths, scroll main tabs horizontally and verify Globe-Map and Livrer remain reachable.

Acceptance requires exact token and font identity, exact content/order, no missing control, no clipping, and layout measurements within 1 CSS px for fixed desktop reference geometry. As an initial automated screenshot gate, use a fixed renderer threshold and maximum differing-pixel ratio of 0.5% per stable region; this gate is a review trigger, not permission to ignore visible deviations. Document any rasterisation-only allowance. Review the globe, typography, mobile stacking and report separately rather than allowing a large background to hide a small but important error.

### 13.2 Functional and data acceptance matrix

| ID | Scenario | Required evidence/result |
| --- | --- | --- |
| QA-01 | Fresh and restored entry | Exact seven-tab order; correct default/restored tab; native Console route opens autonomous 05 without a project-loading request. |
| QA-02 | Keyboard navigation | Left/right wrap; Home/End; visible focus; dialogs and tabs return focus correctly. |
| QA-03 | Every screen and secondary catalogue | Seven screens, 16 families, 10 modes, 9 views, 34 boards and 36 GDE references accounted for without false availability. |
| QA-04 | Pointer and touch globe | Drag, wheel, pinch and zoom buttons; no accidental click after drag/pinch; recenter retains selection. |
| QA-05 | Country/local source selection | Map and search choose the same records; Switzerland, Brazil/Rio, Australia, Chicago and Morocco common-source case included. |
| QA-06 | Categories and source details | Correct 2/10/7 category membership for the frozen fixture; declarations, derived flags, years and links agree with the selected record. |
| QA-07 | Globe-to-Cadrer transfer | Territory intent saved and visible; no imported data or official parcel fabricated. |
| QA-08 | Globe recovery during gesture | Camera/category/country/source/detail survive tab switch, reload and export/import, including pending wheel debounce. |
| QA-09 | Geometry regression | Per-ring/polygon validity; no Honduras complement; tiny countries selectable; duplicate/missing IDs stable. |
| QA-10 | Catalogue API, history and empty database | Imported version matches fixture/provenance; v1-pinned study resolves original metadata/geometry after v2 import under current access checks; empty/error API has no bundled-data fallback. |
| QA-11 | Cadrer roles and frames | Legal parcel/study/context/comparison remain distinct; holes, multipolygons and coordinate conversions preserve meaning. |
| QA-12 | GeoData compatibility | Existing `/1` remains valid; `/2` downgrade refuses or reports information loss. |
| QA-13 | Shared site identity | Reuse existing site/revision; new study link does not duplicate registry or overwrite another producer's model. |
| QA-14 | Source selection and rights | Filter does not discard selection; current ACL and per-usage source permissions enforced server-side. |
| QA-15 | Analysis prerequisites | Missing/unsuitable input blocks only the affected method; no missing value becomes zero or a favourable conclusion. |
| QA-16 | Ratios | Holes/overlaps/unclassified portions, denominator provenance, invalid/zero denominator and unit/CRS cases pass. |
| QA-17 | Solar scope | Timezone/DST, north, trajectory, obstruction and temporal integration checked; duration is not reported as energetic radiation. |
| QA-18 | Environmental evidence | E0 restrictions, E1–E3 permissions, NoData, coverage and scale suitability enforced independently. |
| QA-19 | Stale and concurrent jobs | New input invalidates exact dependants; late old attempt cannot replace active result; cancel status truthful. |
| QA-20 | Presentation-only changes | Palette, camera, visibility and exploded spacing preserve scientific values and trigger zero analytical jobs. |
| QA-21 | Palette tools | Locks honoured; undo/redo order correct; defaults and named palettes recover; no state leaks between studies. |
| QA-22 | Scenario comparison | Common basis visible; weight totals handled explicitly; hard constraints noncompensable; missing criteria and sensitivity explained. |
| QA-23 | Story and C2 | Add/edit/order/remove/restore; keyboard/touch; reduced motion; phenomenon time independent of story progression. |
| QA-24 | Persistence and conflicts | Save/close/reopen; expected-revision conflict; failed/local-only save distinguished; edits retained after failure. |
| QA-25 | Prototype configuration import | Pre-globe file, current file, unknown IDs, invalid numbers, malformed JSON and unsupported schema handled without false results. |
| QA-26 | Report consistency | Every value/figure resolves to the same result revision; provenance, limits and attribution survive HTML and PDF. |
| QA-27 | Publication and update | Published revision immutable; later edit produces a new working revision and does not rewrite prior handoffs. |
| QA-28 | Current rights at export | Revocation blocks affected retrieval/download/share, including cache; no historical licence decision grants current access. |
| QA-29 | Recipients | 06/00–01/04/Parcours receives typed references, version/usage and a receipt; Parcours does not rerun calculation. |
| QA-30 | Accessibility and fallback | Keyboard/screen reader, zoom/reflow/contrast, focus, touch, reduced motion and Canvas/WebGL failure reviewed. |
| QA-31 | Performance and disposal | Agreed device budgets measured; 20 mount/unmount cycles without growing retained resources or stale handlers. |
| QA-32 | Regression outside 05 | Existing Studio domains, shared sites, GeoData and 21-step Parcours navigation/contracts remain intact. |
| QA-33 | French/English | French source labels preserved, English catalogue complete, translated strings fit, IDs/source names unchanged. |
| QA-34 | Private reference project | P.118 only under applicable authorisation; inputs and evidence isolated; no invented or published private source material. |

These checks extend the existing ASP-A01–ASP-A27 and CTR-01–CTR-15 criteria. They do not replace or renumber them. Update ASP-A25's tab coverage to seven in the implementation acceptance mapping while preserving its other dimensions. [R4], [R6]

### 13.3 Test layers and evidence

Use pure contract/geometry/method tests for numerical or data invariants; API tests on an explicitly disposable scoped database for persistence and rights; integration tests for host boundaries; browser tests for real navigation and file round-trips; screenshot comparison for design; manual device/assistive-technology review where automation cannot prove the interaction.

Run the repository-required `npm run typecheck`, `npm test`, `npm run build` and relevant boundary/i18n/browser checks for implementation changes. Record exact commit, command, environment, result and skipped coverage. The code audit for this plan did not execute those application checks. At the inspected base, several application CI checks were failing while boundary/continuity checks passed in separate runs; implementation work must establish its own verified baseline and must not call this commit universally green. [R13], [R20], [R21]

Preserve and extend the actual tests `console/cartes.test.ts`, `routes-studio.test.ts`, `domaines/domaines.test.ts`, `apps/web/e2e/studio-navigation.mjs`, `studio-domaines.mjs` and `sites-projet.mjs` when their boundaries change. There is no current `studio-console.mjs` recipe to cite. A new API namespace must also update `apps/web/src/lib/prefixes-api.test.ts`, the service-worker API matching and the server SPA/API distinction. If a new pure workspace is introduced, include it in the root test command's explicitly enumerated workspaces.

## 14. Release conditions and change control

A capability can be advertised as ready only when its UI parity, contracts, persistence, permissions, method qualification where relevant and acceptance evidence are complete. A visible catalogue entry can remain unavailable with its reason. Do not turn a missing method into a disabled feature with no explanation or into a simulated result presented as real.

Before release, verify accepted visual evidence at desktop/tablet/phone sizes, data migration rehearsal and recovery, immutable publication behaviour, dependency/asset provenance, observer/worker cleanup, actual device budgets, translations and the existing application's regression gates. Use the current Fadi rollout and rollback process; application deployment is a separate action from publishing this plan.

The production implementation follows short, reviewable branches and the repository's Issue → PR → evidence → review workflow. Keep STATUS/HANDOFF aligned when those workstream documents change. Preserve historical decisions and task identifiers. For this documentary delivery, the PR itself can serve as the bounded checkpoint with source identity, file hashes and validation, without promoting any programme counters.

### 14.1 Decisions fixed by this plan

| Decision | Basis |
| --- | --- |
| Seven tabs, with Globe-Map first and Cadrer still 01 | Owner-approved mockup. |
| Exact visual system and inventories are the baseline | Owner's request to reproduce conception, design and colours faithfully. |
| Autonomous Studio 05 workspace | Studio concept and current module-boundary audit. |
| Reference catalogue migrated to database/API | Existing Fadi data-ownership rule. |
| Definition/result/representation/publication separated | Existing Studio contracts concept and reproducibility requirements. |
| Shared services through neutral interfaces | Existing import boundaries and reuse principle. |
| No false connected-data or scientific-capability claim | Observed prototype scope and existing provenance rules. |

### 14.2 Details to resolve during implementation, without redesigning the product

ASP-L00–L02 must fix exact route/API/table names, catalogue refresh ownership/cadence, host adapter placement, numerical tolerances per method and named performance reference devices. Asset reuse conditions and any visible accessibility exception must be recorded. These are bounded engineering decisions with owners and exit criteria; they do not justify postponing interface parity or removing approved screens.

## 15. Reference and evidence register

| Ref | Source | How it is used |
| --- | --- | --- |
| R1 | Approved HTML version 1 and companion manifest | Exact composition, tokens, assets, inventories and observable prototype behaviour. |
| R2 | ArchiMap Data section | External source of the catalogue/globe reference; attributed snapshot, not Fadi operational coverage. |
| R3 | Studio consolidated concept V3 | Autonomy, responsibilities and GeoData → Studio → Parcours organisation. |
| R4 | Studio 05 concept | Sixteen families, contracts, method boundaries, ASP lots and acceptance criteria; navigation amended by the approved seventh tab. |
| R5 | GDE/capabilities matrix | Exact 36-family inventory and evidence limitations. |
| R6 | Contracts and lifecycle annex | Proposed contracts, independent statuses, concurrency, rights and publication. |
| R7 | AGENTS and architecture/boundary rules | Existing data, language, geometry, review and module ownership requirements. |
| R8 | Current Studio navigation and Console code | Actual entry points and missing autonomous 05 integration. |
| R9 | Shared site service | Reuse of site identity/revision and limits of its current geometry. |
| R10 | Existing GeoData reference contract | Actual `/1` support and need for compatible richer spatial references. |
| R11 | Shared calculation and 3D code | Existing services and persistent-versus-session identity boundary. |
| R12 | Existing presentation player | Reuse requirement and need to remove private Sandbox coupling through an adapter. |
| R13 | Current base CI run | Baseline status only; not a new test execution or validation of Studio 05. |
| R14 | Current Studio route parser | Exact existing route grammar, strict validation and independent 05 extension point. |
| R15 | Canonical GeoData source register/API | Database archive/import ownership and truthful absent-register/diagnostic behaviour. |
| R16 | Shared 3D reader and module boundaries | Neutral rendering services and host orchestration constraints. |
| R17 | Executable import-boundary rules | Studio/GeoData/Sandbox isolation and calculation/3D host orchestration. |
| R18 | Source-registry API | Absent-register response and non-executing admissibility diagnostics. |
| R19 | Studio host shell | Current project-dependent guards to separate from autonomous 05. |
| R20 | Base architecture CI | Passing boundary check at the inspected base; not a Studio 05 integration test. |
| R21 | Base continuity CI | Passing continuity check at the inspected base; not an application acceptance. |

[R1]: https://chatgpt.com/library?file_id=libfile_fde3_f-6f931807d11c8191a42c4e7b8ee4143b_0067053bf98481918b67efead01e7feb&account_id=personal
[R2]: https://archimap.masslabs-archi.com/#data
[R3]: ../Fadi-Concept-Studio-V3.md
[R4]: ../Fadi-Concept-Analyse-de-Sites-de-Projets.md
[R5]: ../Fadi-Studio-V3-Matrice-GDE-et-Capacites.md
[R6]: ../Fadi-Studio-V3-Contrats-et-Cycle-de-Vie.md
[R7]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/AGENTS.md
[R8]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/web/src/modules/studio/console/cartes.ts
[R9]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/packages/domain-model/src/site-projet.ts
[R10]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/packages/geodata-model/src/reference-site.ts
[R11]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/web/src/lib/calcul/empreinte.ts
[R12]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/web/src/modules/sandbox/planche/lecteur-presentation.tsx
[R13]: https://github.com/RachEma-ux/Fadi/actions/runs/47913013354
[R14]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/web/src/modules/studio/routes-studio.ts
[R15]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/api/src/lib/geodata/registre-sources.ts
[R16]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/web/src/lib/moteur-3d/lecteur.ts
[R17]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/scripts/frontieres.json
[R18]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/api/src/routes/geodata/registre-sources.ts
[R19]: https://github.com/RachEma-ux/Fadi/blob/8903e1296a538d17cfeadc2229ecba6b8803696d/apps/web/src/modules/studio/StudioShell.tsx
[R20]: https://github.com/RachEma-ux/Fadi/actions/runs/47913013400
[R21]: https://github.com/RachEma-ux/Fadi/actions/runs/47913012902


## Appendix A — Frozen navigation and analysis bindings

These are reference inventories, not production database seeds. Preserve identifiers and user-facing source labels. The full family descriptions, inputs, outputs, limitations, alternatives and board links are retained in the companion manifest. [R1]

| Tab number | Stable tab ID | Exact label |
| --- | --- | --- |
| 00 | `globe-map` | Globe-Map |
| 01 | `cadrer` | Cadrer |
| 02 | `donnees` | Données |
| 03 | `analyser` | Analyser |
| 04 | `comparer` | Comparer |
| 05 | `presenter` | Présenter |
| 06 | `livrer` | Livrer |

| Family | Group | Full title | Reference image | Declared view | Actual selection override |
| --- | --- | --- | --- | --- | --- |
| 01 | Contexte | Référencement et qualité | `population-density-building-use.webp` | Plan 2D | None |
| 02 | Contexte | Parcellaire et géoréférencement | `cad-plan-view.webp` | Plan 2D | None |
| 03 | Contexte | Relief, terrain et coupes | `contour-map.webp` | Coupe | view: Plan 2D |
| 04 | Contexte | Morphologie bâtie | `building-height-map.webp` | Axonométrie | None |
| 05 | Contexte | Occupation, usages et paysage | `building-use-map.webp` | Plan 2D | None |
| 06 | Contexte | Ratios spatiaux | `ratios-panel.webp` | Plan 2D | None |
| 07 | Contexte | Mobilité et accessibilité | `walkshed-map.webp` | Plan 2D | None |
| 08 | Contexte | Équipements et services | `walk-transit-15min.webp` | Plan 2D | None |
| 09 | Environnement | Trajectoires solaires | `sun-path-3d.webp` | Axonométrie | view: Perspective |
| 10 | Environnement | Ombres et exposition géométrique | `shadow-analysis.webp` | Plan 2D | None |
| 11 | Environnement | Champs environnementaux | `environmental-analysis-wind.webp` | Axonométrie | illustration: wind-analysis.webp |
| 12 | Environnement | Eau et risques naturels | `contour-map.webp` | Plan 2D | None |
| 13 | Projet | Réglementation et contraintes | `zoning-map.webp` | Plan 2D | None |
| 14 | Projet | Implantation et Harmonie | `site-diagram-3d-view.webp` | Perspective | None |
| 15 | Projet | Scénarios et comparaison | `site-diagram-3d-view.webp` | Axonométrie | None |
| 16 | Projet | Synthèse et rapport | `report-a4-pages.webp` | Plan 2D | None |

## Appendix B — Modes and views

| Mode, in approved order | Reference visual |
| --- | --- |
| Volumétrique | `building-height-map.webp` |
| Environnemental | `sun-path-3d.webp` |
| BIM et coordination | `3d-site-model-rhino.webp` |
| Économique | `population-density-building-use.webp` |
| Territorial / SIG | `building-use-map.webp` |
| Réglementaire | `zoning-map.webp` |
| Topographique | `contour-map.webp` |
| Comparatif | `variantes_comparaison.png` |
| Réaliste / immersif | `ai-render-result.webp` |
| Synthèse multicritère | `exploded-site-diagram.webp` |

| View, in approved order | Reference visual |
| --- | --- |
| Plan 2D | `cad-plan-view.webp` |
| Axonométrie | `site-diagram-3d-view.webp` |
| Perspective | `sun-path-3d.webp` |
| Coupe | `site-section.webp` |
| Éclaté | `exploded-site-diagram.webp` |
| Empilement | `exploded-site-diagram.webp` |
| Rayons X | `atlas_vues.png` |
| Façade | `atlas_vues.png` |
| Visite virtuelle | `atlas_vues.png` |

An image binding is a design-fixture association. Production mode/view changes refer to a result and representation; they do not create separate scientific datasets or make the illustrated capability available automatically. Éclaté and Empilement deliberately share a reference image; Rayons X, Façade and Visite virtuelle use the atlas. [R1]

## Appendix C — Traceability of all 34 UI boards

The addition of Globe-Map does not renumber P01–P34 or invent a thirty-fifth board. Globe acceptance is covered by QA-01 and QA-04–QA-10. The full original board goals remain in the manifest. [R1]

| Board | Exact title | Destination | Main implementation lot(s) | Acceptance |
| --- | --- | --- | --- | --- |
| P01 | Le poste de travail commun | Analyser | L01 | QA-01/02/03/30 |
| P02 | Cadrer une étude et ses périmètres | Cadrer | L02/L03/L04 | QA-07/11/24 |
| P03 | Choisir les références GeoData | Données | L02/L03 | QA-10/12/14 |
| P04 | Qualifier une source et ses droits | Données | L02/L03 | QA-14/28 |
| P05 | Distinguer état physique et visibilité | Données | L06/L11 | QA-20 |
| P06 | Choisir parmi les seize familles | Analyser | L01 | QA-03/15 |
| P07 | Parcellaire et géoréférencement | Analyser | L02/L04 | QA-11/12 |
| P08 | Terrain, pentes et coupe mesurée | Analyser | L04 | QA-11/15/16 |
| P09 | Lire la morphologie du bâti | Analyser | L04/L05 | QA-15/16 |
| P10 | Usages, végétation et paysage | Analyser | L04/L06 | QA-15/18 |
| P11 | Ratios et origine des valeurs | Analyser | L05 | QA-16 |
| P12 | Mobilité et isochrones | Analyser | L08 | QA-15/22 |
| P13 | Équipements et services accessibles | Analyser | L08 | QA-14/15 |
| P14 | Trajectoires solaires | Analyser | L07 | QA-17 |
| P15 | Ombres, durées et irradiation | Analyser | L07/L09 | QA-17/18 |
| P16 | Vent et écoulement local | Analyser | L09 | QA-18 |
| P17 | Climat, chaleur et confort | Analyser | L09 | QA-18 |
| P18 | Visibilité, façades et ciel | Analyser | L09 | QA-15/18 |
| P19 | Bruit et trafic : lire une estimation | Analyser | L09 | QA-15/18 |
| P20 | Eau et risques naturels | Analyser | L10 | QA-15/18 |
| P21 | Réglementation et enveloppe conditionnelle | Analyser | L10 | QA-14/15/22 |
| P22 | Implantation et Harmonie | Analyser | L11/L12 | QA-20/22/29 |
| P23 | Comparer les scénarios A, B et C | Comparer | L12 | QA-22 |
| P24 | Choisir un mode de représentation | Présenter | L06 | QA-03/20 |
| P25 | Choisir parmi les neuf vues | Présenter | L06 | QA-03/20 |
| P26 | Éclater les couches et empiler les diagrammes | Présenter | L06 | QA-20 |
| P27 | Colorgram : palettes et affectations | Présenter | L06 | QA-20/21 |
| P28 | Présenter une séquence et ses preuves | Présenter | L13 | QA-23 |
| P29 | Composer le rapport de site | Livrer | L14 | QA-26 |
| P30 | Exporter et préparer une maquette | Livrer | L14 | QA-25/26/28 |
| P31 | Publier et transmettre une révision | Livrer | L14 | QA-27/28/29 |
| P32 | Suivre calculs, erreurs et révisions | Analyser | L02/L03 | QA-19/24 |
| P33 | Assistance IA et commandes contrôlées | Analyser | L01 | QA-03/15 |
| P34 | Écrans réduits et accessibilité | Présenter | L01/L15 | QA-30/31/33 |

Preserve specific shortcuts: P24 opens Modes; P25/P26 open Vues and P26 selects Éclaté; P27 opens Colorgram; P28 opens Récit; P29–P31 open Livrer; P32 opens the status demonstration in the reference fixture; P33 opens predefined assistance shortcuts; P34 explains responsive/accessibility behaviour. Other boards route to their associated family and reference illustration. P33 does not make an unimplemented AI service a release requirement of the current shortcut UI.

## Appendix D — All 36 GDE families and qualification

The following inventory preserves the consolidated matrix. **IC** means the limited contour increment; **RP** a reusable component; **SD** source/qualification still needed; **ME** method/producer still missing in the audited scope. Mixed statuses remain mixed. These are documentary observations, not fresh execution tests or a statement that production data is present. Rows 01–36 are audit references only. [R5]

| Audit row | Exact family | Evidence classification and limit |
| --- | --- | --- |
| 01 | Territoire — situation | IC — contour seul; recette locale rapportée, non rejouée. |
| 02 | Territoire — localisation | RP — réemploi cartographique. |
| 03 | Territoire — parcellaire | SD — source cadastrale non attestée. |
| 04 | Territoire — plein/vide | RP/ME — primitive native, méthode métier manquante. |
| 05 | Territoire — morphologie | ME — méthode morphologique non établie. |
| 06 | Territoire — hauteur | ME — calcul de hauteur thématique non établi. |
| 07 | Territoire — usages des bâtiments | RP — style existant; thème à qualifier. |
| 08 | Territoire — occupation du sol | RP — mécanismes de représentation. |
| 09 | Mobilité — voirie | RP — représentation générique. |
| 10 | Mobilité — hiérarchie routière | RP — représentation générique. |
| 11 | Mobilité — transports | ME — sémantique opérationnelle manquante. |
| 12 | Mobilité — accessibilité | ME — producteur d'accessibilité non établi. |
| 13 | Mobilité — isochrones | ME — méthode/producteur manquant selon Q. |
| 14 | Mobilité — équipements | RP — réemploi générique. |
| 15 | Environnement — topographie | RP — calculs et géométrie disponibles hors gabarit GDE complet. |
| 16 | Environnement — courbes de niveau | RP — calcul natif observable. |
| 17 | Environnement — pentes | RP — calcul natif observable. |
| 18 | Environnement — hydrographie | SD — données et qualification à fournir. |
| 19 | Environnement — végétation | SD — thème à alimenter/qualifier. |
| 20 | Environnement — ensoleillement | RP — calculs F17 réutilisables, pas recette Studio. |
| 21 | Environnement — ombres | RP — calculs F17 réutilisables, pas recette Studio. |
| 22 | Environnement — vent | RP/ME — échantillonnage natif, simulation absente du périmètre. |
| 23 | Environnement — bruit | ME — résultat/méthode acoustique non attesté. |
| 24 | Environnement — risques naturels | ME — portée et scénario à qualifier. |
| 25 | Environnement — visibilité | RP/ME — socle, pas analyse qualifiée. |
| 26 | Environnement — confort thermique | ME — producteur qualifié manquant. |
| 27 | Économie — population | RP — mécanismes statistiques observables. |
| 28 | Économie — densité | RP/ME — composants, calcul métier à qualifier. |
| 29 | Économie — activités | SD — thème à alimenter/qualifier. |
| 30 | Économie — prix immobiliers | RP — socle de prix natif, qualification du cas à faire. |
| 31 | Économie — demande immobilière | ME — producteur métier manquant selon Q. |
| 32 | Projet — implantation | RP — socle de conception, pas étude intégrée qualifiée. |
| 33 | Projet — contraintes | ME — conclusions à qualifier séparément. |
| 34 | Projet — opportunités | ME — méthode décisionnelle non établie. |
| 35 | Projet — synthèse multicritère | RP/ME — primitives, méthode complète manquante. |
| 36 | Projet — superposition | RP — composition réelle, intégration GDE/Studio à qualifier. |

Maintain the five groups: Territoire/urbanisme (8), Mobilité (6), Environnement (12), Démographie/économie (5) and Projet (5). Economic demand and valuation remain owned by 06; 05 can consume authorised results through references. A visible catalogue is complete only when each entry states its actual availability and required inputs, not when every row is marked ready.

## Appendix E — Minimum golden-state capture set

| Fixture | State to freeze | Visual/behavioural focus |
| --- | --- | --- |
| GS-01 | Fresh Globe-Map, default −55°/22°/1 camera | Header, first tab, metrics, grayscale globe, common Buildings sources |
| GS-02 | Switzerland selected, Parcelles detail | Orange country, source selector, data rows, focus retention |
| GS-03 | Rio de Janeiro local source | Marker identity, city/country detail, transfer to Cadrer |
| GS-04 | Geography and Environment, separate captures | Category states, provider rows, retained camera |
| GS-05 | Morocco without a national notice; search no-match | Common-source explanation, no invented local coverage, accessible empty state |
| GS-06 | Cadrer, scenario B, study perimeter role | Form/grid, full context image, four roles and saved context |
| GS-07 | Données, three selected cards; then filtered | Card grid, statuses, selected counter, qualification table |
| GS-08 | Analyser 09; then 03 and 11 | Main rail, exact runtime defaults, inspector and uncropped visuals |
| GS-09 | Analysis partial, stale, restricted and error separately | Banner text, associated data state and valid actions |
| GS-10 | Comparer B, weights 35/30/20/15 | Three variants, selected card, sliders, proof table |
| GS-11 | Présenter Modes, Vues and Colorgram separately | 10/9 choices, exact image bindings, palette SVG and locks |
| GS-12 | Empty story and a three-card story | Empty invitation, ordering, end-disabled controls, captions |
| GS-13 | Livrer with all mandatory/context/source/story sections | White report paper, hierarchy, source/limit content |
| GS-14 | Downloaded report HTML and browser print | Distinct export style profile, A4 composition and readable figures |
| GS-15 | Help, board catalogue, source/engine and image dialogs | Size, backdrop, close/focus, search and full/native image view |
| GS-16 | Phone 390×844 with tab scroll and open inspector | No hidden essential route, stacked globe, legible source tables and controls |

Run these against the frozen baseline with deterministic fixtures, then repeat connected journeys against a disposable database. An approved screenshot cannot substitute for the data, permission, persistence or calculation evidence in §13.
