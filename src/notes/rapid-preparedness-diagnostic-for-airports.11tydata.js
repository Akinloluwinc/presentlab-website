// Animation and supplementary sidebar facts for this note.
// Kept here rather than in front matter so saving or publishing the note from /admin/
// never drops them. Delete the animation block to remove the animation.
export default {
  animation: {
    video: "/assets/uploads/rapid-preparedness-diagnostic-loop-v2.mp4",
    poster: "/assets/uploads/rapid-preparedness-diagnostic-loop-v2-poster.png",
    width: 1040,
    height: 1132,
    caption:
      "Each mark is one of the 31 items along a traveller’s path through the five functions, with the nine supporting functions below. Circles are on-site items, squares are record items and green marks are the ten critical functions.",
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
