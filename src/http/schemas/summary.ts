/**
 * JSON Schema for the plain-English workbook summary (see src/domain/explain/summary.ts)
 */
const stringArray = { type: 'array', items: { type: 'string' } } as const;

export const workbookSummarySchema = {
  type: 'object',
  description: 'Plain-English summary: settings, data tables and result counts',
  properties: {
    settings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          cell: { type: 'string' },
          label: { type: 'string' },
          value: {},
          display: { type: 'string' },
          kind: { type: 'string', enum: ['date', 'number', 'text', 'boolean'] },
        },
      },
    },
    tables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sheet: { type: 'string' },
          entity: { type: 'string' },
          rows: { type: 'number' },
          columns: stringArray,
          preview: {
            type: 'object',
            properties: {
              headers: stringArray,
              rows: { type: 'array', items: stringArray },
            },
          },
        },
      },
    },
    results: {
      type: 'object',
      properties: {
        count: { type: 'number' },
        sheets: stringArray,
        formats: { type: 'object', additionalProperties: { type: 'string' } },
        perRow: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              sheet: { type: 'string' },
              entity: { type: 'string' },
              rows: { type: 'number' },
              columns: stringArray,
            },
          },
        },
      },
    },
  },
} as const;
