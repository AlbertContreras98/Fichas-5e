/* Fase 4: repaso con capturas. Recorre la app con el flujo real (móvil y PC, tema claro y oscuro), saca capturas de cada pantalla y ventana en tests/capturas/ y busca solo lo automatizable: scroll horizontal, cosas que se salen del ancho, NaN/undefined/null, botones bajos en el móvil, avisos que tapan botones, contraste muy bajo y errores de consola.
   Uso: node tests/capturas.js [--modo=movil,pc,movil-oscuro,pc-oscuro] [--sin-fotos]  (por defecto, los cuatro modos) */
'use strict';

const fs = require('fs');
const path = require('path');
const b = require('./base');
const clases = require('./clases');

const DIR = path.join(__dirname, 'capturas');
const ARG = Object.fromEntries(
  process.argv
    .slice(2)
    .filter(a => a.startsWith('--'))
    .map(a => {
      const [k, v] = a.slice(2).split('=');
      return [k, v === undefined ? true : v];
    })
);

const MODOS = {
  movil: { w: 390, h: 844, movil: true, tema: 'light' },
  pc: { w: 1280, h: 900, movil: false, tema: 'light' },
  'movil-oscuro': { w: 390, h: 844, movil: true, tema: 'dark' },
  'pc-oscuro': { w: 1280, h: 900, movil: false, tema: 'dark' },
};
const elegidos = (ARG.modo ? String(ARG.modo).split(',') : Object.keys(MODOS)).filter(m => MODOS[m]);

/* Problemas encontrados: clave → {tipo, detalle, modos:Set, capturas:Set} */
const PROB = new Map();
const FALLOS_GUION = [];
function apunta(modo, foto, tipo, detalle) {
  const k = tipo + '|' + detalle;
  if (!PROB.has(k)) PROB.set(k, { tipo, detalle, modos: new Set(), capturas: new Set() });
  const p = PROB.get(k);
  p.modos.add(modo);
  p.capturas.add(foto);
}

/* ---------- Lo que se mira en cada captura (dentro de la página) ---------- */

function revisarEnPagina(movil) {
  const out = [];
  const de = document.documentElement;
  const VW = de.clientWidth;
  const modal = document.getElementById('modal');
  const abierto = modal && !modal.hidden;
  const extra = ['#toasts', '#tour', '.mapview', '#mapview']
    .map(s => document.querySelector(s))
    .filter(Boolean);
  const raices = (abierto ? [modal] : [document.getElementById('top'), document.getElementById('view')])
    .concat(extra)
    .filter(Boolean);
  const visible = e => {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(e);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
  };
  const nombre = e =>
    (
      e.getAttribute('aria-label') ||
      (e.innerText || e.textContent || '').trim() ||
      e.value ||
      e.placeholder ||
      (e.id ? '#' + e.id : '') ||
      e.tagName.toLowerCase() +
        (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '')
    )
      .replace(/\s+/g, ' ')
      .slice(0, 45);
  const sitio = e => {
    const sec = e.closest('section.card, .sheet, .toast, #top, .tour-bub');
    const h = sec && sec.querySelector('h1,h2,h3,.t-label,.nm');
    return h
      ? (h.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30)
      : sec
        ? sec.id || sec.className.split(' ')[0]
        : '';
  };

  /* 1. Scroll horizontal de la página y de la ventana */
  if (de.scrollWidth > VW + 1)
    out.push(['Scroll horizontal', `la página mide ${de.scrollWidth} px de ancho (pantalla ${VW})`]);
  if (abierto) {
    const s = modal.querySelector('.sheet');
    if (s && s.scrollWidth > s.clientWidth + 1)
      out.push([
        'Scroll horizontal',
        `la ventana «${sitio(s)}» mide ${s.scrollWidth} px por dentro (${s.clientWidth} visibles)`,
      ]);
  }

  /* 2. Elementos que se salen del ancho (solo el de más fuera de cada rama, y no dentro de algo que se desplaza) */
  const recorta = e => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible') return p;
    }
    return null;
  };
  const fuera = new Set();
  for (const raiz of raices)
    for (const e of raiz.querySelectorAll('*')) {
      if (!visible(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.right <= VW + 1 && r.left >= -1) continue;
      const p = recorta(e);
      if (p) {
        const pr = p.getBoundingClientRect();
        /* Dentro de un contenedor que recorta o se desplaza: si el contenedor cabe, no se sale de la pantalla */
        if (pr.right <= VW + 1 && pr.left >= -1) continue;
      }
      if (e.parentElement && fuera.has(e.parentElement)) {
        fuera.add(e);
        continue;
      }
      fuera.add(e);
      out.push([
        'Se sale del ancho',
        `«${nombre(e)}» (${e.tagName.toLowerCase()}) en ${sitio(e) || 'la página'}: de ${Math.round(r.left)} a ${Math.round(r.right)} px`,
      ]);
    }

  /* 3. Textos cortados: recortados con puntos suspensivos o con overflow oculto */
  for (const raiz of raices)
    for (const e of raiz.querySelectorAll('*')) {
      if (!visible(e) || e.children.length > 3) continue;
      const cs = getComputedStyle(e);
      if (cs.overflowX === 'visible' && cs.textOverflow !== 'ellipsis') continue;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'svg', 'IMG', 'CANVAS'].includes(e.tagName)) continue;
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue;
      if (e.scrollWidth > e.clientWidth + 2 && (e.innerText || '').trim())
        out.push([
          'Texto cortado',
          `«${nombre(e)}» en ${sitio(e) || 'la página'} (${e.scrollWidth} px de texto en ${e.clientWidth})`,
        ]);
    }

  /* 4. NaN, undefined, null o [object Object] a la vista */
  for (const raiz of raices) {
    const t = raiz.innerText || '';
    const m = t.match(/[^\n]{0,30}\b(NaN|undefined|null|\[object Object\])\b[^\n]{0,30}/);
    if (m) out.push(['Texto roto', `«${m[0].trim()}»`]);
    for (const i of raiz.querySelectorAll('input, textarea'))
      if (/\b(NaN|undefined|null)\b/.test(i.value || '') && visible(i) && !/^\s*[{[]/.test(i.value))
        out.push(['Texto roto', `campo «${nombre(i)}» con el valor «${i.value.slice(0, 30)}»`]);
  }

  /* 5. Botones demasiado bajos para el dedo (solo en el móvil) */
  if (movil) {
    const sel =
      'button, [data-act], select, summary, a[href], label.b, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])';
    for (const raiz of raices)
      for (const e of raiz.querySelectorAll(sel)) {
        if (!visible(e) || e.closest('[disabled]')) continue;
        if (e.matches('[data-act]') && e.parentElement && e.parentElement.closest('[data-act]')) continue;
        const r = e.getBoundingClientRect();
        if (r.height < 32 - 0.5)
          out.push([
            'Botón bajo (<32 px)',
            `«${nombre(e)}» en ${sitio(e) || 'la página'}: ${Math.round(r.width)}×${Math.round(r.height)} px · ${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`,
          ]);
      }
  }

  /* 6. Avisos (toasts) que tapan botones */
  const toasts = [...document.querySelectorAll('#toasts .toast')].filter(visible);
  if (toasts.length) {
    const btns = [
      ...(abierto ? modal : document.body).querySelectorAll('button, [data-act], input, select'),
    ].filter(e => visible(e) && !e.closest('#toasts'));
    for (const t of toasts) {
      const tr = t.getBoundingClientRect();
      for (const e of btns) {
        const r = e.getBoundingClientRect();
        const ix = Math.max(0, Math.min(r.right, tr.right) - Math.max(r.left, tr.left));
        const iy = Math.max(0, Math.min(r.bottom, tr.bottom) - Math.max(r.top, tr.top));
        if (ix * iy > 0.4 * r.width * r.height && r.top >= 0 && r.bottom <= innerHeight)
          out.push([
            'Aviso que tapa un botón',
            `el aviso «${(t.innerText || '').trim().split('\n')[0].slice(0, 30)}» tapa «${nombre(e)}»`,
          ]);
      }
    }
  }

  /* 7. Contraste muy bajo (texto contra el primer fondo opaco de debajo; aproximado) */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const cache = {};
  const rgba = c => {
    if (cache[c]) return cache[c];
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#000';
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return (cache[c] = [d[0], d[1], d[2], d[3] / 255]);
  };
  const lum = ([r, g, b2]) => {
    const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b2);
  };
  const mezcla = (a, f) => [0, 1, 2].map(i => a[i] * a[3] + f[i] * (1 - a[3])).concat(1);
  const fondo = e => {
    const capas = [];
    for (let p = e; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (
        cs.backgroundImage &&
        cs.backgroundImage !== 'none' &&
        /gradient|url/.test(cs.backgroundImage) &&
        p !== document.body &&
        p !== de
      )
        return null; // fondo con imagen o degradado: no se puede calcular
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) capas.push(c);
      if (c[3] >= 0.99) break;
    }
    let f = [255, 255, 255, 1];
    if (capas.length && capas[capas.length - 1][3] >= 0.99) f = capas.pop();
    while (capas.length) f = mezcla(capas.pop(), f);
    return f;
  };
  const vistos = new Set();
  for (const raiz of raices)
    for (const e of raiz.querySelectorAll('*')) {
      if (!visible(e) || e.closest(':disabled, [disabled], .tour-hole')) continue;
      const propio = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (!propio) continue;
      const cs = getComputedStyle(e);
      const f = fondo(e);
      if (!f) continue;
      let c = rgba(cs.color);
      c = mezcla([c[0], c[1], c[2], c[3] * Math.min(1, +cs.opacity)], f);
      const l1 = lum(c),
        l2 = lum(f);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const grande =
        parseFloat(cs.fontSize) >= 18.6 || (parseFloat(cs.fontSize) >= 14 && +cs.fontWeight >= 700);
      const k = nombre(e) + '|' + cs.color;
      if (vistos.has(k)) continue;
      if (ratio < (grande ? 2.5 : 3)) {
        vistos.add(k);
        out.push(['Contraste bajo', `«${nombre(e)}» en ${sitio(e) || 'la página'}: ${ratio.toFixed(1)}:1`]);
      } else if (!grande && ratio < 4.5) {
        /* Justo: por debajo de lo recomendado (4,5:1) para texto normal. Se agrupa por par de colores */
        vistos.add(k);
        const hex = a =>
          '#' +
          a
            .slice(0, 3)
            .map(v => Math.round(v).toString(16).padStart(2, '0'))
            .join('');
        out.push([
          'Contraste justo (3–4,5:1)',
          `texto ${hex(c)} sobre ${hex(f)} (${ratio.toFixed(1)}:1) · «${nombre(e).slice(0, 25)}» en ${(sitio(e) || 'la página').slice(0, 22)}`,
        ]);
      }
    }
  return out;
}

/* ---------- Un modo (ancho y tema) ---------- */

async function modo(id) {
  const M = MODOS[id];
  const carpeta = path.join(DIR, id);
  fs.mkdirSync(carpeta, { recursive: true });
  for (const f of fs.readdirSync(carpeta)) if (f.endsWith('.png')) fs.unlinkSync(path.join(carpeta, f));
  const ctx = await b.abrir({
    viewport: { width: M.w, height: M.h },
    contexto: {
      deviceScaleFactor: 1,
      isMobile: M.movil,
      hasTouch: M.movil,
      reducedMotion: 'reduce',
      colorScheme: M.tema,
    },
  });
  const { page } = ctx;
  await ctx.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(b.URL).origin });
  await ctx.ctx.addInitScript(t => {
    try {
      localStorage.setItem('fichas-theme', t);
    } catch (e) {}
  }, M.tema);
  await page.evaluate(t => {
    setTheme(t);
    render();
  }, M.tema);
  let n = 0;
  const hechas = [];

  /* Captura: lo que se ve en la pantalla y, si la página o la ventana es más larga, también entera */
  async function foto(nombre, { entera = true } = {}) {
    n++;
    const base = `${String(n).padStart(3, '0')}-${nombre}`;
    await page.waitForTimeout(120);
    for (const e of ctx.errores.splice(0))
      apunta(id, base, 'Error de consola', e.split('\n')[0].slice(0, 200));
    const probs = await page.evaluate(revisarEnPagina, M.movil);
    for (const [t, d] of probs) apunta(id, base, t, d);
    if (ARG['sin-fotos']) return;
    await page.screenshot({ path: path.join(carpeta, base + '.png') });
    hechas.push(base);
    if (!entera) return;
    const largo = await page.evaluate(() => {
      const m = document.getElementById('modal');
      if (m && !m.hidden) {
        const s = m.querySelector('.sheet');
        return s && s.scrollHeight > s.clientHeight + 4 ? 'modal' : '';
      }
      if (document.getElementById('tour')) return '';
      return document.documentElement.scrollHeight > innerHeight + 4 ? 'pagina' : '';
    });
    if (largo === 'pagina') {
      await page.screenshot({ path: path.join(carpeta, base + '-entera.png'), fullPage: true });
    } else if (largo === 'modal') {
      /* La ventana entera, sin la página de debajo */
      await page.addStyleTag({
        content:
          '#top,#view,#deco{display:none!important}#modal{position:static!important;background:none!important;padding:8px!important}#modal .sheet{max-height:none!important;height:auto!important;overflow:visible!important}',
      });
      await page.screenshot({ path: path.join(carpeta, base + '-ventana-entera.png'), fullPage: true });
      await page.evaluate(() =>
        document
          .querySelectorAll('style')
          .forEach(s => /#top,#view,#deco\{display:none/.test(s.textContent) && s.remove())
      );
    }
  }
  /* Un trozo del recorrido: si falla, se apunta y se sigue con el siguiente */
  async function parte(t, fn) {
    try {
      await fn();
    } catch (e) {
      const m = `${t} (tras ${hechas[hechas.length - 1] || 'el principio'}): ${String(e.message || e).split('\n')[0]}`;
      FALLOS_GUION.push(`[${id}] ${m}`);
      console.log(`  ✗ ${m}`);
    }
    await b.cerrarModal(page);
    await page.evaluate(() => {
      const t = document.getElementById('tour');
      if (t && typeof tourEnd === 'function') tourEnd();
    });
    await b.cerrarToasts(page);
  }
  const act = (a, d, dentro) => b.act(page, a, d, dentro);
  const actSi = (a, d, dentro) => b.actSi(page, a, d, dentro);
  const cerrar = async () => {
    await b.cerrarModal(page);
    await b.cerrarToasts(page);
  };
  const arriba = () => page.evaluate(() => scrollTo(0, 0));
  async function usar(nombre) {
    await cerrar();
    await act('chars');
    const pid = await page.evaluate(nm => (S.chars.find(c => c.name === nm) || {}).id, nombre);
    if (!pid) throw new Error('No está la ficha ' + nombre);
    await act('use', { id: pid });
    await b.cerrarModal(page);
    await act('tab', { t: 'play' });
    await arriba();
  }
  /* Pone un valor y lanza input y change (como el teclado al salir del campo) */
  async function poner(sel, v) {
    await page.evaluate(
      ([s, w]) => {
        const el = document.querySelector(s);
        if (!el) throw new Error('No existe ' + s);
        el.value = w;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      },
      [sel, String(v)]
    );
  }
  async function ajustesMaster() {
    await cerrar();
    await act('settings');
    await page.evaluate(() => document.querySelectorAll('#modal details').forEach(d => (d.open = true)));
  }

  console.log(`\n=== ${id} (${M.w} px, tema ${M.tema === 'dark' ? 'oscuro' : 'claro'}) ===`);

  /* ----- 1. Bienvenida e importar sin fichas ----- */
  await parte('bienvenida', async () => {
    await b.limpiar(page);
    await foto('bienvenida');
    await act('tab', { t: 'data' });
    await foto('importar-sin-fichas');
    await act('tab', { t: 'play' }).catch(() => {});
  });

  /* ----- 2. Asistente de creación paso a paso (brujo tiefling, como Zyo) y subir de nivel ----- */
  const R = {
    id: 'Nyx',
    n: 0,
    clase: 'warlock',
    sub: 'fiend',
    especie: 'tiefling',
    linaje: 'chthonic',
    trasfondo: 'acolyte',
  };
  async function conFotos(prefijo, fn) {
    const orig = b.act;
    let k = 0;
    b.act = async (pg, nombre, datos, dentro) => {
      if (pg === page && (nombre === 'wz-next' || nombre === 'wz-apply')) {
        const st = await page.evaluate(() => (W ? wizSteps()[W.step][0] : 'fin'));
        await foto(`${prefijo}-${String(++k).padStart(2, '0')}-${st.replace(/[^a-z0-9]/gi, '')}`);
      }
      return orig(pg, nombre, datos, dentro);
    };
    try {
      await fn();
    } finally {
      b.act = orig;
    }
  }
  await parte('asistente de creación', async () => {
    await b.cerrarModal(page);
    if (await page.evaluate(() => S.tab === 'data'))
      await page.evaluate(() => {
        S.tab = 'play';
        render();
      });
    /* El primer paso vacío y con el botón «Siguiente» sin poder pulsar */
    await act('create');
    await foto('crear-00-vacio');
    await b.cerrarModal(page);
    await page.evaluate(() => {
      W = null;
    });
    await conFotos('crear', () => clases.crear(page, R));
    await foto('crear-hecho', { entera: false });
  });
  await parte('subir de nivel', async () => {
    await act('settings');
    await foto('ajustes');
    await b.cerrarModal(page);
    await conFotos('nivel2', () => clases.subir(page, R, 2));
    await conFotos('nivel3', () => clases.subir(page, R, 3));
  });

  /* ----- 3. Importar las fichas del reparto y de los rincones ----- */
  const FICHAS = [
    'zyo.json',
    'explorador.json',
    'monje.json',
    'mago.json',
    'rincones/druida.json',
    'rincones/picaro.json',
    'rincones/hechicero.json',
  ];
  await parte('importar', async () => {
    await act('settings');
    await act('open-data');
    await b.escribir(page, '#imp-text', b.leerFicha('zyo.json'));
    await foto('importar-con-texto');
    await act('import');
    await page.waitForFunction(() => S.tab === 'play');
    await foto('importar-aviso', { entera: false });
    for (const f of FICHAS.slice(1)) await b.importar(page, b.leerFicha(f));
    await act('chars');
    await foto('cambiar-personaje');
    const pid = await page.evaluate(() => S.chars[0].id);
    if (await actSi('char-menu', { id: pid })) await foto('menu-personaje');
  });

  /* ----- 4. Pestaña Partida de cada ficha (cada clase tiene su color) ----- */
  for (const nm of ['Zyo', 'Vhaeryn', 'Bruno', 'Elarion', 'Musgo', 'Kava', 'Brasa'])
    await parte('partida ' + nm, async () => {
      await usar(nm);
      const cls = await page.evaluate(() => C().classKey);
      await foto(`partida-${cls}`);
    });

  /* ----- 5. Druida: todas las pestañas y sus ventanas ----- */
  await parte('druida: vida y daño', async () => {
    await usar('Musgo');
    await act('vida');
    await foto('vida-y-estado');
    await b.escribir(page, '#hpAmt', '7');
    await act('hp', { m: 'dmg' });
    await foto('aviso-dano', { entera: false });
    await cerrar();
    await act('vida');
    await b.escribir(page, '#hpAmt', '3');
    await act('hp', { m: 'heal' });
    await foto('aviso-curacion', { entera: false });
    await cerrar();
    await act('vida');
    await act('cond', { n: 'Envenenado' });
    await foto('vida-con-estado');
    await act('eff-add', { from: 'vida' });
    await foto('efecto-nuevo');
    await cerrar();
    await foto('partida-con-estado', { entera: false });
  });
  await parte('druida: conjuros', async () => {
    await usar('Musgo');
    const i = await page.evaluate(() =>
      C().spells.findIndex(s => +s.level === 1 && !s.conc && !s.ritual && slotOptions(C(), 1).length > 1)
    );
    await page.locator(`[data-act="cast"][data-i="${i}"]`).first().scrollIntoViewIfNeeded();
    await act('cast', { i });
    await foto('lanzar-elegir-espacio');
    await page.locator('#modal [data-act="cast-with"]:not([disabled])').last().click();
    await foto('aviso-conjuro', { entera: false });
    const j = await page.evaluate(() => C().spells.findIndex(s => +s.level >= 1 && s.conc));
    if (j >= 0) {
      await act('cast', { i: j });
      if (await page.locator('#modal [data-act="cast-with"]').count())
        await page.locator('#modal [data-act="cast-with"]:not([disabled])').first().click();
      await foto('aviso-concentracion', { entera: false });
      await cerrar();
      await act('vida');
      await b.escribir(page, '#hpAmt', '12');
      await act('hp', { m: 'dmg' });
      await foto('aviso-salvacion-concentracion', { entera: false });
    }
    await cerrar();
    await act('sp-open');
    await foto('buscador-conjuros');
    await b.escribir(page, '#sp-q', 'cura');
    await foto('buscador-filtrado');
    await page.locator('#modal [data-act="sp-det"]').first().click();
    await foto('buscador-detalle');
    await cerrar();
    await act('prep-open');
    await foto('preparar');
    await cerrar();
    await act('cs-new');
    await foto('conjuro-propio');
  });
  await parte('druida: dotes y rasgos', async () => {
    await usar('Musgo');
    await act('ft-open');
    await foto('dotes');
    const k = await page.$eval(
      '#modal select[data-fs="k"]',
      e => [...e.options].find(o => o.value && !o.disabled && !o.value.startsWith('_')).value
    );
    await b.elegir(page, '#modal select[data-fs="k"]', k);
    await foto('dotes-elegida');
    await cerrar();
    await act('atk-open', { i: -1 });
    await foto('ataque-nuevo');
  });
  await parte('druida: objetos y dinero', async () => {
    await usar('Musgo');
    await act('inv');
    await foto('objetos');
    /* El cinturón de abajo: pociones, mapas y comida */
    await act('belt', { k: 'pot' }, '#modal');
    await foto('cinturon-pociones');
    await page.locator('#modal [data-act="item-open"]').first().click();
    await foto('objeto-pocion');
    if (await actSi('pot', {}, '#modal')) await foto('pocion-beber');
    await cerrar();
    await act('inv');
    if (await actSi('belt', { k: 'food' }, '#modal')) await foto('cinturon-comida');
    await cerrar();
    const abrir = async id => {
      await act('inv');
      await act('item-open', { id }, '#modal');
    };
    const mi = await page.evaluate(
      () =>
        (C().equipment.find(e => e.mi && e.name.startsWith('Varita')) || C().equipment.find(e => e.mi) || {})
          .id
    );
    if (mi) {
      await abrir(mi);
      await foto('objeto-magico');
      await cerrar();
    }
    const scr = await page.evaluate(
      () => (C().equipment.find(e => e.scroll === 'fireball') || C().equipment.find(e => e.scroll) || {}).id
    );
    if (scr) {
      await abrir(scr);
      await foto('objeto-pergamino');
      if (await actSi('scroll', {}, '#modal')) await foto('pergamino-lanzar');
      await cerrar();
    }
    await act('inv');
    await act('item-new', {}, '#modal');
    await foto('objeto-nuevo');
    await cerrar();
    await act('item-new', { from: 'arma' });
    await foto('arma-nueva');
    await cerrar();
    const w = await page.evaluate(() => (C().equipment.find(e => e.cat === 'arma') || {}).id);
    if (w) {
      await act('item-open', { id: w });
      await foto('arma-editar');
      await cerrar();
    }
    await act('money');
    await foto('dinero');
    await b.escribir(page, '#pay-amt', '3');
    await act('pay');
    await foto('dinero-pagado');
  });
  await parte('druida: mapas', async () => {
    await usar('Musgo');
    await act('inv');
    await act('belt', { k: 'map' }, '#modal');
    await page.waitForTimeout(300);
    await foto('mapa-visor', { entera: false });
    if (await actSi('map-zoom', { d: '1' })) await foto('mapa-visor-zoom', { entera: false });
    await actSi('map-close');
    await cerrar();
    const sin = await page.evaluate(() => (C().equipment.find(e => e.cat === 'mapa' && !e.img) || {}).id);
    if (sin) {
      await act('inv');
      await act('item-open', { id: sin }, '#modal');
      await foto('mapa-sin-imagen');
      if (await actSi('map-zone', {}, '#modal')) await foto('mapa-zona');
    }
  });
  await parte('druida: descansos', async () => {
    await usar('Musgo');
    await act('rest-menu');
    await foto('descanso-menu', { entera: false });
    await act('short');
    await foto('descanso-corto');
    if (await actSi('hd-pip', { i: 0 }, '#modal')) await foto('descanso-corto-dado');
    await cerrar();
    await act('rest-menu');
    await act('long');
    await foto('descanso-largo');
    if (await actSi('long-done', {}, '#modal')) await foto('aviso-descanso-largo', { entera: false });
  });
  await parte('druida: combate', async () => {
    await usar('Musgo');
    await act('tab', { t: 'combat' });
    await foto('combate-fuera');
    await act('cb-start');
    await foto('aviso-iniciativa', { entera: false });
    await cerrar();
    await arriba();
    await foto('combate-en-curso');
    await act('t-gen', { k: 'a_dodge' });
    await foto('aviso-accion-comun', { entera: false });
    await cerrar();
    await act('t-reset').catch(() => {});
    await page.locator('[data-act="t-atk"]:not([disabled])').first().click();
    await foto('aviso-ataque', { entera: false });
    await cerrar();
    if (await actSi('belt', {})) {
      await foto('cinturon');
      await cerrar();
    }
    if (await actSi('t-mag')) {
      await foto('combate-magia');
      await cerrar();
    }
    await act('t-end');
    await foto('aviso-fin-turno', { entera: false });
    await cerrar();
    await act('cb-end');
    await foto('terminar-combate');
    await actSi('cb-end-ok', {}, '#modal');
  });
  await parte('druida: criaturas y formas', async () => {
    await usar('Musgo');
    await act('tab', { t: 'crea' });
    await foto('criaturas');
    await act('crea-new');
    await foto('criatura-nueva-tipo');
    const k = await page.locator('#modal [data-act="crea-kind"]').first();
    if (await k.count()) {
      await k.click();
      await foto('criatura-nueva-ficha');
    }
    await cerrar();
    const ids = await page.$$eval('[data-act="crea-edit"]', l => l.map(e => e.dataset.id));
    await act('crea-edit', { id: ids[0] });
    await foto('criatura-editar');
    await cerrar();
    const fam = await page.evaluate(() => {
      const x = (C().companions || []).find(x => x.kind === 'familiar');
      return x && x.id;
    });
    await act('crea-share', { id: fam || ids[0] });
    await foto('criatura-qr-master');
    await cerrar();
    const sum = await page.locator('[data-act="crea-hp"][data-m="dmg"]').first();
    if (await sum.count()) {
      await sum.click();
      await foto('criatura-dano');
      await cerrar();
    }
    await act('crea-transform', { id: ids[0] });
    await foto('forma-transformarse');
    await page
      .locator('#modal [data-act="form-go"]')
      .first()
      .click()
      .catch(() => {});
    await foto('forma-aviso', { entera: false });
    await cerrar();
    await act('tab', { t: 'play' });
    await arriba();
    await foto('partida-en-forma');
    await act('tab', { t: 'crea' });
    await actSi('crea-revert');
    await foto('criaturas-volver');
  });
  await parte('druida: diario', async () => {
    await usar('Musgo');
    await act('diary');
    await foto('diario');
    await act('d-session');
    await foto('diario-sesion');
    await cerrar();
    await act('diary');
    await act('d-new', { type: 'note' });
    await foto('diario-entrada-nueva');
  });
  await parte('druida: personaje, editar y datos', async () => {
    await usar('Musgo');
    await act('tab', { t: 'pj' });
    await foto('personaje');
    await act('settings');
    await act('open-edit');
    await arriba();
    await foto('editar-ficha');
    await act('settings');
    await act('open-data');
    await arriba();
    await foto('datos-copia');
    await act('tab', { t: 'play' });
    await act('gloss', { k: 'ca' });
    await foto('glosario-ca');
    await cerrar();
    await page.locator('[data-act="gloss"]').filter({ hasText: 'Ventaja y desventaja' }).first().click();
    await foto('glosario-ventaja');
    await cerrar();
    await act('settings');
    await act('open-credits');
    await foto('creditos');
  });

  /* ----- 6. Zyo (brujo), mago y monje: lo suyo ----- */
  await parte('zyo', async () => {
    await usar('Zyo');
    if (await actSi('iv-open')) {
      await foto('invocaciones');
      await cerrar();
    }
    const i = await page.evaluate(() => C().spells.findIndex(s => s.ref === 'eldritch-blast'));
    if (i >= 0) {
      await act('cast', { i });
      await foto('aviso-truco', { entera: false });
    }
    await cerrar();
    await act('tab', { t: 'combat' });
    await act('cb-start');
    await cerrar();
    await arriba();
    await foto('combate-zyo');
    await act('vida');
    await b.escribir(page, '#hpAmt', '30');
    await act('hp', { m: 'dmg' });
    await foto('aviso-cae-a-0');
    await cerrar();
    await arriba();
    await foto('a-0-pg', { entera: false });
    await act('vida');
    await foto('vida-a-0-pg');
    await cerrar();
    await actSi('cb-end');
    await actSi('cb-end-ok', {}, '#modal');
    await cerrar();
    await page.evaluate(() => {
      const c = C();
      c.hp.current = c.hp.max;
      c.deathSaves = { success: 0, fail: 0 };
      c.conditions = [];
      c.combat = null;
      save();
      render();
    });
  });
  await parte('mago', async () => {
    await usar('Elarion');
    await act('book-open');
    await foto('libro-del-mago');
    await cerrar();
    await act('prep-open');
    await foto('preparar-mago');
    await cerrar();
    if (await actSi('arcane')) {
      await foto('recuperacion-arcana');
      await cerrar();
    }
    const i = await page.evaluate(() => C().spells.findIndex(s => s.ref === 'mage-armor'));
    if (i >= 0) {
      await act('cast', { i });
      await foto('sobre-quien');
    }
  });
  await parte('monje', async () => {
    await usar('Bruno');
    await act('tab', { t: 'combat' });
    await act('cb-start');
    await cerrar();
    await arriba();
    await foto('combate-monje');
    await act('t-unarmed');
    await foto('aviso-golpe-desarmado', { entera: false });
    await cerrar();
    await act('cb-end');
    await actSi('cb-end-ok', {}, '#modal');
  });

  /* ----- 7. Compartir con el máster ----- */
  const codigos = [];
  let codigoCr = '';
  await parte('compartir', async () => {
    for (const nm of ['Zyo', 'Vhaeryn', 'Bruno', 'Elarion', 'Musgo']) {
      await usar(nm);
      await ajustesMaster();
      if (nm === 'Zyo') await foto('ajustes-master-abierto');
      await act('share-open');
      if (nm === 'Zyo') await foto('compartir-qr');
      await act('share-copy');
      if (nm === 'Zyo') await foto('aviso-copiado', { entera: false });
      codigos.push(await page.evaluate(() => navigator.clipboard.readText()));
      await cerrar();
    }
    /* La araña familiar del druida, por #cr */
    await usar('Musgo');
    const cr = await page.evaluate(() => ((C().companions || []).find(x => x.kind === 'familiar') || {}).id);
    if (cr) {
      await act('tab', { t: 'crea' });
      await act('crea-share', { id: cr });
      await act('cr-copy');
      codigoCr = await page.evaluate(() => navigator.clipboard.readText());
      await cerrar();
    }
  });

  /* ----- 8. Modo máster ----- */
  await parte('máster: campañas y jugadores', async () => {
    await ajustesMaster();
    await act('master-on');
    await arriba();
    await foto('master-inicio');
    await act('camp-open');
    await foto('master-campanas');
    await b.escribir(page, '#camp-n', 'La cripta');
    await act('camp-add');
    await foto('master-campana-nueva');
    await cerrar();
    await act('m-add');
    await foto('master-anadir-jugador');
    await act('m-scan', {}, '#modal');
    await foto('master-escanear');
    await cerrar();
    for (const code of codigos.concat(codigoCr ? [codigoCr] : [])) {
      await act('m-add');
      await b.escribir(page, '#m-code', code);
      await act('m-paste');
      await cerrar();
    }
    await arriba();
    await foto('master-jugadores');
    const pid = await page.evaluate(() => MST.players[0] && MST.players[0].id);
    if (pid && (await actSi('m-tab', { t: pid }))) {
      await arriba();
      await foto('master-ficha-jugador');
    }
    await act('settings');
    await foto('master-ajustes');
  });
  await parte('máster: combate', async () => {
    await act('m-tab', { t: 'combat' });
    await arriba();
    await foto('master-combate-vacio');
    await act('m-pjs');
    await act('m-foe');
    await foto('master-anadir-npc');
    await b.escribir(page, '#mf-q', 'goblin');
    await foto('master-bestiario-buscar');
    const gid = await page.$eval('#modal [data-act="m-foe-pick"]', e => e.dataset.id);
    await act('m-foe-pick', { id: gid });
    await foto('master-npc-elegido');
    await actSi('m-foe-see', { id: gid });
    await foto('master-ficha-monstruo');
    await actSi('m-foe-back');
    await act('m-foe-pick', { id: gid }).catch(() => {});
    await poner('#mf-n', '3');
    await poner('#mf-init', '12');
    await act('m-foe-add');
    await cerrar();
    await act('m-foe');
    await b.escribir(page, '#mf-q', 'ogro');
    const oid = await page.$eval('#modal [data-act="m-foe-pick"]', e => e.dataset.id);
    await act('m-foe-pick', { id: oid });
    await poner('#mf-init', '8');
    await act('m-foe-add');
    await cerrar();
    /* Iniciativa de los jugadores */
    let v = 18;
    for (const sel of await page.$$eval('input[data-mf="init"]', l =>
      l.filter(e => !e.value).map(e => `input[data-mf="init"][data-id="${e.dataset.id}"]`)
    ))
      await poner(sel, v--);
    await arriba();
    await foto('master-combate-preparado');
    await act('m-start');
    if (await page.locator('#modal [data-act="m-start-ok"]').count()) {
      await foto('master-empezar-aviso');
      await act('m-start-ok');
    }
    await arriba();
    await foto('master-combate-en-curso');
    for (let k = 0; k < 4; k++) await act('m-next');
    await foto('master-siguiente-turno', { entera: false });
    const g1 = await page.evaluate(() => MST.fight.list.find(f => f.kind === 'npc').id);
    await act('m-hp', { id: g1 });
    await foto('master-menos-mas');
    await b.escribir(page, '#mhp-n', '4');
    await act('m-hp-ok', { id: g1, m: 'dmg' });
    await foto('master-aviso-dano', { entera: false });
    await cerrar();
    await act('m-cond', { id: g1 });
    await foto('master-estados-notas');
    await page
      .locator('#modal [data-mc]')
      .first()
      .check({ force: true })
      .catch(() => {});
    await actSi('m-cond-ok', { id: g1 });
    await act('m-area');
    await foto('master-dano-a-varios');
    for (const fid of await page.evaluate(() => MST.fight.list.filter(f => f.kind === 'npc').map(f => f.id)))
      await actSi('m-area-tog', { id: fid });
    await poner('#ma-dmg', '30').catch(() => {});
    await foto('master-dano-a-varios-marcado');
    await actSi('m-area-ok');
    await foto('master-npc-caido');
    await page
      .locator('#modal [data-act="m-st"]')
      .first()
      .click()
      .catch(() => {});
    await cerrar();
    await arriba();
    await foto('master-combate-con-caidos');
    if (await actSi('m-mon', { id: gid })) {
      await foto('master-ver-ficha');
      await cerrar();
    }
    await act('m-end');
    await foto('master-terminar-combate-px');
    await act('m-end-ok');
  });
  let enlaceTienda = '';
  await parte('máster: tiendas', async () => {
    await act('m-tab', { t: 'shops' });
    await arriba();
    await foto('master-tiendas-vacio');
    await act('msh-new');
    await foto('master-tienda-nueva');
    await b.escribir(page, '#she-n', 'El Poni Pisador');
    await b.escribir(page, '#she-g', '200');
    for (const p of ['p:healing', 'w:dagger', 'g:healerkit', 'm:arrow'])
      await page
        .locator(`input[data-she-pick="${p}"]`)
        .check({ force: true })
        .catch(() => {});
    await act('msh-add-many');
    await foto('master-tienda-con-objetos');
    await act('msh-save');
    await arriba();
    await foto('master-tiendas');
    const shid = await page.evaluate(() => MST.shops[0].id);
    await act('msh-qr', { id: shid });
    await foto('master-tienda-qr');
    enlaceTienda = await page.evaluate(id => shopLink(MST.shops.find(s => s.id === id)), shid);
    await cerrar();
  });
  let recibo = '';
  await parte('jugador: tienda y recibo', async () => {
    await act('settings');
    await act('master-off');
    await usar('Vhaeryn');
    await ajustesMaster();
    await act('p-scan');
    await foto('recibir-del-master');
    await page.evaluate(() => document.querySelectorAll('#modal details').forEach(d => (d.open = true)));
    await b.escribir(page, '#scan-code', enlaceTienda);
    await act('scan-paste');
    if (await actSi('sh-enter-ok')) await foto('tienda-entrar');
    await cerrar();
    await act('tab', { t: 'shop' });
    await arriba();
    await foto('tienda');
    /* La primera (la poción) no le llega: sale el aviso; después compra la daga */
    await page.locator('[data-act="sh-buy"]:not([disabled])').first().click();
    if (await page.locator('#modal:not([hidden])').count())
      await foto('tienda-sin-dinero', { entera: false });
    await cerrar();
    await page.locator('[data-act="sh-buy"]:not([disabled])').nth(1).click();
    await foto('tienda-aviso-compra', { entera: false });
    await cerrar();
    const h = await page.$eval('[data-act="sh-haggle"]:not([disabled])', e => e.dataset.id);
    await act('sh-haggle', { id: h });
    await foto('tienda-regatear');
    await cerrar();
    const s = await page.$eval('[data-act="sh-sell"]:not([disabled])', e => e.dataset.i);
    await act('sh-sell', { i: s });
    await foto('tienda-vender');
    await cerrar();
    await act('sh-rcpt');
    await foto('tienda-recibo-qr');
    await act('sh-copy');
    recibo = await page.evaluate(() => navigator.clipboard.readText());
    await cerrar();
    await arriba();
    await foto('tienda-tras-compra');
  });
  await parte('máster: recibo', async () => {
    await ajustesMaster();
    await act('master-on');
    await act('m-add');
    await act('m-scan', {}, '#modal');
    await page.evaluate(() => document.querySelectorAll('#modal details').forEach(d => (d.open = true)));
    await b.escribir(page, '#scan-code', recibo);
    await act('scan-paste');
    await foto('master-aviso-recibo', { entera: false });
    await cerrar();
    await act('m-tab', { t: 'shops' });
    await arriba();
    await foto('master-tiendas-tras-recibo');
    await act('settings');
    await act('master-off');
  });

  /* ----- 9. Tutorial ----- */
  await parte('tutorial', async () => {
    await usar('Zyo');
    await act('settings');
    await act('tour-replay');
    for (let k = 0; k < 30; k++) {
      await page.waitForTimeout(500);
      if (!(await page.locator('#tour').count())) break;
      await foto(`tutorial-${String(k + 1).padStart(2, '0')}`, { entera: false });
      await page.locator('#tour [data-act="tour-next"]').click();
    }
    /* Las pistas de las otras pestañas */
    for (const t of ['combat', 'crea']) {
      await act('tab', { t });
      await page.waitForTimeout(600);
      if (await page.locator('#tour').count()) await foto(`pista-${t}`, { entera: false });
      await page.evaluate(() => typeof tourEnd === 'function' && tourEnd());
    }
  });

  for (const e of ctx.errores.splice(0))
    apunta(id, 'final', 'Error de consola', e.split('\n')[0].slice(0, 200));
  await ctx.browser.close();
  console.log(`  ${hechas.length} capturas (${n} pantallas)`);
  return hechas.length;
}

(async () => {
  let total = 0;
  for (const m of elegidos) total += await modo(m);
  /* Informe */
  console.log('\n===== Repaso con capturas =====');
  console.log(`Capturas: ${total} en ${DIR}`);
  /* Los botones bajos se agrupan por su tipo (etiqueta y clases) y su alto, con unos ejemplos */
  const grupos = new Map();
  for (const p of PROB.values()) {
    let k = p.tipo + '|' + p.detalle,
      d = p.detalle,
      ej = '';
    if (p.tipo === 'Contraste justo (3–4,5:1)') {
      const i = p.detalle.indexOf(' · ');
      d = p.detalle.slice(0, i);
      k = p.tipo + '|' + d;
      ej = p.detalle.slice(i + 3);
    }
    if (p.tipo === 'Botón bajo (<32 px)') {
      const m = p.detalle.match(/^«(.*?)» en (.*): (\d+)×(\d+) px · (.*)$/);
      if (m) {
        d = `${m[5]} de ${m[4]} px de alto`;
        k = p.tipo + '|' + d;
        ej = `«${m[1].slice(0, 25)}» (${m[2].slice(0, 22)})`;
      }
    }
    if (!grupos.has(k))
      grupos.set(k, { tipo: p.tipo, detalle: d, ej: new Set(), modos: new Set(), capturas: new Set() });
    const g = grupos.get(k);
    if (ej) g.ej.add(ej);
    p.modos.forEach(x => g.modos.add(x));
    p.capturas.forEach(x => g.capturas.add(x));
  }
  const tipos = [...new Set([...grupos.values()].map(p => p.tipo))];
  for (const t of tipos) {
    const l = [...grupos.values()].filter(p => p.tipo === t);
    console.log(`\n${t} (${l.length}):`);
    for (const p of l)
      console.log(
        `  · ${p.detalle}${p.ej.size ? `: ${[...p.ej].slice(0, 5).join(', ')}${p.ej.size > 5 ? ` y ${p.ej.size - 5} más` : ''}` : ''}  [${[...p.modos].join(', ')}] → ${[...p.capturas].slice(0, 4).join(', ')}${p.capturas.size > 4 ? ` y ${p.capturas.size - 4} más` : ''}`
      );
  }
  if (FALLOS_GUION.length)
    console.log(
      `\nPartes que el guion no pudo hacer (${FALLOS_GUION.length}):\n` +
        FALLOS_GUION.map(t => '  ✗ ' + t).join('\n')
    );
  if (!PROB.size && !FALLOS_GUION.length) console.log('\nNo se ha detectado nada.');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
