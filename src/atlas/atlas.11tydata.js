export default {
  layout: "layouts/base.njk",
  section: "atlas",
  ogImage: "/assets/og/atlas.png",
  eleventyComputed: {
    eleventyExcludeFromCollections: (data) => !data.atlas?.published,
    robotsNoindex: (data) => !data.atlas?.published,
  },
};
