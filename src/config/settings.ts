// Every environment variable that code here reads: who reads it, its default and what it does.
// `bun run build:settings` writes the ones a person sets into the documentation's settings page, in
// both languages, and into `.env.example`. test/settings.test.ts compares the list with the code.
import type { Lang } from "@/shared/i18n";

type Reader =
  | "server"
  /** `pad` and what it runs, `pad mcp` included. */
  | "pad"
  /** The setup of coding agents (`pad agent add`). */
  | "agents"
  | "build"
  /** `.infra/`, on Railway and Cloudflare. */
  | "deploy"
  /** The scripts a developer runs. */
  | "scripts"
  | "tests";

type Common = {
  readBy: readonly Reader[];
  /** The value that does the same as leaving it out, where one does. */
  default?: string;
  /** Redacted where it is read, and never with a default. */
  secret?: true;
};

/** What a person sets, by its part of the settings page. */
export const PARTS = ["server", "bucket", "clients", "deploy"] as const;
type ForPeople = Common & {
  part: (typeof PARTS)[number];
  /** A value to start from, where the default is none or can't be written as it is. */
  example?: string;
  what: Readonly<Record<Lang, string>>;
};

/** `developers`: ours, for working on the code. `others`: named by another program or platform. */
type ForCode = Common & { part: "developers" | "others"; what: string };

export type Setting = ForPeople | ForCode;

export const SETTINGS = {
  PAD_PORT: {
    part: "server",
    readBy: ["server", "pad"],
    default: "7777",
    what: {
      en: "The port the server listens on. Without it, `PORT` is used, which platforms such as Railway set.",
      "pt-BR":
        "A porta em que o servidor escuta. Sem ela, vale `PORT`, que plataformas como o Railway definem.",
    },
  },
  PAD_HOST: {
    part: "server",
    readBy: ["server"],
    default: "127.0.0.1",
    what: {
      en: "The address the server listens on. The default answers this computer alone. `0.0.0.0` answers the whole network, and is what the Docker image uses, and any platform that sets `PORT`.",
      "pt-BR":
        "O endereço em que o servidor escuta. O padrão responde só a este computador. `0.0.0.0` responde à rede toda, e é o que usam a imagem Docker e as plataformas que definem `PORT`.",
    },
  },
  PAD_DB: {
    part: "server",
    readBy: ["server"],
    default: "~/.local/share/scratchpad/pad.db",
    example: "/data/pad.db",
    what: {
      en: "The database's file. In the Docker image it is `/data/pad.db`. Write the path whole: `~` isn't understood here.",
      "pt-BR":
        "O arquivo do banco de dados. Na imagem Docker é `/data/pad.db`. Escreva o caminho inteiro: `~` não é entendido aqui.",
    },
  },
  PAD_PUBLIC_URL: {
    part: "server",
    readBy: ["server"],
    example: "https://notes.example.com",
    what: {
      en: "The address people open the server at, with no path. Links you share start with it, and apps such as Claude sign in at it, so set it on any server they reach from outside. Railway's own address for the server is used without it. With neither, links start with the address each request came to, and apps can't connect from outside.",
      "pt-BR":
        "O endereço em que as pessoas abrem o servidor, sem caminho. Os links que você compartilha começam com ele, e aplicativos como o Claude entram por ele, então defina-o em todo servidor que eles acessam de fora. Sem ele, vale o endereço que o próprio Railway dá ao servidor. Sem nenhum dos dois, os links começam com o endereço a que cada pedido chegou, e os aplicativos não conseguem se conectar de fora.",
    },
  },
  PAD_SETUP_TOKEN: {
    part: "server",
    readBy: ["server", "deploy"],
    secret: true,
    what: {
      en: "The token that the first person to open the server types. Without it, the server makes one and shows it once in its log.",
      "pt-BR":
        "O token que a primeira pessoa a abrir o servidor digita. Sem ele, o servidor cria um e o mostra uma vez no log.",
    },
  },
  PAD_TRUST_CF_PROXY: {
    part: "server",
    readBy: ["server"],
    default: "0",
    what: {
      en: "`1` when all traffic comes through Cloudflare, so that limits on failed sign-ins count each visitor apart. Leave it out otherwise: anyone could then pretend to be another visitor.",
      "pt-BR":
        "`1` quando todo o tráfego vem pela Cloudflare, para que os limites de tentativas de entrada contem cada visitante em separado. Caso contrário, deixe-a de fora: qualquer um poderia se passar por outro visitante.",
    },
  },
  PAD_OAUTH_REDIRECTS: {
    part: "server",
    readBy: ["server", "deploy"],
    default: "https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback",
    what: {
      en: "The addresses an app may send you back to after you approve it, exact and separated by commas. The default is Claude's. Yours replace them, so keep Claude's in the list if you use it. Apps on this computer are always allowed.",
      "pt-BR":
        "Os endereços para onde um aplicativo pode mandar você de volta depois que você o aprova, exatos e separados por vírgulas. O padrão são os do Claude. Os seus os substituem, então mantenha os do Claude na lista se você o usa. Aplicativos neste computador são sempre permitidos.",
    },
  },
  PAD_TZ: {
    part: "server",
    readBy: ["server"],
    default: "UTC",
    what: {
      en: "The time zone a recurring note's day is in when the note names none, such as `America/Sao_Paulo`.",
      "pt-BR":
        "O fuso horário do dia de uma nota recorrente quando ela não diz o seu, como `America/Sao_Paulo`.",
    },
  },
  PAD_MAX_FILE_BYTES: {
    part: "server",
    readBy: ["server"],
    default: "10485760",
    what: {
      en: "The largest file someone may send, in bytes, an image before it is converted.",
      "pt-BR":
        "O maior arquivo que alguém pode enviar, em bytes, contando uma imagem antes de ser convertida.",
    },
  },
  PAD_FILE_QUOTA_BYTES: {
    part: "server",
    readBy: ["server"],
    default: "1073741824",
    what: {
      en: "The room each account has for its files, in bytes, counting images once converted.",
      "pt-BR":
        "O espaço que cada conta tem para os seus arquivos, em bytes, contando as imagens já convertidas.",
    },
  },
  PAD_MAX_IMPORT_BYTES: {
    part: "server",
    readBy: ["server"],
    default: "67108864",
    what: {
      en: "The largest import, in bytes, not counting files.",
      "pt-BR": "A maior importação, em bytes, sem contar os arquivos.",
    },
  },
  PAD_BACKUP_BUCKET: {
    part: "bucket",
    readBy: ["server"],
    example: "notes",
    what: {
      en: "The bucket's name in S3. Without it there are no backups, and notes can't have files unless `PAD_FILE_BUCKET` is set. With it, the address and both keys below are required.",
      "pt-BR":
        "O nome do bucket no S3. Sem ele não há backups, e as notas não podem ter arquivos, a não ser com `PAD_FILE_BUCKET`. Com ele, o endereço e as duas chaves abaixo são obrigatórios.",
    },
  },
  PAD_BACKUP_ENDPOINT: {
    part: "bucket",
    readBy: ["server"],
    example: "https://s3.example.com",
    what: {
      en: "The address of the provider's S3 service.",
      "pt-BR": "O endereço do serviço S3 do provedor.",
    },
  },
  PAD_BACKUP_ACCESS_KEY_ID: {
    part: "bucket",
    readBy: ["server"],
    what: { en: "The key's id.", "pt-BR": "O id da chave." },
  },
  PAD_BACKUP_SECRET_ACCESS_KEY: {
    part: "bucket",
    readBy: ["server"],
    secret: true,
    what: { en: "The key's secret.", "pt-BR": "O segredo da chave." },
  },
  PAD_BACKUP_REGION: {
    part: "bucket",
    readBy: ["server"],
    default: "auto",
    what: {
      en: "The bucket's region, for providers that ask for one.",
      "pt-BR": "A região do bucket, para provedores que pedem uma.",
    },
  },
  PAD_BACKUP_URL_STYLE: {
    part: "bucket",
    readBy: ["server"],
    default: "virtual",
    what: {
      en: "`path` for a provider that doesn't give each bucket an address of its own, as VersityGW.",
      "pt-BR":
        "`path` para um provedor que não dá a cada bucket um endereço próprio, como o VersityGW.",
    },
  },
  PAD_REPLACES_SERVER: {
    part: "bucket",
    readBy: ["server"],
    what: {
      en: "The id of the server that this one replaces, to take its bucket over. The log gives it when the server stops because the bucket is another's.",
      "pt-BR":
        "O id do servidor que este substitui, para assumir o bucket dele. O log o informa quando o servidor para porque o bucket é de outro.",
    },
  },
  PAD_FILE_BUCKET: {
    part: "bucket",
    readBy: ["server"],
    what: {
      en: "A second bucket, for files alone. Without it, files go in the one for backups. It takes nothing from the settings above, so it needs its own address and keys.",
      "pt-BR":
        "Um segundo bucket, só para arquivos. Sem ele, os arquivos vão para o dos backups. Ele não aproveita nada das configurações acima, então precisa de endereço e chaves próprios.",
    },
  },
  PAD_FILE_ENDPOINT: {
    part: "bucket",
    readBy: ["server"],
    what: {
      en: "The address of its provider's S3 service.",
      "pt-BR": "O endereço do serviço S3 do provedor dele.",
    },
  },
  PAD_FILE_ACCESS_KEY_ID: {
    part: "bucket",
    readBy: ["server"],
    what: { en: "Its key's id.", "pt-BR": "O id da chave dele." },
  },
  PAD_FILE_SECRET_ACCESS_KEY: {
    part: "bucket",
    readBy: ["server"],
    secret: true,
    what: { en: "Its key's secret.", "pt-BR": "O segredo da chave dele." },
  },
  PAD_FILE_REGION: {
    part: "bucket",
    readBy: ["server"],
    default: "auto",
    what: { en: "Its region.", "pt-BR": "A região dele." },
  },
  PAD_FILE_URL_STYLE: {
    part: "bucket",
    readBy: ["server"],
    default: "virtual",
    what: {
      en: "`path` or `virtual`, as for the first.",
      "pt-BR": "`path` ou `virtual`, como no primeiro.",
    },
  },
  PAD_URL: {
    part: "clients",
    readBy: ["pad"],
    example: "https://notes.example.com",
    what: {
      en: "The server to use, in place of the one `pad login` saved. Without either, it is the one on this computer.",
      "pt-BR":
        "O servidor a usar, no lugar do que o `pad login` salvou. Sem nenhum dos dois, é o deste computador.",
    },
  },
  PAD_TOKEN: {
    part: "clients",
    readBy: ["pad"],
    secret: true,
    what: {
      en: "An access token, in place of the sign-in that `pad login` saved.",
      "pt-BR": "Um token de acesso, no lugar da entrada que o `pad login` salvou.",
    },
  },
  PAD_TOKEN_FILE: {
    part: "clients",
    readBy: ["pad"],
    what: {
      en: "A file with a sign-in, in place of the one `pad login` writes. `PAD_TOKEN` is then ignored, and a `PAD_URL` of another server is refused.",
      "pt-BR":
        "Um arquivo com uma entrada, no lugar do que o `pad login` escreve. `PAD_TOKEN` é então ignorado, e uma `PAD_URL` de outro servidor é recusada.",
    },
  },
  PAD_AGENT: {
    part: "clients",
    readBy: ["pad"],
    what: {
      en: "The agent whose own sign-in is used, made by `pad agent add`. It never uses yours: `PAD_TOKEN` and `PAD_TOKEN_FILE` are ignored, and a `PAD_URL` of another server is refused.",
      "pt-BR":
        "O agente cuja própria entrada é usada, criada pelo `pad agent add`. Ele nunca usa a sua: `PAD_TOKEN` e `PAD_TOKEN_FILE` são ignorados, e uma `PAD_URL` de outro servidor é recusada.",
    },
  },
  PAD_AUTHOR: {
    part: "clients",
    readBy: ["pad"],
    what: {
      en: "Who changes are recorded as, when the sign-in doesn't say. Without it, `pad` records them as yours (`human`), and `pad mcp` uses the name the agent's program gives itself.",
      "pt-BR":
        "Em nome de quem as mudanças são registradas, quando a entrada não diz. Sem ela, o `pad` as registra como suas (`human`), e o `pad mcp` usa o nome que o programa do agente dá a si mesmo.",
    },
  },
  PAD_MODEL: {
    part: "clients",
    readBy: ["pad"],
    what: {
      en: "The AI model that runs `pad`, recorded with its changes. `--model` says it for one command.",
      "pt-BR":
        "O modelo de IA que executa o `pad`, registrado com as mudanças dele. `--model` o informa para um comando.",
    },
  },
  PAD_NO_UPDATE_CHECK: {
    part: "clients",
    readBy: ["pad"],
    default: "0",
    what: {
      en: "`1` stops `pad` from looking for a new version every few hours.",
      "pt-BR": "`1` impede o `pad` de procurar uma versão nova a cada poucas horas.",
    },
  },
  RAILWAY_API_TOKEN: {
    part: "deploy",
    readBy: ["deploy"],
    secret: true,
    what: {
      en: "A Railway token for the workspace or the project.",
      "pt-BR": "Um token do Railway para o workspace ou o projeto.",
    },
  },
  CLOUDFLARE_API_TOKEN: {
    part: "deploy",
    readBy: ["deploy"],
    secret: true,
    what: {
      en: "A Cloudflare token for that domain alone.",
      "pt-BR": "Um token da Cloudflare só para esse domínio.",
    },
  },
  CLOUDFLARE_ACCOUNT_ID: {
    part: "deploy",
    readBy: ["deploy"],
    what: {
      en: "The Cloudflare account that has the domain.",
      "pt-BR": "A conta da Cloudflare que tem o domínio.",
    },
  },
  SCRATCHPAD_DOMAIN: {
    part: "deploy",
    readBy: ["deploy"],
    example: "notes.example.com",
    what: {
      en: "The server's address, such as `notes.example.com`. It is required.",
      "pt-BR": "O endereço do servidor, como `notes.example.com`. É obrigatório.",
    },
  },
  SCRATCHPAD_CF_ZONE: {
    part: "deploy",
    readBy: ["deploy"],
    example: "example.com",
    what: {
      en: "The domain in Cloudflare, such as `example.com`, when the server's address isn't the domain itself.",
      "pt-BR":
        "O domínio na Cloudflare, como `example.com`, quando o endereço do servidor não é o próprio domínio.",
    },
  },
  SCRATCHPAD_RAILWAY_REPO: {
    part: "deploy",
    readBy: ["deploy"],
    default: "Levieber/my-scratchpad",
    what: {
      en: "The GitHub repository that Railway builds: your fork.",
      "pt-BR": "O repositório do GitHub que o Railway monta: o seu fork.",
    },
  },
  SCRATCHPAD_RAILWAY_BRANCH: {
    part: "deploy",
    readBy: ["deploy"],
    default: "main",
    what: {
      en: "Its branch. Each push to it puts a new version on.",
      "pt-BR": "O branch dele. Cada push para ele coloca uma versão nova no ar.",
    },
  },
  SCRATCHPAD_RAILWAY_VOLUME_ID: {
    part: "deploy",
    readBy: ["deploy"],
    what: {
      en: "The id of a disk that is already attached to the `web` service at `/data`, so that no other is made. The deploy only looks it up and doesn't attach it: with a disk that isn't attached, notes are lost at the next deploy.",
      "pt-BR":
        "O id de um disco que já está ligado ao serviço `web` em `/data`, para que nenhum outro seja criado. A implantação só o consulta e não o liga: com um disco que não está ligado, as notas se perdem na próxima implantação.",
    },
  },
  SCRATCHPAD_RAILWAY_VOLUME_REGION: {
    part: "deploy",
    readBy: ["deploy"],
    default: "us-east4-eqdc4a",
    what: {
      en: "The Railway region where a new disk is made.",
      "pt-BR": "A região do Railway onde um disco novo é criado.",
    },
  },
  SCRATCHPAD_RAILWAY_BUCKET_REGION: {
    part: "deploy",
    readBy: ["deploy"],
    default: "iad",
    what: {
      en: "The Railway region where the bucket is made.",
      "pt-BR": "A região do Railway onde o bucket é criado.",
    },
  },
  SCRATCHPAD_ORIGIN_CNAME: {
    part: "deploy",
    readBy: ["deploy"],
    what: {
      en: "Where the address points, only for a first time that stops because Railway hasn't said it yet.",
      "pt-BR":
        "Para onde o endereço aponta, só para uma primeira vez que para porque o Railway ainda não disse.",
    },
  },

  PAD_RELEASES_API: {
    part: "developers",
    readBy: ["pad"],
    default: "https://api.github.com",
    what: "Another GitHub to look for releases of `pad` at, for tests. Who may have signed one is fixed in the program.",
  },
  PAD_COMMIT: {
    part: "developers",
    readBy: ["build"],
    what: "The commit a build says it is, where there is no Git to ask, as in the image.",
  },
  PAD_DEV_HOME: {
    part: "developers",
    readBy: ["scripts"],
    what: "The home `bun run pad` gives the `pad` it starts, in place of `.dev-home/`.",
  },
  PAD_REHEARSAL_HOME: {
    part: "developers",
    readBy: ["scripts"],
    what: "Where `bun run rehearse` keeps its servers and accounts, in place of `.rehearsal/`.",
  },
  PAD_CORPUS: {
    part: "developers",
    readBy: ["tests"],
    what: "An export whose notes the editor's round trip is also tried on.",
  },
  CHROME: {
    part: "developers",
    readBy: ["scripts", "tests"],
    what: "The Chrome or Chromium to run, by its path, in place of the one on the `PATH`.",
  },
  E2E_BROWSER: {
    part: "developers",
    readBy: ["scripts", "tests"],
    default: "chrome",
    what: "The browser of the browser tests: `chrome`, `firefox` or `webkit`.",
  },
  E2E_ARTIFACTS_DIR: {
    part: "developers",
    readBy: ["tests"],
    what: "Where a browser test that fails leaves what it saw.",
  },
  E2E_TRACE: {
    part: "developers",
    readBy: ["tests"],
    what: "Anything keeps Playwright's trace of a browser test that fails.",
  },
  E2E_PREBUILT_DIR: {
    part: "developers",
    readBy: ["scripts", "tests"],
    what: "The PWA that the browser tests share, set by `bun run test:e2e`.",
  },
  E2E_BROWSER_WS: {
    part: "developers",
    readBy: ["tests"],
    what: "The address of the browser that the browser tests share, set by `bun run test:e2e`.",
  },
  PROPERTY_SEED: {
    part: "developers",
    readBy: ["tests"],
    what: "Repeats the random run of a law that failed, which prints it.",
  },
  PROPERTY_PATH: {
    part: "developers",
    readBy: ["tests"],
    what: "With `PROPERTY_SEED`, goes straight to the smallest case that failed.",
  },
  PROPERTY_STATS: {
    part: "developers",
    readBy: ["tests"],
    what: "`1` prints how often a law reached each of its states.",
  },
  QUICK: {
    part: "developers",
    readBy: ["tests"],
    what: "Anything runs test/e2e/quick.test.ts, as `bun run test:quick` does.",
  },
  SHOT: {
    part: "developers",
    readBy: ["tests"],
    what: "Where the browser test of accounts saves a picture of the screen.",
  },

  PORT: {
    part: "others",
    readBy: ["server", "pad"],
    what: "The port a platform gives the server, which then answers on every interface.",
  },
  RAILWAY_PUBLIC_DOMAIN: {
    part: "others",
    readBy: ["server"],
    what: "The server's address at Railway, for links when `PAD_PUBLIC_URL` isn't set.",
  },
  RAILWAY_GIT_COMMIT_SHA: {
    part: "others",
    readBy: ["build"],
    what: "The commit Railway builds.",
  },
  NODE_ENV: {
    part: "others",
    readBy: ["server", "build"],
    what: "`production` logs JSON and serves the PWA as it was built. The image and scripts/start.sh set it.",
  },
  XDG_CONFIG_HOME: {
    part: "others",
    readBy: ["pad", "agents"],
    default: "~/.config",
    what: "Where a person's programs keep their settings, `pad`'s sign-in among them.",
  },
  XDG_DATA_HOME: {
    part: "others",
    readBy: ["server"],
    default: "~/.local/share",
    what: "Where a person's programs keep their data, the database among it.",
  },
  XDG_CACHE_HOME: {
    part: "others",
    readBy: ["agents"],
    default: "~/.cache",
    what: "Where a person's programs keep what they can make again.",
  },
  VISUAL: { part: "others", readBy: ["pad"], what: "The person's editor, for `pad edit`." },
  EDITOR: { part: "others", readBy: ["pad"], what: "The same, when `VISUAL` isn't set." },
  SystemRoot: {
    part: "others",
    readBy: ["server"],
    what: "Windows's own folder, without which no program starts there.",
  },
  CLAUDE_CONFIG_DIR: {
    part: "others",
    readBy: ["agents"],
    what: "Where Claude Code keeps its settings, when they were moved.",
  },
  CODEX_HOME: {
    part: "others",
    readBy: ["agents"],
    what: "Where Codex keeps its settings, when they were moved.",
  },
  HOME: { part: "others", readBy: ["tests"], what: "The person's folder." },
  PATH: { part: "others", readBy: ["tests"], what: "Where programs are looked for." },
  BUN_INSTALL_CACHE_DIR: {
    part: "others",
    readBy: ["tests"],
    what: "Where Bun keeps the packages it downloaded.",
  },
  FORCE_COLOR: {
    part: "others",
    readBy: ["tests"],
    what: "Colours in output that isn't a terminal.",
  },
  CLICOLOR_FORCE: { part: "others", readBy: ["tests"], what: "The same, for other programs." },
} as const satisfies Record<string, Setting>;

export type SettingName = keyof typeof SETTINGS;
