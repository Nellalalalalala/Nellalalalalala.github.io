"use strict";

const episodes = [
  ["Кокон — Сон о падении с неба — Старый Дом", 1378],
  ["Город и стена — Плащи — Союз Серокрылых", 1378],
  ["Храм — Переговорщик — Булочки", 1378],
  ["День мусора — Часовая башня — Птицы над стеной", 1378],
  ["Библиотека — Заброшенная фабрика — Рождение мира", 1459],
  ["Конец лета — Дождь — Утрата", 1459],
  ["Шрам — Болезнь — Приход зимы", 1450],
  ["Птица", 1460],
  ["Колодец — Возвращение к жизни — Загадка", 1448],
  ["Курамори — Серокрылые с фабрики — Работа Ракки", 1460],
  ["Разлука — Тьма в сердце — То, что ничем не заменишь", 1448],
  ["Орешки-колокольчики — Проводы года — Примирение", 1459],
  ["Мир Рэки — Молитва — Последняя глава", 1532],
];

const video = document.querySelector("#video");
const playerFrame = document.querySelector("#player");
const controls = document.querySelector("#media-controls");
const playToggle = document.querySelector("#play-toggle");
const jumpBack = document.querySelector("#jump-back");
const jumpForward = document.querySelector("#jump-forward");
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
const masthead = document.querySelector(".masthead");
const playlist = document.querySelector(".playlist");
const mediaBase = new URL(document.documentElement.dataset.mediaBase, document.baseURI);
const captionBase = new URL(document.documentElement.dataset.captionBase || mediaBase, document.baseURI);
const storageKey = "haibane-progress-v1";

let saved = { episode: 0, times: {}, watched: {} };
try {
  const local = JSON.parse(localStorage.getItem(storageKey));
  if (local?.times && local?.watched) saved = local;
} catch {
  // Playback is still available when local storage is unavailable.
}
let active = -1;
let lastSavedAt = 0;
let captionsEnabled = true;
let started = false;
let controlsTimer;
let controlPointer = null;
let videoPointer = "";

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
  jumpBack.disabled = jumpForward.disabled = seek.disabled;
  const played = duration ? video.currentTime / duration : 0;
  const end = video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
  const buffered = duration ? Math.min(1, Math.max(played, end / duration)) : 0;
  seek.value = Math.round(played * 1000);
  seek.style.setProperty("--played", `${played * 100}%`);
  seek.style.setProperty("--buffered", `${buffered * 100}%`);
  seek.setAttribute("aria-valuetext", `${timeLabel(video.currentTime)} из ${timeLabel(duration)}`);
  controlTime.textContent = `${timeLabel(video.currentTime)} / ${timeLabel(duration || episodes[active]?.[1])}`;
}

function labelButton(button, label) {
  button.setAttribute("aria-label", label);
  button.title = label;
}

function updatePlaying() {
  playToggle.classList.toggle("is-playing", !video.paused);
  playerFrame.classList.toggle("is-playing", !video.paused);
  labelButton(playToggle, video.paused ? "Воспроизвести" : "Пауза");
  revealControls();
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
  revealControls();
}

function hideControls() {
  if (video.paused || !settings.hidden || controlPointer !== null || controls.querySelector(":focus-visible")) return;
  if (controls.contains(document.activeElement)) video.focus({ preventScroll: true });
  playerFrame.classList.add("controls-hidden");
}

function scheduleControlHide() {
  clearTimeout(controlsTimer);
  if (playerFrame.classList.contains("is-fullscreen") && !video.paused && settings.hidden) {
    controlsTimer = setTimeout(hideControls, 2600);
  }
}

function revealControls() {
  playerFrame.classList.remove("controls-hidden");
  scheduleControlHide();
}

function syncFullscreen() {
  const fullscreen = document.fullscreenElement === playerFrame || playerFrame.classList.contains("is-expanded");
  playerFrame.classList.toggle("is-fullscreen", fullscreen);
  labelButton(fullscreenToggle, fullscreen ? "Выйти из полноэкранного режима" : "На весь экран");
  controlPointer = null;
  revealControls();
}

function setExpanded(expanded) {
  playerFrame.classList.toggle("is-expanded", expanded);
  document.body.classList.toggle("player-expanded", expanded);
  masthead.inert = expanded;
  playlist.inert = expanded;
  syncFullscreen();
  fullscreenToggle.focus({ preventScroll: true });
}

async function toggleFullscreen() {
  if (document.fullscreenElement === playerFrame) {
    await document.exitFullscreen().catch(() => {});
    return;
  }
  if (playerFrame.classList.contains("is-expanded")) {
    setExpanded(false);
    return;
  }
  if (playerFrame.requestFullscreen && document.fullscreenEnabled) {
    try {
      await playerFrame.requestFullscreen();
      return;
    } catch {
      if (document.fullscreenElement === playerFrame) return;
    }
  }
  // Keep the custom toolbar available on browsers that only fullscreen the video element.
  setExpanded(true);
}

function setEpisode(index, updateAddress = false) {
  if (!episodes[index]) return;
  if (started && index !== active) stopPlayback();

  active = index;
  saved.episode = index;
  store();
  const [title, duration] = episodes[index];
  episodeTitle.textContent = title;
  episodeNumber.textContent = `Серия ${index + 1} из ${episodes.length} · ${Math.round(duration / 60)} мин`;
  episodeButtons.forEach((button, number) => {
    button.setAttribute("aria-current", number === index ? "true" : "false");
  });
  const row = episodeButtons[index].getBoundingClientRect();
  const bounds = list.getBoundingClientRect();
  list.scrollTop += Math.min(0, row.top - bounds.top) + Math.max(0, row.bottom - bounds.bottom);
  next.disabled = index === episodes.length - 1;
  startLabel.textContent = saved.times[index] > 4 ? "Продолжить" : "Смотреть";
  start.hidden = started;
  showError("");
  updateTimeline();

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

function episodeFile(index) {
  return `ep${String(index + 1).padStart(2, "0")}`;
}

function beginPlayback() {
  if (!episodes[active]) return;
  if (started) {
    requestPlay();
    return;
  }
  started = true;
  start.hidden = true;
  showError("");

  const key = episodeFile(active);
  const track = document.createElement("track");
  track.kind = "subtitles";
  track.label = "Русские · Reanimedia";
  track.srclang = "ru";
  track.src = new URL(`${key}.vtt`, captionBase).href;
  track.default = captionsEnabled;
  track.addEventListener("error", () => {
    if (track.isConnected) showError("Русские субтитры не загрузились.");
  });
  video.append(track);
  track.track.mode = captionsEnabled ? "showing" : "disabled";
  video.src = new URL(`${key}.mp4`, mediaBase).href;
  requestPlay();
}

function episodeAtAddress() {
  const number = Number(new URL(location.href).searchParams.get("episode"));
  return Number.isInteger(number) && number >= 1 && number <= episodes.length ? number - 1 : saved.episode;
}

const episodeButtons = episodes.map(([title, seconds], index) => {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "episode-button";
  button.title = title;
  button.setAttribute("aria-label", `Серия ${index + 1}. ${title}. ${Math.round(seconds / 60)} минут`);
  const image = new Image(224, 126);
  image.className = "episode-image";
  image.src = `assets/episodes/${episodeFile(index)}.webp`;
  image.alt = "";
  image.loading = "lazy";
  const copy = document.createElement("span");
  copy.className = "episode-copy";
  const kicker = document.createElement("span");
  kicker.className = "episode-kicker";
  const number = document.createElement("span");
  number.className = "episode-index";
  number.textContent = String(index + 1).padStart(2, "0");
  kicker.append("Серия ", number);
  const name = document.createElement("span");
  name.className = "list-title";
  name.textContent = title.split(" — ")[0];
  const duration = document.createElement("span");
  duration.className = "episode-duration";
  duration.textContent = timeLabel(seconds);
  copy.append(kicker, name);
  button.append(image, copy, duration);
  button.classList.toggle("is-watched", Boolean(saved.watched[index]));
  button.addEventListener("click", () => {
    setEpisode(index, true);
    beginPlayback();
  });
  item.append(button);
  list.append(item);
  return button;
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
  episodeButtons[active].classList.add("is-watched");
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

function jumpBy(seconds) {
  if (!Number.isFinite(video.duration)) return;
  video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + seconds));
  updateTimeline();
}

start.addEventListener("click", () => {
  beginPlayback();
  playToggle.focus({ preventScroll: true });
});
video.addEventListener("pointerdown", event => { videoPointer = event.pointerType; });
video.addEventListener("click", event => {
  const touch = (event.pointerType || videoPointer) === "touch";
  videoPointer = "";
  if (touch && playerFrame.classList.contains("is-fullscreen") && !video.paused) {
    if (playerFrame.classList.contains("controls-hidden")) revealControls();
    else hideControls();
    return;
  }
  togglePlay();
});
playToggle.addEventListener("click", togglePlay);
jumpBack.addEventListener("click", () => jumpBy(-15));
jumpForward.addEventListener("click", () => jumpBy(15));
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
fullscreenToggle.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", syncFullscreen);
playerFrame.addEventListener("pointermove", event => {
  if (event.pointerType === "mouse" && playerFrame.classList.contains("is-fullscreen")) revealControls();
});
controls.addEventListener("pointerdown", event => {
  controlPointer = event.pointerId;
  revealControls();
});
for (const type of ["pointerup", "pointercancel"]) {
  window.addEventListener(type, event => {
    if (controlPointer !== event.pointerId) return;
    controlPointer = null;
    scheduleControlHide();
  });
}
controls.addEventListener("focusin", revealControls);
controls.addEventListener("focusout", scheduleControlHide);
playerFrame.addEventListener("keydown", event => {
  revealControls();
  if (event.key === "Escape") {
    if (!settings.hidden) showSettings(false);
    else if (playerFrame.classList.contains("is-expanded")) setExpanded(false);
  }
  if (event.target.closest("input, select, button")) return;
  if (event.key === " " || event.key.toLowerCase() === "k") {
    event.preventDefault();
    togglePlay();
  } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && Number.isFinite(video.duration)) {
    event.preventDefault();
    jumpBy(event.key === "ArrowLeft" ? -5 : 5);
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
