// Progressive enhancement for presentlab.org: menu dismissal, one-time hero edit,
// stale upcoming-event fallback between builds, viewport-aware animation, and film playback.
(() => {
  // 1. Play the home hero tracked-change animation once per browser session.
  try {
    if (sessionStorage.getItem("pl_hero")) {
      document.documentElement.classList.add("hero-seen");
    } else if (document.querySelector(".hero del")) {
      sessionStorage.setItem("pl_hero", "1");
    }
  } catch {}

  // 2. Mobile menu: close on outside click, link click, or Escape.
  document.addEventListener("click", (event) => {
    const menu = document.querySelector("details.menu[open]");
    if (menu && (!menu.contains(event.target) || event.target.closest("a"))) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const menu = document.querySelector("details.menu[open]");
    if (menu) {
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
  });

  // 3. Stale upcoming-event guard: if an event's UTC date has passed since the last build,
  //    move it out of "Coming up" and drop the "Coming up" label so visitors never see past dates there.
  const todayIso = new Date().toISOString().slice(0, 10);
  const stripComingUp = (row) => {
    const meta = row.querySelector(".n-meta");
    if (!meta) return;
    const cleaned = meta.textContent.replace(/^Coming up\.?\s*/, "").trim();
    if (cleaned) meta.textContent = cleaned;
    else meta.remove();
  };
  for (const row of document.querySelectorAll(".note")) {
    const time = row.querySelector(".n-when time[datetime]");
    const dt = time?.getAttribute("datetime") || "";
    if (dt.length !== 10 || dt >= todayIso) continue;
    stripComingUp(row);
    if (!row.classList.contains("note--next")) continue;
    row.classList.remove("note--next");
    row.querySelector(".dw")?.remove();
    const year = dt.slice(0, 4);
    const nextSec = row.closest("section.yr");
    const yrs = nextSec?.parentElement;
    if (yrs) {
      let yearSec = document.getElementById(`h-${year}`)?.closest("section.yr");
      if (!yearSec) {
        yearSec = document.createElement("section");
        yearSec.className = "yr";
        yearSec.setAttribute("aria-labelledby", `h-${year}`);
        yearSec.innerHTML = `<h2 id="h-${year}">${year}</h2><ol class="nlist"></ol>`;
        nextSec.after(yearSec);
      }
      yearSec.querySelector(".nlist")?.prepend(row);
      if (!nextSec.querySelector(".note")) nextSec.remove();
    }
  }

  // 4. Looping note animations: play only when in view, respecting reduced-motion and Save-Data.
  for (const figure of document.querySelectorAll(".anim")) {
    const animVideo = figure.querySelector("video");
    const animButton = figure.querySelector(".anim-toggle");
    let manualChoice = null;
    const syncLabel = () => {
      animButton.textContent = animVideo.paused ? "Play" : "Pause";
    };
    animVideo.addEventListener("play", syncLabel);
    animVideo.addEventListener("pause", syncLabel);
    animButton.addEventListener("click", () => {
      if (animVideo.paused) {
        manualChoice = "play";
        animVideo.play().catch(syncLabel);
      } else {
        manualChoice = "pause";
        animVideo.pause();
      }
    });
    animButton.hidden = false;
    const allowAuto =
      !matchMedia("(prefers-reduced-motion: reduce)").matches && !navigator.connection?.saveData;
    if (allowAuto && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (manualChoice === "pause") continue;
            if (entry.isIntersecting) animVideo.play().catch(syncLabel);
            else if (!animVideo.paused && manualChoice !== "play") animVideo.pause();
          }
        },
        { threshold: 0.2 },
      );
      observer.observe(animVideo);
    } else if (allowAuto) {
      animVideo.play().catch(syncLabel);
    }
    syncLabel();
  }

  // 5. Films: swap a poster, or the silent loop cut from the film, for native HTML5 video first,
  //    cookie-free embed if needed.
  const makeEmbed = (link) => {
    const frame = document.createElement("iframe");
    frame.src = link.dataset.embed;
    frame.title = link.getAttribute("aria-label") || "Film";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.className = "film-frame";
    return frame;
  };
  const playFilm = (link) => {
    if (link.dataset.video) {
      const video = document.createElement("video");
      const loop = link.closest(".anim")?.querySelector("video");
      if (loop) [video.width, video.height] = [loop.width, loop.height];
      else video.className = "film-frame";
      video.controls = true;
      video.playsInline = true;
      video.preload = "auto";
      if (link.dataset.poster) video.poster = link.dataset.poster;
      if (link.dataset.captions) {
        const captions = document.createElement("track");
        const french = link.closest("[lang]")?.lang === "fr";
        captions.kind = "captions";
        captions.srclang = french ? "fr" : "en";
        captions.label = french ? "Français" : "English";
        captions.src = link.dataset.captions;
        video.append(captions);
      }
      video.setAttribute("aria-label", link.getAttribute("aria-label") || "Film");
      if (link.dataset.embed) {
        video.addEventListener(
          "error",
          () => {
            video.replaceWith(makeEmbed(link));
          },
          { once: true },
        );
      }
      video.src = link.dataset.video;
      if (loop) {
        loop.closest(".anim").querySelector(".anim-toggle").remove();
        loop.replaceWith(video);
        link.remove();
      } else {
        link.replaceWith(video);
      }
      video.play().catch(() => {});
      video.focus();
      return;
    }
    if (link.dataset.embed) {
      const frame = makeEmbed(link);
      link.replaceWith(frame);
      frame.focus();
    }
  };
  document.addEventListener("click", (event) => {
    const jump = event.target.closest("a[data-film-jump]");
    if (jump) {
      const fig = document.getElementById(jump.dataset.filmJump);
      if (!fig) return;
      event.preventDefault();
      fig.scrollIntoView({ behavior: "smooth", block: "center" });
      const link = fig.querySelector("a[data-video], a[data-embed]");
      if (link) {
        playFilm(link);
        return;
      }
      const video = fig.querySelector("video");
      if (video) {
        video.play().catch(() => {});
        video.focus();
      }
      return;
    }
    const link = event.target.closest("a[data-video], a[data-embed]");
    if (!link) return;
    event.preventDefault();
    playFilm(link);
  });

  // 6. Footer institutional cutaway: cross-highlight rooms with practice links, navigate on
  //    room click, and animate signal flow only when in view (respecting reduced-motion).
  const cutaway = document.querySelector("[data-cutaway]");
  if (cutaway) {
    const foot = cutaway.closest("footer");
    const defaultWing = cutaway.dataset.currentWing || "";
    const wings = [...cutaway.querySelectorAll(".cutaway-wing")];
    const dims = [...cutaway.querySelectorAll(".cutaway-dim")];
    const linked = foot ? [...foot.querySelectorAll("a[data-wing]")] : [];

    const setActiveWing = (slug) => {
      const target = slug || defaultWing;
      wings.forEach((w) => w.classList.toggle("is-active", !!target && w.dataset.wing === target));
      dims.forEach((d) => d.classList.toggle("is-dimmed", !!target && d.dataset.dim !== target));
      linked.forEach((a) => a.classList.toggle("is-active", !!slug && a.dataset.wing === slug));
    };

    if (defaultWing) setActiveWing("");

    wings.forEach((w) => {
      w.addEventListener("mouseenter", () => setActiveWing(w.dataset.wing));
      w.addEventListener("click", () => {
        if (w.dataset.href) window.location.href = w.dataset.href;
      });
    });
    cutaway.querySelector(".cutaway-overlay")?.addEventListener("mouseleave", () => setActiveWing(""));

    linked.forEach((a) => {
      a.addEventListener("mouseenter", () => setActiveWing(a.dataset.wing));
      a.addEventListener("focus", () => setActiveWing(a.dataset.wing));
      a.addEventListener("mouseleave", () => setActiveWing(""));
      a.addEventListener("blur", () => setActiveWing(""));
    });

    const flow = cutaway.querySelector(".cutaway-flow");
    const dotsGroup = cutaway.querySelector(".cutaway-dots");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
    if (flow && dotsGroup && typeof flow.getTotalLength === "function" && !reduced) {
      const svgNS = "http://www.w3.org/2000/svg";
      dotsGroup.textContent = "";
      const dots = Array.from({ length: 7 }, (_, i) => {
        const c = document.createElementNS(svgNS, "circle");
        c.setAttribute("class", "cutaway-dot");
        c.setAttribute("r", i % 2 === 0 ? "5" : "3.6");
        dotsGroup.appendChild(c);
        return { el: c, offset: i / 7 };
      });

      const totalLen = flow.getTotalLength();
      let phase = 0;
      let rafId = 0;
      let inView = false;

      const placeDots = () => {
        for (const d of dots) {
          const p = flow.getPointAtLength(((phase + d.offset) % 1) * totalLen);
          d.el.setAttribute("cx", p.x.toFixed(1));
          d.el.setAttribute("cy", p.y.toFixed(1));
        }
      };
      placeDots();

      const renderFrame = () => {
        rafId = 0;
        if (!inView || document.hidden) return;
        phase = (phase + 0.0012) % 1;
        placeDots();
        rafId = requestAnimationFrame(renderFrame);
      };

      const syncPlay = () => {
        if (inView && !document.hidden && !rafId) rafId = requestAnimationFrame(renderFrame);
        else if ((!inView || document.hidden) && rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(
          (entries) => {
            inView = entries.some((e) => e.isIntersecting);
            syncPlay();
          },
          { threshold: 0.05 },
        );
        observer.observe(cutaway);
      } else {
        inView = true;
        syncPlay();
      }
      document.addEventListener("visibilitychange", syncPlay);
    }
  }

  // 7. Seasonal advent doors (partials/advent.njk). Shown from 1 December to data-until, by the date
  //    in Abuja. Doors before today stand open; today's door opens on a click and stays open in this
  //    browser; later doors give a small shake. ?advent=YYYY-MM-DD previews another day.
  const advent = document.querySelector("[data-advent]");
  if (advent) {
    const year = advent.dataset.year;
    const until = advent.dataset.until || `${+year + 1}-01-06`;
    let iso = "";
    try {
      iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    } catch {
      iso = new Date().toISOString().slice(0, 10);
    }
    const asked = new URLSearchParams(location.search).get("advent");
    if (asked && /^\d{4}-\d{2}-\d{2}$/.test(asked)) iso = asked;

    if (year && iso >= `${year}-12-01` && iso <= until) {
      const day = iso < `${year}-12-25` ? +iso.slice(8, 10) : 25;
      const note = advent.querySelector(".adv-note");
      const ord = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
      let openedToday = false;
      try {
        openedToday = !asked && localStorage.getItem("pl_advent") === iso;
      } catch {}

      const setOpen = (cell, door, n) => {
        cell.classList.remove("is-today", "is-future");
        cell.classList.add("is-open");
        cell.querySelector(".adv-in").removeAttribute("aria-hidden");
        door.setAttribute("aria-label", `Door ${n}, open: ${door.dataset.word}`);
        door.setAttribute("aria-disabled", "true");
        door.tabIndex = -1;
      };

      advent.querySelectorAll(".adv-w").forEach((cell) => {
        const n = +cell.dataset.n;
        const door = cell.querySelector(".adv-door");
        if (n < day || (n === day && openedToday)) {
          setOpen(cell, door, n);
          return;
        }
        cell.querySelector(".adv-in").setAttribute("aria-hidden", "true");
        if (n === day) {
          cell.classList.add("is-today");
          door.setAttribute("aria-label", `Door ${n}, today’s door. Open it.`);
        } else {
          cell.classList.add("is-future");
          door.setAttribute("aria-label", `Door ${n}, opens on the ${ord(n)} of December`);
        }
        door.addEventListener("click", () => {
          if (cell.classList.contains("is-today")) {
            setOpen(cell, door, n);
            note.textContent = `Behind today’s door: ${door.dataset.word.toLowerCase()}.`;
            try {
              if (!asked) localStorage.setItem("pl_advent", iso);
            } catch {}
          } else if (cell.classList.contains("is-future")) {
            cell.classList.remove("is-shake");
            void cell.offsetWidth;
            cell.classList.add("is-shake");
            note.textContent = `Not yet. Door ${n} opens on the ${ord(n)} of December.`;
          }
        });
      });

      if (day > 24) {
        const lede = advent.querySelector(".adv-p");
        if (lede?.dataset.after) lede.textContent = lede.dataset.after;
      }
      advent.hidden = false;
    }
  }
})();

// Home page strip of flagship work: drift slowly sideways in a loop. Readers can still swipe or
// tab through it; it pauses on hover, focus and touch, and stays still for reduced motion.
(() => {
  const track = document.querySelector("[data-shelf]");
  if (!track || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  track.parentElement.classList.add("shelf-on");
  let paused = false;
  let resumeAt = 0;
  let pos = track.scrollLeft;
  const hold = (ms) => { resumeAt = performance.now() + ms; };
  track.addEventListener("mouseenter", () => { paused = true; });
  track.addEventListener("mouseleave", () => { paused = false; pos = track.scrollLeft; });
  track.addEventListener("focusin", () => { paused = true; });
  track.addEventListener("focusout", () => { paused = false; pos = track.scrollLeft; });
  track.addEventListener("touchstart", () => hold(4000), { passive: true });
  track.addEventListener("wheel", () => hold(4000), { passive: true });
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(now - last, 64);
    last = now;
    const half = track.scrollWidth / 2;
    if (!paused && now > resumeAt && !document.hidden && half > track.clientWidth) {
      if (Math.abs(track.scrollLeft - pos) > 2) pos = track.scrollLeft; // the reader moved it
      pos += dt * 0.03; // about 30 px a second
      if (pos >= half) pos -= half;
      track.scrollLeft = pos;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
})();

// 8. Hand-drawn quote bubbles on illustrated dispatches: rebuild each SVG path in exact
//    1:1 CSS pixels using multi-segment freehand Bézier pen curves so strokes feel hand-inked
//    and stay razor-crisp with zero distortion or subpixel dropout at any viewport width.
(() => {
  const bubbles = [...document.querySelectorAll("[data-bubble]")];
  if (!bubbles.length) return;

  const jitter = (seed, step, amp) => {
    const x = Math.sin(seed * 12.9898 + step * 78.233) * 43758.5453;
    return ((x - Math.floor(x)) * 2 - 1) * amp;
  };
  const f = (n) => n.toFixed(1);

  // Subdivides a span into organic hand-drawn quadratic segments (~55px each) with gentle perpendicular drift.
  const handEdge = (ax, ay, bx, by, seed, salt, amp = 1.5) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 18) return `L${f(bx)} ${f(by)}`;
    const segs = Math.max(2, Math.round(len / 56));
    const nx = -dy / len;
    const ny = dx / len;
    const pts = [];
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const drift = i === 0 || i === segs ? 0 : jitter(seed, salt + i * 3, amp);
      pts.push([ax + dx * t + nx * drift, ay + dy * t + ny * drift]);
    }
    const cmds = [];
    for (let i = 0; i < segs; i += 1) {
      const [px, py] = pts[i];
      const [qx, qy] = pts[i + 1];
      const cDrift = jitter(seed, salt + i * 3 + 1, amp * 1.15);
      const cx = (px + qx) * 0.5 + nx * cDrift;
      const cy = (py + qy) * 0.5 + ny * cDrift;
      cmds.push(`Q${f(cx)} ${f(cy)} ${f(qx)} ${f(qy)}`);
    }
    return cmds.join(" ");
  };

  const draw = (fig) => {
    const box = fig.querySelector(".qb-box");
    const svg = fig.querySelector(".qb-svg");
    const path = fig.querySelector(".qb-path");
    if (!box || !svg || !path) return;
    const w = Math.round(box.clientWidth);
    const h = Math.round(box.clientHeight);
    if (w < 48 || h < 28) return;

    const tail = fig.dataset.tail || "left";
    const seed = Number(fig.dataset.seed) || 41;
    const pad = 10;
    const svgW = w + pad * 2;
    const svgH = h + pad + 26;
    const r = Math.min(24, Math.max(14, Math.round(Math.min(w, h) * 0.22)));

    const x0 = pad + 1;
    const y0 = pad + 1;
    const x1 = pad + w - 1;
    const y1 = pad + h - 1;

    // Slight per-corner hand asymmetry so corners feel drawn, not machined.
    const cTR = jitter(seed, 91, 1.4);
    const cBR = jitter(seed, 92, 1.4);
    const cBL = jitter(seed, 93, 1.4);
    const cTL = jitter(seed, 94, 1.4);

    let bottomSeg = "";
    if (tail === "right") {
      const tx2 = Math.max(x0 + r + 36, x1 - Math.max(r + 14, 44));
      const tx1 = tx2 - 22;
      const tipX = Math.min(x1 - 2, tx2 + 13);
      const tipY = y1 + 18;
      bottomSeg =
        `${handEdge(x1 - r, y1, tx2, y1, seed, 30, 1.1)} ` +
        `Q${f(tx2 - 3)} ${f(y1 + 8)} ${f(tipX)} ${f(tipY)} ` +
        `Q${f(tx1 + 11)} ${f(y1 + 10)} ${f(tx1)} ${f(y1)} ` +
        handEdge(tx1, y1, x0 + r, y1, seed, 40, 1.5);
    } else if (tail === "chorus") {
      const cx = (x0 + x1) * 0.5;
      const avail = Math.max(24, (x1 - r) - (x0 + r) - 16);
      const s = Math.min(1, avail / 84);
      const o2 = 34 * s;
      const o1 = 20 * s;
      const m1 = 7 * s;
      bottomSeg =
        `${handEdge(x1 - r, y1, cx + o2, y1, seed, 30, 1.2)} ` +
        `Q${f(cx + o2 + 3 * s)} ${f(y1 + 7)} ${f(cx + o2 + 12 * s)} ${f(y1 + 14)} ` +
        `Q${f(cx + o1 + 7 * s)} ${f(y1 + 9)} ${f(cx + o1)} ${f(y1)} ` +
        `L${f(cx + m1)} ${f(y1)} ` +
        `Q${f(cx + 2)} ${f(y1 + 10)} ${f(cx - 3)} ${f(y1 + 18)} ` +
        `Q${f(cx - m1 + 2)} ${f(y1 + 9)} ${f(cx - m1)} ${f(y1)} ` +
        `L${f(cx - o1)} ${f(y1)} ` +
        `Q${f(cx - o1 - 7 * s)} ${f(y1 + 9)} ${f(cx - o2 - 12 * s)} ${f(y1 + 14)} ` +
        `Q${f(cx - o2 - 3 * s)} ${f(y1 + 7)} ${f(cx - o2)} ${f(y1)} ` +
        handEdge(cx - o2, y1, x0 + r, y1, seed, 50, 1.2);
    } else {
      const tx1 = Math.min(x1 - r - 36, Math.max(x0 + r + 14, 44));
      const tx2 = tx1 + 22;
      const tipX = Math.max(x0 + 2, tx1 - 13);
      const tipY = y1 + 18;
      bottomSeg =
        `${handEdge(x1 - r, y1, tx2, y1, seed, 30, 1.5)} ` +
        `Q${f(tx2 - 11)} ${f(y1 + 10)} ${f(tipX)} ${f(tipY)} ` +
        `Q${f(tx1 + 3)} ${f(y1 + 8)} ${f(tx1)} ${f(y1)} ` +
        handEdge(tx1, y1, x0 + r, y1, seed, 45, 1.1);
    }

    const d = [
      `M${f(x0 + r)} ${f(y0)}`,
      handEdge(x0 + r, y0, x1 - r, y0, seed, 10, 1.5),
      `Q${f(x1 + 1 + cTR)} ${f(y0 - 0.5)} ${f(x1)} ${f(y0 + r)}`,
      handEdge(x1, y0 + r, x1, y1 - r, seed, 20, 1.4),
      `Q${f(x1 + 0.5)} ${f(y1 + 1 + cBR)} ${f(x1 - r)} ${f(y1)}`,
      bottomSeg,
      `Q${f(x0 - 0.5 + cBL)} ${f(y1 + 1)} ${f(x0)} ${f(y1 - r)}`,
      handEdge(x0, y1 - r, x0, y0 + r, seed, 60, 1.4),
      `Q${f(x0 - 1)} ${f(y0 - 0.5 + cTL)} ${f(x0 + r)} ${f(y0)} Z`,
    ].join(" ");

    svg.setAttribute("viewBox", `0 0 ${svgW} ${svgH}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    path.setAttribute("d", d);
  };

  const drawAll = () => bubbles.forEach(draw);
  drawAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawAll);
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const fig = entry.target.closest("[data-bubble]");
        if (fig) draw(fig);
      }
    });
    bubbles.forEach((fig) => {
      const box = fig.querySelector(".qb-box");
      if (box) ro.observe(box);
    });
  } else {
    window.addEventListener("resize", drawAll);
  }
})();

// 9. Dispatch contents scroller: move the green dot cleanly through each section on scroll.
(() => {
  const toc = document.querySelector("[data-toc]");
  if (!toc) return;
  const links = [...toc.querySelectorAll("a[href^='#']")];
  const targets = links
    .map((a) => ({ link: a, el: document.getElementById(a.getAttribute("href").slice(1)) }))
    .filter((item) => item.el);
  if (!targets.length) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let currentId = "";
  const apply = (activeId) => {
    if (activeId === currentId) return;
    currentId = activeId;
    for (const item of targets) {
      const active = item.el.id === activeId;
      item.link.classList.toggle("is-current", active);
      if (active) item.link.setAttribute("aria-current", "location");
      else item.link.removeAttribute("aria-current");
    }
  };

  const update = () => {
    const line = Math.min(280, window.innerHeight * 0.34);
    let activeId = targets[0].el.id;
    for (const item of targets) {
      if (item.el.getBoundingClientRect().top <= line) activeId = item.el.id;
    }
    const last = targets[targets.length - 1];
    const lastRect = last.el.getBoundingClientRect();
    if (lastRect.top < window.innerHeight * 0.72 && lastRect.bottom <= window.innerHeight + 60) {
      activeId = last.el.id;
    }
    apply(activeId);
  };

  links.forEach((a) => {
    a.addEventListener("click", (event) => {
      const id = a.getAttribute("href").slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      apply(id);
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      history.replaceState(null, "", `#${id}`);
    });
  });

  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      update();
    });
  };
  update();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
})();

// 10. Practice sketches (partials/sketch.njk). Their small loops are set in site.css; this runs them
//     on a slow clock, about 15 drawings a second as in hand-drawn animation, instead of at every
//     screen refresh. Each drawing of a filtered sketch costs a layout and a repaint, so this keeps
//     them light on older phones. The clock stops while no sketch is on screen or the tab is hidden,
//     and picks up where it left off. Without this script the loops run at the browser's own pace.
(() => {
  const sketches = [...document.querySelectorAll("svg.sketch[data-sketch]")];
  if (!sketches.length || !document.getAnimations || !("IntersectionObserver" in window)) return;
  const frame = 1000 / 15;
  const onScreen = new Set();
  let anims = [];
  let clock = 0;
  let last = 0;
  let timer = 0;

  // The loops only exist for readers who have not asked for less motion (a media query in site.css)
  // and are switched off for print, so collect them again after either changes.
  const collect = () => {
    anims = document.getAnimations().filter((a) => sketches.some((s) => s.contains(a.effect?.target)));
    if (anims.length && !clock) clock = anims[0].currentTime || 0;
    anims.forEach((a) => a.pause());
  };
  const live = () => anims.length > 0 && onScreen.size > 0 && !document.hidden;
  const step = () => {
    const now = performance.now();
    clock += Math.min(now - last, 250);
    last = now;
    for (const a of anims) if (a.playState !== "idle") a.currentTime = clock;
    timer = live() ? setTimeout(step, frame) : 0;
  };
  const wake = () => {
    if (timer || !live()) return;
    last = performance.now();
    timer = setTimeout(step, frame);
  };

  collect();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) onScreen.add(entry.target);
      else onScreen.delete(entry.target);
    }
    wake();
  });
  sketches.forEach((sketch) => observer.observe(sketch));
  document.addEventListener("visibilitychange", wake);
  const restart = () => {
    collect();
    wake();
  };
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change", restart);
  window.addEventListener("afterprint", restart);
})();
