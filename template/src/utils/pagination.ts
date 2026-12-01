import { HttpError } from './http-error';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;

export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
  sort: Record<string, 1 | -1>;
}

function parsePositiveInt(value: unknown, field: string, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new HttpError(400, `${field} deve ser um número inteiro positivo.`);
  }
  const parsed = Number(value);
  if (parsed < 1) throw new HttpError(400, `${field} deve ser maior ou igual a 1.`);
  return parsed;
}

/**
 * Paginação por skip/limit.
 * - page padrão 1; limit padrão 10; limit máximo 50 (valores maiores são reduzidos para 50).
 * - Ordenação estável: createdAt + _id (o _id desempata documentos criados no mesmo instante,
 *   evitando itens repetidos ou pulados entre páginas).
 * Paginação por cursor (ex.: _id > último visto) é preferível para coleções muito grandes ou
 * com muitas inserções, porque o skip precisa percorrer todos os documentos anteriores.
 */
export function parsePagination(page?: unknown, limit?: unknown): PaginationParams {
  const parsedPage = parsePositiveInt(page, 'page', DEFAULT_PAGE);
  const parsedLimit = Math.min(parsePositiveInt(limit, 'limit', DEFAULT_LIMIT), MAX_LIMIT);
  return {
    page: parsedPage,
    limit: parsedLimit,
    skip: (parsedPage - 1) * parsedLimit,
    sort: { createdAt: -1, _id: -1 },
  };
}
