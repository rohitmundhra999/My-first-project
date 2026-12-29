let token = '', S = null, tab = 'Work orders';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rs = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const link = (u, t) => /^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : '';

async function api(action, data = {}) {
  $('msg').textContent = 'Please wait…';
  try {
    const r = await (await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, idToken: token, ...data }) })).json();
    if (!r.ok) throw new Error(r.error === 'SIGNIN' ? 'Sign-in expired. Please reload and sign in.' : r.error);
    $('msg').textContent = '';
    return r.data;
  } catch (e) { $('msg').textContent = e.message; throw e; }
}
async function act(action, data) { S = await api(action, data); render(); }
const readFile = f => new Promise(res => { if (!f) return res(null); const r = new FileReader(); r.onload = () => res({ name: f.name, type: f.type, data: r.result.split(',')[1] }); r.readAsDataURL(f); });

const live = p => !/REJECT/i.test(p.status);
const all = () => S.pays.concat(S.form);
const used = (wo, stage) => all().filter(p => p.wo === wo && live(p) && (stage === undefined || p.stage === stage)).reduce((t, p) => t + p.amount, 0);
const paid = wo => all().filter(p => p.wo === wo && /^PAID$/i.test(p.status)).reduce((t, p) => t + p.amount, 0);
const woName = id => { const w = S.wos.find(x => x.id === id); return w ? `${w.vendor} – ${w.no || w.type}` : ''; };
const stageOptions = () => S.wos.flatMap(w => w.stages.map(s => `<option value="${esc(w.id)}|${esc(s.name)}">${esc(w.vendor)} – ${esc(w.no || w.type)} – ${esc(s.name)} (balance ${rs(s.amount - used(w.id, s.name))})</option>`)).join('');

const VIEWS = {
  'Work orders': () => (S.user.raise ? '<button onclick="woForm()">+ Add work order</button><div id="form"></div>' : '') +
    (S.wos.map(w => `<div class="card"><b>${esc(w.vendor)}</b> · ${esc(w.type)}<br>${esc(w.no)} ${esc(w.date)} ${link(w.file, 'View work order')}<br>${esc(w.desc)}
      <p>Value ${rs(w.value)} · Paid ${rs(paid(w.id))} · Balance ${rs(w.value - paid(w.id))}</p>
      <div class="scroll"><table><tr><th>Stage</th><th>Amount</th><th>Requested</th><th>Balance</th></tr>${w.stages.map(s => `<tr><td>${esc(s.name)}</td><td class="r">${rs(s.amount)}</td><td class="r">${rs(used(w.id, s.name))}</td><td class="r">${rs(s.amount - used(w.id, s.name))}</td></tr>`).join('')}</table></div></div>`).join('') || '<p>No work orders yet.</p>'),

  Payments: () => (S.user.raise ? '<button onclick="payForm()">+ Payment request</button><div id="form"></div>' : '') + '<h3>Requests raised in the app</h3>' +
    (S.pays.slice().reverse().map(p => `<div class="card"><b>${rs(p.amount)}</b> · ${esc(p.status)}<br>${esc(woName(p.wo))} · ${esc(p.stage)}<br>
      Pay to: ${esc(p.payee)} · A/c ${esc(p.account)} · ${esc(p.ifsc)}<br>${esc(p.desc)} ${link(p.doc, 'View document')}<br><small>${esc(p.at)} by ${esc(p.by)}${p.decidedBy ? ` · ${esc(p.decidedOn)} ${esc(p.decidedBy)}` : ''} ${esc(p.remark)} ${esc(p.ref)}</small>
      ${p.status === 'PENDING' && S.user.approve ? `<div><button onclick="decide('${esc(p.id)}',true)">Approve</button> <button onclick="decide('${esc(p.id)}',false)">Reject</button></div>` : ''}
      ${p.status === 'APPROVED' && S.user.raise ? `<div><button onclick="markPaid('${esc(p.id)}')">Mark paid</button></div>` : ''}</div>`).join('') || '<p>No requests yet.</p>') +
    '<h3>Google Form payments</h3>' + (S.form.slice().reverse().map((f, i) => `<div class="card"><b>${rs(f.amount)}</b> · ${esc(f.status)}<br>${esc(f.payee)}<br>${esc(f.desc)} ${link(f.doc, 'View document')}<br><small>${esc(f.key)} · ${esc(f.ref)}</small><br>
      ${f.wo ? `Linked: ${esc(woName(f.wo))} · ${esc(f.stage)}` : S.user.raise && S.wos.length ? `<select id="l${i}">${stageOptions()}</select> <button onclick="linkForm(${S.form.length - 1 - i},'l${i}')">Link to work order</button>` : 'Not linked to a work order'}</div>`).join('') || '<p>None.</p>'),

  Purchases: () => '<div class="scroll"><table><tr><th>Order</th><th>Item</th><th>Qty</th><th>Approval</th><th>PO</th><th>Vendor</th><th>PO amount</th><th>Invoice</th></tr>' +
    S.purchases.map(p => `<tr><td>${esc(p.order)}</td><td>${esc(p.item)}</td><td>${esc(p.qty)}</td><td>${esc(p.approval)}</td><td>${esc(p.po)}</td><td>${esc(p.vendor)}</td><td class="r">${p.amount ? rs(p.amount) : ''}</td><td>${esc(p.invoice)}</td></tr>`).join('') + '</table></div>',

  Reports: () => '<button onclick="excel()">Excel</button> <button onclick="print()">PDF</button><div class="scroll"><table id="rep"><tr>' +
    ['Vendor', 'Work order', 'Work type', 'Value', 'Requested', 'Paid', 'Balance'].map(h => `<th>${h}</th>`).join('') + '</tr>' +
    S.wos.map(w => `<tr>${[w.vendor, w.no, w.type, w.value, used(w.id), paid(w.id), w.value - paid(w.id)].map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') + '</table></div>',
};

function render() {
  $('screen').textContent = tab + ' · ' + S.user.name;
  $('nav').innerHTML = Object.keys(VIEWS).map(t => `<button class="${t === tab ? 'on' : ''}" onclick="tab='${t}';render()">${t}</button>`).join('');
  $('view').innerHTML = VIEWS[tab]();
}

let woFile = null;
const field = (id, label, type = 'text') => `<label>${label}<input id="${id}" type="${type}"></label>`;
const stageRow = (s = {}) => `<div class="row stage"><input placeholder="Stage (e.g. Advance)" value="${esc(s.name)}"><input placeholder="Amount ₹" inputmode="decimal" value="${esc(s.amount)}"></div>`;
function woForm() {
  woFile = null;
  $('form').innerHTML = `<div class="card"><label>Upload work order (PDF or photo)<input type="file" accept="application/pdf,image/*" onchange="readWO(this)"></label>
    ${field('no', 'Work order no.')}${field('date', 'Date')}${field('vendor', 'Vendor')}<label>Work type<input id="type" list="types"></label><datalist id="types"><option>MEP<option>Interior<option>Civil</datalist>
    ${field('desc', 'Description')}${field('value', 'Total value ₹')}<p>Payment stages</p><div id="stages">${stageRow()}${stageRow()}</div>
    <p><button onclick="$('stages').insertAdjacentHTML('beforeend', stageRow())">+ Stage</button> <button onclick="saveWO()">Save</button></p></div>`;
}
async function readWO(input) {
  woFile = await readFile(input.files[0]);
  if (!woFile) return;
  const w = await api('readWO', { file: woFile });
  ['no', 'date', 'vendor', 'type', 'desc', 'value'].forEach(k => $(k).value = w[k] || '');
  if (w.stages?.length) $('stages').innerHTML = w.stages.map(stageRow).join('');
}
function saveWO() {
  const wo = Object.fromEntries(['no', 'date', 'vendor', 'type', 'desc', 'value'].map(k => [k, $(k).value]));
  wo.stages = [...document.querySelectorAll('.stage')].map(d => ({ name: d.children[0].value, amount: d.children[1].value }));
  act('saveWO', { wo, file: woFile });
}
function payForm() {
  if (!S.wos.length) return $('msg').textContent = 'Add a work order first.';
  $('form').innerHTML = `<div class="card"><label>Work order and stage<select id="ws">${stageOptions()}</select></label>${field('amount', 'Amount ₹')}${field('payee', 'Beneficiary name')}
    ${field('account', 'Account no.')}${field('ifsc', 'IFSC code')}${field('pdesc', 'Description')}<label>Bill / proforma<input id="doc" type="file" accept="application/pdf,image/*"></label><p><button onclick="raise()">Send for approval</button></p></div>`;
}
async function raise() {
  const [wo, stage] = $('ws').value.split('|');
  act('raise', { pay: { wo, stage, amount: $('amount').value, payee: $('payee').value, account: $('account').value, ifsc: $('ifsc').value, desc: $('pdesc').value }, file: await readFile($('doc').files[0]) });
}
function decide(id, approve) {
  const remark = approve ? '' : prompt('Reason for rejecting');
  if (approve ? confirm('Approve this payment?') : remark) act('decide', { id, approve, remark });
}
function markPaid(id) { const ref = prompt('Payment reference (UTR)'); if (ref !== null) act('paid', { id, ref }); }
function linkForm(i, sel) { const [wo, stage] = $(sel).value.split('|'); act('link', { key: S.form[i].key, wo, stage }); }
function excel() {
  const csv = [...$('rep').rows].map(r => [...r.cells].map(c => `"${c.textContent.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = 'Work orders.csv';
  a.click();
}

window.onload = () => {
  google.accounts.id.initialize({ client_id: CLIENT_ID, auto_select: true, hd: 'summithotels.in',
    callback: async r => { token = r.credential; S = await api('load'); $('signin').hidden = true; render(); } });
  google.accounts.id.renderButton($('signin'), { theme: 'filled_blue', size: 'large', text: 'signin_with' });
  google.accounts.id.prompt();
};
