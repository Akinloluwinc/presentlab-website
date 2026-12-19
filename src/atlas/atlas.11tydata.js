export default {
  layout: "layouts/base.njk",
  section: "atlas",
  ogImage: "/assets/og/home.png",
  eleventyComputed: {
    eleventyExcludeFromCollections: (data) => !data.atlas?.published,
    robotsNoindex: (data) => !data.atlas?.published,
  },
};
