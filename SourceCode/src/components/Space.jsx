import { useState, useEffect } from "react";
import { resume } from "../local";
import { readImage } from "../articles";
import { Modal, Pane } from "./Controls";
import Icon from "./Icon";

export const sections = {
  moments: ["动态", "发布动态", "写下今天值得记住的一刻。"],
  projects: ["项目", "添加项目", "把正在做的作品收在这里。"],
  gallery: ["相册", "添加照片", "从本机选择第一张照片。"],
  links: ["书签", "添加书签", "按分组收藏常用网站。"],
  friends: ["友链", "添加友链", "在这里介绍朋友的站点。"],
  profile: ["关于", "编辑资料", ""],
};

export function Avatar({ entry }) {
  return entry.image ? (
    <img className="avatar" src={entry.image} alt="" />
  ) : (
    <span className="avatar">{Array.from(entry.name)[0]}</span>
  );
}

function Edit({ page, item, save, close }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const profile = page === "profile",
    photo = page === "gallery",
    moment = page === "moments",
    project = page === "projects";
  const name = sections[page][0];
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const entry = { ...item };
    for (const [k, v] of data) {
      if (typeof v !== "string") continue;
      entry[k] = v.trim();
      if (!entry[k] && form.elements.namedItem(k)?.required) return setError("必填内容不能为空格。");
    }
    if (entry.url) {
      try {
        const url = new URL(entry.url);
        if (!["https:", "http:"].includes(url.protocol)) throw Error();
        entry.url = url.href;
      } catch {
        return setError("请输入以 https:// 或 http:// 开头的网址。");
      }
    }
    const file = data.get("picture");
    if (data.has("remove")) delete entry.image;
    if (file?.size) {
      setBusy(true);
      try {
        entry.image = await readImage(file, profile || page === "friends" ? 400 : 1600);
      } catch {
        setBusy(false);
        return setError("图片读取失败，请重新选择 JPG、PNG 或 WebP 图片。");
      }
    }
    if (!entry.id) {
      entry.id = crypto.randomUUID();
      entry.date = new Date().toLocaleString("zh-CN", { hour12: false });
    }
    if (form.isConnected) {
      setBusy(true);
      if(!await save(entry)){setBusy(false);setError("保存失败，请保留输入，检查服务或在新页面核对版本。")}
    }
  }
  return (
    <Modal title={item.id && !profile ? "编辑" + name : sections[page][1]} onClose={close}>
      <form className="fields" onSubmit={submit}>
        {!moment && !photo && (
          <label>
            {profile ? "昵称" : name + "名称"}
            <input name="name" defaultValue={item.name} maxLength={80} required />
          </label>
        )}
        {!moment && !photo && (
          <label>
            {profile ? "社交链接" : "网址"}
            <input
              type="url"
              name="url"
              defaultValue={item.url}
              placeholder="https://"
              required={!profile && !project}
            />
          </label>
        )}
        {page === "links" && (
          <label>
            分组
            <input name="group" defaultValue={item.group} placeholder="常用" maxLength={30} />
          </label>
        )}
        {project && (
          <label>
            标签
            <input name="tags" defaultValue={item.tags} placeholder="用逗号分隔" />
          </label>
        )}
        {page !== "links" && (
          <label>
            {moment ? "内容" : photo ? "照片说明" : "简介"}
            <textarea name="text" defaultValue={item.text} required={moment} rows={3} />
          </label>
        )}
        {profile && (
          <label>
            侧栏公告
            <input name="notice" defaultValue={item.notice} maxLength={160} />
          </label>
        )}
        {(photo || moment || profile || page === "friends") && (
          <>
            <label>
              {photo ? "照片" : moment ? "配图" : "头像"}
              <input type="file" name="picture" accept="image/*" required={photo && !item.image} />
            </label>
            {item.image && !photo && (
              <label className="inline">
                <input type="checkbox" name="remove" />
                移除现有图片
              </label>
            )}
            {photo && <small>保存最长边 1600 像素的网页副本，请另存原图。</small>}
          </>
        )}
        {error && <span role="alert">{error}</span>}
        <button className="action" disabled={busy}>
          {busy ? "读取中…" : "保存"}
        </button>
      </form>
    </Modal>
  );
}

function Viewer({ images, index, close }) {
  const [n, setN] = useState(index);
  function step(by) {
    setN((i) => (i + by + images.length) % images.length);
  }
  useEffect(() => {
    function key(e) {
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return (
    <Modal title={`相册 · ${n + 1} / ${images.length}`} onClose={close} className="viewer" kind="gallery">
      <img src={images[n].image} alt={images[n].text} />
      <div className="row">
        <button onClick={() => step(-1)} aria-label="上一张">
          <Icon name="arrowLeft" />
        </button>
        <span>{images[n].text}</span>
        <button onClick={() => step(1)} aria-label="下一张">
          <Icon name="arrowRight" />
        </button>
      </div>
    </Modal>
  );
}

export default function Space({ page, site, update }) {
  const [editing, edit] = useState(null);
  const [view, show] = useState(null);
  const [query, search] = useState(()=>resume?.bookmark||"");
  const profile = page === "profile",
    photo = page === "gallery",
    links = page === "links";
  const [title, add, empty] = sections[page];
  const items = profile ? [site.profile] : site[page];
  const groups = new Map();
  for (const entry of items) {
    if (
      links &&
      ![entry.name, entry.group, entry.url].join(" ").toLowerCase().includes(query.trim().toLowerCase())
    )
      continue;
    const group = links ? entry.group || "常用" : "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(entry);
  }
  async function save(entry) {
    const value = profile
      ? entry
      : editing.id
        ? items.map((i) => (i.id === entry.id ? entry : i))
        : [entry, ...items];
    if(!await update({ ...site, [page]: value }))return false;
    edit(null);
    return true;
  }
  function remove(entry) {
    if (confirm("从本站移除这条" + title + "？"))
      update({ ...site, [page]: items.filter((i) => i !== entry) });
  }
  return (
    <section className="space">
      <Pane className="shelf">
        <div className="row wrap">
          <h2>
            {title}
            {!profile && <sup>{items.length}</sup>}
          </h2>
          {links && (
            <input
              type="search"
              aria-label="搜索书签"
              placeholder="搜索书签"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          )}
          <button className="action" onClick={() => edit(profile ? site.profile : {})}>
            {profile ? "" : "＋ "}
            {add}
          </button>
        </div>
      </Pane>
      {!groups.size && (
        <Pane kind={page} className="empty">
          <span className="brand-symbol">
            <span />
          </span>
          <h3>{query ? "没有匹配的书签" : "还没有" + title}</h3>
          <p>{query ? "换一个关键词试试。" : empty}</p>
        </Pane>
      )}
      {[...groups].map(([group, entries]) => (
        <div key={group}>
          {group && <h3 className="group-name">{group}</h3>}
          <div className={"collection " + page}>
            {entries.map((entry, index) => (
              <Pane kind={page} gpu key={entry.id || page} className="entry">
                {entry.date && page === "moments" && <time>{entry.date}</time>}
                {entry.name && (
                  <h3>
                    {(profile || page === "friends") && <Avatar entry={entry} />}
                    {entry.name}
                  </h3>
                )}
                {photo && (
                  <button
                    className="picture"
                    aria-label={"查看照片 " + (index + 1)}
                    onClick={() => show(index)}
                  >
                    <img src={entry.image} alt={entry.text} />
                  </button>
                )}
                {entry.text && <p>{entry.text}</p>}
                {entry.tags && (
                  <div className="card-tags">
                    {entry.tags
                      .split(/[,，、]/)
                      .filter(Boolean)
                      .map((t, i) => (
                        <span key={i}>{t}</span>
                      ))}
                  </div>
                )}
                {page === "moments" && entry.image && <img src={entry.image} alt="动态配图" />}
                <footer className="row wrap">
                  {entry.url && (
                    <a href={entry.url} target="_blank" rel="noopener noreferrer">
                      {new URL(entry.url).hostname} ↗
                    </a>
                  )}
                  {!profile && (
                    <div>
                      <button onClick={() => edit(entry)}>编辑</button>
                      <button onClick={() => remove(entry)}>删除</button>
                    </div>
                  )}
                </footer>
              </Pane>
            ))}
          </div>
        </div>
      ))}
      {editing && <Edit page={page} item={editing} close={() => edit(null)} save={save} />}
      {view !== null && <Viewer images={items} index={view} close={() => show(null)} />}
    </section>
  );
}
