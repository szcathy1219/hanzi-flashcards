(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);

  // ---------- 字库 / 词库 & 学习记录（见 store.js） ----------
  // 闪卡统一用 item：{ key, type: "char" | "word", text, pinyin, emoji, words(字的词语), sentence(词的例句) }
  const H = window.HanziStore;
  const fromChar = (c) => ({ key: c.char, type: "char", text: c.char, pinyin: c.pinyin, emoji: c.emoji, words: c.words || [] });
  const fromWord = (w) => ({ key: w.word, type: "word", text: w.word, pinyin: w.pinyin, emoji: w.emoji, sentence: w.sentence || "" });

  let CHAR_LESSONS = [], WORD_LESSONS = [], ITEMS = new Map(); // key -> item
  function reloadData() {
    CHAR_LESSONS = H.getLessons().map((l) => ({ name: l.name, items: l.chars.map(fromChar) }));
    WORD_LESSONS = H.getWordLessons().map((l) => ({ name: l.name, items: l.words.map(fromWord) }));
    ITEMS = new Map();
    [...CHAR_LESSONS, ...WORD_LESSONS].forEach((l) => l.items.forEach((it) => { if (!ITEMS.has(it.key)) ITEMS.set(it.key, it); }));
  }
  reloadData();
  const isMastered = (key) => H.isMastered(key);
  const reviewList = () => {
    const p = H.getProgress();
    return [...ITEMS.values()].filter((it) => p[it.key]?.seen > 0 && !H.isMastered(it.key, p));
  };
  /** 本周重点（字词混合，按家长输入的顺序） */
  function weeklyItems() {
    const w = H.getWeekly();
    return w ? w.items.map((k) => ITEMS.get(k)).filter(Boolean) : [];
  }

  // ---------- 声音 ----------
  // 朗读见 voice.js（自动选最好的普通话语音，家长可在管理台更换）
  const speak = (text) => window.HanziVoice.speak(text);

  let actx = null;
  function tone(freqs) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = actx.currentTime;
      freqs.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        const t = t0 + i * 0.12;
        o.type = "sine";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g).connect(actx.destination);
        o.start(t);
        o.stop(t + 0.3);
      });
    } catch (e) {}
  }
  const SOUND_YES = [523, 659, 784];
  const SOUND_NO = [392, 330];
  const SOUND_WIN = [523, 659, 784, 1047];

  // ---------- 工具 ----------
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function tile(text) {
    const b = el("button", "char-tile hanzi" + ([...text].length > 1 ? " wide" : ""), text);
    b.onclick = () => speak(text);
    return b;
  }
  /** 把 text 里出现的 target 标红 */
  function highlight(text, target) {
    const frag = document.createDocumentFragment();
    text.split(target).forEach((part, i) => {
      if (i > 0) frag.append(el("span", "hl", target));
      if (part) frag.append(part);
    });
    return frag;
  }

  // ---------- 首页 ----------
  function lessonCard(name, items, cls, isWord) {
    const mastered = items.filter((it) => isMastered(it.key)).length;
    const btn = el("button", "lesson-card " + cls);
    btn.append(
      el("div", "lesson-preview hanzi" + (isWord ? " words-preview" : ""),
        isWord ? items.slice(0, 2).map((it) => it.text).join(" ") : items.slice(0, 4).map((it) => it.text).join("")),
      el("div", "lesson-name", name),
      el("div", "lesson-stat", `⭐ ${mastered} / ${items.length}`),
    );
    btn.onclick = () => startSession(items);
    return btn;
  }

  function weeklyCard(title, items) {
    const mastered = items.filter((it) => isMastered(it.key)).length;
    const hasWord = items.some((it) => it.type === "word");
    const btn = el("button", "lesson-card weekly-card");
    // 有词语时用空格隔开，只有单字时连在一起
    const max = hasWord ? 6 : 8;
    const preview = items.slice(0, max).map((it) => it.text).join(hasWord ? " " : "") + (items.length > max ? " …" : "");
    btn.append(el("div", "weekly-badge", "⭐ 本周重点"));
    if (title) btn.append(el("div", "lesson-name", title));
    btn.append(
      el("div", "lesson-preview hanzi" + (hasWord ? " words-preview" : ""), preview),
      el("div", "lesson-stat", `⭐ ${mastered} / ${items.length} · 点我开始！`),
    );
    btn.onclick = () => startSession(items);
    return btn;
  }

  function renderHome() {
    reloadData();
    const w = H.getWeekly();
    const focus = weeklyItems();
    const title = w && w.title !== "本周重点" ? w.title : "";
    const fbox = $("#weekly-focus");
    fbox.innerHTML = "";
    if (focus.length) fbox.append(weeklyCard(title, focus));

    const list = $("#lesson-list");
    list.innerHTML = "";
    CHAR_LESSONS.forEach((l, i) => l.items.length && list.append(lessonCard(l.name, l.items, "c" + (i % 6), false)));
    const nChar = CHAR_LESSONS.reduce((n, l) => n + l.items.length, 0);
    $("#char-section").hidden = !list.children.length;
    $("#char-count").textContent = `${list.children.length} 组 · ${nChar} 个字`;

    const wlist = $("#word-lesson-list");
    wlist.innerHTML = "";
    WORD_LESSONS.forEach((l, i) => l.items.length && wlist.append(lessonCard(l.name, l.items, "c" + ((i + 3) % 6), true)));
    const nWord = WORD_LESSONS.reduce((n, l) => n + l.items.length, 0);
    $("#word-section").hidden = !wlist.children.length;
    $("#word-count").textContent = `${wlist.children.length} 组 · ${nWord} 个词`;

    const review = reviewList();
    $("#btn-review").hidden = review.length === 0;
    $("#btn-review").textContent = `🔁 复习还不会的 (${review.length})`;
    const masteredAll = [...ITEMS.keys()].filter(isMastered).length;
    $("#btn-wall").textContent = `🏆 我学会的 (${masteredAll})`;
    show("home");
  }

  // 首页的字包 / 词语包是可以折叠的，记住打开了哪个
  const OPEN_KEY = "hanzi-home-open";
  ["char-section", "word-section"].forEach((id) => {
    const d = $("#" + id);
    try { d.open = !!JSON.parse(localStorage.getItem(OPEN_KEY) || "{}")[id]; } catch (e) {}
    d.addEventListener("toggle", () => {
      let st = {};
      try { st = JSON.parse(localStorage.getItem(OPEN_KEY) || "{}"); } catch (e) {}
      st[id] = d.open;
      try { localStorage.setItem(OPEN_KEY, JSON.stringify(st)); } catch (e) {}
    });
  });

  // ---------- 闪卡 ----------
  let S = null; // 当前一轮的状态
  const card = $("#card");

  function startSession(items) {
    if (!items.length) return;
    S = {
      items: [...items],
      queue: shuffle([...items]),
      total: items.length,
      done: 0,
      missed: new Set(),
      known: new Set(),
      cur: null,
      flipped: false,
      busy: false,
    };
    show("play");
    nextCard();
  }

  function renderFront(it) {
    const box = $("#front-grid");
    box.innerHTML = "";
    const chars = [...it.text];
    box.className = "front-grid n" + Math.min(chars.length, 4);
    chars.forEach((ch) => {
      const g = el("div", "tianzige");
      g.append(el("span", "hanzi", ch));
      box.append(g);
    });
  }

  function renderBack(it) {
    $("#back-emoji").textContent = it.emoji || "";
    const ruby = $("#back-ruby");
    const extra = $("#back-words");
    ruby.innerHTML = "";
    extra.innerHTML = "";
    const chars = [...it.text];
    const syl = (it.pinyin || "").trim().split(/\s+/).filter(Boolean);
    ruby.className = "ruby hanzi n" + Math.min(chars.length, 4);

    if (syl.length === chars.length) {
      // 拼音写在每个字上面，像课本一样；点一个字读这个字
      chars.forEach((ch, i) => {
        const col = el("button", "ruby-col");
        col.append(el("span", "ruby-py", syl[i]), el("span", "ruby-ch", ch));
        col.onclick = (e) => { e.stopPropagation(); speak(ch); };
        ruby.append(col);
      });
    } else {
      // 拼音个数对不上（家长手动改过）：拼音整行显示
      const col = el("div", "ruby-col");
      col.append(el("span", "ruby-py", it.pinyin || ""), el("span", "ruby-ch", it.text));
      ruby.append(col);
    }

    if (it.type === "char") {
      it.words.slice(0, 3).forEach((w) => {
        const chip = el("span", "word-chip hanzi");
        chip.append(highlight(w, it.text));
        chip.onclick = (e) => { e.stopPropagation(); speak(w); };
        extra.append(chip);
      });
    } else if (it.sentence) {
      const chip = el("span", "word-chip sentence-chip hanzi");
      chip.append(highlight(it.sentence, it.text));
      chip.onclick = (e) => { e.stopPropagation(); speak(it.sentence); };
      extra.append(chip);
    }
  }

  function nextCard() {
    if (!S.queue.length) return finish();
    S.cur = S.queue.shift();
    S.flipped = false;
    S.busy = false;

    // 先无动画地翻回正面，再换内容，避免提前看到答案
    card.classList.add("no-anim");
    card.classList.remove("flipped", "pop");
    void card.offsetWidth;
    card.classList.remove("no-anim");
    card.classList.add("pop");

    renderFront(S.cur);
    renderBack(S.cur);
    $("#answer-btns").classList.remove("show");
    updateProgress();
    renderStrip();
  }

  /** 屏幕下方：本关所有字词的小图标。当前这张高亮，认识的打勾，还不会的标橙色 */
  function renderStrip() {
    const box = $("#round-strip");
    box.innerHTML = "";
    S.items.forEach((it) => {
      const st = S.known.has(it.key) ? "known" : S.missed.has(it.key) ? "missed" : "pending";
      box.append(el("span",
        `strip-tile hanzi ${st}` + (it.type === "word" ? " wide" : "") + (it.key === S.cur?.key ? " current" : ""),
        it.text));
    });
  }

  function flip() {
    if (!S || S.busy) return;
    S.flipped = !S.flipped;
    card.classList.toggle("flipped", S.flipped);
    if (S.flipped) {
      $("#answer-btns").classList.add("show");
      speak(S.cur.text);
    }
  }

  function answer(known) {
    if (!S || S.busy || !$("#answer-btns").classList.contains("show")) return;
    S.busy = true;
    H.recordAnswer(S.cur.key, known);
    if (known) {
      S.done++;
      S.known.add(S.cur.key);
      tone(SOUND_YES);
      showFeedback(["👍", "🌟", "🎉", "😄", "💯"][Math.floor(Math.random() * 5)]);
    } else {
      S.missed.add(S.cur.key);
      // 不会的插回去，隔两张再出现
      S.queue.splice(Math.min(2, S.queue.length), 0, S.cur);
      tone(SOUND_NO);
      showFeedback("💪");
    }
    updateProgress();
    renderStrip();
    setTimeout(nextCard, 650);
  }

  function showFeedback(emoji) {
    const f = $("#feedback");
    f.textContent = emoji;
    f.classList.remove("show");
    void f.offsetWidth;
    f.classList.add("show");
  }

  function updateProgress() {
    $("#progress-fill").style.width = (S.done / S.total) * 100 + "%";
    $("#progress-text").textContent = `${S.done}/${S.total}`;
  }

  /** "个字" / "个词" / "张卡片" */
  function unit(items) {
    const types = new Set(items.map((it) => it.type));
    return types.size > 1 ? "张卡片" : types.has("word") ? "个词" : "个字";
  }

  // ---------- 结果 ----------
  function finish() {
    const missed = S.missed.size;
    const u = unit(S.items);
    const stars = missed === 0 ? 3 : missed <= Math.ceil(S.total * 0.3) ? 2 : 1;
    $("#result-stars").innerHTML = [1, 2, 3].map((i) => `<span class="${i <= stars ? "" : "dim"}">⭐</span>`).join("");
    $("#result-title").textContent = ["", "加油！你真棒！", "太棒了！", "全部答对，超级厉害！"][stars];
    $("#result-text").textContent = missed
      ? `学完了 ${S.total} ${u}，这些多看几遍就会啦：`
      : `${S.total} ${u}一次全认识！`;
    const grid = $("#result-missed");
    grid.innerHTML = "";
    S.missed.forEach((k) => grid.append(tile(k)));
    $("#btn-missed").hidden = missed === 0;
    const canBuild = S.items.length >= 2;
    $("#btn-next").hidden = !canBuild;
    $("#next-hint").textContent = canBuild ? `用这一关的 ${S.total} ${u}来造句吧！` : "多学几个字词，就可以造句啦！";
    show("result");
    tone(SOUND_WIN);
    confetti(stars * 12);
  }

  function confetti(n) {
    const box = $("#confetti");
    const items = ["🎉", "⭐", "🌸", "🎈", "✨", "🍬"];
    for (let i = 0; i < n; i++) {
      const s = el("span", "", items[i % items.length]);
      s.style.left = Math.random() * 100 + "vw";
      s.style.animationDuration = 2 + Math.random() * 2 + "s";
      s.style.animationDelay = Math.random() * 0.8 + "s";
      box.append(s);
      setTimeout(() => s.remove(), 5000);
    }
  }

  // ---------- 第二关：造句 ----------
  // 用本关认识的字词拼句子。卡片可以重复使用；不做语法判断，造好后读出来并保存给家长看。
  const PUNCT = ["，", "。", "？", "！"];
  let B = null;

  function startBuild(items) {
    B = { items: [...items], tiles: [] };
    const bank = $("#bank");
    bank.innerHTML = "";
    B.items.forEach((it) => {
      const b = el("button", "bank-tile" + (it.type === "word" ? " wide" : ""));
      b.append(el("span", "bank-py", it.pinyin || ""), el("span", "bank-text hanzi", it.text));
      b.onclick = () => addTile(it.text);
      bank.append(b);
    });
    const punct = $("#punct");
    punct.innerHTML = "";
    PUNCT.forEach((p) => {
      const b = el("button", "bank-tile punct-tile hanzi", p);
      b.onclick = () => addTile(p);
      punct.append(b);
    });
    $("#my-sentences").innerHTML = "";
    renderSentence();
    show("build");
  }

  function addTile(t) {
    B.tiles.push(t);
    if (!PUNCT.includes(t)) speak(t);
    renderSentence();
  }

  function renderSentence() {
    const box = $("#sentence");
    box.innerHTML = "";
    if (!B.tiles.length) box.append(el("span", "sentence-empty", "👇 点下面的卡片，排成一句话"));
    B.tiles.forEach((t, i) => {
      const b = el("button", "placed hanzi" + (PUNCT.includes(t) ? " p" : ""), t);
      b.onclick = () => { B.tiles.splice(i, 1); renderSentence(); };
      box.append(b);
    });
  }

  const sentenceText = () => B.tiles.join("");

  function finishSentence() {
    const words = B.tiles.filter((t) => !PUNCT.includes(t));
    if (words.length < 2) {
      tone(SOUND_NO);
      const box = $("#sentence");
      box.classList.remove("shake");
      void box.offsetWidth;
      box.classList.add("shake");
      return;
    }
    let text = sentenceText();
    if (!PUNCT.includes(B.tiles[B.tiles.length - 1])) text += "。";
    H.addSentence(text, [...B.tiles]);
    speak(text);
    tone(SOUND_WIN);
    confetti(15);

    const list = $("#my-sentences");
    if (!list.children.length) list.append(el("h3", "my-sentences-head", "⭐ 我造的句子"));
    const row = el("button", "my-sentence hanzi", "🔊 " + text);
    row.onclick = () => speak(text);
    list.firstChild.after(row);
    B.tiles = [];
    renderSentence();
  }

  $("#btn-next").onclick = () => startBuild(S.items);
  $("#btn-home4").onclick = renderHome;
  $("#btn-read").onclick = () => B && speak(sentenceText());
  $("#btn-undo").onclick = () => { if (B) { B.tiles.pop(); renderSentence(); } };
  $("#btn-clear").onclick = () => { if (B) { B.tiles = []; renderSentence(); } };
  $("#btn-done").onclick = finishSentence;

  // ---------- 我学会的 ----------
  function renderWall() {
    const learned = [...ITEMS.values()].filter((it) => isMastered(it.key));
    const chars = learned.filter((it) => it.type === "char");
    const words = learned.filter((it) => it.type === "word");
    $("#wall-text").textContent = learned.length
      ? `你已经学会了 ${chars.length} 个字、${words.length} 个词！点一点听读音。`
      : "还没有学会的，快去翻卡片吧！（连续认识 2 次就算学会）";
    const grid = $("#wall-grid");
    grid.innerHTML = "";
    chars.forEach((it) => grid.append(tile(it.text)));
    const wgrid = $("#wall-word-grid");
    wgrid.innerHTML = "";
    words.forEach((it) => wgrid.append(tile(it.text)));
    show("wall");
  }

  // ---------- 事件 ----------
  card.addEventListener("click", flip);
  $("#btn-speak").onclick = () => {
    if (!S) return;
    const it = S.cur;
    const more = !S.flipped ? [] : it.type === "char" ? it.words : it.sentence ? [it.sentence] : [];
    speak([it.text, ...more].join("，"));
  };
  $("#btn-yes").onclick = () => answer(true);
  $("#btn-no").onclick = () => answer(false);
  $("#btn-home").onclick = renderHome;
  $("#btn-home2").onclick = renderHome;
  $("#btn-home3").onclick = renderHome;
  $("#btn-again").onclick = () => startSession(S.items);
  $("#btn-missed").onclick = () => startSession(S.items.filter((it) => S.missed.has(it.key)));
  $("#btn-review").onclick = () => startSession(reviewList());
  $("#btn-wall").onclick = renderWall;

  // 家长在另一个标签页改了设置 → 首页自动刷新
  window.addEventListener("storage", () => {
    if ($("#home").classList.contains("active")) renderHome();
  });

  // 键盘（电脑上用）：空格翻面，→ 认识，← 还不会
  document.addEventListener("keydown", (e) => {
    if (!$("#play").classList.contains("active")) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); }
    else if (e.key === "ArrowRight") answer(true);
    else if (e.key === "ArrowLeft") answer(false);
  });

  // 给第二阶段（组词/造句）预留的接口
  window.HanziApp = {
    getMasteredChars: () => [...ITEMS.values()].filter((it) => it.type === "char" && isMastered(it.key)),
    getMasteredWords: () => [...ITEMS.values()].filter((it) => it.type === "word" && isMastered(it.key)),
    getProgress: () => H.getProgress(),
    getWeeklyItems: weeklyItems,
  };

  renderHome();
})();
