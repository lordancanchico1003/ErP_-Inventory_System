"""Usage: python backup_to_sql.py hardware-store-backup.json
Makes data.sql, to be imported into MySQL AFTER schema.sql."""
import json, sys

TABLES = {
 "users": "id name username role salt hash photo bio created",
 "customers": "id name phone address notes created",
 "suppliers": "id name phone address notes created",
 "products": "id name code unit price opening_qty min_level order_qty notes created",
 "sales": "id receipt_no date time subtotal discount total payment_method customer_id customer_name cash_received change_given paid_now note cashier_id cashier_name status voided_by voided_at void_reason created",
 "sale_items": "sale_id product_id name unit qty price total",
 "income": "id date amount payment_method customer_id description sale_id created",
 "expenses": "id date category amount description created",
 "transactions": "id type party_id date amount description sale_id created",
 "loans": "id person type amount date description created",
 "loan_payments": "id loan_id date amount note created",
 "stock_moves": "id product_id type date qty note sale_id created",
 "messages": "id room user_id name role text date time created",
}

def key(col):
    if col == "change_given":
        return "change"
    head, *rest = col.split("_")
    return head + "".join(w.title() for w in rest)

def value(v):
    if v is None or v == "":
        return "NULL"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"

def insert(table, rec):
    cols = TABLES[table].split()
    vals = ",".join(value(rec.get(key(c))) for c in cols)
    return f"INSERT INTO {table} ({','.join(cols)}) VALUES ({vals});"

def main(path):
    with open(path, encoding="utf-8-sig") as f:
        d = json.load(f)
    if not isinstance(d, dict) or "settings" not in d:
        sys.exit("Dili ni backup file sa app.")
    customers = {c["id"] for c in d.get("customers", [])}
    products = {p["id"] for p in d.get("products", [])}
    out = ["SET NAMES utf8mb4;", "USE hardware_store;", "START TRANSACTION;"]
    s = d["settings"]
    for col in "shop_name owner_name phone address currency opening_balance last_backup receipt_footer last_receipt_no".split():
        if s.get(key(col)) not in (None, ""):
            out.append(f"UPDATE settings SET {col}={value(s[key(col)])} WHERE id=1;")
    for table in TABLES:
        if table in ("sale_items", "loan_payments"):
            continue
        rows = d.get("stockMoves" if table == "stock_moves" else table, [])
        for r in rows:
            if table == "stock_moves" and r.get("productId") not in products:
                continue
            if r.get("customerId") not in customers:
                r = {**r, "customerId": None}
            if table == "sales" and r.get("status") != "void":
                r = {**r, "status": "done"}
            if table == "income" and r.get("paymentMethod") != "credit":
                r = {**r, "paymentMethod": "cash"}
            out.append(insert(table, r))
            if table == "sales":
                out += [insert("sale_items", {**i, "saleId": r["id"]}) for i in r.get("items", [])]
            if table == "loans":
                out += [insert("loan_payments", {**p, "loanId": r["id"]}) for p in r.get("payments", [])]
    out.append("COMMIT;")
    with open("data.sql", "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    print("Nahimo ang data.sql")

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
