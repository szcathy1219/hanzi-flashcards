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
    // 组图标：words.js 里写的 icon，没写就用组里第一个有 emoji 的字词
    const withIcon = (l, items) => ({ name: l.name, icon: l.icon || items.find((it) => it.emoji)?.emoji || "📘", items });
    CHAR_LESSONS = H.getLessons().map((l) => withIcon(l, l.chars.map(fromChar)));
    WORD_LESSONS = H.getWordLessons().map((l) => withIcon(l, l.words.map(fromWord)));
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
      if (actx.state === "suspended") actx.resume();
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
  // ---------- 面包屑 ----------
  // trail：这一轮从哪里来，例如 [{ label: "📝 词语卡片", section: "word-section" }, { label: "🦁 动物" }]
  const SECTION_CHAR = { label: "🔤 识字卡片", section: "char-section" };
  const SECTION_WORD = { label: "📝 词语卡片", section: "word-section" };
  const SECTION_COLLECTION = { label: "📚 我的合集", section: "collection-section" };

  /** 回首页；section = 顺便展开首页的哪一栏 */
  function goHome(section) {
    renderHome();
    if (section) {
      const d = $("#" + section);
      d.open = true;
      d.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderCrumbs(screen, parts) {
    const nav = $("#crumbs-" + screen);
    nav.innerHTML = "";
    const home = el("button", "home-pill", "🏠 首页");
    home.setAttribute("aria-label", "回首页");
    home.onclick = () => goHome();
    nav.append(home);
    parts.forEach((p, i) => {
      // 每一节 = 分隔符 + 名字；“识字卡片 / 词语卡片”这一节在手机上隐藏，保证一行放得下
      const item = el("span", "crumb-item" + (p.section ? " is-section" : ""));
      item.append(el("span", "crumb-sep", "›"));
      const last = i === parts.length - 1;
      if (p.section && !last) {
        const b = el("button", "crumb link", p.label);
        b.onclick = () => goHome(p.section);
        item.append(b);
      } else {
        item.append(el("span", "crumb" + (last ? " current" : ""), p.label));
      }
      nav.append(item);
    });
  }

  function lessonCard(name, items, cls, isWord, icon, section) {
    const mastered = items.filter((it) => isMastered(it.key)).length;
    const btn = el("button", "lesson-card " + cls);
    btn.append(
      el("div", "lesson-preview hanzi" + (isWord ? " words-preview" : ""),
        isWord ? items.slice(0, 2).map((it) => it.text).join(" ") : items.slice(0, 4).map((it) => it.text).join("")),
      el("div", "lesson-name", name),
      el("div", "lesson-stat", `⭐ ${mastered} / ${items.length}`),
    );
    btn.prepend(el("div", "lesson-icon", icon));
    btn.onclick = () => startSession(items, [section || (isWord ? SECTION_WORD : SECTION_CHAR), { label: `${icon} ${name}` }]);
    return btn;
  }

  const WEEKLY_TRAIL = [{ label: "⭐ 本周重点" }];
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
    btn.onclick = () => startSession(items, WEEKLY_TRAIL);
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
    CHAR_LESSONS.forEach((l, i) => l.items.length && list.append(lessonCard(l.name, l.items, "c" + (i % 6), false, l.icon)));
    const nChar = CHAR_LESSONS.reduce((n, l) => n + l.items.length, 0);
    $("#char-section").hidden = !list.children.length;
    $("#char-count").textContent = `${list.children.length} 组 · ${nChar} 个字`;

    const wlist = $("#word-lesson-list");
    wlist.innerHTML = "";
    WORD_LESSONS.forEach((l, i) => l.items.length && wlist.append(lessonCard(l.name, l.items, "c" + ((i + 3) % 6), true, l.icon)));
    const nWord = WORD_LESSONS.reduce((n, l) => n + l.items.length, 0);
    $("#word-section").hidden = !wlist.children.length;
    $("#word-count").textContent = `${wlist.children.length} 组 · ${nWord} 个词`;

    // 家长保存的合集（第1周、第2周…），字词混合
    const clist = $("#collection-lesson-list");
    clist.innerHTML = "";
    H.getCollections().forEach((c, i) => {
      const items = c.items.map((k) => ITEMS.get(k)).filter(Boolean);
      if (items.length) clist.append(lessonCard(c.name, items, "c" + ((i + 1) % 6), items.some((it) => it.type === "word"), "📅", SECTION_COLLECTION));
    });
    $("#collection-section").hidden = !clist.children.length;
    $("#collection-count").textContent = `${clist.children.length} 个`;

    const review = reviewList();
    $("#btn-review").hidden = review.length === 0;
    $("#btn-review").textContent = `🔁 复习还不会的 (${review.length})`;
    const masteredAll = [...ITEMS.keys()].filter(isMastered).length;
    $("#btn-wall").textContent = `🏆 我学会的 (${masteredAll})`;
    show("home");
  }

  // 首页的字包 / 词语包是可以折叠的，记住打开了哪个
  const OPEN_KEY = "hanzi-home-open";
  ["collection-section", "char-section", "word-section"].forEach((id) => {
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

  function startSession(items, trail = []) {
    if (!items.length) return;
    S = {
      items: [...items],
      trail,
      queue: shuffle([...items]),
      total: items.length,
      done: 0,
      missed: new Set(),
      known: new Set(),
      cur: null,
      flipped: false,
      busy: false,
    };
    renderCrumbs("play", [...trail, { label: "第一关：闪卡" }]);
    // 每一关都可以跳过闪卡直接造句（家长觉得这关的字已经会了时用）；造句至少要 2 张卡片
    $("#btn-skip-build").hidden = items.length < 2;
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
    if (S.stopped) return;
    if (!S.queue.length) return finish();
    S.cur = S.queue.shift();
    S.picked = null;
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
      const b = el("button",
        `strip-tile hanzi ${st}` + (it.type === "word" ? " wide" : "") + (it.key === S.cur?.key ? " current" : "") +
          (S.picked === it.key ? " picked" : ""),
        it.text);
      b.title = "点一下，马上练这张";
      b.onclick = () => pickCard(it);
      box.append(b);
    });
  }

  /** 家长点下方小图标：马上练这一张（已经认识的也可以再练一遍，加强记忆） */
  function pickCard(it) {
    if (!S || S.stopped) return;
    if (it.key === S.cur?.key && !S.busy) { speak(it.text); return; }
    const i = S.queue.findIndex((q) => q.key === it.key);
    if (i >= 0) S.queue.splice(i, 1);
    S.queue.unshift(it);
    if (S.busy) {
      // 正在显示表扬/鼓励：等它结束后下一张就是这张
      S.picked = it.key;
      renderStrip();
      return;
    }
    // 当前这张还没答：放回队列，练完挑的这张再回来
    S.queue.splice(1, 0, S.cur);
    nextCard();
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
      if (!S.known.has(S.cur.key)) S.done++; // 挑出来再练的已认识卡片不重复计数
      S.known.add(S.cur.key);
      tone(SOUND_YES);
      cheer(PRAISE);
    } else {
      if (S.known.delete(S.cur.key)) S.done--; // 再练时又忘了：重新算没学会
      S.missed.add(S.cur.key);
      // 不会的插回去，隔两张再出现
      S.queue.splice(Math.min(2, S.queue.length), 0, S.cur);
      tone(SOUND_NO);
      cheer(ENCOURAGE);
    }
    updateProgress();
    renderStrip();
    setTimeout(nextCard, FEEDBACK_MS);
  }

  // ---------- 答题后的表扬 / 鼓励（显示 + 朗读） ----------
  const PRAISE = [
    { emoji: "👍", text: "你真棒！" },
    { emoji: "🌟", text: "太优秀了！" },
    { emoji: "🏆", text: "了不起！" },
    { emoji: "😎", text: "这么难的你都会！" },
    { emoji: "🖌️", text: "真有两把刷子！" },
  ];
  const ENCOURAGE = [
    { emoji: "👀", text: "没关系，下次仔细看。" },
    { emoji: "📚", text: "这个有点难，多看几次就会了。" },
    { emoji: "💪", text: "加油哦！" },
    { emoji: "🔁", text: "再试一次！" },
    { emoji: "🌈", text: "你一定行！" },
  ];
  const FEEDBACK_MS = 1300; // 给表扬语音留出时间，再翻到下一张
  const lastCheer = new Map(); // 同一组不连着说同一句
  function cheer(list) {
    let i;
    do { i = Math.floor(Math.random() * list.length); } while (list.length > 1 && i === lastCheer.get(list));
    lastCheer.set(list, i);
    const c = list[i];
    showFeedback(c.emoji, c.text);
    speak(c.text);
  }

  function showFeedback(emoji, text) {
    const f = $("#feedback");
    f.innerHTML = "";
    f.append(el("div", "feedback-emoji", emoji), el("div", "feedback-text", text));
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
    $("#result-mascot").textContent = ["", "🐼💪", "🐼👏", "🐼🏆"][stars];
    renderCrumbs("result", [...S.trail, { label: "第一关：完成！" }]);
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
  // 系统自带的常用小帮手字：把家长的字词连成句子（拼音写死，避免“的/了/和”这类多音字读错）
  const HELPERS = [
    ["我", "wǒ"], ["你", "nǐ"], ["他", "tā"], ["她", "tā"],
    ["的", "de"], ["是", "shì"], ["和", "hé"], ["在", "zài"], ["有", "yǒu"],
    ["不", "bù"], ["很", "hěn"], ["也", "yě"], ["都", "dōu"], ["了", "le"],
    ["要", "yào"], ["想", "xiǎng"], ["去", "qù"], ["吗", "ma"], ["呢", "ne"],
  ];
  let B = null;

  function bankTile(text, pinyin, cls = "") {
    const b = el("button", "bank-tile" + ([...text].length > 1 ? " wide" : "") + cls);
    b.append(el("span", "bank-py", pinyin || ""), el("span", "bank-text hanzi", text));
    b.dataset.text = text;
    b.onclick = () => addTile(text);
    return b;
  }

  /** 标出用过的卡片：正在这句话里的变黄并显示次数；之前造好的句子里用过的打 ✓ */
  function markBank() {
    const count = new Map();
    B.tiles.forEach((t) => count.set(t, (count.get(t) || 0) + 1));
    document.querySelectorAll("#build .bank-tile[data-text]").forEach((b) => {
      const n = count.get(b.dataset.text) || 0;
      b.classList.toggle("in-use", n > 0);
      if (n > 1) b.dataset.count = "×" + n; else delete b.dataset.count;
      b.classList.toggle("used-before", B.used.has(b.dataset.text));
    });
  }

  function startBuild(items, trail = S ? S.trail : []) {
    B = { items: [...items], tiles: [], used: new Set() }; // used：这一关已造好的句子里用过的卡片
    const bank = $("#bank");
    bank.innerHTML = "";
    B.items.forEach((it) => bank.append(bankTile(it.text, it.pinyin)));
    // 小帮手：去掉本关已经有的字，分区显示
    const own = new Set(B.items.map((it) => it.text));
    const helpers = $("#helpers");
    helpers.innerHTML = "";
    HELPERS.filter(([t]) => !own.has(t)).forEach(([t, py]) => helpers.append(bankTile(t, py, " helper-tile")));
    $("#helpers-head").hidden = !helpers.children.length;
    const punct = $("#punct");
    punct.innerHTML = "";
    PUNCT.forEach((p) => {
      const b = el("button", "bank-tile punct-tile hanzi", p);
      b.onclick = () => addTile(p);
      punct.append(b);
    });
    $("#my-sentences").innerHTML = "";
    renderSentence();
    renderCrumbs("build", [...trail, { label: "第二关：造句" }]);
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
    markBank();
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
    B.tiles.forEach((t) => B.used.add(t));
    B.tiles = [];
    renderSentence();
  }

  $("#btn-next").onclick = () => startBuild(S.items);
  // 闪卡做到一半也可以直接去造句（用这一关全部的字词）
  $("#btn-skip-build").onclick = () => {
    if (!S) return;
    S.stopped = true; // 刚答完题时还有“下一张”的定时器，标记后它不会再跳回闪卡/结果页
    startBuild(S.items, S.trail);
  };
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
    renderCrumbs("wall", [{ label: "🏆 我学会的" }]);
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
  $("#btn-home2").onclick = renderHome;
  $("#btn-again").onclick = () => startSession(S.items, S.trail);
  $("#btn-missed").onclick = () => startSession(S.items.filter((it) => S.missed.has(it.key)), [...S.trail.filter((p) => p.label !== "💪 练习不会的"), { label: "💪 练习不会的" }]);
  $("#btn-review").onclick = () => startSession(reviewList(), [{ label: "🔁 复习" }]);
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
