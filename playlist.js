const SUPABASE_URL = "https://wrczpnhesorptjzwdizd.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_cm8re92ds8XLhspfdNSwuw_X74b7kDm";
const supabaseClient = window.supabase?.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const audioPlayer = document.getElementById("audioPlayer");
const playButton = document.getElementById("playButton");
const previousButton = document.getElementById("previousButton");
const nextButton = document.getElementById("nextButton");
const audioSearch = document.getElementById("audioSearch");
const audioLibrary = document.getElementById("audioLibrary");
const currentTitle = document.getElementById("currentTitle");
const currentSpeaker = document.getElementById("currentSpeaker");
const playerStatus = document.getElementById("playerStatus");
const playbackStatus = document.getElementById("playbackStatus");
const resultCount = document.getElementById("resultCount");

let messages = [];
let currentIndex = -1;
let playRequest = 0;
let starting = false;
const libraryButtons = new Map();

function messageTitle(item) {
  return item.title || "Encouragement Message";
}

function publicName(item) {
  return item.anonymous || !item.speaker_name ? "Anonymous" : item.speaker_name;
}

function updatePlayButton(playing) {
  const title = messages[currentIndex] ? messageTitle(messages[currentIndex]) : "selected message";
  const verb = playing ? "Pause" : "Play";
  playButton.textContent = verb;
  playButton.setAttribute("aria-label", `${verb} ${title}`);
}

function selectMessage(index, announce = true) {
  const item = messages[index];
  if (!item || index === currentIndex) return;
  playRequest++;
  starting = false;
  libraryButtons.get(currentIndex)?.setAttribute("aria-pressed", "false");
  currentIndex = index;
  libraryButtons.get(index)?.setAttribute("aria-pressed", "true");
  currentTitle.textContent = messageTitle(item);
  currentSpeaker.textContent = `Shared by ${publicName(item)}`;
  audioPlayer.src = item.processed_audio_url || item.original_audio_url;
  audioPlayer.load();
  updatePlayButton(false);
  playbackStatus.textContent = announce ? `Selected: ${messageTitle(item)}` : "Ready to play.";
}

function playbackFailed(error, request) {
  if (request !== playRequest) return;
  starting = false;
  updatePlayButton(false);
  playbackStatus.textContent = error?.name === "NotAllowedError"
    ? "Playback needs another tap. Select Play to start this message."
    : "This message could not be played. Try Play again or choose Skip.";
}

// Request mixable media rather than exclusive playback on supporting browsers.
// VoiceOver ducking is still controlled by the operating system.
function prepareAccessibleAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = "ambient";
  } catch { /* Audio Session API is optional. */ }
  try { audioPlayer.volume = 0.65; } catch { /* Some mobile browsers control volume at system level. */ }
}

function startPlayback() {
  if (currentIndex < 0 || starting) return;
  prepareAccessibleAudio();
  const request = ++playRequest;
  starting = true;
  updatePlayButton(true);
  audioPlayer.play().then(() => {
    if (request === playRequest) starting = false;
  }).catch(error => playbackFailed(error, request));
}

function togglePlay() {
  if (starting || !audioPlayer.paused) {
    playRequest++;
    starting = false;
    audioPlayer.pause();
    updatePlayButton(false);
    playbackStatus.textContent = `Paused: ${currentTitle.textContent}`;
  } else {
    startPlayback();
  }
}

function move(step) {
  if (messages.length < 2) return;
  const index = (currentIndex + step + messages.length) % messages.length;
  selectMessage(index, false);
  startPlayback();
}

function renderLibrary() {
  const query = audioSearch.value.trim().toLowerCase();
  const fragment = document.createDocumentFragment();
  libraryButtons.clear();
  messages.forEach((item, index) => {
    if (![item.title, publicName(item)].some(value => (value || "").toLowerCase().includes(query))) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "library-item";
    button.setAttribute("aria-pressed", String(index === currentIndex));
    const title = document.createElement("strong");
    title.textContent = messageTitle(item);
    const speaker = document.createElement("span");
    speaker.textContent = `Shared by ${publicName(item)}`;
    button.append(title, speaker);
    button.addEventListener("click", () => {
      selectMessage(index, false);
      startPlayback();
    });
    libraryButtons.set(index, button);
    fragment.append(button);
  });
  audioLibrary.replaceChildren(fragment);
  const count = libraryButtons.size;
  resultCount.textContent = `${count} ${count === 1 ? "message" : "messages"} found.`;
}

async function loadPlaylist() {
  if (!supabaseClient) {
    playerStatus.textContent = "Playlist is not available right now.";
    return;
  }
  const { data, error } = await supabaseClient.from("submissions")
    .select("id,title,speaker_name,anonymous,original_audio_url,processed_audio_url,published_at")
    .eq("status", "published").order("published_at", { ascending: false });
  if (error) {
    console.error(error);
    playerStatus.textContent = "Playlist is not available right now.";
    return;
  }
  messages = (data || []).filter(item => item.processed_audio_url || item.original_audio_url);
  renderLibrary();
  if (!messages.length) {
    playerStatus.textContent = "There are no published messages available to play.";
    return;
  }
  playerStatus.textContent = `${messages.length} published messages available.`;
  selectMessage(0, false);
  playButton.disabled = false;
  previousButton.disabled = nextButton.disabled = messages.length < 2;
}

playButton.addEventListener("click", togglePlay);
previousButton.addEventListener("click", () => move(-1));
nextButton.addEventListener("click", () => move(1));
audioSearch.addEventListener("input", renderLibrary);
audioPlayer.addEventListener("playing", () => {
  if (audioPlayer.paused) return;
  starting = false;
  updatePlayButton(true);
  playbackStatus.textContent = `Playing: ${currentTitle.textContent}`;
});
audioPlayer.addEventListener("pause", () => {
  if (starting || !audioPlayer.paused || audioPlayer.ended) return;
  updatePlayButton(false);
  playbackStatus.textContent = `Paused: ${currentTitle.textContent}`;
});
audioPlayer.addEventListener("ended", () => {
  updatePlayButton(false);
  playbackStatus.textContent = `Message complete: ${currentTitle.textContent}`;
});
audioPlayer.addEventListener("error", () => {
  if (audioPlayer.error) playbackFailed(audioPlayer.error, playRequest);
});
loadPlaylist();
