import { describe, expect, it } from 'vitest';
import { buildProductFilter, escapeRegex } from '../src/utils/query-builders';
import { parsePagination } from '../src/utils/pagination';

describe('buildProductFilter', () => {
  it('sem parâmetros retorna filtro vazio', () => {
    expect(buildProductFilter({})).toEqual({});
  });

  it('igualdade booleana', () => {
    expect(buildProductFilter({ ativo: 'true' })).toEqual({ ativo: true });
  });

  it('comparação $gt e $lte', () => {
    expect(buildProductFilter({ precoAcima: '100' })).toEqual({ preco: { $gt: 100 } });
    expect(buildProductFilter({ estoqueMax: '10' })).toEqual({ estoque: { $lte: 10 } });
  });

  it('intervalo $gte/$lte', () => {
    expect(buildProductFilter({ precoMin: '100', precoMax: '500' })).toEqual({ preco: { $gte: 100, $lte: 500 } });
  });

  it('regex escapada e case-insensitive', () => {
    expect(buildProductFilter({ termo: 'usb.*' })).toEqual({ nome: { $regex: 'usb\\.\\*', $options: 'i' } });
    expect(escapeRegex('(a+)$')).toBe('\\(a\\+\\)\\$');
  });

  it('$and por padrão e $or com modo=ou', () => {
    expect(buildProductFilter({ ativo: 'true', precoMin: '100' })).toEqual({
      $and: [{ ativo: true }, { preco: { $gte: 100 } }],
    });
    expect(buildProductFilter({ ativo: 'true', precoMin: '100', modo: 'ou' })).toEqual({
      $or: [{ ativo: true }, { preco: { $gte: 100 } }],
    });
  });

  it('$exists', () => {
    expect(buildProductFilter({ somenteComDescricao: 'true' })).toEqual({ descricao: { $exists: true } });
    expect(buildProductFilter({ somenteComDescricao: 'false' })).toEqual({ descricao: { $exists: false } });
  });

  it('recusa operadores enviados pelo cliente e valores inválidos', () => {
    expect(() => buildProductFilter({ precoMin: { $ne: 0 } })).toThrow();
    expect(() => buildProductFilter({ ativo: 'talvez' })).toThrow();
    expect(() => buildProductFilter({ precoMin: '-5' })).toThrow();
    expect(() => buildProductFilter({ precoMin: '500', precoMax: '100' })).toThrow();
    expect(() => buildProductFilter({ termo: 'x'.repeat(51) })).toThrow();
  });

  it('ignora parâmetros fora da lista permitida', () => {
    expect(buildProductFilter({ $where: 'sleep(1000)', page: '2' })).toEqual({});
  });
});

describe('parsePagination', () => {
  it('usa padrões page=1 e limit=10', () => {
    expect(parsePagination()).toMatchObject({ page: 1, limit: 10, skip: 0 });
  });

  it('calcula skip e limita o máximo a 50', () => {
    expect(parsePagination('3', '5')).toMatchObject({ page: 3, limit: 5, skip: 10 });
    expect(parsePagination('1', '100')).toMatchObject({ limit: 50 });
  });

  it('usa ordenação estável createdAt + _id', () => {
    expect(parsePagination().sort).toEqual({ createdAt: -1, _id: -1 });
  });

  it('recusa números inválidos', () => {
    expect(() => parsePagination('0')).toThrow();
    expect(() => parsePagination('abc')).toThrow();
    expect(() => parsePagination('1', '-2')).toThrow();
  });
});
