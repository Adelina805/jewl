(() => {
  "use strict";

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d", { alpha: true });
  const stage = document.querySelector(".stage");
  const benchImg = new Image();
  benchImg.decoding = "async";
  benchImg.src = "marble.webp";
  const woodImg = new Image();
  woodImg.decoding = "async";
  woodImg.src = "wood.webp";
  const thicknessInput = document.getElementById("thickness");
  const thicknessValue = document.getElementById("thickness-value");
  const sizeBtn = document.getElementById("size-btn");
  const sizeBtnLabel = document.getElementById("size-btn-label");
  const sizePanel = document.getElementById("size-panel");
  const sizePresetsEl = document.getElementById("size-presets");
  const layersSplit = document.getElementById("layers-split");
  const layersBtn = document.getElementById("layers-btn");
  const layersPanel = document.getElementById("layers-panel");
  const layersList = document.getElementById("layers-list");
  const layersAddBtn = document.getElementById("layers-add");
  const layersBgSwatch = document.getElementById("layers-bg-swatch");
  const toastEl = document.getElementById("toast");
  const aboutBtn = document.getElementById("about-btn");
  const aboutLayer = document.getElementById("about-layer");
  const aboutPanel = document.getElementById("about-panel");
  const aboutCloseBtn = document.getElementById("about-close");
  const aboutPhoto = document.getElementById("about-photo");
  let aboutOpen = false;
  const undoBtn = document.getElementById("undo");
  const redoBtn = document.getElementById("redo");
  const deleteBtn = document.getElementById("delete");
  const duplicateBtn = document.getElementById("duplicate");
  const clearBtn = document.getElementById("clear");
  const downloadBtn = document.getElementById("download");
  let clearArmed = false;
  let clearArmTimer = 0;
  const CLEAR_ARM_MS = 3500;
  const dock = document.querySelector(".dock");
  const dockExpandHit = document.getElementById("dock-expand-hit");
  const selectBtn = document.getElementById("tool-select");
  const metalBtn = document.getElementById("tool-metal");
  const glassBtn = document.getElementById("tool-glass");
  const eraseBtn = document.getElementById("tool-erase");
  const metalSplit = document.getElementById("metal-split");
  const glassSplit = document.getElementById("glass-split");
  const metalLibrary = document.getElementById("metal-library");
  const glassLibrary = document.getElementById("glass-library");
  const eraseCursorEl = document.getElementById("erase-cursor");
  let dockCompact = false;
  let dockExpandedWidth = 0;
  let dockWidthClearTimer = 0;
  let dockWidthClearHandler = null;
  let dockSwipe = null;
  /** Ignore ghost clicks after swipe/tap expand until this time (ms, performance.now). */
  let dockClickSuppressUntil = 0;
  const DOCK_SWIPE_PX = 36;
  const DOCK_CLICK_SUPPRESS_MS = 350;

  const SIZE_MIN = 1;
  const SIZE_MAX = 100;
  /** Dot diameters (CSS) for the four presets, small → large. */
  const SIZE_PRESET_DOTS = ["0.28rem", "0.42rem", "0.58rem", "0.78rem"];
  const SIZE_PRESETS = [5, 10, 20, 40];

  /** @typedef {{x:number,y:number}} Pt */
  /** @typedef {{id:number, kind: "silver"|"glass", color: string, points: Pt[], width: number, layerId: number}} Stroke */
  /** @typedef {{id:number, name:string, visible:boolean}} DocLayer */

  const MAX_EDITABLE_LAYERS = 10;
  const DEFAULT_BACKGROUND_COLOR = "#f4f4f2";
  const LAYER_THUMB_CSS = 34;

  // Metal palette. Tints shade the chrome (light = highlight, deep = recess).
  // Library grid (3 cols) order: gold, rose gold, custom / silver, dark gray, black.
  const METAL_PRESETS = [
    { id: "gold", name: "Gold", light: "#fff6d8", deep: "#b8892a" },
    { id: "rose", name: "Rose gold", light: "#ffe8e2", deep: "#b57666" },
    { id: "silver", name: "Silver", light: "#f4f6f8", deep: "#7a8794" },
    { id: "dark-gray", name: "Dark gray", light: "#8a8e96", deep: "#3a3e46" },
    { id: "black", name: "Black", light: "#4a4a4e", deep: "#0a0a0c" },
  ];
  const DEFAULT_METAL_PRESET = "silver";

  // Sea-glass palette. Tints are sRGB; "light" is the thin/frosted tone, "deep" the thick body.
  // Library grid (3 cols) order: green, amber, custom / pale blue, white, deep blue.
  const GLASS_COLORS = [
    { id: "deep-green", name: "Deep green", light: "#5aaa72", deep: "#0f4a28" },
    { id: "amber", name: "Amber", light: "#c99858", deep: "#5c3010" },
    { id: "pale-blue", name: "Pale blue", light: "#c5ebe8", deep: "#4fa8a8" },
    { id: "white", name: "White", light: "#f6f8f8", deep: "#c2ced2" },
    { id: "deep-blue", name: "Deep blue", light: "#4a78c8", deep: "#122f78" },
  ];
  const DEFAULT_GLASS_COLOR = "pale-blue";
  const hexToRgb = (h) => [
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  ];
  const rgbToHex = (r, g, b) => {
    const to = (x) =>
      Math.max(0, Math.min(255, Math.round(x * 255)))
        .toString(16)
        .padStart(2, "0");
    return `#${to(r)}${to(g)}${to(b)}`;
  };
  /** Derive frosted light/deep pair from a single picked hex (deep ≈ color, light toward white). */
  function tintPairFromHex(hex) {
    const deepRgb = hexToRgb(hex);
    const lightRgb = deepRgb.map((c) => c + (1 - c) * 0.58);
    return {
      id: hex,
      name: "Custom",
      light: rgbToHex(lightRgb[0], lightRgb[1], lightRgb[2]),
      deep: hex,
      lightRgb,
      deepRgb,
    };
  }
  const isCustomHex = (id) => typeof id === "string" && /^#[0-9a-fA-F]{6}$/.test(id);

  function hexToHsv(hex) {
    const [r, g, b] = hexToRgb(hex);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return { h: h * 360, s: max === 0 ? 0 : d / max, v: max };
  }

  function hsvToHex(h, s, v) {
    const hh = ((h % 360) + 360) % 360;
    const c = v * s;
    const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
    const m = v - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (hh < 60) [r, g, b] = [c, x, 0];
    else if (hh < 120) [r, g, b] = [x, c, 0];
    else if (hh < 180) [r, g, b] = [0, c, x];
    else if (hh < 240) [r, g, b] = [0, x, c];
    else if (hh < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return rgbToHex(r + m, g + m, b + m);
  }

  for (const c of GLASS_COLORS) {
    c.lightRgb = hexToRgb(c.light);
    c.deepRgb = hexToRgb(c.deep);
  }
  for (const c of METAL_PRESETS) {
    c.lightRgb = hexToRgb(c.light);
    c.deepRgb = hexToRgb(c.deep);
  }
  const glassColorById = (id) => {
    if (isCustomHex(id)) return tintPairFromHex(id.toLowerCase());
    return (
      GLASS_COLORS.find((c) => c.id === id) ||
      GLASS_COLORS.find((c) => c.id === DEFAULT_GLASS_COLOR)
    );
  };
  const metalPresetById = (id) => {
    if (isCustomHex(id)) {
      const pair = tintPairFromHex(id.toLowerCase());
      return {
        id: pair.id,
        name: "Custom",
        light: pair.light,
        deep: pair.deep,
        lightRgb: pair.lightRgb,
        deepRgb: pair.deepRgb,
      };
    }
    return (
      METAL_PRESETS.find((c) => c.id === id) ||
      METAL_PRESETS.find((c) => c.id === DEFAULT_METAL_PRESET)
    );
  };
  let glassColor = DEFAULT_GLASS_COLOR;
  /** Last custom hex; strokes store the hex directly in `color`. */
  let customGlassHex = "#c45a7a";
  /** Last custom metal hex; strokes store the hex (or preset id) in `color`. */
  let customMetalHex = "#c45a7a";
  let metalPreset = DEFAULT_METAL_PRESET;
  /** @type {HTMLElement | null} */
  let colorPickerEl = null;
  /** @type {null | "metal" | "glass"} */
  let colorPickerTarget = null;
  /** @type {{h:number,s:number,v:number}} */
  let pickerHsv = { h: 340, s: 0.55, v: 0.77 };

  /** @type {Stroke[]} */
  let strokes = [];
  /** @type {Stroke | null} */
  let activeStroke = null;
  /** @type {number | null} */
  let selectedId = null;
  let nextStrokeId = 1;
  let nextLayerId = 2;
  /** @type {Stroke | null} */
  let strokeClipboard = null;

  /** Editable layers, bottom → top (last renders in front). */
  /** @type {DocLayer[]} */
  let layers = [{ id: 1, name: "Layer 1", visible: true }];
  let activeLayerId = 1;
  let backgroundColor = DEFAULT_BACKGROUND_COLOR;
  let backgroundPickerHistoryPushed = false;
  let toastTimer = 0;
  /** @type {null | {layerId:number, startY:number, fromIndex:number}} */
  let layerDrag = null;
  /** ⋯ button currently armed as a red trash confirm. */
  /** @type {null | {btn: HTMLButtonElement, layerId: number}} */
  let armedLayerDelete = null;
  const LAYER_MORE_ICON =
    `<span class="layers-more-glyph" aria-hidden="true">⋯</span>`;
  const LAYER_TRASH_ICON =
    `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  /** @type {{strokes: Stroke[], selectedId: number|null, layers: DocLayer[], activeLayerId: number, backgroundColor: string}[]} */
  let undoStack = [];
  /** @type {{strokes: Stroke[], selectedId: number|null, layers: DocLayer[], activeLayerId: number, backgroundColor: string}[]} */
  let redoStack = [];
  /** @type {"draw"|"select"|"erase"} */
  let tool = "draw";
  /** @type {"metal"|"glass"} */
  let material = "metal";
  /** @type {null | "metal" | "glass" | "size" | "layers"} */
  let openLibrary = null;
  /** Remembered brush sizes for metal draw, glass draw, and eraser. */
  let sizes = { metal: 10, glass: 10, eraser: 10 };
  let thickness = Number(thicknessInput.value) || 10;
  let dpr = 1;
  let width = 0;
  let height = 0;

  /** @type {null | {kind: string, start: Pt, origin: object, last: Pt, strokeId?: number, moved?: boolean, erased?: boolean}} */
  let drag = null;
  /** @type {Pt | null} */
  let eraseCursor = null;

  function cloneLayers(list) {
    return list.map((l) => ({ id: l.id, name: l.name, visible: l.visible }));
  }

  function cloneStrokes(list) {
    return list.map((s) => ({
      id: s.id,
      kind: s.kind,
      color: s.color,
      width: s.width,
      layerId: s.layerId,
      points: s.points.map((p) => ({ x: p.x, y: p.y })),
    }));
  }

  function snapshot() {
    return {
      strokes: cloneStrokes(strokes),
      selectedId,
      layers: cloneLayers(layers),
      activeLayerId,
      backgroundColor,
    };
  }

  function pushHistory() {
    undoStack.push(snapshot());
    if (undoStack.length > 80) undoStack.shift();
    redoStack = [];
    syncChrome();
  }

  function applySnapshot(state) {
    strokes = cloneStrokes(state.strokes);
    selectedId = state.selectedId;
    layers = cloneLayers(state.layers && state.layers.length ? state.layers : [{ id: 1, name: "Layer 1", visible: true }]);
    activeLayerId = state.activeLayerId ?? layers[layers.length - 1].id;
    backgroundColor = state.backgroundColor || DEFAULT_BACKGROUND_COLOR;
    if (!layers.some((l) => l.id === activeLayerId)) {
      activeLayerId = layers[layers.length - 1].id;
    }
    if (selectedId != null && !strokes.some((s) => s.id === selectedId)) {
      selectedId = null;
    }
    nextLayerId = Math.max(nextLayerId, ...layers.map((l) => l.id + 1));
    syncChrome();
    syncLayersPanel();
    markAllDirty();
    render();
  }

  function undo() {
    if (activeStroke) {
      markDirty(activeStroke.kind);
      activeStroke = null;
      drag = null;
      render();
      return;
    }
    if (undoStack.length === 0) return;
    redoStack.push(snapshot());
    applySnapshot(undoStack.pop());
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(snapshot());
    applySnapshot(redoStack.pop());
  }

  function syncChrome() {
    const hasContent = strokes.length > 0 || !!activeStroke || layers.length > 1;
    undoBtn.disabled = undoStack.length === 0 && !activeStroke;
    redoBtn.disabled = redoStack.length === 0;
    const canDelete = selectedId != null && tool === "select";
    deleteBtn.disabled = !canDelete;
    deleteBtn.hidden = !canDelete;
    duplicateBtn.disabled = !canDelete;
    duplicateBtn.hidden = !canDelete;
    clearBtn.disabled = !hasContent;
    if (!hasContent) disarmClearConfirm();
  }

  function closeColorPicker() {
    colorPickerTarget = null;
    backgroundPickerHistoryPushed = false;
    if (colorPickerEl) {
      colorPickerEl.hidden = true;
      colorPickerEl.classList.remove("is-layers-bg");
      colorPickerEl.style.bottom = "";
    }
  }

  function closeLibraries() {
    closeLayerMenus();
    if (openLibrary == null && colorPickerTarget == null) return;
    openLibrary = null;
    metalLibrary.hidden = true;
    glassLibrary.hidden = true;
    metalBtn.setAttribute("aria-expanded", "false");
    glassBtn.setAttribute("aria-expanded", "false");
    sizePanel.hidden = true;
    sizeBtn.setAttribute("aria-expanded", "false");
    layersPanel.hidden = true;
    layersBtn.setAttribute("aria-expanded", "false");
    closeColorPicker();
  }

  function syncAboutPhoto() {
    if (!aboutPhoto) return;
    const wrap = aboutPhoto.closest(".about-photo");
    const showFallback =
      !aboutPhoto.getAttribute("src") ||
      (aboutPhoto.complete && aboutPhoto.naturalWidth === 0);
    if (wrap) wrap.classList.toggle("is-fallback", showFallback);
  }

  function openAbout() {
    if (!aboutLayer || aboutOpen) return;
    closeLibraries();
    aboutOpen = true;
    aboutLayer.hidden = false;
    if (aboutBtn) aboutBtn.setAttribute("aria-expanded", "true");
    syncAboutPhoto();
    if (aboutPanel) aboutPanel.focus();
  }

  function closeAbout(opts) {
    if (!aboutLayer || !aboutOpen) return;
    aboutOpen = false;
    aboutLayer.hidden = true;
    if (aboutBtn) aboutBtn.setAttribute("aria-expanded", "false");
    if (!opts || opts.restoreFocus !== false) {
      if (aboutBtn) aboutBtn.focus();
    }
  }

  function toggleAbout() {
    if (aboutOpen) closeAbout();
    else openAbout();
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.hidden = false;
    toastEl.textContent = message;
    requestAnimationFrame(() => toastEl.classList.add("is-visible"));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("is-visible");
      window.setTimeout(() => {
        if (!toastEl.classList.contains("is-visible")) toastEl.hidden = true;
      }, 200);
    }, 2200);
  }

  function activeLayer() {
    return layers.find((l) => l.id === activeLayerId) || null;
  }

  function isActiveLayerDrawable() {
    const layer = activeLayer();
    return !!(layer && layer.visible);
  }

  function ensureActiveLayerDrawable() {
    if (isActiveLayerDrawable()) return true;
    showToast("Unhide this layer to draw.");
    return false;
  }

  function dockReduceMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function dockAnimMs() {
    const raw =
      getComputedStyle(dock).getPropertyValue("--dock-dur").trim() || "280ms";
    if (raw.endsWith("ms")) return parseFloat(raw) || 280;
    if (raw.endsWith("s")) return (parseFloat(raw) || 0.28) * 1000;
    return 280;
  }

  /** Compact circle side matches dock height (3.45rem / 3.25rem in the narrow mq). */
  function dockCompactWidthPx() {
    return parseFloat(getComputedStyle(dock).height) || dock.getBoundingClientRect().height;
  }

  function setDockX(px) {
    dock.style.setProperty("--dock-x", `${px}px`);
  }

  /** Translate so a dock of widthPx is centered in the footer, given left: 0.15rem. */
  function dockCenterX(widthPx) {
    const parent = dock.offsetParent || dock.parentElement;
    if (!parent) return 0;
    // clientWidth = padding box, the containing block for position:absolute.
    return Math.max(0, (parent.clientWidth - widthPx) / 2 - dock.offsetLeft);
  }

  function syncDockPosition() {
    if (dockCompact) {
      setDockX(0);
      return;
    }
    setDockX(dockCenterX(dock.getBoundingClientRect().width));
  }

  function cancelDockWidthClear() {
    if (dockWidthClearTimer) {
      clearTimeout(dockWidthClearTimer);
      dockWidthClearTimer = 0;
    }
    if (dockWidthClearHandler) {
      dock.removeEventListener("transitionend", dockWidthClearHandler);
      dockWidthClearHandler = null;
    }
  }

  function clearDockWidthInline() {
    cancelDockWidthClear();
    dock.style.width = "";
    // Drop clip after the width tween so active tool icons can rise above the pill.
    dock.classList.remove("is-dock-clip");
    syncDockPosition();
  }

  function armDockWidthClear() {
    cancelDockWidthClear();
    dockWidthClearHandler = (e) => {
      if (e.target !== dock || e.propertyName !== "width") return;
      clearDockWidthInline();
    };
    dock.addEventListener("transitionend", dockWidthClearHandler);
    dockWidthClearTimer = window.setTimeout(
      clearDockWidthInline,
      dockAnimMs() + 40
    );
  }

  /** One-shot measure when the cached expanded width is missing (e.g. after resize). */
  function measureExpandedDockWidth() {
    dock.classList.add("is-dock-measure");
    dock.classList.remove("is-compact");
    dock.style.width = "auto";
    const endW = dock.getBoundingClientRect().width;
    dock.classList.add("is-compact");
    dock.style.width = `${dockCompactWidthPx()}px`;
    setDockX(0);
    dock.classList.remove("is-dock-measure");
    return endW;
  }

  function setDockCompact(next) {
    if (next === dockCompact) return;
    if (next) closeLibraries();

    const reduce = dockReduceMotion();
    cancelDockWidthClear();

    dock.setAttribute("aria-expanded", String(!next));
    dock.querySelector(".dock-tray").toggleAttribute("inert", next);
    dockExpandHit.hidden = !next;

    if (reduce) {
      dockCompact = next;
      dock.classList.toggle("is-compact", next);
      dock.style.width = "";
      dock.classList.remove("is-dock-clip");
      syncDockPosition();
      return;
    }

    // Same path both ways: lock width + X → toggle compact → animate to end width + X.
    dock.classList.add("is-dock-clip");
    const startW = dock.getBoundingClientRect().width;
    dock.style.width = `${startW}px`;
    setDockX(dockCompact ? 0 : dockCenterX(startW));
    dockCompact = next;

    if (next) {
      dockExpandedWidth = startW;
      dock.classList.add("is-compact");
      void dock.offsetWidth;
      dock.style.width = `${dockCompactWidthPx()}px`;
      setDockX(0);
    } else {
      const endW =
        dockExpandedWidth > 0 ? dockExpandedWidth : measureExpandedDockWidth();
      dock.classList.remove("is-compact");
      void dock.offsetWidth;
      dock.style.width = `${endW}px`;
      setDockX(dockCenterX(endW));
    }

    armDockWidthClear();
  }

  function sizeActiveKey() {
    return tool === "erase" ? "eraser" : material;
  }

  function clampSize(n) {
    return Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(n)));
  }

  /** Map brush size to the knob indicator angle (270° sweep, min at lower-left). */
  function sizeKnobAngle(n) {
    const t = (clampSize(n) - SIZE_MIN) / (SIZE_MAX - SIZE_MIN);
    return `${(-135 + t * 270).toFixed(2)}deg`;
  }

  function syncSizeUi() {
    thicknessInput.value = String(thickness);
    thicknessInput.setAttribute("aria-valuenow", String(thickness));
    sizeBtn.style.setProperty("--size-knob-angle", sizeKnobAngle(thickness));
    sizeBtnLabel.textContent = String(thickness);
    sizeBtn.title = `Brush size: ${thickness}`;
    sizeBtn.setAttribute("aria-label", `Brush size: ${thickness}`);
    if (document.activeElement !== thicknessValue) {
      thicknessValue.value = String(thickness);
    }
    sizePresetsEl.querySelectorAll(".size-preset").forEach((b) => {
      const on = Number(b.dataset.size) === thickness;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
  }

  function setThickness(next) {
    thickness = clampSize(next);
    sizes[sizeActiveKey()] = thickness;
    syncSizeUi();
    if (tool === "erase") syncEraseCursor();
  }

  function applySizeFromContext() {
    thickness = sizes[sizeActiveKey()];
    syncSizeUi();
    if (tool === "erase") syncEraseCursor();
  }

  function commitThicknessValue() {
    const raw = thicknessValue.value.trim();
    const n = Number(raw);
    if (!Number.isFinite(n) || raw === "") {
      thicknessValue.value = String(thickness);
      return;
    }
    setThickness(n);
  }

  function mixHex(a, b, t) {
    const ar = hexToRgb(a);
    const br = hexToRgb(b);
    return rgbToHex(
      ar[0] + (br[0] - ar[0]) * t,
      ar[1] + (br[1] - ar[1]) * t,
      ar[2] + (br[2] - ar[2]) * t
    );
  }

  function towardWhite(hex, t) {
    const [r, g, b] = hexToRgb(hex);
    return rgbToHex(r + (1 - r) * t, g + (1 - g) * t, b + (1 - b) * t);
  }

  function towardBlack(hex, t) {
    const [r, g, b] = hexToRgb(hex);
    return rgbToHex(r * (1 - t), g * (1 - t), b * (1 - t));
  }

  function setGradientStops(gradientId, colors) {
    const grad = document.getElementById(gradientId);
    if (!grad) return;
    const stops = grad.querySelectorAll("stop");
    colors.forEach((c, i) => {
      if (stops[i]) stops[i].setAttribute("stop-color", c);
    });
  }

  function tintMetalIcon(pair) {
    const deep = pair.deep;
    const light = pair.light;
    const mid = mixHex(deep, light, 0.45);
    const midLight = mixHex(deep, light, 0.72);
    const hi = towardWhite(light, 0.85);
    const edge = towardBlack(deep, 0.12);
    setGradientStops("wire-body", [
      edge,
      mid,
      midLight,
      light,
      hi,
      light,
      mid,
      mixHex(deep, light, 0.3),
      midLight,
      edge,
    ]);
    const bodyPath = document.getElementById("wire-body-path");
    if (bodyPath) bodyPath.setAttribute("stroke", mid);
    const rim = document.getElementById("wire-rim");
    if (rim) rim.setAttribute("stroke", hi);
    const shade = document.getElementById("wire-shade-lines");
    if (shade) shade.setAttribute("stroke", towardBlack(deep, 0.35));
    const baseDark = document.getElementById("wire-base-dark");
    if (baseDark) baseDark.setAttribute("stroke", towardBlack(deep, 0.25));
    const baseLight = document.getElementById("wire-base-light");
    if (baseLight) baseLight.setAttribute("stroke", towardWhite(light, 0.55));
  }

  function tintGlassIcon(pair) {
    const deep = pair.deep;
    const light = pair.light;
    const mid = mixHex(deep, light, 0.5);
    const frost = towardWhite(light, 0.55);
    setGradientStops("glass-body", [
      deep,
      frost,
      light,
      mid,
      mid,
      deep,
      frost,
    ]);
    setGradientStops("glass-top", [towardWhite(light, 0.7), mid]);
    const frostDeep = document.getElementById("glass-frost-deep");
    if (frostDeep) frostDeep.setAttribute("stop-color", towardBlack(deep, 0.15));
    const bodyPath = document.getElementById("glass-body-path");
    if (bodyPath) bodyPath.setAttribute("stroke", deep);
    const edgeR = document.getElementById("glass-edge-r");
    if (edgeR) edgeR.setAttribute("stroke", frost);
    const edgeL = document.getElementById("glass-edge-l");
    if (edgeL) edgeL.setAttribute("stroke", towardWhite(light, 0.45));
    const rimTop = document.getElementById("glass-rim-top");
    if (rimTop) rimTop.setAttribute("stroke", towardWhite(light, 0.75));
    const rimBot = document.getElementById("glass-rim-bot");
    if (rimBot) rimBot.setAttribute("stroke", mixHex(deep, light, 0.65));
    const rimBotHi = document.getElementById("glass-rim-bot-hi");
    if (rimBotHi) rimBotHi.setAttribute("stroke", frost);
  }

  function syncMaterialLabels() {
    const metal = metalPresetById(metalPreset);
    const metalCustomOn = isCustomHex(metalPreset);
    metalBtn.title = `${metal.name} metal (D)`;
    metalBtn.setAttribute("aria-label", `${metal.name} metal`);
    tintMetalIcon(metal);

    const glass = glassColorById(glassColor);
    const glassCustomOn = isCustomHex(glassColor);
    glassBtn.title = `${glass.name} glass (G)`;
    glassBtn.setAttribute("aria-label", `${glass.name} glass`);
    tintGlassIcon(glass);

    metalLibrary.querySelectorAll(".preset-swatch").forEach((b) => {
      const on =
        b.dataset.preset === "custom"
          ? metalCustomOn
          : b.dataset.preset === metalPreset;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });

    glassLibrary.querySelectorAll(".preset-swatch").forEach((b) => {
      const on =
        b.dataset.preset === "custom"
          ? glassCustomOn
          : b.dataset.preset === glassColor;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
  }

  function syncDock() {
    const selectOn = tool === "select";
    const eraseOn = tool === "erase";
    const metalOn = tool === "draw" && material === "metal";
    const glassOn = tool === "draw" && material === "glass";

    selectBtn.classList.toggle("active", selectOn);
    selectBtn.setAttribute("aria-pressed", String(selectOn));
    eraseBtn.classList.toggle("active", eraseOn);
    eraseBtn.setAttribute("aria-pressed", String(eraseOn));
    metalBtn.classList.toggle("active", metalOn);
    metalBtn.setAttribute("aria-pressed", String(metalOn));
    glassBtn.classList.toggle("active", glassOn);
    glassBtn.setAttribute("aria-pressed", String(glassOn));

    syncMaterialLabels();
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (silverGL) {
      try {
        silverGL.resize(width, height, dpr);
      } catch (err) {
        disableGL(err);
      }
    }
    if (glassGL) {
      try {
        glassGL.resize(width, height, dpr);
      } catch (err) {
        disableGlassGL(err);
      }
    }
    glassLayer.canvas.width = Math.floor(width * dpr);
    glassLayer.canvas.height = Math.floor(height * dpr);
    glassLayer.dist.width = glassLayer.canvas.width;
    glassLayer.dist.height = glassLayer.canvas.height;
    metal.layer.width = glassLayer.canvas.width;
    metal.layer.height = glassLayer.canvas.height;
    // markAllDirty clears the per-color glass cache after the layer bitmaps resize
    markAllDirty();

    dockExpandedWidth = 0;
    syncDockPosition();

    render();
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * width,
      y: ((e.clientY - rect.top) / rect.height) * height,
    };
  }

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return dist(p, a);
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
  }

  function pointInDisk(pt, center, r) {
    return dist(pt, center) <= r;
  }

  /** Intersection points of segment a→b with circle (center, r), ordered along the segment. */
  function segmentCircleHits(a, b, center, r) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const fx = a.x - center.x;
    const fy = a.y - center.y;
    const A = dx * dx + dy * dy;
    if (A < 1e-12) return [];
    const B = 2 * (fx * dx + fy * dy);
    const C = fx * fx + fy * fy - r * r;
    const disc = B * B - 4 * A * C;
    if (disc < 0) return [];
    const sqrt = Math.sqrt(disc);
    const ts = [];
    for (const sign of [-1, 1]) {
      const t = (-B + sign * sqrt) / (2 * A);
      if (t > 1e-6 && t < 1 - 1e-6) ts.push(t);
    }
    ts.sort((u, v) => u - v);
    return ts.map((t) => ({ x: a.x + t * dx, y: a.y + t * dy }));
  }

  function strokeIntersectsDisk(s, center, r) {
    const pts = s.points;
    if (pts.length === 0) return false;
    if (pts.length === 1) return pointInDisk(pts[0], center, r);
    for (const pt of pts) {
      if (pointInDisk(pt, center, r)) return true;
    }
    for (let j = 1; j < pts.length; j++) {
      if (distToSegment(center, pts[j - 1], pts[j]) <= r) return true;
    }
    return false;
  }

  /**
   * Clip a polyline to the outside of a disk. Returns zero or more point lists
   * (fragments that remain after punching the circle through the path).
   */
  function clipPolylineOutsideDisk(points, center, r) {
    if (points.length === 0) return [];
    if (points.length === 1) {
      return pointInDisk(points[0], center, r)
        ? []
        : [[{ x: points[0].x, y: points[0].y }]];
    }

    /** @type {Pt[][]} */
    const fragments = [];
    /** @type {Pt[] | null} */
    let current = null;

    const copy = (pt) => ({ x: pt.x, y: pt.y });
    const pushPt = (pt) => {
      if (!current) {
        current = [copy(pt)];
        return;
      }
      const last = current[current.length - 1];
      if (last.x !== pt.x || last.y !== pt.y) current.push(copy(pt));
    };
    const endFrag = () => {
      if (current && current.length > 0) fragments.push(current);
      current = null;
    };

    let prev = points[0];
    let prevInside = pointInDisk(prev, center, r);
    if (!prevInside) pushPt(prev);

    for (let i = 1; i < points.length; i++) {
      const curr = points[i];
      const currInside = pointInDisk(curr, center, r);
      const hits = segmentCircleHits(prev, curr, center, r);

      if (!prevInside && !currInside) {
        if (hits.length >= 2) {
          pushPt(hits[0]);
          endFrag();
          pushPt(hits[hits.length - 1]);
          pushPt(curr);
        } else {
          pushPt(curr);
        }
      } else if (!prevInside && currInside) {
        if (hits.length > 0) pushPt(hits[0]);
        endFrag();
      } else if (prevInside && !currInside) {
        if (hits.length > 0) pushPt(hits[hits.length - 1]);
        pushPt(curr);
      }
      // both inside: discard this span

      prev = curr;
      prevInside = currInside;
    }
    endFrag();
    return fragments;
  }

  function strokeHit(s, p) {
    const thresh = Math.max(8, s.width * 0.55);
    const pts = s.points;
    if (pts.length === 1) return dist(p, pts[0]) <= thresh;
    for (let j = 1; j < pts.length; j++) {
      if (distToSegment(p, pts[j - 1], pts[j]) <= thresh) return true;
    }
    return false;
  }

  function hitStrokeAt(p) {
    // Only the active layer; silver sits over glass; within a kind, topmost first
    for (const kind of ["silver", "glass"]) {
      for (let i = strokes.length - 1; i >= 0; i--) {
        const s = strokes[i];
        if (s.layerId === activeLayerId && s.kind === kind && strokeHit(s, p)) {
          return s;
        }
      }
    }
    return null;
  }

  function setTool(next) {
    if (tool === next) return;
    tool = next;
    stage.dataset.tool = next;
    closeLibraries();
    if (next !== "select") {
      selectedId = null;
      stage.classList.remove("over-object");
    }
    if (next !== "select") stage.classList.remove("dragging");
    if (next !== "erase") eraseCursor = null;
    applySizeFromContext();
    syncDock();
    syncChrome();
    render();
  }

  function setMaterial(next, opts = {}) {
    material = next;
    if (opts.draw !== false) tool = "draw";
    stage.dataset.tool = tool;
    if (tool !== "select") {
      selectedId = null;
      stage.classList.remove("over-object");
    }
    if (tool !== "erase") eraseCursor = null;
    applySizeFromContext();
    if (!opts.keepLibrary) closeLibraries();
    syncDock();
    syncChrome();
    render();
  }

  function selectMetalPreset(id, opts = {}) {
    metalPreset = id;
    setMaterial("metal", opts);
  }

  function selectMetalCustom(hex, opts = {}) {
    const h = hex.toLowerCase();
    customMetalHex = h;
    metalPreset = h;
    setMaterial("metal", opts);
  }

  function selectGlassColor(id, opts = {}) {
    if (isCustomHex(id)) {
      glassColor = id.toLowerCase();
      customGlassHex = glassColor;
    } else {
      glassColor = id;
    }
    setMaterial("glass", opts);
  }

  function syncPickerUI() {
    if (!colorPickerEl) return;
    const hex = hsvToHex(pickerHsv.h, pickerHsv.s, pickerHsv.v);
    const hueHex = hsvToHex(pickerHsv.h, 1, 1);
    const preview = colorPickerEl.querySelector(".color-picker-preview");
    const sv = colorPickerEl.querySelector(".color-picker-sv");
    const svKnob = colorPickerEl.querySelector(".color-picker-sv-knob");
    const hueKnob = colorPickerEl.querySelector(".color-picker-hue-knob");
    if (preview) preview.style.background = hex;
    if (sv) sv.style.setProperty("--picker-hue", hueHex);
    if (svKnob) {
      svKnob.style.left = `${pickerHsv.s * 100}%`;
      svKnob.style.top = `${(1 - pickerHsv.v) * 100}%`;
    }
    if (hueKnob) {
      hueKnob.style.left = `${(pickerHsv.h / 360) * 100}%`;
    }
  }

  function applyPickerColor(keepLibrary = true) {
    const hex = hsvToHex(pickerHsv.h, pickerHsv.s, pickerHsv.v);
    if (colorPickerTarget === "glass") {
      selectGlassColor(hex, { keepLibrary });
    } else if (colorPickerTarget === "metal") {
      selectMetalCustom(hex, { keepLibrary });
    } else if (colorPickerTarget === "background") {
      if (hex !== backgroundColor) {
        if (!backgroundPickerHistoryPushed) {
          pushHistory();
          backgroundPickerHistoryPushed = true;
        }
        backgroundColor = hex;
        if (layersBgSwatch) layersBgSwatch.style.background = hex;
        scheduleRender("full");
      }
    }
    syncPickerUI();
  }

  function ensureColorPicker() {
    if (colorPickerEl) return colorPickerEl;

    const root = document.createElement("div");
    root.className = "color-picker";
    root.hidden = true;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Custom color");
    root.innerHTML = `
      <div class="color-picker-preview" aria-hidden="true"></div>
      <div class="color-picker-sv" tabindex="0" role="slider" aria-label="Saturation and brightness">
        <div class="color-picker-sv-knob" aria-hidden="true"></div>
      </div>
      <div class="color-picker-hue" tabindex="0" role="slider" aria-label="Hue">
        <div class="color-picker-hue-knob" aria-hidden="true"></div>
      </div>
    `;

    const sv = root.querySelector(".color-picker-sv");
    const hue = root.querySelector(".color-picker-hue");

    const bindPad = (el, onMove) => {
      let dragging = false;
      const move = (e) => {
        if (!dragging) return;
        const rect = el.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        onMove(x, y);
        applyPickerColor(true);
      };
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        el.setPointerCapture(e.pointerId);
        move(e);
      });
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", (e) => {
        if (!dragging) return;
        dragging = false;
        try {
          el.releasePointerCapture(e.pointerId);
        } catch {
          /* already released */
        }
      });
      el.addEventListener("pointercancel", () => {
        dragging = false;
      });
    };

    bindPad(sv, (x, y) => {
      pickerHsv.s = x;
      pickerHsv.v = 1 - y;
    });
    bindPad(hue, (x) => {
      pickerHsv.h = x * 360;
    });

    colorPickerEl = root;
    return root;
  }

  function setMaterialLibraryExpanded(which) {
    const isMetal = which === "metal";
    const isGlass = which === "glass";
    metalBtn.setAttribute("aria-expanded", String(isMetal));
    glassBtn.setAttribute("aria-expanded", String(isGlass));
  }

  function openCustomColorPicker(which) {
    const host = which === "metal" ? metalSplit : glassSplit;
    const picker = ensureColorPicker();
    picker.classList.remove("is-layers-bg");
    picker.style.bottom = "";
    if (picker.parentElement !== host) host.appendChild(picker);

    // Keep the matching library open under the picker; close Size/Layers.
    openLibrary = which;
    const isMetal = which === "metal";
    metalLibrary.hidden = !isMetal;
    glassLibrary.hidden = isMetal;
    setMaterialLibraryExpanded(which);
    sizePanel.hidden = true;
    sizeBtn.setAttribute("aria-expanded", "false");
    layersPanel.hidden = true;
    layersBtn.setAttribute("aria-expanded", "false");

    const hex =
      which === "glass"
        ? isCustomHex(glassColor)
          ? glassColor
          : customGlassHex
        : isCustomHex(metalPreset)
          ? metalPreset
          : customMetalHex;
    pickerHsv = hexToHsv(hex);
    colorPickerTarget = which;
    backgroundPickerHistoryPushed = false;
    picker.hidden = false;
    applyPickerColor(true);
  }

  function openBackgroundColorPicker() {
    const picker = ensureColorPicker();
    picker.classList.add("is-layers-bg");
    if (picker.parentElement !== layersSplit) layersSplit.appendChild(picker);

    openLibrary = "layers";
    metalLibrary.hidden = true;
    glassLibrary.hidden = true;
    setMaterialLibraryExpanded(null);
    sizePanel.hidden = true;
    sizeBtn.setAttribute("aria-expanded", "false");
    layersPanel.hidden = false;
    layersBtn.setAttribute("aria-expanded", "true");

    pickerHsv = hexToHsv(backgroundColor);
    colorPickerTarget = "background";
    backgroundPickerHistoryPushed = false;
    picker.hidden = false;
    const panelH = layersPanel.getBoundingClientRect().height || 0;
    picker.style.bottom = `calc(100% + 0.65rem + ${panelH + 8}px)`;
    syncPickerUI();
    clampLayersPanel();
  }

  function toggleLibrary(which) {
    if (openLibrary === which) {
      closeLibraries();
      return;
    }
    closeColorPicker();
    openLibrary = which;
    const isMetal = which === "metal";
    metalLibrary.hidden = !isMetal;
    glassLibrary.hidden = isMetal;
    setMaterialLibraryExpanded(which);
    sizePanel.hidden = true;
    sizeBtn.setAttribute("aria-expanded", "false");
    layersPanel.hidden = true;
    layersBtn.setAttribute("aria-expanded", "false");
    syncMaterialLabels();
  }

  function toggleSizePanel() {
    if (openLibrary === "size") {
      closeLibraries();
      return;
    }
    closeColorPicker();
    openLibrary = "size";
    metalLibrary.hidden = true;
    glassLibrary.hidden = true;
    setMaterialLibraryExpanded(null);
    sizePanel.hidden = false;
    sizeBtn.setAttribute("aria-expanded", "true");
    layersPanel.hidden = true;
    layersBtn.setAttribute("aria-expanded", "false");
    syncSizeUi();
  }

  function clampLayersPanel() {
    if (layersPanel.hidden) return;
    layersPanel.style.transform = "";
    const panelRect = layersPanel.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    // Line the popup's right edge up with the dock's right edge.
    let shiftX = dockRect.right - panelRect.right;
    const left = panelRect.left + shiftX;
    const right = panelRect.right + shiftX;
    if (left < 8) shiftX += 8 - left;
    if (right > window.innerWidth - 8) shiftX -= right - (window.innerWidth - 8);
    layersPanel.style.transform = shiftX ? `translateX(${shiftX}px)` : "";
  }

  function toggleLayersPanel() {
    if (openLibrary === "layers") {
      closeLibraries();
      return;
    }
    closeColorPicker();
    openLibrary = "layers";
    metalLibrary.hidden = true;
    glassLibrary.hidden = true;
    setMaterialLibraryExpanded(null);
    sizePanel.hidden = true;
    sizeBtn.setAttribute("aria-expanded", "false");
    layersPanel.hidden = false;
    layersBtn.setAttribute("aria-expanded", "true");
    syncLayersPanel();
    clampLayersPanel();
  }

  function layerIndexById(id) {
    return layers.findIndex((l) => l.id === id);
  }

  function selectLayer(id) {
    if (!layers.some((l) => l.id === id)) return;
    activeLayerId = id;
    if (selectedId != null) {
      const sel = strokes.find((s) => s.id === selectedId);
      if (!sel || sel.layerId !== id) selectedId = null;
    }
    syncChrome();
    syncLayersPanel();
    render();
  }

  function addLayer() {
    if (layers.length >= MAX_EDITABLE_LAYERS) return;
    pushHistory();
    const id = nextLayerId++;
    const layer = { id, name: `Layer ${id}`, visible: true };
    const idx = layerIndexById(activeLayerId);
    const insertAt = idx < 0 ? layers.length : idx + 1;
    layers.splice(insertAt, 0, layer);
    activeLayerId = id;
    selectedId = null;
    syncChrome();
    syncLayersPanel();
    render();
  }

  function toggleLayerVisibility(id) {
    const layer = layers.find((l) => l.id === id);
    if (!layer) return;
    pushHistory();
    layer.visible = !layer.visible;
    syncLayersPanel();
    markAllDirty();
    render();
  }

  function setLayerMoreIdle(btn) {
    btn.classList.remove("is-delete-armed");
    btn.title = "Layer options";
    btn.setAttribute("aria-label", "Layer options");
    btn.innerHTML = LAYER_MORE_ICON;
  }

  function setLayerMoreArmed(btn) {
    btn.classList.add("is-delete-armed");
    btn.title = "Delete layer";
    btn.setAttribute("aria-label", "Delete layer");
    btn.innerHTML = LAYER_TRASH_ICON;
  }

  function closeLayerMenus() {
    if (!armedLayerDelete) return false;
    const { btn } = armedLayerDelete;
    if (btn.isConnected) setLayerMoreIdle(btn);
    armedLayerDelete = null;
    return true;
  }

  function armLayerDelete(btn, layerId) {
    closeLayerMenus();
    if (layers.length <= 1) return;
    setLayerMoreArmed(btn);
    armedLayerDelete = { btn, layerId };
  }

  function deleteLayer(id) {
    if (layers.length <= 1) return;
    const idx = layerIndexById(id);
    if (idx < 0) return;
    closeLayerMenus();
    pushHistory();
    layers.splice(idx, 1);
    strokes = strokes.filter((s) => s.layerId !== id);
    if (selectedId != null && !strokes.some((s) => s.id === selectedId)) {
      selectedId = null;
    }
    if (activeLayerId === id) {
      const next = layers[Math.min(idx, layers.length - 1)];
      activeLayerId = next.id;
    }
    syncChrome();
    syncLayersPanel();
    markAllDirty();
    render();
  }

  function reorderLayer(fromIndex, toIndex) {
    if (fromIndex === toIndex) return;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= layers.length || toIndex >= layers.length) {
      return;
    }
    pushHistory();
    const [moved] = layers.splice(fromIndex, 1);
    layers.splice(toIndex, 0, moved);
    syncLayersPanel();
    markAllDirty();
    render();
  }

  function strokeTint(s) {
    if (s.kind === "glass") {
      const col = glassColorById(s.color);
      return col ? col.deep : "#6a9a96";
    }
    const col = metalPresetById(s.color);
    return col ? col.deep : "#7a8794";
  }

  function paintLayerThumbnail(canvas, layerId) {
    const thumbDpr = Math.min(2, window.devicePixelRatio || 1);
    const css = LAYER_THUMB_CSS;
    const pw = Math.round(css * thumbDpr);
    const ph = Math.round(css * thumbDpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const tctx = canvas.getContext("2d");
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, pw, ph);

    const list = strokes.filter((s) => s.layerId === layerId);
    if (activeStroke && activeStroke.layerId === layerId) list.push(activeStroke);
    if (list.length === 0 || width <= 0 || height <= 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of list) {
      const pad = s.width / 2;
      for (const p of s.points) {
        minX = Math.min(minX, p.x - pad);
        minY = Math.min(minY, p.y - pad);
        maxX = Math.max(maxX, p.x + pad);
        maxY = Math.max(maxY, p.y + pad);
      }
    }
    if (!Number.isFinite(minX)) return;

    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const scale = Math.min(pw / bw, ph / bh) * 0.86;
    const ox = (pw - bw * scale) / 2 - minX * scale;
    const oy = (ph - bh * scale) / 2 - minY * scale;

    tctx.lineCap = "round";
    tctx.lineJoin = "round";
    for (const s of list) {
      if (s.points.length === 0) continue;
      tctx.strokeStyle = strokeTint(s);
      tctx.globalAlpha = s.kind === "glass" ? 0.72 : 0.92;
      tctx.lineWidth = Math.max(1.2, s.width * scale);
      tctx.beginPath();
      tctx.moveTo(s.points[0].x * scale + ox, s.points[0].y * scale + oy);
      for (let i = 1; i < s.points.length; i++) {
        tctx.lineTo(s.points[i].x * scale + ox, s.points[i].y * scale + oy);
      }
      tctx.stroke();
    }
    tctx.globalAlpha = 1;
  }

  function syncLayersPanel() {
    if (!layersList) return;
    closeLayerMenus();
    const count = layers.length;
    layersAddBtn.disabled = count >= MAX_EDITABLE_LAYERS;
    if (layersBgSwatch) layersBgSwatch.style.background = backgroundColor;

    const frag = document.createDocumentFragment();
    // UI top = front: reverse of storage order
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      const row = document.createElement("div");
      row.className = "layers-row" + (layer.id === activeLayerId ? " is-active" : "");
      row.dataset.layerId = String(layer.id);
      row.dataset.layerIndex = String(i);
      row.setAttribute("role", "listitem");
      row.tabIndex = 0;

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "layers-thumb";
      const thumb = document.createElement("canvas");
      thumb.width = LAYER_THUMB_CSS;
      thumb.height = LAYER_THUMB_CSS;
      paintLayerThumbnail(thumb, layer.id);
      thumbWrap.appendChild(thumb);

      const name = document.createElement("span");
      name.className = "layers-row-name";
      name.textContent = layer.name;

      const actions = document.createElement("div");
      actions.className = "layers-row-actions";

      const eyeBtn = document.createElement("button");
      eyeBtn.type = "button";
      eyeBtn.className = "layers-icon-btn" + (layer.visible ? "" : " is-off");
      eyeBtn.title = layer.visible ? "Hide layer" : "Show layer";
      eyeBtn.setAttribute("aria-label", layer.visible ? "Hide layer" : "Show layer");
      eyeBtn.innerHTML = layer.visible
        ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`
        : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.7a3 3 0 004.2 4.2"/><path d="M9.9 5.1A11 11 0 0122 12s-1.4 2.7-4.2 4.7"/><path d="M6.1 6.1C3.9 7.8 2 12 2 12s3.5 7 10 7a10.5 10.5 0 004.1-.8"/></svg>`;
      eyeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeLayerMenus();
        toggleLayerVisibility(layer.id);
      });
      eyeBtn.addEventListener("pointerdown", (e) => e.stopPropagation());

      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "layers-icon-btn layers-more-btn";
      moreBtn.disabled = layers.length <= 1;
      setLayerMoreIdle(moreBtn);
      if (moreBtn.disabled) {
        moreBtn.title = "Keep at least one layer";
        moreBtn.setAttribute("aria-label", "Keep at least one layer");
      }

      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (moreBtn.disabled) return;
        if (armedLayerDelete && armedLayerDelete.btn === moreBtn) {
          deleteLayer(layer.id);
          return;
        }
        armLayerDelete(moreBtn, layer.id);
      });
      moreBtn.addEventListener("pointerdown", (e) => e.stopPropagation());

      actions.append(eyeBtn, moreBtn);
      row.append(thumbWrap, name, actions);

      row.addEventListener("click", () => selectLayer(layer.id));
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectLayer(layer.id);
        }
      });

      row.addEventListener("pointerdown", (e) => {
        if (e.button != null && e.button !== 0) return;
        if (e.target instanceof Element && e.target.closest(".layers-icon-btn")) {
          return;
        }
        closeLayerMenus();
        layerDrag = {
          layerId: layer.id,
          startY: e.clientY,
          fromIndex: i,
        };
        row.classList.add("is-dragging");
        try {
          row.setPointerCapture(e.pointerId);
        } catch (_) {
          /* ignore */
        }
      });
      row.addEventListener("pointermove", (e) => {
        if (!layerDrag || layerDrag.layerId !== layer.id) return;
        const over = document.elementFromPoint(e.clientX, e.clientY);
        const overRow =
          over instanceof Element ? over.closest(".layers-row") : null;
        layersList.querySelectorAll(".layers-row.is-drag-over").forEach((el) => {
          el.classList.remove("is-drag-over");
        });
        if (overRow && overRow !== row) overRow.classList.add("is-drag-over");
      });
      row.addEventListener("pointerup", (e) => {
        if (!layerDrag || layerDrag.layerId !== layer.id) return;
        row.classList.remove("is-dragging");
        layersList.querySelectorAll(".layers-row.is-drag-over").forEach((el) => {
          el.classList.remove("is-drag-over");
        });
        const over = document.elementFromPoint(e.clientX, e.clientY);
        const overRow =
          over instanceof Element ? over.closest(".layers-row") : null;
        const fromIndex = layerDrag.fromIndex;
        layerDrag = null;
        if (overRow && overRow.dataset.layerIndex != null) {
          const toIndex = Number(overRow.dataset.layerIndex);
          if (Number.isFinite(toIndex)) reorderLayer(fromIndex, toIndex);
        }
        try {
          row.releasePointerCapture(e.pointerId);
        } catch (_) {
          /* ignore */
        }
      });
      row.addEventListener("pointercancel", () => {
        row.classList.remove("is-dragging");
        layersList.querySelectorAll(".layers-row.is-drag-over").forEach((el) => {
          el.classList.remove("is-drag-over");
        });
        layerDrag = null;
      });

      frag.appendChild(row);
    }
    layersList.replaceChildren(frag);
  }

  function refreshLayerThumbnails() {
    if (layersPanel.hidden) return;
    layersList.querySelectorAll(".layers-row").forEach((row) => {
      const id = Number(row.dataset.layerId);
      const canvas = row.querySelector("canvas");
      if (canvas && Number.isFinite(id)) paintLayerThumbnail(canvas, id);
    });
  }

  /** Activate metal/glass draw, or open its preset library when already active. */
  function activateDrawMaterial(which) {
    if (tool === "draw" && material === which) {
      toggleLibrary(which);
      return;
    }
    setMaterial(which);
  }

  function buildSizePresets() {
    sizePresetsEl.replaceChildren();
    SIZE_PRESETS.forEach((size, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "size-preset";
      b.dataset.size = String(size);
      b.style.setProperty("--dot", SIZE_PRESET_DOTS[i]);
      b.title = `Size ${size}`;
      b.setAttribute("aria-label", `Size ${size}`);
      b.setAttribute("role", "option");
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        setThickness(size);
      });
      sizePresetsEl.appendChild(b);
    });
  }

  function makeCustomSwatchButton(which) {
    const b = document.createElement("button");
    b.type = "button";
    b.className =
      which === "metal" ? "preset-swatch metal custom" : "preset-swatch custom";
    b.dataset.preset = "custom";
    b.title = "Custom";
    b.setAttribute("aria-label", "Custom color");
    b.setAttribute("role", "option");
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      openCustomColorPicker(which);
    });
    return b;
  }

  function buildLibraries() {
    metalLibrary.textContent = "";

    const appendMetalPreset = (c) => {
      if (!c) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-swatch metal";
      b.dataset.preset = c.id;
      b.title = c.name;
      b.setAttribute("aria-label", c.name);
      b.setAttribute("role", "option");
      b.style.setProperty("--sw-light", c.light);
      b.style.setProperty("--sw-deep", c.deep);
      b.addEventListener("click", () => selectMetalPreset(c.id));
      metalLibrary.appendChild(b);
    };

    // Top row: gold, rose, custom — bottom: silver, dark gray, black
    appendMetalPreset(METAL_PRESETS.find((c) => c.id === "gold"));
    appendMetalPreset(METAL_PRESETS.find((c) => c.id === "rose"));
    metalLibrary.appendChild(makeCustomSwatchButton("metal"));
    appendMetalPreset(METAL_PRESETS.find((c) => c.id === "silver"));
    appendMetalPreset(METAL_PRESETS.find((c) => c.id === "dark-gray"));
    appendMetalPreset(METAL_PRESETS.find((c) => c.id === "black"));

    glassLibrary.textContent = "";

    const appendGlassPreset = (c) => {
      if (!c) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-swatch";
      b.dataset.preset = c.id;
      b.title = c.name;
      b.setAttribute("aria-label", c.name);
      b.setAttribute("role", "option");
      b.style.setProperty("--sw-light", c.light);
      b.style.setProperty("--sw-deep", c.deep);
      b.addEventListener("click", () => selectGlassColor(c.id));
      glassLibrary.appendChild(b);
    };

    // Top row: green, amber, custom — bottom: pale blue, white, deep blue
    appendGlassPreset(GLASS_COLORS.find((c) => c.id === "deep-green"));
    appendGlassPreset(GLASS_COLORS.find((c) => c.id === "amber"));
    glassLibrary.appendChild(makeCustomSwatchButton("glass"));
    appendGlassPreset(GLASS_COLORS.find((c) => c.id === "pale-blue"));
    appendGlassPreset(GLASS_COLORS.find((c) => c.id === "white"));
    appendGlassPreset(GLASS_COLORS.find((c) => c.id === "deep-blue"));

    syncDock();
  }

  /**
   * Punch through stroke geometry under the Size brush.
   * Hit radius matches the visible erase ring (thickness / 2). Thick strokes may
   * leave a thin remnant under the ring; bump Size or pass again to clear it.
   */
  function eraseAt(p) {
    const brushR = thickness / 2;
    let changed = false;
    let clearedSelection = false;
    /** @type {Set<"silver"|"glass">} */
    const dirtyKinds = new Set();
    /** @type {Stroke[]} */
    const next = [];

    for (const s of strokes) {
      if (s.layerId !== activeLayerId) {
        next.push(s);
        continue;
      }
      const radius = brushR;
      if (!strokeIntersectsDisk(s, p, radius)) {
        next.push(s);
        continue;
      }

      const frags = clipPolylineOutsideDisk(s.points, p, radius);
      if (!drag.erased) {
        pushHistory();
        drag.erased = true;
      }
      changed = true;
      dirtyKinds.add(s.kind);

      if (frags.length === 0) {
        if (selectedId === s.id) {
          selectedId = null;
          clearedSelection = true;
        }
        continue;
      }

      s.points = frags[0];
      next.push(s);
      for (let f = 1; f < frags.length; f++) {
        next.push({
          id: nextStrokeId++,
          kind: s.kind,
          color: s.color,
          width: s.width,
          layerId: s.layerId,
          points: frags[f],
        });
      }
    }

    if (!changed) return;

    strokes = next;
    if (clearedSelection) syncChrome();
    for (const kind of dirtyKinds) {
      // Defer silver remold while glass is live-erased; settle on pointer up.
      markDirty(kind, { deferMetal: true });
    }
    // Same cadence as draw: remold every sample so material vanishes immediately.
    scheduleRender("live");
  }

  function syncEraseCursor() {
    if (tool !== "erase" || !eraseCursor) {
      eraseCursorEl.hidden = true;
      return;
    }
    const d = thickness;
    eraseCursorEl.hidden = false;
    eraseCursorEl.style.width = `${d}px`;
    eraseCursorEl.style.height = `${d}px`;
    eraseCursorEl.style.transform = `translate(${eraseCursor.x}px, ${eraseCursor.y}px) translate(-50%, -50%)`;
  }

  /** Resolve --frame to CSS pixels so the in-canvas wood rim matches the CSS gutter. */
  function frameInset() {
    const root = getComputedStyle(document.documentElement);
    const raw = root.getPropertyValue("--frame").trim();
    if (raw.endsWith("rem")) {
      return parseFloat(raw) * parseFloat(root.fontSize);
    }
    if (raw.endsWith("px")) return parseFloat(raw);
    return parseFloat(raw) || 18;
  }

  function coverImage(img, x, y, w, h) {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /** Soft-blend opposite edges of a tile so createPattern('repeat') seams less. */
  function blendTileEdge(tileCtx, tileW, tileH, axis) {
    const blend =
      axis === "x"
        ? Math.max(4, Math.round(tileW * 0.1))
        : Math.max(4, Math.round(tileH * 0.1));
    const strip = document.createElement("canvas");
    strip.width = axis === "x" ? blend : tileW;
    strip.height = axis === "x" ? tileH : blend;
    const sctx = strip.getContext("2d");
    if (axis === "x") {
      sctx.drawImage(tileCtx.canvas, 0, 0, blend, tileH, 0, 0, blend, tileH);
      const fade = sctx.createLinearGradient(0, 0, blend, 0);
      fade.addColorStop(0, "rgba(0,0,0,1)");
      fade.addColorStop(1, "rgba(0,0,0,0)");
      sctx.globalCompositeOperation = "destination-in";
      sctx.fillStyle = fade;
      sctx.fillRect(0, 0, blend, tileH);
      tileCtx.drawImage(strip, tileW - blend, 0);
    } else {
      sctx.drawImage(tileCtx.canvas, 0, 0, tileW, blend, 0, 0, tileW, blend);
      const fade = sctx.createLinearGradient(0, 0, 0, blend);
      fade.addColorStop(0, "rgba(0,0,0,1)");
      fade.addColorStop(1, "rgba(0,0,0,0)");
      sctx.globalCompositeOperation = "destination-in";
      sctx.fillStyle = fade;
      sctx.fillRect(0, 0, tileW, blend);
      tileCtx.drawImage(strip, 0, tileH - blend);
    }
  }

  let woodPattern = null;
  let woodPatternKey = "";

  /** Dock-height wood tile, repeated — same visual scale as the toolbar texture. */
  function getWoodPattern() {
    if (!woodImg.complete || woodImg.naturalWidth <= 0) return null;
    const tileH = Math.max(
      1,
      dock.getBoundingClientRect().height ||
        3.45 * parseFloat(getComputedStyle(document.documentElement).fontSize)
    );
    const tileW = (woodImg.naturalWidth / woodImg.naturalHeight) * tileH;
    const key = `${tileW.toFixed(2)}x${tileH.toFixed(2)}@${dpr}`;
    if (woodPattern && woodPatternKey === key) return woodPattern;

    const tile = document.createElement("canvas");
    tile.width = Math.max(1, Math.round(tileW * dpr));
    tile.height = Math.max(1, Math.round(tileH * dpr));
    const tctx = tile.getContext("2d");
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.drawImage(woodImg, 0, 0, tileW, tileH);
    // Blend in device pixels on the backing store for correct sampling.
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    blendTileEdge(tctx, tile.width, tile.height, "x");
    blendTileEdge(tctx, tile.width, tile.height, "y");

    woodPattern = ctx.createPattern(tile, "repeat");
    if (woodPattern && typeof woodPattern.setTransform === "function") {
      woodPattern.setTransform(new DOMMatrix().scale(1 / dpr, 1 / dpr));
    }
    woodPatternKey = key;
    return woodPattern;
  }

  function drawWorkbench() {
    ctx.clearRect(0, 0, width, height);
    const f = frameInset();
    const innerW = Math.max(0, width - 2 * f);
    const innerH = Math.max(0, height - 2 * f);

    // Wood rim first — silver/glass paint after this, so strokes sit on top of the border.
    const pattern = getWoodPattern();
    if (pattern) {
      ctx.save();
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else {
      ctx.fillStyle = "#5a4030";
      ctx.fillRect(0, 0, width, height);
    }

    // Raised marble plate with a light drop shadow onto the wood.
    ctx.save();
    ctx.shadowColor = "rgba(50, 39, 29, 0.18)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(f, f, innerW, innerH);
    ctx.restore();

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(f, f, innerW, innerH);

    // Soft marble wash — low opacity hides the upscaled source resolution.
    if (benchImg.complete && benchImg.naturalWidth > 0 && innerW > 0 && innerH > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(f, f, innerW, innerH);
      ctx.clip();
      ctx.globalAlpha = 0.5;
      coverImage(benchImg, f, f, innerW, innerH);
      ctx.restore();
    }

    drawMatRulerTicks(f, innerW, innerH);
  }

  /** Subtle cutting-mat style ticks along the marble plate edge (no numbers). */
  function drawMatRulerTicks(f, innerW, innerH) {
    if (innerW <= 0 || innerH <= 0) return;

    const left = f;
    const top = f;
    const right = f + innerW;
    const bottom = f + innerH;
    const step = 8;
    const lenMinor = 4.5;
    const lenMedium = 7.5;
    const lenMajor = 11.5;

    function tickLen(i) {
      if (i % 8 === 0) return lenMajor;
      if (i % 4 === 0) return lenMedium;
      return lenMinor;
    }

    ctx.save();
    ctx.strokeStyle = "rgba(28, 36, 44, 0.12)";
    ctx.lineWidth = 1;
    ctx.lineCap = "butt";
    ctx.beginPath();

    const nX = Math.floor(innerW / step);
    for (let i = 0; i <= nX; i++) {
      const x = left + i * step;
      const len = tickLen(i);
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + len);
      ctx.moveTo(x, bottom);
      ctx.lineTo(x, bottom - len);
    }

    const nY = Math.floor(innerH / step);
    for (let i = 0; i <= nY; i++) {
      const y = top + i * step;
      const len = tickLen(i);
      ctx.moveTo(left, y);
      ctx.lineTo(left + len, y);
      ctx.moveTo(right, y);
      ctx.lineTo(right - len, y);
    }

    ctx.stroke();
    ctx.restore();
  }

  function strokePolyline(points, c = ctx) {
    if (points.length < 2) return;
    c.beginPath();
    c.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      const midY = (prev.y + curr.y) / 2;
      c.quadraticCurveTo(prev.x, prev.y, midX, midY);
    }
    const last = points[points.length - 1];
    c.lineTo(last.x, last.y);
    c.stroke();
  }

  // ---------------------------------------------------------------------------
  // Liquid silver
  //
  // Strokes are not drawn as separate tubes. Instead every stroke is rasterised
  // into a soft "metaball" field, the fields are summed, and the result is
  // thresholded — so strokes that touch or come close fuse into one pool, with
  // rounded fillets in the crotches, like molten solder.
  //
  // That merged silhouette is then turned into a height map (rounded edge +
  // gentle dome), normals are taken from it, and each pixel reflects a small
  // procedural studio environment — which is what gives the chrome look.
  // ---------------------------------------------------------------------------

  const SILVER = {
    goo: 0.55, // blur radius relative to stroke weight — higher = stickier, more melting
    threshold: 0.42, // field level where the metal surface sits
    liveArea: 1000000, // max bitmap pixels while drawing / dragging
    fullArea: 4000000, // max bitmap pixels for the settled render
  };

  // GPU renderer (silver-gl.js). Created after first workbench paint so shader
  // compile does not delay the entrance veil / LCP. Falls back to CPU if unavailable.
  let silverGL = null;
  let glassGL = null;
  let glInitStarted = false;

  function initGPURenderers() {
    if (glInitStarted) return;
    glInitStarted = true;
    try {
      silverGL = window.SilverGL ? window.SilverGL.create() : null;
    } catch (err) {
      console.warn("[jewl] WebGL silver unavailable, using CPU renderer", err);
      silverGL = null;
    }
    try {
      glassGL = window.SilverGL ? window.SilverGL.create("glass") : null;
    } catch (err) {
      console.warn("[jewl] WebGL glass unavailable, using simple glass", err);
      glassGL = null;
    }
    if (silverGL || glassGL) {
      try {
        if (silverGL) silverGL.resize(width, height, dpr);
      } catch (err) {
        disableGL(err);
      }
      try {
        if (glassGL) glassGL.resize(width, height, dpr);
      } catch (err) {
        disableGlassGL(err);
      }
      // Rebuild metal/glass with GPU now that contexts exist (no-op if empty).
      markAllDirty();
      render("full");
    }
  }

  function disableGL(err) {
    console.warn("[jewl] WebGL silver failed, using CPU renderer", err);
    silverGL = null;
    metal.builtVersion = -1;
    metal.glEmpty = true;
    metal.layerCache.clear();
  }

  const metal = {
    glEmpty: true,
    // device-pixel cache of the GPU silver: molded strokes, then on-top strokes over them
    layer: document.createElement("canvas"),
    canvas: document.createElement("canvas"),
    version: 0,
    builtVersion: -1,
    builtQuality: "",
    empty: true,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    /**
     * Per-layer blit caches so live glass can defer remolding: when metal.version is
     * unchanged, drawMetalGL reuses these instead of re-running silverGL + mold.
     * @type {Map<number, {canvas:HTMLCanvasElement, empty:boolean, version:number, quality:string}>}
     */
    layerCache: new Map(),
  };
  const metalCtx = metal.canvas.getContext("2d");
  const metalLayerCtx = metal.layer.getContext("2d");

  /** @param {number | null} layerId */
  function metalCacheKey(layerId) {
    return layerId == null ? -1 : layerId;
  }

  /** @param {number | null} layerId */
  function getMetalLayerCache(layerId) {
    const key = metalCacheKey(layerId);
    let entry = metal.layerCache.get(key);
    if (!entry) {
      entry = {
        canvas: document.createElement("canvas"),
        empty: true,
        version: -1,
        quality: "",
      };
      metal.layerCache.set(key, entry);
    }
    const w = metal.layer.width;
    const h = metal.layer.height;
    if (entry.canvas.width !== w || entry.canvas.height !== h) {
      entry.canvas.width = w;
      entry.canvas.height = h;
      entry.empty = true;
      entry.version = -1;
    }
    return entry;
  }

  /** Copy metal.layer into the per-layer cache after a successful rebuild. */
  function storeMetalLayerCache(layerId, quality) {
    const entry = getMetalLayerCache(layerId);
    const c = entry.canvas.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
    if (!metal.glEmpty) {
      c.drawImage(metal.layer, 0, 0);
    }
    entry.empty = metal.glEmpty;
    entry.version = metal.version;
    entry.quality = quality;
  }
  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });

  const bufPool = {};
  function buf(name, n, Type = Float32Array) {
    let b = bufPool[name];
    if (!b || b.length < n) {
      b = new Type(n);
      bufPool[name] = b;
    }
    return b;
  }

  /**
   * @param {"silver"|"glass"} kind
   * @param {{ deferMetal?: boolean }} [opts] - when deferMetal, skip remolding silver
   *   during live glass paint/move; call again without it on settle.
   */
  function markDirty(kind, opts) {
    if (kind === "glass") {
      glassLayer.version++;
      // silver reads the glass layer to mold around it; defer during live glass gestures
      if (!opts?.deferMetal && strokes.some((s) => s.kind === "silver")) metal.version++;
    } else {
      metal.version++;
    }
  }

  function markAllDirty() {
    metal.version++;
    glassLayer.version++;
    clearGlassGroupCache();
  }

  // ---------------------------------------------------------------------------
  // Paintable sea glass
  //
  // Glass strokes go through the same metaball / distance-field pipeline as the
  // silver, but are shaded as frosted, translucent, tinted glass. Each palette
  // color is its own group: strokes of one color fuse together, and groups are
  // stacked in the order they were first painted. Each group is rendered by the
  // GPU and composited into a cached layer, which sits under the silver.
  // ---------------------------------------------------------------------------

  const GLASS = {
    goo: 0.65, // a bit stickier than silver so painted pieces stay smooth and pebble-like
    threshold: 0.42,
    domeK: 0.4, // nearly flat top: glass sits flush with the metal instead of domed above it
  };

  // Where silver touches or crosses glass, the glass acts as a solid obstacle for the liquid
  // metal (silver-gl.js): metal is pushed out of the stone and piles up along its edge, wets
  // along the contour, and turns flat and bezel-like next to it. The glass never changes shape.
  // Silver drawn entirely inside a glass piece is not molded; it sits on top.
  const WRAP = {
    lipOverlap: 1.5, // px the metal may overlap the glass edge (a bezel lip)
    bandWidth: 0.35, // width of the edge band the pushed metal piles into, x silver Weight (3 to 14 px)
    displace: 1.0, // how much of the pushed-out metal reappears along the edge (1 = all of it)
    wet: 0.6, // how far metal touching the glass creeps along its edge
    bevel: 0.8, // slope of the narrow bevel where metal meets glass
    tintBleed: 0.2, // hint of glass color right at the contact edge (0 to 1)
    seam: 0.6, // darkness of the thin line where metal meets glass (0 to 1)
    flattenGlass: 0.9, // hides the glass's frosted, rounded edge next to the metal (0 to 1)
    flattenWidth: 10, // px of glass edge flattened next to the metal
  };

  function disableGlassGL(err) {
    console.warn("[jewl] WebGL glass failed, using simple glass", err);
    glassGL = null;
    glassLayer.builtVersion = -1;
    clearGlassGroupCache();
  }

  const glassLayer = {
    canvas: document.createElement("canvas"),
    // signed distance to the glass edge (grey, 0.5 = on the edge); read by the silver pass
    dist: document.createElement("canvas"),
    version: 0,
    builtVersion: -1,
    builtQuality: "full",
    empty: true,
    hasDist: false,
  };
  const glassLayerCtx = glassLayer.canvas.getContext("2d");
  const glassDistCtx = glassLayer.dist.getContext("2d");

  // Per-color GPU results so painting one color does not re-render the others.
  /** @type {Map<string, {sig:string, quality:string, hasDist:boolean, color:HTMLCanvasElement, dist:HTMLCanvasElement, x:number, y:number, w:number, h:number}>} */
  const glassGroupCache = new Map();

  function clearGlassGroupCache() {
    glassGroupCache.clear();
  }

  /**
   * @param {"silver"|"glass"} kind
   * @param {number | null} [layerId]
   */
  function strokesOfKind(kind, layerId = null) {
    const list = strokes.filter(
      (s) => s.kind === kind && (layerId == null || s.layerId === layerId)
    );
    if (
      activeStroke &&
      activeStroke.kind === kind &&
      (layerId == null || activeStroke.layerId === layerId)
    ) {
      list.push(activeStroke);
    }
    return list;
  }

  function hasSilverStrokes(layerId = null) {
    return strokesOfKind("silver", layerId).length > 0;
  }

  /** Content signature for a same-color glass group (invalidates when the stroke geometry changes). */
  function glassGroupSignature(group) {
    const parts = [];
    for (const s of group) {
      const a = s.points[0];
      const b = s.points[s.points.length - 1];
      parts.push(`${s.id}:${s.points.length}:${s.width}:${a.x.toFixed(1)},${a.y.toFixed(1)}:${b.x.toFixed(1)},${b.y.toFixed(1)}`);
    }
    return parts.join("|");
  }

  function ensureGroupCacheCanvases(entry, sw, sh) {
    if (entry.color.width !== sw || entry.color.height !== sh) {
      entry.color.width = sw;
      entry.color.height = sh;
    }
    if (entry.dist.width !== sw || entry.dist.height !== sh) {
      entry.dist.width = sw;
      entry.dist.height = sh;
    }
  }

  /**
   * Whether this glass build should produce a distance field for silver molding.
   * Live glass paint/move defers dist (and metal remold) until settle; live erase keeps
   * dist so metal can remold without unwrapping mid-gesture.
   * @param {"live"|"full"} quality
   * @param {number | null} [layerId]
   */
  function glassNeedsDist(quality, layerId = null) {
    if (!hasSilverStrokes(layerId)) return false;
    if (quality !== "live") return true;
    return !!(drag && drag.kind === "erase");
  }

  /**
   * @param {"live"|"full"} quality
   * @param {{ needDist?: boolean, layerId?: number }} [opts]
   */
  function buildGlassLayer(quality = "full", opts) {
    const needDist = !!(opts && opts.needDist);
    const layerId = opts && opts.layerId != null ? opts.layerId : null;
    const cachePrefix = layerId == null ? "" : `${layerId}|`;
    // Live frames skip the group-cache hop for misses (GL → glassLayer directly).
    // Full settle writes the cache so sibling colors stay cheap on later edits.
    const writeGroupCache = quality === "full";
    const c = glassLayerCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, glassLayer.canvas.width, glassLayer.canvas.height);
    glassLayer.hasDist = false;
    if (needDist) {
      // distance layer starts as "far outside" (black); groups are max-ed in with "lighten"
      const dc = glassDistCtx;
      dc.setTransform(1, 0, 0, 1, 0, 0);
      dc.globalCompositeOperation = "source-over";
      dc.fillStyle = "#000";
      dc.fillRect(0, 0, glassLayer.dist.width, glassLayer.dist.height);
    }
    // Unique per build so glassProbe/isOnTop don't reuse another layer's distance field.
    glassLayer.builtVersion =
      glassLayer.version * 10000 + (layerId == null ? 0 : layerId + 1);
    glassLayer.builtQuality = quality;

    const list = strokesOfKind("glass", layerId);
    glassLayer.empty = list.length === 0;
    if (glassLayer.empty) {
      if (layerId == null) {
        clearGlassGroupCache();
      } else {
        for (const key of [...glassGroupCache.keys()]) {
          if (key.startsWith(cachePrefix)) glassGroupCache.delete(key);
        }
      }
      return;
    }

    // Group by color, in order of first appearance
    const groups = new Map();
    for (const s of list) {
      if (!groups.has(s.color)) groups.set(s.color, []);
      groups.get(s.color).push(s);
    }

    // Drop cache entries for this layer's colors that are no longer present
    for (const key of [...glassGroupCache.keys()]) {
      if (layerId != null && !key.startsWith(cachePrefix)) continue;
      const colorKey = layerId == null ? key : key.slice(cachePrefix.length);
      if (!groups.has(colorKey)) glassGroupCache.delete(key);
    }

    const maxArea = quality === "live" ? SILVER.liveArea : 0;
    const upscale = quality === "live";
    const dc = glassDistCtx;

    for (const [colorId, group] of groups) {
      const col = glassColorById(colorId);
      const cacheKey = `${cachePrefix}${colorId}`;
      if (glassGL) {
        const sig = glassGroupSignature(group);
        let entry = glassGroupCache.get(cacheKey);
        // Live may reuse a settled full-quality cache for unchanged sibling colors.
        const cacheHit =
          entry &&
          entry.sig === sig &&
          (!needDist || entry.hasDist) &&
          (entry.quality === quality || (quality === "live" && entry.quality === "full"));

        if (cacheHit) {
          // Composite cached group into the full-canvas glass layer (upscale when live)
          c.imageSmoothingEnabled = upscale;
          c.drawImage(
            entry.color,
            0,
            0,
            entry.color.width,
            entry.color.height,
            entry.x * dpr,
            entry.y * dpr,
            entry.w * dpr,
            entry.h * dpr
          );
          if (needDist && entry.hasDist) {
            dc.imageSmoothingEnabled = upscale;
            dc.globalCompositeOperation = "lighten";
            dc.drawImage(
              entry.dist,
              0,
              0,
              entry.dist.width,
              entry.dist.height,
              entry.x * dpr,
              entry.y * dpr,
              entry.w * dpr,
              entry.h * dpr
            );
            dc.globalCompositeOperation = "source-over";
            glassLayer.hasDist = true;
          }
          continue;
        }

        let rect = null;
        try {
          rect = glassGL.render(group, {
            goo: GLASS.goo,
            threshold: GLASS.threshold,
            domeK: GLASS.domeK,
            tintLight: col.lightRgb,
            tintDeep: col.deepRgb,
            maxArea,
          });
        } catch (err) {
          disableGlassGL(err);
          buildGlassLayer(quality, opts);
          return;
        }
        if (!rect) {
          glassGroupCache.delete(cacheKey);
          continue;
        }

        // Live: blit GL straight into the layer (skip intermediate cache canvas).
        // Full: also stash into glassGroupCache for later hits.
        c.imageSmoothingEnabled = upscale;
        c.drawImage(
          glassGL.canvas,
          rect.sx,
          rect.sy,
          rect.sw,
          rect.sh,
          rect.x * dpr,
          rect.y * dpr,
          rect.w * dpr,
          rect.h * dpr
        );

        // Full settle: stash colour into the group cache before renderDist overwrites the GL canvas.
        if (writeGroupCache) {
          if (!entry) {
            entry = {
              sig: "",
              quality,
              hasDist: false,
              color: document.createElement("canvas"),
              dist: document.createElement("canvas"),
              x: 0,
              y: 0,
              w: 0,
              h: 0,
            };
            glassGroupCache.set(cacheKey, entry);
          }
          ensureGroupCacheCanvases(entry, rect.sw, rect.sh);
          const ec = entry.color.getContext("2d");
          ec.setTransform(1, 0, 0, 1, 0, 0);
          ec.clearRect(0, 0, rect.sw, rect.sh);
          ec.imageSmoothingEnabled = false;
          ec.drawImage(glassGL.canvas, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.sw, rect.sh);
          entry.hasDist = false;
          entry.sig = sig;
          entry.quality = quality;
          entry.x = rect.x;
          entry.y = rect.y;
          entry.w = rect.w;
          entry.h = rect.h;
        } else {
          // Live miss: drop stale cache entry so a later full settle rebuilds cleanly.
          glassGroupCache.delete(cacheKey);
        }

        if (needDist) {
          const dr = glassGL.renderDist();
          if (dr) {
            dc.imageSmoothingEnabled = upscale;
            dc.globalCompositeOperation = "lighten";
            dc.drawImage(
              glassGL.canvas,
              dr.sx,
              dr.sy,
              dr.sw,
              dr.sh,
              dr.x * dpr,
              dr.y * dpr,
              dr.w * dpr,
              dr.h * dpr
            );
            dc.globalCompositeOperation = "source-over";
            glassLayer.hasDist = true;
            if (writeGroupCache && entry) {
              const ed = entry.dist.getContext("2d");
              ed.setTransform(1, 0, 0, 1, 0, 0);
              ed.clearRect(0, 0, dr.sw, dr.sh);
              ed.imageSmoothingEnabled = false;
              ed.drawImage(glassGL.canvas, dr.sx, dr.sy, dr.sw, dr.sh, 0, 0, dr.sw, dr.sh);
              entry.hasDist = true;
            }
          }
        }
      } else {
        // Simple fallback: flat translucent round-cap strokes
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.lineCap = "round";
        c.lineJoin = "round";
        c.globalAlpha = 0.82;
        c.strokeStyle = col.deep;
        c.fillStyle = col.deep;
        for (const s of group) {
          c.lineWidth = s.width;
          if (s.points.length === 1) {
            c.beginPath();
            c.arc(s.points[0].x, s.points[0].y, s.width / 2, 0, Math.PI * 2);
            c.fill();
          } else {
            strokePolyline(s.points, c);
          }
        }
        c.globalAlpha = 1;
        c.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
  }

  /** @param {"live"|"full"} [quality] @param {number} [layerId] */
  function drawGlass(quality = "full", layerId) {
    stage.dataset.glassRenderer = glassGL ? "webgl" : "simple";
    const needDist = glassNeedsDist(quality, layerId);
    // Always rebuild per layer so sequential layer passes don't skip via global stale flags.
    buildGlassLayer(quality, { needDist, layerId });
    if (glassLayer.empty) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(glassLayer.canvas, 0, 0);
    ctx.restore();
  }

  function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /** One sliding-window box blur pass along a single axis. */
  function blur1d(src, dst, count, len, step, lineStep, r) {
    const inv = 1 / (2 * r + 1);
    for (let l = 0; l < count; l++) {
      const base = l * lineStep;
      let acc = 0;
      const lim = Math.min(r, len - 1);
      for (let i = 0; i <= lim; i++) acc += src[base + i * step];
      for (let i = 0; i < len; i++) {
        dst[base + i * step] = acc * inv;
        const add = i + r + 1;
        if (add < len) acc += src[base + add * step];
        const sub = i - r;
        if (sub >= 0) acc -= src[base + sub * step];
      }
    }
  }

  /** Gaussian-ish blur (three box passes each way), in place. */
  function gaussBlur(a, tmp, w, h, sigma) {
    if (sigma < 0.5) return;
    const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
    for (let k = 0; k < 3; k++) {
      blur1d(a, tmp, h, w, 1, w, r);
      blur1d(tmp, a, w, h, w, 1, r);
    }
  }

  function edt1d(f, d, v, z, n) {
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let p = v[k];
      let s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
      while (s <= z[k]) {
        k--;
        p = v[k];
        s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      d[q] = (q - p) * (q - p) + f[p];
    }
  }

  /** Euclidean distance from every inside pixel to the nearest outside pixel. */
  function distanceInside(field, thr, w, h, out) {
    const INF = 1e10;
    const n = Math.max(w, h);
    const f = new Float64Array(n);
    const d = new Float64Array(n);
    const z = new Float64Array(n + 1);
    const v = new Int32Array(n);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = field[y * w + x] >= thr ? INF : 0;
      edt1d(f, d, v, z, h);
      for (let y = 0; y < h; y++) out[y * w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) f[x] = out[row + x];
      edt1d(f, d, v, z, w);
      for (let x = 0; x < w; x++) out[row + x] = Math.sqrt(d[x]);
    }
  }

  // --- Procedural studio environment the silver reflects -------------------
  function unit3(x, y, z) {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  }
  const ENV_KEY = unit3(-0.5, -0.62, 0.6); // big soft box, upper-left
  const ENV_STRIP = unit3(0.78, -0.3, 0.28); // thin strip light, right
  const ENV_DARK = unit3(0.55, 0.65, 0.3); // black flag, lower-right
  const ENV_DARK2 = unit3(-0.78, 0.4, 0.22); // second, smaller flag, lower-left

  /** Luminance seen along reflection direction r (unit). z+ points at the viewer. */
  function envLum(rx, ry, rz) {
    // Bright ceiling, mid-grey horizon, light bench below
    let v = rz >= 0 ? 0.74 + 0.12 * rz : 0.74 + 0.16 * rz;
    // Dark wall ring between zenith and horizon — gives the classic chrome rim band
    const t = (rz - 0.36) / 0.2;
    v *= 1 - 0.82 * Math.exp(-t * t);

    const dk = rx * ENV_KEY[0] + ry * ENV_KEY[1] + rz * ENV_KEY[2];
    v += (1 - v) * smoothstep(0.84, 0.94, dk);

    const dd1 = rx * ENV_DARK[0] + ry * ENV_DARK[1] + rz * ENV_DARK[2];
    v *= 1 - 0.88 * smoothstep(0.3, 0.8, dd1);
    const dd2 = rx * ENV_DARK2[0] + ry * ENV_DARK2[1] + rz * ENV_DARK2[2];
    v *= 1 - 0.7 * smoothstep(0.55, 0.88, dd2);

    const ds = rx * ENV_STRIP[0] + ry * ENV_STRIP[1] + rz * ENV_STRIP[2];
    v = Math.max(v, smoothstep(0.975, 0.992, ds));

    return Math.pow(Math.min(1, Math.max(0, v)), 1.12);
  }

  function emptyMetal(layerId = null) {
    metal.empty = true;
    metal.glEmpty = true;
    metal.builtVersion = metal.version;
    const entry = getMetalLayerCache(layerId);
    const c = entry.canvas.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
    entry.empty = true;
    entry.version = metal.version;
    entry.quality = metal.builtQuality || "full";
  }

  function widthBucket(w) {
    return w < 10 ? 0 : w < 20 ? 1 : 2;
  }

  /**
   * CPU shade one same-color metal group into metal.canvas.
   * Returns false when the group has no drawable extent.
   */
  function buildMetalGroup(list, col, quality) {
    // --- Extents + weight statistics
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxW = 0;
    let sumW = 0;
    const bucketMinW = [Infinity, Infinity, Infinity];
    for (const s of list) {
      sumW += s.width;
      maxW = Math.max(maxW, s.width);
      const b = widthBucket(s.width);
      bucketMinW[b] = Math.min(bucketMinW[b], s.width);
      for (const p of s.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
    const meanW = sumW / list.length;

    const margin = maxW * 1.1 + 18;
    const x0 = Math.floor(Math.max(minX - margin, -300));
    const y0 = Math.floor(Math.max(minY - margin, -300));
    const x1 = Math.ceil(Math.min(maxX + margin, width + 300));
    const y1 = Math.ceil(Math.min(maxY + margin, height + 300));
    if (x1 - x0 < 2 || y1 - y0 < 2) return false;

    // s = bitmap pixels per CSS pixel. Match the screen's device pixel ratio so
    // the silver is drawn 1:1 with the display; only drop resolution when the
    // bounding box would exceed the pixel budget.
    const area = (x1 - x0) * (y1 - y0);
    const budget = quality === "live" ? SILVER.liveArea : SILVER.fullArea;
    const devArea = area * dpr * dpr;
    const s = dpr * Math.min(1, Math.sqrt(budget / devArea));
    const gw = Math.max(2, Math.ceil((x1 - x0) * s));
    const gh = Math.max(2, Math.ceil((y1 - y0) * s));
    const n = gw * gh;

    // --- 1. Rasterise strokes, one colour channel per weight bucket
    if (maskCanvas.width !== gw || maskCanvas.height !== gh) {
      maskCanvas.width = gw;
      maskCanvas.height = gh;
    }
    const m = maskCtx;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = "source-over";
    m.fillStyle = "#000";
    m.fillRect(0, 0, gw, gh);
    m.setTransform(s, 0, 0, s, -x0 * s, -y0 * s);
    m.globalCompositeOperation = "lighter";
    m.lineCap = "round";
    m.lineJoin = "round";
    const channelColor = ["#f00", "#0f0", "#00f"];
    const bucketUsed = [false, false, false];
    for (const st of list) {
      const b = widthBucket(st.width);
      bucketUsed[b] = true;
      m.strokeStyle = channelColor[b];
      m.fillStyle = channelColor[b];
      m.lineWidth = st.width;
      if (st.points.length === 1) {
        m.beginPath();
        m.arc(st.points[0].x, st.points[0].y, st.width / 2, 0, Math.PI * 2);
        m.fill();
      } else {
        strokePolyline(st.points, m);
      }
    }
    const px = m.getImageData(0, 0, gw, gh).data;

    // --- 2. Metaball field: blur each bucket (radius ~ its thinnest stroke), sum
    const F = buf("F", n);
    const A = buf("A", n);
    const T = buf("T", n);
    F.fill(0, 0, n);
    for (let ch = 0; ch < 3; ch++) {
      if (!bucketUsed[ch]) continue;
      for (let i = 0; i < n; i++) A[i] = px[i * 4 + ch] / 255;
      gaussBlur(A, T, gw, gh, SILVER.goo * bucketMinW[ch] * s);
      for (let i = 0; i < n; i++) F[i] += A[i];
    }

    // --- 3. Merged silhouette
    const thr = SILVER.threshold;
    const C = buf("C", n);
    for (let i = 0; i < n; i++) C[i] = smoothstep(thr - 0.05, thr + 0.05, F[i]);

    // --- 4. Height map: round-over edge + soft dome across larger pools
    const Rg = Math.max(1.5, 0.5 * meanW * s);
    const D = buf("D", n, Float64Array);
    distanceInside(F, thr, gw, gh, D);

    const H = buf("H", n);
    for (let i = 0; i < n; i++) A[i] = C[i];
    gaussBlur(A, T, gw, gh, 1.8 * Rg);
    for (let y = 0; y < gh; y++) {
      const wy = y0 + y / s;
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        const di = D[i];
        if (di > 0) {
          const t = Math.min(1, Math.max(0, di - 0.5) / Rg);
          const u = 1 - t;
          const pool = A[i] * A[i];
          // Slow ripples so big pools reflect in swoops instead of one flat tone
          const wx = x0 + x / s;
          const wob =
            Math.sin(wx * 0.034 + Math.sin(wy * 0.021) * 2.1) *
            Math.cos(wy * 0.029 + Math.cos(wx * 0.017) * 1.7);
          H[i] = Rg * Math.sqrt(1 - u * u) + Rg * pool * (1.4 + 0.55 * wob);
        } else {
          H[i] = 0;
        }
      }
    }
    // Take the stair-steps out of the distance field
    gaussBlur(H, T, gw, gh, 1.0);

    // --- 5. Soft shadow source
    const S = buf("S", n);
    for (let i = 0; i < n; i++) S[i] = C[i];
    gaussBlur(S, T, gw, gh, Math.max(1.2, 0.5 * Rg));
    const shScale = Math.min(2, Math.max(0.6, (meanW * 0.5) / 7));
    const sx1 = Math.round(1.0 * shScale * s);
    const sy1 = Math.round(3.0 * shScale * s);
    const sx2 = Math.round(0.3 * shScale * s);
    const sy2 = Math.max(1, Math.round(0.9 * shScale * s));

    // --- 6. Shade: normals from the height map, reflect the studio (metal-tinted)
    if (metal.canvas.width !== gw || metal.canvas.height !== gh) {
      metal.canvas.width = gw;
      metal.canvas.height = gh;
    }
    const img = metalCtx.createImageData(gw, gh);
    const out = img.data;
    const SH_R = 28;
    const SH_G = 36;
    const SH_B = 44;
    const loR = col.deepRgb[0] * 0.15 * 255;
    const loG = col.deepRgb[1] * 0.15 * 255;
    const loB = col.deepRgb[2] * 0.15 * 255;
    const hiR = col.lightRgb[0] * 255;
    const hiG = col.lightRgb[1] * 255;
    const hiB = col.lightRgb[2] * 255;

    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        const c = C[i];

        // Shadow
        const ax = Math.min(gw - 1, Math.max(0, x - sx1));
        const ay = Math.min(gh - 1, Math.max(0, y - sy1));
        const bx = Math.min(gw - 1, Math.max(0, x - sx2));
        const by = Math.min(gh - 1, Math.max(0, y - sy2));
        let aS = 1 - (1 - 0.3 * S[ay * gw + ax]) * (1 - 0.3 * S[by * gw + bx]);
        aS *= 1 - c;

        let r = SH_R;
        let g = SH_G;
        let b = SH_B;
        let alpha = aS;

        if (c > 0.003) {
          const xl = x > 0 ? H[i - 1] : H[i];
          const xr = x < gw - 1 ? H[i + 1] : H[i];
          const yu = y > 0 ? H[i - gw] : H[i];
          const yd = y < gh - 1 ? H[i + gw] : H[i];
          const gx = (xr - xl) * 0.5;
          const gy = (yd - yu) * 0.5;
          const nz = 1 / Math.sqrt(gx * gx + gy * gy + 1);
          const nx = -gx * nz;
          const ny = -gy * nz;
          const v = envLum(2 * nz * nx, 2 * nz * ny, 2 * nz * nz - 1);

          const cr = Math.min(255, loR + hiR * v);
          const cg = Math.min(255, loG + hiG * v);
          const cb = Math.min(255, loB + hiB * v);

          alpha = c + aS * (1 - c);
          const k = aS * (1 - c);
          r = (cr * c + SH_R * k) / alpha;
          g = (cg * c + SH_G * k) / alpha;
          b = (cb * c + SH_B * k) / alpha;
        }

        const o = i * 4;
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        out[o + 3] = alpha * 255;
      }
    }
    metalCtx.putImageData(img, 0, 0);

    metal.x = x0;
    metal.y = y0;
    metal.w = gw / s;
    metal.h = gh / s;
    return true;
  }

  function buildMetal(quality, layerId = null) {
    const list = strokesOfKind("silver", layerId);
    if (list.length === 0) {
      metal.builtQuality = quality;
      emptyMetal(layerId);
      return;
    }

    const groups = new Map();
    for (const s of list) {
      if (!groups.has(s.color)) groups.set(s.color, []);
      groups.get(s.color).push(s);
    }

    const c = metalLayerCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, metal.layer.width, metal.layer.height);
    c.imageSmoothingEnabled = true;
    metal.empty = true;

    for (const [colorId, group] of groups) {
      const col = metalPresetById(colorId);
      if (!buildMetalGroup(group, col, quality)) continue;
      c.drawImage(
        metal.canvas,
        0,
        0,
        metal.canvas.width,
        metal.canvas.height,
        metal.x * dpr,
        metal.y * dpr,
        metal.w * dpr,
        metal.h * dpr
      );
      metal.empty = false;
    }

    metal.builtVersion = metal.version;
    metal.builtQuality = quality;
  }

  function drawMetalGL(quality = "full", layerId = null) {
    if (silverGL.isLost()) {
      disableGL(new Error("WebGL context lost"));
      return false;
    }

    const cached = getMetalLayerCache(layerId);
    // Honor deferMetal: reuse the last good per-layer bitmap while metal.version is unchanged
    // (live glass paint/move/erase). Full-quality cache is fine to blit during live frames.
    if (
      cached.version === metal.version &&
      cached.version >= 0 &&
      (cached.quality === quality || quality === "live")
    ) {
      if (!cached.empty) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(cached.canvas, 0, 0);
        ctx.restore();
      }
      metal.glEmpty = cached.empty;
      metal.builtVersion = metal.version;
      metal.builtQuality = cached.quality;
      return true;
    }

    // Rebuild this layer into metal.layer, then stash a blit copy for deferred frames.
    try {
      const list = strokesOfKind("silver", layerId);
      // Live frames cap resolution (same budget as glass). Full settles at native DPR.
      const maxArea = quality === "live" ? SILVER.liveArea : 0;
      // Glass molding stays on during live erase so metal does not unwrap mid-gesture.
      // Mold only against this layer's glass (already in glassLayer scratch).
      const glass =
        glassGL && !glassLayer.empty && glassLayer.hasDist
          ? { color: glassLayer.canvas, dist: glassLayer.dist, version: glassLayer.builtVersion }
          : null;

      // Group by metal color within this layer (same-color fuses; no cross-layer merge)
      const groups = new Map();
      for (const s of list) {
        if (!groups.has(s.color)) groups.set(s.color, []);
        groups.get(s.color).push(s);
      }

      const c = metalLayerCtx;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, metal.layer.width, metal.layer.height);
      c.imageSmoothingEnabled = false; // 1:1 device pixels
      metal.glEmpty = true;
      for (const [colorId, colorGroup] of groups) {
        const col = metalPresetById(colorId);
        const molded = [];
        const onTop = [];
        for (const s of colorGroup) (glass && isOnTop(s) ? onTop : molded).push(s);
        for (const [group, g] of [
          [molded, glass],
          [onTop, null],
        ]) {
          if (group.length === 0) continue;
          const r = silverGL.render(group, {
            ...SILVER,
            maxArea,
            glass: g,
            wrap: WRAP,
            tintLight: col.lightRgb,
            tintDeep: col.deepRgb,
          });
          if (!r) continue;
          c.drawImage(
            silverGL.canvas,
            r.sx,
            r.sy,
            r.sw,
            r.sh,
            r.x * dpr,
            r.y * dpr,
            r.w * dpr,
            r.h * dpr
          );
          metal.glEmpty = false;
        }
      }
    } catch (err) {
      disableGL(err);
      return false;
    }
    metal.builtVersion = metal.version;
    metal.builtQuality = quality;
    storeMetalLayerCache(layerId, quality);
    if (metal.glEmpty) return true;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(metal.layer, 0, 0);
    ctx.restore();
    return true;
  }

  // Low-res CPU copy of the coarse glass edge distance, read back once per glass build, to
  // tell which silver strokes lie entirely inside a glass piece (those sit on top, unmolded).
  const GLASS_PROBE_SCALE = 0.25;
  const glassProbe = { canvas: document.createElement("canvas"), version: -1, data: null, w: 0, h: 0, s: 1 };
  const glassProbeCtx = glassProbe.canvas.getContext("2d", { willReadFrequently: true });

  /** Signed distance (CSS px, + inside, about +-64) from p to the nearest glass edge. */
  function glassSdAt(x, y) {
    const gp = glassProbe;
    if (gp.version !== glassLayer.builtVersion) {
      gp.w = Math.max(1, Math.round(glassLayer.dist.width * GLASS_PROBE_SCALE));
      gp.h = Math.max(1, Math.round(glassLayer.dist.height * GLASS_PROBE_SCALE));
      gp.canvas.width = gp.w;
      gp.canvas.height = gp.h;
      glassProbeCtx.imageSmoothingEnabled = true;
      glassProbeCtx.drawImage(glassLayer.dist, 0, 0, gp.w, gp.h);
      gp.data = glassProbeCtx.getImageData(0, 0, gp.w, gp.h).data;
      gp.s = gp.w / Math.max(1, width);
      gp.version = glassLayer.builtVersion;
    }
    const px = Math.round(x * gp.s);
    const py = Math.round(y * gp.s);
    if (px < 0 || py < 0 || px >= gp.w || py >= gp.h) return -64;
    return (gp.data[(py * gp.w + px) * 4 + 1] / 255 - 0.5) * 128;
  }

  function isOnTop(s) {
    const pts = s.points;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const key = `${glassLayer.builtVersion}|${pts.length}|${a.x}|${a.y}|${b.x}|${b.y}|${s.width}`;
    if (s._onTop && s._onTop.key === key) return s._onTop.v;
    const need = s.width / 2 + WRAP.lipOverlap + 1;
    let v = true;
    for (const p of pts) {
      if (glassSdAt(p.x, p.y) <= need) {
        v = false;
        break;
      }
    }
    s._onTop = { key, v };
    return v;
  }

  function drawMetal(quality, layerId = null) {
    if (silverGL && drawMetalGL(quality, layerId)) {
      stage.dataset.renderer = "webgl";
      return;
    }
    stage.dataset.renderer = "cpu";
    buildMetal(quality, layerId);
    if (metal.empty) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(metal.layer, 0, 0);
    ctx.restore();
  }

  /** Halo behind the selected stroke; drawn at the layer the stroke lives on. */
  function drawSelection(kind, layerId = null) {
    if (tool !== "select" || selectedId == null) return;
    const sel = strokes.find((st) => st.id === selectedId);
    if (!sel || sel.kind !== kind) return;
    if (layerId != null && sel.layerId !== layerId) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(70, 120, 160, 0.45)";
    ctx.fillStyle = "rgba(70, 120, 160, 0.45)";
    ctx.lineWidth = sel.width + 12;
    if (sel.points.length === 1) {
      ctx.beginPath();
      ctx.arc(sel.points[0].x, sel.points[0].y, sel.width / 2 + 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      strokePolyline(sel.points);
    }
    ctx.restore();
  }

  /** quality "live" = fast, low-res (while drawing / dragging); "full" = settled. */
  function render(quality = "full") {
    drawWorkbench();
    // Document layers bottom → top; within each: glass then silver (metal molds to same-layer glass).
    for (const layer of layers) {
      if (!layer.visible) continue;
      drawSelection("glass", layer.id);
      drawGlass(quality, layer.id);
      drawSelection("silver", layer.id);
      drawMetal(quality, layer.id);
    }
    if (quality === "full" || openLibrary === "layers") refreshLayerThumbnails();
  }

  let rafId = 0;
  let pendingQuality = "live";
  function scheduleRender(quality = "live") {
    if (quality === "full") pendingQuality = "full";
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      const q = pendingQuality;
      pendingQuality = "live";
      render(q);
    });
  }

  function appendPoint(p) {
    if (!activeStroke) return;
    const pts = activeStroke.points;
    if (pts.length === 0 || dist(pts[pts.length - 1], p) >= 1.4) {
      pts.push(p);
      // defer silver remold while painting glass; remold once on pointer up
      markDirty(activeStroke.kind, { deferMetal: activeStroke.kind === "glass" });
      scheduleRender("live");
    }
  }

  function deleteSelected() {
    if (selectedId == null) return;
    pushHistory();
    const removed = strokes.find((s) => s.id === selectedId);
    strokes = strokes.filter((s) => s.id !== selectedId);
    selectedId = null;
    syncChrome();
    if (removed) markDirty(removed.kind);
    render();
  }

  const PASTE_OFFSET = 16;

  function cloneStrokeForClipboard(s) {
    return {
      id: s.id,
      kind: s.kind,
      color: s.color,
      width: s.width,
      layerId: s.layerId,
      points: s.points.map((p) => ({ x: p.x, y: p.y })),
    };
  }

  function pasteStrokeFromData(data, { offsetX = PASTE_OFFSET, offsetY = PASTE_OFFSET } = {}) {
    if (!ensureActiveLayerDrawable()) return null;
    pushHistory();
    const clone = {
      id: nextStrokeId++,
      kind: data.kind,
      color: data.color,
      width: data.width,
      layerId: activeLayerId,
      points: data.points.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY })),
    };
    strokes.push(clone);
    selectedId = clone.id;
    syncChrome();
    markDirty(clone.kind);
    render();
    return clone;
  }

  function copySelected() {
    if (tool !== "select" || selectedId == null) return false;
    const s = strokes.find((st) => st.id === selectedId);
    if (!s) return false;
    strokeClipboard = cloneStrokeForClipboard(s);
    return true;
  }

  function pasteClipboard() {
    if (strokeClipboard == null) return false;
    if (tool !== "select") setTool("select");
    return !!pasteStrokeFromData(strokeClipboard);
  }

  function duplicateSelected() {
    if (tool !== "select" || selectedId == null) return false;
    const s = strokes.find((st) => st.id === selectedId);
    if (!s) return false;
    return !!pasteStrokeFromData(s);
  }

  function armClearConfirm() {
    if (clearArmed) return;
    clearArmed = true;
    clearBtn.classList.add("is-confirm");
    clearBtn.textContent = "Confirm";
    clearBtn.title = "Click again to clear all silver and glass";
    clearBtn.setAttribute("aria-label", "Confirm clear all");
    window.clearTimeout(clearArmTimer);
    clearArmTimer = window.setTimeout(disarmClearConfirm, CLEAR_ARM_MS);
  }

  function disarmClearConfirm() {
    if (!clearArmed && !clearBtn.classList.contains("is-confirm")) {
      window.clearTimeout(clearArmTimer);
      clearArmTimer = 0;
      return;
    }
    clearArmed = false;
    window.clearTimeout(clearArmTimer);
    clearArmTimer = 0;
    clearBtn.classList.remove("is-confirm");
    clearBtn.textContent = "Clear";
    clearBtn.title = "Clear all silver and glass";
    clearBtn.setAttribute("aria-label", "Clear all");
  }

  function onClearClick() {
    if (!clearArmed) {
      armClearConfirm();
      return;
    }
    clearAll();
  }

  function clearAll() {
    const hasContent = strokes.length > 0 || !!activeStroke || layers.length > 1;
    if (!hasContent) return;
    pushHistory();
    strokes = [];
    activeStroke = null;
    selectedId = null;
    drag = null;
    layers = [{ id: 1, name: "Layer 1", visible: true }];
    activeLayerId = 1;
    nextLayerId = Math.max(nextLayerId, 2);
    disarmClearConfirm();
    syncChrome();
    syncLayersPanel();
    markAllDirty();
    render();
  }

  function downloadPng() {
    if (activeStroke || drag) return;

    const prevSelected = selectedId;
    selectedId = null;
    render("full");

    const stamp = new Date().toISOString().slice(0, 10);
    canvas.toBlob((blob) => {
      selectedId = prevSelected;
      render("full");
      syncChrome();
      if (!blob) return;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jewl-${stamp}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (aboutOpen) {
      closeAbout();
      return;
    }
    closeLibraries();
    const p = pointerPos(e);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      /* synthetic / already released */
    }

    // Select — pick, drag, and delete strokes on the active layer only.
    if (tool === "select") {
      if (!isActiveLayerDrawable()) {
        showToast("Unhide this layer to select.");
        return;
      }
      const hit = hitStrokeAt(p);
      if (hit) {
        selectedId = hit.id;
        drag = {
          kind: "move-stroke",
          start: p,
          origin: {},
          last: p,
          strokeId: hit.id,
          moved: false,
        };
        stage.classList.add("dragging");
        syncChrome();
        render();
        return;
      }

      selectedId = null;
      syncChrome();
      render();
      return;
    }

    // Eraser — punch a Size-scaled circle through strokes; one undo entry per gesture.
    if (tool === "erase") {
      if (!ensureActiveLayerDrawable()) return;
      const hadSelection = selectedId != null;
      selectedId = null;
      eraseCursor = p;
      syncEraseCursor();
      drag = { kind: "erase", start: p, origin: {}, last: p, erased: false };
      eraseAt(p);
      if (hadSelection) syncChrome();
      return;
    }

    // Draw paints a new stroke with the active material; it never moves anything
    if (!ensureActiveLayerDrawable()) return;
    selectedId = null;
    activeStroke = {
      id: nextStrokeId++,
      kind: material === "glass" ? "glass" : "silver",
      color: material === "glass" ? glassColor : metalPreset,
      points: [p],
      width: thickness,
      layerId: activeLayerId,
    };
    drag = { kind: "draw", start: p, origin: {}, last: p };
    syncChrome();
  }

  function onPointerMove(e) {
    const p = pointerPos(e);

    if (tool === "erase") {
      eraseCursor = p;
      syncEraseCursor();
      if (!drag) return;
    }

    if (tool === "select" && !drag) {
      const over = hitStrokeAt(p);
      stage.classList.toggle("over-object", !!over);
    }

    if (!drag) return;

    if (drag.kind === "draw") {
      appendPoint(p);
      drag.last = p;
      return;
    }

    if (drag.kind === "erase") {
      // Same sample spacing as draw so erase feedback keeps pace with painting.
      if (dist(drag.last, p) >= 1.4) {
        eraseAt(p);
        drag.last = p;
      }
      return;
    }

    if (drag.kind === "move-stroke") {
      const dx = p.x - drag.last.x;
      const dy = p.y - drag.last.y;
      if (dx !== 0 || dy !== 0) {
        if (!drag.moved) {
          pushHistory();
          drag.moved = true;
        }
        const stroke = strokes.find((s) => s.id === drag.strokeId);
        if (stroke) {
          for (const pt of stroke.points) {
            pt.x += dx;
            pt.y += dy;
          }
          markDirty(stroke.kind, { deferMetal: stroke.kind === "glass" });
        }
      }
      drag.last = p;
      scheduleRender("live");
    }
  }

  function onPointerUp(e) {
    if (!drag) return;

    if (drag.kind === "draw" && activeStroke) {
      if (activeStroke.points.length >= 2) {
        pushHistory();
        strokes.push(activeStroke);
      }
      // settle: remold silver against the finished glass stroke
      markDirty(activeStroke.kind);
      activeStroke = null;
    } else if (drag.kind === "move-stroke" && drag.moved) {
      const stroke = strokes.find((s) => s.id === drag.strokeId);
      // remold silver once after a glass move (live frames deferred it)
      if (stroke && stroke.kind === "glass") markDirty("glass");
    } else if (drag.kind === "erase" && drag.erased) {
      // Settle at full quality (covers coalesced geometry that skipped live remolds).
      markAllDirty();
    }

    drag = null;
    stage.classList.remove("dragging");
    syncChrome();
    render();

    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* already released */
    }
  }

  function onPointerLeave() {
    if (tool !== "erase" || drag) return;
    eraseCursor = null;
    syncEraseCursor();
  }

  // Events
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);

  thicknessInput.addEventListener("input", () => {
    setThickness(Number(thicknessInput.value));
  });

  thicknessValue.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitThicknessValue();
      thicknessValue.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      thicknessValue.value = String(thickness);
      thicknessValue.blur();
      closeLibraries();
    }
  });
  thicknessValue.addEventListener("blur", () => {
    commitThicknessValue();
  });
  thicknessValue.addEventListener("pointerdown", (e) => e.stopPropagation());

  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);
  deleteBtn.addEventListener("click", deleteSelected);
  duplicateBtn.addEventListener("click", duplicateSelected);
  clearBtn.addEventListener("click", onClearClick);
  downloadBtn.addEventListener("click", downloadPng);

  if (aboutBtn) {
    aboutBtn.addEventListener("click", (e) => {
      e.preventDefault();
      toggleAbout();
    });
  }
  if (aboutCloseBtn) {
    aboutCloseBtn.addEventListener("click", (e) => {
      e.preventDefault();
      closeAbout();
    });
  }
  if (aboutLayer) {
    aboutLayer.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (
        e.target instanceof Element &&
        e.target.closest("[data-about-dismiss]")
      ) {
        closeAbout();
      }
    });
  }
  if (aboutPhoto) {
    aboutPhoto.addEventListener("error", syncAboutPhoto);
    aboutPhoto.addEventListener("load", syncAboutPhoto);
    syncAboutPhoto();
  }

  selectBtn.addEventListener("click", () => setTool("select"));
  eraseBtn.addEventListener("click", () => setTool("erase"));
  metalBtn.addEventListener("click", () => activateDrawMaterial("metal"));
  glassBtn.addEventListener("click", () => activateDrawMaterial("glass"));
  sizeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSizePanel();
  });
  sizePanel.addEventListener("pointerdown", (e) => e.stopPropagation());

  layersBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleLayersPanel();
  });
  layersPanel.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (
      armedLayerDelete &&
      e.target instanceof Element &&
      !e.target.closest(".layers-more-btn")
    ) {
      closeLayerMenus();
    }
  });
  layersList.addEventListener(
    "scroll",
    () => {
      closeLayerMenus();
    },
    { passive: true }
  );
  layersAddBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    addLayer();
  });
  layersBgSwatch.addEventListener("click", (e) => {
    e.stopPropagation();
    openBackgroundColorPicker();
  });

  dockExpandHit.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (dockCompact) setDockCompact(false);
  });

  dock.addEventListener("click", (e) => {
    if (!dockCompact) return;
    e.preventDefault();
    e.stopPropagation();
    setDockCompact(false);
  });

  function suppressNextDockClick() {
    dockClickSuppressUntil = performance.now() + DOCK_CLICK_SUPPRESS_MS;
  }

  // Swallow ghost clicks from swipe/tap expand; time-boxed so a missed click can't poison the next tool tap.
  dock.addEventListener(
    "click",
    (ev) => {
      if (performance.now() >= dockClickSuppressUntil) return;
      dockClickSuppressUntil = 0;
      ev.preventDefault();
      ev.stopPropagation();
    },
    true
  );

  dock.addEventListener("pointerdown", (e) => {
    // New gesture: any pending ghost-click suppress is stale.
    dockClickSuppressUntil = 0;
    if (e.button != null && e.button !== 0) return;
    if (
      e.target instanceof Element &&
      (e.target.closest(".preset-library") ||
        e.target.closest(".size-panel") ||
        e.target.closest(".layers-panel") ||
        e.target.closest(".color-picker"))
    ) {
      return;
    }
    // Don't capture yet — early capture retargets click to .dock and kills tool taps.
    dockSwipe = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      swiped: false,
      captured: false,
    };
  });

  dock.addEventListener("pointermove", (e) => {
    if (!dockSwipe || dockSwipe.id !== e.pointerId) return;
    const dx = e.clientX - dockSwipe.x;
    const dy = e.clientY - dockSwipe.y;
    if (dockSwipe.swiped || Math.abs(dx) <= Math.abs(dy) * 1.25) return;
    // Capture once a horizontal swipe is underway so it survives leaving the pill.
    if (!dockSwipe.captured && Math.abs(dx) >= DOCK_SWIPE_PX * 0.35) {
      dockSwipe.captured = true;
      try {
        dock.setPointerCapture(e.pointerId);
      } catch {
        /* capture unsupported */
      }
    }
    if (!dockCompact && dx <= -DOCK_SWIPE_PX) {
      dockSwipe.swiped = true;
      setDockCompact(true);
    } else if (dockCompact && dx >= DOCK_SWIPE_PX) {
      dockSwipe.swiped = true;
      setDockCompact(false);
    }
  });

  function endDockSwipe(e) {
    if (!dockSwipe || dockSwipe.id !== e.pointerId) return;
    const swiped = dockSwipe.swiped;
    const dx = e.clientX - dockSwipe.x;
    const dy = e.clientY - dockSwipe.y;
    const tapped = !swiped && Math.hypot(dx, dy) < 12;
    dockSwipe = null;
    try {
      if (dock.hasPointerCapture?.(e.pointerId)) {
        dock.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* already released */
    }
    if (swiped) {
      suppressNextDockClick();
      return;
    }
    // Compact tap: expand even if the following click is flaky on the rising icon.
    if (tapped && dockCompact) {
      setDockCompact(false);
      suppressNextDockClick();
    }
  }

  dock.addEventListener("pointerup", endDockSwipe);
  dock.addEventListener("pointercancel", endDockSwipe);

  document.addEventListener("pointerdown", (e) => {
    if (clearArmed && !clearBtn.contains(e.target)) disarmClearConfirm();
    if (
      armedLayerDelete &&
      e.target instanceof Element &&
      !e.target.closest(".layers-more-btn")
    ) {
      closeLayerMenus();
    }
    if (aboutOpen) return;
    if (openLibrary == null && colorPickerTarget == null) return;
    if (dock.contains(e.target)) return;
    closeLibraries();
  });

  window.addEventListener("keydown", (e) => {
    const meta = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const typing =
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      (e.target instanceof HTMLElement && e.target.isContentEditable);

    // Exact size field (and any future inputs): don't steal keys for tool shortcuts.
    if (typing) {
      if (!meta && !e.altKey && key === "escape") {
        if (aboutOpen) {
          e.preventDefault();
          closeAbout();
          return;
        }
        if (openLibrary != null || colorPickerTarget != null) {
          e.preventDefault();
          closeLibraries();
        }
      }
      return;
    }

    if (aboutOpen) {
      if (!meta && !e.altKey && key === "escape") {
        e.preventDefault();
        closeAbout();
      }
      return;
    }

    if (meta && key === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (meta && key === "y") {
      e.preventDefault();
      redo();
      return;
    }

    if ((e.key === "Backspace" || e.key === "Delete") && tool === "select") {
      if (selectedId != null) {
        e.preventDefault();
        deleteSelected();
      }
      return;
    }

    if (meta && key === "c") {
      if (copySelected()) e.preventDefault();
      return;
    }
    if (meta && key === "v") {
      if (pasteClipboard()) e.preventDefault();
      return;
    }
    if (meta && key === "d") {
      if (duplicateSelected()) e.preventDefault();
      return;
    }

    if (!meta && !e.altKey) {
      if (key === "d") setTool("draw");
      if (key === "s" || key === "m") setTool("select");
      if (key === "e") setTool("erase");
      if (key === "g") setMaterial("glass");
      if (key === "escape") {
        if (aboutOpen) {
          closeAbout();
          return;
        }
        if (clearArmed) {
          disarmClearConfirm();
          return;
        }
        if (closeLayerMenus()) return;
        if (openLibrary != null || colorPickerTarget != null) {
          closeLibraries();
          return;
        }
        selectedId = null;
        syncChrome();
        render();
      }
    }
  });

  /** Coalesce resize work — Safari visualViewport fires often as chrome animates. */
  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      resize();
    });
  }

  window.addEventListener("resize", scheduleResize);

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleResize);
    window.visualViewport.addEventListener("scroll", scheduleResize);
  }

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(scheduleResize).observe(stage);
  }

  buildLibraries();
  buildSizePresets();
  sizes.metal = thickness;
  sizes.glass = thickness;
  sizes.eraser = thickness;
  syncSizeUi();
  syncLayersPanel();
  stage.dataset.tool = tool;
  syncDock();
  syncChrome();
  resize();

  /** Wait until an image is loaded and decoded so the first paint is not a brown/empty flash. */
  function whenDecoded(img) {
    const ready =
      img.complete && img.naturalWidth > 0
        ? Promise.resolve()
        : new Promise((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
    return ready.then(() =>
      img.decode ? img.decode().catch(() => {}) : undefined
    );
  }

  // Hold the CSS entrance veil until wood + marble are painted once, then fade it.
  // Defer WebGL shader compile until after unveil so it does not inflate LCP render delay.
  Promise.all([whenDecoded(benchImg), whenDecoded(woodImg)]).then(() => {
    render("full");
    requestAnimationFrame(() => {
      document.body.classList.add("is-ready");
      requestAnimationFrame(() => initGPURenderers());
    });
  });
})();
