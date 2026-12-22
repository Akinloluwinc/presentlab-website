// Film, animations and supplementary sidebar facts for this note.
// Kept here rather than in front matter so saving or publishing the note from /admin/
// never drops them. Delete the animation and films blocks to remove the shelf film, and the
// sectionAnimations block to remove the route map.
export default {
  // Under the opening paragraph: a silent loop from the film, which plays in its place when chosen.
  animation: {
    fromFilm: true,
    video: "/assets/uploads/rapid-preparedness-diagnostic-shelf-loop.mp4",
    poster: "/assets/uploads/rapid-preparedness-diagnostic-shelf-loop-poster.jpg",
    width: 864,
    height: 1080,
    caption:
      "One day, two assessors, 31 items. The red flags are the ten critical functions. The airport is invented.",
  },
  films: [
    {
      title: "The plan that sits on the shelf",
      length: "43 s",
      video: "/assets/uploads/rapid-preparedness-diagnostic-shelf-film.mp4",
      poster: "/assets/uploads/rapid-preparedness-diagnostic-shelf-film-poster.jpg",
      captions: "/assets/uploads/rapid-preparedness-diagnostic-shelf-film.en.vtt",
      textVersion: [
        "A green bookcase stands in for an invented airport. Its shelves hold a contingency plan asleep in an eye mask, boxes of expired gowns, masks and gloves, an isolation room that exists only as a blueprint, a key board with an IOU where the isolation room key should hang, a duty roster with nobody on nights, the day shift in bed, an ambulance with no wheels and a tired traveller who is waiting. Two assessors arrive and 31 numbered flags go up, ten of them red. The plan wakes up and jumps off the shelf. A library card marked OUT takes its place, with the name of the diagnostic and its DOI.",
        "The words: “This is the plan that sits on the shelf. This is the room that’s drawn in the plan that sits on the shelf. This is the key that opens the room that’s drawn in the plan that sits on the shelf. This is the day shift, gone home with the key that opens the room that’s drawn in the plan that sits on the shelf. And this is the traveller, landed at three, that waits for the day shift, gone home with the key that opens the room that’s drawn in the plan that sits on the shelf. One day. Two assessors. Thirty-one items. Get the plan off the shelf.”",
      ],
    },
  ],
  // At the end of the section with this heading: the route map.
  sectionAnimations: {
    "what-it-checks": {
      video: "/assets/uploads/rapid-preparedness-diagnostic-loop-v2.mp4",
      poster: "/assets/uploads/rapid-preparedness-diagnostic-loop-v2-poster.png",
      width: 1040,
      height: 1132,
      caption:
        "Each mark is one of the 31 items along a traveller’s path through the five functions, with the nine supporting functions below. Circles are on-site items, squares are record items and green marks are the ten critical functions.",
    },
  },
  extraFacts: [
    {
      label: "Assessor field pack",
      href: "mailto:info@presentlab.org?subject=Assessor%20field%20pack%20%E2%80%94%20Airport%20diagnostic%20v1.1",
      linkText: "Request via info@presentlab.org",
      note: "Available on request: workbook, printable forms with the item criteria, and calibration cases",
    },
    {
      label: "Archive",
      href: "https://doi.org/10.5281/zenodo.24217591",
      linkText: "Zenodo record",
      meta: "DOI",
      note: "Methodology note, workbook and field forms, in every version",
    },
    {
      label: "Partner brief",
      file: "/assets/uploads/present-lab-airport-diagnostic-partner-brief-v1.1.pdf",
      linkText: "One-page brief for airport operators and CAAs",
    },
    {
      label: "Licence",
      text: "CC BY-NC-SA 4.0",
    },
  ],
};
