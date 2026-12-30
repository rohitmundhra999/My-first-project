// Work orders and part payments for the new hotel.
let S = null, nhTab = 'wo';
const nh_esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nh_rs = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const nh_link = (u, t) => /^https:\/\//.test(u) ? `<a href="${nh_esc(u)}" target="_blank" rel="noopener">${t}</a>` : '';
const nhMsg = t => { const m = document.getElementById('nhMsg'); if (m) m.textContent = t; };
async function nhApi(action, data = {}) {
  nhMsg('Please wait…');
  try { const r = await window.nhApiRaw(action, data); nhMsg(''); if (r.data?.pos) r.data.pos = r.data.pos.filter(p => p.total > 0); return r.data; } catch (e) { nhMsg(e.message); throw e; }
}
let nhBusy = false;
async function nh_act(action, data) {
  if (nhBusy) return;   // a second click must not save twice
  nhBusy = true;
  try { await nhApi(action, data); S = await nhApi('nhLoad'); nhRender(); } finally { nhBusy = false; }
}
function nhRender() {
  const box = document.getElementById('viewNh');
  box.innerHTML = '<p id="nhMsg" class="sub"></p>' + (S ? NH_VIEWS[nhTab === 'wo' ? 'Work orders' : 'Payments']() : '');
}
async function nhShow(tab) {
  if (tab === nhTab && document.getElementById('form')?.innerHTML) return;   // the app re-selects the tab on refresh: keep the open form
  nhTab = tab; nhRender(); nhMsg('Loading…'); S = await nhApi('nhLoad'); nhRender();
}
const nh_close = '<button onclick="document.getElementById(\'form\').innerHTML=\'\'">Close</button>';
const nh_table = (head, rows) => `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => typeof c === 'number' ? `<td class="r">${nh_rs(c)}</td>` : `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
const nh_sum = (a, k) => a.reduce((t, x) => t + x[k], 0);
function nh_card(w) {
  const bills = S.bills.filter(b => b.wo === w.id), paid = nh_paid(w.id);
  const asked = id => nh_all().filter(p => p.bill === id && nh_live(p));
  return `<div class="card"><b>${nh_esc(w.vendor)}</b> · ${nh_esc(w.type)}<br>${nh_esc(w.no)} ${nh_esc(w.date)} ${nh_link(w.file, 'View work order')}<br>${nh_esc(w.desc)}
    <p>${w.po ? `PO ${nh_esc(w.po)} ${nh_link(w.poFile, 'View PO')}` : S.user.raise ? `<button onclick="nh_woForm('${w.id}')">Edit</button> <button onclick="nh_act('nhMakePO',{id:'${w.id}'})">Make PO</button>` : 'PO not made'}</p>
    ${nh_table(['Total', 'Paid', 'Balance'], [[w.value, paid, w.value - paid]])}
    ${nh_taxBox(w)}
    ${S.user.raise ? `<p><button onclick="nh_taxForm('${w.id}')">TDS / cess</button> <button onclick="nh_billForm('${w.id}')">Add bill</button> <button onclick="nh_payForm('', '${w.id}')">Pay</button></p>` : ''}
    <details><summary><b>View details</b></summary>
    ${nh_table(['Billed', 'Advance adjusted', 'Retention'], [[nh_sum(bills, 'amount'), nh_sum(bills, 'advAdj'), nh_sum(bills, 'retention')]])}
    ${nh_schedule(w.stages, w.items, w.value, w.adv, w.ret, nh_n(w.layout.rec), nh_n(w.layout.tds), nh_n(w.layout.cess))}
    ${nh_statement(w)}
    ${nh_layout(w.layout, w.items, w.value)}
    <p>Payment stages</p>${nh_table(['Stage', 'Amount', 'Billed', 'Requested', 'Balance'], w.stages.map(s => [nh_esc(s.name), s.amount, nh_sum(bills.filter(b => b.stage === s.name), 'amount'), nh_used(w.id, s.name), s.amount - nh_used(w.id, s.name)]))}
    <p>Running bills</p>${bills.length ? nh_table(['Bill', 'Stage', 'Amount', 'Net payable', 'Payment'], bills.map(b => {
      const p = asked(b.id), left = b.net - p.reduce((t, x) => t + nh_gross(x), 0);
      return [`${nh_esc(b.no)} ${nh_esc(b.date)} ${nh_link(b.file, 'View')}`, nh_esc(b.stage), b.amount, b.net,
        p.map(x => `${nh_rs(x.amount)} ${nh_esc(x.status)}`).join('<br>') + (left > 0.5 && S.user.raise ? ` <button onclick="nh_payForm('${b.id}')">Request ${nh_rs(left)}</button>` : '')];
    })) : '<p class="sub">No bills yet.</p>'}
    </details></div>`;
}
function nh_billForm(id) {
  const w = S.wos.find(x => x.id === id);
  nh_billFile = null;
  document.getElementById('form').innerHTML = `<div class="card"><b>Running bill · ${nh_esc(w.vendor)} · ${nh_esc(w.no)}</b>
    <label>Upload bill (PDF, Excel, Word or photo)<input type="file" accept="${NH_ACCEPT}" onchange="nh_readBill(this,'${id}')"></label>
    <label>Payment stage<select id="bstage">${w.stages.map(s => `<option>${nh_esc(s.name)}</option>`).join('')}</select></label>
    ${nh_field('bno', 'Bill no.')}${nh_field('bdate', 'Bill date')}${nh_field('bamount', 'Bill amount ₹')}${nh_field('badv', 'Less: advance adjusted ₹')}${nh_field('bret', 'Less: retention ₹')}
    <p><button onclick="nh_saveBill('${id}')">Save bill</button> ${nh_close}</p></div>`;
  document.getElementById('bamount').oninput = () => nh_deduct(w);
  document.getElementById('form').scrollIntoView();
}
let nh_billFile = null;
const nh_val = id => document.getElementById(id).value;
function nh_deduct(w) {
  const a = Number(nh_val('bamount').replace(/[^\d.]/g, '')) || 0;
  const basic = a * nh_basicShare(w.items, w.value), advance = w.value * nh_basicShare(w.items, w.value) * w.adv / 100;
  const done = S.bills.filter(b => b.wo === w.id).reduce((t, b) => t + b.advAdj, 0);
  document.getElementById('badv').value = Math.max(0, Math.round(Math.min(advance - done, basic * (nh_n(w.layout.rec) || w.adv) / 100)));
  document.getElementById('bret').value = Math.round(basic * w.ret / 100);
}
async function nh_read(action, input) {
  const file = await nh_readFile(input.files[0]);
  if (!file) return {};
  if (action === 'nhReadWO') nh_woFile = file; else nh_billFile = file;
  const text = await nh_text(input.files[0]);
  return { file, data: await nhApi(action, text ? { text } : { file }) };
}
async function nh_readBill(input, id) {
  const w = S.wos.find(x => x.id === id);
  const { data: b } = await nh_read('nhReadBill', input);
  if (!b) return;
  [['bno', 'no'], ['bdate', 'date'], ['bamount', 'amount']].forEach(([i, k]) => document.getElementById(i).value = b[k] || '');
  nh_deduct(w);
  if (b.vendor && b.vendor.slice(0, 5).toUpperCase() !== w.vendor.slice(0, 5).toUpperCase()) nhMsg(`Check: this bill is from "${b.vendor}", the work order is for "${w.vendor}".`);
}
function nh_saveBill(wo) {
  nh_act('nhSaveBill', { bill: { wo, stage: nh_val('bstage'), no: nh_val('bno'), date: nh_val('bdate'), amount: nh_val('bamount'), advAdj: nh_val('badv'), retention: nh_val('bret') }, file: nh_billFile });
}
const nh_readFile = f => new Promise(res => { if (!f) return res(null); const r = new FileReader(); r.onload = () => res({ name: f.name, type: f.type || NH_MIME[nh_ext(f.name)] || 'application/octet-stream', data: r.result.split(',')[1] }); r.readAsDataURL(f); });
const nh_ext = n => n.split('.').pop().toLowerCase();
const NH_ACCEPT = 'application/pdf,image/*,.xlsx,.xls,.xlsm,.ods,.csv,.docx,.txt';
const NH_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' };
// Text of Excel / Word / text files, so AI can read them; '' for PDF and photos (sent as they are).
async function nh_text(f) {
  const ext = nh_ext(f.name);
  if (/^(xlsx|xlsm|xls|ods|csv)$/.test(ext)) {
    await loadLibs('xlsx');
    const wb = XLSX.read(await f.arrayBuffer());
    return wb.SheetNames.map(n => XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })).join('\n');
  }
  if (ext === 'docx') { await loadLibs('docx'); return (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value; }
  return ext === 'txt' ? f.text() : '';
}
const nh_live = p => !/REJECT/i.test(p.status);
const nh_all = () => S.pays.concat(S.form);
const nh_gross = p => p.amount + (p.tds || 0) + (p.cess || 0);
const nh_used = (wo, stage) => nh_all().filter(p => p.wo === wo && nh_live(p) && (stage === undefined || p.stage === stage)).reduce((t, p) => t + nh_gross(p), 0);
const nh_paid = wo => nh_all().filter(p => p.wo === wo && /^PAID$/i.test(p.status)).reduce((t, p) => t + nh_gross(p), 0);
const NH_TDS = [['', 'Choose TDS'], ['0', 'No TDS'], ['1', '1% – contractor: individual / HUF'], ['2', '2% – contractor: company / firm'], ['10', '10% – professional fees']];
const NH_CESS = [['', 'Choose labour cess'], ['0', 'No labour cess'], ['1', '1%']];
const nh_select = (id, label, list, v = '') => `<label>${label}<select id="${id}">${list.map(([k, t]) => `<option value="${k}"${k === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const nh_share = w => nh_basicShare(w.items, w.value);
const nh_done = w => nh_all().filter(p => p.wo === w.id && nh_live(p));
// Same working as the server: tax due on bills plus unadjusted advances (before GST), less what is already deducted.
function nh_tax(w, gross = 0, billId = '', gst = 0) {
  const share = nh_share(w), live = nh_done(w);
  const advance = live.filter(p => !p.bill).reduce((t, p) => t + nh_gross(p) - (p.gst || 0), billId ? 0 : gross - gst), bills = S.bills.filter(b => b.wo === w.id);
  const base = bills.reduce((t, b) => t + b.amount * share, 0) + Math.max(0, advance - bills.reduce((t, b) => t + b.advAdj, 0));
  const due = (rate, key) => Math.max(0, Math.round(base * (Number(rate) || 0) / 100) - nh_sum(live.map(p => ({ v: p[key] || 0 })), 'v'));
  return { tds: due(w.layout.tds, 'tds'), cess: due(w.layout.cess, 'cess') };
}
const nh_taxSet = w => !!w.layout.tds && !!w.layout.cess;
function nh_taxForm(id) {
  const w = S.wos.find(x => x.id === id);
  document.getElementById('form').innerHTML = `<div class="card"><b>${nh_esc(w.vendor)}</b>${nh_select('ttds', 'TDS', NH_TDS, w.layout.tds)}${nh_select('tcess', 'Labour cess', NH_CESS, w.layout.cess)}
    <p><button onclick="nh_act('nhTaxSet',{id:'${w.id}',tds:nh_val('ttds'),cess:nh_val('tcess')})">Save</button> ${nh_close}</p></div>`;
  document.getElementById('form').scrollIntoView();
}
// What was deducted, and what was missed and will come off the next payment.
function nh_taxBox(w) {
  if (!nh_taxSet(w)) return '<p style="color:#c62828"><b>TDS and labour cess not chosen.</b></p>';
  const live = nh_done(w), short = nh_tax({ ...w, id: w.id }), sum = k => live.reduce((t, p) => t + (p[k] || 0), 0);
  return `<p>TDS ${nh_esc(w.layout.tds)}%: deducted ${nh_rs(sum('tds'))} · Labour cess ${nh_esc(w.layout.cess)}%: deducted ${nh_rs(sum('cess'))}</p>` +
    (short.tds + short.cess && live.length ? `<p style="color:#c62828"><b>Not yet deducted: TDS ${nh_rs(short.tds)}, cess ${nh_rs(short.cess)}. It comes off the next payment.</b></p>` : '');
}
const nh_statement = w => nh_done(w).length ? '<p>Payments and deductions</p>' + nh_table(['Date', 'UTR', 'Status', 'Paid', 'TDS', 'Cess', 'Total'], nh_done(w).map(p =>
  [nh_esc(p.paidOn || p.date || p.at), nh_esc(p.ref), nh_esc(p.status), p.amount, p.tds || 0, p.cess || 0, nh_gross(p)])) : '';
const nh_woName = id => { const w = S.wos.find(x => x.id === id), p = S.pos.find(x => x.no === id); return w ? `${w.vendor} – ${w.no || w.type}` : p ? `${p.vendor} – PO ${p.no}` : ''; };
const nh_stageOptions = woId => S.wos.filter(w => !woId || w.id === woId).flatMap(w => w.stages.map(s => `<option value="${nh_esc(w.id)}|${nh_esc(s.name)}">${nh_esc(w.vendor)} – ${nh_esc(w.no || w.type)} – ${nh_esc(s.name)} (balance ${nh_rs(s.amount - nh_used(w.id, s.name))})</option>`)).join('');

const NH_VIEWS = {
  'Work orders': () => (S.user.raise ? '<button onclick="nh_woForm()">+ Add work order</button><div id="form"></div>' : '') +
    (S.wos.map(nh_card).join('') || '<p>No work orders yet.</p>'),

  Payments: () => (S.user.raise ? '<button onclick="nh_payForm()">+ Payment request</button> <button onclick="nh_oldForm()">Already paid</button><div id="form"></div>' : '') + nh_noPO() + nh_noBill() + nh_register() + nh_poList() + '<h3>Payments in the app</h3>' +
    (S.pays.slice().reverse().map(p => `<div class="card"><b>${nh_rs(p.amount)}</b>${p.tds || p.cess ? ` + TDS ${nh_rs(p.tds)} + cess ${nh_rs(p.cess)} = ${nh_rs(nh_gross(p))}` : ''} · ${nh_esc(p.status)}${p.id.startsWith('OP-') ? ' · Already paid on ' + nh_esc(p.paidOn) : ''}<br>${nh_esc(nh_woName(p.wo) || 'No work order')} · ${nh_esc(p.stage)}<br>
      Pay to: ${nh_esc(p.payee)} · A/c ${nh_esc(p.account)} · ${nh_esc(p.ifsc)}<br>${nh_esc(p.desc)} ${nh_link(p.doc, 'View document')} ${nh_link(p.billFile, 'View bill')}<br><small>${nh_esc(p.at)} by ${nh_esc(p.by)}${p.decidedBy ? ` · ${nh_esc(p.decidedOn)} ${nh_esc(p.decidedBy)}` : ''} ${nh_esc(p.remark)} ${nh_esc(p.ref)}</small>
      ${p.status === 'PENDING' && S.user.approve ? `<div><button onclick="nh_decide('${nh_esc(p.id)}',true)">Approve</button> <button onclick="nh_decide('${nh_esc(p.id)}',false)">Reject</button></div>` : ''}
      ${p.status === 'TO VERIFY' && S.user.email === 'rohit@summithotels.in' ? `<div><button onclick="nh_decide('${nh_esc(p.id)}',true,'Verify this old payment?')">Verify</button> <button onclick="nh_decide('${nh_esc(p.id)}',false)">Reject</button></div>` : ''}
      ${p.status === 'APPROVED' && S.user.raise ? `<div><button onclick="nh_markPaid('${nh_esc(p.id)}')">Mark paid</button></div>` : ''}</div>`).join('') || '<p>No requests yet.</p>') +
    '<h3>Google Form payments</h3>' + (S.form.slice().reverse().map((f, i) => `<div class="card"><b>${nh_rs(f.amount)}</b> · ${nh_esc(f.status)}<br>${nh_esc(f.payee)}<br>${nh_esc(f.desc)} ${nh_link(f.doc, 'View document')}<br><small>${nh_esc(f.key)} · ${nh_esc(f.ref)}</small><br>
      ${f.wo ? `Linked: ${nh_esc(nh_woName(f.wo))} · ${nh_esc(f.stage)}` : S.user.raise && S.wos.length ? `<select id="l${i}">${nh_stageOptions()}</select> <button onclick="nh_linkForm(${S.form.length - 1 - i},'l${i}')">Link to work order</button>` : 'Not linked to a work order'}</div>`).join('') || '<p>None.</p>')
};


let nh_woFile = null;
const nh_field = (id, label, type = 'text') => `<label>${label}<input id="${id}" type="${type}"></label>`;
const nh_stageRow = (s = {}) => `<div class="row stage"><input placeholder="Stage (e.g. Advance)" value="${nh_esc(s.name)}"><input placeholder="Amount ₹" inputmode="decimal" value="${nh_esc(s.amount)}"></div>`;
// Each work order is shown the way it is written: its own facts, columns, conditions and warnings. Totals are worked out here, not taken from the AI.
function nh_layout(l = {}, items = [], value = 0) {
  const list = a => `<ul>${a.map(x => `<li>${nh_esc(x)}</li>`).join('')}</ul>`, fold = (t, h, open) => `<details${open ? ' open' : ''}><summary><b>${t}</b></summary>${h}</details>`;
  const paise = n => Math.round(n * 100) / 100;
  const calc = items.map(i => { const basic = paise((Number(i.qty) || 0) * (Number(i.rate) || 0)), tax = paise(basic * (Number(i.tax) || 0) / 100); return { i, basic, tax, total: paise(basic + tax) }; });
  const total = paise(nh_sum(calc, 'total')), diff = paise((Number(value) || 0) - total);
  return (l.warnings?.length ? `<div style="border:2px solid #c62828;color:#c62828;border-radius:8px;padding:4px 10px;margin:8px 0"><b>Check before PO or payment (${l.warnings.length})</b>${list(l.warnings.map(x => x.replace(/\s*Set \w+ to 0 per instructions\./i, '')))}</div>` : '') +
    (l.facts?.length ? fold('Particulars', nh_table(['', ''], l.facts.map(f => [nh_esc(f.label), nh_esc(f.value)]))) : '') +
    (l.rows?.length ? fold('Schedule as in the work order', nh_table((l.columns || []).map(nh_esc), l.rows.map(r => (r.cells || []).map(nh_esc))), true) : '') +
    (calc.length ? fold('Calculation check', nh_table(['Item', 'Qty', 'Rate', 'Basic', 'Tax', 'Total'],
      calc.map(c => [nh_esc(c.i.item), nh_esc(`${c.i.qty || ''} ${c.i.uom || ''}`), Number(c.i.rate) || 0, c.basic, c.tax, c.total])
        .concat([['<b>Total</b>', '', '', paise(nh_sum(calc, 'basic')), paise(nh_sum(calc, 'tax')), total]])) +
      `<p${Math.abs(diff) > 1 ? ' style="color:#c62828"' : ''}>${Math.abs(diff) > 1 ? `Does not match: work order value ${nh_rs(value)}, items add up to ${nh_rs(total)}, difference ${nh_rs(diff)}.` : `Items add up to the work order value ${nh_rs(value)}.`}</p>`) : '') +
    (l.terms || []).map(t => fold(nh_esc(t.title), list(t.points || []))).join('') +
    (l.checklist?.length ? fold('Needed with each running bill', list(l.checklist)) : '');
}
// Stage-wise payment: advance and retention are worked on the value before GST. Any advance still unrecovered comes off the last stage.
const nh_n = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
const nh_basicShare = (items = [], value = 0) => { const b = items.reduce((t, i) => t + (Number(i.qty) || 0) * (Number(i.rate) || 0), 0); return b && value ? Math.min(1, b / value) : 1; };
function nh_schedule(stages = [], items = [], value = 0, adv = 0, ret = 0, rec = 0, tds = 0, cess = 0) {
  const st = stages.filter(x => nh_n(x.amount) > 0), r = n => Math.round(n), share = nh_basicShare(items, value);
  if (!st.length) return '';
  const advance = r(value * share * adv / 100);
  let left = advance, held = 0;
  const tax = (base, rate) => r(base * rate / 100);
  const rows = st.map((x, k) => {
    const gross = r(nh_n(x.amount)), basic = gross * share, back = k === st.length - 1 ? left : Math.min(left, r(basic * (rec || adv) / 100)), keep = r(basic * ret / 100);
    left -= back; held += keep;
    const t = tax(basic - back, tds), c = tax(basic - back, cess);
    return [nh_esc(x.name), gross, back, keep, t, c, gross - back - keep - t - c];
  });
  if (advance) rows.unshift([`Advance ${adv}%`, 0, 0, 0, tax(advance, tds), tax(advance, cess), advance - tax(advance, tds) - tax(advance, cess)]);
  if (held) rows.push([`Retention release 50%: after completion`, 0, 0, 0, 0, 0, r(held / 2)], [`Retention release 50%: after defect period`, 0, 0, 0, 0, 0, held - r(held / 2)]);
  const sum = i => rows.reduce((t, x) => t + x[i], 0);
  rows.push(['<b>Total</b>', sum(1), sum(2), sum(3), sum(4), sum(5), sum(6)]);
  return `<p><b>Stage-wise payment</b></p>${nh_table(['Stage', 'Bill with GST', 'Less advance', `Less retention ${ret}%`, `Less TDS ${tds}%`, `Less cess ${cess}%`, 'You pay'], rows)}<p class="sub">Advance and retention are worked on the value before GST. TDS and labour cess are also worked on the value before GST.</p>`;
}
let nh_editId = '', nh_lay = {};
// The open form is kept on this device until it is saved, so closing the app does not lose it.
const nh_store = (mode, run) => new Promise((res, rej) => {
  const o = indexedDB.open('nh_backup', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('s');
  o.onerror = () => rej(o.error);
  o.onsuccess = () => { const t = o.result.transaction('s', mode), q = run(t.objectStore('s')); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); };
});
const nh_formData = () => ({ ...Object.fromEntries(NH_WO.map(k => [k, nh_val(k)])), items: nh_items, layout: { ...nh_lay, tds: nh_val('tds'), cess: nh_val('cess') },
  stages: [...document.querySelectorAll('.stage')].map(d => ({ name: d.children[0].value, amount: d.children[1].value })) });
const nh_keep = () => nh_store('readwrite', s => s.put({ id: nh_editId, wo: nh_formData(), file: nh_woFile }, 'draft'));
function nh_fill(w) {
  NH_WO.forEach(k => document.getElementById(k).value = w[k] || '');
  if (w.stages?.length) document.getElementById('stages').innerHTML = w.stages.map(nh_stageRow).join('');
  nh_items = w.items || [];
  nh_lay = w.layout || {};
  document.getElementById('rec').value = nh_lay.rec || '';
  ['tds', 'cess'].forEach(k => { if (nh_lay[k]) document.getElementById(k).value = nh_lay[k]; });
  nh_preview();
  nh_sched();
  nh_summary();
}
const nh_sched = () => document.getElementById('sched').innerHTML = nh_schedule(nh_formData().stages, nh_items, nh_n(nh_val('value')), nh_n(nh_val('adv')), nh_n(nh_val('ret')), nh_n(nh_lay.rec), nh_n(nh_val('tds')), nh_n(nh_val('cess')));
const nh_preview = () => document.getElementById('items').innerHTML = nh_layout(nh_lay, nh_items, Number(nh_val('value').replace(/[^\d.]/g, '')) || 0);
async function nh_woForm(id = '') {
  nh_woFile = null; nh_items = []; nh_lay = {}; nh_editId = id;
  document.getElementById('form').innerHTML = `<div class="card" id="woForm"><label>Upload work order (PDF, Excel, Word or photo)<input type="file" accept="${NH_ACCEPT}" onchange="nh_readWO(this)"></label>
    <div id="sum"></div>${nh_select('tds', 'TDS', NH_TDS)}${nh_select('cess', 'Labour cess', NH_CESS)}<details><summary><b>View / type details</b></summary>${nh_field('no', 'Work order no.')}${nh_field('date', 'Date')}<label>Vendor<input id="vendor" list="vendors"></label><datalist id="vendors">${S.vendors.map(v => `<option value="${nh_esc(v)}">`).join('')}</datalist>${nh_field('address', 'Vendor address (new vendor)')}${nh_field('phone', 'Vendor phone (new vendor)')}<label>Work type<input id="type" list="types"></label><datalist id="types"><option>MEP<option>Interior<option>Civil</datalist>
    ${nh_field('desc', 'Description')}${nh_field('value', 'Total value ₹')}${nh_field('adv', 'Advance %')}${nh_field('rec', 'Advance recovered from each bill %')}${nh_field('ret', 'Retention %')}<div id="items"></div><p>Payment stages</p><div id="stages">${nh_stageRow()}${nh_stageRow()}</div>
    <p><button onclick="document.getElementById('stages').insertAdjacentHTML('beforeend', nh_stageRow())">+ Stage</button></p><div id="sched"></div></details><p><button onclick="nh_saveWO()">Save</button> ${nh_close}</p></div>`;
  document.getElementById('woForm').oninput = e => { if (e.target.id === 'rec') nh_lay.rec = e.target.value; nh_sched(); nh_summary(); nh_keep(); };
  if (id) {
    const w = S.wos.find(x => x.id === id);
    nh_fill({ ...w, address: w.layout.address, phone: w.layout.phone });
    document.getElementById('form').scrollIntoView();
  } else {
    const kept = await nh_store('readonly', s => s.get('draft'));
    if (kept?.wo) { nh_editId = kept.id; nh_woFile = kept.file; nh_fill(kept.wo); nhMsg('Your unsaved work order is back' + (kept.file ? ' (file attached: ' + kept.file.name + ')' : '') + '.'); }
  }
}
async function nh_readWO(input) {
  const { data: w } = await nh_read('nhReadWO', input);
  if (!w) return;
  const { facts, columns, rows, terms, checklist, warnings } = w;
  nh_fill({ ...w, layout: { facts, columns, rows, terms, checklist, warnings } });
  await nh_keep();
}
const NH_WO = ['no', 'date', 'vendor', 'address', 'phone', 'type', 'desc', 'value', 'adv', 'ret'];
let nh_items = [];
function nh_summary() {
  const w = nh_formData(), value = nh_n(w.value), stages = w.stages.filter(x => nh_n(x.amount) > 0);
  document.getElementById('sum').innerHTML = !w.vendor && !value ? '' : `<p><b>${nh_esc(w.vendor)}</b><br>Total ${nh_rs(value)}</p>` +
    (stages.length ? nh_table(['Stage', 'Amount'], stages.map(x => [nh_esc(x.name), nh_n(x.amount)])) : '<p class="sub">No payment stages yet.</p>') +
    nh_layout({ warnings: nh_lay.warnings });
}
async function nh_saveWO() {   // the PO is made later with the Make PO button on the card
  if (!nh_val('tds') || !nh_val('cess')) return nhMsg('Choose TDS and labour cess (or “No TDS”, “No labour cess”).');
  await nh_keep();
  await nh_act('nhSaveWO', { wo: nh_formData(), id: nh_editId, draft: true, file: nh_woFile });
  if (!document.getElementById('woForm')) await nh_store('readwrite', s => s.delete('draft'));
}

// Payments made before the app started.
const nh_poSorted = () => [...S.pos].sort((a, b) => a.vendor.localeCompare(b.vendor));
const nh_poOption = (p, value) => `<option value="${nh_esc(value)}">${nh_esc(p.vendor)} – ${nh_esc(p.no)} – ${nh_esc(p.date)} – ${nh_rs(p.total)}</option>`;
const nh_woOptions = () => `<optgroup label="Work orders">${S.wos.map(w => `<option value="${nh_esc(w.id)}">${nh_esc(nh_woName(w.id))}</option>`).join('')}</optgroup><optgroup label="Purchase orders">${nh_poSorted().map(p => nh_poOption(p, p.no)).join('')}</optgroup>`;
function nh_poList() {
  return `<details><summary><b>Purchase orders (${S.pos.length})</b></summary>${nh_table(['Vendor', 'PO', 'Total', 'Paid', 'Balance'], nh_poSorted().map(p =>
    [nh_esc(p.vendor), `${nh_esc(p.no)} ${nh_link(p.link, 'View')}`, p.total, nh_paid(p.no), p.total - nh_paid(p.no)]))}</details>`;
}
let nh_proof = null;
function nh_oldForm() {
  nh_proof = null;
  const open = S.form.map((f, i) => [f, i]).filter(x => !x[0].wo && !/REJECT/i.test(x[0].status));
  document.getElementById('form').innerHTML = `<div class="card"><b>Already paid</b>
    <label>Work order or PO<select id="owo"><option value="">Neither yet</option>${nh_woOptions()}</select></label>
    ${open.length ? `<label>Already in the Google Form? Pick it, nothing else to type<select id="ofm" onchange="nh_oldPick()"><option value="">No</option>${open.map(([f, i]) => `<option value="${i}">${nh_esc(f.payee)} ${nh_rs(f.amount)} ${nh_esc(f.date)}</option>`).join('')}</select></label>` : ''}
    <div id="onew"><label>Payment proof (PDF or photo)<input type="file" accept="application/pdf,image/*" onchange="nh_readProof(this)"></label>
    <label>Vendor (if neither)<input id="ovendor" list="vendors"></label><datalist id="vendors">${S.vendors.map(v => `<option value="${nh_esc(v)}">`).join('')}</datalist>
    ${nh_field('oamount', 'Amount actually paid ₹')}${nh_field('odate', 'Paid on (dd-mm-yyyy)')}${nh_field('oref', 'UTR / cheque no. (CASH if cash)')}${nh_field('oaccount', 'Paid to account')}${nh_field('odesc', 'What was it for')}
    <label>Bill, if you have it<input id="obill" type="file"></label></div>
    ${nh_field('otds', 'TDS already deducted ₹ (0 if missed)')}${nh_field('ocess', 'Labour cess already deducted ₹ (0 if missed)')}${nh_field('ogst', 'GST included in this payment ₹ (0 for advance)')}
    <p><button onclick="nh_saveOld()">Save</button> ${nh_close}</p></div>`;
  document.getElementById('form').scrollIntoView();
}
const nh_oldPick = () => document.getElementById('onew').hidden = nh_val('ofm') !== '';
async function nh_readProof(input) {
  nh_proof = await nh_readFile(input.files[0]);
  if (!nh_proof) return;
  const p = await nhApi('nhReadProof', { file: nh_proof });
  [['ovendor', 'payee'], ['oamount', 'amount'], ['odate', 'date'], ['oref', 'ref'], ['oaccount', 'account']].forEach(([i, k]) => { if (p[k]) document.getElementById(i).value = p[k]; });
}
async function nh_saveOld() {
  const wo = nh_val('owo'), pick = document.getElementById('ofm')?.value;
  if (pick) return wo ? nh_act('nhLink', { key: S.form[pick].key, wo, stage: '', tds: nh_val('otds'), cess: nh_val('ocess') }) : nhMsg('Choose the work order or PO for this Google Form payment.');
  nh_act('nhOld', { pay: { wo, vendor: nh_val('ovendor'), amount: nh_val('oamount'), date: nh_val('odate'), ref: nh_val('oref'), account: nh_val('oaccount'), desc: nh_val('odesc'), tds: nh_val('otds'), cess: nh_val('ocess'), gst: nh_val('ogst') },
    file: nh_proof, bill: await nh_readFile(document.getElementById('obill').files[0]) });
}
function nh_noPO() {
  const po = id => S.pos.some(p => p.no === id) || S.wos.find(w => w.id === id)?.po;
  const rows = nh_all().filter(p => nh_live(p) && !po(p.wo) && (p.id?.startsWith('OP-') || (p.key && p.wo)));
  return rows.length ? `<h3>Paid, but no PO (${rows.length}) · ${nh_rs(nh_sum(rows, 'amount'))}</h3>` + nh_table(['Vendor', 'Amount', 'Work order / PO'], rows.map(p =>
    [nh_esc(p.payee), p.amount, p.wo ? nh_esc(nh_woName(p.wo)) : S.user.raise ? `<select id="a${p.id}">${nh_woOptions()}</select> <button onclick="nh_act('nhAttach',{id:'${p.id}',wo:nh_val('a${p.id}')})">Link</button>` : 'None'])) : '';
}
function nh_payForm(billId, woId) {
  if (!S.wos.length && !S.pos.length) return nhMsg('Add a work order or PO first.');
  if (woId && !nh_stageOptions(woId)) return nhMsg('Add the payment stages first: press Edit on this work order.');
  const b = S.bills.find(x => x.id === billId), w = b && S.wos.find(x => x.id === b.wo);
  const left = b && b.net - nh_all().filter(p => p.bill === b.id && nh_live(p)).reduce((t, p) => t + nh_gross(p), 0);
  document.getElementById('form').innerHTML = `<div class="card">${b ? `<b>${nh_esc(w.vendor)} · Bill ${nh_esc(b.no)} · ${nh_esc(b.stage)}</b>` : `<label>Work order stage or PO<select id="ws">${nh_stageOptions(woId)}${woId ? '' : nh_poSorted().map(p => nh_poOption(p, p.no + '|')).join('')}</select></label>`}${nh_field('amount', 'Amount before TDS and cess ₹')}${b ? '' : nh_field('gst', 'GST included in it ₹ (0 for advance)')}<div id="calc"></div>
    ${nh_field('account', 'Account no.')}${nh_field('ifsc', 'IFSC code')}${nh_field('pdesc', 'Description')}<label>Bill / proforma<input id="doc" type="file"></label><p><button onclick="nh_raise('${b ? b.id : ''}')">Send for approval</button> ${nh_close}</p></div>`;
  if (b) document.getElementById('amount').value = left;
  const show = () => {
    const x = S.wos.find(y => y.id === (b ? b.wo : nh_val('ws').split('|')[0])), gross = nh_n(nh_val('amount'));
    if (!x || !gross) return document.getElementById('calc').innerHTML = '';
    if (!nh_taxSet(x)) return document.getElementById('calc').innerHTML = '<p style="color:#c62828">Choose TDS / cess on the work order first.</p>';
    const t = nh_tax(x, gross, b ? b.id : '', b ? 0 : nh_n(nh_val('gst')));
    document.getElementById('calc').innerHTML = `<p>Less TDS ${nh_rs(t.tds)} · Less labour cess ${nh_rs(t.cess)} (includes any missed earlier)<br><b>Net to pay ${nh_rs(gross - t.tds - t.cess)}</b></p>`;
  };
  document.getElementById('form').oninput = show;
  show();
  document.getElementById('form').scrollIntoView();
}
async function nh_raise(billId) {
  const b = S.bills.find(x => x.id === billId), [wo, stage] = b ? [b.wo, b.stage] : nh_val('ws').split('|');
  nh_act('nhRaise', { pay: { wo, stage, bill: billId, amount: nh_val('amount'), gst: document.getElementById('gst')?.value || 0, account: nh_val('account'), ifsc: nh_val('ifsc'), desc: nh_val('pdesc') }, file: await nh_readFile(document.getElementById('doc').files[0]) });
}
function nh_decide(id, approve, ask = 'Approve this payment?') {
  const remark = approve ? '' : prompt('Reason for rejecting');
  if (approve ? confirm(ask) : remark) nh_act('nhDecide', { id, approve, remark });
}
function nh_markPaid(id) { const ref = prompt('Payment reference (UTR)'); if (ref !== null) nh_act('nhPaid', { id, ref }); }
function nh_linkForm(i, sel) { const [wo, stage] = document.getElementById(sel).value.split('|'); nh_act('nhLink', { key: S.form[i].key, wo, stage }); }

const nh_made = () => nh_all().filter(p => /^(PAID|TO VERIFY)$/i.test(p.status));   // money that has actually gone
function nh_noBill() {
  const groups = {};
  nh_made().forEach(p => (groups[p.wo || p.id || p.key] ||= []).push(p));
  const rows = Object.entries(groups).map(([id, list]) => {
    const po = S.pos.find(x => x.no === id), sum = a => a.reduce((t, p) => t + nh_gross(p), 0), paid = sum(list);
    // A payment against a running bill, or with its bill attached, is covered. Advances are covered as bills adjust them.
    const covered = sum(list.filter(p => p.bill || p.billFile)) + S.bills.filter(b => b.wo === id).reduce((t, b) => t + b.advAdj, 0);
    const billed = Math.min(paid, Math.max(covered, po ? po.billed : 0));
    return { name: nh_woName(id) || list[0].payee, paid, billed, due: paid - billed };
  }).filter(r => r.due > 1);
  return rows.length ? `<h3>Paid, bill not submitted (${rows.length}) · ${nh_rs(nh_sum(rows, 'due'))}</h3>` + nh_table(['Vendor / WO / PO', 'Paid', 'Bill received for', 'Bill awaited for'], rows.map(r => [nh_esc(r.name), r.paid, r.billed, r.due])) : '';
}
const NH_REG = ['Paid on', 'Vendor', 'PAN', 'Work order', 'UTR', 'Paid to vendor', 'TDS', 'Labour cess', 'Total'];
const nh_regRows = () => nh_made().filter(p => S.wos.some(w => w.id === p.wo)).map(p => {
  const w = S.wos.find(x => x.id === p.wo), pan = (w.layout.facts || []).find(f => /\bPAN\b/i.test(f.label));
  return [p.paidOn || p.date || '', w.vendor, pan?.value || '', w.no, p.ref || '', p.amount, p.tds || 0, p.cess || 0, nh_gross(p)];
});
function nh_register() {
  const rows = nh_regRows();
  return rows.length ? `<details><summary><b>TDS and labour cess register</b></summary><button onclick="nh_regExcel()">Excel</button>${nh_table(NH_REG, rows.map(r => r.map(c => typeof c === 'number' ? c : nh_esc(c))))}</details>` : '';
}
async function nh_regExcel() {
  await loadLibs('xlsx');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([NH_REG, ...nh_regRows()]), 'TDS and cess');
  XLSX.writeFile(wb, 'New Hotel TDS and cess register.xlsx');
}
