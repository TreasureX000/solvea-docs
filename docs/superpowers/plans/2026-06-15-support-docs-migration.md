# Support Docs Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export published Help Center articles from the legacy WordPress-backed blog service, excluding `voc_cn` and `voc_en`, into this Mintlify docs repository.

**Architecture:** A Node.js migration script calls the existing public production endpoints for taxonomy, category menu, article list, and article detail. It converts legacy HTML rich text to MDX, writes page files under taxonomy/category directories, generates `docs.json` navigation, and records a migration report for auditing.

**Tech Stack:** Node.js 22, built-in `fetch`, Turndown from the local `shulex-node` checkout, Mintlify `docs.json`, MDX pages.

---

### Task 1: Scaffold Migration Files

**Files:**
- Create: `package.json`
- Create: `scripts/migrate-support-docs.js`
- Create: `docs/superpowers/plans/2026-06-15-support-docs-migration.md`

- [x] **Step 1: Create a minimal package script**

```json
{
  "name": "solvea-docs",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "migrate:support": "node scripts/migrate-support-docs.js"
  }
}
```

- [x] **Step 2: Create the migration script shell**

The script should define source endpoints, excluded taxonomies, output directories, and reusable helpers for fetch, slug sanitization, frontmatter escaping, and file writes.

### Task 2: Fetch Legacy Content

**Files:**
- Modify: `scripts/migrate-support-docs.js`

- [x] **Step 1: Fetch taxonomy descriptions**

Call `https://blog.voc.ai/wp-admin/n/internal/blog/getTermTxonomy`, then filter out `voc_cn` and `voc_en`.

- [x] **Step 2: Fetch category menus**

For each retained taxonomy, call `https://blog.voc.ai/wp-admin/n/internal/blog/getMenu?taxonomyType=support&taxonomyDesc=<taxonomy>`.

- [x] **Step 3: Collect published posts from each menu**

Traverse each menu tree. Keep only `post_status === "publish"`. Preserve category path and `menu_order`.

- [x] **Step 4: Fetch article details**

For each published post, call `https://blog.voc.ai/n/blog/detailData?slug=<post_name>`. Use the returned article whose `taxonomyDesc` matches the requested taxonomy.

### Task 3: Convert And Write Mintlify Docs

**Files:**
- Create: `docs.json`
- Create: `index.mdx`
- Create: generated `.mdx` article files under taxonomy directories
- Create: `migration-report.json`

- [x] **Step 1: Convert HTML to MDX**

Use Turndown with heading, list, link, image, and code block rules. Preserve remote image URLs.

- [x] **Step 2: Write article frontmatter**

Each article includes `title`, `description`, `legacyId`, `legacySlug`, `taxonomy`, `category`, `author`, `date`, and `sourceUrl`.

- [x] **Step 3: Generate Mintlify navigation**

Create a `docs.json` with tabs that match the product areas: Solvea, Helpdesk, Updates, Announcements, Academy. Navigation pages follow the legacy category tree.

- [x] **Step 4: Write migration report**

Record taxonomies, article counts, generated file paths, skipped drafts, and any fetch or conversion errors.

### Task 4: Verify Migration

**Files:**
- Read: `docs.json`
- Read: generated article files
- Read: `migration-report.json`

- [x] **Step 1: Run migration**

Run `npm run migrate:support`.

- [x] **Step 2: Verify JSON syntax**

Run `node -e 'JSON.parse(require("fs").readFileSync("docs.json","utf8")); JSON.parse(require("fs").readFileSync("migration-report.json","utf8")); console.log("json ok")'`.

- [x] **Step 3: Verify expected article**

Check that `variable_in_knowledge_base` exists as an MDX page and contains the converted title `变量在知识库的运用`.

- [x] **Step 4: Summarize counts**

Read `migration-report.json` and report generated page count, taxonomy count, and skipped draft count.
