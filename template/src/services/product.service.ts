import mongoose, { FilterQuery } from 'mongoose';
import { Product } from '../models/product.model';
import { Category } from '../models/category.model';
import { HttpError } from '../utils/http-error';
import { parsePagination } from '../utils/pagination';
import { buildProductFilter as buildFilter } from '../utils/query-builders';

// Campos que o cliente pode enviar. Qualquer outro campo é recusado (lista permitida).
const CREATE_FIELDS = ['nome', 'descricao', 'preco', 'estoque', 'ativo', 'categoriaId', 'tags'];
const UPDATE_SET_FIELDS = ['nome', 'descricao', 'preco', 'estoque', 'ativo', 'categoriaId', 'tags'];

function ensurePlainObject(data: unknown): Record<string, unknown> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new HttpError(400, 'O corpo da requisição deve ser um objeto JSON.');
  }
  return data as Record<string, unknown>;
}

function rejectUnknownFields(data: Record<string, unknown>, allowed: string[]): void {
  const unknown = Object.keys(data).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) throw new HttpError(400, `Campos não permitidos: ${unknown.join(', ')}.`);
}

function ensureValidId(id: string, field = 'id'): void {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `${field} inválido.`);
}

async function ensureCategoryExists(categoriaId: unknown): Promise<void> {
  if (typeof categoriaId !== 'string' || !mongoose.isValidObjectId(categoriaId)) {
    throw new HttpError(400, 'categoriaId inválido.');
  }
  const exists = await Category.exists({ _id: categoriaId });
  if (!exists) throw new HttpError(400, 'categoriaId não corresponde a uma categoria existente.');
}

/** Converte erros de validação do Mongoose em 400, sem expor detalhes internos. */
function toHttpError(error: unknown): unknown {
  if (error instanceof mongoose.Error.ValidationError) {
    const mensagens = Object.values(error.errors).map((e) => e.message);
    return new HttpError(400, mensagens.join(' '));
  }
  if (error instanceof mongoose.Error.CastError) {
    return new HttpError(400, `Valor inválido para o campo ${error.path}.`);
  }
  return error;
}

// TODO 2 – ALUNO: criação e consulta por ID.
export async function createProduct(data: Record<string, unknown>) {
  const body = ensurePlainObject(data);
  rejectUnknownFields(body, CREATE_FIELDS);

  const obrigatorios = ['nome', 'preco', 'estoque', 'categoriaId'];
  const ausentes = obrigatorios.filter((campo) => body[campo] === undefined || body[campo] === null || body[campo] === '');
  if (ausentes.length > 0) throw new HttpError(400, `Campos obrigatórios ausentes: ${ausentes.join(', ')}.`);

  if (typeof body.preco !== 'number' || typeof body.estoque !== 'number') {
    throw new HttpError(400, 'preco e estoque devem ser números.');
  }
  if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== 'string'))) {
    throw new HttpError(400, 'tags deve ser um array de textos.');
  }

  await ensureCategoryExists(body.categoriaId);

  try {
    return await Product.create(body);
  } catch (error) {
    throw toHttpError(error);
  }
}

export async function getProductById(id: string) {
  ensureValidId(id);
  const product = await Product.findById(id);
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  return product;
}

// TODO 3 – ALUNO: filtro somente com parâmetros permitidos (implementado em utils/query-builders).
export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  return buildFilter(query);
}

// TODO 4 – ALUNO: update com $set e $inc (quando estoqueDelta for informado).
export async function updateProduct(id: string, data: Record<string, unknown>) {
  ensureValidId(id);
  const body = ensurePlainObject(data);
  rejectUnknownFields(body, [...UPDATE_SET_FIELDS, 'estoqueDelta']);

  const $set: Record<string, unknown> = {};
  for (const campo of UPDATE_SET_FIELDS) {
    if (body[campo] !== undefined) $set[campo] = body[campo];
  }

  const { estoqueDelta } = body;
  if (estoqueDelta !== undefined) {
    if (typeof estoqueDelta !== 'number' || !Number.isInteger(estoqueDelta)) {
      throw new HttpError(400, 'estoqueDelta deve ser um número inteiro.');
    }
    if ($set.estoque !== undefined) {
      throw new HttpError(400, 'Informe estoque ou estoqueDelta, não ambos.');
    }
  }

  if (Object.keys($set).length === 0 && estoqueDelta === undefined) {
    throw new HttpError(400, 'Nenhum campo válido para atualizar.');
  }
  if ($set.categoriaId !== undefined) await ensureCategoryExists($set.categoriaId);

  const update: Record<string, unknown> = {};
  if (Object.keys($set).length > 0) update.$set = $set;
  if (estoqueDelta !== undefined) update.$inc = { estoque: estoqueDelta };

  // Para subtrair estoque, a condição garante (de forma atômica) que o saldo não fique negativo.
  const filtro: FilterQuery<unknown> = { _id: id };
  if (typeof estoqueDelta === 'number' && estoqueDelta < 0) filtro.estoque = { $gte: -estoqueDelta };

  let updated;
  try {
    updated = await Product.findOneAndUpdate(filtro, update, { new: true, runValidators: true });
  } catch (error) {
    throw toHttpError(error);
  }

  if (!updated) {
    const exists = await Product.exists({ _id: id });
    if (!exists) throw new HttpError(404, 'Produto não encontrado.');
    throw new HttpError(400, 'Estoque insuficiente: a operação deixaria o estoque negativo.');
  }
  return updated;
}

// Exclusão lógica: desativa o produto (ativo=false) e preserva o documento para histórico.
export async function deleteProduct(id: string) {
  ensureValidId(id);
  const product = await Product.findByIdAndUpdate(id, { $set: { ativo: false } }, { new: true });
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  return { mensagem: 'Produto desativado.', produto: product };
}

// TODO 5 – ALUNO: paginação, limit máximo 50 e ordenação estável.
export async function listProducts(query: Record<string, unknown>) {
  const filter = buildFilter(query);
  const { page, limit, skip, sort } = parsePagination(query.page, query.limit);

  const [items, total] = await Promise.all([
    Product.find(filter).sort(sort).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);

  return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
}

// TODO 6 – ALUNO: pipeline com $match, $group, $project e $sort.
export async function stockByCategory() {
  return Product.aggregate([
    // $match: considera somente produtos ativos (usa o índice { categoriaId, ativo } / { ativo, preco }).
    { $match: { ativo: true } },
    // $group: um grupo por categoria; conta produtos, soma unidades e soma preço × estoque.
    {
      $group: {
        _id: '$categoriaId',
        quantidadeProdutos: { $sum: 1 },
        totalUnidades: { $sum: '$estoque' },
        valorTotalEstoque: { $sum: { $multiply: ['$preco', '$estoque'] } },
      },
    },
    // $lookup: busca o documento da categoria referenciada (relacionamento por referência).
    { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'categoria' } },
    // $unwind: transforma o array retornado pelo $lookup em um único objeto.
    { $unwind: '$categoria' },
    // $project: seleciona e renomeia os campos do relatório.
    {
      $project: {
        _id: 0,
        categoriaId: '$_id',
        categoria: '$categoria.nome',
        quantidadeProdutos: 1,
        totalUnidades: 1,
        valorTotalEstoque: { $round: ['$valorTotalEstoque', 2] },
      },
    },
    // $sort: categorias com maior valor em estoque primeiro.
    { $sort: { valorTotalEstoque: -1, categoria: 1 } },
  ]);
}
