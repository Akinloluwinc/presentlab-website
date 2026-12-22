// Sidebar facts for the first AI Evening, kept here so saving the note from /admin/ never drops them.
// `held: true` hides the Reserve line now that the evening has taken place.
export default {
  held: true,
  // The series this evening belongs to, as search engines and AI assistants are told it
  // (schema.org; see src/_seo/structured-data.js). Same words as the home page strip.
  series: {
    name: "AI Evenings",
    description: "Small evenings in Abuja on AI and the work of Nigerian institutions.",
  },
  // Shown under "When" in place of the first evening's date: the next evening's date and time,
  // then the note, followed by the first evening's time (`time` in the Markdown file).
  nextEvening: {
    date: "2027-01-30",
    when: "Saturday 30 January 2027",
    time: "5 pm to 8 pm",
    note: "The first evening was on Saturday 5 December 2026",
  },
  extraFacts: [
    {
      label: "Read about it",
      href: "/notes/ai-evenings-dispatch-01/",
      linkText: "AI Evenings, Dispatch 01",
      note: "Field notes from the evening",
    },
    {
      label: "Join the next evening",
      href: "https://forms.gle/J2Z45Y8PJsuGfC9L7",
      linkText: "Join us",
      note: "Abuja",
    },
  ],
};
