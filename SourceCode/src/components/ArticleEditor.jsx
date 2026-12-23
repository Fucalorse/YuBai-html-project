import { local,blog,save } from "../local";
import { useRef,useLayoutEffect, useState } from "react";
import { formatBody, parseBody } from "../articles";
import GlassLayer from "./GlassLayer";
import { SeriesFields, meta } from "./Library";
import Icon from "./Icon";

export default function ArticleEditor({ dialog, onSave, saved, original, onDismiss }) {
  const [error, setError] = useState("");

  const draft = original ? formatBody(original.sections) : "";
  const titleId = original ? "edit-existing-title" : "editor-title";
  const [id]=useState(()=>saved?.id||crypto.randomUUID());
  const post=saved?.post||original?.id||"";
  const [base]=useState(()=>saved?.base??blog?.versions["posts/"+post]??0);
  const stale=post && local && (!original || base!==blog.versions["posts/"+post]);
  const key="drafts/"+id;
  const pending=useRef({task:Promise.resolve(),dirty:false});
  const [status,note]=useState(saved?"草稿已保存":"输入后自动保存草稿");
  const [busy,wait]=useState(false);
  useLayoutEffect(()=>{
    const node=dialog.current;
    node.showModal();
    const form=node.querySelector("form");
    if(saved){
      for(const input of form.elements){
        if(!input.name)continue;
        if(input.type==="checkbox")input.checked=!!saved.form[input.name];
        else input.value=saved.form[input.name]??"";
      }
      if(saved.revision)blog.versions[key]=saved.revision;
    }
    form.elements.title.focus();
    return ()=>{clearTimeout(pending.current.timer);clearTimeout(pending.current.limit)};
  },[]);

  function flush(){
    const p=pending.current;
    clearTimeout(p.timer);clearTimeout(p.limit);p.limit=null;
    if(!local || !p.dirty)return p.task;
    const form=Object.fromEntries(new FormData(dialog.current.querySelector("form")));
    p.dirty=false;
    p.task=p.task.catch(()=>{}).then(()=>save([{key,value:{form,base,post}}])).then(()=>{
      if(!p.dirty)note("草稿已保存");
    }).catch(e=>{
      p.dirty=true;
      note("保存失败");
      setError(e.message);
      throw e;
    });
    return p.task;
  }
  function input(){
    setError("");
    if(!local)return;
    note("保存中…");
    const p=pending.current;
    p.dirty=true;
    clearTimeout(p.timer);
    const schedule=()=>flush().catch(()=>{});
    p.timer=setTimeout(schedule,450);
    p.limit??=setTimeout(schedule,4000);
  }
  async function dismiss(){
    if(busy)return;
    try{await flush();dialog.current.close()}catch{}
  }
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = data.get("title").trim();
    const body = data.get("body").trim();
    if (!title || !body) {
      setError("请填写标题和正文，不能只输入空格。");
      form.elements.namedItem(!title ? "title" : "body").focus();
      return;
    }

    const now = new Date();
    const tags = data
      .get("tags")
      .split(/[,，、]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    const summary = Array.from(body.replace(/\s+/g, " "));
    const article = {
      id: original?.id ?? "post-" + crypto.randomUUID(),
      title,
      ...meta(data),
      category: data.get("category").trim() || "随笔",
      tags: [...new Set(tags)],
      date:
        original?.date ??
        [now.getFullYear(), now.getMonth() + 1, now.getDate()]
          .map((part) => String(part).padStart(2, "0"))
          .join("."),
      minutes:
        original && draft === body
          ? original.minutes
          : Math.max(1, Math.ceil(body.replace(/\s/g, "").length / 400)),
      excerpt: data.get("excerpt").trim() || summary.slice(0, 60).join("") + (summary.length > 60 ? "…" : ""),
      sections: original && draft === body ? original.sections : parseBody(body),
    };
    const copy=event.nativeEvent.submitter?.value==="copy";
    if(stale&&!copy)return;
    wait(true);
    try {
      if(copy)article.id="post-"+crypto.randomUUID();
      if(!copy)await flush();
      else {
        clearTimeout(pending.current.timer);clearTimeout(pending.current.limit);
        await pending.current.task.catch(()=>{});
      }
      await onSave(article,local?{key:copy?"":key,base:copy?0:base}:undefined);
      dialog.current.close();
    } catch(e){setError(e.message);note("保存失败");wait(false)}
  }

  return (
    <dialog
      className="editor glass"
      data-kind="editor"
      ref={dialog}
      data-draft={id}
      onCancel={e=>{e.preventDefault();dismiss()}}
      aria-labelledby={titleId}
      onClose={() => {
        setError("");
        onDismiss?.();
      }}
    >
      <GlassLayer kind="editor" plane="always" trackPointer="light" />
      <form className="glass-content" onSubmit={submit} onInput={input} inert={busy}>
        <header>
          <h2 id={titleId}>{original ? "编辑文章" : "写文章"}</h2>
          <button type="button" aria-label="关闭编辑器" onClick={dismiss}>
            <Icon name="close" />
          </button>
        </header>
        <label>
          标题
          <input
            name="title"
            defaultValue={original?.title}
            required
            maxLength={100}
            placeholder="给文章起个名字"
          />
        </label>
        <div className="editor-meta">
          <label>
            分类
            <input name="category" defaultValue={original?.category} maxLength={12} placeholder="随笔" />
          </label>
          <label>
            标签
            <input
              name="tags"
              defaultValue={original?.tags.join("，")}
              maxLength={90}
              placeholder="用逗号分隔"
            />
          </label>
        </div>
        <SeriesFields article={original} />
        <label>
          摘要
          <input
            name="excerpt"
            defaultValue={original?.excerpt}
            maxLength={160}
            placeholder="留空时自动摘取正文开头"
          />
        </label>
        <label>
          正文
          <textarea
            name="body"
            defaultValue={draft}
            required
            placeholder="空行分段，行首加 ## 和空格创建小标题…"
          />
        </label>
        {(error||stale) && <span role="alert">{error||"原文已修改或移入回收站，请核对后另存副本。"}</span>}
        <footer>
          <span role="status">{local?status:"文章保存在本机浏览器，请导出网页备份。"}</span>
          {local&&(error||stale)&&<button type="submit" value="copy">另存副本</button>}
          {!stale&&<button className="primary" type="submit">
            {original ? "保存修改" : "保存文章"} <Icon name="arrowRight" size={16} />
          </button>}
        </footer>
      </form>
    </dialog>
  );
}
