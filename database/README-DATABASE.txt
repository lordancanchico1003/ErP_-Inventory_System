MYSQL DATABASE - Hardware Store Cash Book

SETUP (XAMPP)
1. Start Apache ug MySQL sa XAMPP.
2. Ablihi http://localhost/phpmyadmin > Import > pilia ang schema.sql > Go.

IBALHIN ANG RECORDS
1. Sa app: Backup & Restore > Download Backup.
2. Kinahanglan ang Python 3. Sa database folder:
   python backup_to_sql.py C:\path\hardware-store-backup.json
3. Sa phpMyAdmin: Import > data.sql.
Aron mag-import pag-usab: i-import una ang schema.sql (mapapas ang daan), dayon ang bag-ong data.sql.

REPORTS: queries.sql

IMPORTANTE
- Ang app WALA pa direktang konektado sa MySQL. localStorage gihapon ang gamit niini.
- Ang backup ug data.sql adunay password hash. Ayaw i-upload sa public.
