# Chess Vision V2.3.6 — Verified Android Build Pipeline

- Removed dependence on the handwritten DEX generator that produced `VerifyError`-prone Android packages in V2.3.2–2.3.4.
- Kept the native Java `MainActivity` and `StockfishHost` implementation introduced in V2.3.5.
- Added defensive WebView startup handling and explicit JavaScript error logging.
- Added `CV_UI_LOAD_COMPLETE` and `CV_ENGINE_MANAGER` markers for runtime verification.
- Added a special Android UCI diagnostic entry that checks `uci`, `isready`, and `go movetime` against a real Stockfish process and logs `CV_UCI_SELFTEST_PASS` or failure.
- Added CI x86_64 Android emulator smoke tests before building the final ARM64-only APK.
- Compiles Stockfish 19 using Android NDK PIE, not the incompatible upstream ET_EXEC archive binary.
- Updated application ID to `com.chessvision.mobile.v236` so installation does not conflict with older failing builds.
- Preserved the original Kestrel V2.2 source and tactical tests.
- **No prebuilt APK is claimed; the remote build workflow has not run in this environment.**

## V2.3.9
- Adaptive Stockfish search with exact-score / PV stability, fixed-time alternative, forced legal move shortcut, dark graphite UI. Maximum remains a ceiling; no engine fallback or synthetic move.

## V2.3.10
- Preserve the last selected engine and UCI preferences across process restarts.
- Defer native Stockfish startup until a search is needed, with no silent fallback.
- Build directly from the tracked source; add engine persistence regression tests.

## V2.4.0 Floating Vision Preview
- Add optional user-permissioned native floating review launcher, movable and dismissible, with a foreground notification.
- Reuse existing local still-image board recognition, theme calibration, orientation selection, and manual position review.
- No continuous capture, accessibility service, live external-game assistance or automatic external moves. Review completed games or offline practice screenshots only.
- Preserve V2.3.10 engines and persistence tests. Preview workflow does not prune prior APK artifacts.

## V2.4.1 Floating Vision Recognition
- Offline screenshot recognition: adaptive background removal, separate occupancy, connected component filtering, normalized contours and horizontal/vertical profiles, alignment-tolerant template matching, luminance-based comparison and uncertain candidates.
- Store up to four named starting-position calibration profiles. Recalibrate old profiles. Explicitly confirm orientation, turn and manual review before importing; no silent removal of occupied but uncertain squares.
- Synthetic regression checks for pawn/bishop/queen, white/black, background changes, alignment, empty and ambiguous squares. Real external themes require device validation; no accuracy guarantee.

## V2.4.2 Orientation + Offline Practice
- Screenshot preview follows selected source orientation; rotate changes display only and keeps canonical squares/FEN intact.
- Corrections and uncertainty indicators map to canonical squares for both orientations. Source orientation preference persists; changing it invalidates old recognition.
- Keep existing V2.4.1 calibration profiles. Import a verified position for manual review or offline play as White/Black against the selected existing engine. The user plays with internal tap-source/tap-target or drag; no external app input.
- Orientation regression checks and UI mapping tests.

## V2.4.3 Screen Capture + Practice Tap
- Add explicit Android MediaProjection consent, foreground notification and local in-memory latest-frame capture (2 FPS processing cap).
- Floating capture panel freezes the current frame for user-directed source/target selection, preview and confirmation; optional screenshot transfer to existing offline review.
- Accessibility gesture service sends a confirmed pair only to the same active application window, checks package and screen size before each tap, and stops on cancellation. No automatic engine-driven external gameplay or continuous tap loop.
- Preserve recognition profiles and orientation fixes; Android device permission and gesture tests still required.

## V2.4.4 Install Recovery
- New app ID com.chessvision.mobile.v244 allows parallel installation beside v2.4.3 and older builds; old private data is not automatically migrated.
- Universal ARM64+x86_64 APK; check package metadata and signing fingerprint; test the actual distributed APK by installing the x86 build and updating to the universal build, then smoke testing.
- Optional repository signing secrets (CV_KEYSTORE_BASE64, CV_KEYSTORE_PASSWORD, CV_KEY_ALIAS, CV_KEY_PASSWORD). Development key cached on this branch; cache eviction or changing key still requires migration. Never use development signing for production.
- Local calibration backup/restore with format validation, and existing manual capture review retained.

## V2.4.5 Simple Vision Workflow
- Keep v2.4.4 package ID, signing cache key, and profile storage schema. Start, Stop, Settings replace scattered menu commands.
- Last theme and orientation reused. Tap LIVE defaults to taking a fresh frame and ending capture for offline review; automatic crop/classification after explicit review when orientation is known. Confirm position before importing. Optional manual practice panel remains in advanced settings.
- Avoid duplicate capture consent while an active session exists; Android consent remains required for new sessions. No engine-driven external gameplay.

## V2.4.6 External Offline Practice
- Separate opt-in Practice Board APK, started from Chess Vision with current FEN and chosen automated side; signature-protected explicit launch. Dedicated offline JS engine plays legal moves, human controls other side; Start/Stop/Reset/Rotate. No coordinate calibration, Accessibility or screen capture needed for companion gameplay. No third-party competitive application automation.
- Existing main app ID and calibration keys retained. Companion uses original JS engine, not Stockfish/Kestrel. CI checks both signing identities, installs both APKs and verifies the main smoke test; physical gameplay still requires testing.

## V2.4.7 Move Quality Analysis
- Local per-move quality grades on main app and offline companion: destination badge, latest player summary, history and optional toggle. Categories Brilliant, Best, Excellent, Good, Interesting, Forced, Inaccuracy, Mistake, Blunder, pending/unrated.
- Same-depth comparison up to 3 plies with limited tactical extension. Independent background JS worker, conservative sacrifice heuristic. Approximate estimates, not official Chess.com labels; gameplay engine unchanged. Main package, data keys and signing settings retained. Companion 1.0.1 uses offline Blob worker.

## V2.4.8 Analisis Stockfish Indonesia
- Native Stockfish 19 process independent of gameplay, with 1 thread and 32 MB hash. Select target depth 8–30 and total search time 2–60 seconds. Compare scores at highest common completed depth; report actual depth and target. Indonesian labels and explanations. Brilian remains a heuristic, not official Chess.com scoring.
- Remove Floating Vision overlay, MediaProjection, external tap and Accessibility service/permissions from main app. Retain offline screenshot import and calibration backup plus offline companion.
- Keep main and companion package IDs and signing settings. Both APKs include native engine. Main emulator smoke verifies native grading on a mate-in-one.

## V2.4.9 Kesempatan terlewat
- Separate post-move opportunity annotation: forced mate, defensive escape, gaining advantage, material gain in validated principal variations, rescue, and increasing advantage. Priority critical/high/medium, actual versus best evaluation, legal SAN variation and history. Same-depth Stockfish evidence; material claim limited to demonstrated variation, not a guaranteed win. No live external assistance.

## V2.5.0 Review Visual Kesempatan
- Review missed moves on an independent, read-only board reconstructed from pre-move FEN and legally validated Stockfish PV. Source blue, capture victim red, destination green, arrow teal; support en passant, both orientations, previous/next, jump to first own capture and direct variation buttons.
- Show the piece and square names in Indonesian and keep review in new analysis history. Older history without review data stays textual. Capture means the variation contains a legal capture, not necessarily a free or guaranteed material win. Main and companion package IDs/signing retained; both build outputs retained.

## V2.5.1 Saran Langkah Sisi Bawah
- Automatic Stockfish 19 recommendation on the main local board only when the side to move is at the bottom and is not under automatic bot control. Orienting the board changes eligibility, and stale searches are cancelled on position/setting changes. One teal arrow, highlighted source/destination, SAN, current evaluation, actual depth and short validated variation in Indonesian. No automatic execution.
- Default enabled, 3-second hint search; independent time setting, shared target grading depth. Separate one-thread 16 MB Stockfish instance; no changes to gameplay or grading engine. Companion remains V1.0.4. Added native hint smoke test.

## V2.5.2 Saran Brilian
- Bottom-side local Stockfish hints now use MultiPV 2 at the existing time budget. Candidate Brilliant requires actual depth >=12, legal second option, score >=+0.25, gap >=0.50, accepted minor/major piece sacrifice in validated PV, at least two pawns of material deficit sustained through the next own move, and nontrivial alternatives. Label remains heuristic, not a guarantee or official Chess.com classification.
- Teal !! badge, blue arrow, Indonesian explanation, and read-only sacrifice variation preview. If evidence is incomplete, show ordinary best suggestion; no automatic move. Existing bottom-side guard and cancellation unchanged. Main package/signing preserved.

## V2.5.3 Pelatih Taktik
- Local bottom-side tactical learning with independent switches for opponent threats and tactical patterns. Detect checks, hypothetical mate-in-one, undefended/losing-exchange targets, fork, absolute/relative pin, skewer, and newly opened slider attacks after the current hint. Use existing hint results only, no additional Stockfish process.
- Tap present patterns to mark attacker blue and target red. Future patterns use read-only review of the proposed move. Geometric patterns and static exchanges are heuristic, hypothetical opponent moves are not predictions. Other roadmap phases not implemented in this release.

## V2.5.3.1 Perbaikan Deteksi Teknik
- Keep tactical panel visible on either turn, during bot search, and after game completion when enabled. Show explicit active/empty state instead of hiding. Independently scan legal bottom-side candidate moves for new patterns even with hints off; rank Stockfish-matched candidates first when available. Review the last legal played move on either side using stored undo position. Preview future patterns on a separate board after the move with target/source marks. Pattern detection remains heuristic; no extra engine process. Preserve settings and package ID.

## V2.5.3.2 Undo Redo Toolbar
- Replace main toolbar with four icon-only controls: left arrow Undo, right arrow Redo, lightbulb Analysis, original rotate icon. Edit board remains in menu; accessible labels and titles retained.
- Redo restores the exact group removed by Undo (normally one ply in manual play, two in bot matches). Validate starting and ending FEN and each move, preserve completed analysis entries, rebuild previous move, persist redo groups, invalidate on new branch/new game/import/editor apply. Suspend automatic bot play while redo remains available. Bot time bank is not rewound. No new engine.
