const TERRAIN = {
  plains: { name: "Plains", color: "#c6d48a" },
  hills: { name: "Hills", color: "#d2ae62" },
  mountain: { name: "Mountain", color: "#8f8178" },
  snow: { name: "Snow", color: "#f4f7fb" },
  lake: { name: "Lake", color: "#3d7eae" },
};

const DISTRICT_COLOR = {
  pharma: "#2f8f86",
  finance: "#c6a15a",
  ict: "#3d74b8",
  research: "#7a5cc4",
  foreign: "#8d3d55",
  diplomacy: "#8d3d55",
  tourism: "#d4893a",
  industry: "#b85a32",
  arts: "#b84d86",
};

const YIELD_LABEL = {
  food: "Food",
  production: "Production",
  gold: "Gold",
  science: "Science",
  culture: "Culture",
};

const canvas = document.querySelector("#map");
const ctx = canvas.getContext("2d");
const tooltip = document.querySelector("#tooltip");
const legend = document.querySelector("#legend");
const sourcesEl = document.querySelector("#sources");
const cardEmpty = document.querySelector("#card-empty");
const cardBody = document.querySelector("#card-body");
const yearInput = document.querySelector("#year");
const yearLabel = document.querySelector("#year-label");
const transportBox = document.querySelector("#transport");

let mapData;
let layer = "terrain";
let showTransport = false;
let year = 2024;
let view = { k: 1, x: 0, y: 0 };
let fit = 1;
let bounds = { cx: 0, cy: 0 };
let drag = null;
let pointers = new Map();
let pinch = null;

const cantonByKt = new Map();

const MAX_CANVAS_PIXELS = 16 * 1024 * 1024;
const MAX_CANVAS_SIDE = 4096;

function resize() {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(1, rect.width);
  const cssH = Math.max(1, rect.height);
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = Math.max(1, Math.floor(cssW * dpr));
  let h = Math.max(1, Math.floor(cssH * dpr));
  const scale = Math.min(1, MAX_CANVAS_SIDE / w, MAX_CANVAS_SIDE / h, Math.sqrt(MAX_CANVAS_PIXELS / (w * h)));
  if (scale < 1) {
    w = Math.max(1, Math.floor(w * scale));
    h = Math.max(1, Math.floor(h * scale));
  }
  canvas.width = w;
  canvas.height = h;
  ctx.setTransform(w / cssW, 0, 0, h / cssH, 0, 0);
  draw();
}

function isMobile() {
  return window.matchMedia("(max-width: 980px)").matches;
}

function syncDrawers() {
  const mobile = isMobile();
  document.documentElement.classList.toggle("is-mobile", mobile);
  for (const drawer of document.querySelectorAll(".rail details")) {
    if (!mobile) drawer.open = true;
  }
}

function setCardOpen(open) {
  document.getElementById("card").classList.toggle("is-open", open);
  if (open && isMobile()) {
    for (const drawer of document.querySelectorAll(".rail details")) drawer.open = false;
  }
}

function zoomAt(cssX, cssY, nextK) {
  const before = screenToWorld(cssX, cssY);
  view.k = Math.min(12, Math.max(0.7, nextK));
  const after = worldToScreen(before[0], before[1]);
  view.x += cssX - after[0];
  view.y += cssY - after[1];
}

function worldToScreen(e, n) {
  const rect = canvas.getBoundingClientRect();
  const k = fit * view.k;
  return [
    (e - bounds.cx) * k + rect.width / 2 + view.x,
    (bounds.cy - n) * k + rect.height / 2 + view.y,
  ];
}

function screenToWorld(x, y) {
  const rect = canvas.getBoundingClientRect();
  const k = fit * view.k;
  return [
    (x - rect.width / 2 - view.x) / k + bounds.cx,
    bounds.cy - (y - rect.height / 2 - view.y) / k,
  ];
}

function hexCenter(q, r) {
  const radius = mapData.meta.hex_radius_m;
  return [
    radius * Math.sqrt(3) * (q + r / 2),
    radius * 1.5 * r,
  ];
}

function goldOf(canton) {
  const byYear = canton.gold_by_year || {};
  return byYear[String(year)] ?? byYear[year] ?? canton.gold;
}

function goldColor(value) {
  const golds = mapData.cantons.map(goldOf);
  const min = Math.min(...golds);
  const max = Math.max(...golds);
  const t = max === min ? 0.5 : (value - min) / (max - min);
  const mix = [92, 58, 28].map((channel, i) => Math.round(channel + ([244, 214, 130][i] - channel) * t));
  return `rgb(${mix.join(",")})`;
}

function hexFill(hex) {
  const terrain = hex[2];
  if (terrain === "lake") return TERRAIN.lake.color;
  if (layer === "terrain") return TERRAIN[terrain].color;
  if (layer === "districts") return terrain === "lake" ? "#6f93a8" : "#b7b1a4";
  const canton = cantonByKt.get(hex[4]);
  if (!canton) return "#6d675e";
  return goldColor(goldOf(canton));
}

function strokeLines(lines, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const line of lines) {
    line.forEach((point, index) => {
      const [x, y] = worldToScreen(point[0], point[1]);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }
  ctx.stroke();
}

function draw() {
  if (!mapData) return;
  const rect = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.fillStyle = "#1a2218";
  ctx.fillRect(0, 0, rect.width, rect.height);
  const radius = mapData.meta.hex_radius_m * fit * view.k;
  for (const hex of mapData.hexes) {
    const [e, n] = hexCenter(hex[0], hex[1]);
    const [sx, sy] = worldToScreen(e, n);
    if (sx < -radius || sy < -radius || sx > rect.width + radius || sy > rect.height + radius) continue;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const angle = (Math.PI / 180) * (60 * i - 30);
      const x = sx + radius * Math.cos(angle);
      const y = sy + radius * Math.sin(angle);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = hexFill(hex);
    ctx.fill();
  }

  ctx.fillStyle = layer === "terrain" ? "#2f6f9a" : "rgba(47, 111, 154, 0.85)";
  for (const lake of mapData.lakes) {
    ctx.beginPath();
    ring(lake.o);
    for (const hole of lake.h) ring(hole);
    ctx.fill("evenodd");
  }
  strokeLines(mapData.rivers, "#1d4e78", Math.max(1, radius * 0.08));

  for (const border of mapData.borders) {
    strokeLines([border.c], border.k === "nation" ? "rgba(28, 22, 16, 0.9)" : "rgba(48, 36, 24, 0.45)", border.k === "nation" ? 2 : 1);
  }

  if (showTransport) {
    strokeLines(mapData.roads.main, "rgba(232, 214, 170, 0.75)", 1.2);
    strokeLines(mapData.roads.motorway, "#f4e7c4", 2.2);
    strokeLines(mapData.rail, "#4a4038", 1.3);
    for (const tunnel of mapData.tunnels) strokeLines(tunnel.lines, "#f2d48a", 3);
  }

  for (const wonder of mapData.wonders) {
    for (const marker of wonder.markers) {
      const [sx, sy] = worldToScreen(marker.e, marker.n);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#f2d48a";
      ctx.strokeStyle = "#3a2a10";
      ctx.lineWidth = 1;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
    }
  }

  for (const city of mapData.cities) {
    const [sx, sy] = worldToScreen(city.e, city.n);
    const top = city.districts[0];
    ctx.beginPath();
    ctx.fillStyle = layer === "districts" && top ? DISTRICT_COLOR[top.id] : "#f7f1e4";
    ctx.strokeStyle = "#2a2118";
    ctx.lineWidth = 2;
    ctx.arc(sx, sy, layer === "districts" ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const row = seriesRow(city);
    const extra = layer === "gold" && row ? `  ${row.gold}` : "";
    label(city.name + extra, sx + 8, sy - 8);
  }

  const [x0] = worldToScreen(bounds.cx, bounds.cy);
  const [x1] = worldToScreen(bounds.cx + 2000, bounds.cy);
  document.querySelector("#scale-bar").style.width = `${Math.max(8, Math.abs(x1 - x0))}px`;
  document.querySelector("#scale span").textContent = "2 km";
}

function ring(points) {
  points.forEach((point, index) => {
    const [x, y] = worldToScreen(point[0], point[1]);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function label(text, x, y) {
  ctx.font = "13px Palatino, Georgia, serif";
  const width = ctx.measureText(text).width;
  ctx.fillStyle = "#241c14";
  ctx.globalAlpha = 0.82;
  ctx.fillRect(x - 2, y - 12, width + 6, 16);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#fbf6ea";
  ctx.fillText(text, x, y);
}

function seriesRow(city) {
  return (city.series || []).find((row) => row.year === year) || null;
}

function renderLegend() {
  const rows = [];
  if (layer === "terrain") {
    for (const key of ["plains", "hills", "mountain", "snow", "lake"]) rows.push([TERRAIN[key].color, TERRAIN[key].name]);
    rows.push(["#1d4e78", "River"]);
  } else if (layer === "gold") {
    const golds = mapData.cantons.map(goldOf).sort((a, b) => a - b);
    rows.push([goldColor(golds[0]), `Low gold (${golds[0]})`]);
    rows.push([goldColor(golds[golds.length - 1]), `High gold (${golds[golds.length - 1]})`]);
  } else {
    const seen = new Set();
    for (const city of mapData.cities) {
      for (const district of city.districts) {
        if (seen.has(district.id)) continue;
        seen.add(district.id);
        rows.push([DISTRICT_COLOR[district.id], district.name]);
      }
    }
    rows.push(["#b7b1a4", "Land"]);
  }
  if (showTransport) {
    rows.push(["#f4e7c4", "Motorway"]);
    rows.push(["#e8d6aa", "Main road"]);
    rows.push(["#4a4038", "Railway"]);
    rows.push(["#f2d48a", "Base tunnel"]);
  }
  legend.innerHTML = rows.map(([color, name]) => `<div class="legend-row"><i class="swatch" style="background:${color}"></i><span>${name}</span></div>`).join("");
}

function renderSources() {
  sourcesEl.innerHTML = mapData.sources.map((source) => `
    <article class="source">
      <strong>${source.name}</strong>
      <p>${source.used}</p>
      <p>${source.owner}. ${source.licence}</p>
      <p><a href="${source.url}">Dataset page</a> · <a href="${source.licence_url}">Licence</a></p>
    </article>`).join("");
}

function showCity(city) {
  const row = seriesRow(city) || {
    pop: city.pop,
    food: city.yields.food,
    production: city.yields.production,
    gold: city.yields.gold,
    science: city.yields.science,
    culture: city.yields.culture,
  };
  const subtitle = city.official && city.official !== city.name ? `<p class="sub">${city.official}</p>` : "";
  const districts = city.districts.length
    ? `<ul>${city.districts.map((district) => {
        if (district.id === "diplomacy") {
          return `<li><strong>${district.name}</strong> — OCSTAT survey, March ${district.year}: ${district.jobs.toLocaleString("en-CH")} people in ${district.organisations} international organisations in the canton. Not part of STATENT.</li>`;
        }
        return `<li><strong>${district.name}</strong> — ${pct(district.share)} of the city’s jobs, Switzerland ${pct(district.national)}, quotient ${String(district.lq).replace(".", ".")}, ${district.jobs.toLocaleString("en-CH")} jobs.</li>`;
      }).join("")}</ul>`
    : "<p>No district: no NOGA group clears the threshold in this municipality.</p>";
  const wonders = mapData.wonders.filter((wonder) => city.wonders.includes(wonder.id));
  const wonderHtml = wonders.length
    ? `<ul>${wonders.map((wonder) => `<li><strong>${wonder.name}</strong> — ${wonder.why}</li>`).join("")}</ul>`
    : "<p>No wonder of the catalogue is tied to this city.</p>";
  cardEmpty.hidden = true;
  cardBody.hidden = false;
  setCardOpen(true);
  cardBody.innerHTML = `
    <div class="sheet">
      <button class="close" type="button" id="close-card" aria-label="Close">×</button>
      <p class="kicker">${city.canton}${city.canton_official && city.canton_official !== city.canton ? " · " + city.canton_official : ""}</p>
      <h3>${city.name}</h3>
      ${subtitle}
      <p>${row.pop.toLocaleString("en-CH")} residents in ${year} · ${city.jobs.toLocaleString("en-CH")} jobs in 2024</p>
      <div class="yields">
        ${yieldBox("food", row.food)}
        ${yieldBox("production", row.production)}
        ${yieldBox("gold", row.gold)}
        ${yieldBox("science", row.science)}
        ${yieldBox("culture", row.culture)}
      </div>
      <h4>2024 rule</h4>
      <p class="math">The boxes show ${year}. Science and culture stay on the 2024 municipal mix. Food, production and gold are recomputed for the selected year with the same formulas.</p>
      <p class="math">Food: ${city.notes.food}</p>
      <p class="math">Production: ${city.notes.production}</p>
      <p class="math">Gold: ${city.notes.gold} CHF of cantonal GDP per resident</p>
      <p class="math">Science: ${city.notes.science}</p>
      <p class="math">Culture: ${city.notes.culture}</p>
      <h4>Districts</h4>
      ${districts}
      <h4>Wonders</h4>
      ${wonderHtml}
    </div>`;
  document.querySelector("#close-card").addEventListener("click", clearCard);
}

function showWonder(wonder) {
  const places = wonder.markers.map((marker) => `<li>${marker.hit}${marker.city_name ? ` — linked to ${marker.city_name}` : ""}</li>`).join("");
  cardEmpty.hidden = true;
  cardBody.hidden = false;
  setCardOpen(true);
  cardBody.innerHTML = `
    <div class="sheet">
      <button class="close" type="button" id="close-card" aria-label="Close">×</button>
      <p class="kicker">${wonder.kind === "unesco" ? "UNESCO" : "Wonder"}</p>
      <h3>${wonder.name}</h3>
      <p>${wonder.why}</p>
      <ul>${places}</ul>
    </div>`;
  document.querySelector("#close-card").addEventListener("click", clearCard);
}

function yieldBox(key, value) {
  return `<div class="yield ${key}"><b>${value}</b><span>${YIELD_LABEL[key]}</span></div>`;
}

function pct(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function clearCard() {
  cardBody.hidden = true;
  cardBody.innerHTML = "";
  cardEmpty.hidden = false;
  setCardOpen(false);
}

function pick(x, y, radius = 16) {
  let best = null;
  let bestD = radius;
  for (const city of mapData.cities) {
    const [sx, sy] = worldToScreen(city.e, city.n);
    const distance = Math.hypot(sx - x, sy - y);
    if (distance < bestD) {
      best = { type: "city", item: city };
      bestD = distance;
    }
  }
  for (const wonder of mapData.wonders) {
    for (const marker of wonder.markers) {
      const [sx, sy] = worldToScreen(marker.e, marker.n);
      const distance = Math.hypot(sx - x, sy - y);
      if (distance < bestD) {
        best = { type: "wonder", item: wonder };
        bestD = distance;
      }
    }
  }
  return best;
}

function hoverInfo(x, y) {
  const hit = pick(x, y);
  if (hit?.type === "city") {
    return hit.item.official !== hit.item.name ? `${hit.item.name} (${hit.item.official})` : hit.item.name;
  }
  if (hit?.type === "wonder") return hit.item.name;
  const [e, n] = screenToWorld(x, y);
  let best = null;
  let bestD = mapData.meta.hex_spacing_m * 0.75;
  for (const hex of mapData.hexes) {
    const [he, hn] = hexCenter(hex[0], hex[1]);
    const distance = Math.hypot(he - e, hn - n);
    if (distance < bestD) {
      best = hex;
      bestD = distance;
    }
  }
  if (!best) return "";
  const canton = cantonByKt.get(best[4]);
  return `${TERRAIN[best[2]].name} · ${best[3]} m · ${canton ? canton.name : "no canton"}`;
}

function fitScale() {
  let minE = Infinity;
  let maxE = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  for (const hex of mapData.hexes) {
    const [e, n] = hexCenter(hex[0], hex[1]);
    minE = Math.min(minE, e);
    maxE = Math.max(maxE, e);
    minN = Math.min(minN, n);
    maxN = Math.max(maxN, n);
  }
  const pad = mapData.meta.hex_radius_m * 4;
  bounds = { cx: (minE + maxE) / 2, cy: (minN + maxN) / 2 };
  const rect = canvas.getBoundingClientRect();
  fit = Math.min(rect.width / (maxE - minE + pad * 2), rect.height / (maxN - minN + pad * 2));
}

function setLayer(next) {
  layer = next;
  for (const button of document.querySelectorAll(".layers button")) {
    button.setAttribute("aria-selected", button.dataset.layer === layer ? "true" : "false");
  }
  renderLegend();
  draw();
}

document.querySelector("#layers").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) setLayer(button.dataset.layer);
});

transportBox.addEventListener("change", () => {
  showTransport = transportBox.checked;
  renderLegend();
  draw();
});

yearInput.addEventListener("input", () => {
  year = Number(yearInput.value);
  yearLabel.textContent = String(year);
  const open = document.querySelector(".sheet h3");
  if (open) {
    const city = mapData.cities.find((item) => item.name === open.textContent);
    if (city) showCity(city);
  }
  renderLegend();
  draw();
});

function pointerPoint(event) {
  return { x: event.clientX, y: event.clientY };
}

function pinchDistance() {
  const pts = [...pointers.values()];
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
}

function pinchMidCss() {
  const pts = [...pointers.values()];
  const rect = canvas.getBoundingClientRect();
  return {
    x: (pts[0].x + pts[1].x) / 2 - rect.left,
    y: (pts[0].y + pts[1].y) / 2 - rect.top,
  };
}

function endPointer(event) {
  pointers.delete(event.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) {
    canvas.classList.remove("dragging");
  }
}

canvas.addEventListener("pointerdown", (event) => {
  pointers.set(event.pointerId, pointerPoint(event));
  canvas.setPointerCapture(event.pointerId);
  if (pointers.size >= 2) {
    pinch = { distance: pinchDistance(), k: view.k };
    drag = null;
    canvas.classList.add("dragging");
    return;
  }
  drag = { x: event.clientX, y: event.clientY, ox: view.x, oy: view.y, moved: false };
  canvas.classList.add("dragging");
});

canvas.addEventListener("pointermove", (event) => {
  if (pointers.has(event.pointerId)) pointers.set(event.pointerId, pointerPoint(event));
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  if (pinch && pointers.size >= 2) {
    const mid = pinchMidCss();
    zoomAt(mid.x, mid.y, pinch.k * (pinchDistance() / pinch.distance));
    draw();
    return;
  }
  if (drag) {
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 10) drag.moved = true;
    view.x = drag.ox + dx;
    view.y = drag.oy + dy;
    draw();
    return;
  }
  if (event.pointerType === "touch") return;
  const text = hoverInfo(x, y);
  tooltip.hidden = !text;
  tooltip.textContent = text;
  tooltip.style.left = `${x + 14}px`;
  tooltip.style.top = `${y + 14}px`;
});

function onPointerUp(event) {
  const wasDrag = drag;
  const wasPinch = pinch;
  endPointer(event);
  if (event.type === "pointerup" && wasDrag && !wasDrag.moved && !wasPinch && pointers.size === 0) {
    const rect = canvas.getBoundingClientRect();
    const radius = event.pointerType === "touch" || isMobile() ? 28 : 16;
    const hit = pick(event.clientX - rect.left, event.clientY - rect.top, radius);
    if (!hit) return;
    if (hit.type === "city") showCity(hit.item);
    else showWonder(hit.item);
  }
  if (pointers.size === 0) drag = null;
}

canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", onPointerUp);

canvas.addEventListener("pointerleave", () => {
  tooltip.hidden = true;
});

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  zoomAt(x, y, view.k * (event.deltaY < 0 ? 1.12 : 1 / 1.12));
  draw();
}, { passive: false });

function relayout() {
  syncDrawers();
  if (mapData) {
    fitScale();
    resize();
  }
}

window.addEventListener("resize", relayout);
if (window.visualViewport) {
  visualViewport.addEventListener("resize", relayout);
}
window.matchMedia("(max-width: 980px)").addEventListener("change", relayout);
syncDrawers();

fetch("data/map.json")
  .then((response) => response.json())
  .then((payload) => {
    mapData = payload;
    for (const canton of mapData.cantons) cantonByKt.set(canton.kt, canton);
    const years = mapData.meta.years;
    yearInput.min = String(years[0]);
    yearInput.max = String(years[years.length - 1]);
    yearInput.value = "2024";
    year = 2024;
    document.querySelector("#tagline").textContent =
      `2 km hexes · ${mapData.meta.hex_count.toLocaleString("en-CH")} cells · open data`;
    renderSources();
    syncDrawers();
    fitScale();
    resize();
    renderLegend();
    const hash = location.hash;
    if (hash === "#gold" || hash === "#districts" || hash === "#terrain") setLayer(hash.slice(1));
    if (hash.includes("transport")) {
      transportBox.checked = true;
      showTransport = true;
      renderLegend();
      draw();
    }
    const cityMatch = hash.match(/city=(\d+)/);
    if (cityMatch) {
      const city = mapData.cities.find((item) => item.bfs === Number(cityMatch[1]));
      if (city) showCity(city);
    }
  })
  .catch((error) => {
    document.querySelector(".hint").textContent = `Map file missing (${error.message}). Run the pipeline, then serve the web folder.`;
  });
