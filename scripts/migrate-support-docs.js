#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");

const localRequire = createRequire(
  "/Users/huangyexuan/Documents/shulex/gitlab/shulex-node/package.json"
);
const TurndownService = localRequire("turndown");

const ROOT = path.resolve(__dirname, "..");
const SOURCE_BASE = "https://blog.voc.ai";
const EXCLUDED_TAXONOMIES = new Set(["voc_cn", "voc_en"]);
const TAXONOMY_GROUPS = {
  solvea: {
    tab: "Solvea",
    taxonomies: ["bot_cn", "bot_en", "bot_jp"],
  },
  helpdesk: {
    tab: "Helpdesk",
    taxonomies: ["helpdesk_cn", "helpdesk_en"],
  },
  updates: {
    tab: "Updates",
    taxonomies: ["log_cn", "log_en", "log_jp"],
  },
  announcements: {
    tab: "Announcements",
    taxonomies: [
      "announcement_cn",
      "announcement_en",
      "notice_cn",
      "notice_en",
      "notice_jp",
    ],
  },
  academy: {
    tab: "Academy",
    taxonomies: ["training_cn", "training_en", "academy_cn", "academy_en"],
  },
};

const OUTPUT_ENTRIES = [
  "docs.json",
  "index.mdx",
  "migration-report.json",
  ...Object.keys(TAXONOMY_GROUPS),
];

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
  emDelimiter: "_",
  strongDelimiter: "**",
});

turndown.keep(["iframe"]);
turndown.addRule("lineBreaks", {
  filter: ["br"],
  replacement: () => "\n",
});
turndown.addRule("images", {
  filter: "img",
  replacement: (_content, node) => {
    const src = node.getAttribute("src");
    if (!src) return "";
    const alt = normalizeWhitespace(node.getAttribute("alt") || "image");
    return `![${escapeMarkdownAlt(alt)}](${src})`;
  },
});

function stripHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeWhitespace(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function sanitizeSegment(value, fallback = "untitled") {
  const cleaned = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return cleaned || fallback;
}

function escapeYaml(value) {
  return JSON.stringify(String(value || ""));
}

function escapeMarkdownAlt(value) {
  return String(value || "").replace(/\]/g, "\\]");
}

function unwrapMdxExpressions(markdown) {
  return markdown.replace(/[{}]/g, (char) => `\\${char}`);
}

function toMdx(html) {
  const markdown = turndown
    .turndown(String(html || ""))
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return unwrapMdxExpressions(markdown);
}

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function writeFile(filePath, content) {
  ensureDir(filePath);
  fs.writeFileSync(filePath, content);
}

function cleanGeneratedFiles() {
  for (const entry of OUTPUT_ENTRIES) {
    const target = path.join(ROOT, entry);
    if (!fs.existsSync(target)) continue;
    fs.rmSync(target, { recursive: true, force: true });
  }
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      "accept": "application/json",
      "x-language": "en",
    },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  const data = await response.json();
  if (data.code !== 200) {
    throw new Error(`${data.code || "ERR"} ${data.message || data.msg || url}`);
  }
  return data.data;
}

async function getTaxonomies() {
  const data = await fetchJson(
    `${SOURCE_BASE}/wp-admin/n/internal/blog/getTermTxonomy`
  );
  return data
    .map((item) => item.description)
    .filter((taxonomy) => taxonomy && !EXCLUDED_TAXONOMIES.has(taxonomy));
}

async function getMenu(taxonomy) {
  const params = new URLSearchParams({
    taxonomyType: "support",
    taxonomyDesc: taxonomy,
  });
  return fetchJson(
    `${SOURCE_BASE}/wp-admin/n/internal/blog/getMenu?${params.toString()}`
  );
}

async function getDetail(slug, taxonomy) {
  const params = new URLSearchParams({ slug });
  const data = await fetchJson(`${SOURCE_BASE}/n/blog/detailData?${params}`);
  const items = Array.isArray(data) ? data : Object.values(data || {});
  return (
    items.find((item) => item.taxonomyDesc === taxonomy) ||
    items.find((item) => item.post_name === slug) ||
    items[0]
  );
}

function cloneCategory(node) {
  return {
    term_id: node.term_id,
    name: node.name,
    slug: node.slug,
    menu_order: node.menu_order,
    children: [],
    posts: [],
  };
}

function sortByMenuAndName(a, b) {
  const ao = Number.isFinite(a.menu_order) ? a.menu_order : 999999;
  const bo = Number.isFinite(b.menu_order) ? b.menu_order : 999999;
  if (ao !== bo) return ao - bo;
  return String(a.name || a.post_title || "").localeCompare(
    String(b.name || b.post_title || ""),
    "zh-Hans-CN"
  );
}

function collectPublishedPosts(nodes, taxonomy, ancestors = [], posts = []) {
  for (const node of nodes || []) {
    const category = cloneCategory(node);
    const pathParts = [...ancestors, category];
    const postList = [...(node.postList || [])].sort(sortByMenuAndName);
    for (const post of postList) {
      if (post.post_status === "publish") {
        posts.push({
          taxonomy,
          ID: post.ID,
          post_title: post.post_title,
          post_name: post.post_name,
          menu_order: post.menu_order,
          categoryPath: pathParts,
        });
      }
    }
    collectPublishedPosts(node.children || [], taxonomy, pathParts, posts);
  }
  return posts;
}

function taxonomyLabel(taxonomy) {
  const [name, lang] = taxonomy.split("_");
  const langLabel = { cn: "中文", en: "English", jp: "日本語" }[lang] || lang;
  const nameLabel =
    {
      bot: "Solvea",
      log: "Changelog",
      announcement: "Announcement",
      notice: "Notice",
      training: "Training",
      academy: "Academy",
      helpdesk: "Helpdesk",
    }[name] || name;
  return `${nameLabel} ${langLabel}`;
}

function groupForTaxonomy(taxonomy) {
  for (const [groupKey, group] of Object.entries(TAXONOMY_GROUPS)) {
    if (group.taxonomies.includes(taxonomy)) return groupKey;
  }
  return "solvea";
}

function outputPathForPost(post) {
  const group = groupForTaxonomy(post.taxonomy);
  const categorySegments = post.categoryPath.map((category) =>
    sanitizeSegment(category.slug || category.name, String(category.term_id))
  );
  const fileName = `${sanitizeSegment(post.post_name, String(post.ID))}.mdx`;
  return path.join(ROOT, group, post.taxonomy, ...categorySegments, fileName);
}

function pageRef(filePath) {
  return path
    .relative(ROOT, filePath)
    .replace(/\\/g, "/")
    .replace(/\.mdx$/, "");
}

function articleDescription(detail) {
  const text = stripHtml(detail.post_excerpt || detail.post_content);
  return Array.from(text).slice(0, 180).join("");
}

function sourceUrl(detail, post) {
  const slug = detail.post_name || post.post_name;
  const taxonomy = post.taxonomy || detail.taxonomyDesc || "";
  const [section, lang] = taxonomy.split("_");
  const langPrefix = lang === "cn" ? "/cn" : lang === "jp" ? "/jp" : "";
  return `https://www.voc.ai${langPrefix}/docs/${section}/${slug}`;
}

function writeArticle(post, detail) {
  const filePath = outputPathForPost(post);
  const title = normalizeWhitespace(detail.post_title || post.post_title);
  const description = articleDescription(detail);
  const category = post.categoryPath.map((item) => item.name).join(" / ");
  const mdx = toMdx(detail.post_content || "");
  const content = `---\ntitle: ${escapeYaml(title)}\ndescription: ${escapeYaml(
    description
  )}\nlegacyId: ${detail.ID || post.ID}\nlegacySlug: ${escapeYaml(
    detail.post_name || post.post_name
  )}\ntaxonomy: ${escapeYaml(post.taxonomy)}\ncategory: ${escapeYaml(
    category
  )}\nauthor: ${escapeYaml(detail.author_name || "")}\ndate: ${escapeYaml(
    detail.post_date || ""
  )}\nsourceUrl: ${escapeYaml(sourceUrl(detail, post))}\n---\n\n${mdx}\n`;
  writeFile(filePath, content);
  return { filePath, page: pageRef(filePath), title };
}

function addPostToTree(root, post, page) {
  let current = root;
  for (const category of post.categoryPath) {
    let child = current.children.find((item) => item.term_id === category.term_id);
    if (!child) {
      child = {
        term_id: category.term_id,
        name: category.name,
        slug: category.slug,
        menu_order: category.menu_order,
        children: [],
        posts: [],
      };
      current.children.push(child);
    }
    current = child;
  }
  current.posts.push({
    title: page.title,
    page: page.page,
    menu_order: post.menu_order,
  });
}

function categoryNodeToNavigation(node) {
  const pages = [
    ...node.posts.sort(sortByMenuAndName).map((post) => post.page),
    ...node.children.sort(sortByMenuAndName).map(categoryNodeToNavigation),
  ];
  if (pages.length === 1 && node.posts.length === 1 && node.children.length === 0) {
    return pages[0];
  }
  return {
    group: node.name,
    pages,
  };
}

function buildNavigation(taxonomyTrees) {
  const tabs = [];
  for (const [groupKey, group] of Object.entries(TAXONOMY_GROUPS)) {
    const pages = [];
    for (const taxonomy of group.taxonomies) {
      const tree = taxonomyTrees[taxonomy];
      if (!tree) continue;
      const taxonomyPages = [
        ...tree.posts.sort(sortByMenuAndName).map((post) => post.page),
        ...tree.children.sort(sortByMenuAndName).map(categoryNodeToNavigation),
      ];
      if (!taxonomyPages.length) continue;
      pages.push({
        group: taxonomyLabel(taxonomy),
        pages: taxonomyPages,
      });
    }
    if (pages.length) {
      if (groupKey === "solvea") {
        pages.unshift("index");
      }
      tabs.push({ tab: group.tab, pages });
    }
  }
  return { tabs };
}

function docsJson(navigation) {
  return {
    $schema: "https://mintlify.com/docs.json",
    theme: "mint",
    name: "Solvea",
    colors: {
      primary: "#246BFE",
      light: "#EAF1FF",
      dark: "#1F2A44",
    },
    favicon: "/favicon.svg",
    navigation,
  };
}

function writeIndex() {
  writeFile(
    path.join(ROOT, "index.mdx"),
    `---\ntitle: "Solvea Docs"\ndescription: "Migrated Solvea Help Center documentation."\n---\n\n# Solvea Docs\n\nThis repository stores the migrated Help Center article data for Mintlify.\n`
  );
}

async function main() {
  cleanGeneratedFiles();
  const report = {
    source: SOURCE_BASE,
    generatedAt: new Date().toISOString(),
    excludedTaxonomies: [...EXCLUDED_TAXONOMIES],
    taxonomies: {},
    totals: {
      taxonomies: 0,
      publishedPosts: 0,
      generatedPages: 0,
      skippedDrafts: 0,
      errors: 0,
    },
    errors: [],
  };

  const taxonomies = await getTaxonomies();
  const taxonomyTrees = {};

  for (const taxonomy of taxonomies) {
    const menu = await getMenu(taxonomy);
    const publishedPosts = collectPublishedPosts(menu, taxonomy);
    const allMenuPosts = [];
    collectAllPosts(menu, allMenuPosts);
    const skippedDrafts = allMenuPosts.filter(
      (post) => post.post_status !== "publish"
    ).length;
    const treeRoot = {
      name: taxonomyLabel(taxonomy),
      children: [],
      posts: [],
      menu_order: 0,
    };
    taxonomyTrees[taxonomy] = treeRoot;

    report.taxonomies[taxonomy] = {
      publishedPosts: publishedPosts.length,
      skippedDrafts,
      pages: [],
    };
    report.totals.taxonomies += 1;
    report.totals.publishedPosts += publishedPosts.length;
    report.totals.skippedDrafts += skippedDrafts;
    console.log(
      `[${taxonomy}] exporting ${publishedPosts.length} published posts (${skippedDrafts} drafts skipped)`
    );

    for (const post of publishedPosts) {
      try {
        const detail = await getDetail(post.post_name, taxonomy);
        if (!detail || !detail.post_content) {
          throw new Error(`No detail content for ${taxonomy}/${post.post_name}`);
        }
        const page = writeArticle(post, detail);
        addPostToTree(treeRoot, post, page);
        report.taxonomies[taxonomy].pages.push({
          id: post.ID,
          title: page.title,
          slug: post.post_name,
          path: page.page,
          category: post.categoryPath.map((item) => item.name),
        });
        report.totals.generatedPages += 1;
      } catch (error) {
        report.errors.push({
          taxonomy,
          id: post.ID,
          slug: post.post_name,
          message: error.message,
        });
        report.totals.errors += 1;
      }
    }
  }

  writeIndex();
  writeFile(
    path.join(ROOT, "docs.json"),
    `${JSON.stringify(docsJson(buildNavigation(taxonomyTrees)), null, 2)}\n`
  );
  writeFile(
    path.join(ROOT, "migration-report.json"),
    `${JSON.stringify(report, null, 2)}\n`
  );
  console.log(
    `Generated ${report.totals.generatedPages}/${report.totals.publishedPosts} pages across ${report.totals.taxonomies} taxonomies. Errors: ${report.totals.errors}.`
  );
}

function collectAllPosts(nodes, posts) {
  for (const node of nodes || []) {
    posts.push(...(node.postList || []));
    collectAllPosts(node.children || [], posts);
  }
  return posts;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
