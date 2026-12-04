# EARZ Inspection Planner (staff)
1. Purpose: annual EARZ sewer main/manhole inspection planning for City wastewater staff (WO-0038). It plans work; it does not certify inspections or compliance. "Export schedule map" (export.js) produces a print PDF (Letter/Tabloid, City title block, month legend with totals, schedule table pages) or a PNG of the planned work colored by target month; unsaved draft entries are marked DRAFT. jsPDF 2.5.1 (cdnjs) loads before the ArcGIS SDK. Map tools: Draw box or Shift-drag selects an area; "Add end manholes" also selects the EARZ manhole at each end of a picked main (Identifier upstream_downstream when the view exposes it, otherwise the nearest manhole within about 8 m of each end vertex; auto-added manholes stay while any selected main uses them). Basemaps: Light, Dark, OpenStreetMap and Aerial (the City's TxGIO 2024 WMTS item, referenced by item ID only; staff use).
2. Audience: authorized City staff in the FORU group. The code is public; plan records are private and require City ArcGIS sign-in (OAuth app DhZk7VoirUPP4Sa2, redirect https://cofor-gis.github.io/gis-apps/EARZPlanner/).
3. Data: reads the Wastewater Main/Manhole views and the Edwards Aquifer Recharge Zone. Saves append-only plan revisions to the separate private service CoFORU_EARZ_InspectionPlanning (MainPlan/ManholePlan, Create/Query only, unique RevisionKey). It never writes the wastewater source, CCTV history or videos.
4. Saving: ON since 2026-12-04 (`persistenceVerified:true`, Ernie's direction). Save adds plan revisions (append-only); a fresh readback confirms each save, and any partial or uncertain result blocks retry until Refresh. Turn it off by setting `persistenceVerified:false` (drafts and CSV download still work).
4a. Saved plan (R8, 2026-12-04, Ernie's request):
   - **Summary line:** under the fiscal year, shows that year's saved totals; the tooltip gives the last saver and time.
   - **View saved plan:** opens a window over the map listing the current saved entries: status, month, priority, note, saved by and time, and revision. It has status chips, filters and search, "Show earlier revisions", Locate, Select, "Select listed assets to re-plan" and a saved-plan CSV download.
   - **Plan colors on the map:** saved assets are colored by status; unsaved draft entries are dashed. Plan colors are hidden during exports.
   - **Fiscal year:** the chosen year is remembered across reloads in the same browser tab (sessionStorage).
   - **After saving:** Review draft points to View saved plan.
   - Display only: no schema or service change.
5. Branding: official City logo.svg (SHA-256 c9d1d2dd...0253) and shared colours.
6. Rollback: revert this folder's PR. Cloud rollback steps are in the owner records (EARZ-HOSTED-R1-20261203).
7. History: 2026-12-03 R2 usability/tour source (Codex) configured for the hosted service by Claude Code. 2026-12-04 R8 saved-plan window (Claude Code; headless tests SavedUI 22/22 and R5UI 24/24).
