export default {
  ogImage: "/assets/og/atlas-contribute.png",
  eleventyComputed: {
    permalink: (data) => (data.atlas?.published || data.site?.preview ? "/atlas/contribute/" : false),
    metaTitle: (data) => `Contribute data — ${data.atlas.dataset} — ${data.site.name}`,
    metaDescription: () =>
      "How human researchers, institutions and AI agents can submit verified regulatory approval and introduction records for human review and inclusion in The Access Lag Atlas.",
  },
};
