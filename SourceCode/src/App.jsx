import Manager from "./components/Manager";
import { local,blog,resume,save,changes,track,saveLook,updateSection } from "./local";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useIsPresent, useReducedMotion } from "motion/react";
import { loadArticles, savePosts, saveSite } from "./articles";
import { Look, useLook, defaults, loadConfig, configKey, material } from "./settings";
import { Appearance, Materials, Inspector } from "./components/Controls";
import { Links, Library, ReadingTools, Search, Subtitle, getView, visiblePosts, articleUrl, urlFor } from "./components/Library";
import ArticleEditor from "./components/ArticleEditor";
import GlassLayer from "./components/GlassLayer";
import Icon from "./components/Icon";
import { configureScene, requestSceneFrame, startGlassScene, WALLPAPER_URL } from "./glassScene";

const spring = { type: "spring", stiffness: 310, damping: 32, mass: 0.9 };
const layoutSpring = { type: "spring", stiffness: 270, damping: 29, mass: 0.9 };

function getArticleFromUrl(articles) {
  const url = new URL(window.location.href);
  const params = url.protocol === "file:" ? new URLSearchParams(url.hash.slice(1)) : url.searchParams;
  const id = params.get("article");
  return articles.find((article) => article.id === id)?.id ?? null;
}

function moveTo(section, reduced) {
  const element = document.getElementById(section);
  element?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
}

function Brand({ onClick }) {
  return (
    <button className="brand" onClick={onClick} aria-label="余白，返回首页">
      <span className="brand-symbol" aria-hidden="true">
        <span />
      </span>
      <span className="brand-name">余白<span className="brand-dot">.</span></span>
    </button>
  );
}

function Navigation({ page, scrolled, disabled, go, write, search, settings }) {
  const { reduced } = useLook();
  return (
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`} inert={disabled}
      onTransitionRun={() => requestSceneFrame(460)}>
      <Brand onClick={() => go("home")} />
      <motion.nav className="glass site-nav" data-kind="nav" aria-label="博客导航"
        initial={reduced ? false : { opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65 }} onAnimationStart={() => requestSceneFrame(800)}>
        <GlassLayer kind="nav" />
        <Links {...{page, go, write, search, settings}} />
      </motion.nav>
    </header>
  );
}

const Hero = memo(function Hero({ onNavigate, profile }) {
  const { reduced } = useLook();
  return (
    <section id="home" className="hero" aria-labelledby="hero-heading">
      <div className="hero-content">
        <motion.div
          className="hero-copy"
          initial={reduced ? false : { opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
        >
          <div className="hero-overline"><span /> 技术 · 设计 · 日常</div>
          <h1 id="hero-heading">留一点<span>余白。</span></h1>
          <Subtitle profile={profile}/>
        </motion.div>
        <motion.button
          className="glass hero-action" data-kind="hero"
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={reduced ? undefined : { scale: 1.045, y: -3 }}
          whileTap={reduced ? undefined : { scale: 0.94 }}
          transition={{ ...spring, opacity: { duration: 0.5, delay: 0.32 } }}
          onAnimationStart={() => requestSceneFrame(900)}
          onHoverStart={() => requestSceneFrame(520)}
          onHoverEnd={() => requestSceneFrame(520)}
          onTapStart={() => requestSceneFrame(520)}
          onClick={() => onNavigate("articles", reduced)}
        >
          <GlassLayer kind="hero" />
          <span className="hero-action-content glass-content">浏览文章 <Icon name="arrowDown" size={20} /></span>
        </motion.button>
      </div>
      <div className="hero-bottom">
        <button className="scroll-cue" onClick={() => onNavigate("articles", reduced)}>
          <span className="scroll-mark" aria-hidden="true"><span /></span>
          <span>向下探索</span>
        </button>
      </div>
    </section>
  );
});

function ArticleMeta({ article }) {
  return (
    <div className="article-meta">
      <time dateTime={article.date.replaceAll(".", "-")}>{article.date}</time>
      <span className="meta-dot" />
      <span className="reading-time"><Icon name="clock" size={13} />{article.minutes} 分钟</span>
    </div>
  );
}

const ArticleCard = memo(function ArticleCard({ article, index, onOpen }) {
  const look = useLook();
  const {reduced, config: {settings: prefs}} = look;
  const scrollAtPress = useRef(null);
  return (
    <motion.button
      className="glass article-card" data-kind="card"
      layoutId={`article-card-${article.id}`}
      data-article-id={article.id}
      style={{ borderRadius: material(look,"card").radius }}
      initial={reduced ? false : { opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.13 }}
      whileHover={reduced ? undefined : { y: -prefs.lift, scale: 1.012 }}
      whileTap={reduced ? undefined : { scale: prefs.press/100, y: -1 }}
      transition={{
        layout: layoutSpring,
        default: {type:"spring", duration:prefs.duration/1000, bounce:prefs.bounce/200},
        opacity: { duration: 0.58, delay: Math.min(index * 0.045, 0.15) },
      }}
      onViewportEnter={() => requestSceneFrame(760)}
      onHoverStart={() => requestSceneFrame(520)}
      onHoverEnd={() => requestSceneFrame(520)}
      onTapStart={() => requestSceneFrame(520)}
      onPointerDown={() => {
        scrollAtPress.current = window.scrollY;
      }}
      onLayoutAnimationStart={() => requestSceneFrame(600)}
      onLayoutAnimationComplete={() => requestSceneFrame()}
      onClick={(event) => {
        const position = event.detail > 0 ? scrollAtPress.current : null;
        onOpen(article, event.currentTarget, position);
        scrollAtPress.current = null;
      }}
    >
      <GlassLayer kind="card" useGpu />
      <div className="article-card-inner glass-content">
        <div className="card-top">
          <span className="category-label"><i />{article.pinned && "置顶 · "}{article.category}</span>
          <ArticleMeta article={article} />
        </div>
        <div className="card-heading">
          <motion.h3 layoutId={`article-title-${article.id}`} transition={layoutSpring}>{article.title}</motion.h3>
          <span className="card-arrow"><Icon name="upRight" size={23} /></span>
        </div>
        <p>{article.excerpt}</p>
        <div className="card-tags">
          {article.series && <span>{article.series}{article.order ? " · "+article.order : ""}</span>}
          {article.tags.map((tag) => <span key={tag}>{tag}</span>)}
        </div>
      </div>
    </motion.button>
  );
});

function ArticleContent({ article }) {
  return (
    <div className="article-text">
      {article.sections.map((section, index) => {
        if (section.type === "heading") return <h3 id={"chapter-"+index} key={index}>{section.text}</h3>;
        if (section.type === "quote") return <blockquote key={index}>{section.text}</blockquote>;
        if (section.type === "code") return (
          <div className="article-code" key={index}>
            <span className="code-language">{section.language}</span>
            <pre><code>{section.text}</code></pre>
          </div>
        );
        return <p key={index}>{section.text}</p>;
      })}
    </div>
  );
}

function DeferredArticleContent({ article, reduced }) {
  const [ready, setReady] = useState(Boolean(reduced));
  const present = useIsPresent();
  useEffect(() => {
    if (!present) return;
    if (reduced) {
      setReady(true);
      return;
    }
    // Mount the prose when its entrance fade begins, independently of the
    // shared-layout shell's initial measurement and spring.
    const timer = window.setTimeout(() => setReady(true), 180);
    return () => window.clearTimeout(timer);
  }, [reduced, present]);

  if (!ready) return null;
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.32 }}
    >
      <ArticleContent article={article} />
    </motion.div>
  );
}

function ArticleDetail({ article, onClose, hasSource, sequence, turn, revise, edit, remove }) {
  const position = sequence.findIndex(a => a.id===article.id);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const scrollRef = useRef(null);
  const progressRef = useRef(null);
  const look = useLook();
  const {reduced} = look;

  useEffect(() => {
    const frame = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);

  const onKeyDown = (event) => {
    if (document.querySelector("dialog[open],.inspector")) return;
    if (event.key === "Tab") {
      const focusable = Array.from(dialogRef.current.querySelectorAll("button, a[href], [tabindex='0']"));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus({ preventScroll: true });
      }
    }
  };

  const updateProgress = useCallback(() => {
    const scroll = scrollRef.current;
    if (!scroll || !progressRef.current) return;
    const max = scroll.scrollHeight - scroll.clientHeight;
    const progress = max > 0 ? scroll.scrollTop / max : 1;
    progressRef.current.style.transform = `scaleX(${progress})`;
  }, []);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(updateProgress);
    observer.observe(scrollRef.current);
    observer.observe(scrollRef.current.querySelector(".detail-inner"));
    return () => observer.disconnect();
  }, [updateProgress]);

  return (
    <>
      <motion.div
        className="detail-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.div className="detail-overlay" layoutRoot onKeyDown={onKeyDown}>
      <motion.article
        ref={dialogRef}
        className="glass detail-shell" data-kind="reader"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
        layoutId={hasSource ? `article-card-${article.id}` : undefined}
        style={{ borderRadius: material(look,"reader").radius }}
        initial={hasSource || reduced ? false : { opacity: 0, y: 26, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={hasSource ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
        transition={{ layout: layoutSpring, default: layoutSpring, opacity: { duration: 0.3 } }}
        onLayoutAnimationStart={() => requestSceneFrame(600)}
        onLayoutAnimationComplete={() => requestSceneFrame()}
        onAnimationStart={() => requestSceneFrame(600)}
      >
        <GlassLayer kind="reader" trackPointer={false} useGpu plane="detail" />
        <div className="detail-reading-progress"><span ref={progressRef} /></div>
        <div
          className="detail-scroll glass-content"
          ref={scrollRef}
          onScroll={updateProgress}
          tabIndex={0}
          aria-label="文章正文"
        >
          <div className="detail-toolbar">
            <motion.button
              type="button"
              ref={closeRef}
              className="glass detail-back" data-kind="tools"
              onClick={onClose}
              whileHover={reduced ? undefined : { scale: 1.04 }}
              whileTap={reduced ? undefined : { scale: 0.92 }}
              onHoverStart={() => requestSceneFrame(600)}
              onHoverEnd={() => requestSceneFrame(600)}
              onTapStart={() => requestSceneFrame(600)}
            >
              <GlassLayer kind="tools" plane="detail" />
              <span className="glass-content detail-back-content"><Icon name="arrowLeft" size={18} /> 返回文章</span>
            </motion.button>
            <ReadingTools article={article} onSave={revise} onEdit={edit} onDelete={remove}/>
          </div>
          <div className="detail-inner">
            <header className="detail-heading">
              <ArticleMeta article={article} />
              <motion.h1
                id="detail-title"
                layoutId={hasSource ? `article-title-${article.id}` : undefined}
                transition={layoutSpring}
              >
                {article.title}
              </motion.h1>
              <motion.p
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.14, duration: 0.28 }}
              >{article.excerpt}</motion.p>
              <div className="card-tags">
                {article.series && <span>{article.series}{article.order ? " · "+article.order : ""}</span>}
          {article.tags.map((tag) => <span key={tag}>{tag}</span>)}
              </div>
            </header>
            {article.sections.some(s=>s.type==="heading") && <details className="toc">
              <summary>文章目录</summary>
              {article.sections.map((s,i)=>s.type==="heading" && <button key={i} onClick={()=>
                document.getElementById("chapter-"+i)?.scrollIntoView({behavior:reduced?"instant":"smooth"})}>{s.text}</button>)}
            </details>}
            <DeferredArticleContent article={article} reduced={reduced} />
            <div className="neighbors row wrap">
              {[-1,1].map(n=>{
                const next=sequence[position+n];
                return next && <button key={n} onClick={()=>turn(next)}>{n<0?"上一篇":"下一篇"} · {next.title}</button>;
              })}
            </div>
          </div>
        </div>
      </motion.article>
      </motion.div>
    </>
  );
}

function useMedia(query) {
  const [value, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => set(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return value;
}

export default function App({ initialSite }) {
  const [config, change] = useState(()=>{
    const saved = blog?.config || loadConfig();
    return { ...saved, settings: { ...defaults, ...saved.settings } };
  });
  const [configError, configWarning] = useState("");
  const [site, setSite] = useState(initialSite);
  const [view, setView] = useState(getView);
  const [popup, show] = useState(local && location.hash==="#backup-error"?"manage":resume?.searchOpen?"search":"");
  const [debug, inspect] = useState(false);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState(resume?.query||"");
  const [warning, warn] = useState(blog?.error||"");
  const restoreSearch = useRef(false);
  const systemDark = useMedia("(prefers-color-scheme: dark)");
  const narrow = useMedia("(max-width: 800px)");
  const compact = useMedia("(max-width: 680px)");
  const prefs = config.settings;
  const dark = prefs.mode === "dark" || (prefs.mode === "system" && systemDark);
  const reduced = useReducedMotion() || prefs.calm;
  const wallpaper = site.wallpaper || WALLPAPER_URL;
  function apply(next) {
    change(next);
    if(local)return saveLook(next,configWarning);
    try {
      localStorage.setItem(configKey, JSON.stringify(next));
      configWarning("");
    } catch {configWarning("本机无法保存外观，请导出配置。")}
  }
  const setOptions = values => apply({...config, settings:{...prefs,...values}});
  const context = {config, apply, setOptions, configError, dark, compact, narrow, wallpaper, reduced, ready};
  const storageFailure = "浏览器无法保存。请在关闭前导出网页，避免丢失内容。";
  async function updateSite(next) {
    if(local) {
      try {setSite(await updateSection(site,next));confirmSave(Date.now());return true}
      catch(e){warn(e.message);return false}
    }
    setSite(next);
    saveSite(next).catch(()=>warn(storageFailure));
    return true;
  }
  useEffect(()=>{
    function key(e) {
      if(e.ctrlKey && e.shiftKey && e.code==="KeyD"){e.preventDefault();inspect(d=>!d)}
      if(debug && e.key==="Escape"){
        e.preventDefault();
        e.stopPropagation();
        inspect(false);
        document.querySelector(".detail-back")?.focus({preventScroll:true});
      } else if (e.key==="Escape" && !document.querySelector("dialog[open],.article-menu") && articleIdRef.current) {
        e.preventDefault();
        closeArticle();
      }
    }
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  },[debug]);
  const [section, setSection] = useState("home");
  const [scrolled, setScrolled] = useState(false);
  const [articles, setArticles] = useState(()=>blog?.posts||loadArticles());
  const [notice, setNotice] = useState("");
  const [saved,confirmSave] = useState(0);
  useEffect(()=>{
    if(!saved)return;
    const timer=setTimeout(()=>confirmSave(0),1700);
    return ()=>clearTimeout(timer);
  },[saved]);
  const editor = useRef(null);
  const [draft,setDraft] = useState(()=>blog?.drafts.find(d=>d.id===resume?.draft));
  const [editing, setEditing] = useState(()=>draft ? articles.find(a=>a.id===draft.post)||{} : null);
  const openEditor = useCallback(() => {
    setDraft(null);setEditing({});
  }, []);
  const [articleId, setArticleId] = useState(() => getArticleFromUrl(articles));
  const [detailActive, setDetailActive] = useState(() => Boolean(articleId));
  const [hasSource, setHasSource] = useState(false);
  const posts = visiblePosts(articles,view);
  const currentArticle = articles.find((article) => article.id === articleId);
  const articleIdRef = useRef(articleId);
  const detailActiveRef = useRef(detailActive);
  const closingRef = useRef(false);
  const restoreAfterExit = useRef(false);
  const scrollPosition = useRef(window.scrollY);
  const triggerRef = useRef(null);
  const navigationIntent = useRef(null);
  const lastScrollTime = useRef(-Infinity);

  const progress=useRef();
  progress.current=()=>({query,searchOpen:popup==="search",draft:editing?editor.current?.dataset.draft||"":"",
    y:detailActive?scrollPosition.current:window.scrollY});
  useEffect(()=>{
    if(!local)return;
    const warning=e=>warn(e.detail);
    window.addEventListener("save-warning",warning);
    const stop=track(()=>progress.current());
    return ()=>{stop();window.removeEventListener("save-warning",warning)};
  },[]);
  useEffect(()=>{if(local)dispatchEvent(new Event("position"))},[editing,view,articleId,popup]);
  useLayoutEffect(() => configureScene(prefs), [prefs]);
  useEffect(() => startGlassScene(prefs.gpu,setReady), [wallpaper,prefs.gpu]);
  useLayoutEffect(()=>{requestSceneFrame(300)},[view,site,articles,detailActive,debug]);
  useLayoutEffect(()=>{
    if(!resume){if(view.page!=="home") moveTo("articles",true);return}
    scrollPosition.current=resume.y;
    window.scrollTo({top:resume.y,behavior:"instant"});
    const timer=setTimeout(()=>{
      const box=document.querySelector(".detail-scroll");
      if(!box)return;
      const block=box.querySelectorAll(".article-text > *")[resume.index];
      if(block && resume.ratio>0){
        const rect=block.getBoundingClientRect();
        box.scrollTop+=rect.top-box.getBoundingClientRect().top+resume.offset*rect.height;
      }else box.scrollTop=resume.ratio*(box.scrollHeight-box.clientHeight);
    },450);
    return ()=>clearTimeout(timer);
  },[]);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useEffect(() => {
    document.title = currentArticle ? `${currentArticle.title} · 余白` : "余白 · 个人博客";
  }, [currentArticle]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 48);
      const articlesTop = document.getElementById("articles")?.getBoundingClientRect().top ?? Infinity;
      const actualSection = articlesTop < window.innerHeight * 0.5 ? "articles" : "home";
      const intent = navigationIntent.current;
      if (intent && intent.section !== actualSection && performance.now() < intent.expires) return;
      navigationIntent.current = null;
      setSection(actualSection);
    };
    const scroll = () => {
      lastScrollTime.current = performance.now();
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const interrupt = () => {
      navigationIntent.current = null;
      scroll();
    };
    const interruptByKey = (event) => {
      if (event.target instanceof HTMLElement &&
          event.target.closest("button, a, input, textarea, select, [contenteditable]")) return;
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
        interrupt();
      }
    };
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", scroll);
    window.addEventListener("wheel", interrupt, { passive: true });
    window.addEventListener("touchstart", interrupt, { passive: true });
    window.addEventListener("keydown", interruptByKey);
    window.addEventListener("scrollend", interrupt);
    return () => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("resize", scroll);
      window.removeEventListener("wheel", interrupt);
      window.removeEventListener("touchstart", interrupt);
      window.removeEventListener("keydown", interruptByKey);
      window.removeEventListener("scrollend", interrupt);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("reading", detailActive);
    if (!detailActive && restoreAfterExit.current) {
      restoreAfterExit.current = false;
      // The main content is interactive again after this React commit.
      if (Math.abs(window.scrollY - scrollPosition.current) > 0.5) {
        window.scrollTo({ top: scrollPosition.current, behavior: "instant" });
      }
      triggerRef.current?.focus({ preventScroll: true });
      requestSceneFrame();
    }
    return () => document.documentElement.classList.remove("reading");
  }, [detailActive]);

  useEffect(() => {
    const onPopState = () => {
      const id = getArticleFromUrl(articles);
      setEditing(null);
      closingRef.current = false;
      setView(getView());
      if(!id && !detailActiveRef.current) {
        const savedY=history.state?.y;
        requestAnimationFrame(()=>Number.isFinite(savedY)?window.scrollTo(0,savedY):moveTo(getView().page==="home"?"home":"articles",true));
      }
      if (id && !detailActiveRef.current) {
        scrollPosition.current = window.scrollY;
        const source = document.querySelector(`[data-article-id="${id}"]`);
        const rect = source?.getBoundingClientRect();
        const visible = rect && rect.bottom > 0 && rect.top < window.innerHeight;
        triggerRef.current = visible ? source : null;
        setHasSource(Boolean(visible));
        detailActiveRef.current = true;
        setDetailActive(true);
      }
      articleIdRef.current = id;
      setArticleId(id);
      requestSceneFrame();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [articles]);

  const openArticle = useCallback((article, trigger, pressPosition) => {
    if (detailActiveRef.current) return;

    triggerRef.current = trigger;
    scrollPosition.current = pressPosition ?? window.scrollY;
    // Stop any in-progress smooth scroll before taking the shared layout snapshot.
    if (Math.abs(window.scrollY - scrollPosition.current) > 0.5 ||
        performance.now() - lastScrollTime.current < 90) {
      window.scrollTo({ top: scrollPosition.current, behavior: "instant" });
    }
    window.history.pushState({ glassBlogArticle: true }, "", articleUrl(article.id));
    articleIdRef.current = article.id;
    detailActiveRef.current = true;
    closingRef.current = false;
    setHasSource(Boolean(trigger));
    setDetailActive(true);
    setArticleId(article.id);
    requestSceneFrame();
  }, []);

  function navigateTo(target, instant=false, args={}) {
    const next={...args,page:target};
    const section=target==="home"?"home":"articles";
    history.replaceState({...history.state,y:window.scrollY},"");
    history.pushState({}, "", urlFor(next));
    setView(next);
    show("");
    setNotice("");
    navigationIntent.current = { section, expires: performance.now() + 1100 };
    setSection(section);
    requestAnimationFrame(()=>moveTo(section,instant||reduced||window.scrollY>innerHeight*0.7));
  }

  async function persist(next,publication) {
    if(local){
      const ops=changes("posts",articles,next);
      if(publication){
        if(publication.base!=null)ops[0].rev=publication.base;
        if(blog.versions[publication.key])ops.push({key:publication.key,action:"discard"});
      }
      try {await save(ops)}
      catch(e){if(publication)throw e;warn(e.message);return false}
      setArticles(next);
      confirmSave(Date.now());
      return true;
    }
    setArticles(next);
    if (!savePosts(next)) warn(storageFailure);
    return true;
  }
  function revise(article,publication) {
    return persist(articles.map(item => item.id === article.id ? article : item),publication);
  }
  async function removeCurrent() {
    if (!currentArticle || closingRef.current) return;
    const next = articles.filter(a => a.id !== currentArticle.id);
    if(await persist(next)) closeArticle();
    setNotice("文章已删除。");
  }
  async function merge(added,publication) {
    if(!await persist([...added,...articles],publication))return;
    navigateTo("articles",true);
    setNotice(`已加入 ${added.length} 篇文章，已显示全部文章。`);
    requestAnimationFrame(() => {
      const card=document.querySelector(`[data-article-id="${added[0].id}"]`);
      card?.focus({ preventScroll: true });
      if(card?.getBoundingClientRect().top>innerHeight*0.8)card.scrollIntoView({block:"center"});
      requestSceneFrame();
    });
  }
  function turn(next) {
    history.replaceState(history.state,"",articleUrl(next.id));
    setHasSource(false);
    articleIdRef.current=next.id;
    setArticleId(next.id);
    requestSceneFrame(500);
  }
  function search(){show("search")}

  function closeArticle() {
    if (!articleIdRef.current || closingRef.current) return;
    closingRef.current = true;
    if (window.history.state?.glassBlogArticle) {
      window.history.back();
    } else {
      window.history.replaceState(null, "", articleUrl(null));
      articleIdRef.current = null;
      setArticleId(null);
    }
    requestSceneFrame();
  }

  function finishExit() {
    if (articleIdRef.current) return;
    detailActiveRef.current = false;
    closingRef.current = false;
    restoreAfterExit.current = true;
    if(restoreSearch.current){restoreSearch.current=false;search()}
    setDetailActive(false);
  }

  return (
    <Look.Provider value={context}>
    <Materials/>
    <MotionConfig reducedMotion={reduced?"always":"user"}>
      <div className="wallpaper-scene" aria-hidden="true">
        <img className="wallpaper-image" src={wallpaper} alt="" fetchPriority="high" />
        <div className="wallpaper-light" />
        <div className="wallpaper-shade" />
      </div>
      <canvas hidden={!prefs.gpu} className="wallpaper-glass-canvas" aria-hidden="true" />
      <LayoutGroup id="liquid-blog">
        <Navigation page={view.page==="home" || view.page==="articles"?section:view.page} scrolled={scrolled}
          disabled={detailActive} go={navigateTo} write={openEditor} search={search} settings={()=>show("appearance")}/>
        <main inert={detailActive}>
          <Hero onNavigate={navigateTo} profile={site.profile}/>
          <Library manage={local?()=>show("manage"):null} view={view} go={navigateTo} all={articles} posts={posts} site={site} update={updateSite}
            open={openArticle} notice={notice} merge={merge} search={search}
            card={(post,i)=><ArticleCard article={post} index={i} onOpen={openArticle}/>}/>
        </main>
        <AnimatePresence initial={false} onExitComplete={finishExit}>
          {currentArticle && (
            <ArticleDetail
              key={currentArticle.id}
              article={currentArticle}
              onClose={closeArticle}
              hasSource={hasSource}
              sequence={currentArticle.series?visiblePosts(articles,{series:currentArticle.series}):posts}
              turn={turn} revise={revise} edit={() => {setDraft(blog?.drafts.find(d=>d.post===currentArticle.id));setEditing(currentArticle)}} remove={removeCurrent}
            />
          )}
        </AnimatePresence>
      </LayoutGroup>
      <datalist id="series-names">{[...new Set(articles.map(a=>a.series).filter(Boolean))].map(name=><option key={name} value={name}/>)}</datalist>
      {editing && <ArticleEditor dialog={editor} saved={draft} original={editing.id?editing:undefined}
        onSave={(article,p)=>editing.id && article.id===editing.id?revise(article,p):merge([article],p)}
        onDismiss={()=>{setEditing(null);setDraft(null)}}/>}
      {popup==="manage" && <Manager close={()=>show("")} edit={d=>{
        show("");setDraft(d);setEditing(articles.find(a=>a.id===d.post)||{});
      }}/> }
      {popup==="appearance" && <Appearance manage={local?()=>show("manage"):null} site={site} update={updateSite} onClose={()=>show("")} onDebug={()=>{show("");inspect(true)}}/>}
      {popup==="search" && <Search {...{articles,query,setQuery}} close={()=>show("")} go={navigateTo}
        open={article=>{restoreSearch.current=true;show("");openArticle(article)}}/>}
      {debug && <Inspector close={()=>inspect(false)}/>}
      {!!saved&&!warning&&<div role="status" className="glass warning confirmed" data-kind="tools">
        <GlassLayer kind="tools" plane="always"/><span className="glass-content">✓ 已保存</span>
      </div>}
      {warning && <div role="alert" className="warning">{warning}<button onClick={()=>warn("")}>关闭</button></div>}
    </MotionConfig>
    </Look.Provider>
  );
}
