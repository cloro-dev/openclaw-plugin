import { Type } from "typebox";
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";

type CloroPluginConfig = {
  apiKey?: string;
  baseUrl?: string;
  defaultCountry?: string;
  timeoutSeconds?: number;
};

const DEFAULT_BASE_URL = "https://api.cloro.dev";
const DEFAULT_COUNTRY = "us";
const DEFAULT_TIMEOUT_SECONDS = 300;

async function cloroRequest(
  cfg: CloroPluginConfig,
  path: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const apiKey = cfg.apiKey ?? process.env.CLORO_API_KEY;
  if (!apiKey) {
    throw new Error(
      "cloro API key missing. Set the CLORO_API_KEY environment variable or " +
        '"plugins.entries.cloro.config.apiKey" in openclaw.json. ' +
        "Get a key at https://dashboard.cloro.com.",
    );
  }
  const controller = new AbortController();
  const timeoutSeconds = cfg.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
  const timer = setTimeout(() => controller.abort(), timeoutSeconds * 1000);
  try {
    const res = await fetch(`${cfg.baseUrl ?? DEFAULT_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`cloro API error (HTTP ${res.status}): ${text.slice(0, 2000)}`);
    }
    return JSON.parse(text);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(
        `cloro request timed out after ${timeoutSeconds}s. Monitor requests drive ` +
          "real provider sessions and can take a while; raise " +
          '"plugins.entries.cloro.config.timeoutSeconds" if this happens often.',
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function toToolResult(data: unknown) {
  const payload =
    typeof data === "object" && data !== null && "result" in data
      ? (data as { result: unknown }).result
      : data;
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

/** Prompt-based assistant providers that share the same request shape. */
const ASSISTANT_PROVIDERS = [
  {
    tool: "cloro_chatgpt",
    path: "/v1/monitor/chatgpt",
    description:
      "Ask the real ChatGPT web app a prompt via cloro and get the parsed answer with cited sources. " +
      "Use for AI-visibility monitoring: how ChatGPT answers a question, which brands it mentions, and which sources it cites.",
  },
  {
    tool: "cloro_gemini",
    path: "/v1/monitor/gemini",
    description:
      "Ask Google Gemini a prompt via cloro and get the parsed answer with cited sources. " +
      "Use for AI-visibility monitoring of Gemini answers, brand mentions, and citations.",
  },
  {
    tool: "cloro_bing_aimode",
    path: "/v1/monitor/bing/aimode",
    description:
      "Ask Bing AI Mode a prompt via cloro and get the parsed answer with cited sources " +
      "and citation pills. Use for AI-visibility monitoring of Bing AI Mode answers, brand mentions, and citations. " +
      "The prompt can have a maximum of 3,500 characters after URL encoding, fewer for non-Latin scripts.",
  },
  {
    tool: "cloro_meta_ai",
    path: "/v1/monitor/meta-ai",
    description:
      "Ask Meta AI a prompt via cloro and get the parsed answer with cited sources " +
      "and citation pills. Use for AI-visibility monitoring of Meta AI answers, brand mentions, and citations. " +
      "The prompt can have a maximum of 10,000 characters. Not available in CN and RU. " +
      "Meta AI gives no answer to some product prompts (for example 'best X'); those calls fail, and a retry does not help.",
  },
] as const;

export default definePluginEntry({
  id: "cloro",
  name: "cloro",
  description:
    "Monitor how AI assistants and Google answer any prompt: real ChatGPT, Gemini, " +
    "Google AI Mode, Bing AI Mode, Meta AI, Google Search, Bing Search, and Google News responses with parsed text and cited sources.",
  register(api) {
    const cfg = (api.pluginConfig ?? {}) as CloroPluginConfig;
    const defaultCountry = cfg.defaultCountry ?? DEFAULT_COUNTRY;

    for (const provider of ASSISTANT_PROVIDERS) {
      api.registerTool({
        name: provider.tool,
        description: provider.description,
        parameters: Type.Object({
          prompt:
            provider.tool === "cloro_chatgpt"
              ? Type.Union(
                  [
                    Type.String(),
                    Type.Array(Type.String(), { minItems: 1, maxItems: 5 }),
                  ],
                  {
                    description:
                      "The prompt to send to ChatGPT, or an array of up to 5 prompts for a multi-turn " +
                      "conversation. ChatGPT answers the prompts in order and the result is an array " +
                      "with one response for each prompt. Each prompt after the first adds +1 credit and more time.",
                  },
                )
              : Type.String({ description: "The prompt to send to the assistant" }),
          country: Type.Optional(
            Type.String({
              description: `ISO 3166-1 alpha-2 country code for a localized response (default: ${defaultCountry})`,
            }),
          ),
          state: Type.Optional(
            Type.String({
              description:
                "US state code (e.g. CA, TX) for state-level geo-targeting. Only valid with country 'us'. Adds +2 credits.",
            }),
          ),
        }),
        async execute(_id, params) {
          const country = params.country ?? defaultCountry;
          const body: Record<string, unknown> = {
            prompt: params.prompt,
            // The Bing AI Mode and Meta AI endpoints accept only upper-case country codes.
            country:
              provider.tool === "cloro_bing_aimode" || provider.tool === "cloro_meta_ai"
                ? country.toUpperCase()
                : country,
          };
          if (params.state) body.state = params.state;
          return toToolResult(await cloroRequest(cfg, provider.path, body));
        },
      });
    }

    api.registerTool({
      name: "cloro_aimode",
      description:
        "Ask Google AI Mode a prompt via cloro and get the parsed answer with cited sources. " +
        "Use for AI-visibility monitoring of Google's AI Mode answers, brand mentions, and citations.",
      parameters: Type.Object({
        prompt: Type.String({ description: "The prompt to send to Google AI Mode" }),
        country: Type.Optional(
          Type.String({
            description: `ISO 3166-1 alpha-2 country code for a localized response (default: ${defaultCountry})`,
          }),
        ),
        location: Type.Optional(
          Type.String({
            description:
              "Google canonical location for geo-targeted results, e.g. 'Austin,Texas,United States'",
          }),
        ),
      }),
      async execute(_id, params) {
        const body: Record<string, unknown> = {
          prompt: params.prompt,
          country: params.country ?? defaultCountry,
        };
        if (params.location) body.location = params.location;
        return toToolResult(await cloroRequest(cfg, "/v1/monitor/aimode", body));
      },
    });

    api.registerTool({
      name: "cloro_google",
      description:
        "Run a Google Search via cloro and get structured results: organic results, People Also Ask, " +
        "related searches, knowledge graph, and optionally the AI Overview with its cited sources. " +
        "Use to check rankings or whether a brand appears in Google's AI Overview.",
      parameters: Type.Object({
        query: Type.String({ description: "The search query to execute on Google" }),
        country: Type.Optional(
          Type.String({
            description: `ISO 3166-1 alpha-2 country code for localized results (default: ${defaultCountry})`,
          }),
        ),
        location: Type.Optional(
          Type.String({
            description:
              "Google canonical location for geo-targeted results, e.g. 'Austin,Texas,United States'",
          }),
        ),
        device: Type.Optional(
          Type.String({
            description:
              "Device type: 'desktop' (default), 'mobile', 'ios' (Safari on iPhone) or 'android' (Chrome on Android)",
          }),
        ),
        pages: Type.Optional(
          Type.Number({
            description:
              "Number of result pages to fetch (default 1; +2 credits per extra page). 1-3 without infiniteScroll: " +
              "Google asks for sign-in on page 4 and later, so a request past result 30 returns a 400. " +
              "Up to 10 with infiniteScroll on a phone.",
          }),
        ),
        infiniteScroll: Type.Optional(
          Type.Boolean({
            description:
              "Phones only: set device to 'mobile', 'ios' or 'android' ('desktop' returns a 400). " +
              "Loads pages 2 to `pages` below page 1, as Google's phone page does when you press " +
              "\"More search results\", and returns them as one page. This is the only way to get results " +
              "past page 3. Every result has page 1 and position counts on from 1. Same cost as the same number of pages.",
          }),
        ),
        aiOverview: Type.Optional(
          Type.Boolean({
            description: "Include Google's AI Overview as markdown with sources (+2 credits)",
          }),
        ),
      }),
      async execute(_id, params) {
        const body: Record<string, unknown> = {
          query: params.query,
          country: params.country ?? defaultCountry,
        };
        if (params.location) body.location = params.location;
        if (params.device) body.device = params.device;
        if (params.pages) body.pages = params.pages;
        if (params.infiniteScroll) body.infiniteScroll = true;
        if (params.aiOverview) body.include = { aioverview: { markdown: true } };
        return toToolResult(await cloroRequest(cfg, "/v1/monitor/google", body));
      },
    });

    api.registerTool({
      name: "cloro_bing",
      description:
        "Run a Bing search via cloro and get the organic results, the ads and, as an option, the AI Overview " +
        "(Bing's AI summary at the top of the results page) with its cited sources. " +
        "Use to check Bing rankings or whether a brand appears in Bing's AI Overview. " +
        "The query can have a maximum of 3,500 characters after URL encoding, fewer for non-Latin scripts. " +
        "Not available in CN, KR and RU.",
      parameters: Type.Object({
        query: Type.String({ description: "The search query to execute on Bing" }),
        country: Type.Optional(
          Type.String({
            description: `ISO 3166-1 alpha-2 country code. It sets the Bing market (default: ${defaultCountry})`,
          }),
        ),
        pages: Type.Optional(
          Type.Number({
            description: "Number of result pages to fetch, 1-10 (default 1; +2 credits per extra page)",
          }),
        ),
        first: Type.Optional(
          Type.Number({
            description:
              "The result to start at (default 1). Bing shows no AI Overview when it is more than 1",
          }),
        ),
        aiOverview: Type.Optional(
          Type.Boolean({
            description: "Include Bing's AI Overview as markdown with sources (+2 credits)",
          }),
        ),
      }),
      async execute(_id, params) {
        // The Bing endpoint accepts only upper-case country codes.
        const body: Record<string, unknown> = {
          query: params.query,
          country: (params.country ?? defaultCountry).toUpperCase(),
        };
        if (params.pages) body.pages = params.pages;
        if (params.first) body.first = params.first;
        if (params.aiOverview) body.include = { aioverview: { markdown: true } };
        return toToolResult(await cloroRequest(cfg, "/v1/monitor/bing", body));
      },
    });

    api.registerTool({
      name: "cloro_google_news",
      description:
        "Search Google News via cloro and get structured news articles with titles, snippets, " +
        "sources, and publish dates. Use for news and media monitoring.",
      parameters: Type.Object({
        query: Type.String({ description: "The search query to execute on Google News" }),
        country: Type.Optional(
          Type.String({
            description: `ISO 3166-1 alpha-2 country code for localized results (default: ${defaultCountry})`,
          }),
        ),
        pages: Type.Optional(
          Type.Number({
            description: "Number of result pages to fetch, 1-10 (default 1; +2 credits per extra page)",
          }),
        ),
      }),
      async execute(_id, params) {
        const body: Record<string, unknown> = {
          query: params.query,
          country: params.country ?? defaultCountry,
        };
        if (params.pages) body.pages = params.pages;
        return toToolResult(await cloroRequest(cfg, "/v1/monitor/google/news", body));
      },
    });
  },
});
