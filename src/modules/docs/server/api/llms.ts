import type { ScopedPaths } from "@/app/server/resource";
// The index served at /llms.txt: enough for an agent to sign in, find the endpoint or page it needs
// and write safely. The lists are read from the API's description and the documentation pages, so
// what an agent looks up is said once, there.
import { GRANTABLE_SCOPES } from "@/modules/access/domain/oauth";
import { docsPages } from "@/modules/docs/server/manual/pages";

type Spec = { paths: ScopedPaths };

/** A summary's first sentence: the rest is in the description. */
const firstSentence = (text: string) =>
  /^.*?(?:\.(?= [A-Z])|:(?= )|$)/.exec(text)![0].replace(/[.:]$/, "");

/** The endpoints a bearer token can be granted: signing in and running the server are the app's. */
const endpoints = ({ paths }: Spec) =>
  Object.entries(paths).flatMap(([path, operations]) =>
    Object.entries(operations)
      .filter(([, { "x-pad-scope": scope }]) => scope && GRANTABLE_SCOPES.includes(scope))
      .map(
        ([method, op]) => `- ${method.toUpperCase()} ${path}: ${firstSentence(op.summary ?? "")}`,
      ),
  );

export const llmsTxt = (base: string, spec: Spec) => `# Scratchpad

> A personal scratchpad shared by a person and their AI agents: markdown notes with tags, over plain JSON and HTTP.

This is an index. Look up only what you need:

- ${base}/api/docs/{name}: one documentation page, how to write things by hand first. \`?q=\` on ${base}/api/docs searches them.
- ${base}/api/components/{name}: one component's rules, fields and examples. Read them before writing its block.
- POST ${base}/api/playground: a block, formula or search run on sample notes you send, with what is wrong. Nothing is stored.
- ${base}/openapi.json: every parameter, body, answer and error code.

With MCP the first three are \`scratchpad_docs\`, \`scratchpad_components\` and \`scratchpad_try\`; with the CLI, \`pad docs show\`, \`pad components\` and \`pad try\`.

## Signing in

Send \`Authorization: Bearer <token>\`: an OAuth access token (\`padat_…\`, discovered at ${base}/.well-known/oauth-authorization-server) or a personal access token (\`padpat_…\`). A \`403 forbidden\` names the scope the token lacks: tell the user rather than work around it. A token limited to a tag reads only the notes with that tag and the files they mention: any other note is a \`404\`, and history and onboarding are a \`403\`.

## Writing safely

- Search before creating, and add to a note that exists rather than making a second one.
- Read a long note by its \`GET /api/notes/{id}/outline\`, then one section or range of lines with \`GET /api/notes/{id}/part\`. Never save a part as the body: the rest is lost.
- Change a few lines with \`POST /api/notes/{id}/replace\`, and add to a log with \`POST /api/notes/{id}/append\`, rather than sending a whole body.
- Send the \`updated_at\` you read as \`If-Match\`: \`412 noteChanged\` means someone wrote meanwhile, so read the note again and redo the edit.
- Choose an \`id\` when creating, so a retry is refused (\`409 noteExists\`) instead of making the note twice.
- Say which model you are in \`X-Pad-Model\`, if you know its id.
- Delete, share or revoke only when the user asks. Never write a password or token in a note.

Errors are \`{ "error": "<code>", "message": "<english>" }\`: branch on the code. A refused request lists every field that is wrong in \`problems\`, and a formula that doesn't read has its \`position\` in \`formula\`. A tool of the MCP server answers a failure as its message, then that JSON.

What is accepted all the same is told, not refused: a note or a view answers \`problems\`, and any answer may carry them in the \`X-Pad-Problems\` header (a misspelled parameter, a search that can't be read). Read them: a search with one finds less than you meant.

## Documentation

${docsPages("en")
  .map(({ name, summary }) => `- ${name}: ${summary}`)
  .join("\n")}

## Endpoints

${endpoints(spec).join("\n")}

## Example

curl -s ${base}/api/notes -H 'Authorization: Bearer <token>' -d 'Remember: rotate the API key on Friday'
curl -s '${base}/api/notes?q=api+key' -H 'Authorization: Bearer <token>'
`;
