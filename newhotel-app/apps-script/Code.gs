// New Hotel - Singalila Purchase: work orders and part payments.
// Writes only to its own "NH ..." tabs; FMS and the Google Form sheet are read only.
const BOOK = '13dgPheIPW_SuDhkp2fq7aUPOaxiRahU6azeaPUuk2Zk';
const PAY_BOOK = '1bYjrtvffyJ5jNn7-aj5n4s6EAj850YyI2H3ieFUHoQ0';
const CLIENT_ID = '374454702532-p82hju1ee801n15j5pmk5r4lat1pd0tp.apps.googleusercontent.com';
const OWNER = 'rohit@summithotels.in';
const USERS = {
  'rohit@summithotels.in': { name: 'Rohit Mundhra', raise: true, approve: true },
  'manish.singh@summithotels.in': { name: 'Manish Singh', raise: true },
  'avijit.bhadury@summithotels.in': { name: 'Avijit Bhadury', approve: true },
};
const TABS = {
  'NH WORK ORDERS': ['ID', 'Added', 'Added by', 'WO No', 'WO Date', 'Vendor', 'Work type', 'Description', 'Value', 'Payment stages', 'File', 'Stage data'],
  'NH PAYMENTS': ['ID', 'Raised', 'Raised by', 'WO ID', 'Stage', 'Amount', 'Beneficiary', 'Account No', 'IFSC', 'Description', 'Document', 'Status', 'Decided by', 'Decided on', 'Remark', 'Paid on', 'Txn ref'],
  'NH FORM LINKS': ['Form timestamp', 'WO ID', 'Stage', 'Linked by'],
};

function setup() {
  const ss = SpreadsheetApp.openById(BOOK);
  Object.keys(TABS).forEach(n => {
    if (ss.getSheetByName(n)) return;
    const sh = ss.insertSheet(n);
    sh.appendRow(TABS[n]);
    sh.setFrozenRows(1);
    sh.getRange('A:Q').setNumberFormat('@');
    const p = sh.protect().setDescription('App data: only Rohit');
    p.removeEditors(p.getEditors().filter(e => e.getEmail() !== OWNER));
    if (p.canDomainEdit()) p.setDomainEdit(false);
  });
  DriveApp.getRootFolder();
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x', { muteHttpExceptions: true });
}

function doGet() { return out_({ ok: true, app: 'New Hotel - Singalila Purchase' }); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(m) { throw new Error(m); }

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const u = auth_(req.idToken);
    const fn = { load: load_, readWO: readWO_, saveWO: saveWO_, raise: raise_, decide: decide_, paid: paid_, link: link_ }[req.action];
    if (!fn) fail_('Unknown action.');
    if (req.action === 'load' || req.action === 'readWO') return out_({ ok: true, data: fn(u, req) });
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { fn(u, req); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
    return out_({ ok: true, data: load_(u) });
  } catch (err) { return out_({ ok: false, error: err.message }); }
}

function auth_(token) {
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token || ''), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) fail_('SIGNIN');
  const t = JSON.parse(res.getContentText());
  const email = String(t.email || '').toLowerCase();
  if (t.aud !== CLIENT_ID || String(t.email_verified) !== 'true') fail_('SIGNIN');
  if (!USERS[email]) fail_(email + ' is not a user of this app.');
  return Object.assign({ email: email }, USERS[email]);
}

const tab_ = n => SpreadsheetApp.openById(BOOK).getSheetByName(n);
const rows_ = n => tab_(n).getDataRange().getDisplayValues().slice(1).map((r, i) => ({ r: r, row: i + 2 })).filter(x => x.r[0]);
const num_ = v => Number(String(v).replace(/[^\d.\-]/g, '')) || 0;
const now_ = () => Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MM-yyyy HH:mm');
const text_ = v => { const s = String(v == null ? '' : v).trim().slice(0, 500); return /^[=+]/.test(s) ? "'" + s : s; };

function file_(f) {
  if (!f) return '';
  const name = 'New Hotel Singalila - App Files';
  const it = DriveApp.getFoldersByName(name);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(name);
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(f.data), f.type, f.name));
  file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function state_() {
  const wos = rows_('NH WORK ORDERS').map(x => ({ id: x.r[0], no: x.r[3], date: x.r[4], vendor: x.r[5], type: x.r[6], desc: x.r[7], value: num_(x.r[8]), file: x.r[10], stages: JSON.parse(x.r[11] || '[]') }));
  const pays = rows_('NH PAYMENTS').map(x => ({ id: x.r[0], at: x.r[1], by: x.r[2], wo: x.r[3], stage: x.r[4], amount: num_(x.r[5]), payee: x.r[6], account: x.r[7], ifsc: x.r[8], desc: x.r[9], doc: x.r[10], status: x.r[11], decidedBy: x.r[12], decidedOn: x.r[13], remark: x.r[14], paidOn: x.r[15], ref: x.r[16], row: x.row }));
  const links = {};
  rows_('NH FORM LINKS').forEach(x => links[x.r[0]] = { wo: x.r[1], stage: x.r[2] });
  const sh = SpreadsheetApp.openById(PAY_BOOK).getSheetByName('Form Responses 1');
  const form = sh.getDataRange().getDisplayValues().slice(1).filter(r => r[0] && r[2]).map(r => Object.assign(
    { key: r[0], amount: num_(r[2]), date: r[3], payee: r[4], desc: r[7], ref: r[8], doc: r[13], status: r[25] || 'PENDING' }, links[r[0]] || { wo: '', stage: '' }));
  return { wos: wos, pays: pays, form: form };
}

function load_(u) {
  const s = state_();
  const sh = SpreadsheetApp.openById(BOOK).getSheetByName('FMS');
  const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues();
  let last = ids.length;
  while (last > 3 && !ids[last - 1][0]) last--;
  const fms = last > 3 ? sh.getRange(4, 1, last - 3, 32).getDisplayValues().filter(r => r[0]) : [];
  s.purchases = fms.map(r => ({ order: r[0], date: r[1], category: r[3], item: r[4], qty: r[5] + ' ' + r[6], approval: r[9], po: r[17], amount: num_(r[19]), received: r[26], invoice: r[28], vendor: r[31] }));
  s.user = u;
  return s;
}

// Money already asked for against a work order (app requests and linked Google Form payments).
function used_(s, wo, stage) {
  return s.pays.concat(s.form).filter(p => p.wo === wo && !/REJECT/i.test(p.status) && (stage === undefined || p.stage === stage))
    .reduce((t, p) => t + p.amount, 0);
}
function checkRoom_(s, woId, stage, amount) {
  const wo = s.wos.find(w => w.id === woId) || fail_('Work order not found.');
  const st = wo.stages.find(x => x.name === stage) || fail_('Payment stage not found.');
  if (used_(s, woId) + amount > wo.value + 0.5) fail_('This is more than the work order balance.');
  if (used_(s, woId, stage) + amount > st.amount + 0.5) fail_('This is more than the balance of this stage.');
}

function readWO_(u, req) {
  if (!u.raise) fail_('Not allowed.');
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) fail_('Auto-read is not set up yet. Please type the details.');
  const prompt = 'This is a work order for a hotel under construction. Read the work order number, date (dd-mm-yyyy), vendor, type of work (MEP, Interior, Civil or other), a short description, total value in rupees including tax, and the payment stages from the payment terms with the rupee amount of each.';
  const S = { type: 'STRING' }, N = { type: 'NUMBER' };
  const body = { contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: req.file.type, data: req.file.data } }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT',
      properties: { no: S, date: S, vendor: S, type: S, desc: S, value: N, stages: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: S, amount: N } } } } } } };
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) fail_('Auto-read failed. Please type the details.');
  return JSON.parse(JSON.parse(res.getContentText()).candidates[0].content.parts[0].text);
}

function saveWO_(u, req) {
  if (!u.raise) fail_('Not allowed.');
  const w = req.wo, value = num_(w.value);
  const stages = (w.stages || []).map(x => ({ name: text_(x.name), amount: num_(x.amount) })).filter(x => x.name && x.amount > 0);
  if (!w.vendor || !(value > 0) || !stages.length) fail_('Vendor, value and at least one payment stage are needed.');
  if (stages.reduce((t, x) => t + x.amount, 0) > value + 0.5) fail_('The stages add up to more than the work order value.');
  if (new Set(stages.map(x => x.name)).size !== stages.length) fail_('Two stages have the same name.');
  if (w.no && rows_('NH WORK ORDERS').some(x => x.r[3] === text_(w.no) && x.r[5].toLowerCase() === String(w.vendor).trim().toLowerCase())) fail_('This work order is already added.');
  tab_('NH WORK ORDERS').appendRow(['WO-' + Date.now(), now_(), u.email, text_(w.no), text_(w.date), text_(w.vendor), text_(w.type), text_(w.desc), String(value),
    stages.map(x => x.name + ': ' + x.amount).join('; '), file_(req.file), JSON.stringify(stages)]);
}

function raise_(u, req) {
  if (!u.raise) fail_('Not allowed.');
  const p = req.pay, amount = num_(p.amount);
  if (!(amount > 0) || !p.payee) fail_('Amount and beneficiary are needed.');
  checkRoom_(state_(), p.wo, p.stage, amount);
  tab_('NH PAYMENTS').appendRow(['PR-' + Date.now(), now_(), u.email, p.wo, p.stage, String(amount), text_(p.payee), text_(p.account),
    text_(p.ifsc).toUpperCase(), text_(p.desc), file_(req.file), 'PENDING', '', '', '', '', '']);
}

function pay_(id) { return state_().pays.find(p => p.id === id) || fail_('Request not found.'); }
function decide_(u, req) {
  if (!u.approve) fail_('Not allowed.');
  const p = pay_(req.id);
  if (p.status !== 'PENDING') fail_('This request is already ' + p.status.toLowerCase() + '.');
  if (!req.approve && !req.remark) fail_('Please give a reason for rejecting.');
  tab_('NH PAYMENTS').getRange(p.row, 12, 1, 4).setValues([[req.approve ? 'APPROVED' : 'REJECTED', u.email, now_(), text_(req.remark)]]);
}
function paid_(u, req) {
  if (!u.raise) fail_('Not allowed.');
  const p = pay_(req.id);
  if (p.status !== 'APPROVED') fail_('Only an approved request can be marked paid.');
  tab_('NH PAYMENTS').getRange(p.row, 12).setValue('PAID');
  tab_('NH PAYMENTS').getRange(p.row, 16, 1, 2).setValues([[now_(), text_(req.ref)]]);
}
function link_(u, req) {
  if (!u.raise) fail_('Not allowed.');
  const s = state_(), f = s.form.find(x => x.key === req.key) || fail_('Payment not found.');
  if (f.wo) fail_('Already linked.');
  checkRoom_(s, req.wo, req.stage, f.amount);
  tab_('NH FORM LINKS').appendRow([f.key, req.wo, req.stage, u.email]);
}
