export const errorResponseSchema = {
  $id: 'ErrorResponse',
  type: 'object',
  additionalProperties: false,
  required: ['code', 'message'],
  properties: {
    code: {
      type: 'string',
      enum: [
        'AUTHENTICATION_ERROR', 'AUTHORIZATION_ERROR', 'CONFLICT_ERROR',
        'NOT_FOUND_ERROR', 'VALIDATION_ERROR', 'BAD_REQUEST', 'INTERNAL_ERROR',
        'PET_LIMIT_REACHED', 'VERSION_CONFLICT', 'MUTATION_INVALID',
        'CURSOR_INVALID', 'SESSION_EXPIRED',
      ],
    },
    message: { type: 'string' },
    details: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'message'],
        properties: {
          field: { type: 'string' },
          message: { type: 'string' },
          expected: { type: ['string', 'number', 'boolean', 'null'] },
          actual: { type: ['string', 'number', 'boolean', 'null'] },
        },
      },
    },
    data: { type: 'object', additionalProperties: true },
  },
} as const
