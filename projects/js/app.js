/* =============================================================================
   Key Projects Map · app logic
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
      dd.dataset.final = r[1];
      wrap.append(dt, dd);
      el.appendChild(wrap);
    });
    document.querySelector(".rail__role").textContent =
      "Engineering and construction, " + FACTS.span;
    document.getElementById("bar-role").textContent =
      FACTS.projects + " key projects, " + FACTS.span;
  }

  /* ---- 2. MAP ------------------------------------------------------------- */

  // A globe rather than a flat map: no Mercator stretching of Alaska and
  // Canada, no date line to work around, and the start view can sit over the
  // North Pacific, where most of the projects are, with Sakhalin and North
  // America on screen together. Projects on the far side (Australia,
  // Türkiye) come round when their card opens.
  const NARROW = window.matchMedia("(max-width: 640px)");

  // Start view: centred between North America and Russia. Its zoom is
  // worked out per screen in homeCamera() (section 7).
  const HOME_CENTER = [-141, 51];

  const map = new maplibregl.Map({
    container: "map",
    style: STYLES[theme],
    minZoom: 0,
    maxZoom: 14,
    center: HOME_CENTER,
    zoom: 0.4,                   // the opening animation eases in from here
    attributionControl: false,   // added below so it renders compact
    dragRotate: false,           // a flat reference view; tilting adds nothing
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();

  // Compact attribution everywhere, and collapsed to its (i) icon from the
  // start. Zoom buttons only on screens with a mouse: phones pinch.
  const attribution = new maplibregl.AttributionControl({ compact: true });
  map.addControl(attribution, "bottom-right");
  const zoomButtons = new maplibregl.NavigationControl({ showCompass: false });
  if (!NARROW.matches) map.addControl(zoomButtons, "bottom-right");
  NARROW.addEventListener("change", function () {
    if (NARROW.matches && map.hasControl(zoomButtons)) map.removeControl(zoomButtons);
    if (!NARROW.matches && !map.hasControl(zoomButtons)) map.addControl(zoomButtons, "bottom-right");
  });
  function collapseAttribution() {
    const el = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
    if (el) el.classList.remove("maplibregl-compact-show");
  }

  const hoverCapable = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---- 3. STATE ----------------------------------------------------------- */

  let currentType   = "All";
  let query         = "";
  let activeId      = null;
  let hoverId       = null;
  let activeProject = null;   // kept so a theme swap can repaint the card accent

  // Career timeline. null shows every project; a year shows the projects
  // started by then, with finished ones faded.
  let yearCap = null;
  const NOW_YEAR = 2026;

  function yearsOf(p) {
    const s = String(p.years || "");
    const nums = (s.match(/\d{4}/g) || []).map(Number);
    const start = nums[0] || NOW_YEAR;
    const end = /present/i.test(s) ? NOW_YEAR : (nums[1] || start);
    return { start: start, end: end };
  }
  const YEARS = {};
  PROJECTS.forEach((p) => { YEARS[p.id] = yearsOf(p); });
  const FIRST_YEAR = Math.min.apply(null, PROJECTS.map((p) => YEARS[p.id].start));
  const LAST_YEAR = Math.max.apply(null, PROJECTS.map((p) => YEARS[p.id].end));

  function isPast(p) { return yearCap !== null && YEARS[p.id].end < yearCap; }

  function matches(p) {
    if (yearCap !== null && YEARS[p.id].start > yearCap) return false;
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
        properties: { id: p.id, name: p.name, type: p.type, r: radiusFor(p), past: isPast(p) },
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      })),
    };
  }

  // Pipelines are drawn as their routes as well as a pin. Routes come from
  // data.js and are simplified tracings, not survey lines.
  function routeCollection(list) {
    return {
      type: "FeatureCollection",
      features: list.filter((p) => p.route && p.route.length > 1).map((p) => ({
        type: "Feature",
        properties: { id: p.id, type: p.type, planned: !!p.routePlanned, past: isPast(p) },
        geometry: { type: "LineString", coordinates: p.route },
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
  // Water and space colours for the globe, per theme. Water is a soft
  // blue-grey rather than the style's flat grey; "space" is what shows round
  // the globe.
  const SURFACE = {
    light: { water: "#D3DEE5", waterway: "#C3D1DA", space: "#EEF1F4",
             sky: "#E6EEF4", horizon: "#FFFFFF", fog: "#F4F7F9" },
    dark:  { water: "#131B23", waterway: "#16202A", space: "#07090C",
             sky: "#0E1620", horizon: "#22303E", fog: "#0B1016" },
  };

  // Quieter basemap: no ocean names, no city names at world view, softer
  // water, and the globe projection with a faint atmosphere at its rim.
  function styleBasemap() {
    const style = map.getStyle();
    if (!style || !style.layers) return;
    const c = SURFACE[theme];
    style.layers.forEach(function (layer) {
      const src = layer["source-layer"];
      try {
        if (src === "water_name") map.setLayerZoomRange(layer.id, 6, 24);
        if (src === "place" && /city|town|village|state/.test(layer.id)) {
          map.setLayerZoomRange(layer.id, Math.max(layer.minzoom || 0, 4.5), layer.maxzoom || 24);
        }
        if (layer.type === "fill" && src === "water") map.setPaintProperty(layer.id, "fill-color", c.water);
        if (layer.type === "line" && src === "waterway") map.setPaintProperty(layer.id, "line-color", c.waterway);
      } catch (e) { /* layer without that property; skip */ }
    });
    try { map.setProjection({ type: "globe" }); } catch (e) { /* older engine: stays flat */ }
    try {
      map.setSky({
        "sky-color": c.sky, "horizon-color": c.horizon, "fog-color": c.fog,
        "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.8,
        "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0],
      });
    } catch (e) { /* sky not supported; the globe still works */ }
  }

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

  // Project types in list order, for the per-type counts kept on clusters.
  const TYPE_KEYS = TYPES.filter((t) => t !== "All");

  // Pins, routes and clusters fade in after the opening camera move.
  let introDone = false;
  function pinOpacity()   { return introDone ? ["case", ["get", "past"], 0.35, 1] : 0; }
  function routeOpacity() { return introDone ? ["case", ["get", "past"], 0.25, 0.85] : 0; }
  function clusterOpacity() { return introDone ? 1 : 0; }

  function showProjectLayers() {
    introDone = true;
    const set = (id, prop, v) => { if (map.getLayer(id)) map.setPaintProperty(id, prop, v); };
    set("pins", "circle-opacity", pinOpacity());
    set("pins", "circle-stroke-opacity", pinOpacity());
    set("clusters", "circle-opacity", clusterOpacity());
    set("clusters", "circle-stroke-opacity", clusterOpacity());
    set("cluster-count", "text-opacity", clusterOpacity());
    set("routes", "line-opacity", routeOpacity());
    set("routes-planned", "line-opacity", routeOpacity());
    set("routes-casing", "line-opacity", introDone ? 0.7 : 0);
  }

  function addProjectLayers() {
    // Idempotent: a style swap wipes sources and layers, and this also runs on
    // first load, so tear down anything left over before rebuilding.
    ["cluster-count", "clusters", "pins", "pins-glow", "routes", "routes-planned", "routes-casing"]
      .forEach(function (id) { if (map.getLayer(id)) map.removeLayer(id); });
    ["projects", "routes"].forEach(function (id) { if (map.getSource(id)) map.removeSource(id); });

    const list = visibleProjects();
    const palette = TYPE_COLOR[theme];
    const halo = theme === "dark" ? "#15181C" : "#FFFFFF";
    const fade = { duration: reduceMotion ? 0 : 700 };

    // Each cluster counts its projects per type, so its dot can carry the
    // colours of what is inside instead of a heavy grey badge.
    const clusterProperties = {};
    TYPE_KEYS.forEach((t, i) => {
      clusterProperties["t" + i] = ["+", ["case", ["==", ["get", "type"], t], 1, 0]];
    });

    map.addSource("projects", {
      type: "geojson",
      data: featureCollection(list),
      cluster: true,
      // Only points that genuinely collide merge (NorthMet / Sunrise sit
      // about 10 km apart).
      clusterMaxZoom: 6,
      clusterRadius: 12,
      clusterProperties: clusterProperties,
      promoteId: "id",
    });
    map.addSource("routes", { type: "geojson", data: routeCollection(list) });

    // Routes: a soft casing, then the line in the project's type colour.
    // Planned-but-unbuilt routes are dashed.
    const routeWidth = ["interpolate", ["linear"], ["zoom"], 0, 1.4, 4, 2.2, 8, 3.5];
    map.addLayer({
      id: "routes-casing", type: "line", source: "routes",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": halo,
        "line-width": ["interpolate", ["linear"], ["zoom"], 0, 3.4, 4, 4.6, 8, 6.5],
        "line-opacity": introDone ? 0.7 : 0,
        "line-opacity-transition": fade,
      },
    });
    map.addLayer({
      id: "routes", type: "line", source: "routes",
      filter: ["!", ["get", "planned"]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": colorExpression(), "line-width": routeWidth,
        "line-opacity": routeOpacity(), "line-opacity-transition": fade,
      },
    });
    map.addLayer({
      id: "routes-planned", type: "line", source: "routes",
      filter: ["get", "planned"],
      layout: { "line-cap": "butt", "line-join": "round" },
      paint: {
        "line-color": colorExpression(), "line-width": routeWidth,
        "line-dasharray": [2, 1.6],
        "line-opacity": routeOpacity(), "line-opacity-transition": fade,
      },
    });

    // Cluster fill = first type present; ring = last type present when the
    // cluster mixes two types, otherwise the usual white halo.
    const present = (i) => [">", ["get", "t" + i], 0];
    const firstColor = ["case"], lastColor = ["case"];
    TYPE_KEYS.forEach((t, i) => { firstColor.push(present(i), palette[t]); });
    TYPE_KEYS.slice().reverse().forEach((t) => {
      const i = TYPE_KEYS.indexOf(t); lastColor.push(present(i), palette[t]);
    });
    firstColor.push("#6B7280"); lastColor.push(halo);
    const kinds = ["+"].concat(TYPE_KEYS.map((t, i) => ["min", 1, ["get", "t" + i]]));
    const mixed = [">", kinds, 1];

    map.addLayer({
      id: "clusters", type: "circle", source: "projects",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": firstColor,
        "circle-radius": ["step", ["get", "point_count"], 10, 3, 13, 6, 16],
        "circle-stroke-width": ["case", mixed, 4, 2.5],
        "circle-stroke-color": ["case", mixed, lastColor, halo],
        "circle-opacity": clusterOpacity(), "circle-opacity-transition": fade,
        "circle-stroke-opacity": clusterOpacity(), "circle-stroke-opacity-transition": fade,
      },
    });
    map.addLayer({
      id: "cluster-count", type: "symbol", source: "projects",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": theme === "dark" ? "#15181C" : "#FFFFFF",
        "text-opacity": clusterOpacity(), "text-opacity-transition": fade,
      },
    });

    // Soft colour glow under the hovered or open pin.
    map.addLayer({
      id: "pins-glow", type: "circle", source: "projects",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": colorExpression(),
        "circle-radius": ["*", ["get", "r"], 2.6],
        "circle-blur": 0.8,
        "circle-opacity": [
          "case",
          ["boolean", ["feature-state", "active"], false], 0.45,
          ["boolean", ["feature-state", "hover"], false], 0.3,
          0,
        ],
        "circle-opacity-transition": { duration: reduceMotion ? 0 : 220 },
      },
    });
    map.addLayer({
      id: "pins", type: "circle", source: "projects",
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
        "circle-opacity": pinOpacity(), "circle-opacity-transition": fade,
        "circle-stroke-opacity": pinOpacity(), "circle-stroke-opacity-transition": fade,
      },
    });
  }

  function refreshMapData() {
    const list = visibleProjects();
    const src = map.getSource("projects");
    if (src) src.setData(featureCollection(list));
    const routes = map.getSource("routes");
    if (routes) routes.setData(routeCollection(list));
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
        return n >= 6 ? 16 : n >= 3 ? 13 : 10;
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
    stopTimeline();
    yearCap = null;
    paintTimeline();
    applyFilter("All");
  });

  /* ---- 6b. CAREER TIMELINE ------------------------------------------------ */
  // Drag to any year, or press play: projects light up in the order Aaron
  // worked on them, finished ones fade, and the globe turns to new ones on
  // its far side. At the end everything is shown again.

  const tlEl    = document.getElementById("timeline");
  const tlRange = document.getElementById("tl-range");
  const tlYear  = document.getElementById("tl-year");
  const tlPlay  = document.getElementById("tl-play");
  tlRange.min = FIRST_YEAR;
  tlRange.max = LAST_YEAR;
  document.getElementById("tl-first").textContent = FIRST_YEAR;
  document.getElementById("tl-last").textContent = LAST_YEAR;

  let tlTimer = null;

  function paintTimeline() {
    const y = yearCap === null ? LAST_YEAR : yearCap;
    tlRange.value = y;
    const pct = (y - FIRST_YEAR) / Math.max(1, LAST_YEAR - FIRST_YEAR) * 100;
    tlRange.style.setProperty("--pct", pct + "%");
    tlYear.textContent = yearCap === null ? "All years" : String(yearCap);
    tlEl.classList.toggle("is-set", yearCap !== null);
    tlEl.classList.toggle("is-playing", !!tlTimer);
    tlPlay.setAttribute("aria-label", tlTimer ? "Pause career timeline" : "Play career timeline");
  }

  function setYear(y) {
    yearCap = (y === null || y >= LAST_YEAR) ? null : y;
    if (activeProject && !matches(activeProject)) closeCard();
    syncAll({ frame: false });
    paintTimeline();
  }

  function stopTimeline() {
    if (tlTimer) { clearTimeout(tlTimer); tlTimer = null; }
    paintTimeline();
  }

  // Turn the globe only when a newly started project is round the back.
  function lookAt(list) {
    if (!list.length) return;
    const c = map.getCenter().toArray();
    const target = sphericalCenter(list);
    const far = list.some((p) => angleBetween(c, [p.lng, p.lat]) > 55);
    if (far) map.easeTo({ center: target, zoom: homeCamera().zoom, duration: reduceMotion ? 0 : 900 });
  }

  function playFrom(y) {
    const started = PROJECTS.filter((p) => YEARS[p.id].start === y &&
      (currentType === "All" || p.type === currentType));
    yearCap = y;               // even the last year stays a year, not "All years"
    if (activeProject && !matches(activeProject)) closeCard();
    syncAll({ frame: false });
    lookAt(started);
    started.forEach((p) => {
      map.setFeatureState({ source: "projects", id: p.id }, { hover: true });
      setTimeout(() => map.setFeatureState({ source: "projects", id: p.id }, { hover: false }), 900);
    });
    if (y >= LAST_YEAR) {
      tlTimer = setTimeout(function () {
        tlTimer = null;
        setYear(null);
        frameTo(PROJECTS);
      }, 1200);
      paintTimeline();
      return;
    }
    tlTimer = setTimeout(() => playFrom(y + 1), started.length ? 1000 : 260);
    paintTimeline();
  }

  tlPlay.addEventListener("click", function () {
    if (tlTimer) { stopTimeline(); return; }
    closeCard();
    const start = (yearCap === null || yearCap >= LAST_YEAR) ? FIRST_YEAR : yearCap + 1;
    if (start === FIRST_YEAR) map.easeTo(Object.assign(homeCamera(), { duration: reduceMotion ? 0 : 700 }));
    tlTimer = -1;              // marks "playing" until the first step runs
    paintTimeline();
    playFrom(start);
  });

  tlRange.addEventListener("input", function () {
    const y = parseInt(tlRange.value, 10);   // read before stopTimeline repaints
    stopTimeline();
    setYear(y);
  });

  paintTimeline();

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
      (currentType === "All" ? "" : " in " + currentType) +
      (yearCap === null ? "" : " by " + yearCap);
    clearEl.hidden = currentType === "All" && !query && yearCap === null;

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

        // Small photo beside each name, so the list reads as a portfolio.
        const thumb = document.createElement("span");
        thumb.className = "rail__thumb";
        if (p.photo) {
          const img = new Image();
          img.src = "images/" + p.photo;
          img.alt = "";
          img.loading = "lazy";
          img.decoding = "async";
          img.onerror = function () { img.remove(); };
          thumb.appendChild(img);
        }
        const text = document.createElement("span");
        text.className = "rail__text";
        text.append(name, meta);
        b.append(thumb, text);
        if (isPast(p)) b.classList.add("is-past");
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

  // Globe framing. MapLibre's own fitBounds thinks in flat longitude and
  // latitude boxes, which goes wrong for sets that wrap the date line or span
  // half the planet, so these work in angles on the sphere instead.
  const RAD = Math.PI / 180;

  function toVec(lng, lat) {
    return [Math.cos(lat * RAD) * Math.cos(lng * RAD),
            Math.cos(lat * RAD) * Math.sin(lng * RAD),
            Math.sin(lat * RAD)];
  }
  function angleBetween(a, b) {   // degrees between two [lng, lat] points
    const u = toVec(a[0], a[1]), v = toVec(b[0], b[1]);
    const d = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]));
    return Math.acos(d) / RAD;
  }
  function sphericalCenter(list) {
    const m = [0, 0, 0];
    list.forEach((p) => { const v = toVec(p.lng, p.lat); m[0] += v[0]; m[1] += v[1]; m[2] += v[2]; });
    const n = Math.hypot(m[0], m[1], m[2]) || 1;
    return [Math.atan2(m[1], m[0]) / RAD, Math.asin(m[2] / n) / RAD];
  }

  // Zoom at which the globe's on-screen radius is r px, around a given
  // centre. Measured on the live map (camera moved, measured, put back)
  // rather than estimated, because MapLibre scales its globe by latitude
  // and zoom in ways a formula gets wrong.
  function measureRadius() {
    const c = map.getCenter();
    const lat2 = c.lat > 0 ? c.lat - 20 : c.lat + 20;
    const p1 = map.project([c.lng, c.lat]), p2 = map.project([c.lng, lat2]);
    return Math.hypot(p2.x - p1.x, p2.y - p1.y) / Math.sin(20 * RAD);
  }
  function zoomForRadius(r, center) {
    const saved = { center: map.getCenter(), zoom: map.getZoom() };
    let z = map.getZoom();
    for (let i = 0; i < 4; i++) {
      map.jumpTo({ center: center || saved.center, zoom: z });
      z = z + Math.log2(r / measureRadius());
    }
    map.jumpTo(saved);
    return z;
  }

  // Space the camera must leave for a docked card or bottom sheet.
  function framePadding() {
    const box = map.getContainer().getBoundingClientRect();
    const pad = NARROW.matches ? 28 : Math.max(48, Math.min(90, Math.round(box.width * 0.06)));
    return { top: pad, right: pad, bottom: pad + (NARROW.matches ? 64 : 70), left: pad };
  }

  function homeCamera() {
    const box = map.getContainer().getBoundingClientRect();
    // The focus area (Alaska to Toronto, and Sakhalin) is about 47 degrees
    // either side of the centre. Size the globe so that ring fills the
    // shorter side of the map, which leaves the far rim just off-screen.
    // On a phone the width is the limit, so size for the width alone.
    const portrait = NARROW.matches || box.height > box.width;
    const fit = portrait ? 0.45 * box.width
                         : Math.min(0.40 * box.width, 0.62 * box.height);
    const zoom = zoomForRadius(fit / Math.sin(47 * RAD), HOME_CENTER);
    return { center: HOME_CENTER, zoom: Math.max(0, Math.min(zoom, 5)) };
  }

  function isHomeSet(list) {
    return list.length === PROJECTS.length;
  }

  function frameTo(list, animate) {
    if (!list.length) return;
    const duration = animate === false || reduceMotion ? 0 : 1100;
    if (isHomeSet(list)) {
      map.easeTo(Object.assign(homeCamera(), { duration: duration }));
      return;
    }
    const center = list.length === 1 ? [list[0].lng, list[0].lat] : sphericalCenter(list);
    // Never look straight down at a pole: it turns the continents sideways.
    if (list.length > 1) center[1] = Math.max(-55, Math.min(58, center[1]));
    const spread = Math.max(1.5, ...list.map((p) => angleBetween(center, [p.lng, p.lat])));
    const box = map.getContainer().getBoundingClientRect();
    const pad = framePadding();
    const avail = Math.min(box.width - pad.left - pad.right, box.height - pad.top - pad.bottom) / 2;
    // Points spread[deg] from the centre sit R*sin(spread) px out on screen.
    const r = avail / Math.sin(Math.min(spread, 89) * RAD);
    const zoom = Math.max(0, Math.min(6, zoomForRadius(r, center)));
    map.easeTo({ center: center, zoom: zoom, duration: duration });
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
    if (tlTimer) stopTimeline();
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
    document.getElementById("project-map-app").classList.add("has-card");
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
    document.getElementById("project-map-app").classList.remove("has-card");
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
      navigator.share({ title: p.name, url: url }).catch(function () {});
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
    styleBasemap();
    greyBasemapLabels();
    addProjectLayers();
    // Layer-scoped handlers survive a style swap and rebind to the new layer
    // of the same id, so they must only ever be attached once.
    if (!wired) { wireInteractions(); wired = true; }
    if (activeId) map.setFeatureState({ source: "projects", id: activeId }, { active: true });
  }

  // Header figures count up from zero once, on first load.
  function countUp() {
    if (reduceMotion) return;
    const t0 = performance.now(), dur = 1100;
    const cells = Array.from(document.querySelectorAll("#rail-stats dd")).map(function (dd) {
      const m = String(dd.dataset.final).match(/^(\D*)([\d.]+)(\D*)$/);
      return m ? { dd: dd, pre: m[1], n: parseFloat(m[2]), post: m[3] } : null;
    }).filter(Boolean);
    (function tick(now) {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      cells.forEach((c) => { c.dd.textContent = c.pre + Math.round(c.n * e) + c.post; });
      if (k < 1) requestAnimationFrame(tick);
      else cells.forEach((c) => { c.dd.textContent = c.dd.dataset.final; });
    })(t0);
  }

  map.on("load", function () {
    onStyleReady();
    renderStats();
    renderRail();
    collapseAttribution();
    // A shared link (…/#project-id) opens straight onto that project.
    const linked = projectFromHash();
    const home = homeCamera();
    if (linked || reduceMotion) {
      map.jumpTo(home);
      showProjectLayers();
      if (linked) openCard(linked, { fly: true, fromHash: true });
      return;
    }
    // Opening: the globe turns and settles over the North Pacific, then the
    // pins and routes fade in while the header figures count up.
    map.jumpTo({ center: [home.center[0] + 40, home.center[1] - 8], zoom: home.zoom - 0.9 });
    map.easeTo({
      center: home.center, zoom: home.zoom, duration: 2000,
      easing: (t) => 1 - Math.pow(1 - t, 3),
    });
    map.once("moveend", function () { showProjectLayers(); });
    countUp();
  });
  window.addEventListener("resize", collapseAttribution);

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
