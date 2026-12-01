/* Eventos globales (clic, entrada, cambios, teclado) y arranque de la app. */
'use strict';

document.addEventListener('click', e => {
  if (e.target.id === 'modal') {
    if (W) return;
    if (D) {
      dLeave();
      D = null;
      closeModal();
      return;
    }
    const wasPicker = !!P;
    closeModal();
    if (wasPicker) {
      save();
      render();
    }
    return;
  }
  const el = e.target.closest('[data-act]');
  if (restOpen && !e.target.closest('.menuwrap')) {
    restOpen = false;
    renderTop();
  }
  if (!el || el.disabled) return;
  const f = A[el.dataset.act];
  if (!f) return;
  e.preventDefault();
  if (el.dataset.act === 'undo') {
    f(el);
    return;
  }
  const before = JSON.stringify(S.chars),
    act = S.active,
    /* Combate del máster: copia para su «Deshacer» */
    mBefore = MST.on && el.dataset.act !== 'm-undo' ? JSON.stringify(MST.fight) : null;
  f(el);
  if (mBefore !== null && JSON.stringify(MST.fight) !== mBefore) {
    MUNDO.push(mBefore);
    if (MUNDO.length > 40) MUNDO.shift();
    if (MST.tab === 'combat') render();
  }
  if (C() && turnStart(C())) {
    save();
    render();
  }
  if (undoCut) {
    undoCut = false;
    undoCuts++;
    UNDO.length = 0;
  } else if (JSON.stringify(S.chars) !== before) {
    UNDO.push({ chars: before, active: act });
    if (UNDO.length > 40) UNDO.shift();
    if (C()) renderTop();
  }
});
/* Modificador de CON antes de editarla en «Editar ficha», para ofrecer el ajuste de PG */
let conEdit = null;
/* Último campo del combate del máster que se ha escrito (para no guardar una copia de «Deshacer» por tecla) */
let mfLast = { k: '', t: 0 };
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'she-f' && SHE) {
    shPickFilter(el.value);
    return;
  }
  if (el.id === 'mf-q' && MFOE) {
    mfoeSearch(el.value);
    return;
  }
  if (D && (el.id === 'd-text' || el.id === 'd-title')) {
    const n = dGet(D.note);
    if (n) {
      if (el.id === 'd-text') n.text = el.value;
      else n.name = el.value;
      n.updated = Date.now();
      if (UNDO.length) {
        UNDO.length = 0;
        renderTop();
      }
      save();
    }
    return;
  }
  if (D && el.id === 'd-pq') {
    D.pq = el.value;
    const pos = el.selectionStart;
    renderDiary();
    const q = $('#d-pq');
    if (q) {
      q.focus();
      q.setSelectionRange(pos, pos);
    }
    return;
  }
  if (D && el.id === 'd-q') {
    D.q = el.value;
    const pos = el.selectionStart;
    renderDiary();
    const q = $('#d-q');
    if (q) {
      q.focus();
      q.setSelectionRange(pos, pos);
    }
    return;
  }
  if (NI && el.id === 'ni-name' && NI.cat === 'mapa') {
    const t = $('#ni-mapname');
    if (t) t.textContent = mapName(mapZone({ name: el.value }) || 'zona');
    return;
  }
  if (NI && el.id === 'ni-spl') {
    NI.spl = el.value;
    const nm = $('#ni-name');
    if (nm && (!nm.value || nm.value === NI.auto)) {
      niAutoName();
      nm.value = NI.name;
    }
    return;
  }
  if (el.id === 'sp-q') {
    P.q = el.value;
    refreshPicker();
    return;
  }
  if (el.id === 'fs-opt' && ftState()) {
    ftState().opt = el.value;
    if (W) refreshWizFoot();
    else {
      const b = $('[data-act="ft-add"]');
      if (b) b.disabled = !!ftMissing(FTS, ftCtx(C()));
    }
    return;
  }
  if (W) {
    if (el.id === 'wz-name') W.name = el.value;
    else if (el.id === 'wz-species') W.species = el.value;
    else if (el.id === 'wz-background') W.background = el.value;
    else if (el.id === 'wz-cbtool') wizCbg().tool = el.value;
    else if (el.id === 'wz-cbfn') wizCbg().fn = el.value;
    else if (el.id === 'wz-cbft') wizCbg().ft = el.value;
    else if (el.dataset.wab) {
      const k = el.dataset.wab;
      W.base[k] = clamp(parseInt(el.value) || 0, 1, 20);
      recomputeAb();
      const b = bgBonus(),
        lab = el.previousElementSibling;
      if (lab) lab.textContent = `${AB[k][2]}${b[k] ? ` +${b[k]}` : ''} → ${W.ab[k]} (${sgn(mod(W.ab[k]))})`;
    } else if (el.id === 'wz-hproll') {
      W.hpRoll = el.value;
      W.hpMode = 'roll';
      const r = document.querySelector('input[name="wz-hp"][value="roll"]');
      if (r) r.checked = true;
    } else if (el.id === 'wz-feat') W.asi.feat = el.value;
    else if (el.id === 'wz-feattext') W.asi.featText = el.value;
    refreshWizFoot();
    if (el.id === 'wz-hproll') {
      const ps = [...document.querySelectorAll('#wz-body > p')];
      const last = ps[ps.length - 1];
      if (last)
        last.innerHTML = `Ganas <b>${hpGain()} PG</b>: tus PG máximos pasan de ${C().hp.max} a <b>${C().hp.max + hpGain()}</b>.`;
    }
    return;
  }
  if (el.dataset && el.dataset.actInput === 'res-set') {
    const u = C().features[+el.dataset.i].uses;
    const v = parseInt(el.value);
    if (!isNaN(v)) {
      u.used = clamp(u.max - v, 0, u.max);
      save();
    }
    return;
  }
  if (!el.dataset || !el.dataset.path) return;
  const c = C();
  UNDO.length = 0;
  let v = el.dataset.bool ? el.checked : el.dataset.num ? (el.value === '' ? 0 : Number(el.value)) : el.value;
  const ks = el.dataset.path.split('.');
  let t = c;
  for (let i = 0; i < ks.length - 1; i++) t = t[ks[i]];
  if (el.dataset.path === 'abilities.con' && (!conEdit || conEdit.id !== c.id))
    conEdit = { id: c.id, from: mod(c.abilities.con) };
  t[ks[ks.length - 1]] = v;
  if (el.dataset.path === 'level') c.level = clamp(+v || 1, 1, 20);
  if (/^(slots|pact|hitDice|spells\.\d+\.level)/.test(el.dataset.path)) sane(c);
  /* Topes que no dependen de otro campo: se aplican ya mientras se escribe (n.º 89) */
  const CAP = [
    [/^abilities\./, 30],
    [/^hp\.(max|temp)$/, 9999],
    [/^equipment\.\d+\.qty$/, 99999],
    [/^coins\./, 9999999],
    [/^features\.\d+\.uses\.max$/, 999],
  ].find(([re]) => re.test(el.dataset.path));
  if (CAP && typeof t[ks[ks.length - 1]] === 'number' && t[ks[ks.length - 1]] > CAP[1]) {
    t[ks[ks.length - 1]] = CAP[1];
    el.value = CAP[1];
  }
  /* Un objeto que pasa a ser arma no queda equipado solo al recargar (n.º 91) */
  if (/^equipment\.\d+\.cat$/.test(el.dataset.path) && t.equipped === undefined) t.equipped = false;
  if (el.dataset.path === 'classKey') {
    c.class = v ? CL[v].n : c.class;
    c.subclassKey = '';
    c.subclass = '';
  }
  if (el.dataset.path === 'subclassKey') {
    const s = subOf(c);
    c.subclass = s ? s.n : '';
  }
  if (el.dataset.path === 'speciesKey') {
    c.lineageKey = '';
    c.species = v ? SPEC[v].n : c.species;
  }
  if (el.dataset.path === 'lineageKey') {
    const l = linOf(c.speciesKey, v);
    c.species = SPEC[c.speciesKey].n + (l ? ` (${l.n})` : '');
  }
  if (el.dataset.path === 'backgroundKey') {
    c.background = v ? BG[v].n : c.background;
  }
  if (el.dataset.path.startsWith('coins.')) {
    const tt = document.querySelector('.total');
    if (tt)
      tt.textContent = `Total: ${(totalCp(c) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} PO en monedas`;
  }
  save();
  renderTop();
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'ma-ab' && MAREA) {
    mareaCollect();
    openFightArea();
    return;
  }
  /* Al salir de un campo numérico de «Editar ficha», se corrige si es imposible (n.º 89) */
  if (el.dataset && el.dataset.path && el.dataset.num && C()) {
    const c = C(),
      before = el.value;
    sane(c);
    let v = c;
    for (const k of el.dataset.path.split('.')) v = v == null ? v : v[k];
    if (typeof v === 'number' && String(v) !== before) {
      el.value = v;
      save();
      renderTop();
    }
  }
  if (el.dataset && el.dataset.path === 'abilities.con' && conEdit) {
    const c = C(),
      d = c && c.id === conEdit.id ? mod(c.abilities.con) - conEdit.from : 0;
    if (d)
      toast(
        `<div class="t-label">Has cambiado la Constitución</div><div class="t-parts">Tu modificador pasa de ${sgn(conEdit.from)} a ${sgn(mod(c.abilities.con))}. Según las reglas, tus PG máximos cambian 1 por nivel: <b>${sgn(d * c.level)} PG</b> (de ${c.hp.max} a ${Math.max(1, c.hp.max + d * c.level)}).</div><div class="t-actions"><button class="b sm pri" data-act="con-hp" data-from="${conEdit.from}">Ajustar los PG</button><button class="b sm" data-act="close-toast">Ya los pongo yo</button></div>`,
        true
      );
    conEdit = null;
    return;
  }
  if (el.id === 'cs-wpn') {
    $('#cs-wpn-f').hidden = !el.checked;
    return;
  }
  if (el.id === 'cs-wdie') {
    $('#cs-wdx-w').hidden = el.value === 'hd';
    return;
  }
  if (el.id === 'cs-file' && el.files && el.files[0]) {
    const r = new FileReader();
    r.onload = () => csImport(r.result);
    r.readAsText(el.files[0]);
    el.value = '';
    return;
  }
  if (el.id === 'qr-file' && el.files && el.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      const h = qrFileRead(r.result);
      if (!h) {
        toast(
          '<div class="t-parts">Ese archivo no es de Fichas 5e (características, tienda o recibo).</div>'
        );
        return;
      }
      closeModal();
      qrRun(h);
    };
    r.readAsText(el.files[0]);
    el.value = '';
    return;
  }
  if (el.id === 'imp-file' && el.files && el.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      $('#imp-text').value = r.result;
      $('#imp-msg').textContent = 'Archivo cargado. Pulsa «Importar».';
    };
    r.readAsText(el.files[0]);
    return;
  }
  if (el.id === 'story-img' && el.files && el.files[0]) {
    loadPortrait(el.files[0]);
    el.value = '';
    return;
  }
  if (el.id === 'ni-img' && NI && el.files && el.files[0]) {
    niCollect();
    imgToData(el.files[0], MAP_MAX, d => {
      if (!NI) return;
      NI.img = d;
      itemModal();
    });
    return;
  }
  if (el.id === 'map-file' && el.files && el.files[0]) {
    mapSetImg(el.dataset.id, el.files[0]);
    el.value = '';
    return;
  }
  if (NI && el.dataset && el.dataset.ni) {
    niCollect();
    if (el.id === 'ni-cat' && NI.cat === 'pocion' && !NI.pot) NI.pot = 'healing';
    if (el.id === 'ni-ak' && NI.ak) NI.qty = AMMO[NI.ak][1];
    if (el.id === 'ni-gr') {
      NI.var = '';
      const G = NI.gr && NI.gr.startsWith('g:') && GEAR[NI.gr.slice(2)];
      NI.qty = G && G.qty ? G.qty : 1;
    }
    if (el.id === 'ni-mip' && NI.mi) {
      const P = MAGIC[NI.mip];
      NI.mi = {
        att: P.att || 0,
        ac: P.ac || 0,
        sv: P.sv || 0,
        ch: P.ch || 0,
        rec: P.rec || '',
        d: P.d || '',
        noarm: P.noarm || 0,
      };
      if (NI.mip !== 'other' && (!NI.name || NI.name === NI.auto)) {
        NI.name = P.n;
        NI.auto = P.n;
      }
      itemModal();
      return;
    }
    if (el.id === 'ni-cat') {
      NI.gr = '';
      if (NI.cat === 'paquete' && !NI.pack) NI.pack = 'explorer';
    }
    niAutoName();
    itemModal();
    return;
  }
  if (CX && el.dataset && el.dataset.rr) {
    const dn = k =>
      SUMMONS[k] ? SUMMONS[k].n.replace(/^Invocar /, '').replace(/^./, m => m.toUpperCase()) : '';
    const oldS = CX.s,
      oldN = $('#cx-name') ? $('#cx-name').value : '';
    creaCollect();
    if (CX.kind === 'summon' && CX.s !== oldS && (!oldN || oldN === dn(oldS))) {
      CX.name = dn(CX.s);
      CX.v = Object.keys(SUMMONS[CX.s].vars)[0];
      CX.L = SUMMONS[CX.s].L;
    }
    if (el.id === 'cx-cat' && CX.cat) {
      const b = BEASTS.find(z => z.id === CX.cat);
      if (b) applyBeast(CX, b);
    }
    creaModal();
    return;
  }
  if (el.id === 'sp-cls') {
    P.cls = el.value;
    refreshPicker();
    return;
  }
  if (el.id === 'sp-lvl') {
    P.lvl = el.value;
    refreshPicker();
    return;
  }
  if (el.dataset && el.dataset.actInput === 'res-set') {
    render();
    return;
  }
  if (el.id === 'she-k' && SHE) {
    $('#she-sp-w').hidden = el.value !== 's:';
    $('#she-x').hidden = el.value !== 'x';
    return;
  }
  if (el.dataset && el.dataset.shePick && SHE) {
    const set = new Set(SHE.pick || []);
    if (el.checked) set.add(el.dataset.shePick);
    else set.delete(el.dataset.shePick);
    SHE.pick = [...set];
    shPickCount();
    return;
  }
  if (el.dataset && el.dataset.she && SHE) {
    const it = SHE.items[+el.dataset.i],
      v = el.value.trim();
    if (!it) return;
    if (el.dataset.she === 'p' || el.dataset.she === 'pc') {
      const i = +el.dataset.i,
        cp = readCp('she-p' + i, 'she-p' + i + '-c');
      it.pc = $('#she-p' + i + '-c').value;
      it.p = cp >= 0 ? cp : 0;
    }
    if (el.dataset.she === 'q') it.q = v === '' ? -1 : Math.max(0, parseInt(v) || 0);
    if (el.dataset.she === 'u') it.u = Math.max(1, parseInt(v) || 1);
    return;
  }
  if (el.dataset && el.dataset.mf && MST.on) {
    const f = MST.fight.list.find(x => x.id === el.dataset.id);
    if (f) {
      /* Una copia para «Deshacer» por campo y por rato (no una por tecla) */
      const key = el.dataset.id + el.dataset.mf;
      if (mfLast.k !== key || Date.now() - mfLast.t > 4000) {
        MUNDO.push(JSON.stringify(MST.fight));
        if (MUNDO.length > 40) MUNDO.shift();
      }
      mfLast = { k: key, t: Date.now() };
      const v = el.value.trim(),
        was = fDown(f),
        wasHp = f.hp;
      f[el.dataset.mf] = v === '' ? '' : +v;
      /* Los PG de un NPC no bajan de 0 */
      if (el.dataset.mf === 'hp' && v !== '' && +v < 0) {
        f.hp = 0;
        el.value = '0';
      }
      /* Si un NPC cae a 0 PG, se pregunta si está muerto o incapacitado; si se levanta, deja de estarlo */
      const now = fDown(f);
      if (f.hp === '' || +f.hp > 0) delete f.st;
      masterSave();
      render();
      if ((now && !was) || (f.kind !== 'pj' && f.hp !== '' && +f.hp <= 0 && wasHp !== '' && +wasHp > 0))
        openFoeDown(f);
    }
    return;
  }
  if (el.dataset && el.dataset.fs && ftState()) {
    ftSet(el);
    return;
  }
  if (el.dataset && el.dataset.ivPick !== undefined && ivState()) {
    ivState().list[+el.dataset.ivPick].pick = el.value;
    ivRefresh();
    return;
  }
  if (W) {
    if (el.id === 'wz-class') {
      W.classKey = el.value;
      W.subKey = '';
      W.origSub = '';
      renderWizard();
      return;
    }
    if (el.name === 'wz-cls') {
      W.classKey = el.value;
      W.skills = [];
      W.spells = [];
      P = null;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-spec') {
      W.speciesKey = el.value;
      W.lineageKey = '';
      W.skills = [];
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-lin') {
      W.lineageKey = el.value;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (/^wz-cb(ab|sk)-\d$/.test(el.id) || el.id === 'wz-cbfeat') {
      const cb = wizCbg(),
        n = +el.id.slice(-1);
      if (el.id === 'wz-cbfeat') cb.feat = el.value;
      else if (el.id.startsWith('wz-cbab')) {
        cb.ab[n] = el.value;
        W.bg2 = '';
        W.bg1 = '';
      } else cb.skills[n] = el.value;
      W.skills = W.skills.filter(k => !bgSkills().includes(k));
      recomputeAb();
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.id === 'wz-bg') {
      W.bgKey = el.value;
      W.bg2 = '';
      W.bg1 = '';
      W.skills = W.skills.filter(k => !bgSkills().includes(k));
      recomputeAb();
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-bgmode') {
      W.bgMode = el.value;
      recomputeAb();
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.id === 'wz-bg2') {
      W.bg2 = el.value;
      if (W.bg1 === W.bg2) W.bg1 = '';
      recomputeAb();
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.id === 'wz-bg1') {
      W.bg1 = el.value;
      recomputeAb();
      refreshWizFoot();
      return;
    }
    if (el.name === 'wz-order') {
      W.order = el.value;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-size') {
      W.size = el.value;
      return;
    }
    if (el.id === 'wz-ofab') {
      W.ofsAb = el.value;
      return;
    }
    if (el.id === 'wz-hfeat') {
      W.humanFeat = el.value;
      refreshWizFoot();
      return;
    }
    if (el.name === 'wz-bgkit') {
      W.bgKit = +el.value;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-kit') {
      W.kit = +el.value;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-hp') {
      W.hpMode = el.value;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-sub') {
      W.subKey = el.value;
      P = null;
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.name === 'wz-asi') {
      W.asi.mode = el.value;
      W.asi.a = '';
      W.asi.b = '';
      W._keepScroll = true;
      renderWizard();
      return;
    }
    if (el.id === 'wz-asi-a') {
      W.asi.a = el.value;
      refreshWizFoot();
      return;
    }
    if (el.id === 'wz-asi-b') {
      W.asi.b = el.value;
      refreshWizFoot();
      return;
    }
    if (el.dataset.wab) {
      refreshWizFoot();
      return;
    }
    return;
  }
  if (el.dataset && el.dataset.rr) renderView();
});
document.addEventListener('keydown', e => {
  if (TOUR) {
    if (e.key === 'Escape') tourEnd();
    return;
  }
  if (MAPV) {
    if (e.key === 'Escape') mapClose();
    return;
  }
  if (e.key === 'Escape' && restOpen) {
    restOpen = false;
    renderTop();
  }
  if (e.key === 'Escape' && !$('#modal').hidden) {
    if (P && P.target === 'edit') {
      A['sp-close']();
    } else closeModal();
  }
  if (e.key === 'Enter' && e.target.id === 'hpAmt') A.hp({ dataset: { m: 'dmg' } });
  if (e.key === 'Enter' && e.target.id === 'ni-name') A['item-add']();
  if (e.key === 'Enter' && e.target.id === 'd-name') {
    const b = document.querySelector('.sheet [data-act=d-create],.sheet [data-act=d-rename-ok]');
    if (b) b.click();
  }
});

load();
masterLoad();
tipsInit();
render();
masterHash();
addEventListener('hashchange', masterHash);
/* Si la app está abierta en otra pestaña o ventana (por ejemplo, al abrir un QR con la cámara), se recargan los datos */
addEventListener('storage', e => {
  if (e.key !== KEY && e.key !== MKEY) return;
  load();
  masterLoad();
  if ($('#modal').hidden) render();
});
addEventListener('resize', tourPlace);
addEventListener('scroll', tourPlace, true);
/* Secciones plegables de «Editar ficha»: se recuerda cuáles están abiertas */
document.addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (!d.matches || !d.matches('details.edsec')) return;
    if (d.open) EDOPEN.add(d.dataset.sec);
    else EDOPEN.delete(d.dataset.sec);
  },
  true
);
document.addEventListener(
  'click',
  e => {
    document.querySelectorAll('.xsel-list:not([hidden])').forEach(l => {
      if (!l.parentNode.contains(e.target)) {
        l.hidden = true;
        const b = l.previousElementSibling;
        b && b.setAttribute('aria-expanded', 'false');
      }
    });
  },
  true
);
