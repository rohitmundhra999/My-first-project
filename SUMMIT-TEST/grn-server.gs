// ----- GRN: every delivery is kept in the GRN tab; FMS RECEIVED is filled only when a line is complete or closed -----
const GRN_HEAD = ['Time', 'GRN No', 'Unit', 'PO', 'Vendor', 'Order No', 'FMS Row', 'Item', 'UOM', 'Ordered', 'Came now', 'Rejected', 'Reason', 'Total accepted', 'Balance', 'Challan No', 'Challan Date', 'Expiry', 'Closed', 'Challan photo', 'By'];

function grnSheet_() {
  let sh = book_().getSheetByName('GRN');
  if (sh) return sh;
  sh = book_().insertSheet('GRN', book_().getNumSheets());
  sh.getRange(1, 1, 1, GRN_HEAD.length).setValues([GRN_HEAD]).setFontWeight('bold');
  sh.setFrozenRows(1);
  const p = sh.protect();
  p.removeEditors(p.getEditors());
  if (p.canDomainEdit()) p.setDomainEdit(false);
  return sh;
}

/** Quantity already accepted per "orderNo|PO" (the last GRN row of a line holds its running total). */
function grnGot_() {
  const sh = book_().getSheetByName('GRN'), got = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues().forEach(r => {
    got[String(r[5]).trim() + '|' + String(r[3]).trim().toUpperCase()] = Number(r[13]) || 0;
  });
  return { got: got };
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
