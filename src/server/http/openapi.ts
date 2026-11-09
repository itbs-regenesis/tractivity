import { z } from 'zod';
import { errorBody } from '@/lib/api-schemas';
import { BRAND } from '@/lib/brand';
import { ROUTES } from './registry';

type JsonSchema = Record<string, unknown>;

const toSchema = (schema: z.ZodType, io: 'input' | 'output'): JsonSchema => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
  }) as JsonSchema;
  return rest;
};

/**
 * A request body that carries a field the schema does not have is refused (route() in api.ts), so
 * the document says so: every object with named properties forbids others.
 */
function forbidExtraFields(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(forbidExtraFields);
  if (node === null || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) out[key] = forbidExtraFields(value);
  if (out.properties && out.additionalProperties === undefined) out.additionalProperties = false;
  return out;
}

function queryParameters(schema: z.ZodType) {
  const json = toSchema(schema, 'input') as {
    properties?: Record<string, JsonSchema>;
    required?: string[];
  };
  return Object.entries(json.properties ?? {}).map(([name, s]) => ({
    name,
    in: 'query',
    required: json.required?.includes(name) ?? false,
    schema: s,
  }));
}

function pathParameters(schema: z.ZodType) {
  const json = toSchema(schema, 'input') as { properties?: Record<string, JsonSchema> };
  return Object.entries(json.properties ?? {}).map(([name, s]) => ({
    name,
    in: 'path',
    required: true,
    schema: s,
  }));
}

/** Builds the OpenAPI 3.1 document from the registered routes. Deterministic output. */
export function buildOpenApi(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  const sorted = [...ROUTES].sort((a, b) =>
    a.spec.path === b.spec.path
      ? a.spec.method.localeCompare(b.spec.method)
      : a.spec.path.localeCompare(b.spec.path),
  );

  for (const { spec } of sorted) {
    const parameters = [
      ...(spec.params ? pathParameters(spec.params) : []),
      ...(spec.query ? queryParameters(spec.query) : []),
    ];
    const success = String(spec.successStatus ?? 200);
    const operation: Record<string, unknown> = {
      tags: [spec.tag],
      summary: spec.summary,
      'x-access': Array.isArray(spec.access) ? spec.access.join(',') : spec.access,
      ...(spec.allowSetup ? { 'x-allowed-during-account-setup': true } : {}),
      ...(spec.access === 'public' ? { security: [] } : { security: [{ session: [] }] }),
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(spec.raw
        ? {
            requestBody: {
              required: true,
              description: `A CSV or XLSX file as the raw body, at most ${spec.raw.maxBytes} bytes. Send the file name in the x-file-name header.`,
              content: {
                'application/octet-stream': { schema: { type: 'string', format: 'binary' } },
              },
            },
          }
        : {}),
      ...(spec.body
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: forbidExtraFields(toSchema(spec.body, 'input')) as JsonSchema,
                },
              },
            },
          }
        : {}),
      responses: {
        [success]: {
          description: 'Success',
          content: spec.path.startsWith('/exports/')
            ? {
                'text/csv': { schema: { type: 'string' } },
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
                  schema: { type: 'string', format: 'binary' },
                },
              }
            : { 'application/json': { schema: toSchema(spec.response, 'output') } },
        },
        default: {
          description: 'Error: {code, message, details, requestId}',
          content: { 'application/json': { schema: toSchema(errorBody, 'output') } },
        },
      },
    };
    const path = `/api/v1${spec.path}`;
    paths[path] = { ...(paths[path] ?? {}), [spec.method.toLowerCase()]: operation };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: `${BRAND.name} API`,
      version: '1',
      description:
        'Generated from the Zod schemas in src/lib/api-schemas.ts. Mutations need the headers Origin (the app origin) and X-Requested-With: tractivity. Run `pnpm docs:openapi` after changing an endpoint.',
    },
    servers: [{ url: '/' }],
    components: {
      securitySchemes: {
        session: { type: 'apiKey', in: 'cookie', name: 'tractivity_session' },
      },
    },
    paths,
  };
}
