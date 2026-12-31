# Content Suite Studio — Projekt- & Ausführungs-Protokoll

Lokales, node-basiertes KI-Workflow-Studio (React Flow + Vite + Zustand) mit direkter **Human-in-the-Loop-Ausführung über Antigravity**.

---

## 1. Design-System & Entscheidungen

- **Farbwelt:** Studio Dark (Default) + Architectural Light Toggle (`[data-theme="light"]`).
- **Primärfarbe (`--color-primary-300`):** Signal-Amber / Kupfer (`hsl(28, 82%, 58%)`).
- **Typografie (100 % self-hosted WOFF2 via `@fontsource-variable/*`, null externe CDNs):**
  - Display / UI: `Space Grotesk Variable`
  - Body: `DM Sans Variable`
  - Ports / Code / JSON: `JetBrains Mono Variable`
- **Density:** `Dense` (`design_concept.md` §3 — für Tools/Dashboards).
- **Icons:** 100 % Inline-SVG (`src/components/Icons.tsx`).
- **Motion:** `t-*` Primitives (`src/styles/motion.css`) mit `@media (prefers-reduced-motion: reduce)`.
- **UX-Prioritäten:** Doherty & Feedback Loops, Recognition over Recall (Presets + Port-Labels), Progressive Disclosure (Inspector-Panel), Von Restorff (1 Haupt-CTA), Jakob (`Strg+Z` / `Esc`).

---

## 2. Antigravity Execution Protocol (Wenn der User das OK gibt)

- **Projekt-Deep-Links (`?workspace=<id>`):** Wenn der User einen kopierten Projekt-Link schickt (z. B. `http://localhost:5173/?workspace=modelshoots-myasrubv` oder `https://typo-t.github.io/contentsuite/?workspace=...`), identifiziere das Zielprojekt direkt über `<id>` in `workspaces/index.json` (und zugehörige Assets in `library/index.json`) und arbeite gezielt in diesem Workspace.

Wenn der User im Chat sagt **„OK, führ workflows/active.json aus“** (oder ähnlich):

1. **Einlesen:** Lies `workflows/active.json` vollständig ein.
2. **Run initialisieren:** Erstelle `runs/latest.json` mit:
   - `runId`: z. B. `run-YYYYMMDD-HHMMSS`
   - `status`: `"RUNNING"`
   - Alle Nodes in `nodes` initial auf `{ "status": "QUEUED" }`.
3. **Topologische Ausführung (`executionWaves`):**
   - Arbeite jede Wave in `executionWaves` nacheinander ab (unabhängige Nodes innerhalb einer Wave können parallel laufen).
   - Setze vor jedem Node dessen Status in `runs/latest.json` auf `"RUNNING"` (das Frontend zeigt dies sofort live per SSE an!).
   - **Node-Typen & Tools:**
     - `textInput`: Übernimmt `config.text`, `config.contentPillar`, `config.audience` als `textOutput` → `"SUCCESS"`.
     - `imageInput`: Übernimmt `config.imagePath` / `config.imageUrl` als Referenzbild → `"SUCCESS"`.
     - `imageBatch`: Enthält `config.batchImages` (Array aus `{ id, url, path, name }`). Nachfolgende `imageGenerate`/`llmText`-Nodes werden **für jedes Bild in `batchImages` nacheinander** (bei `batchMode: "sequential"`) ausgeführt. Aktualisiere währenddessen `progressLabel: "Bild X/N"` in `runs/latest.json` und sammle alle erzeugten Bild-URLs in `imageUrls: [...]` (die Bridge archiviert automatisch jedes einzelne Ergebnis in die Library!).
     - `faceLock`: Analysiert jedes einzelne Foto aus `in-image` per Vision auf exakte Gesichts-Abstände (Augenabstand, Nase→Lippe, Kiefer, Brauen) und natürliche Links/Rechts-Asymmetrien + Anti-Beautification (`perImageSpecs`) und reicht Bilder + individuelle Gesichts-Specs 1:1 an `imageGenerate` weiter.
     - `realismControl`: Kompiliert `grainLevel`, `motionBlur`, `skinDetail`, `lightingStyle`, `expressionStyle` und `lensProfile` in eine präzise englische Anti-AI-Slop-Fotografie-Direktive (`textOutput`), die direkt in `imageGenerate` oder `frameSequence` einfließt.
     - `webResearch`: Nutzt `search_web` mit `config.query` (oder verbundenem Text-Input) → schreibt kompakte Fakten-Zusammenfassung in `textOutput` → `"SUCCESS"`.
     - `llmText`: Verarbeitet alle verbundenen Upstream-Inputs gemäß `config.instruction`, `config.tone`, `config.outputFormat` → schreibt fertigen Text in `textOutput` → `"SUCCESS"`.
     - `imageGenerate`: Nutzt den `image-generator` Subagent (Nano Banana) mit kombiniertem Prompt (`config.prompt` + Upstream-Text + `config.stylePreset` + `config.brandColorHint` + `config.aspectRatio` + optionalem Upstream-Referenzbild aus `uploads/`). Kopiere das erzeugte Bild nach `runs/<runId>/<nodeId>.png` (oder `.webp`/`.jpg`) und trage `imageUrl` sowie `imagePath` ein → `"SUCCESS"`.
     - `styleReview`: Visuelles Audit + Prompt-Injektion + Multi-Runden-Loop:
       1. Lies das verbundene Ergebnis-Bild (und optional Stil-Referenzbild) per `read_file` ein und bewerte es anhand von `config.reviewCriteria`.
       2. Schreibe konkrete Style-Optimierungen in `textOutput` und den verbesserten Haupt-Prompt in `injectedPrompt` sowie in Top-Level `runs/latest.json → promptInjections[config.injectTargetNodeId] = "<verbesserter Prompt>"` (das Studio injiziert ihn sofort live in den Ziel-Node!).
       3. Wenn `config.reviewRounds > 0` (1–3 Runden): Starte danach automatisch `config.reviewRounds` Optimierungs-Runden (jeweils neu rendern mit dem injizierten Prompt → erneut visuell reviewen → weiter verfeinern) und speichere alle Runden-Bilder in `imageUrls: [...]` (so landen alle Runden zum Vergleichen in der Library!).
     - `aiSelector`: Wird topologisch nach abgeschlossenem `styleReview` getriggert. Lies alle verbundenen Output-Bilder (`in-gallery`) sowie die Stil-Referenz (`in-ref`) und die Review-Notizen (`in-review`) ein, wähle visuell die besten `config.selectTopK` Shots gemäß `config.selectionCriteria` aus und gib sie als `imageUrl` / `imageUrls` + kompakte Begründung (`textOutput`) an nachfolgende Nodes (z. B. `frameSequence`, `figmaPush`, `outputGallery`) weiter.
     - `frameSequence`: Erzeugt über Nano Banana eine konsistente Keyframe-Sequenz (`config.frameCount` Frames: Start-Frame, optionale Zwischen-Frames, End-Frame) basierend auf `in-start`, optional `in-end` und `config.transitionPrompt` / `in-prompt` im Format `config.aspectRatio`. Speichert alle Keyframes in `imageUrls: [...]` (ideal für Video-Generatoren wie Kling/Veo oder Carousels).
     - `videoReview`: Wenn `config.reviewEnabled === false`, wird der Baustein übersprungen (`summary: "Übersprungen (ausgeschaltet)"`). Wenn aktiviert: prüft alle Keyframes visuell auf Pacing (`≤ config.maxDurationSec` Sekunden), Identitätstreue, Übergänge & Action-Dynamik, injiziert Optimierungen in `config.injectTargetNodeId` und führt `config.reviewRounds` Optimierungs-Zyklen aus.
     - `groupBox`: Rein visuelles Gruppierungs-/Annotations-Element auf dem Canvas (wird bei der Ausführung ignoriert).
     - `outputGallery`: Sammelt die Ergebnisse aller verbundenen Upstream-Nodes (`textOutput` + `imageUrl`) als finales Lieferpaket → `"SUCCESS"`.
     - `figmaPush`: Überträgt verbundene Bilder/Texte automatisch in das angegebene Figma-Projekt (`config.figmaFileKey`, optional `config.figmaNodeId`):
       - Bilder via `figma_figma` MCP `upload_assets` (bei `figmaMode === "fill-target"` und vorhandenem `figmaNodeId` als Fill auf diesen Node, sonst als neuer Frame auf der Seite; `scaleMode` aus `config.figmaScaleMode`).
       - Falls Text verbunden ist oder ein benannter Frame angelegt werden soll: zusätzlich `figma-use` Skill laden und per `use_figma` platzieren.
       - Ergebnis-Link + Bestätigung in `textOutput` / `summary` schreiben → `"SUCCESS"`.
4. **Abschluss:** Setze `runs/latest.json` Top-Level `status` auf `"SUCCESS"` (oder `"ERROR"` falls ein Node fehlschlug, inkl. konkreter `error`-Meldung am betroffenen Node).
