/* ============================================================
   battle-sky.js  -  shared study + boss-battle engine (Adventure Island 5, sky theme)
   Used by every Adventure Island unit page.
   Each unitN.html only supplies its own data via Battle.start({...}).
   Needs: battle-sky.css, review.js (same folder as the unit pages)
   ============================================================ */
const Battle = (() => {
  /* ---------------- defaults (override any of these in a unit) ---------------- */
  const DEFAULTS = {
    imgPath: "../images/", // where the pictures live
       monsterPrefix: "1mon", // fallback only if monsterSets is empty
    monsterSets: ["1mon", "2mon", "3mon", "4mon"], // one is picked at random each game; files: <set>1.png ... <set>4.png
    hearts: 5,
    hitsPerRound: 8,
    help: false, // true = how-to-play card on the study page + ❓ button + pop-up the first time Battle is pressed (use on Unit 1)
    requireAllTaps: true, // study page: tap every card before Battle unlocks
    optionCount: 4, // answer choices per question
       bossName: "Monster",
          bossNames: {
      "1mon": ["Cloud Dragon"],
      "2mon": ["Storm Dragon"],
      "3mon": ["Thunder Dragon"],
      "4mon": ["Sky Dragon"],
    },
    heroA: "k1",
    heroB: "s1",
        title: "Adventure Island 5 ☁️",
    leaves: ["🧚", "✨", "🐉", "☁️"],
    arenaDeco: ["🧚", "🐉"], // [flying fairy, flying dragon]; optional 3rd = second fairy
    victoryHtml: "ケビンと サミは 空の 島に たどりつけたよ。<br>ありがとう！ あなたは ゆうしゃ です！",
    rounds: [
      ["vocab"],
      ["sentence", "sentence", "truefalse"],
      ["vocab", "sentence", "listen", "truefalse"],
    ],
    story: {},
    study: {},
    patterns: [],
  };

  let HERO_A = "sh1"; // Sami
  let HERO_B = "kh1"; // Kevin
  const HIT_WORDS = ["POW!", "BAM!", "WHAM!", "ZAP!", "BOOM!", "SMASH!"];
  const PRAISE = ["Great!", "Awesome!", "Super!", "Nice hit!", "Fantastic!", "Wow!"];
  const MUSIC_BPM = [140, 150, 162];

   const DEFAULT_STORY = [
    "Kevin and Sami have come to a magical island in the sky! 🏝️",
    "It is a strange island where fairies and dragons live.",
    "But... a big monster is blocking the way, and they can't go on!",
    "Let's learn new English and fight the monster! Kevin and Sami need your help.",
  ];
  const MANNER_NOTE =
    "Are you ready? If you are playing at home, turn off silent mode and turn up the sound! 🔊";

  let cfg = null;
  let app = null;
  let state = {};
  let studied = new Set();

  /* ---------------- helpers ---------------- */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const sample = (arr, n) => shuffle(arr).slice(0, n);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const labelOf = (it) => it.label ?? it.word ?? it.en ?? "";
  const idOf = (it) => it.id ?? labelOf(it);

  function renderItem(it) {
    if (it.emoji) return `<span class="cat-emoji">${it.emoji}</span>`;
    if (it.hex) return `<span class="color-swatch" style="background:${it.hex}"></span>`;
    if (it.text) return `<span class="text-tile">${it.text}</span>`;
    if (it.key)
      return `<img src="${cfg.imgPath}${it.key}.png" alt="${esc(it.key)}" onerror="this.style.visibility='hidden'" />`;
    return "";
  }
  const iconOf = (p, it) => (p.icon ? p.icon(it) : renderItem(it));
  const sayOf = (p, it) => (p.say ? p.say(it) : labelOf(it));

  function monSrc(n) {
    return `${cfg.imgPath}${cfg.monsterPrefix}${n}.png`;
  }
  function bossNameOf(n) {
    const names = cfg.bossNames;
    const list = Array.isArray(names) ? names : (names || {})[cfg.monsterPrefix] || [];
    return list[n - 1] ?? list[0] ?? cfg.bossName ?? "";
  }
  function monImgTag(n, id) {
    return `<img ${id ? `id="${id}"` : ""} src="${monSrc(n)}" alt="monster" onerror="this.outerHTML='<div style=&quot;font-size:7rem&quot;>🐲</div>'" />`;
  }
  function heroImg(name) {
    return `<img src="${cfg.imgPath}${name}.png" alt="" onerror="this.style.display='none'" />`;
  }
  function restartAnim(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function speakText(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = 0.85;
    window.speechSynthesis.speak(utter);
  }
  function speakPattern(el) {
    const lines = [...el.querySelectorAll(".line")].map((line) => {
      const clone = line.cloneNode(true);
      clone.querySelector(".jp-sub")?.remove();
      return clone.textContent.trim();
    });
    speakText(lines.join(". "));
  }

  /* ---------------- sound effects ---------------- */
  let audioCtx = null;
  function getCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
  }
  function playTone(freq, startTime, duration, gainPeak, type = "triangle") {
    const ctx = getCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
  function playSweep(from, to, duration, gainPeak, type = "square") {
    const ctx = getCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
  function playGemSound() {
    const now = getCtx().currentTime;
    playTone(880, now, 0.15, 0.18);
    playTone(1318.5, now + 0.07, 0.2, 0.18);
  }
  function playHitSound() {
    const now = getCtx().currentTime;
    playSweep(520, 70, 0.25, 0.25, "square");
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, now + 0.05 + i * 0.07, 0.2, 0.14));
  }
  function playRoarSound() {
    playSweep(170, 45, 0.55, 0.28, "sawtooth");
    const now = getCtx().currentTime;
    playTone(196, now, 0.18, 0.1);
    playTone(155, now + 0.08, 0.2, 0.1);
  }
  function playRoundClearSound() {
    const now = getCtx().currentTime;
    [523.25, 659.25, 783.99, 659.25, 783.99, 1046.5].forEach((f, i) =>
      playTone(f, now + i * 0.11, 0.25, 0.2),
    );
  }
  function playFightSound() {
    const now = getCtx().currentTime;
    playTone(392, now, 0.15, 0.2, "square");
    playTone(392, now + 0.16, 0.15, 0.2, "square");
    playTone(587.33, now + 0.32, 0.35, 0.22, "square");
  }
  function playWinFanfare() {
    const now = getCtx().currentTime;
    const notes = [523.25, 523.25, 659.25, 783.99, 1046.5, 1318.51, 1046.5, 1318.51, 1567.98];
    const times = [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1.0, 1.15, 1.35];
    notes.forEach((f, i) => playTone(f, now + times[i], 0.35, 0.22));
  }
  function playGameOverSound() {
    const now = getCtx().currentTime;
    [392, 349.23, 329.63, 261.63].forEach((f, i) => playTone(f, now + i * 0.2, 0.3, 0.16));
  }

  /* ---------------- background music ---------------- */
  const Music = (() => {
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const STEPS = 32;
    const VOL = 0.6;
    const TRACKS = {
      story: {
        bpm: 96,
        roots: [48, 43, 45, 41],
        chords: [[60, 64, 67], [59, 62, 67], [60, 64, 69], [57, 60, 65]],
        bassType: "triangle",
        leadType: "sine",
        leadEvery: 1,
        drums: "sparse",
      },
      battle: {
        bpm: 140,
        roots: [45, 41, 48, 43],
        chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
        bassType: "triangle",
        leadType: "square",
        leadEvery: 1,
        drums: "full",
      },
    };
    let master = null, timer = null, step = 0, nextTime = 0;
    let cur = null, key = null, wanted = null, muted = false, noiseBuf = null;

    function out() {
      const ctx = getCtx();
      if (!master) {
        master = ctx.createGain();
        master.gain.value = muted ? 0 : VOL;
        master.connect(ctx.destination);
      }
      return master;
    }
    function note(freq, t, dur, vol, type) {
      const ctx = getCtx();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      osc.connect(g);
      g.connect(out());
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
    function kick(t, vol) {
      const ctx = getCtx();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.15);
      osc.connect(g);
      g.connect(out());
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.start(t);
      osc.stop(t + 0.22);
    }
    function noiseHit(t, dur, vol, hp) {
      const ctx = getCtx();
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.buffer = noiseBuf;
      f.type = "highpass";
      f.frequency.value = hp;
      src.connect(f);
      f.connect(g);
      g.connect(out());
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.start(t);
      src.stop(t + dur + 0.02);
    }

    const ARP = [0, 1, 2, 1, 0, 1, 2, 2];
    function playStep(s, t) {
      const bar = Math.floor(s / 8);
      const p = s % 8;
      const beat = 60 / cur.bpm / 2;
      const root = cur.roots[bar];
      const chord = cur.chords[bar];
      if (cur.drums === "full") {
        const hi = p === 3 || p === 6 ? 12 : 0;
        note(mtof(root + hi), t, beat * 0.9, 0.16, cur.bassType);
        if (p === 0 || p === 4) kick(t, 0.35);
        if (p === 2 || p === 6) noiseHit(t, 0.1, 0.12, 1500);
        noiseHit(t, 0.04, 0.035, 7000);
      } else {
        if (p % 2 === 0) note(mtof(root), t, beat * 1.8, 0.13, cur.bassType);
        if (p === 0 && bar % 2 === 0) kick(t, 0.3);
      }
      if (p % cur.leadEvery === 0) {
        const oct = cur.drums === "full" && bar >= 2 ? 24 : 12;
        note(mtof(chord[ARP[p]] + oct), t, beat * 0.8, 0.07, cur.leadType);
      }
    }
    function tick() {
      if (!cur) return;
      const ctx = getCtx();
      while (nextTime < ctx.currentTime + 0.2) {
        playStep(step, nextTime);
        nextTime += 60 / cur.bpm / 2;
        step = (step + 1) % STEPS;
      }
    }
    function begin(req) {
      const k = req.name + ":" + (req.bpm || "");
      if (key === k && timer) return;
      clearInterval(timer);
      cur = { ...TRACKS[req.name] };
      if (req.bpm) cur.bpm = req.bpm;
      key = k;
      step = 0;
      nextTime = getCtx().currentTime + 0.5; // lets the fight sting play first
      timer = setInterval(tick, 50);
    }
    function tryStart() {
      if (!wanted) return;
      if (getCtx().state !== "running") return;
      begin(wanted);
    }
    function play(name, bpm) {
      wanted = { name, bpm };
      getCtx().resume().then(tryStart).catch(() => {});
    }
    function stop() {
      clearInterval(timer);
      timer = null;
      cur = null;
      key = null;
      wanted = null;
    }

    /* browsers block sound until the first tap: start the waiting track then */
    ["pointerdown", "touchstart", "keydown"].forEach((ev) =>
      document.addEventListener(ev, () => getCtx().resume().then(tryStart).catch(() => {}), { passive: true }),
    );
    document.addEventListener("visibilitychange", () => {
      if (!audioCtx) return;
      document.hidden ? audioCtx.suspend() : audioCtx.resume();
    });

    /* mute button (music only, sound effects stay on) */
    function addMuteButton() {
      if (document.getElementById("musicToggle")) return;
      const mb = document.createElement("button");
      mb.id = "musicToggle";
      mb.textContent = "🎵";
      mb.setAttribute("aria-label", "Music on/off");
      mb.className = "top-chip";
      mb.onclick = () => {
        muted = !muted;
        if (master) master.gain.value = muted ? 0 : VOL;
        mb.textContent = muted ? "🔇" : "🎵";
      };
      document.body.appendChild(mb);
    }

    return { play, stop, addMuteButton };
  })();

  /* ---------------- state ---------------- */
  function resetAll() {
    Review.reset();
    studied = new Set();
    if (cfg.monsterSets && cfg.monsterSets.length) {
      cfg.monsterPrefix = pick(cfg.monsterSets);
    }
    state = {
      screen: "story",
      round: 0,
      hits: 0,
      hearts: cfg.hearts,
      wrongTotal: 0,
      lastId: null,
    };
  }

  function render() {
    if (state.screen === "story") return renderStory();
    if (state.screen === "study") return renderStudy();
    if (state.screen === "victory") return renderVictory();
  }

  /* ---------------- 1. story screen ---------------- */
  function renderStory() {
    Music.play("story");
    const lines = cfg.story.lines || DEFAULT_STORY;
    const ps = lines
      .map((t, i) => {
        const hot = i === lines.length - 1 ? ' class="hot"' : "";
        return `<p${hot} style="animation-delay:${(0.3 + i).toFixed(1)}s">${t}</p>`;
      })
      .join("");
    const noteDelay = (0.3 + lines.length).toFixed(1);
    const btnDelay = (1.3 + lines.length).toFixed(1);

    app.innerHTML = `
      <div class="story">
               <span class="leaf" style="top:8px;left:6px">${cfg.leaves[0]}</span>
        <span class="leaf" style="top:6px;right:8px;animation-delay:.8s">${cfg.leaves[1]}</span>
        <span class="leaf" style="top:150px;left:-4px;animation-delay:1.4s">${cfg.leaves[2]}</span>
        <span class="leaf" style="top:140px;right:-2px;animation-delay:.4s">${cfg.leaves[3]}</span>

        <div class="story-title">${cfg.title}</div>
        ${monImgTag(1).replace("<img ", '<img class="shadow-monster" ')}
        <div class="story-heroes">${heroImg(HERO_A)}${heroImg(HERO_B)}</div>

        <div class="dialogue">
          ${ps}
          <p class="note" style="animation-delay:${noteDelay}s">${MANNER_NOTE}</p>
        </div>

        <div class="btn-row" style="animation-delay:${btnDelay}s">
          <button class="btn btn-primary btn-big" id="acceptBtn">
            Challenge Accepted!
            
          </button>
        </div>
      </div>
    `;
    document.getElementById("acceptBtn").onclick = () => {
      Music.stop();
      playFightSound();
      state.screen = "study";
      render();
    };
  }

  /* ---------------- 2. study screen ---------------- */
  function renderStudy() {
    const st = cfg.study;
    const cards = st.cards || [];
    const rows = st.rows || [];

    const cardHtml = cards
      .map((item) => {
        const say = st.cardSay ? st.cardSay(item) : item.say ?? labelOf(item);
        return `
          <div class="vocab-card" data-gem="${esc("c:" + idOf(item))}" data-say="${esc(say)}">
            <span class="star">⭐</span>
            <div class="icon-box">${renderItem(item)}</div>
            <div class="label"><div class="en-word">${labelOf(item)}</div></div>
          </div>`;
      })
      .join("");

    const rowHtml = rows
      .map((r, i) => {
        const say = r.say ?? r.en.replace(/→/g, ". ").replace(/\//g, ". ");
        return `
          <div class="review-row" data-gem="r:${i}" data-say="${esc(say)}">
            <span class="star">⭐</span>
            <span class="review-unit">${r.unit || ""}</span>
            <span class="review-en">${r.en}</span>
          </div>`;
      })
      .join("");

    const pat = st.pattern;
    const patHtml = pat
      ? `
        <div class="pattern-box" id="patternBox">
          <span class="star">⭐</span>
          <p class="jp" style="margin-bottom:10px;">🔮 ${pat.introHtml || "まほうの ことば！ モンスターの しつもんに こたえよう。"}</p>
          ${pat.lines
            .map((l) => `<div class="line">${l.en}<span class="jp-sub">→ ${l.jp}</span></div>`)
            .join("")}
        </div>`
      : "";

    /* the page: anything with data-gem is a gem to collect, anything with data-say just talks */
    const hasCollectables = cards.length || rows.length || (st.gemHtml || "").includes("data-gem");

    app.innerHTML = `
      <h2 class="section-title">${st.heading || "まほうの ジェムを あつめよう！"}</h2>

      <div class="help-bubble">
        ${heroImg(HERO_A)}
        <div class="txt"><span class="en">Help us!</span><br>モンスターを たおす ために、${st.topicHtml || "えいご"} を おぼえて！</div>
        ${heroImg(HERO_B)}
      </div>

      ${cfg.help ? howToCard() : ""}
      ${st.introHtml || ""}
      ${st.beforeHtml || ""}

      ${
        hasCollectables
          ? `<p class="jp">
        ${rows.length && !cards.length ? "ぎょうを" : "カードを"} タップして、おとを きこう。<br>
        ぜんぶ タップすると バトルが はじまるよ！
      </p>
      <div class="gem-counter" id="gemCounter"></div>
      <div class="gem-bar"><div id="gemFill"></div></div>`
          : ""
      }

      ${cards.length ? `<div class="vocab-grid ${st.cardsClass || ""}">${cardHtml}</div>` : ""}
      ${rows.length ? `<div class="review-list">${rowHtml}</div>` : ""}
      ${st.gemHtml || ""}
      ${st.afterHtml || ""}
      ${patHtml}

      <div class="btn-row">
        <button class="btn btn-primary btn-big" id="battleBtn">⚔️ Battle!</button>
      </div>
    `;

    const battleBtn = document.getElementById("battleBtn");
    const gemEls = [...app.querySelectorAll("[data-gem]")];
    const gemIds = new Set(gemEls.map((e) => e.dataset.gem));
    const total = gemIds.size;

    function updateGems() {
      const n = [...studied].filter((id) => gemIds.has(id)).length;
      const counter = document.getElementById("gemCounter");
      if (counter) {
        counter.textContent = `💎 ${n} / ${total}`;
        document.getElementById("gemFill").style.width = total ? `${(n / total) * 100}%` : "100%";
      }
      const ready = !cfg.requireAllTaps || n >= total;
      battleBtn.disabled = !ready;
      battleBtn.classList.toggle("btn-big", ready);
      battleBtn.innerHTML = ready
        ? `⚔️ Battle Start!`
        : `Tap all the cards`;
    }
    updateGems();

    gemEls.forEach((el) => {
      const gid = el.dataset.gem;
      if (studied.has(gid)) el.classList.add("got");
      el.addEventListener("click", () => {
        speakText(el.dataset.say || "");
        if (!studied.has(gid)) {
          studied.add(gid);
          el.classList.add("got");
          playGemSound();
          updateGems();
        }
      });
    });

    /* tap-to-hear things that are not gems (plural rows, word tiles, time lists ...) */
    app.querySelectorAll("[data-say]:not([data-gem])").forEach((el) => {
      el.style.cursor = "pointer";
      el.addEventListener("click", () => speakText(el.dataset.say));
    });

    /* every pattern box reads its lines aloud; the main "magic spell" box also sparkles once */
    app.querySelectorAll(".pattern-box").forEach((box) => {
      box.style.cursor = "pointer";
      if (box.id === "patternBox" && studied.has("__spell")) box.classList.add("got");
      box.addEventListener("click", () => {
        speakPattern(box);
        if (box.id === "patternBox" && !studied.has("__spell")) {
          studied.add("__spell");
          box.classList.add("got");
          playGemSound();
        }
      });
    });

    if (cfg.help) runDemo(app.querySelector(".howto .demo"));
    if (st.onMount) st.onMount(app);

    battleBtn.onclick = () => {
      if (battleBtn.disabled) return;
      state.wrongTotal = 0;
      if (cfg.help && !battleHelpShown) {
        battleHelpShown = true;
        openHelp();
      }
      startRound(0);
    };
  }

  /* ---------------- 3. battle ---------------- */
  function startRound(r) {
    state.screen = "battle";
    state.round = r;
    state.hits = 0;
    state.hearts = cfg.hearts;
    state.lastId = null;
    Music.play("battle", MUSIC_BPM[r] || 162);
    renderBattle();
    playFightSound();
    nextQuestion();
  }

  function heartsHtml() {
    let h = "";
    for (let i = 0; i < cfg.hearts; i++) {
      h += `<span class="heart ${i < state.hearts ? "" : "lost"}">${i < state.hearts ? "❤️" : "🖤"}</span>`;
    }
    return h;
  }

  function renderBattle() {
    app.innerHTML = `
      <div class="hud">
        <span class="round-tag">ROUND ${state.round + 1} / ${cfg.rounds.length}</span>
        <span class="hearts" id="hearts">${heartsHtml()}</span>
      </div>

      <div class="arena" id="arena">
             <span class="deco fairy f1">${cfg.arenaDeco[0]}</span>
        <span class="deco fairy f2">${cfg.arenaDeco[2] || cfg.arenaDeco[0]}</span>
        <span class="deco dragon">${cfg.arenaDeco[1]}</span>
                <div class="boss-name" id="bossName">🐲 ${bossNameOf(state.round + 1)}</div>
        <div class="hp-wrap">
          <span class="hp-label">HP</span>
          <div class="hp-bar" style="--seg:${100 / cfg.hitsPerRound}%"><div class="hp-fill" id="hpFill"></div></div>
        </div>
        <div class="hit-count" id="hitCount"></div>

        <div class="mon-stage">
          <div class="mon-bob">
            <div class="mon-act" id="monAct">${monImgTag(state.round + 1, "monImg")}</div>
          </div>
          <div class="burst" id="burst"></div>
        </div>

        <div class="heroes" id="heroes">${heroImg(HERO_A)}${heroImg(HERO_B)}</div>
        <div class="red-flash" id="redFlash"></div>
        <div class="banner" id="banner">ROUND ${state.round + 1}<br>FIGHT!</div>
      </div>

      <div id="qPanel"></div>
    `;
    updateHud();
    setTimeout(() => document.getElementById("banner")?.remove(), 1650);
  }

  function updateHud() {
    const pct = ((cfg.hitsPerRound - state.hits) / cfg.hitsPerRound) * 100;
    const fill = document.getElementById("hpFill");
    if (fill) {
      fill.style.width = pct + "%";
      fill.className = "hp-fill" + (pct <= 25 ? " low" : pct <= 60 ? " mid" : "");
    }
    const hc = document.getElementById("hitCount");
    if (hc) hc.textContent = `⚔️ ${state.hits} / ${cfg.hitsPerRound}`;
    const hearts = document.getElementById("hearts");
    if (hearts) hearts.innerHTML = heartsHtml();
    const img = document.getElementById("monImg");
    if (img) {
      const k = state.hits;
      img.style.filter = `saturate(${1 - k * 0.05}) brightness(${1 - k * 0.025}) drop-shadow(0 6px 4px rgba(0,0,0,.35))`;
    }
  }

  /* ---- question generation ----
     Every question is turned into a "descriptor" object, then drawn by renderQuestion().
     Built-in types (vocab, sentence, truefalse, yesno, listen, word2pic) are made from
     cfg.patterns. A unit can also add its own types with cfg.generators = { name: () => descriptor }.
     Descriptor fields (all optional except options + answer):
       icon      html for the picture box        multi   true = several pictures in the box
       jp / jpHtml   small Japanese/English instruction line   spaced  extra gap under it
       en        big English line (with a 🔊 button)   enSpeak   what 🔊 reads   enClass  e.g. "phrase-q"
       bigSpeak  text for a big 🔊 button instead of the English line
       topHtml   any extra html above the options
       options   array of strings, or {text|html, correct, cls}      answer   the correct string
       layout    "auto" | "two" | "single"          autoSpeak   text to read aloud when the question appears */
  function allowedTypes(p) {
    if (p.types) return p.types;
    const t = ["vocab", "word2pic", "listen"];
    if (p.sentence) t.push("sentence", "truefalse");
    if (p.ask) t.push("yesno");
    return t;
  }

  function pickOthers(p, item, ctx, n) {
    if (p.distractors) return p.distractors(item, ctx).filter((x) => idOf(x) !== idOf(item)).slice(0, n);
    return sample(p.items.filter((x) => idOf(x) !== idOf(item)), n);
  }
/* deals each item once from a shuffled pile; reshuffles only when the pile is empty */
function nextFromBag(p) {
  if (!state.bags) state.bags = new Map();
  let bag = state.bags.get(p);
  if (!bag || !bag.length) {
    bag = shuffle(p.items);
    if (bag.length > 1 && idOf(bag[bag.length - 1]) === state.lastId) bag.unshift(bag.pop());
    state.bags.set(p, bag);
  }
  return bag.pop();
}
  function makeQuestion() {
    const name = pick(cfg.rounds[state.round]);

    /* a unit's own question type */
    if (cfg.generators && cfg.generators[name]) return cfg.generators[name]();

    /* built-in type: choose a pattern that can make it */
    const inRound = (p) => !p.rounds || p.rounds.includes(state.round);
    let pool = cfg.patterns.filter((p) => inRound(p) && allowedTypes(p).includes(name));
    let type = name;
    if (!pool.length) {
      pool = cfg.patterns.filter(inRound);
      if (!pool.length) pool = cfg.patterns;
      type = allowedTypes(pick(pool))[0];
    }
    const p = pick(pool);
    const ctx = p.makeCtx ? p.makeCtx() : {};

    const item = nextFromBag(p);
state.lastId = idOf(item);

    const count = Math.min(p.optionCount || cfg.optionCount, p.items.length);
    const options = shuffle([item, ...pickOthers(p, item, ctx, count - 1)]);
    const prompt = p.prompt || "";

    if (type === "vocab") {
      return {
        icon: iconOf(p, item),
        en: prompt,
        options: options.map(labelOf),
        answer: labelOf(item),
      };
    }
    if (type === "sentence") {
      return {
        icon: iconOf(p, item),
        en: prompt,
        options: options.map((o) => p.sentence(o, ctx)),
        answer: p.sentence(item, ctx),
      };
    }
    if (type === "truefalse") {
      const isTrue = Math.random() < 0.5;
      const other = pick(p.items.filter((x) => idOf(x) !== idOf(item)));
      const stmt = p.sentence(isTrue ? item : other, ctx);
      return {
        icon: iconOf(p, item),
              jp: "Is this right?",
        en: stmt,
        enClass: "phrase-q",
        options: ["Yes", "No"],
        answer: isTrue ? "Yes" : "No",
        layout: "two",
      };
    }
    if (type === "yesno") {
      const isTrue = Math.random() < 0.5;
      const others = pickOthers(p, item, ctx, 1);
      const asked = isTrue || !others.length ? item : others[0];
      const yes = p.yes || "Yes, it is.";
      const no = p.no || "No, it isn't.";
      return {
        icon: iconOf(p, item),
               jp: "Answer the question!",
        en: p.ask(asked, ctx),
        enClass: "phrase-q",
        options: [yes, no],
        answer: isTrue ? yes : no,
        layout: "two",
      };
    }
    if (type === "listen") {
      return {
               jp: "Listen and choose!",
        bigSpeak: sayOf(p, item),
        en: "Listen! Tap the right picture.",
        enSmall: true,
        options: options.map((o) => ({
          html: `${iconOf(p, o)}<span class="sr">${esc(labelOf(o))}</span>`,
          correct: idOf(o) === idOf(item),
          cls: "pic",
        })),
        layout: "two",
        autoSpeak: sayOf(p, item),
      };
    }
    /* word2pic: read the word, pick the picture */
    return {
           jp: "Read the word. Pick the picture!",
      topHtml: `<p class="word-big">${esc(labelOf(item))}
        <button class="speak-btn" style="display:inline-flex;vertical-align:middle;" data-say="${esc(sayOf(p, item))}" aria-label="Listen">🔊</button></p>`,
      options: options.map((o) => ({
        html: `${iconOf(p, o)}<span class="sr">${esc(labelOf(o))}</span>`,
        correct: idOf(o) === idOf(item),
        cls: "pic",
      })),
      layout: "two",
      autoSpeak: sayOf(p, item),
    };
  }

  function renderQuestion(d) {
    const parts = [];
  if (d.icon) {
  const multi = d.multi || (d.icon.match(/<img/g) || []).length > 1;
  parts.push(`<div class="quiz-icon${multi ? " multi" : ""}">${d.icon}</div>`);
}
    if (d.jp || d.jpHtml)
      parts.push(`<p class="question-jp${d.spaced ? " spaced" : ""}">${d.jpHtml ?? esc(d.jp)}</p>`);
    if (d.topHtml) parts.push(d.topHtml);
    if (d.bigSpeak)
      parts.push(`<button class="speak-btn big" data-say="${esc(d.bigSpeak)}" aria-label="Listen">🔊</button>`);
    if (d.en) {
      const say = d.enSpeak ?? d.en;
      const style = d.enSmall ? ' style="font-size:1.1rem;margin-bottom:12px;"' : "";
      const btn = d.enSmall
        ? ""
        : `<button class="speak-btn" data-say="${esc(say)}" aria-label="Listen">🔊</button>`;
      parts.push(`<p class="question-en ${d.enClass || ""}"${style}>${esc(d.en)} ${btn}</p>`);
    }
    const opts = d.options.map((o) => (typeof o === "string" ? { text: o, correct: o === d.answer } : o));
    let cls = "options";
    if (d.layout === "single") cls += " single";
    else if (d.layout !== "two") {
      const longest = Math.max(...opts.map((o) => (o.html ? o.html.replace(/<[^>]*>/g, "") : o.text).length));
      cls += longest > 16 ? " single" : " words";
    }
    const btns = opts
      .map(
        (o) =>
          `<button class="opt-btn ${o.cls || ""}" data-correct="${!!o.correct}">${o.html ?? esc(o.text)}</button>`,
      )
      .join("");
    parts.push(`<div class="${cls}">${btns}</div>`);
    return parts.join("\n");
  }

  function nextQuestion() {
    const d = makeQuestion();
    const panel = document.getElementById("qPanel");
    panel.innerHTML = renderQuestion(d) + `<div class="feedback" id="feedback"></div>`;

    panel.querySelectorAll(".opt-btn").forEach((b) => {
      b.onclick = () => onAnswer(b);
    });
    panel.querySelectorAll(".speak-btn").forEach((b) => {
      b.onclick = () => speakText(b.dataset.say);
    });
    lastSpeak = d.autoSpeak || null;
    if (d.autoSpeak)
      setTimeout(() => {
        if (!helpOpen) speakText(d.autoSpeak);
      }, 250);
  }

  function onAnswer(btn) {
    const panel = document.getElementById("qPanel");
    const btns = [...panel.querySelectorAll(".opt-btn")];
    const correctBtn = btns.find((b) => b.dataset.correct === "true");
    const isCorrect = btn.dataset.correct === "true";
    const feedback = document.getElementById("feedback");

    btns.forEach((b) => {
      b.disabled = true;
      b.onclick = null;
    });
    correctBtn.classList.add("correct");

    if (isCorrect) {
      state.hits++;
      playHitSound();
      feedback.textContent = pick(PRAISE);
      feedback.className = "feedback good";
      hitMonster();
      updateHud();
      setTimeout(() => {
        if (state.hits >= cfg.hitsPerRound) roundWon();
        else nextQuestion();
      }, 1000);
    } else {
      btn.classList.add("wrong");
      try {
        Review.recordWrong(btn, "Round " + (state.round + 1));
      } catch (e) {}
      state.wrongTotal++;
      state.hearts--;
      playRoarSound();
      monsterAttack();
      updateHud();
      if (state.hearts <= 0) {
        feedback.textContent = "Oh no!";
        feedback.className = "feedback bad";
        setTimeout(showGameOver, 1200);
      } else {
               feedback.textContent = "Oh no! Tap the green button!";
        feedback.className = "feedback bad";
        correctBtn.disabled = false;
        correctBtn.classList.add("tap-me");
        correctBtn.onclick = () => nextQuestion();
      }
    }
  }

  /* ---- effects ---- */
  function hitMonster() {
    const burst = document.getElementById("burst");
    restartAnim(document.getElementById("monAct"), "hit");
    if (burst) {
      burst.textContent = pick(HIT_WORDS);
      restartAnim(burst, "go");
    }
    restartAnim(document.getElementById("heroes"), "cheer");
  }

  function monsterAttack() {
    restartAnim(document.getElementById("monAct"), "lunge");
    restartAnim(document.getElementById("arena"), "shake");
    restartAnim(document.getElementById("redFlash"), "go");
    restartAnim(document.getElementById("heroes"), "hurt");
    const hearts = document.getElementById("hearts");
    if (hearts) {
      const el = hearts.children[state.hearts]; // the heart that just broke
      if (el) restartAnim(el, "pop");
    }
  }

    function swapMonster(n) {
    const act = document.getElementById("monAct");
    act.innerHTML = monImgTag(n, "monImg");
    const bn = document.getElementById("bossName");
    if (bn) bn.textContent = "🐲 " + bossNameOf(n);
    restartAnim(act, "popin");
  }

  /* ---- round / game flow ---- */
  function roundWon() {
    Music.stop();
    const panel = document.getElementById("qPanel");
    const isFinal = state.round >= cfg.rounds.length - 1;

    if (!isFinal) {
      playRoundClearSound();
      swapMonster(state.round + 2);
      panel.innerHTML = `
        <div class="result-panel">
          <div class="big">ROUND ${state.round + 1} CLEAR! ⭐</div>
                   <p class="jp center-text" style="margin-bottom:8px;">
            The monster is getting weak!<br>
            One more round. You can do it!
          </p>
          <div class="btn-row" style="margin-top:6px;">
            <button class="btn btn-primary btn-big" id="nextRoundBtn">
                          Round ${state.round + 2}!<small>Let's go!</small>
            </button>
          </div>
        </div>`;
      document.getElementById("nextRoundBtn").onclick = () => startRound(state.round + 1);
    } else {
      playWinFanfare();
      swapMonster(cfg.rounds.length + 1);
      document.getElementById("hitCount").textContent = "💥 K.O.!";
      launchConfetti(30);
      panel.innerHTML = `
        <div class="result-panel">
          <div class="big">YOU WIN! 🎉</div>
                   <p class="jp center-text" style="margin-bottom:8px;">You beat the monster! Great job!</p>
          <div class="btn-row" style="margin-top:6px;">
                     <button class="btn btn-primary btn-big" id="winBtn">Next</button>
          </div>
        </div>`;
      document.getElementById("winBtn").onclick = () => {
        state.screen = "victory";
        render();
      };
    }
  }

  function showGameOver() {
    Music.stop();
    playGameOverSound();
    const panel = document.getElementById("qPanel");
    panel.innerHTML = `
      <div class="result-panel">
        <div class="big">Oh no! 😵</div>
               <p class="jp center-text" style="margin-bottom:8px;">
          No more hearts!<br>
          Don't worry. Try again!
        </p>
        <div class="btn-row" style="margin-top:6px;">
                    <button class="btn btn-primary btn-big" id="retryRoundBtn">Try Again!</button>
        </div>
      </div>`;
    document.getElementById("retryRoundBtn").onclick = () => startRound(state.round);
  }

  /* ---------------- 4. victory ---------------- */
  function launchConfetti(n) {
    document.querySelector(".confetti")?.remove();
    const box = document.createElement("div");
    box.className = "confetti";
    const bits = ["🎉", "⭐", "🌟", "✨", "🧚", "🌈"];
    for (let i = 0; i < n; i++) {
      const s = document.createElement("span");
      s.textContent = pick(bits);
      s.style.left = Math.random() * 100 + "%";
      s.style.animationDuration = 2.5 + Math.random() * 2.5 + "s";
      s.style.animationDelay = Math.random() * 1.5 + "s";
      s.style.fontSize = 1.2 + Math.random() * 1.2 + "rem";
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 7000);
  }

  function renderVictory() {
    const w = state.wrongTotal;
    const starCount = w <= 2 ? 3 : w <= 5 ? 2 : 1;
    const stars = [0, 1, 2].map((i) => `<span>${i < starCount ? "⭐" : "☆"}</span>`).join("");

    app.innerHTML = `
      <div class="victory-title">VICTORY!</div>
      <img class="victory-mon" src="${monSrc(cfg.rounds.length + 1)}" alt="" onerror="this.style.display='none'" />
      <div class="stars">${stars}</div>
      <div class="result-row">
        <img src="${cfg.imgPath}${HERO_A}.png" class="result-icon" alt="" onerror="this.style.display='none'" />
        <div class="en" style="font-size:1.3rem;text-align:center;">Thank you!</div>
        <img src="${cfg.imgPath}${HERO_B}.png" class="result-icon" alt="" style="animation-delay:.25s" onerror="this.style.display='none'" />
      </div>
      <p class="result-msg">
        ${cfg.victoryHtml}<br>
        <span class="en">まちがい： ${w} かい</span>
      </p>
      ${Review.html()}
      <div class="btn-row">
        <button class="btn btn-primary" id="againBtn">もういちど たたかう</button>
      
      </div>
    `;
    launchConfetti(40);

    document.getElementById("againBtn").onclick = () => {
      resetAll();
      state.screen = "study";
      render();
    };
  }


  /* ---------------- how to play: study-page card (+ practice card + scripted demo) and the first-Battle pop-up ---------------- */
  let helpOpen = false;
  let battleHelpShown = false;
  let lastSpeak = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const STUDY_STEPS = `
    <ol class="steps">
      <li><b class="num">1</b><span>カードを タップ！ 🔊 音が 聞こえるよ。</span></li>
      <li><b class="num">2</b><span>ぜんぶ タップすると、<b>⚔️ バトル</b>が できるよ！</span></li>
    </ol>`;

  const BATTLE_STEPS = `
    <ol class="steps">
      <li><b class="num">1</b><span>🔊 を 聞いて、正しい 答えを タップ！</span></li>
      <li><b class="num">2</b><span><b class="good">⭕</b> 正解 すると、モンスターを やっつけられるよ！</span></li>
      <li><b class="num">3</b><span><b class="bad">❌</b> まちがえると ハートが へるよ。 <b class="good">緑の ボタン</b>を タップして 次へ！</span></li>
    </ol>`;

  function demoHtml() {
    const d = { q: "What's your name?", wrong: "I'm nine years old.", right: "My name is Sami.", ...(cfg.helpDemo || {}) };
    return `
      <div class="demo">
        <div class="d-hearts">❤️❤️❤️❤️❤️</div>
        <div class="d-q">${esc(d.q)}</div>
        <div class="d-spk">🔊</div>
        <div class="d-opt l">${esc(d.wrong)}</div>
        <div class="d-opt r">${esc(d.right)}</div>
        <div class="d-fb"></div>
        <div class="d-finger">👆</div>
      </div>`;
  }

  function stopDemo(box) {
    if (box) box._token = (box._token || 0) + 1;
  }

  async function runDemo(box) {
    if (!box) return;
    const token = (box._token = (box._token || 0) + 1);
    const alive = () => token === box._token && box.isConnected;
    const $ = (s) => box.querySelector(s);
    const spk = $(".d-spk"), L = $(".d-opt.l"), R = $(".d-opt.r");
    const fb = $(".d-fb"), fin = $(".d-finger"), hearts = $(".d-hearts");
    const POS = { spk: [205, 32], l: [112, 86], r: [112, 128] };
    const go = (k) => (fin.style.transform = `translate(${POS[k][0]}px, ${POS[k][1]}px)`);
    const say = (t, cls) => {
      fb.textContent = t;
      fb.className = "d-fb on " + (cls || "");
    };
    async function tap() {
      fin.classList.add("tap");
      await sleep(180);
      fin.classList.remove("tap");
    }
    async function listen() {
      go("spk");
      await sleep(700);
      await tap();
      spk.classList.add("on");
      await sleep(1300);
      spk.classList.remove("on");
    }
    function reset(all) {
      [L, R].forEach((o) => o.classList.remove("wrong", "correct", "tap-me"));
      fb.className = "d-fb";
      fin.style.transition = "none";
      fin.style.opacity = 0;
      go("spk");
      void fin.offsetWidth;
      fin.style.transition = "";
      if (all) hearts.textContent = "❤️❤️❤️❤️❤️";
    }

    while (alive()) {
      /* part A: a wrong answer first */
      reset(true);
      await sleep(700);
      if (!alive()) return;
      fin.style.opacity = 1;
      await listen();
      if (!alive()) return;
      go("l");
      await sleep(800);
      await tap();
      L.classList.add("wrong");
      R.classList.add("correct", "tap-me");
      hearts.textContent = "❤️❤️❤️❤️🖤";
      say("Oh no! 緑の ボタンを タップ！", "bad");
      await sleep(1900);
      if (!alive()) return;
      go("r");
      await sleep(800);
      await tap();
      R.classList.remove("tap-me");
      fin.style.opacity = 0;
      say("次の 問題へ！", "bad");
      await sleep(1600);
      if (!alive()) return;

      /* part B: the right answer */
      reset(false);
      await sleep(600);
      if (!alive()) return;
      fin.style.opacity = 1;
      await listen();
      if (!alive()) return;
      go("r");
      await sleep(800);
      await tap();
      R.classList.add("correct");
      say("Great! 💥 POW!", "good");
      fin.style.opacity = 0;
      await sleep(2400);
    }
  }

  /* the card on the study page: study steps, a "try it" card, then the battle demo */
  function howToCard() {
    const practice = cfg.helpPractice
      ? `<div class="practice">
          <div class="hint">👇 ためして みよう！</div>
          <div class="review-list" style="margin:0;">${cfg.helpPractice}</div>
        </div>`
      : "";
    return `
      <div class="howto">
        <div class="howto-title">📖 あそびかた</div>
        <h3 class="part-title">① べんきょう</h3>
        ${STUDY_STEPS}
        ${practice}
        <h3 class="part-title">② バトル</h3>
        ${demoHtml()}
        ${BATTLE_STEPS}
        <div class="tip">
          💡 ハートは ${cfg.hearts}つ。ぜんぶ なくなっても、もう一度 チャレンジ できるよ！<br />
          ラウンドは ${cfg.rounds.length}つ。ぜんぶ クリア すれば 勝ち！ まちがいが 少ないほど ⭐が 多いよ。
        </div>
      </div>`;
  }

  /* pop-up: "how to fight" (opens by itself the first time Battle is pressed, and with the ❓ button) */
  function openHelp() {
    if (document.getElementById("helpOverlay")) return;
    const ov = document.createElement("div");
    ov.className = "help-overlay";
    ov.id = "helpOverlay";
    ov.innerHTML = `
      <div class="help-modal" role="dialog" aria-modal="true" aria-label="How to fight">
        <h2>バトルの あそびかた ⚔️</h2>
        ${demoHtml()}
        ${BATTLE_STEPS}
        <div class="btn-row"><button class="btn btn-primary" id="helpDone">わかった！</button></div>
      </div>`;
    document.body.appendChild(ov);
    helpOpen = true;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    runDemo(ov.querySelector(".demo"));
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    const close = () => {
      stopDemo(ov.querySelector(".demo"));
      ov.remove();
      document.removeEventListener("keydown", onKey);
      helpOpen = false;
      /* if a question is on screen, read it aloud now */
      if (lastSpeak && document.querySelector("#qPanel .opt-btn")) {
        setTimeout(() => speakText(lastSpeak), 250);
      }
    };
    ov.querySelector("#helpDone").onclick = close;
    document.addEventListener("keydown", onKey);
  }

  function addHelpButton() {
    if (document.getElementById("helpToggle")) return;
    const hb = document.createElement("button");
    hb.id = "helpToggle";
    hb.className = "top-chip help";
    hb.textContent = "❓";
    hb.setAttribute("aria-label", "How to play");
    hb.onclick = openHelp;
    document.body.appendChild(hb);
  }

  /* ---------------- public: start the unit ---------------- */
  function start(userCfg) {
    cfg = { ...DEFAULTS, ...userCfg };
    cfg.story = { ...DEFAULTS.story, ...(userCfg.story || {}) };
    cfg.study = { ...DEFAULTS.study, ...(userCfg.study || {}) };
        HERO_A = cfg.heroA;
    HERO_B = cfg.heroB;
    if (typeof Review === "undefined") {
      window.Review = { reset() {}, recordWrong() {}, html: () => "" };
    }
    app = document.getElementById("app");
    Music.addMuteButton();
    if (cfg.help) addHelpButton();
    resetAll();
    render();
  }

  /* helpers a unit page can use inside its own question generators */
  const util = {
    shuffle,
    sample,
    pick,
    esc,
    renderItem,
picker: (list, key = (x) => x) => {
  let bag = [];
  let last = null;
  return () => {
    if (!bag.length) {
      bag = shuffle(list);
      if (bag.length > 1 && key(bag[bag.length - 1]) === last) bag.unshift(bag.pop());
    }
    const it = bag.pop();
    last = key(it);
    return it;
  };
},
    img: (key) => `<img src="${cfg.imgPath}${key}.png" alt="${esc(key)}" onerror="this.style.visibility='hidden'" />`,
  };

  return { start, util };
})();