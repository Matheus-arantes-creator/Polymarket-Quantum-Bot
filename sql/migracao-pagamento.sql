-- Aplica em um banco que ja tem o schema antigo. Rode uma vez no MySQL da Hostinger.

ALTER TABLE customers
  ADD COLUMN language CHAR(2) NOT NULL DEFAULT 'pt',
  ADD COLUMN offers_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN consent_at DATETIME NULL,
  ADD COLUMN consent_ip VARCHAR(45) NULL,
  ADD COLUMN panel_authorized_at DATETIME NULL;

UPDATE settings SET v = '0x2518d43eB0c035022A345Adbe6b2009291489E80' WHERE k = 'receiving_wallet';

CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(32) NOT NULL UNIQUE,
  customer_id INT NOT NULL,
  plan_id VARCHAR(8) NOT NULL,
  price_usdc DECIMAL(12,2) NOT NULL,
  is_founder TINYINT(1) NOT NULL DEFAULT 0,
  slot_held TINYINT(1) NOT NULL DEFAULT 0,
  from_wallet CHAR(42) NOT NULL,
  tx_hash CHAR(66) NULL UNIQUE,
  status VARCHAR(16) NOT NULL DEFAULT 'pendente',
  language CHAR(2) NOT NULL DEFAULT 'pt',
  offers_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  expires_at DATETIME NOT NULL,
  license_key VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (status, expires_at),
  INDEX (from_wallet, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NULL,
  tx_hash CHAR(66) NULL,
  outcome VARCHAR(32) NOT NULL,
  detail VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscribers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  language CHAR(2) NOT NULL DEFAULT 'pt',
  origin VARCHAR(16) NOT NULL,
  consent TINYINT(1) NOT NULL DEFAULT 0,
  consent_at DATETIME NULL,
  consent_ip VARCHAR(45) NULL,
  confirm_token CHAR(64) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pendente',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_queue (
  id INT AUTO_INCREMENT PRIMARY KEY,
  dedupe_key VARCHAR(190) NOT NULL UNIQUE,
  to_email VARCHAR(190) NOT NULL,
  language CHAR(2) NOT NULL,
  template VARCHAR(64) NOT NULL,
  payload_json TEXT NOT NULL,
  kind VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pendente',
  attempts INT NOT NULL DEFAULT 0,
  last_error VARCHAR(255) NULL,
  not_before DATETIME NOT NULL,
  sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (status, not_before)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_campaigns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(190) NOT NULL,
  body TEXT NOT NULL,
  language CHAR(2) NOT NULL,
  button_label VARCHAR(80) NULL,
  button_url VARCHAR(255) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'rascunho',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
