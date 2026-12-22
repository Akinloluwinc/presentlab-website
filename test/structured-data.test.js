import assert from "node:assert/strict";
import test from "node:test";

import { lastPublished } from "../src/_seo/last-modified.js";
import { structuredData } from "../src/_seo/structured-data.js";

// Google's video rich results want uploadDate as a date and a time with a time zone
// ("2026-12-19T18:00:37+00:00"); a bare date gets "Invalid datetime value for uploadDate" and
// "uploadDate is missing a timezone" in Search Console.
const DATE_TIME_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;

const LAUNCH_FILM = "/assets/uploads/simex-launch-v5.mp4";

function videosOn(films) {
  const graph = structuredData({
    section: "notes",
    type: "method",
    title: "SIMEX, a platform for simulation exercises",
    dek: "A test note with films.",
    app: "https://simex.presentlab.org",
    software: { name: "SIMEX" },
    films,
    page: { url: "/notes/simex/", inputPath: "./src/notes/simex.md", date: new Date("2026-11-18") },
  });
  return graph.filter((node) => node["@type"] === "VideoObject");
}

test("every film's uploadDate is a date and time with a time zone", () => {
  const videos = videosOn([
    { title: "The launch film", length: "2 min 34 s", video: LAUNCH_FILM, poster: "/assets/uploads/simex-launch-v5-poster.jpg" },
    { title: "A film on YouTube", length: "1 min", url: "https://www.youtube.com/embed/abc", poster: "/assets/uploads/a.jpg" },
    { title: "Le film", length: "48 s", video: "/assets/uploads/not-in-git.mp4", poster: "/assets/uploads/b.jpg", lang: "fr" },
  ]);
  assert.equal(videos.length, 3);
  for (const video of videos) assert.match(video.uploadDate, DATE_TIME_WITH_ZONE, video["@id"]);
});

test("a film's uploadDate is when its video file was last published, or else the note's date", () => {
  const [launch, linkOnly, untracked] = videosOn([
    { title: "The launch film", length: "2 min 34 s", video: LAUNCH_FILM, poster: "/assets/uploads/simex-launch-v5-poster.jpg" },
    { title: "A film on YouTube", length: "1 min", url: "https://www.youtube.com/embed/abc", poster: "/assets/uploads/a.jpg" },
    { title: "Untracked", length: "48 s", video: "/assets/uploads/not-in-git.mp4", poster: "/assets/uploads/b.jpg" },
  ]);
  const noteDate = "2026-11-18T00:00:00+00:00";
  assert.equal(linkOnly.uploadDate, noteDate);
  assert.equal(untracked.uploadDate, noteDate);

  // Where git can say (Netlify builds from a full clone), the film's own date wins.
  const published = lastPublished(`src${LAUNCH_FILM}`);
  if (published) assert.equal(new Date(launch.uploadDate).getTime(), published.getTime());
  else assert.equal(launch.uploadDate, noteDate);
});

function eventsOn(extra) {
  const graph = structuredData({
    section: "notes",
    type: "event",
    title: "An Evening on AI",
    dek: "A test evening.",
    place: "Abuja",
    held: true,
    series: { name: "AI Evenings", description: "Small evenings in Abuja." },
    nextEvening: { date: "2027-01-30", when: "Saturday 30 January 2027" },
    extraFacts: [{ label: "Join the next evening", href: "https://forms.gle/example", linkText: "Join us" }],
    ...extra,
    page: { url: "/notes/an-evening-on-ai/", inputPath: "./src/notes/an-evening-on-ai.md", date: new Date("2026-12-05") },
  });
  const byId = (id) => graph.find((node) => node["@id"] === `https://presentlab.org/notes/an-evening-on-ai/#${id}`);
  return { held: byId("event"), next: byId("next") };
}

test("an event's start and end are its times on the page, in Abuja time, or else its day", () => {
  const { held, next } = eventsOn({ time: "6 pm to 9 pm", nextEvening: { date: "2027-01-30", time: "6.30 to 9.30 pm" } });
  assert.equal(held.startDate, "2026-12-05T18:00:00+01:00");
  assert.equal(held.endDate, "2026-12-05T21:00:00+01:00");
  assert.equal(next.startDate, "2027-01-30T18:30:00+01:00");
  assert.equal(next.endDate, "2027-01-30T21:30:00+01:00");

  const late = eventsOn({ time: "9 pm to 1 am" }).held;
  assert.equal(late.endDate, "2026-12-06T01:00:00+01:00");
  assert.equal(eventsOn({ time: "11 to 1 pm" }).held.startDate, "2026-12-05T11:00:00+01:00");
  assert.equal(eventsOn({ time: "18:00–21:00" }).held.endDate, "2026-12-05T21:00:00+01:00");

  const untimed = eventsOn({});
  assert.equal(untimed.held.startDate, "2026-12-05");
  assert.equal(untimed.held.endDate, "2026-12-05");
  assert.equal(untimed.next.startDate, "2027-01-30");
  assert.equal(untimed.next.endDate, "2027-01-30");
  assert.equal(eventsOn({ time: "Evening" }).held.endDate, "2026-12-05");
});

test("Hosts and Cost on the page become each event's performer and offer", () => {
  const { held, next } = eventsOn({ hosts: "Present Lab", cost: "Free" });
  for (const event of [held, next]) {
    assert.deepEqual(event.performer, [{ "@id": "https://presentlab.org/#organization" }]);
    assert.equal(event.offers.price, 0);
    assert.equal(event.offers.priceCurrency, "NGN");
  }
  // Only the evening still to come offers a place through the sign-up form.
  assert.equal(held.offers.url, undefined);
  assert.equal(held.offers.availability, undefined);
  assert.equal(next.offers.url, "https://forms.gle/example");
  assert.equal(next.offers.availability, "https://schema.org/InStock");

  const silent = eventsOn({ cost: "Pay what you can" });
  assert.equal(silent.held.offers, undefined);
  assert.equal(silent.held.performer, undefined);
});
