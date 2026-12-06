# Chess Vision Studio 1.0.0 (Chrome)
Extension Manifest V3, papan latihan dan review lokal. Tidak memiliki content script, host permission, capture tab, integrasi pertandingan aktif, atau auto-click. Impor gambar manual dan PGN selesai. Screenshot memakai CVRecognition dari Android; metadata FEN harus dikonfirmasi. Engine penuh Stockfish.js 19.0.1 single-thread WASM, bukan engine Android. Semua file engine dikemas saat build, tanpa unduhan runtime. Klasifikasi Brilian dan teknik adalah heuristik.

## Instal
Unduh artifact Chess_Vision_Chrome_V1.0.0, ekstrak ZIP, buka chrome://extensions, aktifkan Developer mode, Load unpacked, pilih folder yang berisi manifest.json. Klik ikon extension untuk membuka Studio. Tidak perlu Android APK. Versi ini tidak dipublikasikan ke Chrome Web Store.

## Build
Jalankan bash chrome-extension/build.sh dari root repo (Node/npm, internet untuk dependency, Python 3). Folder output dist/chess-vision-chrome. Paket mesin GPLv3; sumber sesuai versi dapat diambil dari metadata gitHead npm stockfish@19.0.1 dan URL repositori upstream yang dicatat saat build. File Copying.txt/metadata dibundel. Chess.js BSD-2-Clause. Sumber extension dalam branch ini.

## V1.1.0 Maximum Power
Full Stockfish 19.0.1 multi-thread WASM bundled alongside full single-thread fallback for browsers without cross-origin isolation. Default depth 40, 60 seconds, hardware threads capped at 32, 512 MB hash; adjustable up to depth 50, 120 seconds and 1024 MB. No ELO cap, Skill Level 20. Depth is a target, not guaranteed. Import a local HTML archive only when it contains one complete finished-game PGN in a pre or textarea element; no automatic website access. Build pinned to Ubuntu 24.04 for Chromium test. Artifact Chess_Vision_Chrome_V1.1.0.

## V1.2.0 Browser Analysis Panel
Click toolbar on https://www.chess.com/analysis (standalone, no URL parameters) then connect the analysis board. The extension uses an explicitly granted activeTab session, reads classes from the visible wc-chess-board, and places noninteractive markers on the same board. No wildcard host permission, no content scripts on game pages. Initial full FEN must be confirmed except standard starting position; later unique legal single-step transitions preserve metadata. For a completed game use Studio PGN import; direct review URL tied to a game ID is not enabled. Close panel to disconnect. DOM selector compatibility with live Chess.com site must be verified manually. Stockfish 19 settings are unchanged. Artifact Chess_Vision_Chrome_V1.2.0.

## V1.3.0 Computer practice
Allow exact /play/computer in addition to standalone /analysis. No wildcard access or player-v-player support. Two-ply unique legal reconstruction handles fast bot replies, including attachment shortly after the opening. Incremental Stockfish hint at completed MultiPV depth >=8, then deeper refinement and move grade. Unknown positions still require confirmed FEN. No automatic playing. Artifact Chess_Vision_Chrome_V1.3.0.

## V1.3.1 Named bot connection
Recognize dedicated named bot routes ending in -BOT (including Junior-BOT) on chess.com and www.chess.com. Keep the existing strict game-page exclusion. Prevent manual FEN confirmation before a stable board connection, expose missing board diagnostics, and continue analysis if tactical highlight fails. Test the opening 1.e4 e5 from the screenshot and named bot URL validation. Artifact Chess_Vision_Chrome_V1.3.1.

## V1.3.2 Bot route compatibility
Support bot aliases with or without -BOT suffix, including dots and underscores, and the documented /play/computer?bot= selector. Generic /play, multiplayer routes, game IDs, and ambiguous parameters remain excluded. Full Stockfish 19 and analysis settings unchanged. Artifact Chess_Vision_Chrome_V1.3.2.

## V1.3.3
Accept fresh=true and fresh=false on dedicated computer practice pages, including named bot paths and bot selector combinations. Reject duplicate and unrelated parameters. Add connection and hint progress diagnostics. Artifact Chess_Vision_Chrome_V1.3.3.

## V1.3.4
Restore bot-game FEN by replaying visible move-list SAN and checking exact board placement. Preserve last verified position if a transient snapshot is not reachable. Retry delayed move-list snapshots up to four times; unknown positions remain unanalysed until verified. DOM selectors are best-effort and require live-site validation. No change to page allowlist or Stockfish. Artifact Chess_Vision_Chrome_V1.3.4.

## V1.3.5
Move engine and verified practice session into a Chrome offscreen document (WORKERS reason). Side panel is a controller; closing it does not stop the session. Explicit Disconnect and unsupported navigation stop analysis. On-board grade badge for the latest verified bottom-side move, including pending, best, good, brilliant, mistakes and blunder; initial bounded grade then deeper refinement if time allows. Rapid moves may cancel pending analysis. Grade heuristics unchanged. One practice tab at a time. Artifact Chess_Vision_Chrome_V1.3.5. Browser integration requires testing.

## V1.3.6
Keep one warm Stockfish 19 worker per connected practice session. Cache same-depth MultiPV results for immediate grading of previously evaluated candidate moves; uncached moves receive a short (900 ms target) search before optional refinement. Preserve a short in-flight grade across fast bot replies, cancel obsolete hints, and serialize engine requests. Pointer hold and drag snapshots no longer invalidate a confirmed board; wait for release and a stable placement. Grade marker is suppressed if the moved piece is no longer on its destination. Timing depends on hardware; low-depth classifications are provisional. Existing page scope unchanged. Artifact Chess_Vision_Chrome_V1.3.6.

## V1.3.8
Based on V1.3.6, without the V1.3.7 archive route changes. Grade the latest verified move of each side independently using the same Stockfish scoring and bounded short search, shared engine/cache, and existing optional refinement. Display separate player/opponent results in the panel and badges on both destination squares while the corresponding pieces remain there. Hints remain bottom-side only. Existing URL allowlist, drag guard and offscreen session unchanged. Artifact Chess_Vision_Chrome_V1.3.8.

## V1.3.9
Independent opponent grading toggle, default OFF for lower CPU work. Player grading remains enabled by default. Disabled opponent grading excludes short and refinement search tasks, hides opponent badges and clears opponent grade text. Toggle is persisted locally and applies to the running offscreen session. No new engine instance or URL scope changes. Artifact Chess_Vision_Chrome_V1.3.9.

## V1.3.10
When enabled opponent grading returns mistake or blunder at depth >=8, highlight up to three immediate legal capture opportunities in the current verified position, using the existing local exchange estimate (minimum +100). Green dashed source, orange dashed target. No additional Stockfish search; clear on position change or disable. Capture estimates may miss tactical replies elsewhere and are not guaranteed material gains. URL scope unchanged.

## V1.3.11 experimental World Chess AI/Coach
Recognize World Chess UUID game routes only as candidates. Require visible non-rated status and dedicated Hint and Undo controls, plus compatible Chessground-style DOM with explicit board orientation and valid piece geometry. Recheck practice UI during the session; stop if it disappears or the game URL changes. Use existing Stockfish host and all settings; no additional engine or persistent host permissions. Unknown layouts fail closed with a diagnostic message. Actual World Chess DOM not inspected; synthetic browser fixture tests only. Artifact Chess_Vision_Chrome_V1.3.11.

## V1.3.12
Replace assumed Chessground tags with observed World Chess div.cg-board[data-cg-type=board], nested div.cg-piece[data-square], 0x88 square indexes, and rotated piece-layer orientation. Board coordinates no longer depend on pixels. Practice gate unchanged. Synthetic fixture matches supplied HTML structure and tests board rotation. Connect from the starting position for automatic FEN recovery; midgame recovery depends on verified move notation or complete manual FEN. Desktop training controls must be visible. Artifact Chess_Vision_Chrome_V1.3.12.

## V1.3.13
Compact Connect/Disconnect UI; settings and advanced analysis/FEN remain accessible in collapsible sections. Chrome commands Alt+Shift+C/D invoke the same gated connection and disconnect functions; shortcuts can be remapped in chrome://extensions/shortcuts. Hint output has independent arrow (default ON) and Indonesian TTS (default OFF) controls, can enable both, and reuses existing validated recommendations. Voice deduplicates identical consecutive recommendations and stops on position/session changes. TTS depends on available Chrome/system voices; no new Stockfish search. Existing URL and World Chess practice gates unchanged. Artifact Chess_Vision_Chrome_V1.3.13.

## V1.3.14
Voice replay key selectable in settings: Ctrl (default), F8, F9, or Off. On the connected practice board, tap and release the selected key to repeat the current validated bottom-side recommendation. Ignore chords, key repeats, typing fields and stale positions. Voice must be enabled; no new engine search. Existing practice gates unchanged. Artifact Chess_Vision_Chrome_V1.3.14.

## V1.3.15
Ignore repeat-key requests during speech, including keys pressed before speech ends and released afterward. Busy lock starts before TTS submission, releases on terminal events or errors, rejects concurrent replay requests, and never queues replay. Requires a TTS voice supporting the end event. Automatic recommendations and practice validation unchanged. Artifact Chess_Vision_Chrome_V1.3.15.

## V1.3.16
Use only identifiable Indonesian male voices exposed through Chrome TTS (Andika preferred, Ardi/Cahya or explicit male metadata if available). Settings include voice selector and refresh; no fallback to unidentified/female voices. Playback uses 0.95 rate, 0.85 pitch, full volume, retains required end event and replay busy lock. Install system Indonesian TTS if no compatible male voice appears. No Azure API integration or new engine. Artifact Chess_Vision_Chrome_V1.3.16.

## V1.3.17
Contextual Indonesian voice descriptions use the verified legal recommendation and SAN check/mate suffix. Identify the moving piece, captured piece and square (including en passant), actual king destination and rook origin for castling, and promotion type. Both automatic speech and repeat use the same formatter. Male voice selection, replay busy lock and practice URL checks remain unchanged. No additional engine search. Artifact Chess_Vision_Chrome_V1.3.17.

## V1.3.18
Browser-exposed Google male voices only, prefer Indonesian, otherwise English male with English speech. No Windows voice installation or external credentials. Coordinate/detail voice mode. Configure local keyboard (including bare modifiers), mouse buttons and wheel directions independently for connect/disconnect/repeat; first connect binds exact tab/document, disconnect retains binding until navigation, and inactive tabs/windows cannot trigger shortcuts. Browser-reserved inputs may not be delivered; native page clicks/scroll remain unchanged. Practice gates unchanged. Fixed check suffix fixture. Artifact Chess_Vision_Chrome_V1.3.18.

## V1.3.19
Always format announcement text in Indonesian in both detail and coordinate modes, regardless of selected Google male actor. Preserve the actor's native locale only for Chrome TTS routing; pronunciation may have a foreign accent. No new permissions, installation, or change to practice gates or page-local shortcuts. Artifact Chess_Vision_Chrome_V1.3.19.

## V1.3.20
Use browser-exposed Google Indonesian voices, prefer Google Bahasa Indonesia without requiring explicit gender metadata, exclude known male and non-Indonesian voices. No English fallback or Windows installation. Migrate legacy actor settings; native pitch/rate. Publish only the final validated search result, retain it for the current exact FEN/orientation across setting changes, reset on new board position or disconnect. Search time follows configured limits; no additional engine. Practice gates and local shortcuts unchanged. Artifact Chess_Vision_Chrome_V1.3.20.

## V1.3.21
Choose Realtime (default) for progressive validated recommendations, or Final for the completed validated recommendation locked to the current FEN/orientation. Both apply to arrow and Indonesian voice output. Choice persists; switching modes or changing engine resources/search limits invalidates the final lock. Practice gates and page-local shortcuts unchanged. Artifact Chess_Vision_Chrome_V1.3.21.

## V1.3.22
Adaptive mode waits for an initial validated result at depth min(configured depth,12), then publishes progressive updates; a completed result may be shown earlier if the search terminates. Realtime and Final remain separate. Reconnect retains the original bound page across disconnect, stops board polling before host shutdown, ignores stale async bridge responses and isolates events/paint by session token. Initial connection after page reload still requires the panel. URL/practice and focus checks unchanged. Artifact Chess_Vision_Chrome_V1.3.22.

## V1.3.23
Declare top-frame shortcut listeners on candidate practice URLs, initialized with saved settings before any analysis. First Connect can be triggered directly by the local shortcut, no manual connect/disconnect required. Side Panel handles local keyboard Connect/Disconnect independently, with active-tab/window and existing binding checks. Host permissions limited to the four Chess.com/World Chess origins; Chrome may require updated site access and reload of existing pages. Existing exact URL checks, World Chess practice probe, and no background/global shortcut behavior retained. Artifact Chess_Vision_Chrome_V1.3.23.

## V1.3.24
Read indexed Chess.com main-line nodes and selected notation from supplied markup, avoiding clocks. Read World Chess horizontal/vertical notation buttons by move index, separating notation from SVG figurines. Known pawn shapes are recognized; unknown figurines are resolved only through bounded legal replay with an exact unique board match, otherwise manual FEN is required. World Chess practice gate and Chess.com URL restrictions unchanged. Synthetic midgame fixture verifies history recovery. Artifact Chess_Vision_Chrome_V1.3.24.

## V1.3.25
Studio supports offline import of user-supplied finished Lichess history HTML (`i5d .col1-moves > app`, `qzm`, `z7yx`, final `.result-wrap`). Paste the copied HTML in Studio or import a saved HTML file. Require complete numbered main line and explicit final result, convert to PGN and use the existing legal replay validator; reject incomplete/malformed archives without changing the current position. No Lichess host permission, live DOM bridge, shortcut or overlay is added. Chess.com and World Chess practice behavior unchanged. Artifact Chess_Vision_Chrome_V1.3.25.

## V1.3.26
Offline Studio imports finished World Chess GameNotationTable HTML with indexed move buttons and explicit final score. Recognize supplied pawn, queen and knight SVG signatures; other unlabelled figures require a unique legal SAN match or PGN import. Ignore clocks, normalize Unicode score dashes, reject gaps, illegal/ambiguous moves and missing final results. No changes to live bridge, site permissions, shortcuts, or practice gates. Artifact Chess_Vision_Chrome_V1.3.26.

## V1.3.27
Connect and Disconnect resolve the currently focused supported-site tab rather than requiring the previous bound tab. Switching verified practice tabs releases the old session; Disconnect works from the supported domains. Lichess Connect opens offline Studio for finished-game archive review; no Lichess live board reading or analysis. Existing Chess.com and World Chess live practice gates remain unchanged. Browser smoke covers cross-tab transfer and disconnect from Lichess, with acknowledged shortcut settings and a headed virtual display. Remove redundant shortcut help text.

### Studio Auto Move
Optional local-board Auto Move uses a fresh validated Stockfish recommendation for the bottom side only. Defaults OFF each session; the opposite side is played manually. Stops on terminal positions, invalid results, toggle OFF, navigation away, undo/redo, reset, orientation changes and archive import. Never sends moves to an external site. Existing version and external bridge files are unchanged.

### Side Panel: local bot controls
Side Panel can control Auto Move only when the active tab is the extension's own Studio. Open local practice, select bottom side or opponent bot, then enable the checkbox. The engine moves only on the selected local side; the other side is manual. Controls send messages only to the exact active Studio tab and the Studio accepts messages only from its own extension panel. No external site board automation is added. The four existing bridge files are unchanged.

## V1.3.29 Mobile (Kribo Android)
Branch mobile targets the experimental Kribo ARM64 Chromium 160 build. Install the unpacked extension from a local copy of this branch through chrome://extensions (Developer mode); use the extension action popup, or extension Details/Options if the popup is unavailable. Studio remains available through the visible button. The extension tries the offscreen worker host first and falls back to an inactive extension tab if the API is unavailable. Do not close that host tab while an analysis session is in use. Android may suspend background tabs/processes; continuous operation is not guaranteed. Default engine settings are 2 threads (up to 4 available), 64 MB hash, depth 20 and 5 seconds; existing dynamic search limits and WASM isolation fallback still apply. Voice availability depends on Android TTS and browser support. No changes to external board automation, input dispatch, or site routes; use only offline analysis and permitted practice modes. Device installation, action popup, actual worker behavior, and site DOM compatibility must be validated on Kribo itself.

### Download without Actions artifact storage
The workflow validates the complete source ZIP locally. Download the mobile branch through https://github.com/atumbala29-del/project/archive/refs/heads/mobile.zip or use the exact commit ZIP link in the successful workflow summary. This archive includes all tracked extension assets; no additional build or artifact upload is needed. GitHub authentication is required because the repository is private.

## V1.3.30 Mobile floating controls
The full configuration remains in the extension popup. On supported computer practice pages, a small floating toggle expands into Play/Pause (Connect/Disconnect), Run (Auto Move), and Minimize. Green indicates an active control. Run requires a connected session. Minimizing only hides the controls; Disconnect stops the session. The controller shares the extension's saved settings, uses existing session/engine methods, and does not change input dispatch or the engine algorithm. The floating control is restricted to Chess.com computer practice, verified non-rated World Chess practice, and Lichess practice pages. It does not appear on live game IDs. Kribo device testing remains required.

## V1.3.31 Mobile practice input synchronization
For supported floating-control practice sessions, defer unsent recommendations during transient board states and request a fresh recommendation when the same board becomes stable. Track sent and confirmed positions separately; a dispatched input is never replayed automatically on an uncertain acknowledgement. Increase the normal move confirmation window from 1 to 3 seconds for these practice sessions. Show waiting, input uncertainty and engine failures in the floating control, with amber warning color. Existing move input sequence, promotion behavior, timing settings and strength mode are retained. Android runtime validation is still required.

## V1.3.32 Mobile URL parity
Restore review-dom-core.js byte-for-byte from main (b98ad99436bd33c634d58ba6e64d1150769a24f3). The floating controller uses the existing cvCandidateUrl and board checks rather than a separate URL allowlist. The connection and analysis logic on main are unchanged. Mobile settings, popup and diagnostics remain. Use the extension only in modes where assistance is permitted.

## V1.3.33 Mobile controller tab parity
The floating controller now resolves the sender tab with chrome.tabs.get and uses the main panel's cvCandidateUrl check. It no longer requires a second active-tab flag, exact MessageSender.url equality or an extra board probe before toggling the controls. Extension sender and top-frame validation are retained, as are the existing connect() checks and session binding. No URL core or engine changes. Actual Android runtime testing remains necessary.

## V1.3.34 Mobile search deadline recovery
The mobile analysis caller reserves up to 250 ms of the requested search budget when the absolute deadline is already exhausted by UCI setup, capped by the requested movetime. On an empty or failed recommendation, Auto Move analysis tries once more without the stale deadline, preserving the existing FEN validator, native ELO and position/session checks. A failed search can recreate the engine once; an empty search reuses the worker. This can add search latency but does not resend board inputs. No URL or host-permission changes. Runtime Android validation is still necessary.

## V1.3.35 Mobile lifecycle audit hardening
Restore service-worker session only if host, tab and board agree on the session identity. Store identity and configuration in storage.session where supported, not pending inputs. Lost sessions are reported instead of silently activating automation. Host and board must acknowledge connection; board messages have a timeout. Health checks report unavailability without repeatedly restarting a healthy host. Engine initialization retries once; failed workers are terminated. Panel polling is read-only, and host effective settings use a separate storage key. Main CPU-thread choice range and shortcut visibility are restored; lightweight mobile defaults remain. HUD polling resumes after page restoration. URL core, permissions, native ELO and board input sequence unchanged. Connect then Run and duplicate-input protection retained. Runtime Android validation is required.

Follow-up lifecycle review: a health check distinguishes recovery-in-progress from a disconnected session, read-only polls do not create an engine host, and the floating controller has a bounded UI wait. No input is automatically retried when the response is uncertain.
