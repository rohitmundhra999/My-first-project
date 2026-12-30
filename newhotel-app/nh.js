// Work orders and part payments for the new hotel.
let S = null, nhTab = 'wo';
const nh_esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nh_rs = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const nh_link = (u, t) => /^https:\/\//.test(u) ? `<a href="${nh_esc(u)}" target="_blank" rel="noopener">${t}</a>` : '';
const nhMsg = t => { const m = document.getElementById('nhMsg'); if (m) m.textContent = t; };
async function nhApi(action, data = {}) {
  nhMsg('Please wait…');
  try { const r = await window.nhApiRaw(action, data); nhMsg(''); return r.data; } catch (e) { nhMsg(e.message); throw e; }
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
    <p>${w.po ? `PO ${nh_esc(w.po)} ${nh_link(w.poFile, 'View PO')}` : S.user.raise ? `<button onclick="nh_act('nhMakePO',{id:'${w.id}'})">Make PO</button>` : 'PO not made'}</p>
    ${nh_table(['Order value', 'Billed', 'Advance adjusted', 'Retention', 'Paid', 'Balance'], [[w.value, nh_sum(bills, 'amount'), nh_sum(bills, 'advAdj'), nh_sum(bills, 'retention'), paid, w.value - paid]])}
    ${w.items.length ? '<p>Items</p>' + nh_table(['Item', 'Qty', 'Rate', 'Tax %', 'Amount'], w.items.map(i => [nh_esc(i.item), nh_esc(i.qty + ' ' + i.uom), i.rate, nh_esc(i.tax), Math.round(i.qty * i.rate * (1 + i.tax / 100))])) : ''}
    <p>Payment stages</p>${nh_table(['Stage', 'Amount', 'Billed', 'Requested', 'Balance'], w.stages.map(s => [nh_esc(s.name), s.amount, nh_sum(bills.filter(b => b.stage === s.name), 'amount'), nh_used(w.id, s.name), s.amount - nh_used(w.id, s.name)]))}
    <p>Running bills</p>${bills.length ? nh_table(['Bill', 'Stage', 'Amount', 'Net payable', 'Payment'], bills.map(b => {
      const p = asked(b.id), left = b.net - nh_sum(p, 'amount');
      return [`${nh_esc(b.no)} ${nh_esc(b.date)} ${nh_link(b.file, 'View')}`, nh_esc(b.stage), b.amount, b.net,
        p.map(x => `${nh_rs(x.amount)} ${nh_esc(x.status)}`).join('<br>') + (left > 0.5 && S.user.raise ? ` <button onclick="nh_payForm('${b.id}')">Request ${nh_rs(left)}</button>` : '')];
    })) : '<p class="sub">No bills yet.</p>'}
    ${S.user.raise ? `<p><button onclick="nh_billForm('${w.id}')">+ Upload running bill</button></p>` : ''}</div>`;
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
  document.getElementById('badv').value = Math.round(a * w.adv / 100);
  document.getElementById('bret').value = Math.round(a * w.ret / 100);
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
const nh_used = (wo, stage) => nh_all().filter(p => p.wo === wo && nh_live(p) && (stage === undefined || p.stage === stage)).reduce((t, p) => t + p.amount, 0);
const nh_paid = wo => nh_all().filter(p => p.wo === wo && /^PAID$/i.test(p.status)).reduce((t, p) => t + p.amount, 0);
const nh_woName = id => { const w = S.wos.find(x => x.id === id); return w ? `${w.vendor} – ${w.no || w.type}` : ''; };
const nh_stageOptions = () => S.wos.flatMap(w => w.stages.map(s => `<option value="${nh_esc(w.id)}|${nh_esc(s.name)}">${nh_esc(w.vendor)} – ${nh_esc(w.no || w.type)} – ${nh_esc(s.name)} (balance ${nh_rs(s.amount - nh_used(w.id, s.name))})</option>`)).join('');

const NH_VIEWS = {
  'Work orders': () => (S.user.raise ? '<button onclick="nh_woForm()">+ Add work order</button><div id="form"></div>' : '') +
    (S.wos.map(nh_card).join('') || '<p>No work orders yet.</p>'),

  Payments: () => (S.user.raise ? '<button onclick="nh_payForm()">+ Payment request</button><div id="form"></div>' : '') + '<h3>Requests raised in the app</h3>' +
    (S.pays.slice().reverse().map(p => `<div class="card"><b>${nh_rs(p.amount)}</b> · ${nh_esc(p.status)}<br>${nh_esc(nh_woName(p.wo))} · ${nh_esc(p.stage)}<br>
      Pay to: ${nh_esc(p.payee)} · A/c ${nh_esc(p.account)} · ${nh_esc(p.ifsc)}<br>${nh_esc(p.desc)} ${nh_link(p.doc, 'View document')}<br><small>${nh_esc(p.at)} by ${nh_esc(p.by)}${p.decidedBy ? ` · ${nh_esc(p.decidedOn)} ${nh_esc(p.decidedBy)}` : ''} ${nh_esc(p.remark)} ${nh_esc(p.ref)}</small>
      ${p.status === 'PENDING' && S.user.approve ? `<div><button onclick="nh_decide('${nh_esc(p.id)}',true)">Approve</button> <button onclick="nh_decide('${nh_esc(p.id)}',false)">Reject</button></div>` : ''}
      ${p.status === 'APPROVED' && S.user.raise ? `<div><button onclick="nh_markPaid('${nh_esc(p.id)}')">Mark paid</button></div>` : ''}</div>`).join('') || '<p>No requests yet.</p>') +
    '<h3>Google Form payments</h3>' + (S.form.slice().reverse().map((f, i) => `<div class="card"><b>${nh_rs(f.amount)}</b> · ${nh_esc(f.status)}<br>${nh_esc(f.payee)}<br>${nh_esc(f.desc)} ${nh_link(f.doc, 'View document')}<br><small>${nh_esc(f.key)} · ${nh_esc(f.ref)}</small><br>
      ${f.wo ? `Linked: ${nh_esc(nh_woName(f.wo))} · ${nh_esc(f.stage)}` : S.user.raise && S.wos.length ? `<select id="l${i}">${nh_stageOptions()}</select> <button onclick="nh_linkForm(${S.form.length - 1 - i},'l${i}')">Link to work order</button>` : 'Not linked to a work order'}</div>`).join('') || '<p>None.</p>')
};


let nh_woFile = null;
const nh_field = (id, label, type = 'text') => `<label>${label}<input id="${id}" type="${type}"></label>`;
const nh_stageRow = (s = {}) => `<div class="row stage"><input placeholder="Stage (e.g. Advance)" value="${nh_esc(s.name)}"><input placeholder="Amount ₹" inputmode="decimal" value="${nh_esc(s.amount)}"></div>`;
function nh_woForm() {
  nh_woFile = null; nh_items = [];
  document.getElementById('form').innerHTML = `<div class="card"><label>Upload work order (PDF, Excel, Word or photo)<input type="file" accept="${NH_ACCEPT}" onchange="nh_readWO(this)"></label>
    ${nh_field('no', 'Work order no.')}${nh_field('date', 'Date')}<label>Vendor<input id="vendor" list="vendors"></label><datalist id="vendors">${S.vendors.map(v => `<option value="${nh_esc(v)}">`).join('')}</datalist>${nh_field('address', 'Vendor address (new vendor)')}${nh_field('phone', 'Vendor phone (new vendor)')}<label>Work type<input id="type" list="types"></label><datalist id="types"><option>MEP<option>Interior<option>Civil</datalist>
    ${nh_field('desc', 'Description')}${nh_field('value', 'Total value ₹')}${nh_field('adv', 'Advance %')}${nh_field('ret', 'Retention %')}<div id="items"></div><p>Payment stages</p><div id="stages">${nh_stageRow()}${nh_stageRow()}</div>
    <p><button onclick="document.getElementById('stages').insertAdjacentHTML('beforeend', nh_stageRow())">+ Stage</button> <button onclick="nh_saveWO()">Save and make PO</button> ${nh_close}</p></div>`;
}
async function nh_readWO(input) {
  const { data: w } = await nh_read('nhReadWO', input);
  if (!w) return;
  NH_WO.forEach(k => document.getElementById(k).value = w[k] || '');
  if (w.stages?.length) document.getElementById('stages').innerHTML = w.stages.map(nh_stageRow).join('');
  nh_items = w.items || [];
  document.getElementById('items').innerHTML = nh_items.length ? '<p>Items read</p>' + nh_table(['Item', 'Qty', 'Rate', 'Tax %'], nh_items.map(i => [nh_esc(i.item), nh_esc(`${i.qty || ''} ${i.uom || ''}`), Number(i.rate) || 0, nh_esc(i.tax || 0)])) : '';
}
const NH_WO = ['no', 'date', 'vendor', 'address', 'phone', 'type', 'desc', 'value', 'adv', 'ret'];
let nh_items = [];
function nh_saveWO() {
  const wo = Object.fromEntries(NH_WO.map(k => [k, nh_val(k)]));
  wo.items = nh_items;
  wo.stages = [...document.querySelectorAll('.stage')].map(d => ({ name: d.children[0].value, amount: d.children[1].value }));
  nh_act('nhSaveWO', { wo, file: nh_woFile });
}
function nh_payForm(billId) {
  if (!S.wos.length) return nhMsg('Add a work order first.');
  const b = S.bills.find(x => x.id === billId), w = b && S.wos.find(x => x.id === b.wo);
  const left = b && b.net - nh_sum(nh_all().filter(p => p.bill === b.id && nh_live(p)), 'amount');
  document.getElementById('form').innerHTML = `<div class="card">${b ? `<b>${nh_esc(w.vendor)} · Bill ${nh_esc(b.no)} · ${nh_esc(b.stage)}</b>` : `<label>Work order and stage<select id="ws">${nh_stageOptions()}</select></label>`}${nh_field('amount', 'Amount ₹')}
    ${nh_field('account', 'Account no.')}${nh_field('ifsc', 'IFSC code')}${nh_field('pdesc', 'Description')}<label>Bill / proforma<input id="doc" type="file"></label><p><button onclick="nh_raise('${b ? b.id : ''}')">Send for approval</button> ${nh_close}</p></div>`;
  if (b) document.getElementById('amount').value = left;
  document.getElementById('form').scrollIntoView();
}
async function nh_raise(billId) {
  const b = S.bills.find(x => x.id === billId), [wo, stage] = b ? [b.wo, b.stage] : nh_val('ws').split('|');
  nh_act('nhRaise', { pay: { wo, stage, bill: billId, amount: nh_val('amount'), account: nh_val('account'), ifsc: nh_val('ifsc'), desc: nh_val('pdesc') }, file: await nh_readFile(document.getElementById('doc').files[0]) });
}
function nh_decide(id, approve) {
  const remark = approve ? '' : prompt('Reason for rejecting');
  if (approve ? confirm('Approve this payment?') : remark) nh_act('nhDecide', { id, approve, remark });
}
function nh_markPaid(id) { const ref = prompt('Payment reference (UTR)'); if (ref !== null) nh_act('nhPaid', { id, ref }); }
function nh_linkForm(i, sel) { const [wo, stage] = document.getElementById(sel).value.split('|'); nh_act('nhLink', { key: S.form[i].key, wo, stage }); }
