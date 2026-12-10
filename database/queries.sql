USE hardware_store;
SELECT * FROM v_cash_balance;
SELECT payment_method, SUM(amount) FROM income WHERE date = CURDATE() GROUP BY payment_method;
SELECT SUM(amount) FROM expenses WHERE date = CURDATE();
SELECT name, remaining FROM v_customer_balance WHERE remaining > 0 ORDER BY remaining DESC;
SELECT name, remaining FROM v_supplier_balance WHERE remaining > 0 ORDER BY remaining DESC;
SELECT person, type, remaining FROM v_loan_balance WHERE remaining > 0;
SELECT name, remaining, unit, order_qty FROM v_stock WHERE status <> 'ok';
SELECT DATE_FORMAT(date,'%Y-%m') AS month, category, SUM(amount) FROM expenses GROUP BY month, category;
SELECT i.name, SUM(i.qty) AS qty, SUM(i.total) AS sales FROM sale_items i
  JOIN sales s ON s.id = i.sale_id WHERE s.status='done' GROUP BY i.name ORDER BY qty DESC LIMIT 10;
