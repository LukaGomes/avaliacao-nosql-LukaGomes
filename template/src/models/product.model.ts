import { Schema, model } from 'mongoose';

// TODO 1 – ALUNO: validações, normalização e índices.
//
// Modelagem:
// - categoriaId usa REFERENCING: a categoria é compartilhada por vários produtos e pode ser
//   alterada de forma independente (ex.: renomear "Áudio" atualiza um único documento).
//   Limitação: para exibir o nome da categoria é preciso $lookup/populate (uma etapa a mais).
// - tags usa EMBEDDING (array simples no próprio produto): são valores pequenos, pertencem ao
//   produto e são lidos junto com ele, sem consulta extra. Limitação: se a mesma informação
//   precisasse ser alterada em muitos produtos, seria necessário atualizar todos eles.
const productSchema = new Schema(
  {
    nome: {
      type: String,
      required: [true, 'nome é obrigatório.'],
      trim: true,
      minlength: [2, 'nome deve ter ao menos 2 caracteres.'],
      maxlength: [100, 'nome deve ter no máximo 100 caracteres.'],
    },
    descricao: { type: String, trim: true, maxlength: [500, 'descricao deve ter no máximo 500 caracteres.'] },
    preco: {
      type: Number,
      required: [true, 'preco é obrigatório.'],
      min: [0, 'preco não pode ser negativo.'],
    },
    estoque: {
      type: Number,
      required: [true, 'estoque é obrigatório.'],
      default: 0,
      min: [0, 'estoque não pode ser negativo.'],
      validate: {
        validator: Number.isInteger,
        message: 'estoque deve ser um número inteiro.',
      },
    },
    ativo: { type: Boolean, default: true },
    categoriaId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'categoriaId é obrigatório.'],
    },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 30 }],
  },
  { timestamps: true },
);

// Índice composto para consultas recorrentes por categoria e situação
// (ex.: produtos ativos de uma categoria; $match + $group do relatório).
productSchema.index({ categoriaId: 1, ativo: 1 });

// Índice para a listagem filtrada por situação e faixa de preço
// (consulta analisada com explain: { ativo: true, preco: { $gte, $lte } }).
productSchema.index({ ativo: 1, preco: 1 });

export const Product = model('Product', productSchema);
