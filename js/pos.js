/* pos.js - Point of Sale (cash counter) for cashiers and staff.

   One sale here does everything in one step:
   - makes a receipt (Store.data.sales)
   - adds an Income record (cash or credit) -> shows in Dashboard, Cash Book and Reports
   - takes the sold goods out of Stock (stock "out" moves)
   - for a credit sale, adds the amount to the customer's account (and a payment if part was paid now)
   Every record made by a sale carries the same saleId, so "Void" can undo all of it together. */

App.pages.pos = {
  title: "POS / Sales Counter",
  cart: [], // [{ productId, qty }] - kept while the user moves to another page

  isCashier() { return !!Auth.user && Auth.user.role === "cashier"; },

  render(el) {
    this.el = el;
    const today = todayISO();
    el.innerHTML = `
      <div class="page-head no-print"><h1>POS / Sales Counter</h1>
        <span class="muted">Served by: ${esc(Auth.user.name)} | ${fmtDate(today)}</span></div>
      <div class="pos-layout no-print">
        <div class="pos-left">
          <div class="card">
            <label>Find product (name or code)
              <input type="search" data-q placeholder="Type a name, or scan / type the code and press Enter" autocomplete="off"></label>
            <div class="pos-grid" data-products></div>
          </div>
        </div>
        <div class="pos-right">
          <form data-form class="card pos-cart" novalidate>
            <h2>Current Sale</h2>
            <div data-cart></div>
            <div class="form-stack pos-pay">
              <label>Payment Type
                <select name="method"><option value="cash">Cash</option><option value="credit">Credit (customer pays later)</option></select></label>
              <label>Discount (optional)
                <input type="number" name="discount" min="0" step="any" inputmode="decimal" placeholder="0"></label>
              <div data-cash-box>
                <label>Cash Received
                  <input type="number" name="received" min="0" step="any" inputmode="decimal" placeholder="0"></label>
                <button type="button" class="btn btn-small" data-exact>Exact amount</button>
              </div>
              <div data-credit-box hidden>
                <label>Customer
                  <select name="customerId"></select></label>
                <button type="button" class="btn btn-small" data-newcust>+ New Customer</button>
                <label>Paid now (optional)
                  <input type="number" name="paidNow" min="0" step="any" inputmode="decimal" placeholder="0"></label>
              </div>
              <label>Note (optional)<input type="text" name="note"></label>
            </div>
            <div class="pos-totals" data-totals></div>
            <p class="form-error" role="alert" hidden></p>
            <div class="btn-row">
              <button type="submit" class="btn btn-success pos-done" data-done>Complete Sale</button>
              <button type="button" class="btn" data-clear>Clear</button>
            </div>
          </form>
        </div>
      </div>
      <div class="card no-print">
        <h2>Receipts</h2>
        <div class="filters"><label>Date<input type="date" data-hdate value="${today}"></label></div>
        <div data-history></div>
      </div>`;

    this.form = $("[data-form]", el);
    this.fillCustomers();
    this.drawProducts();
    this.update();
    this.drawHistory();

    const q = $("[data-q]", el);
    q.addEventListener("input", () => this.drawProducts());
    q.addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      this.addFromSearch(q);
    });
    $("[data-products]", el).addEventListener("click", e => {
      const b = e.target.closest("[data-pid]");
      if (b) this.addToCart(b.dataset.pid);
    });

    const cart = $("[data-cart]", el);
    cart.addEventListener("click", e => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const line = this.cart.find(c => c.productId === b.dataset.id);
      if (!line) return;
      if (b.dataset.act === "plus") this.setQty(line.productId, line.qty + 1);
      if (b.dataset.act === "minus") this.setQty(line.productId, line.qty - 1);
      if (b.dataset.act === "remove") this.setQty(line.productId, 0);
    });
    cart.addEventListener("change", e => {
      const i = e.target.closest("[data-qty]");
      if (i) this.setQty(i.dataset.qty, Number(i.value));
    });

    const f = this.form.elements;
    f.method.addEventListener("change", () => this.toggleMethod());
    ["discount", "received", "paidNow"].forEach(n => f[n].addEventListener("input", () => this.drawTotals()));
    $("[data-exact]", el).addEventListener("click", () => { f.received.value = this.totals().total || ""; this.drawTotals(); });
    $("[data-newcust]", el).addEventListener("click", () => this.newCustomer());
    $("[data-clear]", el).addEventListener("click", () => this.clearSale());
    this.form.addEventListener("submit", e => { e.preventDefault(); this.complete(); });
    $("[data-hdate]", el).addEventListener("input", () => this.drawHistory());
    $("[data-history]", el).addEventListener("click", e => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      if (b.dataset.act === "reprint") this.showReceipt(Store.find("sales", b.dataset.id));
      if (b.dataset.act === "void") this.voidSale(b.dataset.id);
    });
    q.focus();
  },

  /* ---------- products ---------- */

  drawProducts() {
    const q = $("[data-q]", this.el).value;
    const all = Store.list("products");
    const box = $("[data-products]", this.el);
    if (!all.length) {
      box.innerHTML = `<p class="empty">No products yet. The owner or staff must add products (with a selling price) on the Stock page.</p>`;
      return;
    }
    const rows = all.filter(p => matches(q, [p.name, p.code, p.unit])).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60);
    if (!rows.length) { box.innerHTML = `<p class="empty">No product found.</p>`; return; }
    box.innerHTML = rows.map(p => {
      const left = Calc.stockOf(p.id).remaining;
      const off = left <= 0 || !(p.price > 0);
      return `<button type="button" class="pos-item${off ? " off" : ""}" data-pid="${p.id}">
        <strong>${esc(p.name)}</strong>
        <span>${p.price > 0 ? money(p.price) + " / " + esc(p.unit) : "No price set"}</span>
        <small>${left <= 0 ? "Out of stock" : fmtQty(left) + " " + esc(p.unit) + " left"}</small></button>`;
    }).join("");
  },

  addFromSearch(input) {
    const text = input.value.trim().toLowerCase();
    if (!text) return;
    const all = Store.list("products");
    let hit = all.find(p => p.code && p.code.toLowerCase() === text);
    if (!hit) {
      const found = all.filter(p => matches(text, [p.name, p.code]));
      if (found.length === 1) hit = found[0];
    }
    if (!hit) { UI.toast("No single product matches. Pick one from the list.", "error"); return; }
    this.addToCart(hit.id);
    input.value = "";
    this.drawProducts();
  },

  addToCart(pid) {
    const p = Store.find("products", pid);
    if (!p) return;
    if (!(p.price > 0)) { UI.toast(p.name + " has no selling price. Ask the owner to set it on the Stock page.", "error"); return; }
    const line = this.cart.find(c => c.productId === pid);
    this.setQty(pid, line ? line.qty + 1 : 1);
  },

  setQty(pid, qty) {
    qty = round3(qty);
    const p = Store.find("products", pid);
    this.cart = this.cart.filter(c => c.productId !== pid);
    if (p && qty > 0) {
      const left = Calc.stockOf(pid).remaining;
      if (left <= 0) UI.toast(p.name + " is out of stock.", "error");
      else {
        if (qty > left) { qty = left; UI.toast("Only " + fmtQty(left) + " " + p.unit + " of " + p.name + " in store.", "error"); }
        this.cart.push({ productId: pid, qty });
      }
    }
    this.update();
  },

  /* ---------- cart and totals ---------- */

  lines() {
    this.cart = this.cart.filter(c => Store.find("products", c.productId));
    return this.cart.map(c => {
      const p = Store.find("products", c.productId);
      return { p, qty: c.qty, price: p.price, total: round2(c.qty * p.price) };
    });
  },

  totals() {
    const subtotal = round2(this.lines().reduce((s, l) => s + l.total, 0));
    let discount = Number(this.form.elements.discount.value) || 0;
    if (discount < 0) discount = 0;
    if (discount > subtotal) discount = subtotal;
    discount = round2(discount);
    return { subtotal, discount, total: round2(subtotal - discount) };
  },

  update() {
    const lines = this.lines();
    $("[data-cart]", this.el).innerHTML = lines.length ? `<div class="table-wrap"><table class="pos-table">
      <thead><tr><th>Item</th><th>Qty</th><th class="num">Total</th><th></th></tr></thead>
      <tbody>${lines.map(l => `<tr>
        <td><strong>${esc(l.p.name)}</strong><br><small class="muted">${money(l.price)} / ${esc(l.p.unit)}</small></td>
        <td class="pos-qty"><button type="button" class="btn btn-small" data-act="minus" data-id="${l.p.id}">&minus;</button>
          <input type="number" min="0" step="any" value="${l.qty}" data-qty="${l.p.id}" aria-label="Quantity">
          <button type="button" class="btn btn-small" data-act="plus" data-id="${l.p.id}">+</button></td>
        <td class="num">${money(l.total)}</td>
        <td><button type="button" class="btn btn-small btn-danger-outline" data-act="remove" data-id="${l.p.id}" aria-label="Remove">&times;</button></td>
        </tr>`).join("")}</tbody></table></div>` : `<p class="empty">No items yet. Tap a product or scan a code.</p>`;
    this.drawTotals();
    this.drawProducts();
  },

  drawTotals() {
    const t = this.totals();
    const f = this.form.elements;
    const credit = f.method.value === "credit";
    let extra = "";
    if (!credit) {
      const received = Number(f.received.value) || 0;
      extra = received >= t.total && t.total > 0
        ? `<div class="pos-row"><span>Change to give</span><strong>${money(round2(received - t.total))}</strong></div>`
        : (received > 0 ? `<div class="pos-row pos-short"><span>Still needed</span><strong>${money(round2(t.total - received))}</strong></div>` : "");
    } else {
      const paid = Math.min(Number(f.paidNow.value) || 0, t.total);
      extra = `<div class="pos-row"><span>Added to customer account</span><strong>${money(round2(t.total - paid))}</strong></div>`;
    }
    $("[data-totals]", this.el).innerHTML = `
      <div class="pos-row"><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
      ${t.discount ? `<div class="pos-row"><span>Discount</span><span>&minus; ${money(t.discount)}</span></div>` : ""}
      <div class="pos-row pos-grand"><span>TOTAL</span><strong>${money(t.total)}</strong></div>${extra}`;
  },

  toggleMethod() {
    const credit = this.form.elements.method.value === "credit";
    $("[data-cash-box]", this.el).hidden = credit;
    $("[data-credit-box]", this.el).hidden = !credit;
    this.drawTotals();
  },

  fillCustomers(selectId) {
    const sel = this.form.elements.customerId;
    const list = Store.list("customers").slice().sort((a, b) => a.name.localeCompare(b.name));
    sel.innerHTML = `<option value="">- Choose customer -</option>` +
      list.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
    if (selectId) sel.value = selectId;
  },

  async newCustomer() {
    const v = await UI.form({ title: "Add Customer", fields: [
      { name: "name", label: "Customer Name", required: true },
      { name: "phone", label: "Phone", type: "tel" },
      { name: "address", label: "Address" }
    ] });
    if (!v) return;
    const c = Store.add("customers", { name: v.name, phone: v.phone, address: v.address, notes: "" });
    this.fillCustomers(c.id);
    UI.toast("Customer saved successfully.");
  },

  clearSale() {
    this.cart = [];
    this.form.reset();
    this.toggleMethod();
    $(".form-error", this.form).hidden = true;
    this.update();
  },

  /* ---------- completing a sale ---------- */

  async complete() {
    const error = $(".form-error", this.form);
    const fail = m => { error.textContent = m; error.hidden = false; };
    error.hidden = true;
    const lines = this.lines();
    if (!lines.length) return fail("The cart is empty.");
    for (const l of lines) {
      const left = Calc.stockOf(l.p.id).remaining;
      if (l.qty > left + 0.0005) return fail(l.p.name + ": only " + fmtQty(left) + " " + l.p.unit + " in store.");
      if (!(l.price > 0)) return fail(l.p.name + " has no selling price.");
    }
    const t = this.totals();
    if (!(t.total > 0)) return fail("The total must be more than zero.");

    const f = this.form.elements;
    const credit = f.method.value === "credit";
    let received = 0, change = 0, paidNow = 0, customer = null;
    if (credit) {
      customer = Store.find("customers", f.customerId.value);
      if (!customer) return fail("Please choose the customer who will pay later.");
      paidNow = round2(Number(f.paidNow.value) || 0);
      if (paidNow < 0 || paidNow > t.total + 0.001) return fail("The amount paid now cannot be more than the total.");
      received = paidNow;
    } else {
      received = round2(Number(f.received.value) || 0);
      if (received < t.total - 0.001) return fail("Cash received (" + money(received) + ") is less than the total (" + money(t.total) + ").");
      change = round2(received - t.total);
    }

    const settings = Store.data.settings;
    settings.lastReceiptNo = (settings.lastReceiptNo || 0) + 1;
    const receiptNo = String(settings.lastReceiptNo).padStart(5, "0");
    const saleId = Store.newId("sales");
    const date = todayISO();
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const sale = {
      id: saleId, receiptNo, date, time,
      items: lines.map(l => ({ productId: l.p.id, name: l.p.name, unit: l.p.unit, qty: l.qty, price: l.price, total: l.total })),
      subtotal: t.subtotal, discount: t.discount, total: t.total,
      paymentMethod: credit ? "credit" : "cash",
      customerId: credit ? customer.id : "", customerName: credit ? customer.name : "",
      cashReceived: received, change, paidNow: credit ? paidNow : t.total,
      note: f.note.value.trim(), cashierId: Auth.user.id, cashierName: Auth.user.name, status: "done"
    };
    const records = [["sales", sale]];
    records.push(["income", { date, amount: t.total, paymentMethod: credit ? "credit" : "cash", customerId: sale.customerId,
      description: "POS Receipt #" + receiptNo + (sale.note ? " - " + sale.note : ""), saleId }]);
    if (credit && paidNow > 0) {
      records.push(["transactions", { type: "customer_payment", partyId: customer.id, date, amount: paidNow,
        description: "Paid at POS Receipt #" + receiptNo, saleId }]);
    }
    lines.forEach(l => records.push(["stockMoves", { productId: l.p.id, type: "out", date, qty: round3(l.qty),
      note: "POS Receipt #" + receiptNo, saleId }]));
    Store.addMany(records);

    UI.toast("Sale completed. Receipt #" + receiptNo);
    this.clearSale();
    this.drawHistory();
    this.showReceipt(sale);
    $("[data-q]", this.el).focus();
  },

  /* ---------- receipt ---------- */

  receiptHTML(s) {
    const st = Store.data.settings;
    const contact = [st.address, st.phone ? "Phone: " + st.phone : ""].filter(Boolean);
    const credit = s.paymentMethod === "credit";
    return `<div class="receipt">
      <div class="rc-shop">${esc(st.shopName)}</div>
      ${contact.map(l => `<div class="rc-center">${esc(l)}</div>`).join("")}
      <div class="rc-rule"></div>
      ${s.status === "void" ? `<div class="rc-void">*** VOID ***</div>` : ""}
      <div class="rc-row"><span>Receipt #${esc(s.receiptNo)}</span><span>${fmtDate(s.date)} ${esc(s.time)}</span></div>
      <div class="rc-row"><span>Served by: ${esc(s.cashierName)}</span><span>${credit ? "CREDIT" : "CASH"}</span></div>
      ${s.customerName ? `<div>Customer: ${esc(s.customerName)}</div>` : ""}
      <div class="rc-rule"></div>
      ${s.items.map(i => `<div class="rc-item"><div>${esc(i.name)}</div>
        <div class="rc-row rc-sub"><span>${fmtQty(i.qty)} ${esc(i.unit)} x ${money(i.price)}</span><span>${money(i.total)}</span></div></div>`).join("")}
      <div class="rc-rule"></div>
      <div class="rc-row"><span>Subtotal</span><span>${money(s.subtotal)}</span></div>
      ${s.discount ? `<div class="rc-row"><span>Discount</span><span>-${money(s.discount)}</span></div>` : ""}
      <div class="rc-row rc-total"><span>TOTAL</span><span>${money(s.total)}</span></div>
      ${credit
        ? `<div class="rc-row"><span>Paid now</span><span>${money(s.paidNow)}</span></div>
           <div class="rc-row"><span>Added to account</span><span>${money(round2(s.total - s.paidNow))}</span></div>`
        : `<div class="rc-row"><span>Cash received</span><span>${money(s.cashReceived)}</span></div>
           <div class="rc-row"><span>Change</span><span>${money(s.change)}</span></div>`}
      ${s.note ? `<div class="rc-rule"></div><div>Note: ${esc(s.note)}</div>` : ""}
      <div class="rc-rule"></div>
      <div class="rc-center">${esc(st.receiptFooter || "")}</div>
    </div>`;
  },

  showReceipt(sale) {
    if (!sale) return;
    const dlg = UI.dialog(`<h3>Receipt #${esc(sale.receiptNo)}</h3>
      <div class="receipt-preview">${this.receiptHTML(sale)}</div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-close>Close</button>
        <button type="button" class="btn btn-primary" data-print>Print Receipt</button></div>`);
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    $("[data-print]", dlg).addEventListener("click", () => this.printReceipt(sale));
  },

  /* Prints only the receipt, on a narrow (80 mm) paper size. */
  printReceipt(sale) {
    let area = $("#receipt-area");
    if (!area) { area = document.createElement("div"); area.id = "receipt-area"; document.body.appendChild(area); }
    area.innerHTML = this.receiptHTML(sale);
    const style = document.createElement("style");
    style.textContent = "@page { size: 80mm auto; margin: 3mm; }";
    document.head.appendChild(style);
    document.body.classList.add("printing-receipt");
    const done = () => {
      document.body.classList.remove("printing-receipt");
      area.innerHTML = "";
      style.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  },

  /* ---------- receipt list and void ---------- */

  drawHistory() {
    const date = $("[data-hdate]", this.el).value;
    const rows = Store.list("sales").filter(s => !date || s.date === date)
      .sort((a, b) => (b.created || 0) - (a.created || 0));
    const box = $("[data-history]", this.el);
    if (!rows.length) { box.innerHTML = `<p class="empty">No receipts for this date.</p>`; return; }
    const good = rows.filter(s => s.status !== "void");
    const total = round2(good.reduce((sum, s) => sum + s.total, 0));
    const canVoid = !this.isCashier();
    box.innerHTML = `<div class="table-wrap"><table>
      <thead><tr><th>Receipt</th><th>Time</th><th>Items</th><th>Payment</th><th>Served by</th><th class="num">Total</th><th></th></tr></thead>
      <tbody>${rows.map(s => `<tr${s.status === "void" ? ' class="muted-row"' : ""}>
        <td>#${esc(s.receiptNo)}${s.status === "void" ? ` <span class="badge badge-out">VOID</span>` : ""}
          ${s.customerName ? `<br><small class="muted">${esc(s.customerName)}</small>` : ""}</td>
        <td>${esc(s.time)}</td><td>${s.items.length}</td>
        <td><span class="badge ${s.paymentMethod === "credit" ? "badge-credit" : "badge-in"}">${s.paymentMethod === "credit" ? "Credit" : "Cash"}</span></td>
        <td>${esc(s.cashierName)}</td><td class="num">${money(s.total)}</td>
        <td class="actions"><button class="btn btn-small" data-act="reprint" data-id="${s.id}">Reprint</button>
          ${canVoid && s.status !== "void" ? `<button class="btn btn-small btn-danger-outline" data-act="void" data-id="${s.id}">Void</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="list-total">${good.length} receipt${good.length === 1 ? "" : "s"} | Total sales: <strong>${money(total)}</strong></p>`;
  },

  async voidSale(id) {
    const s = Store.find("sales", id);
    if (!s || s.status === "void" || this.isCashier()) return;
    const v = await UI.form({
      title: "Void Receipt #" + s.receiptNo,
      intro: "This cancels the receipt, puts the goods back in stock, and removes the sale from the cash book and the customer account.",
      submitText: "Void Receipt",
      fields: [{ name: "reason", label: "Reason", required: true }]
    });
    if (!v) return;
    ["income", "transactions", "stockMoves"].forEach(c => {
      Store.data[c] = Store.data[c].filter(r => r.saleId !== id);
    });
    Object.assign(s, { status: "void", voidedBy: Auth.user.name, voidedAt: new Date().toISOString(), voidReason: v.reason });
    Store.save();
    UI.toast("Receipt voided.");
    this.update();
    this.drawHistory();
  }
};
