const samples = [
  {
    id: "liquid-light",
    category: "设计",
    date: "2026.12.21",
    minutes: 5,
    title: "让光线在界面中流动",
    excerpt: "从透明材质到连续动画，探索一个安静而有生命力的网页界面。",
    tags: ["UI", "Motion", "Web"],
    sections: [
      { type: "paragraph", text: "好的交互往往藏在细微的变化里。当指针移过界面，光泽轻轻偏移；当一张卡片被打开，它沿原来的位置延展，像一块被缓缓拉开的玻璃。" },
      { type: "heading", text: "材质的层次" },
      { type: "paragraph", text: "透明、模糊、背景折射与边缘高光共同决定玻璃的质感。将它们放在不同的视觉层，便可以让背景穿透界面，同时保留文字和控件的清晰轮廓。" },
      { type: "paragraph", text: "这块玻璃内的图像与外面的壁纸保持同一套坐标。边缘的位移映射改变背景光线的走向，让纹理在玻璃边界处出现自然弯曲。" },
      { type: "heading", text: "运动带来的连续感" },
      { type: "paragraph", text: "打开文章时，卡片的尺寸、位置和圆角逐渐变化，而标题与正文在适当的时刻出现。返回时沿着同样的空间关系收回，浏览者便能轻松回到先前的位置。" },
      { type: "quote", text: "让每一次变化都从用户刚刚触碰的位置发生。" },
      { type: "heading", text: "为阅读留出空间" },
      { type: "paragraph", text: "有吸引力的界面也需要舒适的阅读体验。导航和少量交互元素可以拥有丰富的光学变化，长篇正文则需要稳定的对比度和宽松的行距。" },
    ],
  },
  {
    id: "small-algorithms",
    category: "编程",
    date: "2026.12.17",
    minutes: 6,
    title: "从一个想法到一段程序",
    excerpt: "用一段简短的代码记录算法思考，从不变量出发，逐步建立清晰的推导。",
    tags: ["C++", "算法"],
    sections: [
      { type: "paragraph", text: "写程序之前，先把问题中的变化与不变的量分开。能够表达不变量，就能知道每一步应该维护什么、哪些情况需要单独考虑。" },
      { type: "heading", text: "一个简单的单调栈例子" },
      { type: "paragraph", text: "在遍历序列的时候，栈中的元素始终保持单调递增。遇到更小或相等的元素，就依次弹出不满足条件的栈顶，再将新元素压入。" },
      { type: "code", language: "C++", text: "vector<int> st;\nfor (int x : a) {\n    while (!st.empty() && st.back() >= x) {\n        st.pop_back();\n    }\n    st.push_back(x);\n}" },
      { type: "heading", text: "复杂度来自操作次数" },
      { type: "paragraph", text: "每个元素至多被压入和弹出一次。虽然循环里出现了 while，所有弹栈的总次数仍然不超过元素数量，因此整体是线性的。" },
    ],
  },
  {
    id: "blue-hour",
    category: "日常",
    date: "2026.12.12",
    minutes: 3,
    title: "蓝色时刻",
    excerpt: "趁天光尚未褪去，保存几段轻盈的想法与日常片刻。",
    tags: ["随想", "日记"],
    sections: [
      { type: "paragraph", text: "傍晚的光线常常让熟悉的事物变得柔和。很短的一段时间里，蓝色逐渐占据天空，城市的灯光也开始清晰起来。" },
      { type: "heading", text: "留下一点空白" },
      { type: "paragraph", text: "记录不需要事事完整。只要留下当天最想记住的一句话、一个片刻，过些时候重新读到它时，就能找回那一点具体的感觉。" },
      { type: "quote", text: "在光线慢慢落下之前，给今天留下一点余白。" },
      { type: "paragraph", text: "于是把这些零散的笔记收进这里。日积月累，它们也会变成一份属于自己的时间记录。" },
    ],
  },
  {
    id: "motion-notes",
    category: "开发笔记",
    date: "2026.12.08",
    minutes: 4,
    title: "自然运动的参数设计",
    excerpt: "关于缓动、弹性和布局变化的一些实现笔记。",
    tags: ["前端", "动画"],
    sections: [
      { type: "paragraph", text: "运动曲线决定界面在时间里的变化方式。弹性响应适合拥有明确起点和终点的交互，较缓慢的淡入则适合内容出现。" },
      { type: "heading", text: "让复杂布局保持流畅" },
      { type: "paragraph", text: "在共享布局转场中，先确定元素的新旧矩形，再由变换完成中间状态。这样能够让元素保持视觉连续，同时减少重复布局带来的开销。" },
      { type: "heading", text: "在适当的时刻停止" },
      { type: "paragraph", text: "动态效果在交互完成后应该结束。用户停下操作时，界面也回到安静的状态，将注意力留给正在阅读的内容。" },
    ],
  },
];

const storageKey = "yubai:posts:" + location.pathname;
const embedded = JSON.parse(document.getElementById("blog-articles").textContent);
export const canExport = Boolean(document.getElementById("blog-app"));

export const snapshot = JSON.parse(document.getElementById("site-data")?.textContent || "{}");
const key = "yubai:space:" + location.pathname;

const original = [...embedded, ...samples.filter(a => !snapshot.omitted?.includes(a.id))];

function missingIds(source, articles) {
  const active = new Set(articles.map(a => a.id));
  return [...new Set(source.map(a => a.id).filter(id => !active.has(id)))];
}

export function loadArticles() {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "[]"); } catch {}
  // Before article deletion was supported, the saved value was a plain array.
  const local = Array.isArray(saved) ? saved : saved.posts;
  const deleted = new Set(saved.deleted);
  const merged = new Map();
  for (const article of [...local, ...original]) {
    if (!deleted.has(article.id) && !merged.has(article.id)) merged.set(article.id, article);
  }
  return [...merged.values()];
}

export function savePosts(posts) {
  try {
    const changes = posts.filter(post => !original.includes(post));
    const deleted = missingIds(original, posts);
    localStorage.setItem(storageKey, JSON.stringify({posts: changes, deleted}));
    return true;
  } catch { return false; }
}

export function importPosts(html, current) {
  const data = html.match(/<script\b[^>]*\bid=["']blog-articles["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!data) throw Error();
  const posts = JSON.parse(data[1]);
  const ids = new Set(current.map(a => a.id));
  const fresh = [];
  if (!Array.isArray(posts)) throw Error();
  for (const a of posts) {
    if (![a.id, a.title, a.date, a.category, a.excerpt, ...a.tags].every(v => typeof v === "string") ||
        !/^[\w-]+$/.test(a.id) || !a.title.trim() || !Array.isArray(a.tags) ||
        !Number.isFinite(a.minutes) || !Array.isArray(a.sections) ||
        !a.sections.every(s => typeof s.text === "string" && (!s.language || typeof s.language === "string")) ||
        (a.series != null && typeof a.series !== "string") || (a.order != null && !Number.isFinite(a.order))) throw Error();
    if (!ids.has(a.id)) fresh.push(a);
    ids.add(a.id);
  }
  return fresh;
}

export function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

import { local,embed } from "./local.js";
export async function exportBlog(articles, site, config) {
  if(local)site=await embed(site);
  const assets = ["wallpaper", "blog-css", "blog-app"].map(id => document.getElementById(id).outerHTML);
  const json = value => JSON.stringify(value).replaceAll("<", "\\u003c");
  const posts = articles.filter(a => !samples.includes(a));
  const images = JSON.stringify(site).match(/data:image\/[^;]+;base64,[a-z0-9+/=]+/gi) || [];
  const mb = images.reduce((total, img) => total + img.length * 0.75, 0) / 1048576;
  if (!confirm(`导出全部 ${articles.length} 篇文章、个人资料、动态、项目、相册、书签、友链和外观。\n包含自选图片 ${images.length} 张，约 ${mb.toFixed(2)} MB。分享前请检查隐私。继续导出？`)) return;
  const file = new Blob([
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>余白 · 个人博客</title><script type="application/json" id="blog-articles">',
    json(posts), '</script><script type="application/json" id="site-data">',
    json({site, config, omitted: missingIds(samples, articles)}), "</script>", ...assets,
    '</head><body><div id="root"></div></body></html>',
  ], { type: "text/html;charset=utf-8" });
  download(file, "余白博客.html");
}

// Keep the whole collection in one transaction so an image never outlives its entry.
let database;
function getDatabase() {
  return database ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("yubai-space", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("sites");
    open.onsuccess = () => resolve(open.result);
    open.onerror = open.onblocked = reject;
  });
}

async function store(site) {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("sites", site ? "readwrite" : "readonly");
    const records = tx.objectStore("sites");
    const query = site ? records.put(site, key) : records.get(key);
    tx.oncomplete = () => resolve(query.result);
    tx.onabort = reject;
  });
}

export async function loadSite() {
  let local;
  try { local = await store(); }
  catch { try { local = JSON.parse(localStorage.getItem(key)); } catch {} }
  return local || snapshot.site || {
    profile: {name:"余白", text:"在光与影之间，写下值得记住的思绪。"},
    moments: [], projects: [], gallery: [], links: [], friends: [],
  };
}

export async function saveSite(site) {
  try { await getDatabase(); }
  catch { localStorage.setItem(key, JSON.stringify(site)); return; }
  await store(site);
}

export async function readImage(file, limit = 1600) {
  if (!file?.size || !/^image\/(png|jpe?g|webp|avif|gif)$/i.test(file.type)) throw Error();
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, limit / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const url = canvas.toDataURL("image/webp", 0.88);
  if (!url.startsWith("data:image/")) throw Error();
  return url;
}

export function formatBody(sections) {
  return sections.map(({ type, text, language }) => {
    if (type === "heading") return "## " + text;
    if (type === "quote") return text.replace(/^/gm, "> ");
    if (type === "code") return ["```" + (language || ""), text, "```"].join("\n");
    return text;
  }).join("\n\n");
}

export function parseBody(body) {
  const sections = [];
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.startsWith("```")) {
      const end = lines.indexOf("```", i + 1);
      if (end > i) {
        sections.push({ type: "code", language: line.slice(3).trim(), text: lines.slice(i + 1, end).join("\n") });
        i = end;
        continue;
      }
    }
    if (line.startsWith("## ")) {
      sections.push({ type: "heading", text: line.slice(3) });
      continue;
    }
    const quote = line.startsWith("> ");
    const text = [quote ? line.slice(2) : line];
    while (i + 1 < lines.length) {
      const next = lines[i + 1];
      if (!next.trim() || /^(## |```)/.test(next) || next.startsWith("> ") !== quote) break;
      text.push(quote ? next.slice(2) : next);
      i++;
    }
    sections.push({ type: quote ? "quote" : "paragraph", text: text.join("\n") });
  }
  return sections;
}
