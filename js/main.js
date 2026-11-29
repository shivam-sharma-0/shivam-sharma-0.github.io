const root = document.documentElement;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
root.classList.add("js");

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const pick = list => list[Math.floor(Math.random() * list.length)];
const hex = () => Math.random().toString(16).slice(2, 6);
const escapeHtml = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
  if (text) el.textContent = text;
  return el;
}

function whileVisible(el, iterate, threshold = 0.15) {
  let inView = false;
  let generation = 0;
  const shouldRun = () => inView && !document.hidden;
  const start = async () => {
    const id = ++generation;
    const alive = () => id === generation && shouldRun();
    while (alive()) await iterate(alive);
  };
  const update = () => {
    if (shouldRun()) start();
    else generation++;
  };
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === inView) return;
    inView = entry.isIntersecting;
    update();
  }, { threshold }).observe(el);
  document.addEventListener("visibilitychange", update);
}

function onceVisible(el, run) {
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    run();
  }, { threshold: 0.4 }).observe(el);
}

function travel(dot, points, duration, alive) {
  const segments = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1];
    const [x2, y2] = points[i];
    const length = Math.hypot(x2 - x1, y2 - y1);
    segments.push({ x1, y1, x2, y2, length, start: total });
    total += length;
  }
  return new Promise(resolve => {
    const begin = performance.now();
    dot.style.opacity = "1";
    const frame = now => {
      if (!alive()) {
        dot.style.opacity = "0";
        resolve();
        return;
      }
      const t = Math.min(1, (now - begin) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const distance = eased * total;
      const seg = segments.find(s => distance <= s.start + s.length) || segments[segments.length - 1];
      const k = seg.length ? (distance - seg.start) / seg.length : 1;
      dot.setAttribute("cx", seg.x1 + (seg.x2 - seg.x1) * k);
      dot.setAttribute("cy", seg.y1 + (seg.y2 - seg.y1) * k);
      if (t < 1) requestAnimationFrame(frame);
      else {
        dot.style.opacity = "0";
        resolve();
      }
    };
    requestAnimationFrame(frame);
  });
}

function tokenizeJava(source) {
  const pattern = /(@\w+)|("(?:[^"\\]|\\.)*")|\b(private|final|public|new|throws|try|return|finally|if|else|void|null|var)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Z]\w*)\b|\b([a-z]\w*)(?=\()/g;
  const kinds = ["ann", "str", "kw", "num", "type", "fn"];
  const segments = [];
  let last = 0;
  let match;
  while ((match = pattern.exec(source))) {
    if (match.index > last) segments.push({ text: source.slice(last, match.index) });
    segments.push({ text: match[0], kind: kinds[match.slice(1).findIndex(Boolean)] });
    last = pattern.lastIndex;
  }
  if (last < source.length) segments.push({ text: source.slice(last) });
  return segments;
}

function renderSegments(segments, limit = Infinity) {
  let html = "";
  let used = 0;
  for (const seg of segments) {
    if (used >= limit) break;
    const text = seg.text.slice(0, limit - used);
    used += text.length;
    html += seg.kind ? `<span class="tok-${seg.kind}">${escapeHtml(text)}</span>` : escapeHtml(text);
  }
  return html;
}

function initTheme() {
  const button = $("#theme-toggle");
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const current = () => root.dataset.theme || (media.matches ? "dark" : "light");
  const sync = () => {
    const isDark = current() === "dark";
    button.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
    $$('meta[name="theme-color"]').forEach(meta => meta.setAttribute("content", isDark ? "#09090B" : "#F4F3EE"));
  };
  button.addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) {}
    sync();
  });
  media.addEventListener("change", sync);
  sync();
}

function initAvatar() {
  const mark = $("#brand-mark");
  const photo = $(".brand__photo", mark);
  if (!photo) return;
  const show = () => { if (photo.naturalWidth) mark.classList.add("has-photo"); };
  if (photo.complete) show();
  else photo.addEventListener("load", show);
  photo.addEventListener("error", () => photo.remove());
}

function initNav() {
  const nav = $(".nav");
  const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const links = new Map($$(".nav__links a").map(a => [a.getAttribute("href").slice(1), a]));
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      links.forEach(a => a.classList.remove("is-active"));
      links.get(entry.target.id)?.classList.add("is-active");
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  links.forEach((_, id) => {
    const section = document.getElementById(id);
    if (section) observer.observe(section);
  });
}

function initReveal() {
  const items = $$("[data-reveal]");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    items.forEach(el => el.classList.add("is-in"));
    return;
  }
  $$(".bento").forEach(bento => {
    $$(":scope > [data-reveal]", bento).forEach((tile, i) => {
      tile.style.transitionDelay = `${Math.min(i, 6) * 70}ms`;
      tile.addEventListener("transitionend", () => { tile.style.transitionDelay = ""; }, { once: true });
    });
  });
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      observer.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
  items.forEach(el => observer.observe(el));
}

function initSpotlight() {
  if (!window.matchMedia("(hover: hover)").matches) return;
  $$(".tile").forEach(tile => {
    tile.addEventListener("pointermove", event => {
      const rect = tile.getBoundingClientRect();
      tile.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      tile.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });
}

function initCountUp() {
  $$("[data-count]").forEach(el => {
    const target = parseFloat(el.dataset.count);
    const decimals = parseInt(el.dataset.decimals || "0", 10);
    const prefix = el.dataset.prefix || "";
    const suffix = el.dataset.suffix || "";
    const format = value => `${prefix}${value.toFixed(decimals)}${suffix}`;
    if (reduceMotion) return;
    el.textContent = format(0);
    onceVisible(el, () => {
      const begin = performance.now();
      const duration = 1400;
      const frame = now => {
        const t = Math.min(1, (now - begin) / duration);
        el.textContent = format(target * (1 - Math.pow(1 - t, 3)));
        if (t < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  });
}

function initProfile() {
  const tile = $("#profile");
  if (!tile) return;
  const code = $("#profile-code");
  const lines = $$("#profile-out li");
  const segments = tokenizeJava(code.textContent);
  const total = segments.reduce((sum, s) => sum + s.text.length, 0);
  const caret = '<span class="caret"></span>';
  if (reduceMotion) {
    code.innerHTML = renderSegments(segments);
    return;
  }
  whileVisible(tile, async alive => {
    lines.forEach(li => li.classList.add("is-hidden"));
    for (let n = 0; n <= total && alive(); n += 2) {
      code.innerHTML = renderSegments(segments, n) + caret;
      await wait(code.textContent.endsWith("\n") ? 120 : 26);
    }
    if (!alive()) return;
    code.innerHTML = renderSegments(segments) + caret;
    for (const li of lines) {
      await wait(650);
      if (!alive()) return;
      li.classList.remove("is-hidden");
    }
    await wait(6000);
  }, 0.3);
}

function initPlants() {
  const wrap = $("#plants");
  if (!wrap) return;
  for (let i = 0; i < 30; i++) wrap.append(document.createElement("i"));
  const dots = $$("i", wrap);
  if (reduceMotion) {
    [3, 11, 18, 26].forEach(i => dots[i].classList.add("is-ok"));
    return;
  }
  whileVisible(wrap, async () => {
    const dot = pick(dots);
    dot.classList.add("is-cmd");
    setTimeout(() => { dot.classList.replace("is-cmd", "is-ok"); }, 600);
    setTimeout(() => { dot.classList.remove("is-ok"); }, 1700);
    await wait(240);
  });
}

function initMarquee() {
  $$(".marquee__track").forEach(track => {
    [...track.children].forEach(item => {
      const clone = item.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      track.append(clone);
    });
  });
}

function initClock() {
  const el = $("#clock");
  if (!el) return;
  const format = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  const tick = () => { el.textContent = format.format(new Date()); };
  tick();
  setInterval(tick, 15000);
}

function initTopology() {
  const card = $("#topo");
  if (!card) return;
  const log = $("#topo-log");
  const central = $("#node-central", card);
  const plants = $$("[data-plant]", card);
  const packets = { cmd: $("#pkt-cmd", card), ack: $("#pkt-ack", card), rest: $("#pkt-rest", card) };
  const dropX = [74, 198, 322, 446];
  const down = i => [[260, 84], [260, 150], [dropX[i], 150], [dropX[i], 222]];
  const up = i => down(i).reverse();
  const commands = ["start bag counter", "start MRP printer"];
  const stages = ["Gate In", "Tare weight", "Packing In", "Gross weight", "Gate Out"];
  const addLine = (tag, message) => {
    const li = document.createElement("li");
    const tagEl = document.createElement("span");
    tagEl.className = `log__tag log__tag--${tag}`;
    tagEl.textContent = tag;
    const msgEl = document.createElement("span");
    msgEl.className = "log__msg";
    msgEl.textContent = message;
    li.append(tagEl, msgEl);
    log.append(li);
    while (log.children.length > 4) log.firstElementChild.remove();
  };
  const flash = (node, kind, ms = 900) => {
    node.classList.remove("is-cmd", "is-ok");
    node.classList.add(`is-${kind}`);
    setTimeout(() => node.classList.remove(`is-${kind}`), ms);
  };
  if (reduceMotion) {
    addLine("cmd", "PL-12 · start bag counter · id 7f3a");
    addLine("hw", "PL-12 · hardware ok");
    addLine("ack", "id 7f3a · UI shows the real result");
    addLine("rest", "PL-07 · stage → Gate In");
    return;
  }
  whileVisible(card, async alive => {
    const i = Math.floor(Math.random() * plants.length);
    const code = plants[i].dataset.plant;
    const id = hex();
    addLine("cmd", `${code} · ${pick(commands)} · id ${id}`);
    flash(central, "cmd");
    await travel(packets.cmd, down(i), 1500, alive);
    if (!alive()) return;
    flash(plants[i], "cmd", 700);
    await wait(650);
    addLine("hw", `${code} · hardware ok`);
    flash(plants[i], "ok");
    await travel(packets.ack, up(i), 1500, alive);
    if (!alive()) return;
    flash(central, "ok");
    addLine("ack", `id ${id} · UI shows the real result`);
    await wait(900);
    const j = (i + 1 + Math.floor(Math.random() * 3)) % plants.length;
    addLine("rest", `${plants[j].dataset.plant} · stage → ${pick(stages)}`);
    await travel(packets.rest, up(j), 1300, alive);
    await wait(1000);
  });
}

function initJourney() {
  const card = $("#journey");
  if (!card) return;
  const body = $(".journey__body", card);
  const items = $$(".journey__stages li", card);
  const now = $("#journey-now");
  const last = items.length - 1;
  const set = k => {
    body.style.setProperty("--p", k / last);
    items.forEach((li, idx) => {
      li.classList.toggle("is-done", idx < k);
      li.classList.toggle("is-current", idx === k);
    });
    now.textContent = `Stage ${k + 1} of ${items.length}`;
  };
  set(reduceMotion ? 3 : 0);
  if (reduceMotion) return;
  whileVisible(card, async alive => {
    for (let k = 0; k <= last && alive(); k++) {
      set(k);
      await wait(k === last ? 2600 : 1500);
    }
  });
}

function initBagCounter() {
  const viz = $("#bag-viz");
  if (!viz) return;
  const num = $("#bag-count");
  const cellsWrap = $("#bag-cells");
  const cells = $$("i", cellsWrap);
  const out = $("#bag-out");
  const batchSize = 50;
  let count = 0;
  let batches = 0;
  const render = buffered => {
    num.textContent = String(count).padStart(4, "0");
    const lit = Math.floor((buffered / batchSize) * cells.length);
    cells.forEach((cell, idx) => cell.classList.toggle("is-on", idx < lit));
  };
  if (reduceMotion) {
    count = 412;
    render(12);
    out.textContent = "batch 8 sent";
    return;
  }
  whileVisible(viz, async alive => {
    let buffered = 0;
    out.textContent = "counting…";
    out.classList.remove("is-sent");
    cellsWrap.classList.remove("is-sent");
    while (buffered < batchSize && alive()) {
      count = count >= 999 ? 0 : count + 1;
      buffered++;
      render(buffered);
      await wait(42);
    }
    if (!alive()) return;
    batches++;
    out.textContent = `batch ${batches} sent`;
    out.classList.add("is-sent");
    cellsWrap.classList.add("is-sent");
    await wait(1100);
  });
}

function initSequence() {
  const svg = $("#seq");
  if (!svg) return;
  const lanes = ["Operator UI", "Central", "Kafka", "Plant server", "Hardware"];
  const X = [52, 156, 260, 364, 468];
  const messages = [
    { step: 0, from: 0, to: 1, y: 88, label: "start counter" },
    { step: 0, note: 1, y: 114, label: "ID + future → map" },
    { step: 1, from: 1, to: 2, y: 160, label: "topic PL-12" },
    { step: 1, from: 2, to: 3, y: 188, label: "consume" },
    { step: 2, from: 3, to: 4, y: 224, label: "start" },
    { step: 2, from: 4, to: 3, y: 250, label: "ok", ret: true },
    { step: 3, from: 3, to: 2, y: 290, label: "result + ID" },
    { step: 3, from: 2, to: 1, y: 316, label: "reply" },
    { step: 4, from: 1, to: 0, y: 350, label: "real result" }
  ];
  const captions = [
    "Central gives the command an ID and waits for the result.",
    "The command goes to the plant's own Kafka topic.",
    "The plant server sends the command to the hardware.",
    "The result comes back on Kafka with the same ID.",
    "Central matches the ID and shows the real result. It waits 10 seconds at most."
  ];

  lanes.forEach((name, i) => {
    svg.append(svgEl("line", { class: "lifeline", x1: X[i], y1: 48, x2: X[i], y2: 364 }));
    svg.append(svgEl("rect", { class: "lane-box", x: X[i] - 47, y: 12, width: 94, height: 34, rx: 9 }));
    svg.append(svgEl("text", { class: "lane-name", x: X[i], y: 33.5, "text-anchor": "middle" }, name));
  });

  const groups = messages.map(m => {
    const g = svgEl("g", { class: `msg${m.ret ? " is-return" : ""}` });
    if (m.note !== undefined) {
      g.append(svgEl("rect", { class: "note-box", x: X[m.note] + 10, y: m.y - 13, width: 150, height: 26, rx: 7 }));
      g.append(svgEl("text", { x: X[m.note] + 85, y: m.y + 3.5, "text-anchor": "middle" }, m.label));
    } else {
      const dir = Math.sign(X[m.to] - X[m.from]);
      const x2 = X[m.to] - dir * 6;
      g.append(svgEl("line", { x1: X[m.from] + dir * 4, y1: m.y, x2, y2: m.y }));
      g.append(svgEl("polygon", { points: `${x2 + dir * 6},${m.y} ${x2 - dir * 2},${m.y - 4.5} ${x2 - dir * 2},${m.y + 4.5}` }));
      g.append(svgEl("text", { x: (X[m.from] + X[m.to]) / 2, y: m.y - 8, "text-anchor": "middle" }, m.label));
      m.path = [[X[m.from], m.y], [X[m.to], m.y]];
    }
    svg.append(g);
    return g;
  });

  const dot = svgEl("circle", { class: "seq-dot", r: 5, cx: X[0], cy: 88 });
  svg.append(dot);

  const caption = $("#rr-caption");
  const dotsWrap = $("#rr-dots");
  const playButton = $("#rr-play");
  const dots = captions.map((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rr__dot";
    b.setAttribute("aria-label", `Step ${i + 1}`);
    dotsWrap.append(b);
    return b;
  });
  let current = 0;
  let autoplay = !reduceMotion;
  let token = 0;

  const setStep = k => {
    current = k;
    groups.forEach((g, i) => {
      g.classList.toggle("is-active", messages[i].step === k);
      g.classList.toggle("is-future", messages[i].step > k);
    });
    dots.forEach((d, i) => d.classList.toggle("is-active", i === k));
    caption.textContent = `${k + 1}/5 · ${captions[k]}`;
  };
  const animateStep = async (k, alive) => {
    const id = ++token;
    const still = () => id === token && alive();
    for (const m of messages.filter(msg => msg.step === k && msg.path)) {
      if (!still()) return;
      await travel(dot, m.path, 750, still);
    }
  };
  const syncPlay = () => {
    playButton.textContent = autoplay ? "Pause" : "Play";
    playButton.setAttribute("aria-pressed", String(autoplay));
  };

  dots.forEach((d, k) => d.addEventListener("click", () => {
    autoplay = false;
    syncPlay();
    setStep(k);
    if (!reduceMotion) animateStep(k, () => true);
  }));
  playButton.addEventListener("click", () => {
    autoplay = !autoplay;
    syncPlay();
  });

  setStep(reduceMotion ? 4 : 0);
  syncPlay();
  if (reduceMotion) {
    playButton.hidden = true;
    return;
  }
  whileVisible(svg, async alive => {
    if (!autoplay) {
      await wait(300);
      return;
    }
    setStep(current);
    await animateStep(current, () => alive() && autoplay);
    await wait(1300);
    if (autoplay && alive()) setStep((current + 1) % captions.length);
  });
}

function initTabs() {
  const tabs = $$('.tab[role="tab"]');
  tabs.forEach(tab => tab.addEventListener("click", () => {
    tabs.forEach(t => {
      const selected = t === tab;
      t.setAttribute("aria-selected", String(selected));
      document.getElementById(t.getAttribute("aria-controls")).hidden = !selected;
    });
  }));
}

function initCode() {
  const code = $("#rr-code");
  if (!code) return;
  const html = renderSegments(tokenizeJava(code.textContent));
  code.innerHTML = html.split("\n").map(line => `<span class="ln">${line || " "}</span>`).join("");
}

function initAuction() {
  const card = $("#auction");
  if (!card) return;
  const list = $("#auc-list");
  const timer = $("#auc-timer");
  const timerWrap = $("#auc-timer-wrap");
  const toast = $("#auc-toast");
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  const start = [["Supplier A", 425000], ["Supplier B", 430000], ["Supplier C", 437500], ["Supplier D", 445000]];
  const bidOrder = ["Supplier C", "Supplier B", "Supplier D", "Supplier A"];
  const bidTimes = [3, 8, 13, 17];
  const step = 2500;
  const rowHeight = 56;
  const amounts = new Map();
  const rows = new Map();
  let remaining = 41;

  start.forEach(([name]) => {
    const li = document.createElement("li");
    li.className = "bid";
    li.innerHTML = '<span class="bid__rank"></span><span class="bid__name"></span><span class="bid__amt"></span>';
    $(".bid__name", li).textContent = name;
    list.append(li);
    rows.set(name, li);
  });

  const renderTimer = () => {
    const m = String(Math.floor(remaining / 60)).padStart(2, "0");
    const s = String(remaining % 60).padStart(2, "0");
    timer.textContent = `${m}:${s}`;
    timerWrap.classList.toggle("is-urgent", remaining <= 60 && !timerWrap.classList.contains("is-extended"));
  };
  const render = () => {
    [...amounts.entries()].sort((a, b) => a[1] - b[1]).forEach(([name, amount], rank) => {
      const row = rows.get(name);
      row.style.transform = `translateY(${rank * rowHeight}px)`;
      row.classList.toggle("is-leader", rank === 0);
      $(".bid__rank", row).textContent = `L${rank + 1}`;
      $(".bid__amt", row).textContent = money.format(amount);
    });
  };
  const reset = () => {
    start.forEach(([name, amount]) => amounts.set(name, amount));
    remaining = 41;
    timerWrap.classList.remove("is-extended");
    toast.classList.remove("is-on");
    render();
    renderTimer();
  };
  const bid = name => {
    amounts.set(name, Math.min(...amounts.values()) - step);
    const row = rows.get(name);
    row.classList.remove("is-new");
    void row.offsetWidth;
    row.classList.add("is-new");
    render();
    if (remaining <= 60) {
      remaining += 120;
      timerWrap.classList.add("is-extended");
      toast.classList.add("is-on");
      setTimeout(() => toast.classList.remove("is-on"), 3200);
      renderTimer();
    }
  };

  reset();
  if (reduceMotion) return;
  whileVisible(card, async alive => {
    reset();
    for (let t = 1; t <= 20 && alive(); t++) {
      await wait(1000);
      if (!alive()) return;
      remaining--;
      renderTimer();
      const index = bidTimes.indexOf(t);
      if (index >= 0) bid(bidOrder[index]);
    }
    await wait(1200);
  });
}

function initPipeline() {
  const card = $("#pipe");
  if (!card) return;
  const stages = $$(".pipe__stage", card);
  const checks = $$(".check", card);
  const gen = $("#pipe-gen");
  const waves = $("#pipe-waves");
  const genDefault = gen.textContent;
  const setStage = (active, doneUpTo = active - 1) => stages.forEach((stage, i) => {
    stage.classList.toggle("is-active", i === active);
    stage.classList.toggle("is-done", i <= doneUpTo && i !== active);
  });
  const setChecks = states => checks.forEach((c, i) => {
    c.classList.remove("is-run", "is-ok", "is-fail");
    if (states[i]) c.classList.add(`is-${states[i]}`);
  });
  const runWaves = mode => {
    waves.classList.remove("is-run", "is-full", "is-repair");
    void waves.offsetWidth;
    waves.classList.add(mode);
  };
  if (reduceMotion) {
    setStage(4);
    waves.classList.add("is-full");
    setChecks(["ok", "ok", "ok"]);
    return;
  }
  const runChecks = async (results, alive) => {
    const states = [null, null, null];
    for (let i = 0; i < results.length && alive(); i++) {
      states[i] = "run";
      setChecks(states);
      await wait(550);
      states[i] = results[i];
      setChecks(states);
    }
  };
  whileVisible(card, async alive => {
    gen.textContent = genDefault;
    waves.classList.remove("is-run", "is-full", "is-repair");
    setChecks([null, null, null]);
    setStage(0);
    await wait(1600);
    if (!alive()) return;
    setStage(1);
    await wait(1600);
    if (!alive()) return;
    setStage(2);
    runWaves("is-run");
    await wait(2200);
    if (!alive()) return;
    waves.classList.add("is-full");
    setStage(3);
    await runChecks(["ok", "ok", "fail"], alive);
    await wait(900);
    if (!alive()) return;
    setStage(2, 1);
    gen.textContent = "Fixing only the broken file";
    runWaves("is-repair");
    await wait(1800);
    if (!alive()) return;
    setStage(3);
    setChecks([null, null, null]);
    await runChecks(["ok", "ok", "ok"], alive);
    await wait(700);
    if (!alive()) return;
    setStage(4);
    await wait(2600);
  });
}

function initIsland() {
  const island = $("#island");
  if (!island) return;
  if (reduceMotion) {
    island.dataset.state = "ask";
    return;
  }
  const frames = [["idle", 1500], ["ask", 3400], ["idle", 1300], ["translate", 3600]];
  whileVisible(island.closest(".tile"), async alive => {
    for (const [state, ms] of frames) {
      if (!alive()) return;
      island.dataset.state = state;
      await wait(ms);
    }
  });
}

function initTerminal() {
  const term = $("#term");
  if (!term) return;
  const script = [
    { cmd: "git clone github.com/shivam-sharma-0/Rendra-2.0" },
    { out: "Cloning into 'Rendra-2.0'..." },
    { cmd: "git clone github.com/shivam-sharma-0/islet" },
    { out: "Cloning into 'islet'..." }
  ];
  const line = (text, isCmd) => isCmd ? `<span class="p">$</span> <span class="c">${escapeHtml(text)}</span>` : escapeHtml(text);
  const caret = '<span class="caret"></span>';
  if (reduceMotion) {
    term.innerHTML = script.map(s => line(s.cmd || s.out, Boolean(s.cmd))).join("\n");
    return;
  }
  whileVisible(term, async alive => {
    let done = [];
    for (const step of script) {
      if (!alive()) return;
      if (step.out) {
        await wait(500);
        done.push(line(step.out, false));
        term.innerHTML = done.join("\n") + "\n" + caret;
        await wait(700);
        continue;
      }
      for (let n = 1; n <= step.cmd.length && alive(); n++) {
        term.innerHTML = [...done, line(step.cmd.slice(0, n), true)].join("\n") + caret;
        await wait(38);
      }
      done.push(line(step.cmd, true));
    }
    term.innerHTML = [...done, `<span class="p">$</span> ${caret}`].join("\n");
    await wait(4000);
  }, 0.3);
}

function initCopyEmail() {
  const button = $("#copy-email");
  if (!button) return;
  const label = $("span", button);
  button.addEventListener("click", async () => {
    const email = button.dataset.email;
    try {
      await navigator.clipboard.writeText(email);
      label.textContent = "Copied";
      setTimeout(() => { label.textContent = "Copy email"; }, 1800);
    } catch (e) {
      window.location.href = `mailto:${email}`;
    }
  });
}

initTheme();
initAvatar();
initNav();
initReveal();
initSpotlight();
initCountUp();
initProfile();
initPlants();
initMarquee();
initClock();
initTopology();
initJourney();
initBagCounter();
initSequence();
initTabs();
initCode();
initAuction();
initPipeline();
initIsland();
initTerminal();
initCopyEmail();
