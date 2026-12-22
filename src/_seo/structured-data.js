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
import { lastModified, lastPublished } from "./last-modified.js";

const LANGUAGE = "en-GB";
const abs = (path) => new URL(path, site.url).href;
const ORGANIZATION = abs("/#organization");
const WEBSITE = abs("/#website");
const isoDate = (date) => (date instanceof Date && !isNaN(date) ? date.toISOString().slice(0, 10) : undefined);
// A moment as an ISO 8601 date and time with its time zone, to the second, in UTC
// ("2026-12-19T18:00:37+00:00"). Google wants a video's uploadDate written this way and warns in
// Search Console when the time or the zone is missing.
const isoDateTime = (date) =>
  date instanceof Date && !isNaN(date) ? date.toISOString().replace(/\.\d{3}Z$/, "+00:00") : undefined;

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

// Verified canonical knowledge-graph URIs for key subjects in site.topics.
const TOPIC_URIS = {
  "International Health Regulations (2005)": "https://www.wikidata.org/wiki/Q600315",
  Biosecurity: "https://en.wikipedia.org/wiki/Biosecurity",
  "Artificial intelligence in public institutions": "https://www.wikidata.org/wiki/Q11660",
  "Digital transformation": "https://www.wikidata.org/wiki/Q4252370",
  "Human-centred service design": "https://www.wikidata.org/wiki/Q19602141",
  "Philanthropy advisory": "https://en.wikipedia.org/wiki/Philanthropy",
};

const REGION_PLACE = /^(West Africa|Africa)$/i;

function areaNode(name) {
  if (!name || /^multi-country$/i.test(name)) return undefined;
  return { "@type": REGION_PLACE.test(name) ? "Place" : "Country", name };
}

function knowsAbout(topics) {
  return (topics || []).map((topic) =>
    TOPIC_URIS[topic] ? { "@type": "Thing", name: topic, sameAs: TOPIC_URIS[topic] } : topic,
  );
}

// "2 min 36 s" or "45 s" -> ISO 8601 duration ("PT2M36S", "PT45S").
function isoDuration(text) {
  const s = String(text || "");
  const h = s.match(/(\d+)\s*h/i)?.[1];
  const m = s.match(/(\d+)\s*min/i)?.[1];
  const sec = s.match(/(\d+)\s*s\b/i)?.[1];
  if (!h && !m && !sec) return undefined;
  return `PT${h ? `${Number(h)}H` : ""}${m ? `${Number(m)}M` : ""}${sec ? `${Number(sec)}S` : ""}`;
}

function organization() {
  return {
    "@type": "Organization",
    "@id": ORGANIZATION,
    name: site.name,
    alternateName: site.alternateName,
    url: abs("/"),
    description: site.description,
    slogan: site.tagline,
    logo: { "@type": "ImageObject", url: abs("/assets/logo-mark.png") },
    image: abs("/assets/og/home.png"),
    email: site.email,
    telephone: site.phone,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "inquiries",
      email: site.email,
      telephone: site.phone,
      availableLanguage: site.languages,
    },
    address: {
      "@type": "PostalAddress",
      addressLocality: site.address.locality,
      addressRegion: site.address.region,
      addressCountry: site.address.country,
    },
    areaServed: (site.areaServed || []).map(areaNode),
    knowsAbout: knowsAbout(site.topics),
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

// Times on event pages are Abuja time: West Africa Time, UTC+1 all year.
const EVENT_ZONE = "+01:00";

// A Time line as clock times: "6 pm to 9 pm", "6.30pm – 9pm", "18:00 to 21:00" or "6 to 9 pm"
// all give { start: "18:00", end: "21:00" } (or 18:30). Wording it can't read gives nothing.
function clockRange(text) {
  const m = String(text || "")
    .toLowerCase()
    .match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:to|until|till|-|–|—)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/);
  if (!m) return undefined;
  const [, h1, m1 = "00", ap1, h2, m2 = "00", ap2] = m;
  const clock = (hour, minutes, meridiem) => {
    let h = Number(hour);
    if (meridiem === "pm" && h < 12) h += 12;
    if (meridiem === "am" && h === 12) h = 0;
    return h <= 23 && Number(minutes) <= 59 ? `${String(h).padStart(2, "0")}:${minutes}` : undefined;
  };
  const end = clock(h2, m2, ap2 || ap1);
  // "6 to 9 pm": the start takes the end's am or pm, unless that puts it after the end ("11 to 1 pm").
  let start = clock(h1, m1, ap1 || ap2);
  if (!ap1 && ap2 && start > end) start = clock(h1, m1, ap2 === "pm" ? "am" : "pm");
  return start && end ? { start, end } : undefined;
}

// When an event starts and ends. With a time on the page, both are dates and times in Abuja time,
// and an end before the start is after midnight. Without one, both are the event's day ("2027-01-30"):
// a note describes an event on a single day.
function eventDates(day, time) {
  const range = /^\d{4}-\d{2}-\d{2}$/.test(day || "") ? clockRange(time) : undefined;
  if (!range) return { startDate: day, endDate: day };
  let endDay = day;
  if (range.end <= range.start) {
    const next = new Date(`${day}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    endDay = next.toISOString().slice(0, 10);
  }
  return { startDate: `${day}T${range.start}:00${EVENT_ZONE}`, endDate: `${endDay}T${range.end}:00${EVENT_ZONE}` };
}

// A Cost line as the offer of a place. Only "Free" is read for now: a place at no charge, priced 0
// in naira. Other wording gives no offer. While places can be taken, the offer has the sign-up link.
function offerOf(cost, signUp) {
  if (!/^free\b/i.test(String(cost || "").trim())) return undefined;
  return {
    "@type": "Offer",
    price: 0,
    priceCurrency: "NGN",
    url: signUp,
    availability: signUp ? "https://schema.org/InStock" : undefined,
  };
}

// "CC BY-NC-SA 4.0" as the licence's address.
function licenceUrl(text) {
  const m = String(text || "").match(/^CC (BY(?:-(?:NC|ND|SA))*) (\d\.\d)$/i);
  return m ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/` : undefined;
}

// A note's films, with the ids the page gives them: film-1, film-2… for films in English and
// film-fr-1, film-fr-2… for films in French (a film that names no language is in English).
//
// A film's uploadDate is when the film now at its address went up. Films are replaced in place
// under the same file name, so that is the last time its video file changed on the published
// site (see last-modified.js). A film that is only a link, or a copy of the site without its git
// history, takes the note's own date.
function videosOf(data, url, noteDate) {
  const films = (data.films || []).filter((f) => f && f.poster && (f.video || f.url));
  const subject = data.software?.name || data.title;
  const counts = {};
  return films.map((f) => {
    const lang = f.lang || "en";
    counts[lang] = (counts[lang] || 0) + 1;
    const id = lang === "en" ? `film-${counts[lang]}` : `film-${lang}-${counts[lang]}`;
    const about = lang === "fr" ? `, un film sur ${subject || site.name} en français` : ` for ${subject || site.name}`;
    const uploaded = (f.video && lastPublished(`src${f.video}`)) || noteDate;
    return {
      "@type": "VideoObject",
      "@id": `${url}#${id}`,
      name: subject ? `${subject} — ${f.title}` : f.title,
      description: f.length ? `${f.title} (${f.length})${about}.` : f.title,
      thumbnailUrl: abs(f.poster),
      contentUrl: f.video ? abs(f.video) : undefined,
      embedUrl: f.url || undefined,
      duration: isoDuration(f.length),
      uploadDate: isoDateTime(uploaded),
      publisher: { "@id": ORGANIZATION },
      inLanguage: lang,
    };
  });
}

function noteGraph(data, url, page, modified) {
  const nodes = [];
  const image = data.ogImage ? abs(data.ogImage) : undefined;
  const practice = site.practices.find((p) => p.slug === data.practice);
  const about = practice ? { "@id": serviceId(practice) } : undefined;
  const facts = data.extraFacts || [];
  const published = isoDate(page.date);
  const updated = modified && isoDate(modified) > published ? isoDate(modified) : undefined;
  const videos = videosOf(data, url, page.date);
  const videoRefs = videos.length ? videos.map((v) => ({ "@id": v["@id"] })) : undefined;

  if (data.type === "event") {
    const series = data.series ? { "@id": `${url}#series` } : undefined;
    const where = data.place ? placeOf(data.place) : undefined;
    const reserveUrl = /^https?:\/\/\S+$/.test(String(data.reserve || "").trim())
      ? String(data.reserve).trim()
      : facts.find(
          (f) => /join|reserve|register/i.test(`${f.label || ""} ${f.linkText || ""}`) && /^https?:\/\//.test(f.href || ""),
        )?.href;
    const registerAction = reserveUrl ? { "@type": "RegisterAction", target: reserveUrl } : undefined;
    // The Hosts line names who leads the gathering: Google calls them its performers.
    const performer = data.hosts ? authorsOf(data.hosts) : undefined;
    const event = (id, name, day, time, description, allowRegister) => ({
      "@type": "Event",
      "@id": id,
      name,
      description,
      ...eventDates(day, time),
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: data.place ? attendance(data.place) : undefined,
      location: where,
      organizer: { "@id": ORGANIZATION },
      performer,
      offers: offerOf(data.cost, allowRegister ? reserveUrl : undefined),
      url,
      image,
      superEvent: series,
      potentialAction: allowRegister ? registerAction : undefined,
    });
    const events = [event(`${url}#event`, data.title, published, data.time, data.dek, !data.held)];
    if (data.nextEvening?.date) {
      const nextName = data.series?.name
        ? `${data.series.name} — ${data.nextEvening.when || data.nextEvening.date}`
        : data.title;
      events.push(
        event(`${url}#next`, nextName, data.nextEvening.date, data.nextEvening.time, data.series?.description || data.dek, true),
      );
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
    nodes.push(...events, ...videos);
    return { mainEntity: data.series ? `${url}#series` : events[0]["@id"], nodes, videoRefs };
  }

  if (data.app) {
    const software = data.software || {};
    nodes.push(
      {
        "@type": ["WebApplication", "SoftwareApplication"],
        "@id": `${url}#software`,
        name: software.name || data.title,
        description: data.dek,
        url: abs(data.app),
        applicationCategory: software.category,
        operatingSystem: "Web browser",
        softwareVersion: data.version,
        isAccessibleForFree: true,
        featureList: software.features,
        inLanguage: software.languages,
        softwareHelp: software.help ? { "@type": "CreativeWork", url: abs(software.help) } : undefined,
        screenshot: data.films?.[0]?.poster ? abs(data.films[0].poster) : undefined,
        creator: { "@id": ORGANIZATION },
        publisher: { "@id": ORGANIZATION },
        datePublished: published,
        dateModified: updated,
        mainEntityOfPage: { "@id": `${url}#webpage` },
        about,
      },
      ...videos,
    );
    return { mainEntity: `${url}#software`, nodes, videoRefs };
  }

  const doi = facts
    .map((f) => String(f.href || "").match(/^https:\/\/doi\.org\/(10\.\S+)$/))
    .find(Boolean);
  const licence = licenceUrl(facts.find((f) => /^licen[cs]e$/i.test(f.label || ""))?.text);
  const externalSameAs = [...new Set([doi?.[0], data.link].filter(Boolean))];
  const file = data.file
    ? { "@type": "MediaObject", contentUrl: abs(data.file), encodingFormat: "application/pdf" }
    : undefined;
  const articleType = data.type === "method" ? "TechArticle" : data.commissioned_by ? "Report" : "Article";
  nodes.push(
    {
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
      sameAs: externalSameAs.length === 1 ? externalSameAs[0] : externalSameAs.length > 1 ? externalSameAs : undefined,
      associatedMedia: file,
      isAccessibleForFree: true,
      inLanguage: LANGUAGE,
      mainEntityOfPage: { "@id": `${url}#webpage` },
      about,
    },
    ...videos,
  );
  return { mainEntity: `${url}#article`, nodes, videoRefs };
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
    const practiceAreas = [
      ...new Set(
        (data.work?.items || [])
          .filter((w) => w && w.practice === practice.slug && w.where && !/^multi-country$/i.test(w.where))
          .map((w) => w.where),
      ),
    ];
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
        areaServed: (practiceAreas.length ? practiceAreas : site.areaServed || []).map(areaNode),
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
  } else if (data.section === "atlas") {
    const atlas = data.atlas || {};
    const datasetId = abs("/atlas/#dataset");
    if (page.url === "/atlas/") {
      const doiUrl = atlas.doi ? `https://doi.org/${atlas.doi}` : undefined;
      webpage.mainEntity = { "@id": datasetId };
      webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
      graph.push(
        {
          "@type": "Dataset",
          "@id": datasetId,
          name: atlas.dataset || "The Access Lag Atlas",
          description: atlas.subtitle || data.metaDescription,
          url: abs("/atlas/"),
          image: abs(data.ogImage || "/assets/og/atlas.png"),
          version: atlas.version,
          datePublished: atlas.updated || undefined,
          dateModified: atlas.updated || isoDate(modified),
          license: atlas.license_url || "https://creativecommons.org/licenses/by/4.0/",
          isAccessibleForFree: true,
          creator: { "@id": ORGANIZATION },
          publisher: { "@id": ORGANIZATION },
          identifier: atlas.doi ? { "@type": "PropertyValue", propertyID: "DOI", value: atlas.doi } : undefined,
          sameAs: doiUrl,
          spatialCoverage: { "@type": "Place", name: atlas.spatial_coverage || "Africa" },
          temporalCoverage: atlas.temporal_coverage || undefined,
          variableMeasured: [
            { "@type": "PropertyValue", name: "First global regulatory approval date" },
            { "@type": "PropertyValue", name: "National regulatory approval date" },
            { "@type": "PropertyValue", name: "National introduction date" },
            { "@type": "PropertyValue", name: "Approval lag (days)" },
            { "@type": "PropertyValue", name: "Introduction lag (days)" },
            { "@type": "PropertyValue", name: "Product category", description: "vaccine, diagnostic, or medicine" },
          ],
          distribution: [
            { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: abs("/atlas/data/access-lag.csv") },
            { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: abs("/atlas/data/access-lag.json") },
            { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: abs("/atlas/data/datapackage.json") },
          ],
          measurementTechnique: abs("/atlas/methodology/"),
          potentialAction: [
            {
              "@type": "CreateAction",
              name: "Submit verified regulatory or introduction record",
              target: [
                {
                  "@type": "EntryPoint",
                  urlTemplate: abs("/atlas/contribute/"),
                  description: "Contribution policy and submission instructions for human researchers and AI agents",
                },
                {
                  "@type": "EntryPoint",
                  urlTemplate: abs("/api/v1/atlas/submissions"),
                  httpMethod: "POST",
                  encodingType: "application/json",
                  description: "Quarantined staging endpoint for candidate records awaiting human verification",
                },
              ],
            },
          ],
          inLanguage: LANGUAGE,
          mainEntityOfPage: { "@id": `${url}#webpage` },
        },
        breadcrumb(url, [[site.name, "/"], [atlas.dataset || "The Access Lag Atlas", "/atlas/"]]),
      );
    } else if (page.url === "/atlas/contribute/") {
      webpage.about = { "@id": datasetId };
      webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
      graph.push(
        breadcrumb(url, [[site.name, "/"], [atlas.dataset || "The Access Lag Atlas", "/atlas/"], ["Contribute data", page.url]]),
      );
    } else if (page.url === "/atlas/methodology/") {
      webpage.mainEntity = { "@id": `${url}#article` };
      webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
      graph.push(
        {
          "@type": "TechArticle",
          "@id": `${url}#article`,
          headline: `Methodology — ${atlas.dataset || "The Access Lag Atlas"}`,
          description: data.metaDescription,
          url,
          image: abs(data.ogImage || "/assets/og/atlas-methodology.png"),
          author: [{ "@id": ORGANIZATION }],
          publisher: { "@id": ORGANIZATION },
          version: atlas.version,
          license: atlas.license_url || "https://creativecommons.org/licenses/by/4.0/",
          isAccessibleForFree: true,
          inLanguage: LANGUAGE,
          about: { "@id": datasetId },
          mainEntityOfPage: { "@id": `${url}#webpage` },
        },
        breadcrumb(url, [[site.name, "/"], [atlas.dataset || "The Access Lag Atlas", "/atlas/"], ["Methodology", page.url]]),
      );
    } else if (data.product) {
      webpage.about = { "@id": datasetId };
      webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
      graph.push(
        breadcrumb(url, [
          [site.name, "/"],
          [atlas.dataset || "The Access Lag Atlas", "/atlas/"],
          [data.product.name, page.url],
        ]),
      );
    } else if (data.country) {
      webpage.about = { "@id": datasetId };
      webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
      graph.push(
        breadcrumb(url, [
          [site.name, "/"],
          [atlas.dataset || "The Access Lag Atlas", "/atlas/"],
          [data.country.name, page.url],
        ]),
      );
    }
  } else if (data.section === "notes" && data.type) {
    const kind = site.typeList.find((t) => t.key === data.type);
    const { mainEntity, nodes, videoRefs } = noteGraph(data, url, page, modified);
    webpage.mainEntity = { "@id": mainEntity };
    webpage.video = videoRefs;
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
