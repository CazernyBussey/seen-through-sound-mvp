const SUPABASE_URL="https://wrczpnhesorptjzwdizd.supabase.co",SUPABASE_ANON_KEY="sb_publishable_cm8re92ds8XLhspfdNSwuw_X74b7kDm",MAX_SECONDS=90;
const supabaseClient=window.supabase?.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
let mediaRecorder,chunks=[],audioBlob,timerInterval,elapsedSeconds=0,stream;
const recordButton=document.getElementById("recordButton"),resetButton=document.getElementById("resetButton"),submitButton=document.getElementById("submitButton"),statusText=document.getElementById("statusText"),timerText=document.getElementById("timerText"),previewWrap=document.getElementById("previewWrap"),previewAudio=document.getElementById("previewAudio"),form=document.getElementById("submissionForm");
const setStatus=m=>statusText.textContent=m;
function setRecordingState(active){recordButton.textContent=active?"Stop Recording":"Start Recording";recordButton.setAttribute("aria-pressed",String(active));recordButton.setAttribute("aria-label",active?"Stop recording":"Start recording");recordButton.classList.toggle("is-recording",active);}
function updateTimer(){elapsedSeconds++;timerText.textContent=`${elapsedSeconds} ${elapsedSeconds===1?"second":"seconds"}`;if(elapsedSeconds>=MAX_SECONDS)stopRecording();}
function preferredMimeType(){return["audio/mp4","audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus","audio/ogg"].find(t=>window.MediaRecorder?.isTypeSupported?.(t))||"";}

let pending = null;
let submitting = false;
let changingRecorder = false;
let previewURL = null;

function releaseMicrophone() {
  clearInterval(timerInterval);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  mediaRecorder = null;
  chunks = [];
}

function clearPreview() {
  previewAudio.pause();
  previewAudio.removeAttribute("src");
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = null;
  previewWrap.classList.add("hidden");
  audioBlob = pending = null;
}

function updateControls() {
  recordButton.disabled = submitting || changingRecorder;
  resetButton.disabled = submitButton.disabled =
    recordButton.disabled || !!mediaRecorder || !audioBlob;
  form.setAttribute("aria-busy", String(submitting));
}

function resetRecording() {
  if (submitting || changingRecorder || mediaRecorder) return;
  clearPreview();
  elapsedSeconds = 0;
  timerText.textContent = "0 seconds";
  setRecordingState(false);
  updateControls();
  setStatus("Ready to record.");
}

function failRecording(error) {
  releaseMicrophone();
  changingRecorder = false;
  setRecordingState(false);
  updateControls();
  const reason = error?.name === "NotAllowedError"
    ? "Microphone access was denied. Allow microphone access and try again."
    : "Recording failed. Check your microphone and try again.";
  setStatus(reason + (audioBlob ? " Your previous preview is still available." : ""));
  recordButton.focus();
}

async function startRecording() {
  if (submitting || changingRecorder || mediaRecorder) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    setStatus("This browser does not support audio recording. Please try another browser.");
    return;
  }
  changingRecorder = true;
  updateControls();
  previewAudio.pause();
  setStatus("Waiting for microphone access.");
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    const type = preferredMimeType();
    const recorder = type ? new MediaRecorder(stream, {mimeType: type}) : new MediaRecorder(stream);
    mediaRecorder = recorder;
    chunks = [];
    recorder.addEventListener("dataavailable", e => {
      if (recorder === mediaRecorder && e.data?.size) chunks.push(e.data);
    });
    recorder.addEventListener("error", e => {
      if (recorder === mediaRecorder) failRecording(e.error);
    });
    recorder.addEventListener("stop", () => {
      if (recorder !== mediaRecorder) return;
      const blob = new Blob(chunks, {type: recorder.mimeType || "audio/webm"});
      if (!blob.size) return failRecording();
      releaseMicrophone();
      clearPreview();
      audioBlob = blob;
      previewURL = URL.createObjectURL(blob);
      previewAudio.src = previewURL;
      previewWrap.classList.remove("hidden");
      changingRecorder = false;
      setRecordingState(false);
      updateControls();
      setStatus("Recording stopped. Your preview is ready. You can listen, reset, or submit it.");
      recordButton.focus();
    }, {once:true});
    recorder.start(1000);
    changingRecorder = false;
    elapsedSeconds = 0;
    timerText.textContent = "0 seconds";
    setRecordingState(true);
    updateControls();
    recordButton.focus();
    setStatus("Recording started. Press the same Stop Recording button when finished.");
    timerInterval = setInterval(updateTimer, 1000);
  } catch (error) { failRecording(error); }
}

function stopRecording() {
  if (changingRecorder || mediaRecorder?.state !== "recording") return;
  clearInterval(timerInterval);
  changingRecorder = true;
  updateControls();
  try { mediaRecorder.stop(); } catch (error) { failRecording(error); }
}

function toggleRecording() {
  if (mediaRecorder) stopRecording();
  else startRecording();
}

// One object key and one database ID for the lifetime of this preview.
// An interrupted response can mean the server already accepted the write.
function newAttempt(blob) {
  const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("webm") ? "webm" : "ogg";
  return {
    path: "pending/" + crypto.randomUUID() + "." + ext,
    id: crypto.randomUUID(),
    slug: crypto.randomUUID().slice(0,12),
    uploaded: false, triedUpload: false, triedInsert: false
  };
}

async function submitRecording(e) {
  e.preventDefault();
  if (submitting || changingRecorder || mediaRecorder) return;
  if (!audioBlob) return setStatus("Please record a message before submitting.");
  if (!form.reportValidity()) return;
  if (!supabaseClient) return setStatus("The submission service is unavailable. Keep this page open and try again.");
  submitting = true;
  updateControls();
  const fields = Array.from(form.querySelectorAll("input"));
  const values = {
    speaker_name: document.getElementById("speakerName").value.trim() || null,
    speaker_email: document.getElementById("speakerEmail").value.trim() || null,
    anonymous: document.getElementById("anonymous").checked,
    title: document.getElementById("messageTitle").value.trim() || "Encouragement Message"
  };
  fields.forEach(field => field.disabled = true);
  let saved = false;
  try {
    pending ??= newAttempt(audioBlob);
    const bucket = supabaseClient.storage.from("encouragement-audio");
    if (!pending.uploaded) {
      setStatus("Uploading your message for review.");
      const retry = pending.triedUpload;
      pending.triedUpload = true;
      const {error} = await bucket.upload(pending.path, audioBlob, {
        contentType: audioBlob.type, upsert: false
      });
      const duplicate = error && (["Duplicate","ResourceAlreadyExists","KeyAlreadyExists"].includes(error.error || error.code)
        || /already exists/i.test(error.message || ""));
      if (error && !(retry && duplicate)) throw error;
      pending.uploaded = true;
    }
    setStatus("Saving your submission for review.");
    const {data} = bucket.getPublicUrl(pending.path);
    const retry = pending.triedInsert;
    pending.triedInsert = true;
    const {error} = await supabaseClient.from("submissions").insert({
      ...values, id: pending.id, original_audio_url: data.publicUrl,
      status: "pending", share_slug: pending.slug
    });
    // Only the same primary key confirms an earlier insert, never a slug conflict.
    if (error && !(retry && error.code === "23505" && /\bsubmissions_pkey\b/.test(error.message))) throw error;
    saved = true;
  } catch {
    const reason = pending?.uploaded ? "Your audio uploaded, but we couldn't confirm the submission." : "We couldn't confirm the upload.";
    setStatus(reason + " Your recording is still here. Keep this page open and select Submit again.");
  } finally {
    fields.forEach(field => field.disabled = false);
    submitting = false;
    updateControls();
  }
  if (saved) {
    form.reset();
    resetRecording();
    setStatus("Submission received. Thank you for sharing encouragement.");
    recordButton.focus();
  } else submitButton.focus();
}

recordButton.addEventListener("click",toggleRecording);
resetButton.addEventListener("click",resetRecording);
form.addEventListener("submit",submitRecording);
