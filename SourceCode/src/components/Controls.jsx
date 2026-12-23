import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { base, defaults, groups, initialConfig, material, parseConfig, targets, useLook } from "../settings";
import { download, readImage } from "../articles";
import { requestSceneFrame } from "../glassScene";
import GlassLayer from "./GlassLayer";
import Icon from "./Icon";

export function Materials() {
  const look = useLook();
  const {
    dark,
    config: { settings: s },
    reduced,
  } = look;
  const filter = `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%)`;
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.classList.toggle("calm", reduced);
  }, [dark, reduced]);
  const surfaces = Object.keys(targets).map((kind) => {
    const m = material(look, kind);
    return `.glass[data-kind="${kind}"] {
      --texture-opacity:${m.texture / 100}; --lens-blur:${m.blur}px;
      --light-x:${m.lightX}%; --light-y:${m.lightY}%; --spot:${m.spread}px; --shine:${m.light / 100};
      --rim:${s.border ? m.rim : 0}px; --edge:${s.border ? m.edge / 100 : 0}; --inner:${m.inner / 100};
      --glass-fill:color-mix(in srgb,${m.tint} ${m.alpha}%,transparent);
      --curve:${m.radius}px; border-radius:var(--curve);
      box-shadow:0 12px 36px rgb(2 29 54 / ${s.shadow ? m.outer : 0}%);
    }`;
  });
  return (
    <style>
      {`:root {
    --accent:${s.accent}; --max:${s.width}px; --side:${s.sidebar}px; --margin:${s.margin}px;
    --columns:${s.columns}px; --gap:${s.gap}px; --pad:${s.padding}px; --title:${s.headline}px;
    --button-x:${s.buttonX}px; --button-y:${s.buttonY}px;
    --font:${s.font}px; --weight:${s.weight}; --tracking:${s.tracking}px; --leading:${s.leading};
    --ink:${dark ? "#eaf7ff" : s.text}; --duration:${s.duration}ms;
    --photo:${filter}; --shade:${s.shade / 100};
  }` + surfaces.join("")}
    </style>
  );
}

export function Pane({ kind = "tools", className = "", children, gpu = false }) {
  return (
    <div data-kind={kind} className={"glass pane " + className}>
      <GlassLayer kind={kind} useGpu={gpu} />
      <div className="glass-content">{children}</div>
    </div>
  );
}

export function Modal({ title, children, onClose, kind = "editor", className = "" }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const node = ref.current;
    node.showModal();
    requestSceneFrame(300);
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"glass popup " + className}
      data-kind={kind}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <GlassLayer kind={kind} plane="always" trackPointer="light" />
      <div className="glass-content popbody">
        <header className="row">
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function Switch({ name, label }) {
  const {
    config: { settings },
    setOptions,
  } = useLook();
  return (
    <label className="row toggle">
      {label}
      <input
        type="checkbox"
        checked={settings[name]}
        onChange={(e) => setOptions({ [name]: e.target.checked })}
      />
    </label>
  );
}

export function Appearance({ site, update, onDebug, onClose, manage }) {
  const {
    config: { settings: s },
    setOptions,
  } = useLook();
  const [error, setError] = useState("");
  async function changeImage(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    try {
      update({ ...site, wallpaper: await readImage(file, 3840) });
      setError("");
    } catch {
      setError("壁纸读取失败，请选择有效的本地图片。");
    }
  }
  return (
    <Modal title="外观设置" onClose={onClose} kind="menu" className="appearance">
      <div className="segment">
        {[
          ["light", "浅色"],
          ["dark", "深色"],
          ["system", "跟随系统"],
        ].map(([id, title]) => (
          <button key={id} aria-pressed={s.mode === id} onClick={() => setOptions({ mode: id })}>
            {title}
          </button>
        ))}
      </div>
      <label className="row">
        主题色
        <input
          aria-label="主题色"
          type="color"
          value={s.accent}
          onChange={(e) => setOptions({ accent: e.target.value })}
        />
      </label>
      <Switch name="grid" label="文章网格布局" />
      <Switch name="border" label="玻璃描边" />
      <Switch name="shadow" label="卡片阴影" />
      <Switch name="typing" label="首屏打字效果" />
      <div className="row wrap">
        <label className="file">
          更换壁纸
          <input type="file" accept="image/*" onChange={changeImage} />
        </label>
        <button onClick={() => update({ ...site, wallpaper: null })}>恢复蓝玫瑰</button>
      </div>
      {error && <small role="alert">{error}</small>}
      {manage && <button className="action row" onClick={manage}>数据管理 <small>备份 · 草稿 · 回收站 · 迁移</small></button>}
      <button className="action row" onClick={onDebug}>
        <Icon name="settings" size={17} />
        高级调试 <small>Ctrl + Shift + D</small>
      </button>
    </Modal>
  );
}

function FPS() {
  const [rate, setRate] = useState("…");
  useEffect(() => {
    let start = performance.now(),
      count = 0,
      frame;
    function tick(now) {
      count++;
      if (now - start > 700) {
        setRate(Math.round((count * 1000) / (now - start)));
        start = now;
        count = 0;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <span>{rate} FPS</span>;
}

function Slider({ field, value, spec: [label, min, max, unit = "px", step = 1], change, reset, inherited }) {
  const [draft, setDraft] = useState(null);
  function commit(number) {
    if (Number.isFinite(number)) change(Math.min(max, Math.max(min, number)));
  }
  return (
    <div className="control">
      <div className="row">
        <span>
          {label} {inherited && <small>继承</small>}
        </span>
        {min === undefined ? (
          <input aria-label={label} type="color" value={value} onChange={(e) => change(e.target.value)} />
        ) : (
          <label>
            <input
              aria-label={label + "数值"}
              type="number"
              step={step}
              min={min}
              max={max}
              value={draft ?? value}
              onChange={(e) => {
                const n = e.target.valueAsNumber;
                setDraft(e.target.value);
                if (n >= min && n <= max) change(n);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.target.blur();
              }}
              onBlur={(e) => {
                commit(e.target.valueAsNumber);
                setDraft(null);
              }}
            />
            {unit}
          </label>
        )}
        <button title={"重置" + label} aria-label={"重置" + label} onClick={reset}>
          ↺
        </button>
      </div>
      {min !== undefined && (
        <input
          type="range"
          name={field}
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => commit(e.target.valueAsNumber)}
        />
      )}
    </div>
  );
}

export function Inspector({ close }) {
  const look = useLook();
  const { config, apply, setOptions, ready } = look;
  const [kind, setKind] = useState("card");
  const [tab, setTab] = useState("玻璃");
  const [fold, setFold] = useState(false);
  const [fps, setFps] = useState(false);
  const [note, setNote] = useState("");
  const [host, setHost] = useState(document.body);
  const panel = useRef(),
    origin = useRef(),
    position = useRef();
  const scoped = ["玻璃", "光影"].includes(tab);
  const local = config.overrides[kind] || {};
  const values = scoped ? material(look, kind) : config.settings;
  useLayoutEffect(() => {
    const update = () => setHost(document.querySelector("dialog[open]") || document.body);
    const observer = new MutationObserver(update);
    observer.observe(document.getElementById("root"), {
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
      subtree: true,
    });
    update();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node.isConnected) return;
    if (!node.matches(":popover-open")) node.showPopover();
    function place() {
      if (!position.current || window.innerWidth < 700) return;
      const x = Math.max(4, Math.min(innerWidth - node.offsetWidth - 8, position.current.x));
      const y = Math.max(4, Math.min(innerHeight - node.offsetHeight - 8, position.current.y));
      Object.assign(node.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto" });
      requestSceneFrame();
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [host, fold, tab, kind]);
  function drag(e) {
    if (!origin.current || innerWidth < 700) return;
    const node = panel.current;
    const x = Math.max(4, Math.min(innerWidth - node.offsetWidth - 8, e.clientX - origin.current.x));
    const y = Math.max(4, Math.min(innerHeight - node.offsetHeight - 8, e.clientY - origin.current.y));
    position.current = { x, y };
    Object.assign(node.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto" });
    requestSceneFrame();
  }
  function update(style) {
    apply({ ...config, overrides: { ...config.overrides, [kind]: style } });
  }
  function set(k, v) {
    if (!scoped) return setOptions({ [k]: v ?? defaults[k] });
    const style = { ...local };
    if (v === undefined) delete style[k];
    else style[k] = v;
    update(style);
  }
  async function load(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      apply(parseConfig(await file.text()));
      setNote("配置已载入");
    } catch {
      setNote("配置无效，已保留当前样式");
    }
  }
  const exportConfig = () =>
    download(new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }), "glass-config.json");
  return createPortal(
    <aside
      popover="manual"
      ref={panel}
      data-kind="debug"
      className={"glass inspector " + (fold ? "mini" : "")}
      aria-label="玻璃调试"
    >
      <GlassLayer kind="debug" plane="always" trackPointer={false} />
      <div className="glass-content">
        <header
          className="row"
          onPointerMove={drag}
          onPointerUp={() => (origin.current = null)}
          onLostPointerCapture={() => (origin.current = null)}
          onPointerDown={(e) => {
            if (e.target.closest("button") || innerWidth < 700) return;
            const b = panel.current.getBoundingClientRect();
            origin.current = { x: e.clientX - b.left, y: e.clientY - b.top };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
        >
          <Icon name="settings" size={18} />
          <strong>玻璃调试</strong>
          {fps && <FPS />}
          <button onClick={() => setFold(!fold)} aria-label={fold ? "展开面板" : "折叠面板"}>
            {fold ? "＋" : "−"}
          </button>
          <button onClick={close} aria-label="关闭调试">
            <Icon name="close" size={17} />
          </button>
        </header>
        {!fold && (
          <>
            <div className="tabstrip">
              {[...Object.keys(groups), "性能"].map((t) => (
                <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="scope row">
              {scoped ? (
                <>
                  <select aria-label="调试对象" value={kind} onChange={(e) => setKind(e.target.value)}>
                    {Object.entries(targets).map(([key, [name]]) => (
                      <option key={key} value={key}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => update({})}>重置{kind === "global" ? "全局材质" : "组件"}</button>
                </>
              ) : (
                <span>全局 · {tab}</span>
              )}
            </div>
            <div className="meters" key={tab + kind}>
              {tab === "性能" ? (
                <>
                  <p>大面积玻璃 · {ready ? "WebGL" : "半透明降级"}</p>
                  <Switch name="gpu" label="启用 WebGL" />
                  <Switch name="calm" label="减少动效" />
                  <label className="row toggle">
                    显示帧率
                    <input type="checkbox" checked={fps} onChange={(e) => setFps(e.target.checked)} />
                  </label>
                  <p>仅在开启帧率时持续采样。系统的减少动效偏好优先。</p>
                </>
              ) : (
                Object.entries(groups[tab]).map(([k, spec]) => (
                  <Slider
                    key={k}
                    field={k}
                    spec={spec}
                    value={values[k]}
                    change={(v) => set(k, v)}
                    inherited={
                      scoped && kind !== "global" && !(k in local) && k in (config.overrides.global || {})
                    }
                    reset={() => set(k)}
                  />
                ))
              )}
            </div>
            <footer>
              <div className="row">
                <button
                  onClick={() => {
                    if (confirm("恢复全部外观参数？文章和个人内容会保留。")) apply(initialConfig);
                  }}
                >
                  全部重置
                </button>
                <label className="file">
                  导入配置
                  <input type="file" accept=".json" onChange={load} />
                </label>
                <button className="action" onClick={exportConfig}>
                  导出配置
                </button>
              </div>
              <small role="status">{look.configError || note || "实时预览 · 自动保存到本机"}</small>
            </footer>
          </>
        )}
      </div>
    </aside>,
    host,
  );
}
