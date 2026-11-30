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
  const examples = [];
  let enabled = false;
  let capture = null;
  let pending = null;
  let lastSampleAt = -Infinity;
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
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(examples)); return true; }
    catch (_) { announce("Storage full or blocked. Export your examples before closing this tab.", true); return false; }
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
    $("labTest").disabled = !enabled || !!capture || !examples.some(x => x.samples.length >= 3);
    $("labStop").disabled = !capture;
    $("labMode").value = enabled ? "sentence" : "builtin";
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
    const ranks = examples.filter(x => x.samples.length >= 3).map(item => ({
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
  function stopCapture(cancelled = false) {
    if (!capture) return;
    const job = capture;
    clearTimeout(job.timer);
    capture = null;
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
    if (!enabled) return announce("Switch recognition mode to Sentence Lab first.", true);
    if (!window.GlossCameraActive?.()) return announce("Start the camera before recording.", true);
    if (capture) return;
    const item = type === "train" ? byId(id) : null;
    if (type === "train" && !item) return;
    pending = null;
    showResult("No result yet.");
    capture = {type, id, frames:[], start:performance.now(), timer:setTimeout(() => stopCapture(), SESSION_MS)};
    lastSampleAt = -Infinity;
    $("labStop").disabled = false;
    announce("Recording " + (item ? "training example for “" + item.label + "”" : "test signing") +
      " for about 3.4 seconds. Sign naturally with your face and both hands visible.");
    redraw();
  }
  function cameraStopped() {
    if (capture) stopCapture(true);
  }
  function onFrame(data, timestamp) {
    if (!capture || !enabled || timestamp-lastSampleAt < SAMPLE_INTERVAL) return;
    lastSampleAt = timestamp;
    const f = featureFrame(data);
    if (f) capture.frames.push(f);
    $("labCaptureState").textContent = "Recording: " + capture.frames.length + " tracked frames · " +
      Math.max(0, Math.ceil((SESSION_MS - (timestamp - capture.start))/1000)) + "s left";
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
    $("labMode").addEventListener("change", () => {
      if (capture) stopCapture(true);
      enabled = $("labMode").value === "sentence";
      pending=null; showResult("No result yet.");
      $("labCaptureState").textContent = enabled ? "Ready to collect sentence sequences" : "Switch to Sentence Lab to collect";
      window.GlossResetRecognition?.();
      redraw();
      announce(enabled ? "Sentence Lab active. Original five-gesture demo is paused." :
        "Built-in five-gesture demo active. Sentence Lab paused.");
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
    $("labDownload").addEventListener("click",download);
    $("labImport").addEventListener("change",async event=>{
      if(event.target.files?.[0]) await importData(event.target.files[0]);
      event.target.value="";
    });
    redraw(); showResult("No result yet.");
    announce("Sentence Lab is experimental. It learns a limited collection of recorded signing examples, not general ASL grammar.");
  }
  window.GlossSentenceLab = {onFrame, cameraStopped, isActive:()=>enabled, isBusy:()=>!!capture, init};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",init);
  else init();
})();
