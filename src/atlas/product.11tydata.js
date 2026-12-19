export default {
  eleventyComputed: {
    permalink: (data) =>
      data.product && (data.atlas?.published || data.site?.preview)
        ? `/atlas/products/${data.product.slug}/`
        : false,
    metaTitle: (data) =>
      data.product
        ? `${data.product.name} — ${data.atlas.dataset} — ${data.site.name}`
        : `${data.atlas.dataset} — ${data.site.name}`,
    metaDescription: (data) =>
      data.product
        ? `Access lag across Africa for ${data.product.name} (${data.product.category}, ${data.product.disease_area}), measured from first approval on ${data.product.first_approval_date}.`
        : data.atlas.subtitle,
  },
};
