import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { withBase } from "../lib/url";

// MapLibre はワーカーの場所を import.meta.url から組み立てるため、バンドル後は
// 解決に失敗する。Vite が書き出したワーカーの URL を明示的に渡す。
maplibregl.setWorkerUrl(maplibreWorkerUrl);

const soundState = {
  selectedId: null,
  features: [],
  continuous: false,
  // SoundCloudプレイヤーが再生中かどうか。前後ボタンで地点を移ったとき、再生を続けるかの判断に使う
  playing: false,
  widget: null,
};

const fallbackFeature = {
  properties: {
    id: "fallback",
    title: "さいたまの音",
    place: "音地図",
    description: "地図上の録音地点を選ぶと、ここに説明と録音メモが表示されます。",
    note: "自動再生はしません。聴きたい地点を選んで、プレイヤーから再生してください。",
    soundcloudUrl: "",
    photo: withBase("/assets/img/hero.webp"),
    tags: ["archive", "soundmap"],
  },
  geometry: {
    type: "Point",
    coordinates: [139.636, 35.912],
  },
};

const els = {
  place: document.querySelector("#sound-place"),
  title: document.querySelector("#sound-title"),
  description: document.querySelector("#sound-description"),
  note: document.querySelector("#sound-note"),
  tags: document.querySelector("#sound-tags"),
  photo: document.querySelector("#sound-photo"),
  player: document.querySelector("#sound-player"),
  continuousButton: document.querySelector("#continuous-play"),
  prevButton: document.querySelector("#prev-sound"),
  nextButton: document.querySelector("#next-sound"),
  counter: document.querySelector("#sound-counter"),
};

const mapContainer = document.querySelector("#map");
const soundMapSection = document.querySelector("#sound-map");


if (!mapContainer || soundMapSection?.hidden) {
  window.frcsSoundMap = { disabled: true };
} else {
const map = new maplibregl.Map({
  container: "map",
  style: {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "osm",
        type: "raster",
        source: "osm",
        paint: {
          "raster-saturation": -0.45,
          "raster-contrast": -0.12,
          "raster-brightness-min": 0.16,
          "raster-brightness-max": 0.92,
        },
      },
    ],
  },
  center: [139.634, 35.914],
  zoom: 12.35,
  minZoom: 7,
  maxZoom: 17,
  cooperativeGestures: true,
  attributionControl: false,
});

window.frcsSoundMap = {
  map,
  selectById(id) {
    const feature = soundState.features.find((item) => item.properties.id === id);
    if (feature) {
      selectFeature(feature, { autoplay: soundState.continuous, focusMap: true });
    }
  },
};

map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function buildSoundCloudSrc(soundcloudUrl) {
  if (!soundcloudUrl) {
    return "";
  }

  const encodedUrl = encodeURIComponent(soundcloudUrl);
  return `https://w.soundcloud.com/player/?url=${encodedUrl}&color=%2324483e&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_artwork=false&show_reposts=false&show_teaser=false&visual=false`;
}

// SoundCloud の "-large" は 100px 四方なので、サムネイル用に 500px 版へ差し替える
function photoUrl(photo) {
  if (!photo) {
    return withBase("/assets/img/hero.webp");
  }
  return photo.replace(/-large\.(jpg|png)$/, "-t500x500.$1");
}

function updateContinuousButton() {
  if (!els.continuousButton) {
    return;
  }

  els.continuousButton.setAttribute("aria-label", soundState.continuous ? "連続再生をオフにする" : "連続再生をオンにする");
  els.continuousButton.setAttribute("aria-pressed", String(soundState.continuous));
}

function updateNavigationControls() {
  const hasMultipleSounds = soundState.features.length > 1;

  if (els.prevButton) {
    els.prevButton.disabled = !hasMultipleSounds;
  }

  if (els.nextButton) {
    els.nextButton.disabled = !hasMultipleSounds;
  }

  if (els.counter) {
    const selectedIndex = getSelectedIndex();
    els.counter.textContent = selectedIndex >= 0 ? `${selectedIndex + 1} / ${soundState.features.length}` : `- / ${soundState.features.length || "-"}`;
  }
}

function getSelectedIndex() {
  return soundState.features.findIndex((item) => item.properties.id === soundState.selectedId);
}

function getNextFeature() {
  if (!soundState.features.length) {
    return null;
  }

  const currentIndex = getSelectedIndex();
  const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % soundState.features.length;
  return soundState.features[nextIndex];
}

function getPrevFeature() {
  if (!soundState.features.length) {
    return null;
  }

  const currentIndex = getSelectedIndex();
  const prevIndex = currentIndex < 0 ? 0 : (currentIndex - 1 + soundState.features.length) % soundState.features.length;
  return soundState.features[prevIndex];
}

function selectFeature(feature, options = {}) {
  renderPanel(feature, options);

  if (options.focusMap) {
    map.easeTo({
      center: feature.geometry.coordinates,
      zoom: Math.max(map.getZoom(), 13.15),
      duration: 700,
    });
  }
}

function playCurrentWidget() {
  if (soundState.widget?.play) {
    soundState.widget.play();
  }
}

function playNextFeature() {
  const nextFeature = getNextFeature();
  if (!nextFeature) {
    return;
  }

  selectFeature(nextFeature, { autoplay: true, focusMap: true });
}

// 前後ボタンや地図のクリックで移ったときは、再生中（または連続再生がオン）なら次の地点も再生から始める
function shouldKeepPlaying() {
  return soundState.continuous || soundState.playing;
}

function goToNextFeature() {
  const nextFeature = getNextFeature();
  if (!nextFeature) {
    return;
  }

  selectFeature(nextFeature, { autoplay: shouldKeepPlaying(), focusMap: true });
}

function goToPrevFeature() {
  const prevFeature = getPrevFeature();
  if (!prevFeature) {
    return;
  }

  selectFeature(prevFeature, { autoplay: shouldKeepPlaying(), focusMap: true });
}

function setupSoundCloudWidget(iframe, shouldAutoplay = false) {
  soundState.widget = null;
  soundState.playing = false;

  if (!window.SC?.Widget) {
    return;
  }

  const widget = window.SC.Widget(iframe);
  soundState.widget = widget;
  const isCurrent = () => soundState.widget === widget;

  widget.bind(window.SC.Widget.Events.PLAY, () => {
    if (isCurrent()) {
      soundState.playing = true;
    }
  });

  widget.bind(window.SC.Widget.Events.PAUSE, () => {
    if (isCurrent()) {
      soundState.playing = false;
    }
  });

  widget.bind(window.SC.Widget.Events.FINISH, () => {
    if (!isCurrent()) {
      return;
    }

    soundState.playing = false;
    if (soundState.continuous) {
      playNextFeature();
    }
  });

  if (shouldAutoplay) {
    widget.bind(window.SC.Widget.Events.READY, () => {
      playCurrentWidget();
    });
  }
}

function renderPanel(feature, options = {}) {
  const props = feature.properties;
  soundState.selectedId = props.id;
  updateNavigationControls();

  els.place.textContent = props.place;
  els.title.textContent = props.title;
  els.description.textContent = props.description;
  els.note.textContent = props.note;
  els.photo.src = photoUrl(props.photo);
  els.photo.alt = `${props.place}の写真`;

  const tags = Array.isArray(props.tags) ? props.tags : JSON.parse(props.tags || "[]");
  els.tags.replaceChildren(
    ...tags.map((tag) => {
      const item = document.createElement("span");
      item.textContent = `#${tag}`;
      return item;
    }),
  );

  const iframeSrc = buildSoundCloudSrc(props.soundcloudUrl);
  if (iframeSrc) {
    const iframe = document.createElement("iframe");
    iframe.className = "soundcloud-frame";
    iframe.title = `${props.title} SoundCloud player`;
    iframe.allow = "autoplay";
    iframe.loading = "lazy";
    iframe.src = iframeSrc;
    els.player.className = "";
    els.player.replaceChildren(iframe);
    setupSoundCloudWidget(iframe, options.autoplay);
  } else {
    soundState.widget = null;
    soundState.playing = false;
    els.player.className = "player-placeholder";
    els.player.innerHTML = "<p>SoundCloud URLを設定すると、ここにプレイヤーが表示されます。</p>";
  }

  highlightSelected(props.id);
}

function highlightSelected(id) {
  if (!map.getLayer("sound-points")) {
    return;
  }

  map.setPaintProperty("sound-points", "circle-radius", ["case", ["==", ["get", "id"], id], 11, 7]);
  map.setPaintProperty("sound-points", "circle-color", [
    "case",
    ["==", ["get", "id"], id],
    "#b44735",
    "#c26c3a",
  ]);
}

if (els.continuousButton) {
  updateContinuousButton();

  els.continuousButton.addEventListener("click", () => {
    soundState.continuous = !soundState.continuous;
    updateContinuousButton();

    if (soundState.continuous) {
      playCurrentWidget();
    }
  });
}

if (els.nextButton) {
  updateNavigationControls();
  els.nextButton.addEventListener("click", goToNextFeature);
}

if (els.prevButton) {
  updateNavigationControls();
  els.prevButton.addEventListener("click", goToPrevFeature);
}

let soundsPromise = null;

async function loadSounds() {
  if (!soundsPromise) {
    soundsPromise = (async () => {
      const response = await fetch(withBase("/data/sounds.geojson"));
      if (!response.ok) {
        throw new Error(`Failed to load sounds.geojson: ${response.status}`);
      }
      return response.json();
    })();
  }

  return soundsPromise;
}

const SOUND_POINTS_PAINT = {
  "circle-radius": 7,
  "circle-color": "#c26c3a",
  "circle-stroke-color": "#fffdf7",
  "circle-stroke-width": 2,
  "circle-opacity": 0.96,
};

function addSoundLayers(geojson) {
  if (!map.getSource("sounds")) {
    map.addSource("sounds", {
      type: "geojson",
      data: geojson,
    });
  }

  if (!map.getLayer("sound-points")) {
    map.addLayer({
      id: "sound-points",
      type: "circle",
      source: "sounds",
      paint: { ...SOUND_POINTS_PAINT },
    });
  }

  if (!map.getLayer("sound-labels")) {
    map.addLayer({
      id: "sound-labels",
      type: "symbol",
      source: "sounds",
      layout: {
        "text-field": ["get", "displayName"],
        "text-size": 12,
        "text-offset": [0, 1.25],
        "text-anchor": "top",
      },
      paint: {
        "text-color": "#24483e",
        "text-halo-color": "#fffdf7",
        "text-halo-width": 1.6,
      },
    });
  }
}

// 初期表示は、地点が集まっている範囲に合わせる。遠く離れた地点（宮代町・東京など）まで
// 含めると広域図になってしまうため、地点の中央値から一定距離内の地点だけで範囲を決める。
// 離れた地点へは、前後ボタンや地図の縮小で移動できる。
const CORE_RADIUS_KM = 10;

function distanceKm([lng1, lat1], [lng2, lat2]) {
  const kmPerDegree = 111.32;
  const dx = (lng2 - lng1) * kmPerDegree * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const dy = (lat2 - lat1) * kmPerDegree;
  return Math.hypot(dx, dy);
}

function getCoreFeatures(features) {
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const center = [
    median(features.map((feature) => feature.geometry.coordinates[0])),
    median(features.map((feature) => feature.geometry.coordinates[1])),
  ];
  const core = features.filter((feature) => distanceKm(center, feature.geometry.coordinates) <= CORE_RADIUS_KM);
  return core.length >= 2 ? core : features;
}

function fitToSounds(geojson) {
  if (geojson.features.length < 2) {
    return;
  }

  const features = getCoreFeatures(geojson.features);
  const bounds = features.reduce((box, feature) => {
    return box.extend(feature.geometry.coordinates);
  }, new maplibregl.LngLatBounds(features[0].geometry.coordinates, features[0].geometry.coordinates));

  map.fitBounds(bounds, {
    padding: { top: 80, right: 80, bottom: 80, left: 80 },
    maxZoom: 14.6,
    duration: 0,
  });
}

function bindMapInteractions() {
  map.on("mouseenter", "sound-points", () => {
    map.getCanvas().style.cursor = "pointer";
  });

  map.on("mouseleave", "sound-points", () => {
    map.getCanvas().style.cursor = "";
  });

  map.on("click", "sound-points", (event) => {
    const feature = event.features[0];
    selectFeature(feature, { autoplay: shouldKeepPlaying(), focusMap: true });
  });
}

let soundMapReady = false;

// スタイルは読み込み直しが起きることがあり、そのたびに追加済みのソースとレイヤーが
// 失われる。load ではなく style.load を起点にして、毎回レイヤーを組み立て直す。
async function setUpSoundMap() {
  try {
    const geojson = await loadSounds();
    soundState.features = geojson.features;
    updateNavigationControls();

    addSoundLayers(geojson);

    if (!soundMapReady) {
      soundMapReady = true;
      fitToSounds(geojson);
      bindMapInteractions();
      renderPanel(geojson.features[0] || fallbackFeature);
    } else if (soundState.selectedId) {
      // スタイルを組み直した場合はハイライトだけ復元する。パネルを描き直すと
      // SoundCloudのiframeが作り直されて再生が止まってしまう。
      highlightSelected(soundState.selectedId);
    }
  } catch (error) {
    console.error(error);
    if (!soundMapReady) {
      soundMapReady = true;
      renderPanel(fallbackFeature);
    }
  }
}

map.on("style.load", setUpSoundMap);

if (map.isStyleLoaded()) {
  setUpSoundMap();
}
}
