(() => {
  "use strict";
  const H = window.HanziStore;
  const $ = (s) => document.querySelector(s);
  const HAN = /\p{Script=Han}/u;
  const len = (s) => [...s].length;
  const isChar = (s) => len(s) === 1;
  const firstHan = (s) => [...s].find((c) => HAN.test(c));
  const hanOnly = (s) => [...s].filter((c) => HAN.test(c)).join("");
  /** 从任意文本里取出字/词：连续的汉字算一个，引号、标点、空格都当分隔符；去重保持顺序 */
  const tokensOf = (s) => [...new Set(s.match(/\p{Script=Han}+/gu) || [])];
  const splitWords = (s) => s.split(/[,，、;；\s]+/).map((x) => x.trim()).filter(Boolean);
  const toggleIn = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  /** 小工具：创建元素 */
  function el(tag, props = {}, children = []) {
    const e = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    });
    [].concat(children).forEach((c) => c != null && e.append(c));
    return e;
  }
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }
  function flashSaved() {
    const s = $("#save-status");
    s.textContent = "✓ 已保存，小朋友刷新页面即可看到";
    clearTimeout(flashSaved.t);
    flashSaved.t = setTimeout(() => (s.textContent = ""), 2500);
  }

  // ---------- 字库 + 词库 ----------
  /** 某个字/词在库里的数据（单字查字库，词语查词库） */
  const find = (k) => (isChar(k) ? H.getAllChars().get(k) : H.getAllWords().get(k));

  /**
   * 把一批字/词放进“我的字词库”（库里已有的跳过），自动填好拼音等。
   * 返回 { added: [新加的], noDict: [字典里查不到、需要手动补的] }
   */
  function addToLibrary(tokens) {
    const chars = H.getAllChars(), words = H.getAllWords();
    const newChars = tokens.filter((t) => isChar(t) && !chars.has(t));
    const newWords = tokens.filter((t) => !isChar(t) && !words.has(t));
    if (newChars.length) H.setCustom([...H.getCustom(), ...newChars.map((char) => ({ char }))]);
    if (newWords.length) H.setCustomWords([...H.getCustomWords(), ...newWords.map((word) => ({ word }))]);
    const added = [...newChars, ...newWords];
    return { added, noDict: added.filter((t) => (isChar(t) ? !H.lookup(t) : !H.suggestWord(t))) };
  }

  // ---------- 本周重点 ----------
  const weekly = () => H.getWeekly() || { week: H.weekId(), title: "本周重点", items: [], chars: [], words: [] };
  function saveWeekly(patch) {
    H.setWeekly(patch);
    flashSaved();
    renderAll();
  }
  const toggleWeekly = (k) => saveWeekly({ items: toggleIn(weekly().items, k) });

  function renderWeekly() {
    const saved = H.getWeekly();
    const w = weekly();
    const p = H.getProgress();

    $("#this-week").textContent = H.weekLabel(H.weekId());
    if (document.activeElement !== $("#weekly-title")) $("#weekly-title").value = w.title === "本周重点" ? "" : w.title;

    const stale = saved && saved.week !== H.weekId() && saved.items.length;
    $("#stale-banner").hidden = !stale;
    if (stale) $("#stale-text").textContent = `这是 ${H.weekLabel(saved.week)} 设置的重点，小朋友目前仍在练习这一组。`;

    $("#weekly-count").textContent = w.items.length ? `${w.chars.length} 个字 · ${w.words.length} 个词` : "";
    const box = $("#weekly-chips");
    box.innerHTML = "";
    if (!w.items.length) {
      box.append(el("span", { class: "chips-empty", text: "还没有选。在下面的输入框里一次输入多个字或词，或从字库、词库里点选。" }));
      return;
    }
    w.items.forEach((k) => {
      box.append(el("span", {
        class: "chip" + (isChar(k) ? "" : " word") + (H.isMastered(k, p) ? " mastered" : ""),
        title: find(k)?.pinyin || "",
      }, [k, el("button", { type: "button", title: "移出", "aria-label": `移出 ${k}`, text: "×", onclick: () => toggleWeekly(k) })]));
    });
  }

  $("#weekly-title").addEventListener("change", (e) => saveWeekly({ title: e.target.value.trim() || "本周重点" }));

  $("#quick-add").onsubmit = (e) => {
    e.preventDefault();
    const tokens = tokensOf($("#quick-input").value);
    if (!tokens.length) return toast("请输入字或词");
    const { added, noDict } = addToLibrary(tokens);
    saveWeekly({ items: [...weekly().items, ...tokens] });
    $("#quick-input").value = "";
    const notes = [`已加入 ${tokens.length} 个：${tokens.filter(isChar).length} 个字、${tokens.filter((t) => !isChar(t)).length} 个词。`];
    if (added.length) notes.push(`「${added.join("、")}」原来不在库里，已放进“我的字词库”并自动填好拼音，可在下面修改或加例句。`);
    if (noDict.length) notes.push(`「${noDict.join("、")}」字典里查不到，请手动填写拼音。`);
    $("#quick-note").textContent = notes.join(" ");
  };
  $("#btn-clear-weekly").onclick = () => {
    if (weekly().items.length && confirm("清空本周重点？（不会影响学习记录）")) saveWeekly({ items: [] });
  };
  $("#btn-carry").onclick = () => saveWeekly({});

  // ---------- 字库 / 词库挑选 ----------
  function renderGroups(box, groups) {
    const p = H.getProgress();
    const selected = weekly().items;
    box.innerHTML = "";
    if (!groups.length) return box.append(el("p", { class: "muted", text: "还没有内容。" }));
    groups.forEach((g) => {
      const allOn = g.items.length && g.items.every((it) => selected.includes(it.key));
      const head = el("div", { class: "lib-group-head" }, [
        el("h3", { text: g.name }),
        el("span", { class: "count", text: `${g.items.length} 个` }),
        el("button", {
          class: "btn small", type: "button", text: allOn ? "取消本组" : "全选本组",
          onclick: () => {
            const keys = g.items.map((it) => it.key);
            saveWeekly({ items: allOn ? selected.filter((k) => !keys.includes(k)) : [...selected, ...keys] });
          },
        }),
      ]);
      const grid = el("div", { class: "lib-grid" });
      g.items.forEach((it) => {
        const on = selected.includes(it.key);
        grid.append(el("button", {
          class: "lib-tile" + (isChar(it.key) ? "" : " word") + (on ? " on" : ""), type: "button",
          title: it.title, "aria-pressed": String(on),
          onclick: () => toggleWeekly(it.key),
        }, [it.key, H.isMastered(it.key, p) ? el("span", { class: "m", text: "✓" }) : null]));
      });
      box.append(el("div", { class: "lib-group" }, [head, grid]));
    });
  }

  /** 字库 + 词库的所有分组，用下拉菜单选择，一次只显示一组 */
  let libChoice = sessionStorage.getItem("hanzi-lib-choice") || "";
  function libraryGroups() {
    const chars = H.getLessons().map((l, i) => ({
      id: "c" + i, kind: "字库", name: l.name,
      items: l.chars.map((c) => ({ key: c.char, title: [c.pinyin, c.words.join("、")].filter(Boolean).join("  ") })),
    }));
    const words = H.getWordLessons().map((l, i) => ({
      id: "w" + i, kind: "词库", name: l.name,
      items: l.words.map((x) => ({ key: x.word, title: [x.pinyin, x.sentence].filter(Boolean).join("  ") })),
    }));
    return [...chars, ...words];
  }

  function renderLibrary() {
    const groups = libraryGroups();
    const selected = new Set(weekly().items);
    const sel = $("#lib-select");
    sel.innerHTML = "";
    ["字库", "词库"].forEach((kind) => {
      const gs = groups.filter((g) => g.kind === kind);
      if (!gs.length) return;
      const og = el("optgroup", { label: kind === "字库" ? "🔤 字库" : "📝 词库" });
      gs.forEach((g) => {
        const n = g.items.filter((it) => selected.has(it.key)).length;
        og.append(el("option", { value: g.id, text: `${g.name}（${g.items.length} 个${n ? `，已选 ${n}` : ""}）` }));
      });
      sel.append(og);
    });
    if (!groups.some((g) => g.id === libChoice)) libChoice = groups[0]?.id || "";
    sel.value = libChoice;
    renderGroups($("#library"), groups.filter((g) => g.id === libChoice));
  }
  $("#lib-select").onchange = (e) => {
    libChoice = e.target.value;
    sessionStorage.setItem("hanzi-lib-choice", libChoice);
    renderLibrary();
  };

  // ---------- 造句记录 ----------
  let showAllSentences = false;
  function renderSentences() {
    const list = H.getSentences().slice().reverse();
    $("#sentence-count").textContent = list.length ? `${list.length} 句` : "";
    const box = $("#sentence-list");
    box.innerHTML = "";
    if (!list.length) return box.append(el("p", { class: "muted", text: "还没有。小朋友玩完一关闪卡后，点“继续”就可以造句。" }));
    const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    (showAllSentences ? list : list.slice(0, 10)).forEach((x) => {
      box.append(el("div", { class: "sentence-row" }, [
        el("span", { class: "when", text: fmt(x.at) }),
        el("span", { class: "text", text: x.text }),
        el("span", { class: "tiles", title: "用到的卡片" }, (x.tiles || []).filter((t) => !/^[，。？！]$/.test(t)).map((t) => el("span", { text: t }))),
        el("button", {
          class: "btn icon", type: "button", title: "删除", "aria-label": `删除 ${x.text}`, text: "🗑",
          onclick: () => { H.removeSentence(x.at); renderSentences(); },
        }),
      ]));
    });
    if (list.length > 10) {
      box.append(el("button", {
        class: "btn small sentence-more", type: "button", text: showAllSentences ? "收起" : `显示全部 ${list.length} 句`,
        onclick: () => { showAllSentences = !showAllSentences; renderSentences(); },
      }));
    }
  }

  // ---------- 考察情况 ----------
  const STATUS = {
    critical: { label: "需加强", order: 0 },
    warning: { label: "练习中", order: 1 },
    none: { label: "未练习", order: 2 },
    good: { label: "已学会", order: 3 },
  };
  function statusOf(s, mastered) {
    if (mastered) return "good";
    if (!s || !s.seen) return "none";
    if (s.seen >= 2 && s.known / s.seen < 0.6) return "critical";
    return "warning";
  }

  function renderWeekSelect() {
    const sel = $("#week-select");
    const cur = sel.value || H.weekId();
    const weeks = [...new Set([H.weekId(), ...H.getStatWeeks()])].sort().reverse();
    sel.innerHTML = "";
    weeks.forEach((id) => sel.append(el("option", { value: id, text: (id === H.weekId() ? "本周 " : "") + H.weekLabel(id) })));
    sel.value = weeks.includes(cur) ? cur : H.weekId();
  }

  function renderStats() {
    const weekSel = $("#week-select").value || H.weekId();
    const isCurrent = weekSel === H.weekId();
    const stats = H.getWeekStats(weekSel);
    const p = H.getProgress();
    const focus = isCurrent ? weekly().items : [];
    const focusSet = new Set(focus);

    // 本周：重点字词（含未练习）+ 其他练过的；往周：练过的
    const rows = [...new Set([...focus, ...Object.keys(stats)])].map((k) => {
      const s = stats[k];
      const mastered = H.isMastered(k, p);
      return { k, s, mastered, focus: focusSet.has(k), status: statusOf(s, mastered), pinyin: find(k)?.pinyin || "" };
    });
    const acc = (r) => (r.s?.seen ? r.s.known / r.s.seen : 1);
    rows.sort((a, b) => (b.focus - a.focus) || (STATUS[a.status].order - STATUS[b.status].order) || (acc(a) - acc(b)));

    const scope = isCurrent && focus.length ? rows.filter((r) => r.focus) : rows;
    const seen = scope.reduce((n, r) => n + (r.s?.seen || 0), 0);
    const known = scope.reduce((n, r) => n + (r.s?.known || 0), 0);
    const practiced = scope.filter((r) => r.s?.seen).length;
    const mastered = scope.filter((r) => r.mastered).length;
    const weak = scope.filter((r) => r.status === "critical").length;
    const scopeName = isCurrent && focus.length ? "重点字词" : "练过的字词";
    const tiles = [
      { label: `${scopeName}已学会`, value: `${mastered} / ${scope.length}`, sub: scope.length ? `${Math.round((mastered / scope.length) * 100)}%` : "—" },
      { label: `${scopeName}已练习`, value: `${practiced} / ${scope.length}`, sub: "至少翻过一次卡片" },
      { label: "翻卡次数", value: String(seen), sub: `其中认识 ${known} 次` },
      { label: "正确率", value: seen ? `${Math.round((known / seen) * 100)}%` : "—", sub: weak ? `❗ ${weak} 个需加强` : "没有需加强的" },
    ];
    const tb = $("#stat-tiles");
    tb.innerHTML = "";
    tiles.forEach((t) => tb.append(el("div", { class: "tile" }, [
      el("div", { class: "label", text: t.label }),
      el("div", { class: "value", text: t.value }),
      el("div", { class: "sub", text: t.sub }),
    ])));

    const body = $("#stats-body");
    body.innerHTML = "";
    if (!rows.length) {
      body.append(el("tr", {}, el("td", { class: "empty", colspan: "6", text: isCurrent ? "先在上面选好本周重点字词吧。" : "这一周没有练习记录。" })));
      return;
    }
    const showStar = rows.some((x) => !x.focus);
    rows.forEach((r) => {
      const a = r.s?.seen ? r.s.known / r.s.seen : null;
      const meter = a == null
        ? el("span", { class: "muted", text: "—" })
        : el("div", { class: "meter", title: `认识 ${r.s.known} 次 / 练习 ${r.s.seen} 次` }, [
            el("div", { class: "meter-track" }, el("div", { class: "meter-fill", style: `width:${Math.round(a * 100)}%` })),
            el("span", { class: "meter-val", text: `${Math.round(a * 100)}%` }),
          ]);
      body.append(el("tr", {}, [
        el("td", { class: "char" + (isChar(r.k) ? "" : " word") }, [r.k, r.focus && showStar ? el("span", { class: "star", title: "本周重点", text: "⭐" }) : null]),
        el("td", { text: r.pinyin }),
        el("td", { class: "num", text: String(r.s?.seen || 0) }),
        el("td", { class: "num", text: String(r.s?.known || 0) }),
        el("td", {}, meter),
        el("td", {}, el("span", { class: "status " + r.status }, [el("span", { class: "dot" }), STATUS[r.status].label])),
      ]));
    });
  }
  $("#week-select").onchange = renderStats;

  // ---------- 我的字词库：表格 ----------
  function renderItems() {
    const chars = H.getCustom(), words = H.getCustomWords();
    const inWeek = new Set(weekly().items);
    const body = $("#item-body");
    body.innerHTML = "";
    if (!chars.length && !words.length) {
      body.append(el("tr", {}, el("td", { class: "empty", colspan: "6", text: "还没有添加。在上面输入一个字或词试试。" })));
      return;
    }
    const after = (rerender) => { renderLibrary(); renderStats(); renderWeekly(); if (rerender) renderItems(); };
    const starBtn = (k) => el("button", {
      class: "star-toggle" + (inWeek.has(k) ? " on" : ""), type: "button", text: "⭐",
      title: inWeek.has(k) ? "移出本周重点" : "加入本周重点", onclick: () => toggleWeekly(k),
    });
    const delBtn = (k, remove) => el("button", {
      class: "btn icon", type: "button", title: "删除", "aria-label": `删除 ${k}`, text: "🗑",
      onclick: () => {
        if (!confirm(`删除「${k}」？`)) return;
        remove();
        if (inWeek.has(k)) H.setWeekly({ items: weekly().items.filter((x) => x !== k) });
        renderAll();
      },
    });

    chars.forEach((c, i) => {
      const update = (patch, rerender) => {
        const l = H.getCustom();
        Object.assign(l[i], patch);
        H.setCustom(l);
        toast(`已更新「${c.char}」`);
        after(rerender);
      };
      // 多音字：点读音切换，并换成该读音的常用词
      const d = H.lookup(c.char);
      const alts = d ? d.readings.filter((r, k) => k === 0 || r.words.length) : [];
      const altBox = alts.length > 1
        ? el("div", { class: "alt-readings" }, alts.map((r) => el("button", {
            class: "sg-chip" + (r.pinyin === c.pinyin ? " on" : ""), type: "button", text: r.pinyin,
            title: r.words.slice(0, 3).join("、"),
            onclick: () => update({ pinyin: r.pinyin, words: r.words.slice(0, 3) }, true),
          })))
        : null;
      body.append(el("tr", {}, [
        el("td", { class: "char" }, [c.char, el("span", { class: "kind", text: "字" })]),
        el("td", {}, [el("input", { type: "text", value: c.pinyin, placeholder: "拼音", onchange: (e) => update({ pinyin: e.target.value.trim() }) }), altBox]),
        el("td", {}, el("input", { type: "text", value: c.emoji, placeholder: "图标", maxlength: "12", onchange: (e) => update({ emoji: e.target.value.trim() }) })),
        el("td", {}, el("input", { type: "text", value: c.words.join("，"), placeholder: "组词，用逗号分开", onchange: (e) => update({ words: splitWords(e.target.value) }) })),
        el("td", {}, starBtn(c.char)),
        el("td", {}, delBtn(c.char, () => H.setCustom(H.getCustom().filter((x) => x.char !== c.char)))),
      ]));
    });

    words.forEach((w, i) => {
      const update = (patch) => {
        const l = H.getCustomWords();
        Object.assign(l[i], patch);
        H.setCustomWords(l);
        toast(`已更新「${w.word}」`);
        after();
      };
      body.append(el("tr", {}, [
        el("td", { class: "char word" }, [w.word, el("span", { class: "kind", text: "词" })]),
        el("td", {}, el("input", { type: "text", value: w.pinyin, placeholder: "拼音，空格分开", onchange: (e) => update({ pinyin: e.target.value.trim().replace(/\s+/g, " ") }) })),
        el("td", {}, el("input", { type: "text", value: w.emoji, placeholder: "图标", maxlength: "12", onchange: (e) => update({ emoji: e.target.value.trim() }) })),
        el("td", {}, el("input", { type: "text", value: w.sentence, placeholder: "例句（可选）", onchange: (e) => update({ sentence: e.target.value.trim() }) })),
        el("td", {}, starBtn(w.word)),
        el("td", {}, delBtn(w.word, () => H.setCustomWords(H.getCustomWords().filter((x) => x.word !== w.word)))),
      ]));
    });
  }

  // ---------- 我的字词库：添加表单（自动判断是字还是词，实时填好） ----------
  const ff = { text: $("#ff-text"), pinyin: $("#ff-pinyin"), emoji: $("#ff-emoji"), extra: $("#ff-extra") };
  const current = () => hanOnly(ff.text.value);

  /** forceReading：单字时家长点了某个读音，强制换成该读音的拼音和组词 */
  function autoFill(forceReading) {
    const t = current();
    const single = isChar(t);
    ff.extra.placeholder = !t ? "组词 / 例句" : single ? "组词，用逗号分开：喝水，水果" : "例句（可选）：老师教我们写字。";
    let s = null;
    if (t && !find(t)) {
      if (single) {
        const c = H.suggest(t, forceReading);
        if (c) s = { pinyin: c.pinyin, emoji: c.emoji, extra: c.words.join("，") };
      } else {
        const w = H.suggestWord(t);
        if (w) s = { pinyin: w.pinyin, emoji: w.emoji, extra: "" };
      }
    }
    ["pinyin", "emoji", "extra"].forEach((k) => {
      if (k === "emoji" && forceReading) return;
      if (forceReading || !ff[k].dataset.dirty) { ff[k].value = s ? s[k] : ""; delete ff[k].dataset.dirty; }
    });
    renderSuggest();
  }

  function renderSuggest() {
    const box = $("#ff-suggest");
    const raw = ff.text.value;
    const t = current();
    box.innerHTML = "";
    box.hidden = !t;
    if (!t) return;
    const msg = (m) => box.append(el("div", { class: "sg-row" }, el("span", { class: "sg-label", text: m })));
    if (tokensOf(raw).length > 1) return msg(`识别到 ${tokensOf(raw).length} 个字/词：${tokensOf(raw).join("、")}。点“添加”会一起加入，拼音自动填好。`);
    if (find(t)) return msg(`「${t}」已经在库里了${weekly().items.includes(t) ? "，也已在本周重点里" : "，点“添加”可以直接加入本周重点"}。`);

    if (isChar(t)) {
      const d = H.lookup(t);
      if (!d) return msg("字典里没有这个字，请手动填写拼音和组词。");
      const readings = d.readings.filter((r, k) => k === 0 || r.words.length);
      const curPy = ff.pinyin.value.trim();
      if (readings.length > 1) {
        box.append(el("div", { class: "sg-row" }, [
          el("span", { class: "sg-label", text: "多音字" }),
          ...readings.map((r) => el("button", {
            class: "sg-chip" + (r.pinyin === curPy ? " on" : ""), type: "button", text: r.pinyin,
            onclick: () => autoFill(r.pinyin),
          })),
        ]));
      }
      const cur = d.readings.find((r) => r.pinyin === curPy) || d.readings[0];
      if (cur.words.length) {
        const chosen = splitWords(ff.extra.value);
        box.append(el("div", { class: "sg-row" }, [
          el("span", { class: "sg-label", text: "常用词" }),
          ...cur.words.map((w) => el("button", {
            class: "sg-chip word" + (chosen.includes(w) ? " on" : ""), type: "button", text: w,
            title: chosen.includes(w) ? "点击取消" : "点击加入",
            onclick: () => {
              ff.extra.value = toggleIn(splitWords(ff.extra.value), w).join("，");
              ff.extra.dataset.dirty = "1";
              renderSuggest();
            },
          })),
        ]));
      }
      return;
    }

    // 词语：列出词里每个多音字的读音，点一下替换那个字的拼音
    if (!H.suggestWord(t)) return msg("有字典里没有的字，请手动填写拼音。");
    const chars = [...t];
    const syl = ff.pinyin.value.trim().split(/\s+/);
    let any = false;
    chars.forEach((ch, i) => {
      const rs = (H.lookup(ch)?.readings || []).filter((r, k) => k === 0 || r.words.length);
      if (rs.length < 2) return;
      any = true;
      box.append(el("div", { class: "sg-row" }, [
        el("span", { class: "sg-label", text: `「${ch}」多音` }),
        ...rs.map((r) => el("button", {
          class: "sg-chip" + (syl[i] === r.pinyin ? " on" : ""), type: "button", text: r.pinyin,
          title: r.words.slice(0, 3).join("、"),
          onclick: () => {
            const cur = ff.pinyin.value.trim().split(/\s+/);
            while (cur.length < chars.length) cur.push("");
            cur[i] = r.pinyin;
            ff.pinyin.value = cur.join(" ");
            ff.pinyin.dataset.dirty = "1";
            renderSuggest();
          },
        })),
      ]));
    });
    msg(any ? "已按这个词的常用读法填好；如果读错了，点上面的读音修改。" : "拼音已按词典自动填好。");
  }

  ff.text.addEventListener("input", (e) => { if (!e.isComposing) autoFill(); });
  ff.text.addEventListener("compositionend", () => autoFill());
  ["pinyin", "emoji", "extra"].forEach((k) => ff[k].addEventListener("input", () => {
    ff[k].dataset.dirty = "1";
    if (k !== "emoji") renderSuggest();
  }));

  $("#item-form").onsubmit = (e) => {
    e.preventDefault();
    const tokens = tokensOf(ff.text.value);
    if (!tokens.length) return toast("请输入字或词");
    const toWeekly = $("#ff-weekly").checked;

    if (tokens.length > 1) {
      // 一次输入了多个：全部自动填好
      const { added } = addToLibrary(tokens);
      toast(`已添加 ${added.length} 个` + (added.length < tokens.length ? `（${tokens.length - added.length} 个原来就在库里）` : ""));
    } else {
      const t = tokens[0];
      if (find(t)) {
        if (!toWeekly) return toast(`「${t}」已经在库里了`);
      } else if (isChar(t)) {
        H.setCustom([...H.getCustom(), { char: t, pinyin: ff.pinyin.value.trim(), words: splitWords(ff.extra.value), emoji: ff.emoji.value.trim() }]);
        toast(`已添加「${t}」`);
      } else {
        H.setCustomWords([...H.getCustomWords(), { word: t, pinyin: ff.pinyin.value.trim().replace(/\s+/g, " "), emoji: ff.emoji.value.trim(), sentence: ff.extra.value.trim() }]);
        toast(`已添加「${t}」`);
      }
    }
    if (toWeekly) H.setWeekly({ items: [...weekly().items, ...tokens] });

    ["text", "pinyin", "emoji", "extra"].forEach((k) => { ff[k].value = ""; delete ff[k].dataset.dirty; });
    autoFill();
    ff.text.focus();
    if (toWeekly) flashSaved();
    renderAll();
  };

  // 一键补全：给“我的字词库”里空着的拼音 / 图标 / 组词填上字典建议（已填写的不动）
  $("#btn-autofill").onclick = () => {
    let n = 0;
    const chars = H.getCustom().map((c) => {
      const s = H.suggest(c.char, c.pinyin);
      if (!s) return c;
      const out = { ...c, pinyin: c.pinyin || s.pinyin, emoji: c.emoji || s.emoji };
      if (!out.words.length) out.words = H.suggest(c.char, out.pinyin).words;
      if (JSON.stringify(out) !== JSON.stringify(c)) n++;
      return out;
    });
    const words = H.getCustomWords().map((w) => {
      const s = H.suggestWord(w.word);
      if (!s) return w;
      const out = { ...w, pinyin: w.pinyin || s.pinyin, emoji: w.emoji || s.emoji };
      if (JSON.stringify(out) !== JSON.stringify(w)) n++;
      return out;
    });
    H.setCustom(chars);
    H.setCustomWords(words);
    toast(n ? `已补全 ${n} 个` : "没有需要补全的空白项");
    renderAll();
  };

  // ---------- 发音设置 ----------
  const V = window.HanziVoice;
  const langName = (lang) => {
    const l = (lang || "").replace("_", "-");
    return /^zh-CN|^cmn/i.test(l) ? "普通话·大陆" : /^zh-TW/i.test(l) ? "普通话·台湾" : /^zh-HK|yue/i.test(l) ? "粤语" : l;
  };
  function renderVoice() {
    const sel = $("#voice-select");
    const list = V.list();
    const { voiceURI, rate } = V.getSettings();
    const best = list[0];
    sel.innerHTML = "";
    if (!V.supported || !list.length) {
      sel.append(el("option", { value: "", text: V.supported ? "这台设备没有中文语音" : "这个浏览器不支持朗读" }));
      $("#voice-warn").textContent = "没有找到中文语音，请看下面的说明下载。";
    } else {
      sel.append(el("option", { value: "", text: `自动选择（推荐）：${best.name}` }));
      list.forEach((v) => {
        const tags = [langName(v.lang)];
        if (v === best) tags.push("⭐ 音质最好");
        if (V.isNovelty(v)) tags.push("趣味音，不推荐");
        if (!v.localService) tags.push("需联网");
        if (V.isFailed(v)) tags.push("刚才没读出来");
        sel.append(el("option", { value: v.voiceURI, text: `${v.name}（${tags.join("，")}）` }));
      });
      sel.value = list.some((v) => v.voiceURI === voiceURI) ? voiceURI : "";
      const cur = V.current();
      const warn = [];
      if (V.isNovelty(cur)) warn.push("现在选的是趣味音，发音会很怪，建议换成“自动选择”。");
      if (/^zh-HK|yue/i.test(cur.lang)) warn.push("现在选的是粤语语音。");
      if (V.score(cur) < 40) warn.push("这台设备上的中文语音音质一般，可以按下面的说明下载更自然的语音。");
      $("#voice-warn").textContent = warn.join(" ");
      $("#voice-current").textContent = `正在使用：${cur.name}`;
    }
    const r = rate ?? V.DEFAULT_RATE;
    $("#voice-rate").value = r;
    $("#rate-val").textContent = r <= 0.65 ? `${r}（很慢）` : r <= 0.85 ? `${r}（慢，适合识字）` : r <= 1 ? `${r}（正常）` : `${r}（快）`;
  }
  /** 试听，并把朗读状态显示出来，方便家长知道为什么没声音 */
  const shortName = (v) => (v ? v.name.replace(/\s*[(（].*$/, "") : "默认语音");
  let silentTimer;
  function tryVoice(text) {
    const st = $("#voice-status");
    const set = (msg, cls = "") => { st.textContent = msg; st.className = "voice-status " + cls; };
    if (!V.supported) return set("⚠ 这个浏览器不支持朗读。请用 Chrome、Safari 或 Edge 打开 index.html（编辑器里的预览窗口通常不支持）。", "bad");
    clearTimeout(silentTimer);
    set("⏳ 准备朗读…");
    V.speak(text, {
      onStatus: (state, info) => {
        if (state === "start") {
          set(`🔊 正在朗读（${shortName(info)}）… 如果看到这句但听不到声音，请检查电脑音量或是否静音。`, "ok");
        } else if (state === "end") {
          set("✓ 读完了", "ok");
        } else if (state === "retry") {
          set(`⚠ “${shortName(info.from)}”读不出声音${info.from && !info.from.localService ? "（它需要联网，可能被网络拦截了）" : ""}，已自动换成“${shortName(info.to)}”重试…`, "bad");
          renderVoice();
        } else if (state === "error") {
          const why = {
            "not-allowed": "浏览器不允许播放声音，请在页面上点一下再试。",
            unsupported: "这个浏览器不支持朗读。",
            timeout: "语音一直没有开始。",
          }[info] || `出错了（${info}）。`;
          set(`⚠ 没有声音：${why} 可以在上面换一个语音，或按下面的说明下载语音。`, "bad");
          renderVoice();
        }
      },
    });
    // 什么回应都没有（个别浏览器既不开始也不报错）
    silentTimer = setTimeout(() => {
      if (st.textContent.startsWith("⏳")) set("⚠ 浏览器没有任何回应。请换一个语音试试，或者用 Chrome / Safari / Edge 直接打开 index.html。", "bad");
    }, 5000);
  }

  $("#voice-select").onchange = (e) => {
    V.setSettings({ voiceURI: e.target.value || null });
    renderVoice();
    tryVoice("你好，我是" + shortName(V.current()) + "。以前，以后。");
  };
  $("#voice-rate").oninput = (e) => { V.setSettings({ rate: Number(e.target.value) }); renderVoice(); };
  $("#voice-rate").onchange = () => tryVoice("以前，以后。");
  $("#voice-test-form").onsubmit = (e) => { e.preventDefault(); tryVoice($("#voice-test").value.trim() || "你好"); };
  V.onChange(renderVoice);
  renderVoice();

  // ---------- 数据 ----------
  $("#btn-export").onclick = () => {
    const blob = new Blob([JSON.stringify(H.exportAll(), null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `识字小乐园备份-${H.weekId()}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $("#import-file").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!confirm("导入会覆盖这台设备上的设置和学习记录，确定吗？")) return;
      H.importAll(data);
      toast("导入成功");
      renderAll();
    } catch (err) {
      alert("导入失败：" + err.message);
    }
  };
  $("#btn-demo").hidden = !H.hasDemo();
  $("#btn-demo").onclick = () => {
    const d = window.HANZI_DEMO || {};
    const n = d.weekly?.items?.length || 0;
    const cols = (d.collections || []).map((c) => c.name).join("、");
    if (!confirm(`载入示例：把「${d.weekly?.title || "示例"}」${n} 个字词设为本周重点` +
      (cols ? `，并加入合集 ${cols}（同名的合集不会被改）` : "") +
      `。缺少的字词会加进“我的字词库”。现在的本周重点会被替换，学习记录不受影响。继续吗？`)) return;
    H.loadDemo();
    flashSaved();
    toast("已载入示例数据");
    renderAll();
  };

  $("#btn-reset").onclick = () => {
    if (confirm("确定清空所有学习记录和考察统计吗？（本周重点和我的字词库会保留）")) {
      H.resetProgress();
      toast("学习记录已清空");
      renderAll();
    }
  };

  // ---------- 合集 ----------
  const sameItems = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  /** 本周重点是不是正好等于这个合集 */
  const isActive = (c) => sameItems(c.items, weekly().items) && weekly().items.length > 0;
  const countText = (items) => {
    const c = items.filter(isChar).length, w = items.length - c;
    return [c && `${c} 个字`, w && `${w} 个词`].filter(Boolean).join(" · ") || "空";
  };

  function renderCollectionSave() {
    const input = $("#collection-name");
    if (document.activeElement === input) return;
    const w = weekly();
    // 本周是从某个合集载入的 → 默认存回那个合集；否则建议下一个“第N周”
    const from = H.getCollections().find((c) => c.name === w.title);
    input.value = from ? from.name : H.suggestCollectionName();
  }

  function renderCollections() {
    renderCollectionSave();
    const list = H.getCollections();
    const p = H.getProgress();
    $("#collection-count").textContent = list.length ? `${list.length} 个` : "";
    const box = $("#collection-list");
    box.innerHTML = "";
    if (!list.length) {
      box.append(el("p", { class: "muted", text: "还没有合集。在上面设好本周重点后，点“💾 保存为合集”，比如存成“第1周”。" }));
      return;
    }
    list.forEach((c) => {
      const active = isActive(c);
      const mastered = c.items.filter((k) => H.isMastered(k, p)).length;
      const name = el("input", {
        type: "text", value: c.name, maxlength: "20", class: "collection-title", "aria-label": "合集名字",
        onchange: (e) => {
          const v = e.target.value.trim();
          if (!v) { e.target.value = c.name; return; }
          if (v !== c.name && H.getCollections().some((x) => x.name === v)) { toast(`已经有叫“${v}”的合集了`); e.target.value = c.name; return; }
          const wasTitle = weekly().title === c.name;
          H.updateCollection(c.id, { name: v });
          if (wasTitle) H.setWeekly({ title: v });
          toast(`已改名为“${v}”`);
          renderAll();
        },
      });
      const chips = el("div", { class: "collection-chips" }, c.items.slice(0, 16).map((k) =>
        el("span", { class: "mini-chip" + (isChar(k) ? "" : " word") + (H.isMastered(k, p) ? " mastered" : "") + (find(k) ? "" : " missing"), text: k, title: find(k)?.pinyin || "库里已没有这个字词" })));
      if (c.items.length > 16) chips.append(el("span", { class: "muted", text: `…共 ${c.items.length} 个` }));
      const buttons = el("div", { class: "row collection-actions" }, [
        el("button", {
          class: "btn primary small", type: "button", text: active ? "✓ 本周正在用" : "⭐ 设为本周重点", disabled: active ? "" : null,
          onclick: () => {
            const w = weekly();
            const unsaved = w.items.length && !H.getCollections().some((x) => sameItems(x.items, w.items));
            if (unsaved && !confirm(`本周重点里现在的 ${w.items.length} 个字词还没有保存成合集，确定换成“${c.name}”吗？`)) return;
            H.setWeekly({ items: c.items, title: c.name });
            flashSaved();
            toast(`本周重点已换成“${c.name}”`);
            renderAll();
          },
        }),
        el("button", {
          class: "btn small", type: "button", text: "⬆ 用本周内容更新",
          title: "把上面“本周重点”里现在的字词存进这个合集",
          onclick: () => {
            const items = weekly().items;
            if (!items.length) return toast("本周重点是空的");
            if (sameItems(items, c.items)) return toast("内容一样，不需要更新");
            if (!confirm(`用本周重点（${countText(items)}）覆盖“${c.name}”？`)) return;
            H.updateCollection(c.id, { items });
            toast(`已更新“${c.name}”`);
            renderAll();
          },
        }),
        el("button", {
          class: "btn small danger-ghost", type: "button", text: "删除",
          onclick: () => {
            if (!confirm(`删除合集“${c.name}”？（字词本身和学习记录不会删除）`)) return;
            H.removeCollection(c.id);
            toast(`已删除“${c.name}”`);
            renderAll();
          },
        }),
      ]);
      // 自己写的 el() 会把 disabled: null 设成字符串 "null"，这里手动处理
      buttons.querySelectorAll("[disabled='null']").forEach((b) => b.removeAttribute("disabled"));
      box.append(el("div", { class: "collection-card" + (active ? " active" : "") }, [
        el("div", { class: "collection-head" }, [
          name,
          el("span", { class: "muted", text: `${countText(c.items)} · 已学会 ${mastered}/${c.items.length}` }),
          active ? el("span", { class: "badge", text: "本周" }) : null,
        ]),
        chips,
        buttons,
      ]));
    });
  }

  $("#save-collection").onsubmit = (e) => {
    e.preventDefault();
    const items = weekly().items;
    if (!items.length) return toast("本周重点是空的，先加一些字词吧");
    const name = $("#collection-name").value.trim() || H.suggestCollectionName();
    const existing = H.getCollections().find((c) => c.name === name);
    if (existing && !sameItems(existing.items, items) && !confirm(`已经有“${name}”了，用本周重点覆盖它吗？`)) return;
    H.saveCollection(name, items);
    H.setWeekly({ title: name }); // 小朋友首页显示合集名
    $("#collection-name").blur();
    toast(`已保存为“${name}”`);
    renderAll();
  };

  function renderAll() {
    renderWeekly();
    renderCollections();
    renderLibrary();
    renderWeekSelect();
    renderStats();
    renderSentences();
    renderItems();
  }

  // 小朋友在另一个标签页玩 → 统计自动更新
  window.addEventListener("storage", renderAll);

  renderAll();
})();
