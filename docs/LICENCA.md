# Licença Odysseus Tradyn

A chave só existe depois que o admin ativa o cadastro. O segredo não entra neste arquivo nem em arquivo versionado. Ele fica em `LICENSE_SECRET`, no `config.php` fora do `public_html`.

## Payload

Texto exato, UTF-8, sem espaços extras:

```
carteira|plano|expiraEmISO
```

- `carteira`: endereço de origem em minúsculas, `0x` e 40 hex.
- `plano`: id gravado, `1d`, `7d`, `30d` ou `90d`.
- `expiraEmISO`: fim da licença em UTC, no formato `YYYY-MM-DDTHH:MM:SSZ`. Sem milissegundos. É o mesmo texto gravado em `registrations.expires_at` convertido para esse ISO, e o mesmo texto que entra no HMAC.

Exemplo de forma, sem endereço:

```
<carteira em minusculas>|30d|2026-12-15T13:00:00Z
```

## Chave

```
TRDN- + HMAC-SHA256(LICENSE_SECRET, payload) em hexadecimal maiúsculo
```

São 64 caracteres hex depois do prefixo `TRDN-`.

Quem verifica no tradyn-pro recalcula o HMAC com o mesmo segredo e compara em tempo constante. Se o relógio passou de `expiraEmISO`, a chave não vale, mesmo com o HMAC certo.

## Chave no modelo hospedado

A chave fica gravada no cadastro quando o admin ativa. O painel do cliente não mostra chave de instalação: o robô roda no servidor, sem pacote e sem instalação no computador do cliente. Pendente, recusado e expirado não recebem chave ativa.
