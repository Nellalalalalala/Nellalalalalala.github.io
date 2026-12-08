"use strict";

const episodes = [
  ["Кокон — Сон о падении с неба — Старый Дом", 23],
  ["Город и стена — Плащи — Союз Серокрылых", 23],
  ["Храм — Переговорщик — Булочки", 23],
  ["День мусора — Часовая башня — Птицы над стеной", 23],
  ["Библиотека — Заброшенная фабрика — Рождение мира", 24],
  ["Конец лета — Дождь — Утрата", 24],
  ["Шрам — Болезнь — Приход зимы", 24],
  ["Птица", 24],
  ["Колодец — Возвращение к жизни — Загадка", 24],
  ["Курамори — Серокрылые с фабрики — Работа Ракки", 24],
  ["Разлука — Тьма в сердце — То, что ничем не заменишь", 24],
  ["Орешки-колокольчики — Проводы года — Примирение", 24],
  ["Мир Рэки — Молитва — Последняя глава", 26],
];

const video = document.querySelector("#video");
const playerFrame = document.querySelector("#player");
const controls = document.querySelector("#media-controls");
const playToggle = document.querySelector("#play-toggle");
const muteToggle = document.querySelector("#mute-toggle");
const captionToggle = document.querySelector("#caption-toggle");
const settingsToggle = document.querySelector("#settings-toggle");
const fullscreenToggle = document.querySelector("#fullscreen-toggle");
const seek = document.querySelector("#seek");
const volume = document.querySelector("#volume");
const controlTime = document.querySelector("#time");
const settings = document.querySelector("#settings");
const speed = document.querySelector("#speed");
const resolution = document.querySelector("#resolution");
const list = document.querySelector("#episodes");
const start = document.querySelector("#start");
const startLabel = document.querySelector("#start-label");
const next = document.querySelector("#next");
const status = document.querySelector("#status");
const episodeTitle = document.querySelector("#episode-title");
const episodeNumber = document.querySelector("#episode-number");
const mediaBase = new URL(document.documentElement.dataset.mediaBase, document.baseURI);
const storageKey = "haibane-progress-v1";

let saved = { episode: 0, times: {}, watched: {} };
try {
  const local = JSON.parse(localStorage.getItem(storageKey));
  if (local?.times && local?.watched) saved = local;
} catch {
  // Playback is still available when local storage is unavailable.
}
let active = -1;
let hls;
let lastSavedAt = 0;
let captionsEnabled = true;
let started = false;

function store() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(saved));
  } catch {
    // Local storage can be disabled or full.
  }
}

function showError(message) {
  status.textContent = message;
  status.hidden = !message;
}

function timeLabel(seconds) {
  const total = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function updateTimeline() {
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  seek.disabled = duration === 0;
  const played = duration ? video.currentTime / duration : 0;
  const end = video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
  const buffered = duration ? Math.min(1, Math.max(played, end / duration)) : 0;
  seek.value = Math.round(played * 1000);
  seek.style.setProperty("--played", `${played * 100}%`);
  seek.style.setProperty("--buffered", `${buffered * 100}%`);
  seek.setAttribute("aria-valuetext", `${timeLabel(video.currentTime)} из ${timeLabel(duration)}`);
  controlTime.textContent = `${timeLabel(video.currentTime)} / ${timeLabel(duration)}`;
}

function labelButton(button, label) {
  button.setAttribute("aria-label", label);
  button.title = label;
}

function updatePlaying() {
  playToggle.classList.toggle("is-playing", !video.paused);
  labelButton(playToggle, video.paused ? "Воспроизвести" : "Пауза");
  if (!started) return;
  start.hidden = !video.paused;
  startLabel.textContent = video.currentTime > 4 && !video.ended ? "Продолжить" : "Смотреть";
}

function updateVolume() {
  const silent = video.muted || video.volume === 0;
  muteToggle.classList.toggle("is-muted", silent);
  labelButton(muteToggle, silent ? "Включить звук" : "Выключить звук");
  volume.value = silent ? 0 : video.volume;
}

function changeCaptions() {
  captionsEnabled = !captionsEnabled;
  const subtitles = video.querySelector("track")?.track;
  if (subtitles) subtitles.mode = captionsEnabled ? "showing" : "disabled";
  captionToggle.setAttribute("aria-pressed", String(captionsEnabled));
}

function showSettings(show) {
  settings.hidden = !show;
  settingsToggle.setAttribute("aria-expanded", String(show));
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (playerFrame.requestFullscreen) {
    playerFrame.requestFullscreen().catch(() => video.webkitEnterFullscreen?.());
  } else {
    video.webkitEnterFullscreen?.();
  }
}

function setEpisode(index, updateAddress = false) {
  if (!episodes[index]) return;
  if (started && index !== active) stopPlayback();

  active = index;
  saved.episode = index;
  store();
  const [title, minutes] = episodes[index];
  episodeTitle.textContent = title;
  episodeNumber.textContent = `Серия ${index + 1} из ${episodes.length} · ${minutes} мин`;
  list.querySelectorAll("button").forEach((button, number) => {
    button.setAttribute("aria-current", number === index ? "true" : "false");
  });
  next.disabled = index === episodes.length - 1;
  startLabel.textContent = saved.times[index] > 4 ? "Продолжить" : "Смотреть";
  start.hidden = started;
  showError("");

  if (updateAddress) {
    const url = new URL(location.href);
    url.searchParams.set("episode", index + 1);
    history.replaceState(null, "", url);
  }
}

function saveTime() {
  if (!started || active < 0 || !Number.isFinite(video.duration)) return;
  if (video.ended || video.duration - video.currentTime < 10) {
    delete saved.times[active];
  } else {
    saved.times[active] = video.currentTime;
  }
  store();
}

function stopPlayback() {
  saveTime();
  started = false;
  video.pause();
  hls?.destroy();
  hls = undefined;
  video.removeAttribute("src");
  video.querySelector("track")?.remove();
  video.load();
  showSettings(false);
  updateTimeline();
  updatePlaying();
}

function requestPlay() {
  video.play().catch(() => {
    if (started) updatePlaying();
  });
}

function beginPlayback() {
  if (started) {
    requestPlay();
    return;
  }
  started = true;
  start.hidden = true;
  showError("");

  const key = `ep${String(active + 1).padStart(2, "0")}`;
  const driveVideo = window.haibaneDriveVideos?.[key];
  const isHls = !driveVideo && document.documentElement.dataset.mediaFormat === "hls";
  const mediaUrl = driveVideo || new URL(isHls ? `${key}/index.m3u8` : `${key}.mp4`, mediaBase).href;
  const track = document.createElement("track");
  track.kind = "subtitles";
  track.label = "Русские · Reanimedia";
  track.srclang = "ru";
  track.src = driveVideo
    ? new URL(`assets/captions/${key}.vtt`, document.baseURI).href
    : new URL(isHls ? `${key}/ru.vtt` : `${key}.vtt`, mediaBase).href;
  track.default = captionsEnabled;
  track.addEventListener("error", () => {
    if (track.isConnected) showError("Русские субтитры не загрузились.");
  });
  video.append(track);
  track.track.mode = captionsEnabled ? "showing" : "disabled";

  if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = mediaUrl;
  } else if (window.Hls?.isSupported()) {
    const player = new window.Hls({ maxBufferLength: 45, backBufferLength: 45 });
    hls = player;
    player.on(window.Hls.Events.ERROR, (_event, data) => {
      if (data.fatal && hls === player) {
        stopPlayback();
        start.hidden = false;
        showError("Видео не загрузилось. Попробуй запустить серию снова.");
      }
    });
    player.loadSource(mediaUrl);
    player.attachMedia(video);
  } else {
    stopPlayback();
    start.hidden = false;
    showError("Этот браузер не поддерживает воспроизведение HLS.");
    return;
  }

  requestPlay();
}

function episodeAtAddress() {
  const number = Number(new URL(location.href).searchParams.get("episode"));
  return Number.isInteger(number) && number >= 1 && number <= episodes.length ? number - 1 : saved.episode;
}

episodes.forEach(([title, minutes], index) => {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "episode-button";
  button.title = title;
  button.setAttribute("aria-label", `Серия ${index + 1}. ${title}. ${minutes} минут`);
  const number = document.createElement("span");
  number.className = "episode-index";
  number.textContent = String(index + 1).padStart(2, "0");
  const name = document.createElement("span");
  name.className = "list-title";
  name.textContent = title.split(" — ")[0];
  button.append(number, name);
  button.classList.toggle("is-watched", Boolean(saved.watched[index]));
  button.addEventListener("click", () => {
    setEpisode(index, true);
    beginPlayback();
  });
  item.append(button);
  list.append(item);
});

video.addEventListener("loadedmetadata", () => {
  const position = saved.times[active];
  if (position > 4 && position < video.duration - 10) video.currentTime = position;
  if (video.videoHeight > 0) resolution.textContent = `${video.videoHeight}p`;
  updateTimeline();
});
video.addEventListener("timeupdate", () => {
  updateTimeline();
  const now = performance.now();
  if (now - lastSavedAt >= 5000) {
    saveTime();
    lastSavedAt = now;
  }
});
video.addEventListener("pause", () => {
  saveTime();
  updatePlaying();
});
video.addEventListener("playing", updatePlaying);
video.addEventListener("progress", updateTimeline);
video.addEventListener("durationchange", updateTimeline);
video.addEventListener("volumechange", updateVolume);
video.addEventListener("ended", () => {
  saved.watched[active] = true;
  delete saved.times[active];
  store();
  list.querySelectorAll("button")[active].classList.add("is-watched");
  if (episodes[active + 1]) {
    setEpisode(active + 1, true);
    beginPlayback();
  }
});
video.addEventListener("error", () => {
  if (!started || !video.error) return;
  stopPlayback();
  start.hidden = false;
  showError("Видео не загрузилось. Попробуй запустить серию снова.");
});
video.textTracks.addEventListener("change", () => {
  const subtitles = video.querySelector("track")?.track;
  if (subtitles) {
    captionsEnabled = subtitles.mode === "showing";
    captionToggle.setAttribute("aria-pressed", String(captionsEnabled));
  }
});
window.addEventListener("pagehide", saveTime);

function togglePlay() {
  if (video.paused) beginPlayback();
  else video.pause();
}

start.addEventListener("click", () => {
  beginPlayback();
  playToggle.focus({ preventScroll: true });
});
video.addEventListener("click", togglePlay);
playToggle.addEventListener("click", togglePlay);
seek.addEventListener("input", () => {
  if (Number.isFinite(video.duration)) video.currentTime = Number(seek.value) * video.duration / 1000;
});
muteToggle.addEventListener("click", () => {
  if (video.volume === 0) {
    video.volume = 1;
    video.muted = false;
  } else {
    video.muted = !video.muted;
  }
});
volume.addEventListener("input", () => {
  video.volume = Number(volume.value);
  video.muted = false;
});
captionToggle.addEventListener("click", changeCaptions);
settingsToggle.addEventListener("click", () => showSettings(settings.hidden));
document.addEventListener("click", event => {
  if (!settings.hidden && !settings.contains(event.target) && !settingsToggle.contains(event.target)) {
    showSettings(false);
  }
});
speed.addEventListener("change", () => {
  video.defaultPlaybackRate = Number(speed.value);
  video.playbackRate = Number(speed.value);
});
fullscreenToggle.hidden = !playerFrame.requestFullscreen && !video.webkitEnterFullscreen;
fullscreenToggle.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", () => {
  labelButton(fullscreenToggle, document.fullscreenElement ? "Выйти из полноэкранного режима" : "На весь экран");
});
playerFrame.addEventListener("keydown", event => {
  if (event.key === "Escape") showSettings(false);
  if (event.target.closest("input, select, button")) return;
  if (event.key === " " || event.key.toLowerCase() === "k") {
    event.preventDefault();
    togglePlay();
  } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && Number.isFinite(video.duration)) {
    event.preventDefault();
    const change = event.key === "ArrowLeft" ? -5 : 5;
    video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + change));
  }
});
video.tabIndex = 0;
controls.hidden = false;
next.addEventListener("click", () => {
  setEpisode(active + 1, true);
  beginPlayback();
});
setEpisode(episodeAtAddress());
if (active < 0) setEpisode(0);
