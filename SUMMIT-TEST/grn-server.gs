// ----- GRN: every delivery is kept in the GRN tab; FMS RECEIVED is filled only when a line is complete or closed -----
const GRN_HEAD = ['Time', 'GRN No', 'Unit', 'PO', 'Vendor', 'Order No', 'FMS Row', 'Item', 'UOM', 'Ordered', 'Came now', 'Rejected', 'Reason', 'Total accepted', 'Balance', 'Challan No', 'Challan Date', 'Expiry', 'Closed', 'Challan photo', 'By'];

function grnTab_(name, head) {
  let sh = book_().getSheetByName(name);
  if (sh) return sh;
  sh = book_().insertSheet(name, book_().getNumSheets());
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sh.setFrozenRows(1);
  const p = sh.protect();
  p.removeEditors(p.getEditors());
  if (p.canDomainEdit()) p.setDomainEdit(false);
  return sh;
}
const grnSheet_ = () => grnTab_('GRN', GRN_HEAD);

/** Bills uploaded so far for the given POs (first one in INVOICES, later ones in GRN BILLS). */
function grnBills_(pos) {
  const bills = {};
  [STORE_CFG.INVOICES, 'GRN BILLS'].forEach(t => {
    const sh = book_().getSheetByName(t);
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().forEach(r => {
      const k = String(r[0]).trim().toUpperCase();
      if (pos.has(k)) (bills[k] = bills[k] || []).push({ n: String(r[4]), a: Number(r[3]) || 0, l: String(r[1]) });
    });
  });
  return bills;
}

/** Quantity already accepted per "orderNo|PO" (the last GRN row of a line holds its running total). */
function grnGot_() {
  const sh = book_().getSheetByName('GRN'), got = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues().forEach(r => {
    got[String(r[5]).trim() + '|' + String(r[3]).trim().toUpperCase()] = Number(r[13]) || 0;
  });
  return { got: got, bills: grnBills_(new Set(Object.keys(got).map(k => k.split('|')[1]))) };
}

/** One delivery: came now / rejected per line. Also "balance not coming" to close a line. */
function storeReceive_(user, req) {
  const items = cleanItems_(req.items);
  const text = s => String(s || '').trim().slice(0, 100).replace(/^[=+@-]/, "'$&");
  let photo = '';
  if (req.photo) {
    checkFile_(req.photo, ['image/jpeg', 'image/png'], 5 * 1048576, 'Challan photo');
    photo = saveUpload_(req.photo, 'GRN challans', 'Challan ' + String(req.challanNo || '').slice(0, 40) + ' ' + Date.now());
  }
  const done = [], skipped = [], got = [];
  let no = '';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = fms_(), g = grnSheet_(), prev = grnGot_().got, now = new Date(), rows = [];
    no = 'GRN-' + ('000' + g.getLastRow()).slice(-4);
    items.forEach((it, i) => {
      const x = req.items[i], skip = why => skipped.push({ orderNo: it.orderNo, why: why });
      const r = sh.getRange(it.row, 1, 1, SCOL.LAST).getValues()[0];
      const unit = String(r[COL.UNIT - 1]).trim(), po = String(r[SCOL.PO - 1]).trim();
      if (String(r[COL.ORDER - 1]).trim() !== it.orderNo) return skip('Line moved in the sheet. Refresh and try again.');
      if (!user.isHO) checkUnit_(user, unit);
      if (String(r[COL.APPROVAL - 1]).trim() !== 'Approved') return skip('Not approved.');
      if (!po) return skip('No PO yet.');
      if (r[SCOL.RECEIVED - 1] !== '') return skip('Already received (' + r[SCOL.RECEIVED - 1] + ').');
      const came = it.qty || 0, rej = Number(x.rej) || 0, close = !!x.close;
      if (came > 99999 || !(rej >= 0 && rej <= 99999) || (!came && !rej && !close)) return skip('Enter the quantity (up to 99999).');
      const key = it.orderNo + '|' + po.toUpperCase(), ordered = Number(r[COL.APPR_QTY - 1]) || Number(r[COL.QTY - 1]) || 0;
      const total = Math.round(((prev[key] || 0) + came) * 1000) / 1000;
      if (close && !total) return skip('Nothing has come yet, so cancel the PO instead.');
      const full = close || (total > 0 && total >= ordered);
      rows.push([now, no, unit, po, String(r[SCOL.VENDOR - 1]).trim(), it.orderNo, it.row, String(r[COL.ITEM - 1]), String(r[COL.UOM - 1]), ordered, came, rej, text(x.why),
        total, full ? 0 : Math.round((ordered - total) * 1000) / 1000, text(req.challanNo), text(req.challanDate), text(x.exp), close ? 'YES' : '', photo, user.email]);
      prev[key] = total;
      done.push(it.orderNo + ' +' + came);
      if (full) {
        sh.getRange(it.row, SCOL.RECEIVED).setValue(total);
        got.push({ row: it.row, qty: total, unit: unit });
      }
    });
    if (rows.length) g.getRange(g.getLastRow() + 1, 1, rows.length, GRN_HEAD.length).setValues(rows);
    if (done.length) log_(user, 'RECEIVED', no + ': ' + done.join(', '), '');
  } finally { lock.releaseLock(); }
  if (got.length) {
    try { got.forEach(g => patchStore_(g.unit, ls => ls.forEach(l => { if (l.row === g.row) l.rcv = g.qty; }))); } catch (e) { console.warn(e); }
    scheduleRefresh_();
  }
  return { received: done.length, skipped: skipped, grn: no };
}

/** Invoice upload (also for a part delivery). */
function storeInvoice_(user, req) {
  const po = String(req.po || '').trim();
  const invNo = String(req.invoiceNo || '').trim();
  const amount = Number(String(req.amount || '').replace(/[^0-9.]/g, ''));
  const dm = String(req.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!po) throw appError_('BAD_REQUEST', 'Choose the PO.');
  if (!invNo || invNo.length > 40) throw appError_('BAD_REQUEST', 'Enter the invoice number.');
  if (!dm) throw appError_('BAD_REQUEST', 'Enter the invoice date.');
  if (!(amount > 0) || amount > 1e9) throw appError_('BAD_REQUEST', 'Enter the invoice total amount.');
  const invDate = new Date(+dm[1], +dm[2] - 1, +dm[3]);
  if (invDate.getTime() > Date.now() + 86400000) throw appError_('BAD_REQUEST', 'The invoice date is in the future.');
  checkFile_(req.file, ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], STORE_CFG.MAX_FILE, 'Invoice file');

  // Check the PO against the sheet itself: every line of it must belong to a unit this person may work on.
  const sh = fms_();
  const n = sh.getLastRow() - CFG.FIRST_ROW + 1;
  const units = n > 0 ? sh.getRange(CFG.FIRST_ROW, COL.UNIT, n, 1).getValues() : [];
  const pos = n > 0 ? sh.getRange(CFG.FIRST_ROW, SCOL.PO, n, 1).getValues() : [];
  const rcv = n > 0 ? sh.getRange(CFG.FIRST_ROW, SCOL.RECEIVED, n, 1).getValues() : [];
  const key = po.toUpperCase();
  let lines = 0, received = 0, unit = '';
  pos.forEach((p, i) => {
    if (String(p[0]).trim().toUpperCase() !== key) return;
    unit = user.isHO ? (storeMetaData_().units.find(k => normU_(k) === normU_(units[i][0])) || String(units[i][0]).trim()) : checkUnit_(user, units[i][0]);   // HO may upload for any unit
    lines++;
    if (rcv[i][0] !== '') received++;
  });
  if (!lines) throw appError_('BAD_REQUEST', 'PO ' + po + ' was not found in FMS.');
  if (!received) received = Object.keys(grnGot_().got).filter(k => k.split('|')[1] === key).length;   // part delivery (GRN)
  if (!received) throw appError_('BAD_REQUEST', 'Mark the material of PO ' + po + ' as received first.');
  const inv = book_().getSheetByName(STORE_CFG.INVOICES);
  if (!inv) throw appError_('SETUP', 'Tab ' + STORE_CFG.INVOICES + ' not found.');
  // FMS takes one invoice per PO: a later bill of a part delivery is kept in the GRN BILLS tab
  const billed = grnBills_(new Set([key]))[key] || [];
  if (billed.some(x => x.n.trim().toUpperCase() === invNo.toUpperCase())) throw appError_('BAD_REQUEST', 'Bill ' + invNo + ' of PO ' + po + ' is already uploaded.');
  if (billed.length && !req.extra) throw appError_('BAD_REQUEST', 'An invoice for PO ' + po + ' is already uploaded.');
  const first = !billed.length;

  const link = saveUpload_(req.file, 'Invoices', po + ' ' + invNo);
  withLock_(() => {
    const to = first ? inv : grnTab_('GRN BILLS', ['P.O NUMBER', 'BILL', 'Timestamp', 'AMOUNT', 'BILL NUMBER', 'BILL DATE']);
    const at = lastFilled_(to, 1) + 1;
    to.getRange(at, 1, 1, 6).setValues([[po, link, new Date(), amount, invNo, invDate]]);
    log_(user, 'INVOICE', po, unit + ': invoice ' + invNo + ', ₹' + amount + ' (' + received + ' of ' + lines + ' lines received)');
  });
  if (first) {
  const today = Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd');
  try { patchStore_(unit, (ls, d) => { ls.forEach(l => { if (l.po && l.po.toUpperCase() === key && l.rcv !== '') l.inv = 'done'; }); (d.ivl = d.ivl || {})[po] = { n: invNo, d: dm[0], a: amount, l: link, t: today }; }); } catch (e) { console.warn(e); }
  try { invoiceRepPatch_(po, link, amount, invNo, dm[0]); } catch (e) { console.warn('Invoices report patch: ' + e); }
  }
  scheduleRefresh_();
  return { uploaded: true, po: po, link: link };
}
