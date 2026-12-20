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
