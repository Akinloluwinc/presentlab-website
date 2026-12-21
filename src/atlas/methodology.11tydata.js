export default {
  ogImage: "/assets/og/atlas-methodology.png",
  eleventyComputed: {
    permalink: (data) => (data.atlas?.published || data.site?.preview ? "/atlas/methodology/" : false),
    metaTitle: (data) => `Methodology — ${data.atlas.dataset} — ${data.site.name}`,
    metaDescription: (data) => data.atlasComputed.methodology.scope,
  },
};
