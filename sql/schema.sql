-- Odysseus Tradyn. MySQL 8 / MariaDB. utf8mb4. InnoDB para a transacao das vagas.
-- Status "expirado" nao e gravado: e ativo com expires_at no passado.

CREATE TABLE plans (
  id VARCHAR(8) PRIMARY KEY,
  days INT NOT NULL,
  price_full DECIMAL(10,2) NOT NULL,
  price_founder DECIMAL(10,2) NULL,
  founder_eligible TINYINT(1) NOT NULL DEFAULT 1,
  badge VARCHAR(16) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO plans VALUES
 ('1d',1,9.99,NULL,0,'promo',1,1),
 ('7d',7,39.00,19.00,1,NULL,2,1),
 ('30d',30,97.00,49.00,1,NULL,3,1),
 ('90d',90,149.00,99.00,1,'bestValue',4,1);

CREATE TABLE settings (
  k VARCHAR(64) PRIMARY KEY,
  v VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO settings VALUES
 ('founder_slots_total','20'),
 ('founder_slots_left','20'),
 ('founder_active','1'),
 ('receiving_wallet','0x2518d43eB0c035022A345Adbe6b2009291489E80');

CREATE TABLE customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  privy_user_id VARCHAR(128) NULL UNIQUE,
  embedded_wallet CHAR(42) NULL,
  wallet CHAR(42) NULL UNIQUE,
  email VARCHAR(190) NULL UNIQUE,
  x_handle VARCHAR(16) NULL,
  language CHAR(2) NOT NULL DEFAULT 'pt',
  offers_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  consent_at DATETIME NULL,
  consent_ip VARCHAR(45) NULL,
  panel_authorized_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE registrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  plan_id VARCHAR(8) NOT NULL,
  price_paid DECIMAL(10,2) NOT NULL,
  is_founder TINYINT(1) NOT NULL DEFAULT 0,
  tx_hash CHAR(66) NOT NULL UNIQUE,
  from_wallet CHAR(42) NOT NULL,
  x_handle VARCHAR(16) NULL,
  status ENUM('pendente','ativo','recusado') NOT NULL DEFAULT 'pendente',
  starts_at DATETIME NULL,
  expires_at DATETIME NULL,
  license_key VARCHAR(255) NULL,
  admin_note VARCHAR(255) NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (plan_id) REFERENCES plans(id),
  INDEX (status),
  INDEX (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE rate_limits (
  ip VARCHAR(45) NOT NULL,
  action VARCHAR(32) NOT NULL,
  hit_at DATETIME NOT NULL,
  INDEX (ip, action, hit_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE orders (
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
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (plan_id) REFERENCES plans(id),
  INDEX (status, expires_at),
  INDEX (from_wallet, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NULL,
  tx_hash CHAR(66) NULL,
  outcome VARCHAR(32) NOT NULL,
  detail VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (order_id),
  INDEX (tx_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE subscribers (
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

CREATE TABLE email_queue (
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

CREATE TABLE email_campaigns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(190) NOT NULL,
  body TEXT NOT NULL,
  language CHAR(2) NOT NULL,
  button_label VARCHAR(80) NULL,
  button_url VARCHAR(255) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'rascunho',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  action VARCHAR(64) NOT NULL,
  registration_id INT NULL,
  detail VARCHAR(255) NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
