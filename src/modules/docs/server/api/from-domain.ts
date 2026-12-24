// Parts of the API's description read from the schemas the server decodes with. Descriptions,
// formats and patterns are written by hand in openapi.ts: the schemas don't hold them.
import * as Schema from "effect/Schema";

const jsonSchema = (schema: Schema.Top) => Schema.toJsonSchemaDocument(schema).schema;

/**
 * An object's description: `required` comes from the schema, and a field it has and `properties`
 * lacks, or the other way around, doesn't compile.
 */
export const objectOf = <
  Fields extends Schema.Struct.Fields,
  const Properties extends { [Name in keyof Fields]: object },
>(
  schema: Schema.Struct<Fields>,
  properties: Properties & { [Name in Exclude<keyof Properties, keyof Fields>]: never },
) => {
  const required = jsonSchema(schema)["required"] as string[] | undefined;
  return { type: "object", ...(required && { required }), properties: properties as Properties };
};

/** Query parameters from shared filters (search/domain/search-filters.ts); a flag left out is false. */
export const queryParams = (filters: Record<string, Schema.Top>) =>
  Object.entries(filters).map(([name, filter]) => {
    const { description, ...schema } = jsonSchema(filter);
    return {
      name,
      in: "query",
      schema: schema["type"] === "boolean" ? { ...schema, default: false } : schema,
      description,
    };
  });
