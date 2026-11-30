/* GLOSS Sentence Lab — proof-of-concept temporal phrase matching.
   NOT general ASL/Khmer sign-language understanding.
   Trains on user-labeled sequences of landmarks, without saving camera video. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const KEY = "gloss_sentence_lab_v1";
  const FACE_KEYS = ["browInnerUp", "browOuterUpLeft", "browOuterUpRight", "jawOpen", "mouthPucker", "mouthSmileLeft", "mouthSmileRight", "eyeBlinkLeft", "eyeBlinkRight"];
  const HAND_KEYS = [0, 1, 2, 4, 5, 8, 9, 12, 13, 16, 17, 20];
  const POSE_KEYS = [11, 12, 13, 14, 15, 16];
  const SIZE = 2 * (1 + HAND_KEYS.length * 2) + POSE_KEYS.length * 2 + FACE_KEYS.length;
  const FRAMES = 24;
  const MAX_PHRASES = 20, MAX_SAMPLES = 10, MAX_RAW_FRAMES = 40;
  const SESSION_MS = 3400, SAMPLE_INTERVAL = 105, UNKNOWN_DISTANCE = 0.32;
  // Live listening deliberately requires tighter similarity than the manual test.
  // Heuristic thresholds, not calibrated translation probabilities.
  // Response speed only changes the amount of observed signing and matching cadence.
  // It never loosens the similarity threshold or removes the two-match safeguard.
  const SPEED_KEY = "gloss_recognition_speed_v1";
  const SPEED_PROFILES = [
    {name:"Fast", windowMs:2400, minMs:1750, minFrames:13, checkMs:450,
      hint:"Fast checks sooner (about 2 seconds before verification). Shorter samples may be less reliable."},
    {name:"Balanced", windowMs:3400, minMs:2600, minFrames:19, checkMs:900,
      hint:"Balanced uses the original timing. Recommended for most trained phrases."},
    {name:"Careful", windowMs:4200, minMs:3350, minFrames:24, checkMs:1050,
      hint:"Careful observes longer before verifying a match. This may reduce some mistakes, but is slower."}
  ];
  let speedIndex = 1;
  try {
    const storedSpeed = localStorage.getItem(SPEED_KEY);
    if (storedSpeed !== null) {
      const savedSpeed = Number(storedSpeed);
      if (Number.isInteger(savedSpeed) && savedSpeed >= 0 && savedSpeed < SPEED_PROFILES.length) speedIndex = savedSpeed;
    }
  } catch (_) {}
  const speedProfile = () => SPEED_PROFILES[speedIndex];
  function renderSpeed() {
    const slider = $("labSpeed"), mode = $("labSpeedMode"), hint = $("labSpeedHint");
    if (slider) slider.value = String(speedIndex);
    if (mode) mode.textContent = speedProfile().name;
    if (hint) hint.textContent = speedProfile().hint + " Cooldown remains 1 second.";
  }
  const AUTO_CONFIRMATIONS = 2;
  const AUTO_MAX_DISTANCE = 0.21;
  const AUTO_COOLDOWN_MS = 1000;
  const AUTO_HANDS_DOWN_MS = 600;
  const examples = [];
  let sharedExamples = [];
  let sharedEnabled = true; // Public, pre-reviewed library is available by default, never auto-uploads.
  let sharedStatus = "Loading the public library…";
  const SHARED_FILE = "shared-signing-library.json";
  let enabled = true; // Sentence Lab is the only recognition mode.
  let capture = null;
  let lastTrackingLabel = "";
  function trackingFeedback(hands, faceDetected, bodyDetected) {
    const panel = $("trainingTrackingPanel");
    const indicator = $("labTrackingState");
    if (!panel || !indicator) return;
    const cameraOn = Boolean(window.GlossCameraActive?.());
    const count = Array.isArray(hands) ? hands.length : 0;
    const state = !cameraOn ? "off" : count === 0 ? "searching" : "tracking";
    const label = !cameraOn
      ? "Camera off · Start camera to track hands"
      : count === 0
      ? "Camera on · No hands in frame yet"
      : count + " hand" + (count === 1 ? "" : "s") + " tracked" +
        (faceDetected ? " · Face tracked" : "") +
        (bodyDetected ? " · Body tracked" : "") +
        (capture ? " · Recording" : "");
    panel.dataset.state = state;
    if (label !== lastTrackingLabel) {
      indicator.textContent = label;
      lastTrackingLabel = label;
    }
  }
  function captureVisual(progress, remaining, recording) {
    const panel = $("trainingCapturePanel");
    if (panel) panel.dataset.recording = String(recording);
    const meter = $("labCaptureProgress");
    if (meter) meter.style.width = (Math.min(1,Math.max(0,progress))*100).toFixed(1)+"%";
    const overlay = $("trainingRecordOverlay");
    if (overlay) overlay.hidden = !recording;
    const timer = $("trainingOverlaySeconds");
    if (timer) timer.textContent = (Math.max(0,remaining)/1000).toFixed(1)+"s";
  }
  let pending = null;
  let lastSampleAt = -Infinity;
  let autoSpeak = false;                // Must be explicitly enabled by the user.
  let autoFrames = [];
  let autoCandidate = null;
  let autoVotes = 0;
  let autoArmed = true;
  let autoLastCheck = -Infinity;
  let autoLastSpoken = -Infinity;
  let autoHandsMissingSince = 0;
  let autoSawHandsDown = false;
  let livePhase = 'off';
  let autoLastStatus = "";
  let autoPauseUntil = 0;
  const byId = id => examples.find(x => x.id === id);
  const number = x => typeof x === "number" && Number.isFinite(x);
  const bound = (x, min, max) => Math.max(min, Math.min(max, x));
  const safe = text => String(text || "").trim().slice(0, 120);

  function announce(text, bad = false) {
    const el = $("labStatus");
    if (el) { el.textContent = text; el.classList.toggle("error", bad); }
  }
  function sanitize(data) {
    if (!data || typeof data !== "object" || typeof data.label !== "string" || !Array.isArray(data.samples)) return null;
    const label = safe(data.label), id = String(data.id || "").slice(0, 50);
    if (!label || !id) return null;
    const samples = data.samples.slice(0, MAX_SAMPLES).filter(sample =>
      Array.isArray(sample) && sample.length === FRAMES &&
      sample.every(row => Array.isArray(row) && row.length === SIZE &&
        row.every(x => number(x) && Math.abs(x) <= 5)));
    return { id, label, samples };
  }
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (Array.isArray(data)) for (const item of data.slice(0, MAX_PHRASES)) {
        const valid = sanitize(item);
        if (valid && !examples.some(x => x.id === valid.id)) examples.push(valid);
      }
    } catch (_) {}
  }
  // The published JSON file is read-only. Private local samples are never sent to GitHub.
  function recognizedClasses() {
    const combined = sharedEnabled ? [...examples, ...sharedExamples] : [...examples];
    const groups = new Map();
    for (const item of combined) {
      if (item.samples.length < 3) continue;
      const key = item.label.toLocaleLowerCase("en").trim();
      if (!groups.has(key)) groups.set(key, {label:item.label, samples:[]});
      groups.get(key).samples.push(...item.samples);
    }
    return [...groups.values()];
  }
  function renderShared() {
    const count = sharedExamples.filter(x=>x.samples.length>=3).length;
    const toggle = $("sharedLibraryToggle");
    if (toggle) {
      toggle.disabled = count === 0;
      if (count===0) sharedEnabled=false;
      else if (count>0 && !toggle.dataset.userSelected) sharedEnabled=true;
      toggle.checked = sharedEnabled;
    }
    const state = $("sharedLibraryState");
    if (state) state.textContent = sharedStatus;
    const list = $("sharedLibraryList");
    if (list) {
      list.replaceChildren();
      for (const item of sharedExamples) {
        if(item.samples.length<3) continue;
        const row=document.createElement("div");
        row.className="shared-library-phrase";
        const name=document.createElement("strong");name.textContent=item.label;
        const countEl=document.createElement("small");countEl.textContent=item.samples.length+" shared training examples";
        row.append(name,countEl);list.append(row);
      }
    }
  }
  async function loadSharedLibrary() {
    try {
      const response = await fetch(SHARED_FILE, {cache:"no-store"});
      if (!response.ok) throw new Error("Public library unavailable (HTTP "+response.status+")");
      const text=await response.text();
      if(text.length>6_000_000) throw new Error("Public library is too large.");
      const data=JSON.parse(text);
      if(data?.format!=="gloss-sentence-lab-v1" || data.featureSize!==SIZE ||
         data.frames!==FRAMES || !Array.isArray(data.phrases) || data.phrases.length>MAX_PHRASES)
         throw new Error("Incompatible public library format.");
      const imported=data.phrases.map(sanitize);
      if(imported.some(x=>!x) || new Set(imported.map(x=>x.id)).size!==imported.length)
         throw new Error("Public library contains invalid or duplicate entries.");
      sharedExamples=imported.filter(x=>x.samples.length>=3);
      sharedStatus=sharedExamples.length
       ? sharedExamples.length+" public phrase(s) available. These are unverified example matches, not an ASL translator."
       : "No public phrase examples published yet. The owner can publish approved exported examples.";
    } catch (err) {
      sharedExamples=[];
      sharedStatus="Could not load the public library: "+err.message;
    }
    renderShared(); redraw();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(examples)); return true; }
    catch (_) { announce("Storage full or blocked. Export your examples before closing this tab.", true); return false; }
  }

  const PHASE_LABELS = {
    off:"AUTO-SPEAK OFF", setup:"TRAINING REQUIRED", camera:"CAMERA OFF",
    ready:"READY TO SIGN", listening:"LISTENING", verifying:"VERIFYING",
    speaking:"SPEAKING", cooldown:"COOLDOWN", training:"RECORDING"
  };
  function autoStatus(text, phase = livePhase, remaining = null, progress = 0) {
    livePhase = phase;
    const panel = $("liveStatusPanel");
    if (panel) panel.dataset.phase = phase;
    const badge = $("liveCameraBadge");
    if (badge) badge.dataset.phase = phase;
    const title = PHASE_LABELS[phase] || PHASE_LABELS.off;
    const phaseEl = $("labAutoPhase"), cameraEl = $("liveCameraBadgeText");
    if (phaseEl) phaseEl.textContent = title;
    if (cameraEl) cameraEl.textContent = title;
    const element = $("labAutoState");
    if (element && element.textContent !== text) element.textContent = text;
    const countdown = $("labAutoCountdown");
    if (countdown) countdown.textContent = remaining === null ? "—" : (remaining/1000).toFixed(1) + "s";
    const bar = $("labAutoProgress");
    if (bar) bar.style.width = (Math.max(0,Math.min(1,progress))*100).toFixed(1) + "%";
  }
  function resetLive({canRearm = true} = {}) {
    autoFrames = [];
    autoCandidate = null;
    autoVotes = 0;
    autoLastCheck = -Infinity;
    autoHandsMissingSince = 0;
    autoSawHandsDown = false;
    if (canRearm) autoArmed = true;
  }
  function updateLiveControls() {
    const ready = recognizedClasses().length;
    const checkbox = $("labAutoSpeak");
    checkbox.disabled = ready < 1;
    if (checkbox.disabled) autoSpeak = false;
    checkbox.checked = autoSpeak;
    if (!ready) autoStatus("Record at least 3 examples of a phrase in Sentence Lab below.", "setup");
    else if (!autoSpeak) autoStatus("Live listening is off. Enable Auto-Speak to start watching trained signing sequences.", "off");
    else if (!window.GlossCameraActive?.()) autoStatus("Start the camera to begin live recognition.", "camera");
  }
  function showResult(text, accepted = false) {
    $("labResult").textContent = text;
    $("labConfirm").disabled = !pending || accepted;
    $("labReject").disabled = !pending || accepted;
  }
  function redraw() {
    const list = $("labList");
    if (!list) return;
    list.replaceChildren();
    $("labCount").textContent = examples.length + " saved phrase" + (examples.length === 1 ? "" : "s");
    if (!examples.length) {
      const p = document.createElement("p");
      p.className = "lab-empty";
      p.textContent = "No phrases yet. Add a sentence, then capture at least three demonstrations of its actual signs.";
      list.append(p);
    }
    for (const item of examples) {
      const row = document.createElement("div"); row.className = "lab-row";
      const info = document.createElement("div"); info.className = "lab-row-info";
      const title = document.createElement("strong"); title.textContent = item.label;
      const count = document.createElement("small");
      count.textContent = item.samples.length + " / " + MAX_SAMPLES + " examples" + (item.samples.length < 3 ? " · Needs at least 3" : " · Ready for testing");
      info.append(title, count);
      const buttons = document.createElement("div"); buttons.className = "lab-row-actions";
      const record = document.createElement("button"); record.type = "button"; record.className = "lab-small-button";
      record.textContent = "Record example"; record.disabled = !!capture;
      record.addEventListener("click", () => start("train", item.id));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "lab-small-button lab-danger";
      remove.textContent = "Delete"; remove.disabled = !!capture;
      remove.addEventListener("click", () => {
        if (!window.confirm("Delete this phrase and all its training examples?")) return;
        const index = examples.findIndex(x => x.id === item.id);
        if (index >= 0) examples.splice(index, 1);
        save(); redraw(); announce("Deleted phrase and its examples.");
      });
      buttons.append(record, remove); row.append(info, buttons); list.append(row);
    }
    $("labTest").disabled = !enabled || !!capture || recognizedClasses().length===0;
    $("labStop").disabled = !capture;
    updateLiveControls();
  }
  function coordinate(point, cx, cy, scale) {
    if (!point || !number(point.x) || !number(point.y)) return [0, 0];
    return [bound((point.x - cx) / scale, -4, 4), bound((point.y - cy) / scale, -4, 4)];
  }
  function featureFrame({hands = [], handedness = [], face, pose}) {
    const body = pose?.landmarks?.[0] || [];
    let cx = .5, cy = .5, scale = .32;
    if (body[11] && body[12] && number(body[11].x) && number(body[12].x)) {
      cx = (body[11].x + body[12].x) / 2;
      cy = (body[11].y + body[12].y) / 2;
      scale = bound(Math.hypot(body[11].x-body[12].x,body[11].y-body[12].y), .12, .55);
    }
    const slots = [null, null];
    for (let i = 0; i < Math.min(2, hands.length); i++) {
      const hand = hands[i];
      if (!Array.isArray(hand) || hand.length !== 21) continue;
      const category = handedness?.[i]?.[0]?.categoryName;
      let side = category === "Left" ? 0 : category === "Right" ? 1 : (hand[0].x < cx ? 0 : 1);
      if (slots[side]) side = 1 - side;
      slots[side] = hand;
    }
    const values = [];
    for (const hand of slots) {
      values.push(hand ? 1 : 0);
      for (const index of HAND_KEYS) values.push(...coordinate(hand?.[index], cx, cy, scale));
    }
    for (const index of POSE_KEYS) values.push(...coordinate(body[index], cx, cy, scale));
    const categories = face?.faceBlendshapes?.[0]?.categories || [];
    for (const key of FACE_KEYS) {
      const found = categories.find(x => x.categoryName === key)?.score;
      values.push(number(found) ? bound(found, 0, 1) : 0);
    }
    return slots.some(Boolean) && values.length === SIZE && values.every(number) ? values : null;
  }
  function resample(raw) {
    if (!raw || raw.length < 8) return null;
    const output = [];
    for (let i = 0; i < FRAMES; i++) {
      const pos = i * (raw.length - 1) / (FRAMES - 1);
      const a = Math.floor(pos), b = Math.min(raw.length - 1, a+1), alpha = pos-a;
      output.push(raw[a].map((x, j) => Number((x*(1-alpha) + raw[b][j]*alpha).toFixed(4))));
    }
    return output;
  }
  function frameDistance(a,b) {
    let sum = 0;
    for (let j=0; j<SIZE; j++) {
      const weight = j >= SIZE-FACE_KEYS.length ? .5 : 1;
      const d = (a[j]-b[j])*weight;
      sum += d*d;
    }
    return Math.sqrt(sum/SIZE);
  }
  function temporalDistance(a,b) {
    // Windowed dynamic time warping, with a modest penalty for time distortion.
    const n = a.length, m = b.length, band = 6;
    let previous = Array(m+1).fill(Infinity);
    previous[0] = 0;
    for (let i=1;i<=n;i++) {
      const next = Array(m+1).fill(Infinity);
      for (let j=Math.max(1,i-band);j<=Math.min(m,i+band);j++) {
        next[j] = frameDistance(a[i-1],b[j-1]) +
          Math.min(previous[j-1], previous[j]+.025, next[j-1]+.025);
      }
      previous = next;
    }
    return previous[m]/FRAMES;
  }
  function classify(sequence) {
    const ranks = recognizedClasses().map(item => ({
      label:item.label, id:item.id,
      distance:Math.min(...item.samples.map(sample => temporalDistance(sample, sequence)))
    })).sort((a,b) => a.distance-b.distance);
    const best = ranks[0], second = ranks[1];
    if (!best) return {reason:"No trained phrases yet."};
    const isClose = best.distance <= UNKNOWN_DISTANCE;
    const isDistinct = !second || (second.distance-best.distance >= .035 && second.distance > best.distance*1.12);
    if (!isClose || !isDistinct) return {
      reason:"Unknown or ambiguous sequence. Try again; improve training data.",
      nearest:best.label, distance:best.distance
    };
    return {label:best.label, distance:best.distance};
  }

  function autoClassify(sequence) {
    const result = classify(sequence);
    // At least one enrolled phrase; reject vague matches with strict distance.
    if (!result.label || result.distance > AUTO_MAX_DISTANCE) return null;
    return result;
  }
  function listenFrame(f, now) {
    if (!autoSpeak || capture) return;
    if (!f) {
      if (!autoHandsMissingSince) autoHandsMissingSince = now;
      autoFrames = [];
      autoCandidate = null;
      autoVotes = 0;
      if (!autoArmed && now - autoHandsMissingSince >= AUTO_HANDS_DOWN_MS) autoSawHandsDown = true;
      if (!autoArmed) {
        const remaining = Math.max(0,AUTO_COOLDOWN_MS - (now-autoLastSpoken));
        if (autoSawHandsDown && remaining === 0) {
          autoArmed = true; autoHandsMissingSince = 0;
          autoStatus("Ready for your next enrolled phrase.", "ready", null, 0);
        } else {
          autoStatus(autoSawHandsDown ? "Hands lowered. Waiting for cooldown." : "Lower both hands briefly to reset.", "cooldown", remaining, 1-remaining/AUTO_COOLDOWN_MS);
        }
      } else autoStatus("Ready. Raise your hands and begin a trained signing phrase.", "ready", null, 0);
      return;
    }
    autoHandsMissingSince = 0;
    if (!autoArmed) {
      const remaining = Math.max(0,AUTO_COOLDOWN_MS - (now-autoLastSpoken));
      if (autoSawHandsDown && remaining === 0) {
        autoArmed = true;
        autoStatus("Ready for your next enrolled phrase.", "ready", null, 0);
      } else {
        autoStatus(autoSawHandsDown ? "Cooldown complete soon; wait before signing again." : "Lower both hands briefly to reset after speaking.", "cooldown", remaining, 1-remaining/AUTO_COOLDOWN_MS);
        return;
      }
    }
    if (now < autoPauseUntil) {
      autoStatus("Ready. Begin your trained phrase.", "ready", null, 0);
      return;
    }
    autoFrames.push({time:now, values:f});
    const profile = speedProfile();
    while (autoFrames.length && now - autoFrames[0].time > profile.windowMs) autoFrames.shift();
    const observedMs = now-autoFrames[0].time;
    if (autoFrames.length < profile.minFrames || observedMs < profile.minMs) {
      autoStatus("Watching your trained signing sequence (" + profile.name.toLowerCase() + " mode)…",
        "listening", null, Math.min(1,observedMs/profile.minMs));
      return;
    }
    if (now - autoLastCheck < speedProfile().checkMs) return;
    autoLastCheck = now;
    const sequence = resample(autoFrames.map(x=>x.values));
    if (!sequence) return;
    const result = autoClassify(sequence);
    if (!result) {
      autoCandidate = null; autoVotes = 0;
      autoStatus("No close trained match yet. Try your enrolled phrase again.", "listening", null, 1);
      return;
    }
    if (autoCandidate === result.label) autoVotes++;
    else { autoCandidate = result.label; autoVotes = 1; }
    if (autoVotes < AUTO_CONFIRMATIONS) {
      autoStatus("Possible match: “" + result.label + "”. Verifying before speaking…", "verifying", null, autoVotes/AUTO_CONFIRMATIONS);
      return;
    }
    autoArmed = false; autoSawHandsDown = false;
    autoLastSpoken = now;
    autoFrames = []; autoCandidate = null; autoVotes = 0;
    pending = null;
    showResult("Auto-spoken trained example: “" + result.label +
      "” (sequence distance " + result.distance.toFixed(3) +
      "). Not verified sign-language translation.", true);
    window.GlossSetSentence?.(result.label);
    window.GlossSpeakText?.(result.label);
    autoStatus("Spoke: “" + result.label + "”. Lower your hands, then sign again after cooldown.", "speaking", AUTO_COOLDOWN_MS, 0);
    announce("Automatic match spoken. Use only for experimental trained phrases.");
  }
  function stopCapture(cancelled = false) {
    if (!capture) return;
    const job = capture;
    clearTimeout(job.timer);
    capture = null;
    captureVisual(0,0,false);
    $("labCaptureState").textContent = cancelled ? "Recording cancelled" : "Recording finished";
    autoPauseUntil = performance.now() + 1200;
    resetLive();
    autoStatus("Recording finished. Return your hands to the camera to continue listening.", autoSpeak ? "ready" : "off");
    if (cancelled) {
      announce("Recording canceled. No example saved.");
      redraw(); return;
    }
    const sequence = resample(job.frames.slice(0, MAX_RAW_FRAMES));
    if (!sequence) {
      announce("Not enough hand-tracking frames. Make sure your hands remain visible and try again.",true);
      redraw(); return;
    }
    if (job.type === "train") {
      const item = byId(job.id);
      if (!item) { redraw(); return; }
      item.samples.push(sequence);
      if (item.samples.length > MAX_SAMPLES) item.samples.shift();
      save();
      announce("Saved recording " + item.samples.length + " for: " + item.label + ". Try a different angle or speed for the next recording.");
      redraw(); return;
    }
    const result = classify(sequence);
    if (!result.label) {
      pending = null;
      showResult(result.reason + (result.nearest ? " Closest phrase: " + result.nearest + "." : ""), false);
      announce("No confident match; nothing was spoken. This is a limited example-matching system.");
    } else {
      pending = result;
      showResult("Possible match: “" + result.label + "” · Distance " + result.distance.toFixed(3) +
        ". This is a similarity estimate, not translation confidence. Confirm or reject below.");
      announce("Possible trained sentence found. Review before speaking.");
    }
    redraw();
  }
  function start(type, id = null) {
    if (!window.GlossCameraActive?.()) return announce("Start the camera before recording.", true);
    if (capture) return;
    const item = type === "train" ? byId(id) : null;
    if (type === "train" && !item) return;
    pending = null;
    showResult("No result yet.");
    // Suppress live listening while recording examples or doing a manual test.
    resetLive();
    capture = {type, id, frames:[], start:performance.now(), timer:setTimeout(() => stopCapture(), SESSION_MS)};
    captureVisual(0,SESSION_MS,true);
    $("labCaptureState").textContent = "Recording " + (item ? "“" + item.label + "”" : "test signing") + " · 0 tracking frames";
    lastSampleAt = -Infinity;
    $("labStop").disabled = false;
    autoStatus("Recording signing sequence for 3.4 seconds. Speak is paused during recording.", "training");
    announce("Recording " + (item ? "training example for “" + item.label + "”" : "test signing") +
      " for about 3.4 seconds. Sign naturally with your face and both hands visible.");
    redraw();
  }
  function cameraStopped() {
    if (capture) stopCapture(true);
    // Keep the user's explicit choice, but clear recognition state when camera stops.
    resetLive();
    captureVisual(0,0,false);
    trackingFeedback([], false, false);
    updateLiveControls();
  }
  function onFrame(data, timestamp) {
    trackingFeedback(data.hands, Boolean(data.face?.faceLandmarks?.length), Boolean(data.pose?.landmarks?.length));
    if (!enabled || timestamp-lastSampleAt < SAMPLE_INTERVAL) return;
    lastSampleAt = timestamp;
    const f = featureFrame(data);
    if (capture) {
      if (f) capture.frames.push(f);
      const elapsed = Math.max(0,timestamp-capture.start);
      const remaining = Math.max(0,SESSION_MS-elapsed);
      captureVisual(elapsed/SESSION_MS, remaining, true);
      $("labCaptureState").textContent = "Recording: " + capture.frames.length + " tracked frames · " +
        (remaining/1000).toFixed(1) + "s left" +
        (f ? " · Hands visible" : " · Show your hands");
    } else {
      listenFrame(f, timestamp);
    }
  }
  function download() {
    const blob = new Blob([JSON.stringify({
      format:"gloss-sentence-lab-v1", language:"user-labeled; unverified",
      createdAt:new Date().toISOString(), featureSize:SIZE, frames:FRAMES, phrases:examples
    })],{type:"application/json"});
    const url = URL.createObjectURL(blob), anchor=document.createElement("a");
    anchor.href=url; anchor.download="gloss-sentence-examples.json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),2000);
  }
  async function importData(file) {
    if (!file || file.size > 6_000_000) return announce("Import file too large (max 6 MB).",true);
    try {
      const data=JSON.parse(await file.text());
      if (data.format !== "gloss-sentence-lab-v1" || data.featureSize !== SIZE ||
          data.frames !== FRAMES || !Array.isArray(data.phrases) || data.phrases.length > MAX_PHRASES) {
        throw new Error("Incompatible GLOSS sentence dataset");
      }
      const incoming=data.phrases.map(sanitize);
      if (incoming.some(x=>!x) || new Set(incoming.map(x=>x.id)).size !== incoming.length) {
        throw new Error("Invalid phrase or duplicated IDs");
      }
      if (!window.confirm("Replace the current " + examples.length + " phrases with " + incoming.length + " imported phrases?")) return;
      examples.splice(0,examples.length,...incoming);
      save(); pending=null; showResult("No result yet.");
      redraw(); announce("Imported " + incoming.length + " labeled phrases.");
    } catch (error) {announce("Import failed: " + error.message,true);}
  }
  function init() {
    load();
    renderSpeed();
    $("labSpeed").addEventListener("input", event => {
      const next = Number(event.target.value);
      if (!Number.isInteger(next) || next < 0 || next >= SPEED_PROFILES.length) return;
      if (next === speedIndex) return;
      speedIndex = next;
      try { localStorage.setItem(SPEED_KEY, String(speedIndex)); } catch (_) {}
      resetLive();
      autoLastCheck = -Infinity;
      autoPauseUntil = performance.now() + 350;
      renderSpeed();
      announce("Recognition speed: " + speedProfile().name +
        ". This changes timing, not the accuracy threshold. Training examples are unchanged.");
      updateLiveControls();
    });
    $("labAdd").addEventListener("click", () => {
      const label=safe($("labSentence").value);
      if (!label) return announce("Type a real sentence before adding it.",true);
      if (examples.length >= MAX_PHRASES) return announce("Maximum 20 enrolled phrases in this prototype.",true);
      if (examples.some(x=>x.label.toLowerCase()===label.toLowerCase())) return announce("Sentence already exists.",true);
      examples.push({id:"s"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),label,samples:[]});
      $("labSentence").value="";
      save(); redraw(); announce("Phrase enrolled: “"+label+"”. Record at least three authentic signed examples.");
    });
    $("labAutoSpeak").addEventListener("change", () => {
      const checkbox = $("labAutoSpeak");
      const ready = recognizedClasses().length>0;
      autoSpeak = Boolean(checkbox.checked && enabled && ready);
      resetLive();
      autoPauseUntil = performance.now() + 700;
      updateLiveControls();
      if (autoSpeak) {
        autoStatus(window.GlossCameraActive?.()
          ? "Ready. Sign one of your enrolled phrases."
          : "Auto-Speak enabled. Start the camera above.", window.GlossCameraActive?.() ? "ready" : "camera");
        announce("Experimental auto-speak enabled by user. Spoken matches may still be incorrect.");
      } else {
        autoStatus("Live listening OFF. Manual recording and confirmation still work.", "off");
        announce("Auto-speak disabled.");
      }
    });
    $("labTest").addEventListener("click",()=>start("test"));
    $("labStop").addEventListener("click",()=>stopCapture());
    $("labConfirm").addEventListener("click",()=>{
      if (!pending) return;
      window.GlossSetSentence?.(pending.label);
      window.GlossSpeakText?.(pending.label);
      showResult("Confirmed and spoken: "+pending.label, true);
      pending=null; $("labConfirm").disabled=true; $("labReject").disabled=true;
      announce("Sentence approved by user and spoken.");
    });
    $("labReject").addEventListener("click",()=>{
      pending=null;showResult("Prediction rejected. Please record more varied examples.");
      announce("Prediction rejected. No speech output.");
    });
    $("sharedLibraryToggle").addEventListener("change", () => {
      sharedEnabled = $("sharedLibraryToggle").checked;
      $("sharedLibraryToggle").dataset.userSelected="true";
      resetLive();
      pending=null;
      showResult("No result yet.");
      renderShared(); redraw();
      announce(sharedEnabled ? "Public examples enabled. They are only demonstration matches." : "Public examples disabled. Only personal examples are used.");
    });
    $("labDownload").addEventListener("click",download);
    $("labImport").addEventListener("change",async event=>{
      if(event.target.files?.[0]) await importData(event.target.files[0]);
      event.target.value="";
    });
    redraw(); showResult("No result yet.");
    renderShared();
    loadSharedLibrary();
    updateLiveControls();
    announce("Sentence Lab is experimental. It learns a limited collection of recorded signing examples, not general ASL grammar.");
  }
  window.GlossSentenceLab = {onFrame, cameraStopped, isActive:()=>enabled, isBusy:()=>!!capture, init};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",init);
  else init();
})();
