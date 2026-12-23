export const local = Boolean(document.querySelector?.('meta[name="yubai-server"]'));
export let blog;
export let resume;
let stream;
export async function api(route, data) {
  const response = await fetch('/api/'+route, data === undefined ? {} : {
    method:'POST', headers:{'X-Session':blog.token}, body:data instanceof File ? data : JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result);
  return result;
}

export async function start() {
  stream = new EventSource('/api/live');
  blog = await api('bootstrap');
  resume = !location.search && !location.hash && blog.resume;
  if (resume?.search) history.replaceState(null,'', '/?'+resume.search);
  stream.onmessage = e => {
    const error = JSON.parse(e.data);
    if(error) report(error);
  };
  stream.onerror = () => report("服务连接中断，请先复制未保存的输入，再双击余白博客.exe。");
  addEventListener('pagehide',()=>stream.close());
  addEventListener('pageshow',e=>{if(e.persisted) location.reload()});
  return blog.site;
}

export function report(message) {
  dispatchEvent(new CustomEvent("save-warning",{detail:message}));
}

export async function save(ops) {
  const result = await api('save',ops.map(op=>({rev:blog.versions[op.key]||0,...op})));
  for(const op of ops) {
    blog.versions[op.key] = (blog.versions[op.key]||0)+1;
    if(op.key.startsWith('drafts/')) {
      blog.drafts = blog.drafts.filter(d=>'drafts/'+d.id!==op.key);
      if(result[op.key]) blog.drafts.unshift(result[op.key]);
    }
  }
  return result;
}

export function changes(kind,before,after) {
  const old = new Map(before.map(v=>[v.id,v]));
  const ops = [];
  for(const value of after) {
    if(old.get(value.id)!==value) ops.push({key:kind+'/'+value.id,value});
    old.delete(value.id);
  }
  return ops.reverse().concat([...old.keys()].map(id=>({key:kind+'/'+id,action:'delete'})));
}

export async function updateSection(site,next) {
  const kind = Object.keys(next).find(k=>next[k]!==site[k]);
  if(!kind) return site;
  const value = next[kind], key = kind+'/main';
  if(Array.isArray(value)){
    const result = await save(changes(kind,site[kind],value));
    return {...next,[kind]:value.map(v=>result[kind+'/'+v.id]||v)};
  }
  const result = await save([{key,value:kind==='wallpaper'?{image:value}:value}]);
  return {...next,[kind]:kind==='wallpaper'?(value?result[key].image:null):result[key]};
}

let timer, queue=Promise.resolve();
export function saveLook(value,notify) {
  clearTimeout(timer);
  notify("保存中…");
  timer=setTimeout(()=>{
    queue=queue.then(()=>save([{key:'config/main',value}])).then(()=>notify("已保存"))
      .catch(e=>{notify(e.message);report(e.message)});
  },300);
}

export async function embed(site) {
  async function inline(src) {
    if(!src?.startsWith('/api/assets/')) return src;
    const res=await fetch(src);
    if(!res.ok) throw Error('无法导出图片');
    const blob=await res.blob();
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=reject;
      reader.readAsDataURL(blob);
    });
  }
  const copy=structuredClone(site);
  copy.wallpaper=await inline(copy.wallpaper);
  for(const entry of [copy.profile,...copy.gallery,...copy.moments,...copy.friends]){
    if(entry.image) entry.image=await inline(entry.image);
  }
  return copy;
}

// Only foreground input acquires a new ticket. A delayed scroll from another window cannot take it.
export function track(getState) {
  let ticket, timer, stopped=false;
  function schedule() {
    if(!ticket || document.hidden) return;
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      try {
        const id=await ticket;
        if(!id || stopped || document.querySelector('.manager')) return;
        const box=document.querySelector('.detail-scroll');
        const top=box?.getBoundingClientRect().top;
        const blocks=[...document.querySelectorAll('.detail-scroll .article-text > *')];
        const index=blocks.findIndex(el=>el.getBoundingClientRect().bottom>top);
        const rect=blocks[index]?.getBoundingClientRect();
        const value={...getState(),bookmark:document.querySelector('[aria-label="搜索书签"]')?.value||"",search:location.search.slice(1),index,
          offset:rect?(top-rect.top)/Math.max(1,rect.height):0,
          ratio:box?box.scrollTop/Math.max(1,box.scrollHeight-box.clientHeight):0};
        await api('resume',{ticket:id,value});
      } catch(e){report('进度保存失败 · '+e.message)}
    },260);
  }
  function active(){
    if(document.hidden)return;
    ticket=api('active',{}).catch(()=>null);
    schedule();
  }
  const events=['pointerdown','keydown','wheel','touchstart','popstate','input'];
  events.forEach(name=>addEventListener(name,active,true));
  addEventListener('scroll',schedule,true);
  addEventListener('position',schedule);
  return ()=>{
    stopped=true;
    clearTimeout(timer);
    events.forEach(name=>removeEventListener(name,active,true));
    removeEventListener('scroll',schedule,true);
    removeEventListener('position',schedule);
  };
}
