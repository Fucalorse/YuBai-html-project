import { createContext, useContext } from "react";
import { snapshot } from "./articles.js";

export const defaults = {
  mode: "light",
  accent: "#176995",
  grid: false,
  border: true,
  shadow: true,
  typing: false,
  gpu: true,
  calm: false,
  width: 1250,
  sidebar: 288,
  margin: 56,
  columns: 48,
  gap: 20,
  padding: 28,
  buttonX: 18,
  buttonY: 11,
  font: 16,
  weight: 400,
  tracking: 0.4,
  leading: 1.95,
  headline: 88,
  text: "#183b54",
  brightness: 100,
  contrast: 100,
  saturation: 100,
  zoom: 100,
  x: 50,
  y: 50,
  shade: 0,
  lift: 5,
  press: 96,
  duration: 360,
  bounce: 40,
};

export const base = {
  alpha: 55,
  tint: "#e1f4fb",
  texture: 81,
  blur: 0,
  radius: 29,
  bend: 46,
  bevel: 22,
  color: 115,
  light: 62,
  spread: 240,
  lightX: 30,
  lightY: 0,
  rim: 1,
  edge: 80,
  inner: 55,
  outer: 18,
  follow: 100,
};

export const targets = {
  global: ["全局", {}],
  nav: ["导航栏", { alpha: 25, texture: 77, blur: 1, radius: 36, bend: 35, bevel: 15 }],
  hero: ["首屏按钮", { alpha: 22, texture: 88, blur: 1, radius: 35, bend: 42, bevel: 18 }],
  menu: ["下拉菜单", { alpha: 65, blur: 6, radius: 22, bend: 45, bevel: 16 }],
  card: ["文章卡片", {}],
  profile: ["资料与侧栏", { alpha: 69, radius: 32, bend: 55, bevel: 20 }],
  moments: ["动态", { alpha: 60, radius: 24, bend: 38, bevel: 16 }],
  projects: ["项目", { alpha: 60, radius: 24, bend: 38, bevel: 16 }],
  gallery: ["相册", { alpha: 20, radius: 20, bend: 30, bevel: 12 }],
  links: ["书签", { alpha: 52, radius: 20, bend: 35, bevel: 14 }],
  friends: ["友链", { alpha: 52, radius: 20, bend: 35, bevel: 14 }],
  reader: ["阅读面板", { alpha: 86, texture: 100, radius: 34, bend: 50, bevel: 24, outer: 35, light: 15 }],
  editor: ["写作与表单", { alpha: 51, texture: 100, radius: 32, bend: 70, bevel: 24, blur: 4 }],
  search: ["搜索弹窗", { alpha: 72, radius: 26, bend: 42, bevel: 18, blur: 4 }],
  tools: ["工具栏", { alpha: 65, radius: 26, bend: 30, bevel: 13, blur: 3 }],
  debug: ["调试面板", { alpha: 79, radius: 24, bend: 35, bevel: 14, blur: 5 }],
};

export const groups = {
  布局: {
    width: ["内容宽度", 900, 1600],
    sidebar: ["侧栏宽度", 200, 380],
    margin: ["页面留白", 0, 120],
    columns: ["两栏间距", 0, 180],
    gap: ["卡片间距", 0, 64],
    padding: ["卡片内边距", 0, 64],
    buttonX: ["按钮左右间距", 8, 40],
    buttonY: ["按钮上下间距", 5, 24],
  },
  玻璃: {
    alpha: ["底色不透明度", 0, 100, "%"],
    texture: ["纹理不透明度", 0, 100, "%"],
    tint: ["玻璃色"],
    blur: ["局部模糊", 0, 24, "px", 0.5],
    bend: ["折射强度", 0, 100, ""],
    bevel: ["折射带宽", 0, 48],
    radius: ["圆角", 0, 56],
    color: ["玻璃饱和度", 0, 200, "%"],
  },
  光影: {
    light: ["高光强度", 0, 100, "%"],
    spread: ["高光半径", 40, 500],
    lightX: ["水平光源", 0, 100, "%"],
    lightY: ["垂直光源", 0, 100, "%"],
    follow: ["光标跟随", 0, 100, "%"],
    rim: ["描边宽度", 0, 3, "px", 0.5],
    edge: ["边缘亮度", 0, 100, "%"],
    inner: ["内阴影", 0, 100, "%"],
    outer: ["外阴影", 0, 100, "%"],
  },
  动画: {
    lift: ["悬浮位移", 0, 12],
    press: ["按压缩放", 90, 100, "%"],
    duration: ["过渡时长", 0, 800, "ms"],
    bounce: ["回弹强度", 0, 100, "%"],
  },
  文字: {
    headline: ["首页标题", 48, 108],
    font: ["正文字号", 14, 24],
    weight: ["正文字重", 400, 900, "", 100],
    tracking: ["字间距", 0, 4, "px", 0.1],
    leading: ["行高", 1.2, 2.4, "倍", 0.05],
    text: ["浅色正文颜色"],
  },
  壁纸: {
    brightness: ["亮度", 50, 150, "%"],
    contrast: ["对比度", 50, 150, "%"],
    saturation: ["饱和度", 0, 200, "%"],
    zoom: ["缩放", 100, 150, "%"],
    x: ["水平焦点", 0, 100, "%"],
    y: ["垂直焦点", 0, 100, "%"],
    shade: ["遮罩浓度", 0, 80, "%"],
  },
};

export const initialConfig = { version: 1, settings: defaults, overrides: {} };
export const configKey = "yubai:look:" + location.pathname;
const fields = Object.assign({}, ...Object.values(groups));
function validate(obj, schema) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw Error();
  for (const [k, v] of Object.entries(obj)) {
    if (!Object.hasOwn(schema, k) || typeof schema[k] !== typeof v) throw Error();
    if (typeof v === "number" && (!Number.isFinite(v) || v < fields[k][1] || v > fields[k][2])) throw Error();
    if (
      typeof v === "string" &&
      !(k === "mode" ? ["dark", "light", "system"].includes(v) : /^#[0-9a-f]{6}$/i.test(v))
    )
      throw Error();
  }
}
export function parseConfig(input) {
  const { version, settings, overrides } = JSON.parse(input);
  if (version !== 1 || !overrides || typeof overrides !== "object" || Array.isArray(overrides)) throw Error();
  validate(settings, defaults);
  for (const [name, style] of Object.entries(overrides)) {
    if (!Object.hasOwn(targets, name)) throw Error();
    validate(style, base);
  }
  return { version, settings: { ...defaults, ...settings }, overrides };
}
export function loadConfig() {
  try {
    const saved = localStorage.getItem(configKey);
    if (saved) return parseConfig(saved);
  } catch {}
  return snapshot.config || initialConfig;
}

export const Look = createContext(null);
export function useLook() {
  return useContext(Look);
}
export function material({ config, dark, compact }, name) {
  const { overrides } = config;
  const preset = { ...base, ...targets[name][1] };
  if (compact && ["nav", "card", "profile"].includes(name)) preset.alpha = 76;
  if (compact && name === "hero") preset.alpha = 62;
  if (dark) {
    preset.tint = "#0a2337";
    preset.alpha = Math.max(preset.alpha, 74);
    preset.light = 18;
  }
  return { ...preset, ...overrides.global, ...overrides[name] };
}
