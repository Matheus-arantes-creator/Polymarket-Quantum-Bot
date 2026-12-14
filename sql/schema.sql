-- Odysseus Tradyn. MySQL 8 / MariaDB. utf8mb4. InnoDB para a transação das vagas.
-- Status "expirado" não é gravado: é ativo com expires_at no passado.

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
 ('receiving_wallet','SUA_CARTEIRA');

CREATE TABLE customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  wallet CHAR(42) NULL UNIQUE,
  email VARCHAR(190) NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  x_handle VARCHAR(16) NULL,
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

CREATE TABLE auth_nonces (
  nonce CHAR(32) PRIMARY KEY,
  wallet CHAR(42) NULL,
  expires_at DATETIME NOT NULL,
  used TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE rate_limits (
  ip VARCHAR(45) NOT NULL,
  action VARCHAR(32) NOT NULL,
  hit_at DATETIME NOT NULL,
  INDEX (ip, action, hit_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  action VARCHAR(64) NOT NULL,
  registration_id INT NULL,
  detail VARCHAR(255) NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
