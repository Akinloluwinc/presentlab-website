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

  // 4. Looping note animation: play only when in view, respecting reduced-motion and Save-Data.
  const animVideo = document.getElementById("anim-video");
  const animButton = document.getElementById("anim-toggle");
  if (animVideo && animButton) {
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

  // 5. Film posters: swap for native HTML5 video first, cookie-free embed if needed.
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
      video.className = "film-frame";
      video.controls = true;
      video.playsInline = true;
      video.preload = "auto";
      if (link.dataset.poster) video.poster = link.dataset.poster;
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
      link.replaceWith(video);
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
      const link = fig.querySelector("a.film-play[data-video], a.film-play[data-embed]");
      if (link) {
        playFilm(link);
        return;
      }
      const video = fig.querySelector("video.film-frame");
      if (video) {
        video.play().catch(() => {});
        video.focus();
      }
      return;
    }
    const link = event.target.closest("a.film-play[data-video], a.film-play[data-embed]");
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
