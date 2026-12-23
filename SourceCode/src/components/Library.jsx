import { useState, useEffect, useRef } from "react";
import { requestSceneFrame } from "../glassScene";
import { useLook } from "../settings";
import { local } from "../local";
import { canExport, exportBlog, importPosts } from "../articles";
import { Modal, Pane } from "./Controls";
import Space, { Avatar, sections } from "./Space";
import Icon from "./Icon";
import GlassLayer from "./GlassLayer";

const titles = {
  home: "首页",
  discover: "探索",
  articles: "全部文章",
  archive: "归档",
  category: "分类",
  tag: "标签",
  series: "系列",
};
for (const [key, [name]] of Object.entries(sections)) titles[key] = name;
const menus = {
  首页: ["home", "discover"],
  文章: ["articles", "archive", "category", "tag", "series"],
  我的: ["moments", "projects", "gallery", "links"],
};
const filters = ["category", "tag", "series", "archive", "q"];

function params() {
  return location.protocol === "file:"
    ? new URLSearchParams(location.hash.slice(1))
    : new URLSearchParams(location.search);
}
export function getView() {
  const args = params();
  const page = args.get("page");
  const view = { page: Object.hasOwn(titles, page) ? page : "home" };
  for (const k of filters) if (args.get(k)) view[k] = args.get(k);
  return view;
}
export function urlFor(view, id) {
  const url = new URL(location.href);
  const args = params();
  for (const name of ["page", ...filters, "article"]) args.delete(name);
  if (view.page !== "home") args.set("page", view.page);
  for (const k of filters) if (view[k]) args.set(k, view[k]);
  if (id) args.set("article", id);
  if (url.protocol === "file:") url.hash = args.toString();
  else url.search = args.toString();
  return url;
}
export function articleUrl(id) {
  return urlFor(getView(), id);
}

export function Links({ page, go, write, search, settings }) {
  const [menu, setMenu] = useState("");
  const ref = useRef();
  useEffect(() => {
    const outside = (e) => {
      if (!ref.current.contains(e.target) && !e.target.closest(".inspector")) setMenu("");
    };
    const esc = (e) => {
      if (e.key === "Escape") setMenu("");
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  function choose(id) {
    setMenu("");
    go(id);
  }
  const link = (id) => (
    <button
      key={id}
      className="nav-tab"
      aria-current={page === id ? "page" : undefined}
      onClick={() => choose(id)}
    >
      {titles[id]}
    </button>
  );
  function dropdown(name, items) {
    return (
      <div key={name} className={"drop " + (name === "菜单" ? "phone" : "desktop")}>
        <button
          className="nav-tab"
          aria-label={name}
          aria-expanded={menu === name}
          aria-current={items.includes(page) ? "page" : undefined}
          onClick={() => setMenu(menu === name ? "" : name)}
        >
          {name === "菜单" ? (
            <Icon name="menu" />
          ) : (
            <>
              {name}
              <Icon name="down" size={13} />
            </>
          )}
        </button>
        {menu === name && (
          <Pane className="drop-menu" kind="menu">
            {items.map(link)}
          </Pane>
        )}
      </div>
    );
  }
  return (
    <div className="nav-tabs glass-content" ref={ref}>
      {dropdown("菜单", Object.keys(titles))}
      {Object.entries(menus).map(([name, items]) => dropdown(name, items))}
      <div className="desktop">
        {link("friends")}
        {link("profile")}
      </div>
      <button
        className="nav-tab tool"
        aria-label="搜索"
        title="搜索"
        onClick={() => {
          setMenu("");
          search();
        }}
      >
        <Icon name="search" />
      </button>
      <button
        className="nav-tab tool"
        aria-label="外观"
        title="外观设置"
        onClick={() => {
          setMenu("");
          settings();
        }}
      >
        <Icon name="settings" />
      </button>
      <button
        className="nav-tab primary"
        onClick={() => {
          setMenu("");
          write();
        }}
      >
        <Icon name="write" size={16} />
        写文章
      </button>
    </div>
  );
}

export function Subtitle({ profile }) {
  const { config, reduced } = useLook();
  const text = "在光与影之间，写下值得记住的思绪。";
  const [count, set] = useState(0);
  const enabled = config.settings.typing && !reduced;
  useEffect(() => {
    if (!enabled) return;
    set(0);
    let n = 0;
    const id = setInterval(() => {
      set(++n);
      if (n >= text.length) clearInterval(id);
    }, 110);
    return () => clearInterval(id);
  }, [enabled]);
  return (
    <p>
      {enabled ? text.slice(0, count) : text}
      {enabled && count < text.length && "│"}
      {profile.url && (
        <a className="social" href={profile.url} target="_blank" rel="noreferrer">
          {new URL(profile.url).hostname} ↗
        </a>
      )}
    </p>
  );
}

function matches(a, q) {
  return (
    !q ||
    [a.title, a.excerpt, a.category, ...a.tags, a.series, ...a.sections.map((s) => s.text)]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase())
  );
}
function recent(a, b) {
  return b.date.localeCompare(a.date);
}
export function visiblePosts(articles, view) {
  const result = articles.filter(
    (a) =>
      matches(a, view.q) &&
      (!view.category || view.category === a.category) &&
      (!view.tag || a.tags.includes(view.tag)) &&
      (!view.archive || a.date.startsWith(view.archive)) &&
      (!view.series || a.series === view.series),
  );
  if (view.series)
    return result.sort(
      (a, b) => (a.order || Infinity) - (b.order || Infinity) || a.date.localeCompare(b.date),
    );
  if (["discover", "archive"].includes(view.page)) return result.sort(recent);
  return result.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || recent(a, b));
}

export function Search({ articles, close, go, open, query, setQuery }) {
  const results = visiblePosts(articles, { q: query });
  return (
    <Modal title="搜索文章" kind="search" onClose={close}>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          go("articles", false, { q: query.trim() });
        }}
      >
        <input
          type="search"
          autoFocus
          aria-label="搜索文章"
          placeholder="搜索标题、正文、标签或系列"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="action">查看全部</button>
      </form>
      <p>{results.length ? results.length + " 篇文章" : "没有匹配的内容，换一个关键词试试。"}</p>
      {results.map((a) => (
        <button className="result" key={a.id} onClick={() => open(a)}>
          <strong>{a.title}</strong>
          <small>
            {a.category} · {a.date}
          </small>
        </button>
      ))}
    </Modal>
  );
}

function Facets({ type, all, view, go, side = false }) {
  const [more, expand] = useState(false);
  const map = new Map();
  for (const a of [...all].sort(recent)) {
    const keys = type === "tag" ? a.tags : [type === "archive" ? a.date.slice(0, 7) : a[type]];
    for (const k of keys)
      if (k) {
        const group = map.get(k) || { count: 0, latest: a.date };
        group.count++;
        map.set(k, group);
      }
  }
  return (
    <div className={"facets " + type}>
      {(!side || more ? [...map] : [...map].slice(0, 8)).map(([k, group]) => (
        <button
          key={k}
          aria-pressed={view[type] === k}
          onClick={() =>
            go("articles", true, { ...view, page: "articles", [type]: view[type] === k ? "" : k })
          }
        >
          {k}
          <small>{group.count}</small>
          {type === "series" && <small>更新于 {group.latest}</small>}
        </button>
      ))}
      {side && map.size > 8 && <button onClick={() => expand(!more)}>{more ? "收起" : "更多"}</button>}
      {!map.size && <p>还没有系列。写作或阅读时可以为文章设置系列。</p>}
    </div>
  );
}

export function Library({ manage, view, go, all, posts, site, update, open, card, notice, merge, search }) {
  const { config, setOptions, narrow } = useLook();
  const { page } = view;
  const { profile } = site;
  const grid = config.settings.grid;
  const [message, say] = useState("");
  useEffect(() => say(""), [view]);
  const previous = useRef();
  const personal = Object.hasOwn(sections, page);
  const index = ["tag", "category", "series", "archive"].includes(page);
  const active = filters.filter((k) => view[k]);
  async function migrate(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    try {
      const added = importPosts(await file.text(), all);
      if (added.length) {
        say("");
        merge(added);
      } else say("没有新文章，已跳过重复内容。");
    } catch {
      say("无法读取文章，请选择余白导出的 HTML。");
    }
  }
  function random() {
    let options = all.filter((a) => a.id !== previous.current);
    const article = options[Math.floor(Math.random() * options.length)] || all[0];
    previous.current = article.id;
    open(article);
  }
  const facet = (type) => <Facets {...{ type, all, view, go }} />;
  const profileContent = (
    <Pane className="profile-box" kind="profile" gpu>
      <button className="profile-head" onClick={() => go("profile")}>
        <Avatar entry={profile} />
        <strong>{profile.name}</strong>
      </button>
      {profile.text && <p>{profile.text}</p>}
      {profile.notice && <p className="announcement">公告 · {profile.notice}</p>}
      {["category", "tag"].map((type) => (
        <div key={type}>
          <h4>{titles[type]}</h4>
          <Facets {...{ type, all, view, go }} side />
        </div>
      ))}
    </Pane>
  );
  return (
    <section id="articles" className="articles-section">
      <div className="articles-layout">
        <aside className="section-intro">
          <div className="section-kicker">
            <span />
            文章记录
          </div>
          <h2>
            微光与笔记<span>。</span>
          </h2>
          <div className="article-tools">
            <span className="section-count">{all.length} 篇文章</span>
            {manage && <button className="export-blog" onClick={manage}><Icon name="settings" size={15}/>数据管理</button>}
            {canExport && (
              <button className="export-blog" onClick={() => exportBlog(all, site, config).catch(e=>alert(e.message))}>
                <Icon name="download" size={15} />
                导出网页
              </button>
            )}
            <label className="file">
              导入旧文
              <input type="file" accept=".html,.htm" onChange={migrate} />
            </label>
          </div>
          {(message || notice) && (
            <div role="status" className="save-notice">
              {message || notice}
            </div>
          )}
          <details className="profile-fold" open={!narrow} onToggle={() => requestSceneFrame(100)}>
            <summary>资料 · 分类 · 标签</summary>
            {profileContent}
          </details>
        </aside>
        {personal ? (
          <Space key={page} {...{ site, update, page }} />
        ) : (
          <div className="library">
            <Pane className="shelf">
              <div className="row wrap">
                <h2>
                  {page === "home" ? "全部文章" : titles[page]}
                  <sup>{posts.length}</sup>
                </h2>
                <div className="row view-buttons">
                  {page === "discover" && all.length > 0 && <button onClick={random}>随机读一篇</button>}
                  <button onClick={search} aria-label="搜索文章">
                    <Icon name="search" size={18} />
                  </button>
                  <button onClick={() => setOptions({ grid: false })} aria-label="列表" aria-pressed={!grid}>
                    <Icon name="list" size={19} />
                  </button>
                  <button onClick={() => setOptions({ grid: true })} aria-label="网格" aria-pressed={grid}>
                    <Icon name="grid" size={17} />
                  </button>
                </div>
              </div>
              {index && facet(page)}
              {page === "discover" && (
                <>
                  <h4>系列</h4>
                  {facet("series")}
                  <h4>近期文章</h4>
                </>
              )}
              {!!active.length && (
                <div className="facets">
                  {active.map((k) => (
                    <button key={k} onClick={() => go("articles", true, { ...view, [k]: "" })}>
                      {titles[k] || "搜索"} · {view[k]} ×
                    </button>
                  ))}
                  <button onClick={() => go("articles", true)}>全部清除</button>
                </div>
              )}
            </Pane>
            {posts.length ? (
              <div className={"article-list " + (grid ? "grid" : "")}>
                {posts.map((post, i) => (
                  <div className="article-item" key={post.id}>
                    {page === "archive" && post.date.slice(0, 7) !== posts[i - 1]?.date.slice(0, 7) && (
                      <h3 className="month">{post.date.slice(0, 7)}</h3>
                    )}
                    {card(post, i)}
                  </div>
                ))}
              </div>
            ) : (
              <Pane className="empty">
                {all.length
                  ? "没有符合条件的文章，请调整筛选条件。"
                  : "还没有文章。点击「写文章」开始创作，或选择「导入旧文」。"}
              </Pane>
            )}
          </div>
        )}
      </div>
      <button className="back-top" onClick={() => go("home")}>
        回到首屏 <Icon name="arrowRight" size={16} className="back-top-icon" />
      </button>
    </section>
  );
}

export function SeriesFields({ article = {}, seriesOnly = false }) {
  return (
    <>
      <div className="editor-meta">
        <label>
          篇序
          <input
            type="number"
            name="order"
            defaultValue={article.order || ""}
            min="1"
            max="9999"
            placeholder="可选"
          />
        </label>
        <label>
          系列
          <input
            name="series"
            list="series-names"
            maxLength={40}
            defaultValue={article.series}
            placeholder="新建或选择，留空退出系列"
          />
        </label>
      </div>
      {!seriesOnly && (
        <label className="inline">
          <input type="checkbox" name="pinned" defaultChecked={article.pinned} />
          置顶文章
        </label>
      )}
    </>
  );
}
export function meta(data) {
  const series = data.get("series").trim();
  return { series, order: series ? Number(data.get("order")) : 0, pinned: data.has("pinned") };
}

export function ReadingTools({ article, onSave, onEdit, onDelete }) {
  const [panel, setPanel] = useState("");
  const container = useRef(null);
  const toggle = useRef(null);
  const close = () => {
    setPanel("");
    toggle.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (panel !== "menu") return;
    function outside(event) {
      if (!container.current?.contains(event.target)) setPanel("");
    }
    function key(event) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [panel]);

  function select(action) {
    close();
    if (action === "edit") onEdit();
    else if (action === "pin") onSave({ ...article, pinned: !article.pinned });
    else setPanel(action);
  }

  return (
    <div className="article-tools-menu" ref={container}>
      <button
        className="manage"
        ref={toggle}
        aria-label="更多"
        aria-expanded={panel === "menu"}
        onClick={() => setPanel(panel === "menu" ? "" : "menu")}
      >
        <Icon name="more" size={19} />
        更多
      </button>
      {panel === "menu" && (
        <div className="article-menu glass" data-kind="menu" role="group" aria-label="文章管理">
          <GlassLayer kind="menu" plane="detail" />
          <div className="glass-content">
            <button onClick={() => select("edit")}>
              <Icon name="write" size={17} />
              编辑文章
            </button>
            <button onClick={() => select("pin")}>
              <Icon name="pin" size={17} />
              {article.pinned ? "取消置顶" : "置顶文章"}
            </button>
            <button onClick={() => select("series")}>
              <Icon name="series" size={17} />
              系列管理
            </button>
            <button className="remove-post" onClick={() => select("delete")}>
              <Icon name="trash" size={17} />
              删除文章
            </button>
          </div>
        </div>
      )}
      {panel === "series" && (
        <Modal title="系列管理" onClose={close}>
          <form
            className="fields"
            onSubmit={async (event) => {
              event.preventDefault();
              const { series, order } = meta(new FormData(event.currentTarget));
              if(!await onSave({ ...article, series, order }))return;
              close();
            }}
          >
            <SeriesFields article={article} seriesOnly />
            <small>填写系列名即可新建或加入系列。清空名称后保存可退出系列。</small>
            <button className="action">保存设置</button>
          </form>
        </Modal>
      )}
      {panel === "delete" && (
        <Modal title="删除文章" onClose={close} className="delete-dialog">
          <p>
            确定删除《<strong>{article.title}</strong>》吗？
          </p>
          <p>{local?"文章将移入回收站，可在数据管理中还原。":"删除后无法撤销。此前导出的网页仍会保留这篇文章。"}</p>
          <div className="row">
            <button onClick={close}>取消</button>
            <button
              className="action"
              onClick={() => {
                close();
                onDelete();
              }}
            >
              确认删除
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
