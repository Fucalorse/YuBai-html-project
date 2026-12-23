import React from "react";
import { createRoot } from "react-dom/client";
import { loadSite } from "./articles";
import App from "./App.jsx";
import "./styles.css";
import "./space.css";

import { local, start } from "./local";
(local?start():loadSite()).then(site => createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App initialSite={site} />
  </React.StrictMode>,
 )).catch(e=>{
  const root=document.getElementById("root");
  root.textContent="站点读取失败 · "+e.message+" ";
  const retry=document.createElement("button");
  retry.textContent="重试";
  retry.onclick=()=>location.reload();
  root.append(retry);
});
