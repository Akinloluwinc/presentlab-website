export default {
  eleventyComputed: {
    permalink: (data) => (data.atlas?.published || data.site?.preview ? "/atlas/" : false),
    metaTitle: (data) => `${data.atlas.dataset} — ${data.site.name}`,
    metaDescription: (data) => data.atlas.subtitle,
  },
};
