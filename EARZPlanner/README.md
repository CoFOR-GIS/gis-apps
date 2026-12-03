# EARZ Inspection Planner (staff)
1. Purpose: annual EARZ sewer main/manhole inspection planning for City wastewater staff (WO-0038). It plans work; it does not certify inspections or compliance. "Export schedule map" (export.js) produces a print PDF (Letter/Tabloid, City title block, month legend with totals, schedule table pages) or a PNG of the planned work colored by target month; unsaved draft entries are marked DRAFT. jsPDF 2.5.1 (cdnjs) loads before the ArcGIS SDK.
2. Audience: authorized City staff in the FORU group. The code is public; plan records are private and require City ArcGIS sign-in (OAuth app DhZk7VoirUPP4Sa2, redirect https://cofor-gis.github.io/gis-apps/EARZPlanner/).
3. Data: reads the Wastewater Main/Manhole views and the Edwards Aquifer Recharge Zone. Saves append-only plan revisions to the separate private service CoFORU_EARZ_InspectionPlanning (MainPlan/ManholePlan, Create/Query only, unique RevisionKey). It never writes the wastewater source, CCTV history or videos.
4. Saving: OFF until the first real staff sign-in, save and reload trial passes; then `persistenceVerified` in config.js is set to true in a separate reviewed PR. Until then staff can sign in, load saved plans, stage a draft and download it.
5. Branding: official City logo.svg (SHA-256 c9d1d2dd...0253) and shared colours.
6. Rollback: revert this folder's PR. Cloud rollback steps are in the owner records (EARZ-HOSTED-R1-20261203).
7. History: 2026-12-03 R2 usability/tour source (Codex) configured for the hosted service by Claude Code.
