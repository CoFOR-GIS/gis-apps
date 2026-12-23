# EARZ Inspection Planner (staff)
1. Purpose: annual EARZ sewer main/manhole inspection planning for City wastewater staff (WO-0038). It plans work; it does not certify inspections or compliance. "Export schedule map" (export.js) produces a print PDF (Letter/Tabloid, City title block, month legend with totals, schedule table pages) or a PNG of the planned work colored by target month; unsaved draft entries are marked DRAFT. jsPDF 2.5.1 (cdnjs) loads before the ArcGIS SDK. Map tools: Draw box or Shift-drag selects an area; "Add end manholes" also selects the EARZ manhole at each end of a picked main (Identifier upstream_downstream when the view exposes it, otherwise the nearest manhole within about 8 m of each end vertex; auto-added manholes stay while any selected main uses them). Basemaps: Light, Dark, OpenStreetMap and Aerial (the City's TxGIO 2024 WMTS item, referenced by item ID only; staff use).
2. Audience: authorized City staff in the FORU group. The code is public; plan records are private and require City ArcGIS sign-in through the City's registered ArcGIS app (its public app ID is in config.js; this page is a registered sign-in return address).
3. Data: reads existing wastewater views, recharge boundary and staff planning tables. The planner displays the latest saved revision per asset and fiscal year. Inspection evidence and video storage remain separate.
   - **Set schedule** opens the current draft first, then the latest saved plan. A new asset starts as Proposed with Routine priority and blank optional fields. Closing a form discards edits that were never added to the draft.
   - For groups, Keep existing preserves the values on each asset. Choose a month or Clear month. Notes can be kept, set or cleared. Deferred work requires a reason. Leaving Deferred clears its reason. If any row is invalid, the entire draft stays as it was.
   - Review draft shows the latest changes for each edited entry, with before and after values. Check the complete draft before download.
4. Saving: online saving is paused. Sign in as usual, choose assets, set a schedule and use Review draft > Download recovery file before leaving. Refresh data retains compatible drafts. Closing or reloading the tab clears local work. Drafts are local working copies. Store downloads only in an approved staff location. Contact GIS if a plan history warning appears.
4a. Saved plan
   - **Summary line:** under the fiscal year, shows that year's saved totals; the tooltip gives the last saver and time.
   - **View saved plan:** switches the asset list to saved entries beside the map. On phones the list appears above the map. Each card shows the asset, status, month and priority. Details includes notes, deferral reason, author, time and revision. It has status chips, filters and search, "Show earlier revisions", Locate and a saved-plan CSV download. Edit selects one current asset and opens Set schedule. Select only replaces the selection with one current asset. Add explicitly keeps the existing selection. The bulk button selects only the current rows shown. Earlier revisions remain available for reference. Automatic end manholes apply to route building, never to these saved-plan actions.
   - **Crew workload** Use Target month and Priority or the shortcuts. This month follows Central Time. No month means a plan without a target month. Past target means a month before the current one and any status except Completed. This is a planning aid only. Deferred can be combined with a month. Click an active shortcut again to clear it.
   - Current matches count mains, known feet and manholes once per asset. Missing lengths are flagged. The status chips reflect other filters before the status choice. Full fiscal-year saved totals remain separate. Earlier revisions are read-only and excluded from current counts. The list shows up to 500 matches, current first. CSV includes all matches. Filters do not change the map or schedule map export.
   - **Include local drafts** replaces a saved row with the local draft and adds draft-only assets. The workload CSV marks the source of each entry. This mode disables earlier revisions. Turn it off to return to saved-only results. Clear filters keeps this source choice. Use recovery JSON to reopen work.
   - **Navigation** Use Assets or Escape to return. Filters and search stay in place. Widen the list on larger screens. On phones Locate takes you to the map and Back to saved entries returns to the same card. Draft opens review and recovery.
   - **Plan colors on the map:** saved assets are colored by status; unsaved draft entries are dashed. Plan colors are hidden during exports.
   - **Fiscal year:** the chosen year is remembered across reloads in the same browser tab (sessionStorage).
   - **Download draft CSV** keeps an offline copy separate from the saved plan.
   - Display only: no schema or service change.
5. Branding: official City logo.svg (SHA-256 c9d1d2dd...0253) and shared colours.
6. Draft recovery
   - Download a recovery file after staging changes. Store the JSON file in an approved staff location. It includes account name, asset IDs and readable plan notes. Only staged entries are included. Browser reload, closing the tab, signing out or changing fiscal year can lose work since the last download. There is no automatic backup.
   - Sign in with the same account, select the same fiscal year, and use Review draft > Open recovery file. Check the date and count, then confirm. Review the restored entries. The file is a local working copy. A CSV cannot be opened as a draft.
   - Restore checks the loaded inventory, current saved revision and schedule fields. Changed or missing assets, duplicate keys, incompatible files and overlaps with your draft stop the entire import. Use a fresh tab for an overlapping draft. Keep the original file and consult GIS for conflicts.
   - Refresh data keeps compatible entries. If refresh fails or a drafted asset conflicts, the prior view remains and may be stale. Download your work before comparing.
   - Keep the read-only planner available while online saving is paused. Coordinate any rollback with the service owner. Earlier versions require different service settings.
7. History: 2026-12-03 R2 usability/tour source (Codex) configured for the hosted service by Claude Code. 2026-12-04 R8 saved-plan window (Claude Code; headless tests SavedUI 22/22 and R5UI 24/24). 2026-12-08 R9: Locate centres assets beside the open saved-plan window; singular wording fix. 2026-12-08 R10: save message uses singular/plural correctly ("1 change"); the pre-sign-in Help note says ArcGIS may ask you to Allow the planner in a new browser session. The gis.local route /Utilities/Collection/EARZ/beta/ now forwards here (EARZ-IIS-POINTER-R4-20261208). 2026-12-09 R11: the Audience line names the sign-in app by reference instead of quoting its ID, after an external scanner flagged that line as a "Bearer Token" (reviewed: a public app ID, no secret; nothing rotated).

December 22, 2026. Read-only planning and draft export during maintenance. Staff sign-in remains required.
December 23, 2026. Saved-plan selection is independent of route defaults. Online saving remains paused.

December 23, 2026. Schedule edits preserve fields per asset. Online saving remains paused.

December 23, 2026. Added local draft recovery. Online saving remains paused.

December 23, 2026. Saved plan cards share the asset sidebar. Online saving remains paused.

December 23, 2026. Added desktop workload filters and totals. Online saving remains paused.
