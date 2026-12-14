-- Odysseus Tradyn: migracao para o modelo hospedado com Privy.
-- Execute UMA UNICA VEZ em bancos que ja importaram o schema antigo.
-- Nao execute em instalacoes novas: use sql/schema.sql direto.

-- 1. Adiciona colunas de identidade Privy na tabela customers.
ALTER TABLE customers
  ADD COLUMN privy_user_id VARCHAR(128) NULL UNIQUE AFTER id,
  ADD COLUMN embedded_wallet CHAR(42) NULL AFTER privy_user_id;

-- 2. Remove a coluna de senha (nao e mais usada no modelo hospedado).
ALTER TABLE customers
  DROP COLUMN password_hash;

-- 3. Remove a tabela de nonces de autenticacao (nao e mais usada).
DROP TABLE IF EXISTS auth_nonces;
