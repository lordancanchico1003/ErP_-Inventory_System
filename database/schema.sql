-- Hardware Store Cash Book : MySQL 8 / MariaDB (XAMPP)
-- PASIDAAN: papason ug usbon niini ang tanang table sa hardware_store.
CREATE DATABASE IF NOT EXISTS hardware_store CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE hardware_store;
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS settings, users, customers, suppliers, products, sales, sale_items, income,
  expenses, transactions, loans, loan_payments, stock_moves, messages;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE settings (
  id TINYINT PRIMARY KEY, shop_name VARCHAR(150) NOT NULL DEFAULT 'Hardware Store', owner_name VARCHAR(150),
  phone VARCHAR(50), address VARCHAR(255), currency VARCHAR(8) NOT NULL DEFAULT '₱',
  opening_balance DECIMAL(14,2) NOT NULL DEFAULT 0, last_backup VARCHAR(40), receipt_footer VARCHAR(255),
  last_receipt_no INT NOT NULL DEFAULT 0) ENGINE=InnoDB;

CREATE TABLE users (
  id VARCHAR(64) PRIMARY KEY, name VARCHAR(150) NOT NULL, username VARCHAR(100) NOT NULL UNIQUE,
  role ENUM('owner','staff','cashier') NOT NULL, salt VARCHAR(255) NOT NULL, hash VARCHAR(255) NOT NULL,
  photo MEDIUMTEXT, bio VARCHAR(300), created BIGINT) ENGINE=InnoDB;

CREATE TABLE customers (id VARCHAR(64) PRIMARY KEY, name VARCHAR(150) NOT NULL, phone VARCHAR(50),
  address VARCHAR(255), notes TEXT, created BIGINT) ENGINE=InnoDB;
CREATE TABLE suppliers LIKE customers;

CREATE TABLE products (
  id VARCHAR(64) PRIMARY KEY, name VARCHAR(200) NOT NULL, code VARCHAR(100), unit VARCHAR(30),
  price DECIMAL(14,2) NOT NULL DEFAULT 0, opening_qty DECIMAL(14,3) NOT NULL DEFAULT 0,
  min_level DECIMAL(14,3) NOT NULL DEFAULT 0, order_qty DECIMAL(14,3) NOT NULL DEFAULT 0,
  notes TEXT, created BIGINT) ENGINE=InnoDB;

CREATE TABLE sales (
  id VARCHAR(64) PRIMARY KEY, receipt_no VARCHAR(20) NOT NULL, date DATE NOT NULL, time VARCHAR(20),
  subtotal DECIMAL(14,2), discount DECIMAL(14,2), total DECIMAL(14,2) NOT NULL, payment_method VARCHAR(10),
  customer_id VARCHAR(64), customer_name VARCHAR(150), cash_received DECIMAL(14,2), change_given DECIMAL(14,2),
  paid_now DECIMAL(14,2), note TEXT, cashier_id VARCHAR(64), cashier_name VARCHAR(150),
  status ENUM('done','void') NOT NULL DEFAULT 'done', voided_by VARCHAR(150), voided_at VARCHAR(40),
  void_reason TEXT, created BIGINT,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL) ENGINE=InnoDB;

CREATE TABLE sale_items (
  id INT AUTO_INCREMENT PRIMARY KEY, sale_id VARCHAR(64) NOT NULL, product_id VARCHAR(64),
  name VARCHAR(200) NOT NULL, unit VARCHAR(30), qty DECIMAL(14,3) NOT NULL, price DECIMAL(14,2) NOT NULL,
  total DECIMAL(14,2) NOT NULL, FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE) ENGINE=InnoDB;

CREATE TABLE income (
  id VARCHAR(64) PRIMARY KEY, date DATE NOT NULL, amount DECIMAL(14,2) NOT NULL,
  payment_method ENUM('cash','credit') NOT NULL, customer_id VARCHAR(64), description TEXT,
  sale_id VARCHAR(64), created BIGINT, INDEX (date),
  FOREIGN KEY (customer_id) REFERENCES customers(id)) ENGINE=InnoDB;

CREATE TABLE expenses (
  id VARCHAR(64) PRIMARY KEY, date DATE NOT NULL, category VARCHAR(50) NOT NULL,
  amount DECIMAL(14,2) NOT NULL, description TEXT, created BIGINT, INDEX (date)) ENGINE=InnoDB;

-- party_id = customer o supplier, depende sa type
CREATE TABLE transactions (
  id VARCHAR(64) PRIMARY KEY, type ENUM('customer_payment','supplier_bill','supplier_payment') NOT NULL,
  party_id VARCHAR(64) NOT NULL, date DATE NOT NULL, amount DECIMAL(14,2) NOT NULL, description TEXT,
  sale_id VARCHAR(64), created BIGINT, INDEX (party_id)) ENGINE=InnoDB;

CREATE TABLE loans (
  id VARCHAR(64) PRIMARY KEY, person VARCHAR(150) NOT NULL, type ENUM('borrowed','given') NOT NULL,
  amount DECIMAL(14,2) NOT NULL, date DATE NOT NULL, description TEXT, created BIGINT) ENGINE=InnoDB;

CREATE TABLE loan_payments (
  id VARCHAR(64) PRIMARY KEY, loan_id VARCHAR(64) NOT NULL, date DATE NOT NULL, amount DECIMAL(14,2) NOT NULL,
  note TEXT, created BIGINT, FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE) ENGINE=InnoDB;

CREATE TABLE stock_moves (
  id VARCHAR(64) PRIMARY KEY, product_id VARCHAR(64) NOT NULL, type ENUM('in','out') NOT NULL,
  date DATE NOT NULL, qty DECIMAL(14,3) NOT NULL, note TEXT, sale_id VARCHAR(64), created BIGINT,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE) ENGINE=InnoDB;

CREATE TABLE messages (
  id VARCHAR(64) PRIMARY KEY, room ENUM('all','staff','cashier') NOT NULL, user_id VARCHAR(64),
  name VARCHAR(150), role VARCHAR(10), text VARCHAR(500) NOT NULL, date DATE, time VARCHAR(20),
  created BIGINT) ENGINE=InnoDB;

INSERT INTO settings (id, receipt_footer) VALUES (1, 'Thank you for shopping with us!');

CREATE OR REPLACE VIEW v_cash_entries AS
  SELECT date, 'Income' AS kind, amount AS cash FROM income WHERE payment_method='cash'
  UNION ALL SELECT date, 'Expense', -amount FROM expenses
  UNION ALL SELECT date, 'Customer Payment', amount FROM transactions WHERE type='customer_payment'
  UNION ALL SELECT date, 'Supplier Payment', -amount FROM transactions WHERE type='supplier_payment'
  UNION ALL SELECT date, 'Loan', IF(type='borrowed', amount, -amount) FROM loans
  UNION ALL SELECT p.date, 'Loan Repayment', IF(l.type='borrowed', -p.amount, p.amount)
    FROM loan_payments p JOIN loans l ON l.id = p.loan_id;

CREATE OR REPLACE VIEW v_cash_balance AS
  SELECT (SELECT opening_balance FROM settings WHERE id=1)
       + COALESCE((SELECT SUM(cash) FROM v_cash_entries),0) AS balance;

CREATE OR REPLACE VIEW v_customer_balance AS
  SELECT c.id, c.name,
    COALESCE((SELECT SUM(amount) FROM income WHERE customer_id=c.id AND payment_method='credit'),0)
  - COALESCE((SELECT SUM(amount) FROM transactions WHERE party_id=c.id AND type='customer_payment'),0) AS remaining
  FROM customers c;

CREATE OR REPLACE VIEW v_supplier_balance AS
  SELECT s.id, s.name, COALESCE((SELECT SUM(IF(type='supplier_bill', amount, -amount)) FROM transactions
    WHERE party_id=s.id AND type IN ('supplier_bill','supplier_payment')),0) AS remaining
  FROM suppliers s;

CREATE OR REPLACE VIEW v_loan_balance AS
  SELECT l.id, l.person, l.type, l.amount,
    l.amount - COALESCE((SELECT SUM(amount) FROM loan_payments WHERE loan_id=l.id),0) AS remaining
  FROM loans l;

CREATE OR REPLACE VIEW v_stock AS
  SELECT p.id, p.name, p.unit, p.min_level, p.order_qty,
    p.opening_qty + COALESCE(SUM(IF(m.type='in', m.qty, -m.qty)),0) AS remaining,
    CASE WHEN p.opening_qty + COALESCE(SUM(IF(m.type='in', m.qty, -m.qty)),0) <= 0 THEN 'out'
         WHEN p.min_level > 0 AND p.opening_qty + COALESCE(SUM(IF(m.type='in', m.qty, -m.qty)),0) <= p.min_level THEN 'low'
         ELSE 'ok' END AS status
  FROM products p LEFT JOIN stock_moves m ON m.product_id = p.id
  GROUP BY p.id, p.name, p.unit, p.min_level, p.order_qty, p.opening_qty;
