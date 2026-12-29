CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL DEFAULT '',
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INT NOT NULL,
  permission VARCHAR(50) NOT NULL,
  PRIMARY KEY (role_id, permission),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role_id INT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  brand VARCHAR(80) NOT NULL DEFAULT '',
  category VARCHAR(80) NOT NULL DEFAULT '',
  selling_price DECIMAL(12,2) NULL,
  image VARCHAR(120) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per sellable item: product + size (+ optional colour)
CREATE TABLE IF NOT EXISTS product_variants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  product_id INT NOT NULL,
  size VARCHAR(20) NOT NULL,
  color VARCHAR(40) NOT NULL DEFAULT '',
  quantity INT NOT NULL DEFAULT 0,
  unit_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_variant (product_id, size, color),
  CONSTRAINT fk_variant_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT chk_variant_qty CHECK (quantity >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_number VARCHAR(20) NULL UNIQUE,
  customer_name VARCHAR(120) NOT NULL DEFAULT '',
  customer_email VARCHAR(190) NOT NULL DEFAULT '',
  note VARCHAR(255) NOT NULL DEFAULT '',
  payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
  total DECIMAL(12,2) NOT NULL,
  status ENUM('PAID','VOID') NOT NULL DEFAULT 'PAID',
  email_status ENUM('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
  email_error VARCHAR(255) NOT NULL DEFAULT '',
  created_by INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  voided_by INT NULL,
  voided_at DATETIME NULL,
  void_reason VARCHAR(255) NOT NULL DEFAULT '',
  KEY idx_invoices_created (created_at),
  CONSTRAINT fk_inv_user FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT fk_inv_voider FOREIGN KEY (voided_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Product name / size / cost are copied here so old invoices never change
CREATE TABLE IF NOT EXISTS invoice_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  variant_id INT NOT NULL,
  product_name VARCHAR(120) NOT NULL,
  size VARCHAR(20) NOT NULL,
  color VARCHAR(40) NOT NULL DEFAULT '',
  quantity INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  unit_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  line_total DECIMAL(12,2) NOT NULL,
  KEY idx_items_invoice (invoice_id),
  CONSTRAINT fk_item_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_item_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Every change to stock, for audit: IN (received), SALE, ADJUST (correction), VOID (returned by a voided invoice)
CREATE TABLE IF NOT EXISTS stock_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  variant_id INT NOT NULL,
  type ENUM('IN','SALE','ADJUST','VOID') NOT NULL,
  quantity_change INT NOT NULL,
  unit_cost DECIMAL(12,2) NULL,
  invoice_id INT NULL,
  note VARCHAR(255) NOT NULL DEFAULT '',
  user_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_mov_variant (variant_id),
  KEY idx_mov_created (created_at),
  CONSTRAINT fk_mov_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT fk_mov_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  name VARCHAR(50) PRIMARY KEY,
  value TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per end-of-day report that was generated/emailed
CREATE TABLE IF NOT EXISTS daily_report_log (
  report_date DATE PRIMARY KEY,
  invoice_count INT NOT NULL,
  items_sold INT NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  email_status ENUM('sent','failed','skipped') NOT NULL,
  email_error VARCHAR(255) NOT NULL DEFAULT '',
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
