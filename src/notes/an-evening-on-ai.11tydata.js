// Sidebar facts for the first AI Evening, kept here so saving the note from /admin/ never drops them.
// `held: true` hides the Reserve line now that the evening has taken place.
export default {
  held: true,
  // Shown under "When" in place of the first evening's date.
  nextEvening: {
    date: "2027-01-30",
    when: "Saturday 30 January 2027",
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
      href: "mailto:info@presentlab.org?subject=AI%20Evenings%20%E2%80%94%2030%20January%202027",
      linkText: "Join us",
      note: "Abuja",
    },
  ],
};
