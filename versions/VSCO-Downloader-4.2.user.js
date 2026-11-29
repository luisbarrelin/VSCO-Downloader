// ==UserScript==
// @name         Download VSCO IMG (Original)
// @namespace    Violentmonkey Scripts
// @version      4.2
// @description  Download da melhor versão disponível no VSCO. Botão nas miniaturas e nas páginas de mídia, com navegação SPA sem F5.
// @author       Luis Barrelin
// @license      Proprietary - All Rights Reserved
// Copyright (c) 2026 Luis Barrelin. All rights reserved.
// @match        https://vsco.co/*
// @match        https://www.vsco.co/*
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      im.vsco.co
// @connect      *.vsco.co
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  if (window.__LB_VSCO_42__) return;
  window.__LB_VSCO_42__ = true;

  const PREFIX = 'lb-vsco';
  const FLOAT_ID = 'vsco-dl-btn';
  const GALLERY_CLASS = `${PREFIX}-gallery-btn`;
  const LABEL = 'Baixar original';
  let route = location.pathname;
  let scanPending = false;
  let observer;
  let floating;
  const icon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4"/></svg>`;

  const CSS = `
    #${FLOAT_ID}, .${GALLERY_CLASS} {
      box-sizing:border-box!important; display:inline-flex!important; align-items:center!important;
      justify-content:center!important; gap:7px!important; white-space:nowrap!important;
      font:600 12px/1.25 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;
      letter-spacing:.01em!important; color:#fff!important; background:rgba(19,20,23,.94)!important;
      border:1px solid rgba(255,255,255,.18)!important; border-radius:11px!important;
      padding:10px 13px!important; cursor:pointer!important;
      box-shadow:0 4px 20px rgba(0,0,0,.17)!important;
      backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
      transition:background .16s ease, transform .16s ease, opacity .16s ease!important;
      text-decoration:none!important; user-select:none!important;
    }
    #${FLOAT_ID} { position:fixed!important; right:22px!important; bottom:22px!important;
      z-index:2147483646!important; min-height:40px!important; }
    #${FLOAT_ID}:hover,.${GALLERY_CLASS}:hover{background:#33363c!important; transform:translateY(-1px)!important;}
    #${FLOAT_ID}:focus-visible,.${GALLERY_CLASS}:focus-visible{outline:2px solid #88b4ff!important;outline-offset:3px!important;opacity:1!important;}
    #${FLOAT_ID}[data-busy="1"],.${GALLERY_CLASS}[data-busy="1"]{opacity:.8!important;cursor:progress!important;}
    .${GALLERY_CLASS}{position:absolute!important;right:9px!important;bottom:9px!important;
      z-index:100!important;padding:7px 10px!important;border-radius:9px!important;
      opacity:0!important;pointer-events:none!important;font-size:11px!important;}
    [data-lb-vsco-item]:hover > .${GALLERY_CLASS},[data-lb-vsco-item]:focus-within > .${GALLERY_CLASS},
    .${GALLERY_CLASS}:focus-visible{opacity:1!important;pointer-events:auto!important;}
    @media(hover:none){.${GALLERY_CLASS}{opacity:.95!important;pointer-events:auto!important;}}
    @media(prefers-reduced-motion:reduce){#${FLOAT_ID},.${GALLERY_CLASS}{transition:none!important;transform:none!important;}}
    @media(max-width:560px){#${FLOAT_ID}{right:12px!important;bottom:15px!important;}}
  `;
  function addCSS() {
    if (typeof GM_addStyle === 'function') GM_addStyle(CSS);
    else { const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style); }
  }

  function mediaPath(path = location.pathname) {
    const match = path.match(/^\/([^/]+)\/media\/([a-f\d]{16,40})(?:\/|$)/i);
    return match ? { user: match[1], id: match[2] } : null;
  }
  function safeUrl(input) {
    if (!input || typeof input !== 'string') return null;
    try {
      const clean = input.replace(/\\u0026/gi, '&').replace(/&amp;/gi, '&').trim();
      const parsed = new URL(clean.startsWith('//') ? `https:${clean}` : clean, location.href);
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'im.vsco.co') return null;
      // No domínio de imagens do VSCO, remover parâmetros de redimensionamento solicita o arquivo base.
      parsed.search = '';
      parsed.hash = '';
      return parsed.href;
    } catch { return null; }
  }
  function bestSrc(img) {
    const candidates = [];
    const add = (src, width) => { const url = safeUrl(src); if (url) candidates.push({url, width}); };
    for (const source of [img, ...((img.closest('picture')?.querySelectorAll('source')) || [])]) {
      for (const item of (source.getAttribute('srcset') || '').split(',')) {
        const bits = item.trim().split(/\s+/);
        if (bits[0]) add(bits[0], parseFloat(bits[1]) || 0);
      }
    }
    add(img.currentSrc, 0); add(img.getAttribute('src'), 0);
    candidates.sort((a, b) => b.width - a.width);
    return candidates[0]?.url || null;
  }
  function visibleArea(el) {
    if (!el || !el.isConnected) return 0;
    const rect = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0));
    const h = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return 0;
    return w * h;
  }
  function resolvePageImage() {
    const info = mediaPath();
    if (!info) return null;
    const candidates = [];
    for (const img of document.querySelectorAll('img')) {
      const url = bestSrc(img);
      if (!url) continue;
      const area = visibleArea(img);
      if (area < 7000) continue;
      const inOtherTile = !!img.closest('a[href*="/media/"]');
      const matchId = url.toLowerCase().includes(info.id.toLowerCase());
      const dimensions = (img.naturalWidth || 0) * (img.naturalHeight || 0);
      let score = Math.log2(Math.max(1, area)) * 10 + Math.min(50, Math.log2(Math.max(1, dimensions)));
      if (matchId) score += 10000;
      if (inOtherTile) score -= 650;
      if (img.closest('main,[role="main"]')) score += 30;
      if (img.closest('aside,nav,header')) score -= 200;
      candidates.push({url, score, area, matchId});
    }
    candidates.sort((a,b) => b.score - a.score);
    // Uma miniatura de outra publicação não é um fallback aceitável.
    const best = candidates.find(x => x.matchId) || candidates.find(x => x.score > 30 && x.area > 35000);
    return best?.url || null;
  }
  function cleanName(value) { return String(value || '').replace(/[^a-z0-9._-]/gi, '_').slice(0, 80); }
  function fileName(url, info = {}) {
    let base = '';
    try { base = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch {}
    base = cleanName(base) || 'vsco';
    if (!/\.(jpg|jpeg|png|webp|gif|avif)$/i.test(base)) base += '.jpg';
    return [cleanName(info.user), info.id ? cleanName(info.id).slice(0, 12) : '', base].filter(Boolean).join('_');
  }
  function labelButton(btn, text, busy = false, resetMs = 0) {
    if (!btn?.isConnected) return;
    btn.dataset.busy = busy ? '1' : '0';
    const span = btn.querySelector(`.${PREFIX}-label`);
    if (span) span.textContent = text;
    if (resetMs) setTimeout(() => { if (btn.isConnected && btn.dataset.busy !== '1') labelButton(btn, btn.dataset.default || LABEL); }, resetMs);
  }
  async function gmTransfer(url, name) {
    if (typeof GM_download !== 'function') throw new Error('GM_download não disponível');
    await new Promise((resolve, reject) => {
      try {
        GM_download({url, name, saveAs:false, conflictAction:'uniquify',
          onload: resolve, ontimeout: () => reject(new Error('Tempo esgotado')),
          onerror: err => reject(new Error(err?.error || 'Falha no download'))});
      } catch (err) { reject(err); }
    });
  }
  async function xhrTransfer(url, name) {
    if (typeof GM_xmlhttpRequest !== 'function') throw new Error('GM_xmlhttpRequest não disponível');
    const blob = await new Promise((resolve, reject) => {
      GM_xmlhttpRequest({ method:'GET',url,responseType:'blob',timeout:45000,
        onload: r => (r.status >= 200 && r.status < 300 && r.response?.size) ? resolve(r.response) : reject(new Error('HTTP '+r.status)),
        onerror: () => reject(new Error('Transferência bloqueada')), ontimeout:()=>reject(new Error('Tempo esgotado'))});
    });
    const objectURL = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a'); a.href = objectURL; a.download = name;
      document.body.append(a); a.click(); a.remove();
    } finally { setTimeout(() => URL.revokeObjectURL(objectURL), 30000); }
  }
  async function download(url, info, btn) {
    if (btn?.dataset.busy === '1') return;
    if (!url) { labelButton(btn, 'Imagem indisponível', false, 2600); return; }
    const name = fileName(url, info);
    labelButton(btn, 'Baixando…', true);
    try {
      try { await gmTransfer(url, name); }
      catch (firstError) { console.warn('[VSCO-DL] Download direto falhou; tentando transferência alternativa:', firstError); await xhrTransfer(url,name); }
      labelButton(btn, 'Baixado', false, 2000);
    } catch (error) {
      console.warn('[VSCO-DL] Não foi possível baixar',error);
      labelButton(btn, 'Falhou. Tentar novamente', false, 3500);
    }
  }
  function createButton(text, gallery = false) {
    const b = document.createElement('button'); b.type = 'button';
    b.className = gallery ? GALLERY_CLASS : `${PREFIX}-floating`;
    b.dataset.default = text; b.dataset.busy='0';
    b.innerHTML = `${icon}<span class="${PREFIX}-label"></span>`;
    b.querySelector(`.${PREFIX}-label`).textContent = text;
    b.setAttribute('aria-label', gallery ? 'Baixar imagem do VSCO' : 'Baixar imagem em melhor qualidade disponível');
    b.title = 'Baixar imagem em melhor qualidade disponível';
    return b;
  }
  function ensureFloating() {
    const need = !!mediaPath();
    if (!need) { floating?.remove(); floating = null; return; }
    if (!floating?.isConnected) {
      floating = createButton(LABEL); floating.id = FLOAT_ID;
      floating.addEventListener('click', () => download(resolvePageImage(), mediaPath(), floating));
      document.body.appendChild(floating);
    }
  }
  function scanGallery() {
    for (const anchor of document.querySelectorAll('a[href*="/media/"]')) {
      let info;
      try { info = mediaPath(new URL(anchor.href).pathname); } catch { continue; }
      if (!info || !anchor.querySelector('img')) continue;
      const existing = anchor.querySelector(`:scope > .${GALLERY_CLASS}`);
      if (existing) continue;
      const img = anchor.querySelector('img');
      if (!bestSrc(img)) continue;
      anchor.setAttribute('data-lb-vsco-item','1');
      if (getComputedStyle(anchor).position === 'static') anchor.style.position = 'relative';
      const btn = createButton('Baixar', true);
      btn.addEventListener('click', event => {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        const currentInfo = mediaPath(new URL(anchor.href).pathname);
        download(bestSrc(anchor.querySelector('img') || img), currentInfo || info, btn);
      }, true);
      anchor.appendChild(btn);
    }
  }
  function scan() {
    scanPending = false;
    if (!document.body) return;
    if (route !== location.pathname) {
      route = location.pathname;
      if (floating) labelButton(floating,LABEL);
    }
    ensureFloating(); scanGallery();
  }
  function schedule() {
    if (scanPending) return;
    scanPending = true;
    setTimeout(scan, 130);
  }
  function init() {
    if (!document.body) { addEventListener('DOMContentLoaded', init, {once:true}); return; }
    addCSS(); scan();
    observer = new MutationObserver(mutations => {
      // Evitar reagir apenas às alterações dos próprios botões.
      if (mutations.some(m => !m.target.closest?.(`#${FLOAT_ID},.${GALLERY_CLASS}`))) schedule();
    });
    observer.observe(document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['src','srcset','href','style']});
    addEventListener('popstate', schedule);
    addEventListener('hashchange', schedule);
    addEventListener('urlchange', schedule); // Tampermonkey, se disponibilizado
    setInterval(() => { if (route !== location.pathname || (mediaPath() && !floating?.isConnected)) schedule(); }, 1250);
    console.info('[VSCO-DL] Download VSCO IMG (Original) v4.2 | Luis Barrelin');
  }
  init();
})();
