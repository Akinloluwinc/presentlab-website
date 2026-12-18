// What search engines and AI assistants read about each page, as schema.org data (JSON-LD,
// https://schema.org). base.njk puts it in the <head> of every page through the structuredData
// shortcode in eleventy.config.js. Readers never see it.
//
// It says in a fixed vocabulary what the page already says in words: Present Lab is one
// organisation, in Abuja, with four practices; SIMEX is software Present Lab makes; An Evening on
// AI is an event in a series; a publication is an article with these authors. It must never claim
// anything the page doesn't show.
//
// Every page carries the organisation and the website, then a description of the page itself:
//   home and About    the organisation is what the page is about
//   practice pages    the practice as a service Present Lab offers, with its focus areas
//   notes lists       the list of notes on the page
//   notes             an event (and the next one, if set), software (a note with an `app`),
//                     a technical article (other methods) or an article (publications)
import site from "../_data/site.js";
import { lastModified } from "./last-modified.js";

const LANGUAGE = "en-GB";
const abs = (path) => new URL(path, site.url).href;
const ORGANIZATION = abs("/#organization");
const WEBSITE = abs("/#website");
const isoDate = (date) => (date instanceof Date && !isNaN(date) ? date.toISOString().slice(0, 10) : undefined);

// Drops empty values, so a missing field leaves no trace in the output.
function clean(value) {
  if (Array.isArray(value)) {
    const items = value.map(clean).filter((item) => item !== undefined);
    return items.length ? items : undefined;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .map(([key, item]) => [key, clean(item)])
      .filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value === null || value === "" ? undefined : value;
}

const serviceId = (practice) => `${abs(practice.url)}#service`;

function organization() {
  return {
    "@type": "Organization",
    "@id": ORGANIZATION,
    name: site.name,
    url: abs("/"),
    description: site.description,
    slogan: site.tagline,
    logo: abs("/assets/logo-mark.png"),
    image: abs("/assets/og/home.png"),
    email: site.email,
    telephone: site.phone,
    address: {
      "@type": "PostalAddress",
      addressLocality: site.address.locality,
      addressRegion: site.address.region,
      addressCountry: site.address.country,
    },
    knowsAbout: site.topics,
    sameAs: site.profiles,
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Practices",
      itemListElement: site.practices.map((practice) => ({
        "@type": "Offer",
        itemOffered: { "@type": "Service", "@id": serviceId(practice), name: practice.name, url: abs(practice.url) },
      })),
    },
  };
}

function website() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE,
    url: abs("/"),
    name: site.name,
    description: site.tagline,
    publisher: { "@id": ORGANIZATION },
    inLanguage: LANGUAGE,
  };
}

function breadcrumb(url, steps) {
  return {
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: steps.map(([name, path], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: abs(path),
    })),
  };
}

// "Anna Levy and Nonso Jideofor" or "Present Lab", exactly as the note's Authors line shows them.
// Anything after ", with" (a partner credited alongside the authors) stays in creditText only.
function authorsOf(text) {
  if (!text) return [{ "@id": ORGANIZATION }];
  const [names] = String(text).split(/,?\s+with\s+/);
  return names
    .split(/\s*,\s*|\s+and\s+/)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => (name === site.name ? { "@id": ORGANIZATION } : { "@type": "Person", name }));
}

// A note's place: "Online" for an online event, otherwise a place in Nigeria, where Present Lab
// hosts its gatherings.
function placeOf(text) {
  if (/online/i.test(text)) return { "@type": "VirtualLocation", name: text };
  return {
    "@type": "Place",
    name: text,
    address: { "@type": "PostalAddress", addressLocality: text, addressCountry: site.address.country },
  };
}

const attendance = (text) =>
  /online/i.test(text) ? "https://schema.org/OnlineEventAttendanceMode" : "https://schema.org/OfflineEventAttendanceMode";

// "CC BY-NC-SA 4.0" as the licence's address.
function licenceUrl(text) {
  const m = String(text || "").match(/^CC (BY(?:-(?:NC|ND|SA))*) (\d\.\d)$/i);
  return m ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/` : undefined;
}

function noteGraph(data, url, page, modified) {
  const nodes = [];
  const image = data.ogImage ? abs(data.ogImage) : undefined;
  const practice = site.practices.find((p) => p.slug === data.practice);
  const about = practice ? { "@id": serviceId(practice) } : undefined;
  const facts = data.extraFacts || [];
  const published = isoDate(page.date);
  const updated = modified && isoDate(modified) > published ? isoDate(modified) : undefined;

  if (data.type === "event") {
    const series = data.series ? { "@id": `${url}#series` } : undefined;
    const where = data.place ? placeOf(data.place) : undefined;
    const event = (id, startDate, description) => ({
      "@type": "Event",
      "@id": id,
      name: data.title,
      description,
      startDate,
      eventAttendanceMode: data.place ? attendance(data.place) : undefined,
      location: where,
      organizer: { "@id": ORGANIZATION },
      url,
      image,
      superEvent: series,
    });
    const events = [event(`${url}#event`, published, data.dek)];
    if (data.nextEvening?.date) {
      events.push(event(`${url}#next`, data.nextEvening.date, data.series?.description || data.dek));
    }
    if (data.series) {
      nodes.push({
        "@type": "EventSeries",
        "@id": `${url}#series`,
        name: data.series.name,
        description: data.series.description,
        location: where,
        organizer: { "@id": ORGANIZATION },
        url,
        subEvent: events.map((e) => ({ "@id": e["@id"] })),
      });
    }
    nodes.push(...events);
    return { mainEntity: data.series ? `${url}#series` : events[0]["@id"], nodes };
  }

  if (data.app) {
    const software = data.software || {};
    nodes.push({
      "@type": "SoftwareApplication",
      "@id": `${url}#software`,
      name: software.name || data.title,
      description: data.dek,
      url: abs(data.app),
      applicationCategory: software.category,
      operatingSystem: "Web browser",
      inLanguage: software.languages,
      softwareHelp: software.help ? { "@type": "CreativeWork", url: abs(software.help) } : undefined,
      screenshot: data.films?.[0]?.poster ? abs(data.films[0].poster) : undefined,
      creator: { "@id": ORGANIZATION },
      publisher: { "@id": ORGANIZATION },
      datePublished: published,
      dateModified: updated,
      mainEntityOfPage: { "@id": `${url}#webpage` },
      about,
    });
    return { mainEntity: `${url}#software`, nodes };
  }

  const doi = facts
    .map((f) => String(f.href || "").match(/^https:\/\/doi\.org\/(10\.\S+)$/))
    .find(Boolean);
  const licence = licenceUrl(facts.find((f) => /^licen[cs]e$/i.test(f.label || ""))?.text);
  const file = data.file
    ? { "@type": "MediaObject", contentUrl: abs(data.file), encodingFormat: "application/pdf" }
    : undefined;
  const articleType = data.type === "method" ? "TechArticle" : data.commissioned_by ? "Report" : "Article";
  nodes.push({
    "@type": articleType,
    "@id": `${url}#article`,
    headline: data.title,
    description: data.dek,
    url,
    image,
    datePublished: published,
    dateModified: updated,
    author: authorsOf(data.authors),
    creditText: data.authors,
    publisher: { "@id": ORGANIZATION },
    sponsor: data.commissioned_by ? { "@type": "Organization", name: data.commissioned_by } : undefined,
    version: data.version,
    license: licence,
    identifier: doi ? { "@type": "PropertyValue", propertyID: "DOI", value: doi[1] } : undefined,
    sameAs: doi ? doi[0] : undefined,
    associatedMedia: file,
    isAccessibleForFree: true,
    inLanguage: LANGUAGE,
    mainEntityOfPage: { "@id": `${url}#webpage` },
    about,
  });
  return { mainEntity: `${url}#article`, nodes };
}

export function structuredData(data) {
  const page = data.page || {};
  if (!page.url || page.url === "/404.html") return [];
  const url = abs(page.url);
  const notes = data.collections?.notes || [];
  const modified = lastModified({ inputPath: page.inputPath, url: page.url, data, date: page.date }, notes);

  const graph = [organization(), website()];
  const webpage = {
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: data.metaTitle,
    description: data.metaDescription,
    isPartOf: { "@id": WEBSITE },
    inLanguage: LANGUAGE,
    dateModified: isoDate(modified),
  };
  graph.push(webpage);

  if (page.url === "/") {
    webpage.about = { "@id": ORGANIZATION };
  } else if (page.url === "/about/") {
    webpage["@type"] = "AboutPage";
    webpage.about = { "@id": ORGANIZATION };
    webpage.mainEntity = { "@id": ORGANIZATION };
    webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
    graph.push(breadcrumb(url, [[site.name, "/"], ["About", page.url]]));
  } else if (data.section === "practices" && data.info) {
    const practice = data.info;
    webpage.mainEntity = { "@id": serviceId(practice) };
    webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
    graph.push(
      {
        "@type": "Service",
        "@id": serviceId(practice),
        name: practice.name,
        serviceType: practice.name,
        description: data.lead,
        url,
        provider: { "@id": ORGANIZATION },
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "What we focus on",
          itemListElement: (data.focus || []).map((area) => ({
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: area.title, description: area.text, provider: { "@id": ORGANIZATION } },
          })),
        },
      },
      breadcrumb(url, [[site.name, "/"], [practice.name, page.url]]),
    );
  } else if (typeof data.filterType === "string") {
    const kind = site.typeList.find((t) => t.key === data.filterType);
    const listed = data.filterType ? notes.filter((n) => n.data.type === data.filterType) : notes;
    webpage["@type"] = "CollectionPage";
    webpage.mainEntity = {
      "@type": "ItemList",
      itemListElement: listed.map((note, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: abs(note.url),
        name: note.data.title,
      })),
    };
    webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
    const steps = [[site.name, "/"], ["Notes", "/notes/"]];
    if (kind) steps.push([kind.plural, page.url]);
    graph.push(breadcrumb(url, steps));
  } else if (data.section === "notes" && data.type) {
    const kind = site.typeList.find((t) => t.key === data.type);
    const { mainEntity, nodes } = noteGraph(data, url, page, modified);
    webpage.mainEntity = { "@id": mainEntity };
    webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
    graph.push(
      ...nodes,
      breadcrumb(url, [
        [site.name, "/"],
        ["Notes", "/notes/"],
        ...(kind ? [[kind.plural, `/notes/${kind.path}/`]] : []),
        [data.title, page.url],
      ]),
    );
  }

  return graph.map(clean);
}

// The <script> element for a page's <head>. "<" is written as \u003c so no text in the data can
// close the element early.
export function structuredDataScript(data) {
  const graph = structuredData(data);
  if (!graph.length) return "";
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph })
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script type="application/ld+json">${json}</script>`;
}
