import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location = { pathname: "/blog.html" };
globalThis.document = { getElementById: id => id === "blog-articles" ? { textContent: "[]" } : null };
const { parseConfig, initialConfig, material } = await import("../src/settings.js");
const { importPosts, loadArticles } = await import("../src/articles.js");
const html = posts => '<script type="application/json" id="blog-articles">' + JSON.stringify(posts) + '</script>';

test("旧网页按 ID 去重并保留段落", () => {
  const old = loadArticles();
  const article = { ...old[0], id: "post-001" };
  assert.deepEqual(importPosts(html([old[0], article, article]), old), [article]);
});

test("无效网页和畸形文章不写入", () => {
  for (const input of ["<html>", html([{}]), html([{ ...loadArticles()[0], sections: null }])]) {
    assert.throws(() => importPosts(input, []));
  }
});

test("范围、颜色和配置版本均需有效", () => {
  for (const config of [
    { settings: { gap: -1 } }, { settings: { text: "url(bad)" } }, { version: 2 },
    { overrides: { card: { bend: 101 } } }, { overrides: { invalid: {} } },
  ]) {
    assert.throws(() => parseConfig(JSON.stringify({ ...initialConfig, ...config })));
  }
});

test("组件覆盖全局，重置后恢复继承", () => {
  const config = parseConfig(JSON.stringify(initialConfig));
  config.overrides = { global: { alpha: 60 }, card: { alpha: 35 } };
  assert.equal(material({ config }, "card").alpha, 35);
  assert.equal(material({ config }, "reader").alpha, 60);
  delete config.overrides.card;
  assert.equal(material({ config }, "card").alpha, 60);
});

test("删除示例和已导出的文章后，重载不会恢复它们", async () => {
  const cache = new Map();
  globalThis.localStorage = {
    getItem: key => cache.get(key),
    setItem: (key, value) => cache.set(key, value),
  };
  const example = loadArticles()[0];
  const included = { ...example, id: "embedded-post" };
  const previous = globalThis.document;
  try {
    globalThis.document = {
      getElementById: id => id === "blog-articles" ? { textContent: JSON.stringify([included]) } : null,
    };
    const lib = await import("../src/articles.js?embedded");
    const before = lib.loadArticles();
    assert.equal(before.length, 5);
    lib.savePosts(before.filter(a => ![included.id, example.id].includes(a.id)));
    assert.equal(lib.loadArticles().length, 3);
    lib.savePosts([]);
    assert.deepEqual(lib.loadArticles(), []);
  } finally {
    globalThis.document = previous;
    delete globalThis.localStorage;
  }
});

test("编辑器保留原文标题、代码块和引用的格式", async () => {
  const { formatBody, parseBody } = await import("../src/articles.js");
  for (const a of loadArticles()) {
    const text = formatBody(a.sections);
    assert.deepEqual(parseBody(text + "\n\n新增内容").slice(0, -1), a.sections);
  }
  assert.deepEqual(parseBody("段落\n## 小标题\n下一段"), [
    {type:"paragraph", text:"段落"}, {type:"heading", text:"小标题"}, {type:"paragraph", text:"下一段"}
  ]);
});

test("旧版本机文章可直接编辑，删除后不再载入", async () => {
  const { savePosts } = await import("../src/articles.js");
  const article = { ...loadArticles()[0], id: "post-old" };
  let saved = JSON.stringify([article]);
  globalThis.localStorage = {
    getItem: () => saved,
    setItem: (_, value) => { saved = value; },
  };
  try {
    const [old, ...others] = loadArticles();
    assert.deepEqual(old, article);
    const edited = { ...old, title: "改后的标题", pinned: true };
    assert.ok(savePosts([edited, ...others]));
    assert.deepEqual(loadArticles(), [edited, ...others]);
    assert.ok(savePosts(others));
    assert.deepEqual(loadArticles(), others);
  } finally {
    delete globalThis.localStorage;
  }
});

test("旧外观补齐按钮留白，两个方向分别校验", () => {
  const old = JSON.stringify({ version: 1, settings: { padding: 37 }, overrides: {} });
  const config = parseConfig(old);
  assert.equal(config.settings.buttonX, 18);
  assert.equal(config.settings.buttonY, 11);
  assert.equal(config.settings.padding, 37);
  for (const settings of [{ buttonX: -1 }, { buttonY: 1000 }]) {
    assert.throws(() => parseConfig(JSON.stringify({ ...config, settings })));
  }
});
