# Evidências do estudante

- **Nome:** Luka Gomes de Souza Chaves
- **Turma:** DSM – Banco de Dados Não Relacional
- **Data:** 30/11/2026

- Prints de todas as requisições, do explain e do backup/restauração (figuras 1 a 22): pasta `prints/` na raiz do repositório e anexo do relatório PDF.
- Coleção de testes: `docs/postman/avaliacao-nosql.postman_collection.json` (executada no Insomnia 13.4 – todos os testes passaram; a requisição "Listar" captura `categoriaId` e "Criar produto válido" captura `produtoId`).
- Testes unitários de filtros e paginação: `npm test` (14 testes).

## 1. API e CRUD
| Endpoint | Caso | Resultado |
|---|---|---|
| GET /api/health | API conectada | 200 `{ "status": "ok", "database": true }` |
| POST /api/products | produto válido (Monitor 27) | 201, documento com `_id`, `createdAt`, `updatedAt` |
| POST /api/products | preço negativo | 400 `preco não pode ser negativo.` |
| POST /api/products | categoria inexistente | 400 `categoriaId não corresponde a uma categoria existente.` |
| GET /api/products/:id | ID existente | 200 com o documento |
| GET /api/products/abc | ID inválido | 400 `id inválido.` |
| GET /api/products/000000000000000000000000 | ID inexistente | 404 `Produto não encontrado.` |
| PATCH /api/products/:id | `{ "preco": 1399.9, "estoqueDelta": -2, "descricao": "Monitor atualizado" }` | 200, preço 1399.9 e estoque 10 → 8 |
| PATCH /api/products/:id | `{ "estoqueDelta": -999 }` | 400 `Estoque insuficiente...` |
| DELETE /api/products/:id | desativação lógica | 200, `ativo: false` (documento preservado para histórico) |

- PATCH usa `$set` para os campos comuns e `$inc` para `estoqueDelta`, com `runValidators`. Ao subtrair, o filtro `{ estoque: { $gte: -delta } }` garante de forma atômica que o estoque não fique negativo.

## 2. Operadores
| Recurso | Requisição | Filtro MongoDB gerado |
|---|---|---|
| Igualdade | `?ativo=true` | `{ ativo: true }` |
| Comparação | `?precoAcima=1000` | `{ preco: { $gt: 1000 } }` |
| Comparação | `?estoqueMax=10` | `{ estoque: { $lte: 10 } }` |
| Intervalo | `?precoMin=100&precoMax=500` | `{ preco: { $gte: 100, $lte: 500 } }` |
| Regex | `?termo=usb` | `{ nome: { $regex: "usb", $options: "i" } }` (termo escapado, máx. 50 caracteres) |
| Lógico $and | `?ativo=true&precoMin=100` | `{ $and: [ { ativo: true }, { preco: { $gte: 100 } } ] }` |
| Lógico $or | `?ativo=true&precoMin=100&modo=ou` | `{ $or: [ { ativo: true }, { preco: { $gte: 100 } } ] }` |
| Existência | `?somenteComDescricao=true` | `{ descricao: { $exists: true } }` |

Itens retornados (base: 16 produtos do seed + "Monitor 27" criado e desativado nos testes = 17):

| Filtro | total |
|---|---|
| `ativo=true` | 12 |
| `precoAcima=1000` | 5 |
| `estoqueMax=10` | 10 |
| `precoMin=100&precoMax=500` | 6 |
| `termo=usb` | 2 (Headset USB, Microfone USB) |
| `termo=NOTEBOOK` | 2 (Notebook Pro, Notebook Compacto – confirma o case-insensitive) |
| `ativo=true&precoMin=100` ($and) | 9 |
| `ativo=true&precoMin=100&modo=ou` ($or) | 16 |
| `somenteComDescricao=true` | 17 |
| `precoMin[$ne]=0` (injeção) | 400 `Parâmetro precoMin inválido.` |

## 3. Paginação e aggregation
- Parâmetros testados: `page=1&limit=5`, `page=2&limit=5`, `limit=100` (resposta com `"limit": 50`, `total: 17`, `totalPages: 1`), `page=abc` (400).
- Retorno: `{ items, page, limit, total, totalPages }`, ordenado por `createdAt` e `_id` (ordenação estável).

Relatório `GET /api/reports/stock-by-category` (pipeline `$match` → `$group` → `$lookup` → `$unwind` → `$project` → `$sort`):

| Categoria | Produtos ativos | Unidades | Valor total em estoque (R$) |
|---|---|---|---|
| Informática | 3 | 16 | 66.500,00 |
| Armazenamento | 3 | 91 | 18.380,00 |
| Periféricos | 3 | 62 | 14.959,00 |
| Áudio | 3 | 46 | 6.947,50 |

Exemplo de leitura: Informática tem 3 produtos ativos (Notebook Pro, Notebook Compacto e Desktop Gamer), 16 unidades em estoque, e 4200×8 + 3100×5 + 5800×3 = R$ 66.500,00. O Mini PC não entra porque está inativo (`$match`).

## 4. Segurança e monitoramento
- Credenciais: a URI fica em `.env` (lida por `src/config/env.ts`). O `.env` está no `.gitignore` e só o `.env.example` é versionado. A URI nunca é impressa nos logs.
- Validações e filtros permitidos: `src/utils/query-builders.ts` lê só parâmetros conhecidos, converte os tipos e recusa objetos e operadores enviados pelo cliente (ex.: `?precoMin[$ne]=0` → 400). Na regex, o termo é escapado e tem tamanho limitado. Em `src/services/product.service.ts`, os campos do corpo passam por uma lista permitida (campos desconhecidos → 400), e são validados ObjectId e categoria existente. O schema valida preço/estoque ≥ 0 e estoque inteiro.
- Erros: `src/middleware/error-handler.ts` responde com mensagens genéricas, sem stack trace, URI ou credenciais.
- Usuário do banco: deve ter apenas o papel `readWrite` no banco da avaliação.

Explain (mongosh):
```js
db.products.find({ ativo: true, preco: { $gte: 100, $lte: 1000 } }).explain("executionStats")
```
| Métrica | Com índice | Sem índice (`.hint({ $natural: 1 })`) |
|---|---|---|
| Estágio (winningPlan) | `IXSCAN` (índice `ativo_1_preco_1`) → `FETCH` | `COLLSCAN` |
| indexBounds | `ativo: [true, true]`, `preco: [100, 1000]` | — |
| nReturned | 6 | 6 |
| totalKeysExamined | 6 | 0 |
| totalDocsExamined | 6 | 17 |
| executionTimeMillis | 24 na 1ª execução; 0 ao repetir | 0 |

(MongoDB 9.0.4 local; 17 documentos na coleção.)

Interpretação: com o índice composto `{ ativo: 1, preco: 1 }`, o MongoDB percorre somente as chaves de produtos ativos na faixa de preço e busca apenas os documentos que serão retornados (documentos examinados ≈ retornados). Sem índice, ele faz uma varredura completa da coleção (COLLSCAN) e examina todos os documentos para descartar a maioria. Em coleções grandes, essa diferença reduz tempo, CPU e I/O.

No resultado obtido, com o índice o MongoDB examinou só 6 chaves e 6 documentos, exatamente os 6 retornados (eficiência de 100%). Sem o índice, examinou os 17 documentos para devolver os mesmos 6. O tempo em milissegundos não serve de comparação aqui: com só 17 documentos, as duas consultas são praticamente instantâneas, e os 24 ms da primeira execução incluem a escolha do plano e o carregamento inicial dos dados/índice em memória (ao repetir a consulta, o tempo caiu para 0 ms). A métrica que mostra o ganho é a quantidade de documentos examinados, que cresce junto com a coleção no COLLSCAN e acompanha o número de resultados no IXSCAN.

## 5. Backup e restauração
Ferramentas: MongoDB Database Tools 100 (Windows, executadas pelo caminho `C:\Program Files\MongoDB\Tools\100\bin\`).

- Comando de backup:
```bash
mongodump --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm" --out="./backup"
```
  Resultado: `done dumping avaliacao_nosql_dsm.categories (4 documents)` e `done dumping avaliacao_nosql_dsm.products (17 documents)`.

- Comando de restauração (em outro banco de teste):
```bash
mongorestore --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_restore" "./backup/avaliacao_nosql_dsm"
```
  Resultado: `products (17 documents, 0 failures)`, `categories (4 documents, 0 failures)`, índices `nome_1`, `categoriaId_1_ativo_1` e `ativo_1_preco_1` recriados, e `21 document(s) restored successfully. 0 document(s) failed to restore.`

- Como confirmei a restauração:
```js
use avaliacao_nosql_dsm_restore
show collections                // categories, products
db.products.countDocuments()    // 17 (igual ao banco original)
db.categories.countDocuments()  // 4 (igual ao banco original)
```
A pasta `backup/` está no `.gitignore` e não é versionada.
