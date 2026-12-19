export default {
  eleventyComputed: {
    permalink: (data) =>
      data.country && (data.atlas?.published || data.site?.preview)
        ? `/atlas/countries/${data.country.slug}/`
        : false,
    metaTitle: (data) =>
      data.country
        ? `${data.country.name} — ${data.atlas.dataset} — ${data.site.name}`
        : `${data.atlas.dataset} — ${data.site.name}`,
    metaDescription: (data) =>
      data.country
        ? `Tracked vaccine, diagnostic and medicine access lags for ${data.country.name} (${data.country.iso3}, ${data.country.subregion}) in The Access Lag Atlas.`
        : data.atlas.subtitle,
  },
};
