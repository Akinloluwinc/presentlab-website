// Pen sketches, hand-drawn quote bubbles, and supplementary sidebar facts for Dispatch 01.
// Kept here rather than in front matter so saving or publishing the note from /admin/ never drops them.
export default {
  heroSketch: "puff-rebar-eden",
  quoteBubbles: true,
  bubbleVariants: ["lead-left", "right", "left", "left", "reply-right", "left", "right", "chorus", "right"],
  sectionSketches: {
    "slices-from-the-conversation": "footnote-check",
    "the-accelerating-atrophy-of-agency": "sleeping-moon",
    "the-entry-level-ladder-erasure": "empty-chair",
    "an-ungoverned-roll-out": "abuja-skyline",
  },
  sections: [
    { id: "field-notes-from-garki", title: "Field notes from Garki" },
    { id: "the-room-and-our-approach", title: "The room" },
    { id: "slices-from-the-conversation", title: "Slices from the conversation" },
    { id: "the-nauseating-ai-tell-and-human-judgement", title: "The AI-tell and judgement" },
    { id: "the-accelerating-atrophy-of-agency", title: "The atrophy of agency" },
    { id: "the-entry-level-ladder-erasure", title: "The entry-level ladder" },
    { id: "an-ungoverned-roll-out", title: "An ungoverned roll-out" },
    { id: "doom-and-permanent-exclusion-from-eden", title: "The gates of Eden" },
    { id: "the-next-evening", title: "The next evening" },
  ],
  extraFacts: [
    {
      label: "Series",
      text: "AI Evenings, Dispatch 01",
    },
    {
      label: "Gathered",
      href: "/notes/an-evening-on-ai/",
      linkText: "An Evening on AI",
      note: "Saturday 5 December 2026 · Garki, Abuja",
    },
    {
      label: "Next evening",
      href: "mailto:info@presentlab.org?subject=AI%20Evenings%20%E2%80%94%2030%20January%202027",
      linkText: "Join us",
      note: "Saturday 30 January 2027 · Abuja",
    },
  ],
  joinCallout: {
    text: "Our next conversation happens on Saturday, 30 January 2027.",
    href: "mailto:info@presentlab.org?subject=AI%20Evenings%20%E2%80%94%2030%20January%202027",
    label: "Join us",
    secondaryHref: "/notes/an-evening-on-ai/",
    secondaryLabel: "About the first evening",
  },
};
