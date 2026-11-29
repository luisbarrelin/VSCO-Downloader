// ==UserScript==
// @name         Download VSCO IMG (Original)
// @namespace    Violentmonkey Scripts
// @version      6.0.0-alpha.5
// @description  Download da melhor imagem disponível no VSCO. Feed, perfis e visualização ampliada com navegação SPA, sem F5.
// @author       Luis Barrelin
// @license      Proprietary - All Rights Reserved
// Copyright (c) 2026 Luis Barrelin. All rights reserved.
// @match        https://vsco.co/*
// @match        https://www.vsco.co/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        unsafeWindow
// @connect      im.vsco.co
// @connect      img.vsco.co
// @connect      *.vsco.co
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const PREFIX = 'lb-vsco43';
  if (window.__LB_VSCO_43__) return;
  window.__LB_VSCO_43__ = true;
  const LABEL = 'Baixar original';
  const DOWNLOAD_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4"/></svg>';
  const state = {portal:null, shadow:null, float:null, observer:null, scheduled:false, lastRoute:'', lastSrc:null};
  const $ = (selector, scope=document) => scope?.querySelector?.(selector) || null;
  const $$ = (selector, scope=document) => Array.from(scope?.querySelectorAll?.(selector) || []);

  const galleryStyle = `
    .${PREFIX}-tile{position:absolute!important;right:10px!important;bottom:10px!important;z-index:999!important;
      display:flex!important;align-items:center!important;gap:7px!important;box-sizing:border-box!important;
      padding:8px 11px!important;border:1px solid rgba(255,255,255,.16)!important;
      border-radius:10px!important;background:rgba(19,20,23,.9)!important;color:#fff!important;
      box-shadow:0 5px 18px rgba(0,0,0,.2)!important;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
      font:600 11px/1.25 system-ui,-apple-system,'Segoe UI',sans-serif!important;letter-spacing:.005em!important;
      cursor:pointer!important;white-space:nowrap!important;pointer-events:auto!important;opacity:.06!important;
      transition:opacity .18s ease,background .18s ease,transform .18s ease!important;}
    a[data-${PREFIX}-gallery]:hover > .${PREFIX}-tile,a[data-${PREFIX}-gallery]:focus-within > .${PREFIX}-tile,
    .${PREFIX}-tile:hover,.${PREFIX}-tile:focus-visible{opacity:1!important;}
    .${PREFIX}-tile:hover{background:#26282d!important;transform:translateY(-1px)!important;}
    .${PREFIX}-tile:focus-visible{outline:2px solid #a8cbff!important;outline-offset:2px!important;}
    .${PREFIX}-tile:disabled{opacity:.65!important;cursor:wait!important;transform:none!important;}
    @media(hover:none){.${PREFIX}-tile{opacity:.92!important;}}
    @media(prefers-reduced-motion:reduce){.${PREFIX}-tile{transition:none!important;transform:none!important;}}
  `;
  const shadowStyle = `
    :host{all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;
      pointer-events:none!important;isolation:isolate!important;contain:layout style!important;}
    button{appearance:none!important;-webkit-appearance:none!important;box-sizing:border-box!important;
      position:fixed!important;right:20px!important;bottom:20px!important;display:flex!important;align-items:center!important;
      justify-content:center!important;gap:8px!important;min-height:42px!important;padding:11px 15px!important;
      color:#fff!important;background:rgba(19,20,23,.95)!important;border:1px solid rgba(255,255,255,.18)!important;
      border-radius:12px!important;box-shadow:0 10px 36px rgba(0,0,0,.23)!important;
      font:600 12px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif!important;letter-spacing:.01em!important;
      backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);cursor:pointer!important;
      pointer-events:auto!important;touch-action:manipulation!important;user-select:none!important;
      transition:background .16s ease,box-shadow .16s ease,transform .16s ease!important;}
    button:hover{background:#303238!important;transform:translateY(-2px)!important;box-shadow:0 13px 39px rgba(0,0,0,.28)!important;}
    button:focus-visible{outline:2px solid #9dc4ff!important;outline-offset:3px!important;}
    button:disabled{opacity:.77!important;cursor:wait!important;transform:none!important;}
    button[hidden]{display:none!important;}
    svg{flex:none!important;}
    @media(max-width:600px){button{right:12px!important;bottom:14px!important;}}
    @media(prefers-reduced-motion:reduce){button{transition:none!important;transform:none!important;}}
  `;
  function mediaInfo(path=location.pathname){
    const m=String(path).match(/^\/([^/]+)\/media\/([a-f\d]{16,40})(?:\/|$)/i);
    return m ? {user:m[1],id:m[2]} : null;
  }
  function cdnURL(raw){
    if (!raw || typeof raw!=='string') return null;
    try {
      const value=raw.trim().replace(/&amp;/g,'&').replace(/\\u0026/gi,'&');
      const u=new URL(value.startsWith('//') ? 'https:'+value : value,location.href);
      if (u.protocol!=='https:' || !['im.vsco.co','img.vsco.co'].includes(u.hostname)) return null;
      // O domínio de imagens do VSCO usa parâmetros para redimensionar a mídia.
      u.search='';u.hash='';return u.href;
    } catch {return null;}
  }
  function bestImageSource(img){
    if (!img) return null;
    const variants=[];
    const add=(src,width)=>{const url=cdnURL(src);if(url)variants.push({url,width:Number(width)||0});};
    const sources=[img,...$$('source',img.closest('picture'))];
    for (const source of sources){
      const set=source.getAttribute('srcset')||'';
      for(const variant of set.split(',')){
        const parts=variant.trim().split(/\s+/);
        if(parts[0])add(parts[0],parseFloat(parts[1])||0);
      }
    }
    add(img.currentSrc,0);add(img.getAttribute('src'),0);
    variants.sort((a,b)=>b.width-a.width);
    return variants[0]?.url||null;
  }
  function visibleArea(el){
    if(!el?.isConnected)return 0;
    const r=el.getBoundingClientRect();
    if(r.width<55||r.height<55)return 0;
    if(el.closest('[aria-hidden="true"]'))return 0;
    const css=getComputedStyle(el);
    if(css.visibility==='hidden'||css.display==='none'||Number(css.opacity)===0)return 0;
    return Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0))*
           Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0));
  }
  function pageImage(){
    const info=mediaInfo();if(!info)return null;
    const candidates=[];
    for(const img of $$('img')){
      const url=bestImageSource(img);if(!url)continue;
      const area=visibleArea(img);if(area<9000)continue;
      const tile=img.closest('a[href*="/media/"]');
      const sameId=url.toLowerCase().includes(info.id.toLowerCase());
      const r=img.getBoundingClientRect();
      let score=area;
      if(sameId)score+=1e8;
      if(tile)score-=1e8;
      if(img.closest('nav,header,aside'))score-=1e8;
      // Penaliza regiões laterais pequenas sem rejeitar fotos em proporções horizontais.
      if(r.width<160||r.height<160)score-=1e7;
      candidates.push({url,score,area,tile});
    }
    candidates.sort((a,b)=>b.score-a.score);
    return candidates.find(c=>!c.tile&&c.area>18000&&c.score>0)?.url||null;
  }
  function safeName(value){return String(value||'').replace(/[^a-z0-9._-]/gi,'_').slice(0,80);}
  function filename(url,info={}){
    let base='vsco.jpg';
    try{base=decodeURIComponent(new URL(url).pathname.split('/').pop()||'vsco');}catch{}
    base=safeName(base)||'vsco';if(!/\.(jpg|jpeg|png|webp|gif|avif)$/i.test(base))base+='.jpg';
    return [safeName(info.user),safeName(info.id).slice(0,12),base].filter(Boolean).join('_');
  }
  function downloadDirect(url,name){
    return new Promise((resolve,reject)=>{
      if(typeof GM_download!=='function')return reject(new Error('API GM_download indisponível'));
      try{GM_download({url,name,saveAs:false,conflictAction:'uniquify',onload:resolve,
        ontimeout:()=>reject(new Error('Tempo esgotado')),onerror:e=>reject(new Error(e?.error||'Falha no download'))});}
      catch(e){reject(e);}
    });
  }
  function downloadFallback(url,name){
    return new Promise((resolve,reject)=>{
      if(typeof GM_xmlhttpRequest!=='function')return reject(new Error('API de transferência indisponível'));
      GM_xmlhttpRequest({method:'GET',url,responseType:'blob',timeout:60000,
        onload:r=>{
          if(r.status<200||r.status>=300||!r.response?.size)return reject(new Error('HTTP '+r.status));
          const temp=URL.createObjectURL(r.response);
          const a=document.createElement('a');a.href=temp;a.download=name;
          (document.body||document.documentElement).append(a);a.click();a.remove();
          setTimeout(()=>URL.revokeObjectURL(temp),30000);resolve();
        },onerror:()=>reject(new Error('Mídia indisponível')),ontimeout:()=>reject(new Error('Tempo esgotado'))});
    });
  }
  // Registra apenas downloads individuais confirmados pelo GM_download.
  function recordIndividual(info){
    try{
      if(!info?.user||!info?.id||typeof GM_getValue!=='function'||typeof GM_setValue!=='function')return;
      const user=String(info.user).toLowerCase(), id=String(info.id).toLowerCase();
      const key='lb-vsco-gallery-v44-history', h=GM_getValue(key,{})||{};
      const old=Object.hasOwn(h,user)&&Array.isArray(h[user])?h[user]:[];
      GM_setValue(key,{...h,[user]:[...new Set([...old,id])]});
    }catch(e){console.debug('[VSCO 6.0-alpha.5] Historico individual indisponivel:',e);}
  }
  async function beginDownload(button,getUrl,info){
    if(button.disabled)return;
    const url=getUrl();
    if(!url){feedback(button,'Imagem não encontrada',2300);return;}
    button.disabled=true;feedback(button,'Baixando…');
    try{
      try{await downloadDirect(url,filename(url,info));recordIndividual(info);}
      catch(err){console.debug('[VSCO 6.0-alpha.5] Falha na transferência direta:',err);await downloadFallback(url,filename(url,info));}
      feedback(button,'Concluído',2100);
    }catch(err){console.warn('[VSCO 6.0-alpha.5]',err);feedback(button,'Falha. Tente novamente',3200);}
    finally{button.disabled=false;}
  }
  const feedback=(btn,text,ms=0)=>{
    if(!btn?.isConnected)return;
    const span=btn.querySelector('[data-label]');if(span)span.textContent=text;
    if(ms){clearTimeout(btn._resetTimer);btn._resetTimer=setTimeout(()=>{
      if(btn.isConnected&&!btn.disabled){const label=btn.dataset.default;if(span)span.textContent=label;}
    },ms);}
  };
  function button(text,cls=''){
    const b=document.createElement('button');b.type='button';b.className=cls;b.dataset.default=text;
    b.innerHTML=DOWNLOAD_ICON+'<span data-label></span>';b.querySelector('[data-label]').textContent=text;
    b.setAttribute('aria-label',text);b.title='Baixar a melhor versão disponível';return b;
  }
  function createPortal(){
    if(state.portal?.isConnected)return;
    const portal=document.createElement('div');portal.id=PREFIX+'-portal';
    portal.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;';
    const shadow=portal.attachShadow({mode:'open'});
    const style=document.createElement('style');style.textContent=shadowStyle;
    const float=button(LABEL);float.hidden=true;float.id=PREFIX+'-float';
    // Impede que overlays React capturem a ação pelo bubbling.
    for(const name of ['pointerdown','pointerup','mousedown','mouseup','touchstart'])float.addEventListener(name,e=>e.stopPropagation());
    float.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();beginDownload(float,pageImage,mediaInfo()||{});});
    shadow.append(style,float);document.documentElement.append(portal);
    state.portal=portal;state.shadow=shadow;state.float=float;
  }
  function scanTiles(){
    for(const anchor of $$('a[href*="/media/"]')){
      let info;
      try{info=mediaInfo(new URL(anchor.href).pathname);}catch{continue;}
      if(!info)continue;
      const img=$('img',anchor);if(!img||!bestImageSource(img))continue;
      if($(':scope > .'+PREFIX+'-tile',anchor))continue;
      if(getComputedStyle(anchor).position==='static')anchor.style.position='relative';
      anchor.setAttribute('data-'+PREFIX+'-gallery','');
      const tile=button('Baixar',PREFIX+'-tile');
      tile.addEventListener('click',e=>{
        e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
        let current=info;try{current=mediaInfo(new URL(anchor.href).pathname)||info;}catch{}
        beginDownload(tile,()=>bestImageSource($('img',anchor)||img),current);
      },true);
      anchor.append(tile);
    }
  }
  function scan(){
    state.scheduled=false;
    if(!document.documentElement||!document.body)return;
    if(!state.portal?.isConnected)createPortal();
    const info=mediaInfo();const onPage=!!info;
    if(state.lastRoute!==location.pathname){state.lastRoute=location.pathname;if(state.float){feedback(state.float,LABEL);state.lastSrc=null;}}
    state.float.hidden=!onPage;
    scanTiles();
  }
  function schedule(delay=70){
    if(state.scheduled)return;
    state.scheduled=true;setTimeout(scan,delay);
  }
  function boot(){
    if(!document.body){addEventListener('DOMContentLoaded',boot,{once:true});return;}
    if(typeof GM_addStyle==='function')GM_addStyle(galleryStyle);
    else{const s=document.createElement('style');s.textContent=galleryStyle;document.head.append(s);}
    createPortal();scan();
    // Observa a árvore da aplicação: a camada flutuante está fora do body.
    state.observer=new MutationObserver(events=>{
      if(events.some(m=>!m.target.closest?.('.'+PREFIX+'-tile')))schedule();
    });
    state.observer.observe(document.body,{subtree:true,childList:true,attributes:true,
      attributeFilter:['src','srcset','href','style','class','aria-hidden']});
    addEventListener('popstate',()=>schedule(0));
    addEventListener('hashchange',()=>schedule(0));
    addEventListener('urlchange',()=>schedule(0));
    // Fallback para pushState sem evento e telas que preservam a rota.
    setInterval(()=>{
      if(state.lastRoute!==location.pathname||!state.portal?.isConnected||
         (!!mediaInfo()&&state.float?.hidden))schedule(0);
    },650);
    console.info('[VSCO] Download VSCO IMG (Original) v6.0-alpha.5, Luis Barrelin');
  }
  if(document.readyState==='loading')addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();


// Módulo independente de galerias públicas de perfil. v6.0-alpha.5
(() => {
  'use strict';
  if (window.__LB_VSCO_BATCH_44__) return;
  window.__LB_VSCO_BATCH_44__ = true;
  const KEY='lb-vsco-gallery-v44-history', CFG='lb-vsco-gallery-v44-settings', AUDIT='lb-vsco-v60-audit';
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const safe=s=>String(s||'').replace(/[^a-z0-9._-]/gi,'_').slice(0,100);
  const get=(k,d)=>{try{return typeof GM_getValue==='function'?GM_getValue(k,d):JSON.parse(localStorage.getItem(k)||'null')??d;}catch{return d;}};
  const set=(k,v)=>{if(typeof GM_setValue==='function')GM_setValue(k,v);else localStorage.setItem(k,JSON.stringify(v));};
  const route=()=>location.pathname.match(/^\/([a-z0-9._-]+)\/(?:gallery)\/?$/i)?.[1]?.toLowerCase()||'';
  // A rota de perfil raiz também é uma galeria quando o VSCO a utiliza como alias.
  const activeProfile=()=>location.pathname.match(/^\/([a-z0-9._-]+)(?:\/gallery)?\/?$/i)?.[1]?.toLowerCase()||'';
  const stillHere=()=>activeProfile()===state.user;
  function stop(reason){
    if(!state.cancel){state.reason=reason;state.cancel=true;state.paused=false;}
    for(const h of [...state.requests])try{h.abort?.();}catch{}
  }
  const state={user:'',items:new Map(),running:false,paused:false,cancel:false,limit:3,until:0,failed:[],requests:new Set(),min:false,complete:false,scannedAt:0,lastMode:'files',mode:'',zipCommitted:false};
  let ui, host;
  function rawURL(raw){
    try{const u=new URL(String(raw||'').replace(/&amp;/g,'&'),location.href);
      if(u.protocol==='https:'&&['im.vsco.co','img.vsco.co'].includes(u.hostname)&&!u.username&&!u.password){u.hash='';return u;}}catch{}
    return null;
  }
  const transforms=new Set(['w','h','width','height','fit','crop','q','quality','fm','format','auto','dpr','resize','rect','saturation','sharp','blur','bg','orient','ixlib','ixid','v','max-w','max-h']);
  function candidates(img){
    const a=[];
    const add=(s,w)=>{const u=rawURL(s);if(u)a.push({url:u.href,w:Number(w)||0});};
    for(const el of [img,...(img.closest('picture')?.querySelectorAll('source')||[])]){
      for(const s of (el.getAttribute('srcset')||'').split(',')){
        const p=s.trim().split(/\s+/);if(p[0])add(p[0],parseFloat(p[1])*(p[1]?.endsWith('x')?1000:1));
      }
    }
    add(img.currentSrc,img.naturalWidth);add(img.getAttribute('src'),0);
    a.sort((x,y)=>y.w-x.w);
    const original=[], fallback=[];
    for(const x of a){
      const u=new URL(x.url);
      if([...u.searchParams.keys()].every(k=>transforms.has(k.toLowerCase()))){
        u.search='';original.push(u.href);
      }
      fallback.push(x.url);
    }
    return [...new Set([...original,...fallback])];
  }
  function collect(){
    for(const a of document.querySelectorAll('a[href*="/media/"]')){
      let m;
      try{const u=new URL(a.href);if(u.origin!==location.origin)continue;
        m=u.pathname.match(/^\/([^/]+)\/media\/([a-f\d]{16,40})(?:\/|$)/i);}catch{continue;}
      if(!m||m[1].toLowerCase()!==state.user)continue;
      if(a.closest('nav,header,aside')||a.querySelector('video,[data-media-type="video" i],[data-testid*="video" i],[aria-label*="play video" i],[aria-label*="reproduzir vídeo" i]')||
         /video|vídeo/i.test(a.getAttribute('aria-label')||''))continue;
      const img=a.querySelector('img');if(!img)continue;
      const urls=candidates(img);if(!urls.length)continue;
      const id=m[2].toLowerCase(), prev=state.items.get(id);
      state.items.set(id,{...prev,id,urls:[...new Set([...(prev?.urls||[]),...urls])]});
    }
  }
  const check=()=>{if(state.cancel)throw new Error(state.reason||'Cancelado manualmente');if(!stillHere())throw new Error('Galeria alterada: '+location.pathname);};
  async function gate(){while(state.paused||Date.now()<state.until){check();await sleep(250);}check();}
  const note=s=>{if(ui)ui.status.textContent=s;};
  function counts(){
    if(!ui)return;
    ui.count.textContent=state.items.size+' encontradas | '+state.done+(state.mode==='zip'&&!state.zipCommitted?' preparadas | ':' processadas | ')+state.failed.length+' falhas | '+state.skipped+' ignoradas';
    if(ui.evidence){const q=queueSummary(checkpoint());ui.evidence.textContent='Checkpoint: '+q.reported+' reportadas | '+q.verified+' verificadas por tamanho | '+q.pending+' pendentes | '+q.failed+' falhas';}
    const total=state.total||0, processed=Math.min(total,(state.done||0)+state.failed.length);
    ui.progress.hidden=!total;
    ui.progress.max=Math.max(1,total);
    ui.progress.value=processed;
    const sec=Math.max(1,(Date.now()-(state.transferStarted||Date.now()))/1000), rate=processed/sec;
    ui.progressText.textContent=total?processed+'/'+total+' ('+Math.floor(processed*100/total)+'%) | '+rate.toFixed(1)+' fotos/s'+(rate>0&&processed>=5?' | ETA ~'+Math.ceil((total-processed)/rate)+' s':''):'';
  }
  function scrollRoot(){
    const a=document.querySelector('a[href*="/media/"]');
    for(let p=a?.parentElement;p&&p!==document.body;p=p.parentElement){
      if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+20)return p;
    }
    return document.scrollingElement||document.documentElement;
  }
  // Aciona apenas o controle de paginação já exposto pela página, sem mover a viewport.
  function loadMoreControl(){
    return [...document.querySelectorAll('main button,main grain-button,main [role="button"],[role="main"] button,[role="main"] grain-button,[role="main"] [role="button"]')]
      .find(x=>x.getClientRects().length&&/^(load more|show more|carregar mais|mostrar mais)$/i.test(x.textContent.trim()))||null;
  }
  // API observada no navegador. Nenhum token ou URL assinada é persistido.
  const API_PATH='/api/3.0/medias/profile';
  const API_DELAY=4000;
  class DiscoveryError extends Error{constructor(message,blocked=false){super(message);this.blocked=blocked;}}
  function observedEndpoint(){
    const entries=performance.getEntriesByType('resource');
    for(let i=entries.length-1;i>=0;i--){
      try{
        const u=new URL(entries[i].name);
        if(u.origin!==location.origin||u.pathname!==API_PATH||!/^\d+$/.test(u.searchParams.get('site_id')||''))continue;
        // Somente parâmetros observados; não reutiliza cursores de outra execução.
        const base=new URL(API_PATH,location.origin);
        for(const k of ['site_id','limit','include_ads_block'])if(u.searchParams.has(k))base.searchParams.set(k,u.searchParams.get(k));
        base.searchParams.set('limit','14');base.searchParams.set('cursor','');
        return base;
      }catch{}
    }
    return null;
  }
  function apiImage(record,site){
    if(record?.type!=='image'||record?.image?.is_video===true)return null;
    const a=record.image;
    if(!a||String(a.site_id)!==site||
       ![a.grid_name,a.perma_subdomain].some(x=>String(x||'').toLowerCase()===state.user))
      throw new DiscoveryError('Resposta da API não corresponde ao perfil atual.');
    const id=String(a._id||'').toLowerCase();
    if(!/^[a-f\d]{16,40}$/.test(id))throw new DiscoveryError('Identificador inesperado na API.');
    const raw=String(a.responsive_url||'');
    const u=rawURL(/^(?:im|img)\.vsco\.co\//i.test(raw)?'https://'+raw:raw);
    if(!u)throw new DiscoveryError('Fonte de fotografia indisponível ou fora do CDN permitido.');
    const urls=[];
    if([...u.searchParams.keys()].every(k=>transforms.has(k.toLowerCase()))&&!u.pathname.startsWith('/cdn-cgi/image/')){
      const original=new URL(u.href);original.search='';urls.push(original.href);
    }
    urls.push(u.href);
    return {id,urls:[...new Set(urls)],width:Number(a.width)||0,height:Number(a.height)||0};
  }
  async function apiPage(u){
    await gate();
    const controller=new AbortController();
    const ticket={abort:()=>controller.abort()};
    const timeout=setTimeout(()=>controller.abort(),30000);
    state.requests.add(ticket);
    try{
      const r=await fetch(u.href,{credentials:'same-origin',signal:controller.signal,cache:'no-store'});
      check();
      if([401,403,429,503].includes(r.status)){
        const msg='API HTTP '+r.status+'; busca interrompida, sem contornar a recusa/limitação.';
        stop(msg);throw new DiscoveryError(msg,true);
      }
      if(!r.ok)throw new DiscoveryError('API HTTP '+r.status);
      if(r.url&&new URL(r.url).origin!==location.origin)throw new DiscoveryError('Redirecionamento da API fora da origem.');
      return await r.json();
    }finally{clearTimeout(timeout);state.requests.delete(ticket);}
  }
  async function discoverAPI(){
    const u=observedEndpoint();
    if(!u)throw new DiscoveryError('Endpoint do perfil ainda não observado. Abra/recarregue a galeria.');
    const site=u.searchParams.get('site_id'), cursors=new Set();
    state.complete=false;state.items.clear();state.scannedAt=0;state.source='API';state.pages=0;state.endEvidence='';
    let unknown=0;
    for(let n=0;n<1000;n++){
      await gate();const page=await apiPage(u);
      if(!page||!Array.isArray(page.media))throw new DiscoveryError('Estrutura de mídia inesperada.');
      let records=0;
      for(const m of page.media){
        // Tipos explicitamente conhecidos não fotográficos não são enfileirados.
        if(m?.type==='video'||m?.image?.is_video===true)continue;
        if(m?.type!=='image'){unknown++;continue;}
        const photo=apiImage(m,site);
        if(photo){records++;const prior=state.items.get(photo.id);state.items.set(photo.id,{...photo,urls:[...new Set([...photo.urls,...(prior?.urls||[])])]});}
      }
      state.pages++;counts();
      note('API | '+state.pages+' páginas | '+state.items.size+' fotos');
      // Contrato terminal observado no Chrome: última página curta, previous_cursor,
      // e ausência de next_cursor. Não confundir campo omitido com erro.
      const omitted=!Object.hasOwn(page,'next_cursor');
      const terminalOmitted=omitted&&page.media.length<Number(u.searchParams.get('limit'))&&
        typeof page.previous_cursor==='string'&&page.previous_cursor.length>0&&n>0;
      if(omitted&&!terminalOmitted)throw new DiscoveryError('Resposta sem indicador de paginação verificável.');
      const next=terminalOmitted?null:page.next_cursor;
      if(next===null||next===''){
        state.complete=unknown===0;state.endEvidence=state.complete?(terminalOmitted?'última página curta sem next_cursor (contrato observado)':'cursor final explícito'):'tipos de mídia não reconhecidos';
        if(state.complete)state.scannedAt=Date.now();
        note('API: '+state.items.size+' fotos | '+state.endEvidence);return;
      }
      if(typeof next!=='string'||cursors.has(next)||!page.media.length)throw new DiscoveryError('Cursor inválido, repetido ou página vazia com continuação.');
      cursors.add(next);u.searchParams.set('cursor',next);
      // Não amplia o limite da API nem acelera acima do intervalo validado.
      await sleep(API_DELAY);
    }
    throw new DiscoveryError('Limite de segurança da busca atingido.');
  }
  async function discover(){
    state.source='';state.pages=0;state.endEvidence='';state.fallbackReason='';state.apiCount=0;state.scannedAt=0;state.complete=false;state.items.clear();
    const method=ui.method?.value||'auto';
    if(method!=='dom'){
      try{await discoverAPI();state.scannedAt=Date.now();return;}
      catch(e){
        if(state.cancel||e.blocked)throw e;
        state.fallbackReason=String(e?.message||e).slice(0,240);
        state.apiCount=state.items.size;state.complete=false;
        console.warn('[VSCO 6.0-alpha.5] Descoberta API parcial', {pages:state.pages,photos:state.apiCount,reason:state.fallbackReason});
        if(method==='api'){state.scannedAt=Date.now();state.endEvidence='API parcial';note('API parcial: '+state.items.size+' fotos. '+state.fallbackReason);return;}
        note('API parcial; preservando '+state.apiCount+' fotos e complementando pelo DOM. '+state.fallbackReason);
      }
    }
    const preserve=Boolean(state.fallbackReason);
    state.source=preserve?'API + DOM':'DOM';
    await discoverDOM(preserve);
    const apparent=state.complete;
    state.complete=false;state.scannedAt=Date.now();
    state.endEvidence=apparent?'fim aparente do DOM, não comprovado':'DOM parcial';
    note('Busca parcial: '+state.items.size+' fotos'+(preserve?' | '+state.apiCount+' preservadas da API | Motivo: '+state.fallbackReason:' | '+state.endEvidence)+'. Autorize resultado parcial para transferir.');
  }
  async function discoverDOM(preserve=false){
    if(ui.scrollMode.checked)return discoverScroll(preserve);
    state.complete=false;if(!preserve)state.items.clear();state.scannedAt=0;collect();counts();
    let lastClick=0, lastChange=Date.now(), lastSize=state.items.size, lastAnchorCount=0, attempts=0, clicks=0;
    // Conserva o intervalo de requisições; não faz chamadas privadas nem simula rolagem.
    while(clicks<300){
      await gate();
      collect();counts();
      const anchorCount=document.querySelectorAll('a[href*="/media/"]').length;
      if(state.items.size!==lastSize||anchorCount!==lastAnchorCount){
        lastSize=state.items.size;lastAnchorCount=anchorCount;lastChange=Date.now();attempts=0;
      }
      const b=loadMoreControl();
      note('Localizando sem rolagem… '+state.items.size+' fotos | '+clicks+' páginas adicionais solicitadas'+(preserve?' | '+state.apiCount+' da API preservadas':''));
      if(b){
        const actual=b.shadowRoot?.querySelector('button')||b;
        const available=!actual.disabled&&actual.getAttribute('aria-disabled')!=='true'&&!b.hasAttribute('disabled')&&b.getAttribute('aria-busy')!=='true';
        if(attempts>=3&&Date.now()-lastClick>=8000)break;
        if(Date.now()-lastChange>45000)break;
        if(available&&attempts<3&&Date.now()-lastClick>=4000){
          actual.click();lastClick=Date.now();clicks++;attempts++;
        }
      }else if(Date.now()-Math.max(lastClick,lastChange)>=12000){
        state.complete=state.items.size>0;
        break;
      }
      await sleep(1500);
    }
    collect();counts();if(state.complete)state.scannedAt=Date.now();
    note(state.complete?'Busca encerrada (fim aparente): '+state.items.size+' fotos, sem rolagem.':'Busca parcial: '+state.items.size+' fotos. Se necessário, use Rolagem de compatibilidade.');
  }
  async function discoverScroll(preserve=false){
    state.complete=false;if(!preserve)state.items.clear();state.scannedAt=0;collect();counts();
    const root=scrollRoot(), initial=root.scrollTop;
    let stable=0, previous='', steps=0, bottomSince=0, lastLoad=0, loadCount=-1, loadTries=0;
    try{
      root.scrollTop=0;await sleep(500);
      while(steps++<600){
        await gate();collect();counts();
        const bottom=root.scrollTop+root.clientHeight>=root.scrollHeight-5;
        note('Localizando fotos… '+state.items.size);
        if(bottom){
          if(!bottomSince)bottomSince=Date.now();
          const b=[...document.querySelectorAll('main button,main grain-button,main [role="button"],[role="main"] button,[role="main"] grain-button,[role="main"] [role="button"]')]
            .find(x=>x.getClientRects().length&&/^(load more|show more|carregar mais|mostrar mais)$/i.test(x.textContent.trim()));
          if(b){
            stable=0;bottomSince=Date.now();
            const actual=b.shadowRoot?.querySelector('button')||b;
            if(loadCount!==state.items.size){loadCount=state.items.size;loadTries=0;}
            if(loadTries>=3&&Date.now()-lastLoad>8000){note('Paginação sem resposta; busca parcial.');break;}
            if(!actual.disabled&&actual.getAttribute('aria-disabled')!=='true'&&Date.now()-lastLoad>4000){
              actual.click();lastLoad=Date.now();loadTries++;
            }
          }
          else{
            const key=state.items.size+':'+root.scrollHeight;
            stable=key===previous?stable+1:0;previous=key;
            if((stable>=5||((Date.now()-bottomSince)>12000&&stable>=2))&&Date.now()-lastLoad>12000){state.complete=true;break;}
          }
        }else{stable=0;bottomSince=0;root.scrollTop=Math.min(root.scrollHeight,root.scrollTop+Math.max(300,root.clientHeight*.85));}
        await sleep(bottom?1600:450);
      }
      collect();counts();if(state.complete)state.scannedAt=Date.now();
      note(state.complete?'Busca encerrada: '+state.items.size+' fotos.':'Busca parcial: '+state.items.size+' fotos; paginação sem resposta ou limite atingido.');
    }finally{if(stillHere())root.scrollTop=initial;}
  }
  function request(url){
    return new Promise((resolve,reject)=>{
      let handle, settled=false;
      const ticket={abort(){finish(reject,new Error(state.reason||'Cancelado'));try{handle?.abort?.();}catch{}}};
      const finish=(fn,v)=>{if(settled)return;settled=true;state.requests.delete(ticket);fn(v);};
      state.requests.add(ticket);
      try{
        handle=GM_xmlhttpRequest({method:'GET',url,responseType:'blob',timeout:60000,anonymous:true,
          onload:r=>finish(resolve,r),onerror:e=>finish(reject,new Error(e?.error||e?.statusText||'Falha de rede ou permissão do CDN')),
          ontimeout:()=>finish(reject,new Error('Tempo esgotado')),onabort:()=>finish(reject,new Error('Cancelado'))});
        // O ticket permite rejeitar imediatamente, mesmo sem callback da extensão.
      }catch(e){finish(reject,e);}
    });
  }
  async function photoType(blob){
    const b=new Uint8Array(await blob.slice(0,32).arrayBuffer());
    const ascii=(i,n)=>String.fromCharCode(...b.slice(i,i+n));
    if(b[0]===255&&b[1]===216&&b[2]===255)return 'jpg';
    if(b[0]===137&&ascii(1,3)==='PNG'&&b[4]===13&&b[5]===10)return 'png';
    if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'){if(ascii(12,4)==='VP8X'&&(b[20]&2))throw new Error('WebP animado excluido');return 'webp';}
    if(ascii(4,4)==='ftyp'&&ascii(8,4)==='avif')return 'avif';
    if(ascii(4,4)==='ftyp'&&/^(heic|heix)$/.test(ascii(8,4)))return 'heic';
    throw new Error('Resposta não é fotografia em formato suportado');
  }
  function retryDelay(headers){
    const val=String(headers||'').match(/^retry-after:\s*(.+)$/im)?.[1]?.trim();
    if(!val)return 5000;
    const n=Number(val), ms=Number.isFinite(n)?n*1000:Date.parse(val)-Date.now();
    return Math.max(5000,Number.isFinite(ms)?ms:5000);
  }
  async function fetchPhoto(item){
    let last=new Error('Sem fonte disponível');
    for(const url of item.urls){
      for(let i=0;i<3;i++){
        await gate();
        try{
          const r=await request(url);check();
          if(r.status===401||r.status===403){const message='Acesso recusado pelo servidor (HTTP '+r.status+')';stop(message);throw new Error(message);}
          if(r.status===429||r.status===503){
            state.limit=Math.max(1,state.limit-1);
            state.until=Math.max(state.until,Date.now()+retryDelay(r.responseHeaders));
            note('Servidor limitou as requisições; aguardando. Concorrência '+state.limit);
            last=new Error('HTTP '+r.status);continue;
          }
          if(r.status===404||r.status===400){last=new Error('HTTP '+r.status);break;}
          if(r.status<200||r.status>=300||!r.response?.size)throw new Error('HTTP '+r.status);
          if(r.finalUrl&&!rawURL(r.finalUrl))throw new Error('Redirecionamento fora do CDN permitido');
          const ext=await photoType(r.response);
          return {blob:r.response,name:safe(state.user)+'_'+item.id+'.'+ext,variant:new URL(url).search!==''||new URL(r.finalUrl||url).pathname.startsWith('/cdn-cgi/image/')};
        }catch(e){last=e;if(state.cancel)throw e;if(i<2)await sleep(1000*(i+1));}
      }
    }
    throw last;
  }
  function history(){const h=get(KEY,{});return h&&typeof h==='object'?h:{};}
  function remember(ids){
    try{const h=history(), existing=Object.hasOwn(h,state.user)&&Array.isArray(h[state.user])?h[state.user]:[];
      set(KEY,{...h,[state.user]:[...new Set([...existing,...ids])]});}
    catch(e){note('Arquivo salvo, mas não foi possível atualizar o histórico.');console.warn('[VSCO 6.0-alpha.5]',e);}
  }
  // Checkpoint guarda IDs e evidência de gravação, nunca URLs/tokens.
  function auditAll(){const a=get(AUDIT,{});return a&&typeof a==='object'?a:{};}
  function checkpoint(){return auditAll()[state.user]||null;}
  function persistCheckpoint(q){const all=auditAll();set(AUDIT,{...all,[state.user]:q});}
  function updateCheckpoint(id,status,extra={}){
    const q=checkpoint();if(!q||!q.items||!Object.hasOwn(q.items,id))return;
    q.items[id]={status,...extra};q.updated=Date.now();persistCheckpoint(q);
  }
  function queueSummary(q){
    const a={pending:0,reported:0,verified:0,failed:0};
    for(const x of Object.values(q?.items||{})){if(Object.hasOwn(a,x.status))a[x.status]++;else a.pending++;}
    return a;
  }
  function pendingIDs(q){return Object.keys(q?.items||{}).filter(id=>!['reported','verified'].includes(q.items[id].status));}
  // File System Access: usar a Window real, não a fachada do sandbox.
  function pickerOwner(method){
    const page=typeof unsafeWindow!=='undefined'?unsafeWindow:null;
    if(page&&typeof page[method]==='function')return page;
    if(typeof window[method]==='function')return window;
    return null;
  }
  function nativePicker(method,options){
    const owner=pickerOwner(method);
    if(!owner)throw new Error('Seletor nativo indisponível: '+method);
    try{return Reflect.apply(owner[method],owner,[options]);}
    catch(e){
      // Só tenta outro receptor se a primeira chamada não chegou a abrir um seletor.
      if(owner!==window&&typeof window[method]==='function'&&/illegal invocation/i.test(String(e?.message||e))){
        return Reflect.apply(window[method],window,[options]);
      }
      throw e;
    }
  }
  // ZIP STORE, sem recompressão ou dependências; CRC32 e cabeçalhos PKZIP.
  const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?(0xedb88320^(i>>>1)):(i>>>1);return i>>>0;});
  function crc32(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  async function crcBlob(blob){
    let c=0xffffffff;
    for(let offset=0;offset<blob.size;offset+=1024*1024){
      check();
      const bytes=new Uint8Array(await blob.slice(offset,offset+1024*1024).arrayBuffer());
      for(const x of bytes)c=crcTable[(c^x)&255]^(c>>>8);
    }
    return (c^0xffffffff)>>>0;
  }
  const header=n=>{const bytes=new Uint8Array(n), d=new DataView(bytes.buffer);return {bytes,u16:(p,v)=>d.setUint16(p,v,true),u32:(p,v)=>d.setUint32(p,v,true)};};
  function zipEntry(name,size,crc,offset){
    const n=new TextEncoder().encode(name), l=header(30), c=header(46);
    l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,33);l.u32(14,crc);l.u32(18,size);l.u32(22,size);l.u16(26,n.length);
    c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,33);c.u32(16,crc);c.u32(20,size);c.u32(24,size);c.u16(28,n.length);c.u32(42,offset);
    return {local:[l.bytes,n],central:[c.bytes,n]};
  }
  function zipEnd(n,size,offset){const h=header(22);h.u32(0,0x06054b50);h.u16(8,n);h.u16(10,n);h.u32(12,size);h.u32(16,offset);return h.bytes;}
  const sizeOf=b=>b.size??b.byteLength;
  class ZipStore{
    constructor(writer){this.writer=writer;this.parts=[];this.central=[];this.centralSize=0;this.offset=0;this.count=0;this.totalBytes=0;}
    async write(b){if(this.writer)await this.writer.write(b);else this.parts.push(b);}
    async add(name,blob){
      const n=new TextEncoder().encode(name).length;
      const centralSize=this.centralSize+46+n;
      if(this.count>=65534||this.offset+30+n+blob.size+centralSize+22>=0xffffffff)throw new Error('Limite ZIP clássico de 4 GiB/65534 arquivos');
      if(!this.writer&&this.offset+30+n+blob.size+centralSize+22>512*1024*1024)throw new Error('Limite ZIP em memória de 512 MiB; use o seletor de arquivos ou baixe separadamente');
      const crc=await crcBlob(blob);
      const e=zipEntry(name,blob.size,crc,this.offset);
      for(const b of e.local)await this.write(b);
      await this.write(blob);this.central.push(...e.central);this.centralSize=centralSize;this.offset+=30+n+blob.size;this.count++;
    }
    async finish(){
      const size=this.centralSize;
      for(const b of this.central)await this.write(b);
      await this.write(zipEnd(this.count,size,this.offset));this.totalBytes=this.offset+size+22;
      if(this.writer){await this.writer.close();return null;}
      return new Blob(this.parts,{type:'application/zip'});
    }
  }
  function blobSave(blob,name){
    return new Promise((resolve,reject)=>{
      let handle,done=false;
      const ticket={abort(){finish(reject,new Error(state.reason||'Transferência cancelada'));try{handle?.abort?.();}catch{}}};
      const finish=(fn,v)=>{if(done)return;done=true;clearTimeout(timer);state.requests.delete(ticket);fn(v);};
      const timer=setTimeout(()=>{finish(reject,new Error('Tempo esgotado ao salvar ZIP'));try{handle?.abort?.();}catch{}},90000);
      state.requests.add(ticket);
      if(typeof GM_download!=='function'){finish(reject,new Error('GM_download indisponível; use o seletor nativo'));return;}
      try{handle=GM_download({url:blob,name,saveAs:false,conflictAction:'uniquify',onload:()=>finish(resolve),
        onerror:e=>finish(reject,new Error((e?.error||'Falha ao salvar')+'; use Escolher destino se a extensão não aceitar ZIP')),ontimeout:()=>finish(reject,new Error('Tempo esgotado')),onabort:()=>finish(reject,new Error('Cancelado'))});
              }catch(e){finish(reject,e);}
    });
  }
  // Usa a mesma API de download confirmada no modo individual, sem depender de Blob nem de seletor nativo.
  function directTransfer(url,name){
    return new Promise((resolve,reject)=>{
      if(typeof GM_download!=='function')return reject(new Error('GM_download indisponível'));
      let handle,done=false;
      const ticket={abort(){finish(reject,new Error(state.reason||'Transferência cancelada'));try{handle?.abort?.();}catch{}}};
      const finish=(fn,v)=>{if(done)return;done=true;clearTimeout(timer);state.requests.delete(ticket);fn(v);};
      const timer=setTimeout(()=>{finish(reject,new Error('Tempo esgotado no download'));try{handle?.abort?.();}catch{}},90000);
      state.requests.add(ticket);
      try{
        handle=GM_download({url,name,saveAs:false,conflictAction:'uniquify',
          onload:()=>finish(resolve),
          onerror:e=>{const msg=[e?.error,e?.details?.current,e?.details?.message,e?.details?.error,e?.message].filter(Boolean).join(' | ')||'GM_download falhou';finish(reject,new Error(msg));},
          ontimeout:()=>finish(reject,new Error('Tempo esgotado')),
          onabort:()=>finish(reject,new Error('Transferência cancelada'))});
              }catch(e){finish(reject,e);}
    });
  }
  async function directPhoto(item){
    let last=new Error('Sem fonte disponível');
    for(const url of item.urls){
      await gate();
      const u=rawURL(url);if(!u)continue;
      const ext=u.pathname.match(/\.(jpe?g|png|webp|avif|heic)$/i)?.[1]?.toLowerCase();
      if(!ext)continue;
      const name=safe(state.user)+'_'+item.id+'.'+(ext==='jpeg'?'jpg':ext);
      try{
        await directTransfer(u.href,name);
        return {variant:!!u.search||u.pathname.startsWith('/cdn-cgi/image/')};
      }catch(e){
        last=e;
        if(/\b(?:401|403)\b|forbidden|unauthorized|access.denied|not.whitelisted|not.permitted|not.whitelisted|permission/i.test(e.message)){stop('Download recusado: '+e.message);throw e;}
        if(/\b(?:429|503)\b|too many requests/i.test(e.message)){state.limit=Math.max(1,state.limit-1);state.until=Date.now()+5000;note('Limitação do servidor: aguardando; concorrência '+state.limit);throw e;}
        // Só tenta variantes após uma falha transitória/404; não repete uma recusa de acesso.
        if(!/\b404\b|not found|network|timeout|tempo esgotado/i.test(e.message))throw e;
      }
    }
    throw last;
  }
  async function saveFile(dir,photo){
    if(!dir){await blobSave(photo.blob,photo.name);return;}
    let name=photo.name, i=1;
    while(true){try{await dir.getFileHandle(name);name=photo.name.replace(/(\.[^.]+)$/,'_'+i+++'$1');}catch(e){if(e.name==='NotFoundError')break;throw e;}}
    const f=await dir.getFileHandle(name,{create:true}), w=await f.createWritable();
    try{await w.write(photo.blob);await w.close();const written=await f.getFile();if(written.size!==photo.blob.size)throw new Error('Tamanho gravado não confere');return {name,bytes:written.size};}catch(e){try{await w.abort();}catch{}throw e;}
  }
  function requestArchiveDownload(){
    if(state.running||!state.readyArchive||!stillHere())return;
    const ready=state.readyArchive;
    let url,link;
    try{
      url=URL.createObjectURL(ready.blob);
      link=document.createElement('a');link.href=url;link.download=ready.name;link.style.display='none';
      document.body.append(link);link.click();
      note('Download do ZIP solicitado ao Chrome: '+ready.name+' ('+(ready.blob.size/1048576).toFixed(2)+' MiB). Verifique o arquivo em Downloads. Gravação física ainda não confirmada.');
    }catch(e){note('Falha ao solicitar ZIP: '+e.message);}
    finally{link?.remove();if(url)setTimeout(()=>URL.revokeObjectURL(url),60000);}
  }
  function freshDiscovery(){
    return state.scannedAt>0&&Date.now()-state.scannedAt<=300000;
  }
  async function run(mode,retry=false,resume=false){
    if(state.running||!stillHere())return;
    // Primeiro clique descobre; somente novo clique abre o seletor.
    if(mode==='zip'&&!retry&&!freshDiscovery()){
      await run('scan');
      if(freshDiscovery())note((state.complete?'Busca concluída: ':'Busca parcial: ')+state.items.size+' fotos. '+(state.fallbackReason?'Motivo: '+state.fallbackReason+'. ':'')+'Clique novamente em '+(resume?'Retomar fila':'Baixar ZIP')+(state.complete?'':' após autorizar resultado parcial')+'.');
      return;
    }
    if(mode==='zip'&&!retry&&!state.complete&&!ui.partial?.checked){note('Busca parcial: '+state.items.size+' fotos. '+(state.fallbackReason||state.endEvidence||'Fim não comprovado')+'. Autorize resultado parcial ou refaça a busca.');return;}
    const concurrency=Math.max(1,Math.min(6,Number(ui.concurrent.value)||3));
    ui.concurrent.value=String(concurrency);try{set(CFG,concurrency);}catch{}
    state.readyArchive=null;state.running=true;state.mode=mode;state.zipCommitted=false;if(mode!=='scan')state.lastMode=mode;state.paused=false;state.cancel=false;state.reason='';state.limit=concurrency;state.until=0;state.done=0;state.skipped=0;state.variant=0;state.total=0;state.transferStarted=0;
    const previous=resume?checkpoint():null;
    if(resume&&(!previous||previous.mode!==mode)){state.running=false;refresh();return;}
    const oldFailed=state.failed.slice();state.failed=[];state.reported=0;state.verified=0;refresh();counts();
    let writer=null, zip=null, dir=null, archiveHandle=null, saved=[], zipQueue=Promise.resolve(), fatal=null;
    try{
      if(mode==='files'&&ui.folder.checked&&!pickerOwner('showDirectoryPicker'))throw new Error('Seletor de pasta indisponível; desmarque Escolher destino.');
      if(mode==='files'&&ui.folder.checked&&pickerOwner('showDirectoryPicker')){
        note('Aguardando seleção de pasta…');
        const root=await nativePicker('showDirectoryPicker',{mode:'readwrite',id:'vsco-gallery',startIn:'downloads'});
        dir=await root.getDirectoryHandle(safe(state.user),{create:true});
      }
      if(!retry&&mode!=='zip'&&(mode==='scan'||resume||!freshDiscovery()))await discover();
      check();
      if(mode==='scan')return;
      if(!state.complete&&!retry&&!ui.partial?.checked)throw new Error('Busca parcial; não iniciada. Repita a busca ou autorize explicitamente o resultado parcial.');
      if(!state.complete&&!retry)note('Atenção: descoberta possivelmente parcial.');
      const data=history(), h=new Set(Object.hasOwn(data,state.user)&&Array.isArray(data[state.user])?data[state.user]:[]);
      const all=retry?oldFailed.map(x=>x.item):[...state.items.values()];
      const desired=resume?new Set(pendingIDs(previous)):null;
      const includeAll=ui.ignore.checked||(mode==='zip'&&!ui.zipNewOnly?.checked);
      const queue=all.filter(x=>desired?desired.has(x.id):(includeAll||!h.has(x.id)));
      if(resume&&queue.length<desired.size)throw new Error('Retomada incompleta: '+(desired.size-queue.length)+' IDs não localizados. Checkpoint preservado.');
      state.total=queue.length;state.skipped=all.length-queue.length;counts();
      if(!queue.length){note('Nenhuma foto nova para salvar.');return;}
      if(mode==='zip'&&ui.zipDisk?.checked){
        if(!pickerOwner('showSaveFilePicker'))throw new Error('ZIP em disco requer seletor nativo; desmarque gravação em disco ou use arquivos individuais.');
        note('Fila pronta: '+queue.length+' fotos. Escolha onde salvar o ZIP.');
        archiveHandle=await nativePicker('showSaveFilePicker',{suggestedName:safe(state.user)+'_VSCO.zip',types:[{description:'Arquivo ZIP',accept:{'application/zip':['.zip']}}]});
        check();
        writer=await archiveHandle.createWritable();
      }
      if(mode==='zip')zip=new ZipStore(writer);
      const items=resume?{...previous.items}:Object.fromEntries(queue.map(x=>[x.id,{status:'pending'}]));
      persistCheckpoint({mode,items,created:resume?previous.created:Date.now(),updated:Date.now(),source:state.source||'desconhecida'});
      state.transferStarted=Date.now();counts();
      let index=0;
      async function worker(rank){
        while(true){
          await gate();
          if(rank>=state.limit){if(index>=queue.length)return;await sleep(200);continue;}
          const item=queue[index++];if(!item)return;
          try{
            const photo=mode==='files'&&!dir?await directPhoto(item):await fetchPhoto(item);check();
            if(mode==='zip'){
              const task=zipQueue.then(async()=>{check();if(fatal)throw fatal;await zip.add(photo.name,photo.blob);saved.push(item.id);});
              zipQueue=task.catch(e=>{fatal=e;stop(e.message||'Falha ao montar ZIP');});await task;
            }else{
              if(dir){
                const written=await saveFile(dir,photo);
                updateCheckpoint(item.id,'verified',{bytes:written.bytes,name:written.name});state.verified++;
              }else{updateCheckpoint(item.id,'reported');state.reported++;}
              remember([item.id]);
            }
            if(photo.variant)state.variant++;
            state.done++;counts();
            note((mode==='zip'?'Preparando ZIP':'Salvando fotos')+' | '+state.limit+' simultâneas | '+state.variant+' variantes com parâmetros');
          }catch(e){state.failed.push({item,error:String(e.message||e)});try{updateCheckpoint(item.id,'failed',{error:String(e.message||e).slice(0,200)});}catch{}console.warn('[VSCO 6.0-alpha.5] Falha na foto',item.id,e);counts();if(state.cancel)throw e;}
        }
      }
      const results=await Promise.allSettled(Array.from({length:concurrency},(_,i)=>worker(i)));
      if(fatal)throw fatal;
      const rejected=results.find(r=>r.status==='rejected');if(rejected)throw new Error(state.reason||rejected.reason?.message||String(rejected.reason));
      check();
      if(zip&&!saved.length)throw new Error('Nenhuma imagem foi gravada; ZIP não concluído.');
      if(zip&&saved.length){
        note('Finalizando ZIP: '+saved.length+' fotos…');
        const blob=await zip.finish();writer=null;
        if(archiveHandle){
          const archived=await archiveHandle.getFile();
          if(archived.size!==zip.totalBytes||!archived.size)throw new Error('Tamanho do ZIP gravado não confere.');
          state.archiveBytes=archived.size;
          for(const id of saved)updateCheckpoint(id,'reported',{archive:true,archiveBytes:archived.size,archiveSizeChecked:true});
          state.reported+=saved.length;remember(saved);state.zipCommitted=true;counts();
        }else{
          if(!blob||blob.size!==zip.totalBytes||!blob.size)throw new Error('Tamanho do ZIP preparado não confere.');
          const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15);
          state.readyArchive={blob,name:safe(state.user)+'_VSCO_'+stamp+'.zip'};
          note('ZIP preparado: '+saved.length+' fotos, '+(blob.size/1048576).toFixed(2)+' MiB'+(state.failed.length?' | '+state.failed.length+' falhas':'')+'. Clique em Salvar ZIP no Chrome. Não registrado como salvo até confirmação externa.');
          return;
        }
      }
      note((mode==='zip'&&state.zipCommitted?'ZIP gravado: '+(state.archiveBytes/1048576).toFixed(2)+' MiB | ':'')+'Concluído: '+state.reported+' confirmações da extensão/ZIP; '+state.verified+' arquivos verificados por tamanho; '+state.failed.length+' falhas; '+state.variant+' variantes. '+(!state.complete?'Descoberta parcial possível. ':'')+(state.failed.length?' Última falha: '+state.failed.at(-1).error:''));
    }catch(e){
      if(mode==='zip'){state.done=0;state.failed=([...state.items.values()].filter(x=>saved.includes(x.id))).map(item=>({item,error:'ZIP não concluído'})).concat(state.failed);}
      note(e.name==='AbortError'?'Seleção cancelada.':String(state.reason||e.message||e));console.warn('[VSCO 6.0-alpha.5]',e);
    }finally{
      if(writer)try{await writer.abort();}catch{}
      state.running=false;state.paused=false;state.cancel=false;state.requests.clear();counts();refresh();
    }
  }
  function refresh(){
    if(!ui)return;
    const active=state.running;
    for(const b of [ui.scan,ui.files,ui.zip,ui.clear,ui.concurrent,ui.ignore,ui.folder,ui.scrollMode,ui.method,ui.partial,ui.resume,ui.zipNewOnly,ui.zipDisk].filter(Boolean))b.disabled=active;
    ui.retry.disabled=active||!state.failed.length;if(ui.resume)ui.resume.disabled=active||!pendingIDs(checkpoint()).length;ui.pause.disabled=!active;ui.cancel.disabled=!active;
    ui.pause.textContent=state.paused?'Retomar':'Pausar';
    ui.zip.textContent=freshDiscovery()?'Baixar ZIP':'Preparar ZIP';
    if(ui.saveZip){ui.saveZip.hidden=!state.readyArchive;ui.saveZip.disabled=active;}
    ui.body.hidden=state.min;ui.min.textContent=state.min?'+':'−';
  }
  function mount(){
    host=document.createElement('div');host.id='lb-vsco44-batch';
    host.style.cssText='position:fixed;bottom:20px;right:20px;z-index:2147483646;';
    const shadow=host.attachShadow({mode:'open'});
    shadow.innerHTML='<style>:host{all:initial;color-scheme:dark}section{width:min(330px,calc(100vw - 36px));background:#18191d;color:#fff;border:1px solid #414248;border-radius:12px;padding:12px;box-sizing:border-box;font:12px/1.45 system-ui;box-shadow:0 10px 36px #0005}header{display:flex;align-items:center;justify-content:space-between;font-weight:600}button,input{font:inherit;color:inherit;background:#292b30;border:1px solid #4b4d55;border-radius:7px;padding:7px;box-sizing:border-box}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}button:hover:not(:disabled){background:#41434b}label{display:flex;gap:7px;align-items:center;margin:8px 0}input[type=number]{width:54px}p{margin:8px 0;overflow-wrap:anywhere}.row{display:flex;gap:5px;flex-wrap:wrap}.row button{flex:1}[hidden]{display:none!important}#files{background:#e5e7eb;color:#161719}small{color:#b4b6bf}</style><section><header><span>VSCO · Galeria v6.0-alpha.5</span><button id="min" aria-label="Minimizar ou expandir">−</button></header><div id="body"><p id="count"></p><small id="evidence"></small><progress id="progress" hidden style="width:100%;height:8px;accent-color:#9ac8a5"></progress><small id="progressText"></small><p id="status" role="status">Escolha uma ação. Nenhuma busca automática.</p><div class="row"><button id="scan">Localizar fotos</button></div><label>Método <select id="method" style="background:#292b30;color:inherit;border:1px solid #4b4d55;border-radius:6px;padding:5px"><option value="auto">Automático</option><option value="api">API</option><option value="dom">DOM</option></select></label><label><input id="partial" type="checkbox"> Permitir resultado parcial</label><label>Transferências simultâneas <input id="concurrent" type="number" min="1" max="6" value="3"></label><label><input id="ignore" type="checkbox"> Ignorar histórico</label><label><input id="zipNewOnly" type="checkbox"> ZIP: somente fotos novas</label><label><input id="zipDisk" type="checkbox"> ZIP grande: gravar direto em disco</label><label><input id="folder" type="checkbox"> Escolher destino (opcional)</label><label><input id="scrollMode" type="checkbox"> Rolagem de compatibilidade</label><div class="row"><button id="files">Baixar arquivos</button><button id="zip">Preparar ZIP</button></div><p><button id="saveZip" hidden>Salvar ZIP no Chrome</button></p><p><small>ZIP inclui todas as fotos por padrão. Modo Chrome: até 512 MiB em memória, depois clique Salvar ZIP. Modo disco: escolha destino, arquivo pode permanecer vazio até finalizar. Somente mídias públicas acessíveis; use com autorização.</small></p><div class="row"><button id="pause">Pausar</button><button id="cancel">Cancelar</button><button id="retry">Repetir falhas</button><button id="resume">Retomar fila</button></div><p><button id="clear">Limpar histórico deste perfil</button></p></div></section>';
    ui=Object.fromEntries(['min','body','count','evidence','progress','progressText','status','scan','concurrent','ignore','folder','scrollMode','method','partial','resume','zipNewOnly','zipDisk','saveZip','files','zip','pause','cancel','retry','clear'].map(id=>[id,shadow.getElementById(id)]));
    ui.concurrent.value=String(Math.max(1,Math.min(6,Number(get(CFG,3))||3)));
    ui.scrollMode.onchange=ui.method.onchange=()=>{state.complete=false;state.scannedAt=0;refresh();};
    for(const ev of ['pointerdown','pointerup','mousedown','mouseup','click'])host.addEventListener(ev,e=>e.stopPropagation());
    ui.min.onclick=()=>{state.min=!state.min;refresh();};
    ui.scan.onclick=()=>run('scan');ui.files.onclick=()=>run('files');ui.zip.onclick=()=>run('zip');ui.saveZip.onclick=()=>requestArchiveDownload();
    ui.retry.onclick=()=>run(state.lastMode,true);
    ui.resume.onclick=()=>{const q=checkpoint();if(q&&pendingIDs(q).length)run(q.mode,false,true);};
    ui.pause.onclick=()=>{state.paused=!state.paused;refresh();};
    ui.cancel.onclick=()=>{stop('Cancelado manualmente');note('Cancelando…');};
    ui.clear.onclick=()=>{if(confirm('Limpar o histórico deste perfil? Os arquivos existentes serão preservados.')){try{const h=history();delete h[state.user];set(KEY,h);note('Histórico limpo.');}catch(e){note('Falha ao limpar histórico.');}}};
    document.documentElement.append(host);refresh();
  }
  function tick(){
    if(!document.body)return;
    const user=route();
    if(state.running&&!stillHere())stop('Galeria alterada: '+location.pathname);
    if(!user){if(host)host.hidden=!(state.running&&stillHere());return;}
    if(state.running&&user!==state.user){if(host)host.hidden=!stillHere();return;}
    if(!host?.isConnected)mount();host.hidden=false;
    if(state.user!==user){state.user=user;state.readyArchive=null;state.items.clear();state.complete=false;state.scannedAt=0;state.mode='';state.zipCommitted=false;state.done=0;state.skipped=0;state.total=0;state.failed=[];note('Escolha uma ação. Nenhuma busca automática.');counts();refresh();}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',tick,{once:true});else tick();
  setInterval(tick,650);
})();
