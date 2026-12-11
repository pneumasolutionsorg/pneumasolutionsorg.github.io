/* =============================================================================
   Aaron Ranjbaran — Key Projects Map · app logic
   Depends on: MapLibre GL (global maplibregl) and PROJECTS / TYPES from data.js

   Basemap: OpenFreeMap vector tiles ("positron" light, "dark" dark). No API key,
   no account, no request cap. Attribution to OpenFreeMap / OpenMapTiles /
   OpenStreetMap is required and ships inside the style itself.
   ========================================================================== */
(function () {
  "use strict";

  /* ---- 0. CONFIG ---------------------------------------------------------- */

  // Set to false to hide the "est." marker on inferred date ranges everywhere.
  const SHOW_YEAR_ESTIMATES = false;

  // Set to false to drop the combined-budget figure from the rail header.
  const SHOW_COMBINED_BUDGET = true;

  const STYLES = {
    light: "https://tiles.openfreemap.org/styles/positron",
    dark:  "https://tiles.openfreemap.org/styles/dark",
  };

  // One hue per project type, in list order.
  // Kept in step with the --t-* custom properties in css/styles.css.
  const TYPE_COLOR = {
    light: {
      "LNG & Gas Processing":       "#2D6A4F",   // green
      "Pipelines":                  "#B3382C",   // red
      "Mining & Minerals":          "#C79016",   // yellow
      "Transport & Infrastructure": "#0E7C86",   // teal
      "Buildings & Facilities":     "#1B3A6B",   // dark blue
    },
    dark: {
      "LNG & Gas Processing":       "#5FBF92",
      "Pipelines":                  "#F0705F",
      "Mining & Minerals":          "#E8C05A",
      "Transport & Infrastructure": "#4FC3CE",
      "Buildings & Facilities":     "#7C9FE0",
    },
  };

  // Basemap place names, one flat grey in each theme.
  const LABEL = {
    light: { color: "#6B7176", halo: "#FFFFFF" },
    dark:  { color: "#8D959C", halo: "#12161A" },
  };

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const darkQuery    = window.matchMedia("(prefers-color-scheme: dark)");

  // Background preference: "auto" follows the OS, "light" / "dark" override it.
  // The same key is read by the inline script in <head>, which sets data-theme
  // before first paint so the page never flashes the wrong one.
  const THEME_KEY = "arkpm-theme";
  const PREFS = ["auto", "light", "dark"];

  function readPref() {
    try {
      const v = localStorage.getItem(THEME_KEY);
      return PREFS.indexOf(v) > -1 ? v : "auto";
    } catch (e) { return "auto"; }       // private mode, blocked storage
  }
  function writePref(v) {
    try { localStorage.setItem(THEME_KEY, v); } catch (e) { /* not fatal */ }
  }

  let themePref = readPref();
  function resolveTheme() {
    return themePref === "auto" ? (darkQuery.matches ? "dark" : "light") : themePref;
  }
  let theme = resolveTheme();

  /* ---- 1. DERIVED FACTS --------------------------------------------------- */
  // Everything in the rail header is computed from data.js, so editing a
  // project updates the header without touching this file.

  function budgetToBillions(str) {
    const m = String(str || "").match(/([\d.]+)\s*([MB])/i);
    if (!m) return 0;
    const n = parseFloat(m[1]);
    return m[2].toUpperCase() === "B" ? n : n / 1000;
  }

  function formatBillions(b) {
    if (b >= 100) return "$" + Math.round(b) + "B";
    if (b >= 10)  return "$" + b.toFixed(0) + "B";
    return "$" + b.toFixed(1) + "B";
  }

  const BUDGET_B = {};
  PROJECTS.forEach((p) => { BUDGET_B[p.id] = budgetToBillions(p.budget); });
  const MAX_BUDGET_B = Math.max.apply(null, PROJECTS.map((p) => BUDGET_B[p.id])) || 1;

  function countryOf(place) {
    const parts = String(place || "").split(",");
    return parts[parts.length - 1].trim();
  }

  function yearSpan() {
    let min = Infinity, ongoing = false, max = -Infinity;
    PROJECTS.forEach((p) => {
      const years = String(p.years || "");
      const nums = years.match(/\d{4}/g) || [];
      nums.forEach((n) => {
        const v = +n;
        if (v < min) min = v;
        if (v > max) max = v;
      });
      if (/present/i.test(years)) ongoing = true;
    });
    if (!isFinite(min)) return "";
    return min + "–" + (ongoing ? "present" : max);
  }

  const FACTS = {
    projects:  PROJECTS.length,
    countries: new Set(PROJECTS.map((p) => countryOf(p.place))).size,
    combined:  formatBillions(PROJECTS.reduce((s, p) => s + BUDGET_B[p.id], 0)),
    span:      yearSpan(),
  };

  function renderStats() {
    const el = document.getElementById("rail-stats");
    const rows = [
      ["Projects",  String(FACTS.projects)],
      ["Countries", String(FACTS.countries)],
    ];
    if (SHOW_COMBINED_BUDGET) rows.push(["Combined value", FACTS.combined]);
    el.innerHTML = "";
    rows.forEach(function (r) {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = r[0];
      const dd = document.createElement("dd");
      dd.textContent = r[1];
      wrap.append(dt, dd);
      el.appendChild(wrap);
    });
    document.querySelector(".rail__role").textContent =
      "Key engineering and construction projects, " + FACTS.span;
    document.getElementById("bar-role").textContent =
      FACTS.projects + " key projects, " + FACTS.span;
  }

  /* ---- 2. MAP ------------------------------------------------------------- */

  // The projects span ~300° of longitude, so the "All" view zooms far out.
  // renderWorldCopies:false pins the globe to a SINGLE world copy so the
  // basemap never repeats into phantom duplicate continents (which made the
  // world view look like pins were in the wrong place).
  //
  // NOTE: maxBounds is kept a hair inside ±180 / ±85. MapLibre 5.6 throws
  // "Cannot read properties of null" when it sits exactly on the antimeridian
  // or the pole. The visual difference is nil.
  const WORLD_BOUNDS = [[-179.9, -84.9], [179.9, 84.9]];   // [[W,S],[E,N]] — lng first

  const NARROW = window.matchMedia("(max-width: 640px)");

  const map = new maplibregl.Map({
    container: "map",
    style: STYLES[theme],
    // Phones wrap across the date line (Australia sits left of Alaska) so the
    // Pacific-rim projects share one screen. A phone never shows a full 360°,
    // so no duplicate continents appear; desktop keeps the single copy.
    renderWorldCopies: NARROW.matches,
    // Phones get a lower floor and no hard bounds: a portrait screen is too
    // narrow to fit the full project spread (Alaska to Australia) while the
    // world-bounds lock forces the map to fill the screen top to bottom.
    minZoom: NARROW.matches ? -1 : 1,
    maxZoom: 14,
    maxBounds: NARROW.matches ? null : WORLD_BOUNDS,
    center: [0, 20],
    zoom: 1,
    attributionControl: false,   // added below so it renders compact
    dragRotate: false,           // a flat reference map; rotation adds nothing
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();

  // Keep bounds and zoom floor in step if the phone rotates or a window resizes.
  NARROW.addEventListener("change", function () {
    map.setMinZoom(NARROW.matches ? -1 : 1);
    map.setMaxBounds(NARROW.matches ? null : WORLD_BOUNDS);
    map.setRenderWorldCopies(NARROW.matches);
  });

  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

  const hoverCapable = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---- 3. STATE ----------------------------------------------------------- */

  let currentType   = "All";
  let query         = "";
  let activeId      = null;
  let hoverId       = null;
  let activeProject = null;   // kept so a theme swap can repaint the card accent

  function matches(p) {
    if (currentType !== "All" && p.type !== currentType) return false;
    if (!query) return true;
    const hay = (p.name + " " + p.owner + " " + p.place + " " + p.type + " " + p.desc).toLowerCase();
    return query.split(/\s+/).every((t) => hay.includes(t));
  }

  function visibleProjects() { return PROJECTS.filter(matches); }

  // Pin radius follows budget on a square-root scale, so AREA is roughly
  // proportional to value rather than diameter. Baked into the feature so the
  // paint expression can still layer hover and active states on top.
  function radiusFor(p) {
    return 6 + 8 * Math.sqrt(BUDGET_B[p.id] / MAX_BUDGET_B);
  }

  function featureCollection(list) {
    return {
      type: "FeatureCollection",
      features: list.map((p) => ({
        type: "Feature",
        id: p.id,
        properties: { id: p.id, name: p.name, type: p.type, r: radiusFor(p) },
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      })),
    };
  }

  const byId = {};
  PROJECTS.forEach((p) => { byId[p.id] = p; });

  /* ---- 4. MAP LAYERS ------------------------------------------------------ */
  // Points live in a clustered GeoJSON source rendered on the GPU rather than
  // as DOM markers: it collapses the pairs that genuinely collide and keeps
  // hover and active states off the DOM.

  function colorExpression() {
    const c = TYPE_COLOR[theme];
    const expr = ["match", ["get", "type"]];
    Object.keys(c).forEach((k) => { expr.push(k, c[k]); });
    expr.push("#6B7280");                 // fallback for an unknown type
    return expr;
  }

  // English place names only. The vendor style prints a second line in the
  // local script ("Belarus / Беларусь"), which reads as clutter to an English
  // audience. Falls back to the latin or local name where no English exists.
  const ENGLISH_NAME = ["coalesce",
    ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];

  // Flatten the basemap's own place names to a single grey so nothing on the
  // map competes with the project pins for colour. Runs after every style load,
  // since a style swap restores the vendor's own label colours and names.
  function greyBasemapLabels() {
    const style = map.getStyle();
    if (!style || !style.layers) return;
    const { color, halo } = LABEL[theme];
    style.layers.forEach(function (layer) {
      if (layer.type !== "symbol") return;
      if (layer.id === "cluster-count") return;            // our own count badges
      if (!layer.layout || !layer.layout["text-field"]) return;
      // Only rewrite place-name fields; road shields keep their numbers.
      if (JSON.stringify(layer.layout["text-field"]).indexOf("name") > -1) {
        try { map.setLayoutProperty(layer.id, "text-field", ENGLISH_NAME); } catch (e) { /* skip */ }
      }
      try {
        map.setPaintProperty(layer.id, "text-color", color);
        map.setPaintProperty(layer.id, "text-halo-color", halo);
        map.setPaintProperty(layer.id, "text-halo-width", 1.2);
      } catch (e) { /* layer without a text paint slot; skip it */ }
    });
  }

  function addProjectLayers() {
    // Idempotent: a style swap wipes sources and layers, and this also runs on
    // first load, so tear down anything left over before rebuilding.
    ["cluster-count", "clusters", "pins"].forEach(function (id) {
      if (map.getLayer(id)) map.removeLayer(id);
    });
    if (map.getSource("projects")) map.removeSource("projects");

    map.addSource("projects", {
      type: "geojson",
      data: featureCollection(visibleProjects()),
      cluster: true,
      // Deliberately small: the world view IS the message, so only points that
      // genuinely collide merge (NorthMet / Sunrise sit 45 km apart). A large
      // radius would collapse the global footprint into three grey blobs.
      clusterMaxZoom: 6,
      clusterRadius: 12,
      promoteId: "id",
    });

    const halo = theme === "dark" ? "#15181C" : "#FFFFFF";

    map.addLayer({
      id: "clusters",
      type: "circle",
      source: "projects",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": theme === "dark" ? "#8FA3B0" : "#3F4A52",
        "circle-radius": ["step", ["get", "point_count"], 13, 3, 16, 6, 19],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": halo,
      },
    });

    map.addLayer({
      id: "cluster-count",
      type: "symbol",
      source: "projects",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 12,
      },
      paint: { "text-color": theme === "dark" ? "#15181C" : "#FFFFFF" },
    });

    map.addLayer({
      id: "pins",
      type: "circle",
      source: "projects",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": colorExpression(),
        "circle-radius": [
          "case",
          ["boolean", ["feature-state", "active"], false], ["*", ["get", "r"], 1.35],
          ["boolean", ["feature-state", "hover"],  false], ["*", ["get", "r"], 1.18],
          ["get", "r"],
        ],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": halo,
        "circle-radius-transition": { duration: reduceMotion ? 0 : 180 },
      },
    });
  }

  function refreshMapData() {
    const src = map.getSource("projects");
    if (src) src.setData(featureCollection(visibleProjects()));
  }

  /* ---- 5. HOVER PREVIEW + CLUSTER LIST ------------------------------------ */
  // Hover shows a small preview (photo, name, place, budget). Opening the full
  // card is still a deliberate click, so sweeping the mouse across the map
  // never flickers the panel. Touch screens skip hover entirely.

  const tip = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 16,
    className: "pin-tip",
    maxWidth: "300px",
  });
  let tipId = null;

  // Built once per project and reused, so each thumbnail downloads once.
  const previewCache = {};
  function previewNode(p) {
    if (previewCache[p.id]) return previewCache[p.id];
    const wrap = document.createElement("div");
    wrap.className = "tip";
    if (p.photo) {
      const img = new Image();
      img.className = "tip__img";
      img.src = "images/" + p.photo;
      img.alt = "";
      img.decoding = "async";
      img.onerror = function () { img.remove(); };
      wrap.appendChild(img);
    }
    const text = document.createElement("div");
    text.className = "tip__text";
    const name = document.createElement("p");
    name.className = "tip__name";
    name.textContent = p.name;
    const meta = document.createElement("p");
    meta.className = "tip__meta";
    meta.textContent = p.place;
    const figure = document.createElement("p");
    figure.className = "tip__figure";
    const dot = document.createElement("span");
    dot.className = "tip__dot";
    dot.dataset.type = p.type;
    figure.append(dot, document.createTextNode(p.budget));
    text.append(name, meta, figure);
    wrap.appendChild(text);
    previewCache[p.id] = wrap;
    return wrap;
  }

  function showTip(p) {
    if (!hoverCapable || !p) return;
    if (tipId !== p.id) {
      tip.setDOMContent(previewNode(p));
      tipId = p.id;
    }
    tip.setLngLat([p.lng, p.lat]).addTo(map);
  }
  function hideTip() { tip.remove(); tipId = null; }

  function setHover(id) {
    if (hoverId === id) return;
    if (hoverId) map.setFeatureState({ source: "projects", id: hoverId }, { hover: false });
    hoverId = id;
    if (hoverId) map.setFeatureState({ source: "projects", id: hoverId }, { hover: true });
  }

  // Clicking a grey cluster dot lists the projects inside it, so each one is
  // a tap from its card. A plain zoom used to feel like nothing happened.
  const clusterPop = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 20,
    className: "cluster-pop",
    maxWidth: "290px",
  });

  function railOrder(list) {
    const types = TYPES.filter((t) => t !== "All");
    return list.slice().sort((a, b) =>
      types.indexOf(a.type) - types.indexOf(b.type) ||
      PROJECTS.indexOf(a) - PROJECTS.indexOf(b));
  }

  function openClusterList(f) {
    const src = map.getSource("projects");
    src.getClusterLeaves(f.properties.cluster_id, 50, 0).then(function (leaves) {
      const list = railOrder(leaves.map((l) => byId[l.properties.id]).filter(Boolean));
      const wrap = document.createElement("div");
      wrap.className = "cpop";
      const head = document.createElement("p");
      head.className = "cpop__head";
      head.textContent = list.length + " projects here";
      wrap.appendChild(head);
      list.forEach(function (p) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cpop__item";
        const dot = document.createElement("span");
        dot.className = "cpop__dot";
        dot.dataset.type = p.type;
        const txt = document.createElement("span");
        txt.className = "cpop__text";
        const n = document.createElement("span");
        n.className = "cpop__name";
        n.textContent = p.name;
        const m = document.createElement("span");
        m.className = "cpop__meta";
        m.textContent = p.place + " · " + p.budget;
        txt.append(n, m);
        b.append(dot, txt);
        b.addEventListener("click", function () { openCard(p, { fly: true }); });
        if (hoverCapable) {
          b.addEventListener("mouseenter", () => setHover(p.id));
          b.addEventListener("mouseleave", () => setHover(null));
        }
        wrap.appendChild(b);
      });
      const zoom = document.createElement("button");
      zoom.type = "button";
      zoom.className = "cpop__zoom";
      zoom.textContent = "Zoom in to separate them";
      zoom.addEventListener("click", function () { closeClusterList(); expandCluster(f); });
      wrap.appendChild(zoom);
      hideTip();
      clusterPop.setLngLat(f.geometry.coordinates).setDOMContent(wrap).addTo(map);
    }).catch(function () { expandCluster(f); });
  }

  function closeClusterList() { clusterPop.remove(); }

  function expandCluster(f) {
    map.getSource("projects").getClusterExpansionZoom(f.properties.cluster_id)
      .then((z) => map.easeTo({
        center: f.geometry.coordinates,
        zoom: z,
        duration: reduceMotion ? 0 : 500,
      }))
      .catch(function () { /* cluster went away under us; nothing to do */ });
  }

  function wireInteractions() {
    map.on("mousemove", "pins", (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      map.getCanvas().style.cursor = "pointer";
      setHover(f.properties.id);
      showTip(byId[f.properties.id]);
    });

    map.on("mouseleave", "pins", () => {
      map.getCanvas().style.cursor = "";
      setHover(null);
      hideTip();
    });

    map.on("mouseenter", "clusters", () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "clusters", () => { map.getCanvas().style.cursor = ""; });

    // Zooming can split or merge clusters, which would leave the list pointing
    // at a dot that no longer exists.
    map.on("zoomstart", closeClusterList);

    // One click handler for pins, clusters and empty map. It searches a box
    // around the tap rather than the exact pixel: a fingertip rarely lands
    // dead-centre on a 20px pin, and a near miss used to count as a tap on
    // empty map, so nothing opened on phones.
    // Drawn radius of a dot, matching the paint expressions in addProjectLayers.
    function dotRadius(f) {
      if (f.properties.point_count) {
        const n = f.properties.point_count;
        return n >= 6 ? 19 : n >= 3 ? 16 : 13;
      }
      return f.properties.r || 8;
    }

    // Pins and clusters compete on equal terms: whichever dot's EDGE is
    // closest to the finger wins. Preferring pins outright meant a tap in the
    // middle of a grey cluster could open a neighbouring pin instead.
    function nearest(features, point) {
      let best = null, bestD = Infinity;
      features.forEach(function (f) {
        // On phones the map wraps the date line, so check each world copy.
        const c = f.geometry.coordinates;
        [-360, 0, 360].forEach(function (shift) {
          const q = map.project([c[0] + shift, c[1]]);
          const d = Math.hypot(q.x - point.x, q.y - point.y) - dotRadius(f);
          if (d < bestD) { bestD = d; best = f; }
        });
      });
      return best;
    }

    map.on("click", (e) => {
      const oe = e.originalEvent;
      const touch = !hoverCapable || (oe && oe.pointerType === "touch");
      const pad = touch ? 18 : 3;
      const box = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]];
      const hits = map.queryRenderedFeatures(box, { layers: ["pins", "clusters"] });
      if (hits.length) {
        const f = nearest(hits, e.point);
        if (f.properties.point_count) openClusterList(f);
        else openCard(byId[f.properties.id], { fly: true });
        return;
      }
      if (clusterPop.isOpen()) { closeClusterList(); return; }
      dismissCard();
    });
  }

  /* ---- 6. RAIL ------------------------------------------------------------ */

  const railEl      = document.getElementById("rail");
  const railListEl  = document.getElementById("rail-list");
  const railCountEl = document.getElementById("rail-count");
  const clearEl     = document.getElementById("rail-clear");
  const searchEl    = document.getElementById("rail-search");
  const railToggle  = document.getElementById("rail-toggle");

  searchEl.addEventListener("input", function () {
    query = this.value.trim().toLowerCase();
    syncAll({ frame: false });
  });
  searchEl.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { this.value = ""; query = ""; syncAll({ frame: false }); }
  });

  clearEl.addEventListener("click", function () {
    searchEl.value = "";
    query = "";
    applyFilter("All");
  });

  railToggle.addEventListener("click", function () {
    const open = railEl.classList.toggle("is-open");
    this.setAttribute("aria-expanded", String(open));
    // Focus search for mouse users only: on a phone it would raise the
    // keyboard over half the project list every time the drawer opens.
    if (open && hoverCapable) searchEl.focus();
  });

  /* Chip row in the top bar. It and the rail's group headers are two views of
     the same `currentType`, so either one can drive the filter and both repaint
     together on every render. */
  const chipsEl = document.getElementById("filter-chips");

  TYPES.forEach((type) => {
    const chip = document.createElement("button");
    chip.className = "chip";
    chip.type = "button";
    chip.dataset.type = type;
    chip.setAttribute("aria-pressed", String(type === "All"));
    if (type !== "All") {
      // Colour comes from the [data-type] rules in CSS so it tracks the theme.
      const dot = document.createElement("span");
      dot.className = "chip__dot";
      dot.dataset.type = type;
      chip.appendChild(dot);
    }
    chip.appendChild(document.createTextNode(type));
    chip.addEventListener("click", () => applyFilter(type));
    chipsEl.appendChild(chip);
  });

  function paintChips() {
    Array.from(chipsEl.children).forEach((chip) => {
      const on = chip.dataset.type === currentType;
      chip.setAttribute("aria-pressed", String(on));
      if (on && chipsEl.scrollWidth > chipsEl.clientWidth) {
        // Bring the selected chip into view inside the row only (no page jump).
        const left = chip.offsetLeft - (chipsEl.clientWidth - chip.offsetWidth) / 2;
        chipsEl.scrollTo({ left: Math.max(0, left), behavior: reduceMotion ? "auto" : "smooth" });
      }
    });
  }

  function applyFilter(type) {
    currentType = currentType === type ? "All" : type;
    closeCard();
    syncAll({ frame: true });
  }

  function yearsLabel(p) {
    return p.years + (SHOW_YEAR_ESTIMATES && p.yearsEstimated ? " (est.)" : "");
  }

  function renderRail() {
    const list = visibleProjects();
    paintChips();
    railListEl.innerHTML = "";

    railCountEl.textContent =
      list.length + (list.length === 1 ? " project" : " projects") +
      (currentType === "All" ? "" : " in " + currentType);
    clearEl.hidden = currentType === "All" && !query;

    if (!list.length) {
      const empty = document.createElement("p");
      empty.className = "rail__empty";
      empty.textContent = "No projects match.";
      railListEl.appendChild(empty);
      return;
    }

    TYPES.filter((t) => t !== "All").forEach((type) => {
      const group = list.filter((p) => p.type === type);
      if (!group.length) return;

      const h = document.createElement("button");
      h.className = "rail__group";
      h.type = "button";
      h.dataset.group = type;
      h.setAttribute("aria-pressed", String(currentType === type));
      const sw = document.createElement("span");
      sw.className = "rail__swatch";
      sw.dataset.type = type;
      h.appendChild(sw);
      h.appendChild(document.createTextNode(type));
      h.addEventListener("click", () => applyFilter(type));
      railListEl.appendChild(h);

      group.forEach((p) => {
        const b = document.createElement("button");
        b.className = "rail__item" + (p.id === activeId ? " is-active" : "");
        b.type = "button";
        b.dataset.id = p.id;
        if (p.id === activeId) b.setAttribute("aria-current", "true");

        const name = document.createElement("span");
        name.className = "rail__name-line";
        name.textContent = p.name;

        const meta = document.createElement("span");
        meta.className = "rail__meta";
        meta.textContent = p.place + " · " + yearsLabel(p);

        b.append(name, meta);
        b.addEventListener("click", () => openCard(p, { fly: true }));
        if (hoverCapable) {
          b.addEventListener("mouseenter", () => { setHover(p.id); showTip(p); });
          b.addEventListener("mouseleave", () => { setHover(null); hideTip(); });
        }
        b.addEventListener("focus", () => setHover(p.id));
        b.addEventListener("blur",  () => setHover(null));
        railListEl.appendChild(b);
      });
    });
  }

  /* ---- 7. FRAMING --------------------------------------------------------- */

  // Longitudes re-based to start just after the widest empty stretch of ocean,
  // so a set that straddles the Pacific reads as one run (e.g. 115 to 210).
  function unwrapLngs(list) {
    const lngs = list.map((p) => p.lng).sort((a, b) => a - b);
    let gap = 360 - (lngs[lngs.length - 1] - lngs[0]), start = 0;
    for (let i = 1; i < lngs.length; i++) {
      if (lngs[i] - lngs[i - 1] > gap) { gap = lngs[i] - lngs[i - 1]; start = i; }
    }
    return lngs.slice(start).concat(lngs.slice(0, start).map((g) => g + 360));
  }

  // Phone framing. MapLibre always makes the world fill the screen top to
  // bottom, which on a portrait phone caps how far out it can zoom. When the
  // set is wider than that, centre on the window that holds the most projects
  // instead of the arithmetic middle, which used to leave only Türkiye showing.
  function frameNarrow(list, animate) {
    const box = map.getContainer().getBoundingClientRect();
    const pad = 28;
    const zFloor = Math.max(map.getMinZoom(), Math.log2(box.height / 512));
    const lngs = unwrapLngs(list);
    const lats = list.map((p) => p.lat);
    const b = new maplibregl.LngLatBounds(
      [lngs[0], Math.min.apply(null, lats)],
      [lngs[lngs.length - 1], Math.max.apply(null, lats)]
    );
    const duration = animate === false || reduceMotion ? 0 : 800;
    const cam = map.cameraForBounds(b, { padding: pad, maxZoom: 7 });
    if (cam && cam.zoom >= zFloor - 0.01) {
      map.easeTo({ center: cam.center, zoom: cam.zoom, duration: duration });
      return;
    }
    const span = 360 * (box.width - 2 * pad) / (512 * Math.pow(2, zFloor));
    const ring = lngs.concat(lngs.map((g) => g + 360));
    let bestStart = lngs[0], bestCount = 0;
    lngs.forEach(function (g) {
      const n = ring.filter((h) => h >= g && h <= g + span).length;
      if (n > bestCount) { bestCount = n; bestStart = g; }
    });
    map.easeTo({ center: [bestStart + span / 2, 20], zoom: zFloor, duration: duration });
  }

  function frameTo(list, animate) {
    if (!list.length) return;
    if (NARROW.matches) { frameNarrow(list, animate); return; }
    const b = new maplibregl.LngLatBounds();
    list.forEach((p) => b.extend([p.lng, p.lat]));
    map.fitBounds(b, {
      padding: framePadding(),
      maxZoom: 7,
      duration: animate === false || reduceMotion ? 0 : 800,
    });
  }

  function framePadding() {
    const box = map.getContainer().getBoundingClientRect();
    const pad = Math.max(48, Math.min(90, Math.round(box.width * 0.06)));
    return { top: pad, right: pad, bottom: pad, left: pad };
  }

  /* ---- 8. PROJECT CARD ---------------------------------------------------- */

  const cardEl  = document.getElementById("project-card");
  const mediaEl = document.getElementById("card-media");
  const els = {
    type:   document.getElementById("card-type"),
    title:  document.getElementById("card-title"),
    meta:   document.getElementById("card-meta"),
    desc:   document.getElementById("card-desc"),
    owner:  document.getElementById("card-owner"),
    budget: document.getElementById("card-budget"),
  };

  const PLACEHOLDER_HTML =
    '<div class="media-placeholder">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="3" y="4" width="18" height="16" rx="2"/>' +
    '<circle cx="8.5" cy="9.5" r="1.5"/>' +
    '<path d="M21 16l-5-5L5 20"/></svg>' +
    "<span>Photo coming soon</span></div>";

  function setMedia(p) {
    if (p.photo) {
      const img = new Image();
      img.src = "images/" + p.photo;          // relative path
      img.alt = p.name;
      img.loading = "lazy";
      img.decoding = "async";
      img.onerror = function () { mediaEl.innerHTML = PLACEHOLDER_HTML; };
      mediaEl.innerHTML = "";
      mediaEl.appendChild(img);
      // Credit line. With a source URL it links to the photo's page, which
      // is how Creative Commons licences ask to be attributed.
      if (p.photoCredit) {
        const credit = document.createElement(p.photoSource ? "a" : "span");
        credit.className = "media-credit";
        credit.textContent = p.photoCredit;
        credit.setAttribute("aria-label", "Photo source: " + p.photoCredit);
        if (p.photoSource) {
          credit.href = p.photoSource;
          credit.target = "_blank";
          credit.rel = "noopener";
        }
        mediaEl.appendChild(credit);
      }
    } else {
      mediaEl.innerHTML = PLACEHOLDER_HTML;
    }
  }

  const navEl    = document.querySelector(".card-nav");
  const posEl    = document.getElementById("card-pos");
  const toastEl  = document.getElementById("card-toast");
  const handleEl = document.getElementById("sheet-handle");
  const bodyEl   = cardEl.querySelector(".project-card__body");

  // The order prev/next walks: the same order as the rail, within whatever
  // filter or search is active.
  function navList() { return railOrder(visibleProjects()); }

  function paintNav(p) {
    const list = navList();
    const i = list.indexOf(p);
    navEl.hidden = list.length < 2 || i < 0;
    posEl.textContent = i < 0 ? "" : (i + 1) + " of " + list.length;
  }

  function step(dir) {
    if (!activeProject) return;
    const list = navList();
    const i = list.indexOf(activeProject);
    if (list.length < 2 || i < 0) return;
    openCard(list[(i + dir + list.length) % list.length], { fly: true });
  }

  function openCard(p, opts) {
    opts = opts || {};
    const wasOpen = !!activeProject;
    activeProject = p;
    setMedia(p);
    els.type.textContent   = p.type;
    els.type.style.setProperty("--type-color", TYPE_COLOR[theme][p.type] || "#6B7280");
    els.title.textContent  = p.name;
    els.meta.textContent   = p.place + " · " + yearsLabel(p);
    els.desc.textContent   = p.desc;
    els.owner.textContent  = p.owner;
    els.budget.textContent = p.budget;
    bodyEl.scrollTop = 0;
    paintNav(p);
    hideTip();
    closeClusterList();

    if (!wasOpen) setExpanded(false);   // phones open at half height
    cardEl.classList.add("is-open");
    cardEl.setAttribute("aria-hidden", "false");

    setActive(p.id);
    railEl.classList.remove("is-open");
    railToggle.setAttribute("aria-expanded", "false");
    if (!opts.fromHash) writeHash(p.id, wasOpen);

    if (opts.fly) {
      map.flyTo({
        center: [p.lng, p.lat],
        zoom: Math.max(map.getZoom(), 6),
        duration: reduceMotion ? 0 : 1100,
        // Keep the pin clear of the card: left of the docked panel on wide
        // layouts, above the bottom sheet on narrow ones. `offset` is one-shot,
        // so it never leaks into a later camera move.
        offset: cardOffset(),
      });
    }
  }

  function cardOffset() {
    const box = map.getContainer().getBoundingClientRect();
    if (box.width <= 640) {
      return [0, -cardEl.getBoundingClientRect().height / 2];
    }
    return [-(372 + 16) / 2, 0];
  }

  function closeCard(opts) {
    if (!activeProject) return;
    activeProject = null;
    cardEl.classList.remove("is-open");
    cardEl.setAttribute("aria-hidden", "true");
    setActive(null);
    if (!(opts && opts.fromHash)) writeHash(null);
  }

  // Closing an open card by hand returns to the start view: no filter, no
  // search, every project in frame. Filter changes call closeCard() directly.
  function dismissCard(opts) {
    if (!activeProject) return;
    closeCard(opts);
    searchEl.value = "";
    query = "";
    currentType = "All";
    railListEl.scrollTop = 0;
    syncAll({ frame: true });
  }

  function setActive(id) {
    if (activeId && map.getSource("projects")) {
      map.setFeatureState({ source: "projects", id: activeId }, { active: false });
    }
    activeId = id;
    if (activeId && map.getSource("projects")) {
      map.setFeatureState({ source: "projects", id: activeId }, { active: true });
    }
    Array.from(railListEl.querySelectorAll(".rail__item")).forEach((b) => {
      const on = b.dataset.id === activeId;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "true");
      else    b.removeAttribute("aria-current");
    });
  }

  /* ---- 8b. SHAREABLE LINKS ------------------------------------------------ */
  // Each project has its own address (…/#gorgon-lng). Opening a card from a
  // closed state adds one history entry, so the phone's back gesture closes
  // the card instead of leaving the site; moving between cards replaces it.

  let ownEntry = false;    // is the current history entry one we pushed?
  let ignorePop = false;   // swallow the popstate our own history.back() causes

  function writeHash(id, wasOpen) {
    const base = location.pathname + location.search;
    if (id) {
      if (location.hash === "#" + id) return;
      if (wasOpen) {
        history.replaceState({ mapCard: ownEntry }, "", base + "#" + id);
      } else {
        history.pushState({ mapCard: true }, "", base + "#" + id);
        ownEntry = true;
      }
    } else if (ownEntry) {
      ownEntry = false;
      ignorePop = true;
      history.back();
    } else if (location.hash) {
      history.replaceState(null, "", base);
    }
  }

  function projectFromHash() {
    let id = "";
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* bad escape */ }
    return byId[id] || null;
  }

  // Show a project that the current filter or search would otherwise hide.
  function revealProject(p) {
    if (matches(p)) return;
    currentType = "All";
    query = "";
    searchEl.value = "";
    syncAll({ frame: false });
  }

  window.addEventListener("popstate", function (e) {
    if (ignorePop) { ignorePop = false; return; }
    ownEntry = !!(e.state && e.state.mapCard);
    const p = projectFromHash();
    if (p) { revealProject(p); openCard(p, { fly: true, fromHash: true }); }
    else dismissCard({ fromHash: true });
  });

  function shareUrl(p) {
    return location.origin + location.pathname + location.search + "#" + p.id;
  }

  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-shown");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-shown"), 1800);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand && document.execCommand("copy");
      ta.remove();
      ok ? resolve() : reject();
    });
  }

  document.getElementById("card-share").addEventListener("click", function () {
    const p = activeProject;
    if (!p) return;
    const url = shareUrl(p);
    // Phones get the native share sheet (Messages, Mail, LinkedIn…);
    // desktops copy the link.
    if (navigator.share && !hoverCapable) {
      navigator.share({ title: p.name + " | Aaron Ranjbaran", url: url }).catch(function () {});
      return;
    }
    copyText(url).then(() => toast("Link copied"), () => toast(url));
  });

  /* ---- 8c. CARD NAVIGATION ------------------------------------------------ */

  document.getElementById("card-prev").addEventListener("click", () => step(-1));
  document.getElementById("card-next").addEventListener("click", () => step(1));

  /* ---- 8d. PHONE BOTTOM SHEET --------------------------------------------- */
  // Opens at about half height so the pin stays visible above it. Drag the
  // handle or photo up to expand, down to shrink or close; scrolling the text
  // expands it too. A sideways swipe anywhere on the card moves to the
  // previous or next project.

  function setExpanded(on) {
    cardEl.classList.toggle("is-expanded", !!on);
    handleEl.setAttribute("aria-label", on ? "Collapse project detail" : "Expand project detail");
  }

  handleEl.addEventListener("click", function () {
    if (gestureMoved) { gestureMoved = false; return; }   // a drag, not a tap
    setExpanded(!cardEl.classList.contains("is-expanded"));
  });

  bodyEl.addEventListener("scroll", function () {
    if (NARROW.matches && bodyEl.scrollTop > 6 && !cardEl.classList.contains("is-expanded")) {
      setExpanded(true);
    }
  }, { passive: true });

  let g = null;
  let gestureMoved = false;

  cardEl.addEventListener("touchstart", function (e) {
    if (e.touches.length !== 1) { g = null; return; }
    const t = e.touches[0];
    const btn = e.target.closest("button");
    g = {
      x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, dy: 0, axis: null, drag: false,
      inBody: bodyEl.contains(e.target),
      onButton: !!btn && btn !== handleEl,
      bodyAtTop: bodyEl.scrollTop <= 0,
      startH: cardEl.getBoundingClientRect().height,
      wasExpanded: cardEl.classList.contains("is-expanded"),
    };
    gestureMoved = false;
  }, { passive: true });

  cardEl.addEventListener("touchmove", function (e) {
    if (!g) return;
    const t = e.touches[0];
    g.dx = t.clientX - g.x;
    g.dy = t.clientY - g.y;
    if (!g.axis) {
      if (Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8) return;
      g.axis = Math.abs(g.dx) > Math.abs(g.dy) ? "x" : "y";
      gestureMoved = true;
      // Vertical drags resize the sheet from the handle or photo, or from the
      // text when it is scrolled to the top and the finger pulls down.
      g.drag = g.axis === "y" && NARROW.matches && !g.onButton &&
               (!g.inBody || (g.bodyAtTop && g.dy > 0));
    }
    if (g.drag && e.cancelable) {
      e.preventDefault();
      cardEl.classList.add("is-dragging");
      const maxH = cardEl.parentNode.getBoundingClientRect().height - 12;
      cardEl.style.height = Math.max(60, Math.min(maxH, g.startH - g.dy)) + "px";
    } else if (g.axis === "x" && e.cancelable && !g.inBody) {
      e.preventDefault();   // keep the page from panning sideways under the photo
    }
  }, { passive: false });

  function endGesture() {
    if (!g) return;
    const dt = Math.max(1, Date.now() - g.t);
    if (g.drag) {
      cardEl.classList.remove("is-dragging");
      cardEl.style.height = "";
      const appH = cardEl.parentNode.getBoundingClientRect().height;
      const h = g.startH - g.dy;
      const v = g.dy / dt;                         // px per ms, + means downward
      const half = appH * 0.54, full = appH * 0.92;
      if (g.dy > 0 && (h < half * 0.62 || (v > 0.45 && !g.wasExpanded))) {
        dismissCard();
      } else if (v < -0.45 || (Math.abs(v) <= 0.45 && h > (half + full) / 2)) {
        setExpanded(true);
      } else {
        setExpanded(false);
      }
    } else if (g.axis === "x" && !g.onButton &&
               Math.abs(g.dx) > 50 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3) {
      step(g.dx < 0 ? 1 : -1);
    }
    g = null;
  }
  cardEl.addEventListener("touchend", endGesture);
  cardEl.addEventListener("touchcancel", function () {
    if (g && g.drag) { cardEl.classList.remove("is-dragging"); cardEl.style.height = ""; }
    g = null;
  });

  /* ---- 9. CLOSE + KEYBOARD ------------------------------------------------ */

  document.getElementById("card-close").addEventListener("click", function () {
    const id = activeId;
    dismissCard();
    const back = railListEl.querySelector('.rail__item[data-id="' + id + '"]');
    if (back) back.focus();
  });

  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest && e.target.closest("input, textarea, select");
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && activeProject && !typing &&
        !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      step(e.key === "ArrowRight" ? 1 : -1);
      return;
    }
    if (e.key !== "Escape") return;
    if (clusterPop.isOpen()) { closeClusterList(); return; }
    if (railEl.classList.contains("is-open")) {
      railEl.classList.remove("is-open");
      railToggle.setAttribute("aria-expanded", "false");
      railToggle.focus();
      return;
    }
    dismissCard();
  });

  /* ---- 10. SYNC + THEME --------------------------------------------------- */

  function syncAll(opts) {
    refreshMapData();
    renderRail();
    if (activeProject) paintNav(activeProject);   // a search can change "3 of 15"
    if (opts && opts.frame) frameTo(visibleProjects());
  }

  let wired = false;

  function onStyleReady() {
    greyBasemapLabels();
    addProjectLayers();
    // Layer-scoped handlers survive a style swap and rebind to the new layer
    // of the same id, so they must only ever be attached once.
    if (!wired) { wireInteractions(); wired = true; }
    if (activeId) map.setFeatureState({ source: "projects", id: activeId }, { active: true });
  }

  map.on("load", function () {
    onStyleReady();
    renderStats();
    renderRail();
    frameTo(PROJECTS, false);
    // A shared link (…/#project-id) opens straight onto that project.
    const linked = projectFromHash();
    if (linked) openCard(linked, { fly: true, fromHash: true });
  });

  /* ---- 11. BACKGROUND SWITCHER -------------------------------------------- */

  const switchEl = document.getElementById("theme-switch");

  // Two traps here. `isStyleLoaded()` still reports true for the OUTGOING
  // style in the tick after setStyle, so this never checks synchronously.
  // And `styledata` fires several times while a style loads; adding the symbol
  // layer before it is really loaded throws inside MapLibre's label placement.
  function whenStyleReady(fn) {
    let done = false;
    function run() { if (done) return; done = true; fn(); }
    function check() {
      if (map.isStyleLoaded()) run();
      else map.once("styledata", check);
    }
    map.once("styledata", check);
    map.once("idle", run);          // backstop
  }

  function paintSwitch() {
    Array.from(switchEl.querySelectorAll("button")).forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.pref === themePref));
    });
  }

  function applyTheme(next) {
    if (next === theme) return;
    theme = next;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;

    const restore = { center: map.getCenter(), zoom: map.getZoom() };
    map.setStyle(STYLES[theme], { diff: false });
    whenStyleReady(function () {
      onStyleReady();
      map.jumpTo(restore);
      renderRail();
      if (activeProject) {
        els.type.style.setProperty(
          "--type-color", TYPE_COLOR[theme][activeProject.type] || "#6B7280");
      }
    });
  }

  function setPref(pref) {
    themePref = PREFS.indexOf(pref) > -1 ? pref : "auto";
    writePref(themePref);
    paintSwitch();
    applyTheme(resolveTheme());
  }

  switchEl.addEventListener("click", function (e) {
    const b = e.target.closest("button[data-pref]");
    if (b) setPref(b.dataset.pref);
  });

  // Only follow the OS while the preference is "auto".
  darkQuery.addEventListener("change", function () {
    if (themePref === "auto") applyTheme(resolveTheme());
  });

  paintSwitch();

  /* ---- 11b. TOP BAR LAYOUT ------------------------------------------------ */

  const appEl   = document.getElementById("project-map-app");
  const barEl   = document.querySelector(".filter-bar");
  const footEl  = document.querySelector(".rail__foot");

  // On phones the bar wraps to two rows, so its height is no longer the fixed
  // --bar-h the rail and card are positioned against. Measure it instead.
  function syncBarHeight() {
    appEl.style.setProperty("--bar-offset", barEl.offsetHeight + "px");
  }
  if (window.ResizeObserver) new ResizeObserver(syncBarHeight).observe(barEl);
  syncBarHeight();

  // The light/dark switch costs a third of a phone's top bar, which is what
  // clipped the filter chips. Phones keep it in the drawer footer instead.
  function placeSwitch() {
    const home = NARROW.matches ? footEl : barEl;
    if (switchEl.parentNode !== home) home.appendChild(switchEl);
    updateChipFade();
  }

  // Fade whichever edge of the chip row has chips hidden past it.
  function updateChipFade() {
    const el = chipsEl;
    const left  = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    el.dataset.fade = left && right ? "both" : left ? "left" : right ? "right" : "";
  }
  chipsEl.addEventListener("scroll", updateChipFade, { passive: true });
  window.addEventListener("resize", updateChipFade);
  NARROW.addEventListener("change", placeSwitch);
  placeSwitch();

  /* ---- 12. PUBLIC HANDLE (embedding / automation hooks) ------------------- */

  window.projectMapApp = {
    map, projects: PROJECTS, applyFilter, openCard, closeCard, frameTo, setPref, facts: FACTS,
    next: () => step(1), prev: () => step(-1),
    search: function (q) {
      query = (q || "").trim().toLowerCase();
      searchEl.value = q || "";
      syncAll({ frame: false });
    },
    get state() {
      return {
        type: currentType, query, activeId, theme, themePref,
        visible: visibleProjects().map((p) => p.id),
      };
    },
  };
})();
