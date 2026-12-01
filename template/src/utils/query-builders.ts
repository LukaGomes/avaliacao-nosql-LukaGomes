import mongoose, { FilterQuery } from 'mongoose';
import { HttpError } from './http-error';

/**
 * Constrói o filtro de produtos SOMENTE a partir de parâmetros conhecidos (lista permitida).
 * Nenhum objeto enviado pelo cliente é repassado ao MongoDB: cada valor é lido como texto,
 * validado e convertido para o tipo esperado. Assim, algo como ?preco[$ne]=0 é recusado.
 *
 * Parâmetros aceitos:
 *   ativo=true|false               -> igualdade booleana
 *   precoAcima=100                 -> comparação  { preco: { $gt } }
 *   estoqueMax=10                  -> comparação  { estoque: { $lte } }
 *   precoMin=100&precoMax=500      -> intervalo   { preco: { $gte, $lte } }
 *   termo=usb                      -> regex escapada, sem diferenciar maiúsculas/minúsculas
 *   somenteComDescricao=true|false -> existência  { descricao: { $exists } }
 *   categoriaId=<ObjectId>         -> igualdade por referência
 *   modo=e|ou                      -> combina as condições com $and (padrão) ou $or
 */
export const ALLOWED_FILTER_PARAMS = [
  'ativo',
  'precoAcima',
  'estoqueMax',
  'precoMin',
  'precoMax',
  'termo',
  'somenteComDescricao',
  'categoriaId',
  'modo',
] as const;

const MAX_TERM_LENGTH = 50;

function readString(query: Record<string, unknown>, key: string): string | undefined {
  const value = query[key];
  if (value === undefined || value === '') return undefined;
  // Rejeita arrays (?a=1&a=2) e objetos (?a[$gt]=1), aceitando apenas texto simples.
  if (typeof value !== 'string') throw new HttpError(400, `Parâmetro ${key} inválido.`);
  return value.trim();
}

function readBoolean(query: Record<string, unknown>, key: string): boolean | undefined {
  const value = readString(query, key);
  if (value === undefined) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new HttpError(400, `${key} deve ser true ou false.`);
}

function readNonNegativeNumber(query: Record<string, unknown>, key: string): number | undefined {
  const value = readString(query, key);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new HttpError(400, `${key} deve ser um número maior ou igual a zero.`);
  }
  return parsed;
}

/** Escapa caracteres especiais para que o termo seja tratado como texto literal na regex. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  const conditions: FilterQuery<unknown>[] = [];

  // Igualdade
  const ativo = readBoolean(query, 'ativo');
  if (ativo !== undefined) conditions.push({ ativo });

  const categoriaId = readString(query, 'categoriaId');
  if (categoriaId !== undefined) {
    if (!mongoose.isValidObjectId(categoriaId)) throw new HttpError(400, 'categoriaId inválido.');
    conditions.push({ categoriaId: new mongoose.Types.ObjectId(categoriaId) });
  }

  // Comparação
  const precoAcima = readNonNegativeNumber(query, 'precoAcima');
  if (precoAcima !== undefined) conditions.push({ preco: { $gt: precoAcima } });

  const estoqueMax = readNonNegativeNumber(query, 'estoqueMax');
  if (estoqueMax !== undefined) conditions.push({ estoque: { $lte: estoqueMax } });

  // Intervalo
  const precoMin = readNonNegativeNumber(query, 'precoMin');
  const precoMax = readNonNegativeNumber(query, 'precoMax');
  if (precoMin !== undefined && precoMax !== undefined && precoMin > precoMax) {
    throw new HttpError(400, 'precoMin não pode ser maior que precoMax.');
  }
  if (precoMin !== undefined || precoMax !== undefined) {
    const faixa: Record<string, number> = {};
    if (precoMin !== undefined) faixa.$gte = precoMin;
    if (precoMax !== undefined) faixa.$lte = precoMax;
    conditions.push({ preco: faixa });
  }

  // Regex segura: tamanho limitado + caracteres especiais escapados + opção "i".
  const termo = readString(query, 'termo');
  if (termo !== undefined) {
    if (termo.length > MAX_TERM_LENGTH) {
      throw new HttpError(400, `termo deve ter no máximo ${MAX_TERM_LENGTH} caracteres.`);
    }
    conditions.push({ nome: { $regex: escapeRegex(termo), $options: 'i' } });
  }

  // Existência
  const somenteComDescricao = readBoolean(query, 'somenteComDescricao');
  if (somenteComDescricao !== undefined) {
    conditions.push({ descricao: { $exists: somenteComDescricao } });
  }

  // Operadores lógicos: $and por padrão; modo=ou usa $or.
  const modo = readString(query, 'modo') ?? 'e';
  if (modo !== 'e' && modo !== 'ou') throw new HttpError(400, 'modo deve ser "e" ou "ou".');

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return modo === 'ou' ? { $or: conditions } : { $and: conditions };
}
