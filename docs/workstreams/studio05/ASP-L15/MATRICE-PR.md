# Supervision Studio 05

Base de travail : 8903e1296a538d17cfeadc2229ecba6b8803696d. Répartition proposée des PR selon les dépendances de la section 12. Les résultats restent à renseigner après exécution.

| Lot | Branche | Groupe PR proposé | Dépendances | Preuve exigée |
|---|---|---|---|---|
| ASP-L00 / J0 | studio05/asp-l00 | 1 | Approved reference | Reference hash matches; all seven tabs, 34 boards and inventories mapped; current branch/CI state recorded. |
| ASP-L01 / J0 | studio05/asp-l01 | 1 | L00 | Pixel/layout review and all seven-tab navigation pass; direct opening makes no project-loading request; native Studio/Parcours unchanged. |
| ASP-L02 / J0 | studio05/asp-l02 | 2 | L00 | Contract/compatibility/permission tests; no private-module import or frame ambiguity. |
| ASP-L03 / J0 | studio05/asp-l03 | 2 | L01–L02 | Save/close/reopen and JSON migration pass; v1 references still resolve after v2 import under current rights; empty database has no embedded fallback. |
| ASP-L04 / J1 | studio05/asp-l04 | 3 | L02–L03 | Holes/multipolygons, vertical datum, NoData and reference-vs-measured area cases pass. |
| ASP-L05 / J1 | studio05/asp-l05 | 3 | L04 | Synthetic truth cases, zero/missing denominator, gaps and overlap tests; numerical tolerances documented. |
| ASP-L06 / J2 | studio05/asp-l06 | 4 | L02–L03; results as available | Approved mode/view/palette UI; zero recalculation on style; exact result identity across views. |
| ASP-L07 / J2 | studio05/asp-l07 | 4 | L04 + shared calculation contract | Reference positions/masks/timezone cases; scientific scope and accuracy evidence. |
| ASP-L08 / J3 | studio05/asp-l08 | 5 | L04 | Direct/network/time distinction, network gaps, accessibility and provenance cases. |
| ASP-L09 / J3 | studio05/asp-l09 | 5 | L02/L04/L06 | Evidence-policy and out-of-coverage cases; no invented simulation. |
| ASP-L10 / J3 | studio05/asp-l10 | 6 | L02/L04 | Traceable clauses/scenarios and unavailable-method states; qualified output only. |
| ASP-L11 / J4 | studio05/asp-l11 | 6 | L03–L04 | Explicit transfer, revision conflict, unchanged source model and coordinate checks. |
| ASP-L12 / J4 | studio05/asp-l12 | 7 | L05; relevant L07–L11 results | Reproducible comparison; missing values and changing ranking explained. |
| ASP-L13 / J5 | studio05/asp-l13 | 7 | L06/L12 | Story round-trip, direct navigation, back/forward and independent phenomenon/narrative time. |
| ASP-L14 / J5 | studio05/asp-l14 | 8 | L03/L12/L13 | Text/table/figure consistency, immutable publication, current-rights export and receiver contract tests. |
| ASP-L15 / J6 | studio05/asp-l15 | 8 | Relevant prior lots | Acceptance matrix complete with evidence; no unqualified capability advertised; release checklist fulfilled. |

## Recette des PR

Répartition de supervision selon la section 13.2. Vérifier en parallèle le contrôle GitHub « Calcul de la matrice » avant chaque fusion.

| ID | Cas | Lots | Résultat exigé |
|---|---|---|---|
| QA-01 | Fresh and restored entry | 01 | Exact seven-tab order; correct default/restored tab; native Console route opens autonomous 05 without a project-loading request. |
| QA-02 | Keyboard navigation | 01 | Left/right wrap; Home/End; visible focus; dialogs and tabs return focus correctly. |
| QA-03 | Every screen and secondary catalogue | 00/01/06 | Seven screens, 16 families, 10 modes, 9 views, 34 boards and 36 GDE references accounted for without false availability. |
| QA-04 | Pointer and touch globe | 01 | Drag, wheel, pinch and zoom buttons; no accidental click after drag/pinch; recenter retains selection. |
| QA-05 | Country/local source selection | 01/03 | Map and search choose the same records; Switzerland, Brazil/Rio, Australia, Chicago and Morocco common-source case included. |
| QA-06 | Categories and source details | 01/03 | Correct 2/10/7 category membership for the frozen fixture; declarations, derived flags, years and links agree with the selected record. |
| QA-07 | Globe-to-Cadrer transfer | 01/03 | Territory intent saved and visible; no imported data or official parcel fabricated. |
| QA-08 | Globe recovery during gesture | 01/03 | Camera/category/country/source/detail survive tab switch, reload and export/import, including pending wheel debounce. |
| QA-09 | Geometry regression | 01/04 | Per-ring/polygon validity; no Honduras complement; tiny countries selectable; duplicate/missing IDs stable. |
| QA-10 | Catalogue API, history and empty database | 03 | Imported version matches fixture/provenance; v1-pinned study resolves original metadata/geometry after v2 import under current access checks; empty/error API has no bundled-data fallback. |
| QA-11 | Cadrer roles and frames | 04 | Legal parcel/study/context/comparison remain distinct; holes, multipolygons and coordinate conversions preserve meaning. |
| QA-12 | GeoData compatibility | 02 | Existing `/1` remains valid; `/2` downgrade refuses or reports information loss. |
| QA-13 | Shared site identity | 02/11 | Reuse existing site/revision; new study link does not duplicate registry or overwrite another producer's model. |
| QA-14 | Source selection and rights | 02/03/14 | Filter does not discard selection; current ACL and per-usage source permissions enforced server-side. |
| QA-15 | Analysis prerequisites | 04/05/07/08/09/10 | Missing/unsuitable input blocks only the affected method; no missing value becomes zero or a favourable conclusion. |
| QA-16 | Ratios | 05 | Holes/overlaps/unclassified portions, denominator provenance, invalid/zero denominator and unit/CRS cases pass. |
| QA-17 | Solar scope | 07 | Timezone/DST, north, trajectory, obstruction and temporal integration checked; duration is not reported as energetic radiation. |
| QA-18 | Environmental evidence | 09 | E0 restrictions, E1–E3 permissions, NoData, coverage and scale suitability enforced independently. |
| QA-19 | Stale and concurrent jobs | 03/06 | New input invalidates exact dependants; late old attempt cannot replace active result; cancel status truthful. |
| QA-20 | Presentation-only changes | 06/11 | Palette, camera, visibility and exploded spacing preserve scientific values and trigger zero analytical jobs. |
| QA-21 | Palette tools | 06 | Locks honoured; undo/redo order correct; defaults and named palettes recover; no state leaks between studies. |
| QA-22 | Scenario comparison | 12 | Common basis visible; weight totals handled explicitly; hard constraints noncompensable; missing criteria and sensitivity explained. |
| QA-23 | Story and C2 | 13 | Add/edit/order/remove/restore; keyboard/touch; reduced motion; phenomenon time independent of story progression. |
| QA-24 | Persistence and conflicts | 03 | Save/close/reopen; expected-revision conflict; failed/local-only save distinguished; edits retained after failure. |
| QA-25 | Prototype configuration import | 03 | Pre-globe file, current file, unknown IDs, invalid numbers, malformed JSON and unsupported schema handled without false results. |
| QA-26 | Report consistency | 14 | Every value/figure resolves to the same result revision; provenance, limits and attribution survive HTML and PDF. |
| QA-27 | Publication and update | 14 | Published revision immutable; later edit produces a new working revision and does not rewrite prior handoffs. |
| QA-28 | Current rights at export | 14 | Revocation blocks affected retrieval/download/share, including cache; no historical licence decision grants current access. |
| QA-29 | Recipients | 11/14 | 06/00–01/04/Parcours receives typed references, version/usage and a receipt; Parcours does not rerun calculation. |
| QA-30 | Accessibility and fallback | 01/13/15 | Keyboard/screen reader, zoom/reflow/contrast, focus, touch, reduced motion and Canvas/WebGL failure reviewed. |
| QA-31 | Performance and disposal | 01/15 | Agreed device budgets measured; 20 mount/unmount cycles without growing retained resources or stale handlers. |
| QA-32 | Regression outside 05 | 15 | Existing Studio domains, shared sites, GeoData and 21-step Parcours navigation/contracts remain intact. |
| QA-33 | French/English | 01/15 | French source labels preserved, English catalogue complete, translated strings fit, IDs/source names unchanged. |
| QA-34 | Private reference project | 15 | P.118 only under applicable authorisation; inputs and evidence isolated; no invented or published private source material. |

## Suivi de livraison du 8 décembre 2026

La [première PR](https://github.com/RachEma-ux/Fadi/pull/789) est en brouillon. La matrice des fusions a réussi. Le job e2e p2 signale un épuisement du tas de Node puis un refus de stockage des artefacts.

| Paire | Lots | Têtes de travail publiées |
|---|---|---|
| 1 | L00 et L01 | [65a6a4c5](https://github.com/RachEma-ux/Fadi/commit/65a6a4c5c86c310f5f861652d990b197274aef62) · [6840b945](https://github.com/RachEma-ux/Fadi/commit/6840b9459a54ef4b1046c7150d948ae51db3ce2a) |
| 2 | L02 et L03 | [5fe5970a](https://github.com/RachEma-ux/Fadi/commit/5fe5970ab26c6446956a80445256b5da11d1506a) · [295395dc](https://github.com/RachEma-ux/Fadi/commit/295395dc1ea1ba9ecb99a6f1cd7fd815d7723cb5) |
| 3 | L04 et L05 | [93a2e5b4](https://github.com/RachEma-ux/Fadi/commit/93a2e5b4207b9c827182015fafed1665d04535d8) · [0c896666](https://github.com/RachEma-ux/Fadi/commit/0c8966668e5bdf6794033aeb1babd11070f4456d) |
| 4 | L06 et L07 | [a3e47bc5](https://github.com/RachEma-ux/Fadi/commit/a3e47bc54b5fec3d1686c56938e213f9038032d5) · [ddc8a2be](https://github.com/RachEma-ux/Fadi/commit/ddc8a2beee9adc0f0e4e8a9b3ea271be91394240) |
| 5 | L08 et L09 | [64c8d7e8](https://github.com/RachEma-ux/Fadi/commit/64c8d7e8000bbe65cd1ca3ec97c4376dbe277fab) · [0e7c968e](https://github.com/RachEma-ux/Fadi/commit/0e7c968ee5fea03664f8960551241baf42432447) |
| 6 | L10 et L11 | [22f2e26a](https://github.com/RachEma-ux/Fadi/commit/22f2e26a388c78fc8564ada637765a90ca895191) · [0ae6c939](https://github.com/RachEma-ux/Fadi/commit/0ae6c939a73b24af6b9665eebc8aac0d1946b237) |
| 7 | L12 et L13 | [58f6abaf](https://github.com/RachEma-ux/Fadi/commit/58f6abafcc0496ba0ca294377a25c6b5bf11d77c) · [80254e87](https://github.com/RachEma-ux/Fadi/commit/80254e87b958ad36dc215d3edaf1e7d26197ee04) |
| 8 | L14 et L15 | [141a6a6b](https://github.com/RachEma-ux/Fadi/commit/141a6a6bd7014ca448183153a68be06fc99a8797) · [857e310a](https://github.com/RachEma-ux/Fadi/commit/857e310a9d6d133af762f3387b6ab46d12aa1dff) |
