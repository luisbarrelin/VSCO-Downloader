// ==UserScript==
// @name         Download VSCO IMG (Original)
// @namespace    Violentmonkey Scripts
// @version      4.3
// @description  Download da melhor imagem disponível no VSCO. Feed, perfis e visualização ampliada com navegação SPA, sem F5.
// @author       Luis Barrelin
// @license      Proprietary - All Rights Reserved
// Copyright (c) 2026 Luis Barrelin. All rights reserved.
// @match        https://vsco.co/*
// @match        https://www.vsco.co/*
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        unsafeWindow
// @connect      im.vsco.co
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
      if (u.protocol!=='https:' || u.hostname!=='im.vsco.co') return null;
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
  async function beginDownload(button,getUrl,info){
    if(button.disabled)return;
    const url=getUrl();
    if(!url){feedback(button,'Imagem não encontrada',2300);return;}
    button.disabled=true;feedback(button,'Baixando…');
    try{
      try{await downloadDirect(url,filename(url,info));}
      catch(err){console.debug('[VSCO 4.3] Falha na transferência direta:',err);await downloadFallback(url,filename(url,info));}
      feedback(button,'Concluído',2100);
    }catch(err){console.warn('[VSCO 4.3]',err);feedback(button,'Falha. Tente novamente',3200);}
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
    console.info('[VSCO] Download VSCO IMG (Original) v4.3, Luis Barrelin');
  }
  if(document.readyState==='loading')addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
