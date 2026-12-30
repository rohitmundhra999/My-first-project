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
async function nh_act(action, data) { await nhApi(action, data); S = await nhApi('nhLoad'); nhRender(); }
function nhRender() {
  const box = document.getElementById('viewNh');
  box.innerHTML = '<p id="nhMsg" class="sub"></p>' + (S ? NH_VIEWS[nhTab === 'wo' ? 'Work orders' : 'Payments']() : '');
}
async function nhShow(tab) { nhTab = tab; nhRender(); nhMsg('Loading…'); S = await nhApi('nhLoad'); nhRender(); }
const nh_readFile = f => new Promise(res => { if (!f) return res(null); const r = new FileReader(); r.onload = () => res({ name: f.name, type: f.type || NH_MIME[nh_ext(f.name)] || 'application/octet-stream', data: r.result.split(',')[1] }); r.readAsDataURL(f); });
const nh_ext = n => n.split('.').pop().toLowerCase();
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
    (S.wos.map(w => `<div class="card"><b>${nh_esc(w.vendor)}</b> · ${nh_esc(w.type)}<br>${nh_esc(w.no)} ${nh_esc(w.date)} ${nh_link(w.file, 'View work order')}<br>${nh_esc(w.desc)}
      <p>Value ${nh_rs(w.value)} · Paid ${nh_rs(nh_paid(w.id))} · Balance ${nh_rs(w.value - nh_paid(w.id))}</p>
      <div class="scroll"><table><tr><th>Stage</th><th>Amount</th><th>Requested</th><th>Balance</th></tr>${w.stages.map(s => `<tr><td>${nh_esc(s.name)}</td><td class="r">${nh_rs(s.amount)}</td><td class="r">${nh_rs(nh_used(w.id, s.name))}</td><td class="r">${nh_rs(s.amount - nh_used(w.id, s.name))}</td></tr>`).join('')}</table></div></div>`).join('') || '<p>No work orders yet.</p>'),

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
  nh_woFile = null;
  document.getElementById('form').innerHTML = `<div class="card"><label>Upload work order (PDF, Excel, Word or photo)<input type="file" accept="application/pdf,image/*,.xlsx,.xls,.xlsm,.ods,.csv,.docx,.txt" onchange="nh_readWO(this)"></label>
    ${nh_field('no', 'Work order no.')}${nh_field('date', 'Date')}<label>Vendor<input id="vendor" list="vendors"></label><datalist id="vendors">${S.vendors.map(v => `<option value="${nh_esc(v)}">`).join('')}</datalist>${nh_field('address', 'Vendor address (new vendor)')}${nh_field('phone', 'Vendor phone (new vendor)')}<label>Work type<input id="type" list="types"></label><datalist id="types"><option>MEP<option>Interior<option>Civil</datalist>
    ${nh_field('desc', 'Description')}${nh_field('value', 'Total value ₹')}<p>Payment stages</p><div id="stages">${nh_stageRow()}${nh_stageRow()}</div>
    <p><button onclick="document.getElementById('stages').insertAdjacentHTML('beforeend', nh_stageRow())">+ Stage</button> <button onclick="nh_saveWO()">Save</button></p></div>`;
}
async function nh_readWO(input) {
  nh_woFile = await nh_readFile(input.files[0]);
  if (!nh_woFile) return;
  const text = await nh_text(input.files[0]);
  const w = await nhApi('nhReadWO', text ? { text } : { file: nh_woFile });
  ['no', 'date', 'vendor', 'address', 'phone', 'type', 'desc', 'value'].forEach(k => document.getElementById(k).value = w[k] || '');
  if (w.stages?.length) document.getElementById('stages').innerHTML = w.stages.map(nh_stageRow).join('');
}
function nh_saveWO() {
  const wo = Object.fromEntries(['no', 'date', 'vendor', 'address', 'phone', 'type', 'desc', 'value'].map(k => [k, document.getElementById(k).value]));
  wo.stages = [...document.querySelectorAll('.stage')].map(d => ({ name: d.children[0].value, amount: d.children[1].value }));
  nh_act('nhSaveWO', { wo, file: nh_woFile });
}
function nh_payForm() {
  if (!S.wos.length) return document.getElementById('msg').textContent = 'Add a work order first.';
  document.getElementById('form').innerHTML = `<div class="card"><label>Work order and stage<select id="ws">${nh_stageOptions()}</select></label>${nh_field('amount', 'Amount ₹')}
    ${nh_field('account', 'Account no.')}${nh_field('ifsc', 'IFSC code')}${nh_field('pdesc', 'Description')}<label>Bill / proforma<input id="doc" type="file"></label><p><button onclick="nh_raise()">Send for approval</button></p></div>`;
}
async function nh_raise() {
  const [wo, stage] = document.getElementById('ws').value.split('|');
  nh_act('nhRaise', { pay: { wo, stage, amount: document.getElementById('amount').value, account: document.getElementById('account').value, ifsc: document.getElementById('ifsc').value, desc: document.getElementById('pdesc').value }, file: await nh_readFile(document.getElementById('doc').files[0]) });
}
function nh_decide(id, approve) {
  const remark = approve ? '' : prompt('Reason for rejecting');
  if (approve ? confirm('Approve this payment?') : remark) nh_act('nhDecide', { id, approve, remark });
}
function nh_markPaid(id) { const ref = prompt('Payment reference (UTR)'); if (ref !== null) nh_act('nhPaid', { id, ref }); }
function nh_linkForm(i, sel) { const [wo, stage] = document.getElementById(sel).value.split('|'); nh_act('nhLink', { key: S.form[i].key, wo, stage }); }
