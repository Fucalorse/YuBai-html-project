import { useEffect, useState } from 'react';
import { Modal } from './Controls';
import { api, save } from '../local';

const size=n=>n==null?'未知':n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(2)+' MiB';
const names={posts:'文章',moments:'动态',projects:'项目',gallery:'相册',links:'书签',friends:'友链'};
const counts=items=>Object.entries(names).map(([k,n])=>n+' '+items[k]).join(' · ');

export default function Manager({close,edit}) {
  const [info,set]=useState();
  const [tab,select]=useState('备份');
  const [message,note]=useState('');
  const [busy,wait]=useState(false);
  const [preview,show]=useState();
  async function run(task){
    wait(true);
    note('处理中…');
    try{
      const result=await task();
      if(result===false)return;
      set(await api('manage',{}));
      note(result||'');
    } catch(e){
      note(e.message);
      if(info)set(await api('manage',{}).catch(()=>info));
    }
    finally{wait(false)}
  }
  useEffect(()=>{run(()=>null)},[]);
  function empty(){
    const summary=Object.fromEntries(Object.keys(names).map(k=>[k,info.trash.filter(v=>v.kind===k).length]));
    if(confirm(counts(summary)+'\n将永久清空以上内容，历史备份不变。继续？'))
      run(()=>api('empty',info.trash));
  }
  function pick(e){
    const file=e.target.files[0];
    e.target.value='';
    show(null);
    if(file)run(async()=>{
      const result=await api('preview',file);
      if(result.duplicate)return '当前站点已导入此文件。';
      show(result);
      return '校验通过';
    });
  }
  return <Modal title="数据管理" className="manager" onClose={()=>!busy&&close()}>
    <div className="row wrap">{['备份','草稿','回收站','迁移与恢复'].map(t=>
      <button key={t} className={tab===t?'action':''} onClick={()=>{select(t);note('')}}>{t}</button>)}</div>
    {info && <fieldset disabled={busy}>
      {tab==='备份'&&<>
        <section>
          <small>数据目录 · 数据库与图片 {size(info.dataBytes)}</small>
          <span>{info.root}</span>
          <small>备份目录 · backup　{info.free==null?'目录不可用':info.history.length+' 份 · '+size(info.backupBytes)+' · 剩余 '+info.free+' GiB'}</small>
          <div className="row wrap">
            <button onClick={()=>run(()=>api('open-data',{}))}>打开数据文件夹</button>
            <button title={info.dest} onClick={()=>run(()=>api('open',{}))}>打开备份文件夹</button>
            <button onClick={()=>confirm('选择新的空文件夹。备份并校验后切换，后续备份写入新目录下的 backup。原数据和历史备份会保留。继续？')&&run(()=>api('move',{}))}>更改位置并迁移</button>
          </div>
        </section>
        <form className="row wrap" onSubmit={e=>{e.preventDefault();run(()=>api('interval',{minutes:Number(e.target.minutes.value)}))}}>
          每 <input name="minutes" type="number" defaultValue={info.minutes} min="1" required/> 分钟
          <button>保存间隔</button>
          <button type="button" className="action" onClick={()=>run(()=>api('backup',{}))}>{info.error?'重试备份':'立即备份'}</button>
        </form>
        <small>上次成功　{info.when?.replace('T',' ')||'尚无备份'}<br/>{info.elsewhere&&'原路径（其他目录） · '}{info.last}</small>
        {info.error&&<strong>{info.error}</strong>}
        <details><summary>当前目录的备份文件 · {info.history.length}</summary>
          {info.history.map(n=><p key={n}>{n}</p>)}</details>
        <small>关闭最后一个页面会另存一份整站备份。所有备份永久保留，包含私人草稿和回收站。 · v0.2.0</small>
      </>}
      {tab==='草稿'&&(!info.drafts.length?'暂无草稿':info.drafts.map(d=>
        <section key={d.id}><small>{d.time.replace('T',' ')}</small>{d.form.title||'未命名草稿'}
          <div className="row"><button onClick={()=>edit(d)}>继续写作</button>
          <button onClick={()=>confirm('永久丢弃这份草稿？')&&run(async()=>{await save([{key:'drafts/'+d.id,rev:d.revision,action:'discard'}]);return '已丢弃'})}>丢弃</button></div></section>))}
      {tab==='回收站'&&(!info.trash.length?'回收站为空':<>
        <div className="row"><small>共 {info.trash.length} 条 · 永久保留</small><button onClick={empty}>清空回收站</button></div>
        {info.trash.map(v=><section key={v.kind+v.id}><small>{names[v.kind]}　{v.deleted.replace('T',' ')}</small>
          {v.title}<button onClick={()=>run(async()=>{await save([{key:v.kind+'/'+v.id,rev:v.rev,action:'restore'}]);location.reload();return false})}>还原</button></section>)}
      </>)}
      {tab==='迁移与恢复'&&<>
        <p>选择余白旧版导出的整站 HTML 或 V2 整站备份 ZIP。在独立目录校验后，可切换至该站点。</p>
        <label className="file">选择文件并预览<input type="file" accept=".html,.zip" onChange={pick}/></label>
        {preview&&<section><small>{preview.time}</small>{counts(preview.counts)}
          <p>草稿 {preview.counts.drafts} · 回收站 {preview.counts.trash}</p>
          <button className="action" onClick={()=>confirm('先备份当前站点，再切换至预览站点。其他窗口需刷新，确认继续？')&&run(async()=>{
            await api('commit',{token:preview.token}); location.replace('/');return false;
          })}>确认切换站点</button></section>}
      </>}
    </fieldset>}
    {message&&<strong role="status">{message}</strong>}
  </Modal>
}
