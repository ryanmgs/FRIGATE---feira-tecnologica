
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// ============================================
// CONFIGURACAO E UTILITARIOS
// ============================================

function createActionError(message, status = 500) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@./:\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPhrase(value) {
  return String(value ?? "")
    .trim()
    .replace(/^[\s:,-]+|[\s.!?,;:]+$/g, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
}

function editDistance(a, b) {
  const left = normalizeText(a);
  const right = normalizeText(b);

  const matrix = Array.from(
    { length: left.length + 1 },
    () => new Array(right.length + 1).fill(0)
  );

  for (let i = 0; i <= left.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= right.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= left.length; i++) {
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;

      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );

      if (
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      ) {
        matrix[i][j] = Math.min(
          matrix[i][j],
          matrix[i - 2][j - 2] + cost
        );
      }
    }
  }

  return matrix[left.length][right.length];
}

function similarity(a, b) {
  const left = normalizeText(a);
  const right = normalizeText(b);
  const longest = Math.max(left.length, right.length);

  if (!longest) return 1;

  return 1 - editDistance(left, right) / longest;
}

// ============================================
// CATALOGO DE SITES E APELIDOS
// ============================================

const SERVICES = [
  {
    id: "youtube",
    aliases: ["youtube", "you tube", "youtub", "yutub", "youtbe", "youube"],
    url: "https://www.youtube.com/",
  },
  {
    id: "spotify",
    aliases: ["spotify", "spotfy", "spotif", "spotifi", "spotifay", "spotfiy"],
    url: "https://open.spotify.com/",
  },
  {
    id: "google",
    aliases: ["google", "gogle", "gugle"],
    url: "https://www.google.com/",
  },
  {
    id: "canva",
    aliases: ["canva"],
    url: "https://www.canva.com/",
  },
  {
    id: "gmail",
    aliases: ["gmail", "g mail"],
    url: "https://mail.google.com/",
  },
  {
    id: "instagram",
    aliases: ["instagram", "instagran", "insta"],
    url: "https://www.instagram.com/",
  },
  {
    id: "tiktok",
    aliases: ["tiktok", "tik tok"],
    url: "https://www.tiktok.com/",
  },
  {
    id: "twitch",
    aliases: ["twitch", "twicht"],
    url: "https://www.twitch.tv/",
  },
  {
    id: "discord",
    aliases: ["discord", "discor"],
    url: "https://discord.com/app",
  },
  {
    id: "github",
    aliases: ["github", "git hub"],
    url: "https://github.com/",
  },
  {
    id: "chatgpt",
    aliases: ["chatgpt", "chat gpt"],
    url: "https://chatgpt.com/",
  },
  {
    id: "whatsapp",
    aliases: ["whatsapp", "whats app", "zap web"],
    url: "https://web.whatsapp.com/",
  },
  {
    id: "netflix",
    aliases: ["netflix", "netflx"],
    url: "https://www.netflix.com/",
  },
];

function findService(message) {
  const normalized = normalizeText(message);

  // Primeiro: correspondência exata ou apelido conhecido.
  for (const service of SERVICES) {
    for (const alias of service.aliases) {
      const normalizedAlias = normalizeText(alias);

      if (` ${normalized} `.includes(` ${normalizedAlias} `)) {
        return service;
      }
    }
  }

  // Segundo: tolerância a pequenos erros de digitação.
  const words = normalized.split(" ").filter(Boolean);

  let bestMatch = null;
  let bestDistance = Infinity;

  for (const service of SERVICES) {
    for (const alias of service.aliases) {
      const normalizedAlias = normalizeText(alias);

      // Correspondência aproximada somente para nomes de uma palavra.
      if (normalizedAlias.includes(" ")) continue;

      for (const word of words) {
        if (word.length < 4 || normalizedAlias.length < 4) continue;

        const distance = editDistance(word, normalizedAlias);
        const limit = normalizedAlias.length >= 7 ? 2 : 1;

        if (distance <= limit && distance < bestDistance) {
          bestDistance = distance;
          bestMatch = service;
        }
      }
    }
  }

  return bestMatch;
}

function hasOpenIntent(text) {
  return /\b(abra|abre|abrir|acessar|acesse|entrar|entre|visitar|visite|inicie|iniciar|executar|execute|va para|ir para|quero abrir|abra o site)\b/i.test(
    normalizeText(text)
  );
}

function hasSearchIntent(text) {
  return /\b(busque|busca|buscar|pesquise|pesquisa|pesquisar|procure|procura|procurar|encontre|encontrar|ache|achar|pesquisar por|buscar por|quero ouvir|gostaria de ouvir|toque|toca|ouca|ouvir|assistir|assista)\b/i.test(
    normalizeText(text)
  );
}

function extractSearchTerms(text, serviceId) {
  let query = String(text ?? "").trim();

  query = query.replace(
    /^.*?\b(?:busque|busca|buscar|pesquise|pesquisa|pesquisar|procure|procura|procurar|encontre|encontrar|ache|achar)\b\s*(?:por\s+)?/i,
    ""
  );

  query = query.replace(
    /\s+\b(?:no|na|pelo|pela|em|dentro do|dentro da)\s+(?:site\s+|app\s+)?(?:youtube|you\s*tube|spotify|spotfy|google)\b.*$/i,
    ""
  );

  if (serviceId === "youtube") {
    query = query.replace(/^\s*(?:videos?|clipes?)\s+(?:de|sobre)\s+/i, "");
  }

  return cleanPhrase(query);
}

function parseYouTubeChannelRequest(text) {
  const channelMatch = text.match(
    /\b(?:do canal|da canal|canal)\s+(.+?)(?=\s+(?:sobre|falando sobre|a respeito de|com o tema)\s+|[.!?]*$)/i
  );

  if (!channelMatch) return null;

  const channel = cleanPhrase(channelMatch[1]);

  const topicMatch = text.match(
    /\b(?:sobre|falando sobre|a respeito de|com o tema)\s+(.+?)\s*$/i
  );

  const topic = topicMatch
    ? cleanPhrase(topicMatch[1].replace(/\s+(?:no|na)\s+youtube\s*$/i, ""))
    : "";

  if (!channel) return null;

  return { channel, topic };
}

function parseSpotifyRequest(text) {
  const normalized = normalizeText(text);

  let kind = "track";

  if (/\bplaylist\b/.test(normalized)) {
    kind = "playlist";
  } else if (/\balbum\b/.test(normalized)) {
    kind = "album";
  } else if (/\b(artista|cantor|cantora|banda)\b/.test(normalized)) {
    kind = "artist";
  }

  // Captura o nome após o tipo: música, playlist, álbum ou artista.
  const typedMatch = text.match(
    /\b(?:musica|música|faixa|canção|cancao|playlist|album|álbum|artista|cantor|cantora|banda)\b\s+(?:chamada\s+|com o nome\s+)?(.+?)(?=\s+(?:no|na|pelo|pela)\s+(?:app\s+)?(?:spotify|spotfy)\b|[.!?]*$)/i
  );

  let query = typedMatch?.[1] ?? "";

  if (!query) {
    query = text
      .replace(/^.*?\b(?:spotify|spotfy|spotif|spotifi)\b/i, "")
      .replace(/^.*?\b(?:busque|busca|buscar|pesquise|pesquisa|pesquisar|procure|procura|procurar|encontre|encontrar|ache|achar|abra|abre|abrir|toque|toca|ouca|ouça|ouvir|quero ouvir|gostaria de ouvir)\b\s*/i, "")
      .replace(/^\s*(?:a|o|uma|um)\s+/i, "");
  }

  query = query
    .replace(/\b(?:no|na|pelo|pela)\s+(?:app\s+)?(?:spotify|spotfy|spotif|spotifi)\b/gi, "")
    .replace(/\b(?:spotify|spotfy|spotif|spotifi)\b/gi, "")
    .replace(/^\s*(?:a|o|uma|um)\s+/i, "")
    .replace(/^\s*(?:musica|música|faixa|canção|cancao|playlist|album|álbum|artista|cantor|cantora|banda)\s+/i, "")
    .replace(/^\s*(?:chamada|com o nome)\s+/i, "");

  return {
    kind,
    query: cleanPhrase(query),
  };
}

function cleanActionText(value) {
  let text = String(value || "").trim();

  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'")) ||
    (text.startsWith("“") && text.endsWith("”"))
  ) {
    text = text.slice(1, -1).trim();
  }

  return text;
}

// ============================================
// DETECCAO DA ACAO
// ============================================

export function detectLocalAction(message) {
  const text = String(message || "").trim();
  if (!text) return null;

  // Bloco de Notas: criar arquivo e escrever texto.
  const writeAfterOpening = text.match(
    /^(?:(?:por favor)\s+)?(?:abra|abre|abrir)\s+(?:o\s+)?(?:bloco de notas|notepad)\s+(?:e|,)?\s*(?:escreva|escreve|digite|digita|coloque|anote)\s*(?:no arquivo)?\s*[:,-]?\s*([\s\S]+)$/i
  );

  if (writeAfterOpening?.[1]?.trim()) {
    return {
      type: "notepad.write",
      content: cleanActionText(writeAfterOpening[1]),
    };
  }

  const writeBeforeApp = text.match(
    /^(?:(?:por favor)\s+)?(?:escreva|escreve|digite|digita|coloque|anote)\s+(?:no|dentro do)\s+(?:bloco de notas|notepad)\s*(?:(?:o seguinte texto|com o texto)\s*)?[:,-]\s*([\s\S]+)$/i
  );

  if (writeBeforeApp?.[1]?.trim()) {
    return {
      type: "notepad.write",
      content: cleanActionText(writeBeforeApp[1]),
    };
  }

  const writeAfterText = text.match(
    /^(?:(?:por favor)\s+)?(?:escreva|escreve|digite|digita|coloque|anote)\s+([\s\S]+?)\s+(?:no|dentro do)\s+(?:bloco de notas|notepad)[.!?]*$/i
  );

  if (writeAfterText?.[1]?.trim()) {
    return {
      type: "notepad.write",
      content: cleanActionText(writeAfterText[1]),
    };
  }

  if (
    /^(?:(?:por favor|você pode|pode|poderia|quero que|preciso que)\s+)?(?:abrir|abra|abre|iniciar|inicie|inicia|executar|execute)\s+(?:o\s+)?(?:bloco de notas|notepad)(?:\s+(?:pra mim|para mim))?[.!?]*$/i.test(text)
  ) {
    return { type: "notepad.open" };
  }

  const service = findService(text);
  const openIntent = hasOpenIntent(text);
  const searchIntent = hasSearchIntent(text);

  if (service?.id === "youtube") {
    const channelRequest = parseYouTubeChannelRequest(text);

    if (channelRequest) {
      return {
        type: "youtube.channelSearch",
        channel: channelRequest.channel,
        query: channelRequest.topic,
      };
    }

    if (searchIntent) {
      const query = extractSearchTerms(text, "youtube");

      if (query) {
        return {
          type: "youtube.search",
          query,
        };
      }
    }

    if (openIntent) {
      return { type: "youtube.open" };
    }
  }

  if (service?.id === "spotify") {
    const spotifyRequest = parseSpotifyRequest(text);

    if ((searchIntent || openIntent) && spotifyRequest.query) {
      return {
        type: "spotify.search",
        kind: spotifyRequest.kind,
        query: spotifyRequest.query,
      };
    }

    if (openIntent) {
      return { type: "spotify.open" };
    }
  }

  if (service?.id === "google") {
    if (searchIntent) {
      const query = extractSearchTerms(text, "google");

      if (query) {
        return {
          type: "google.search",
          query,
        };
      }
    }

    if (openIntent) {
      return { type: "google.open" };
    }
  }

  // Outros sites conhecidos.
  if (service && openIntent) {
    return {
      type: "browser.open",
      service: service.id,
      url: service.url,
    };
  }

  // Sites não cadastrados: busca o nome no Google em vez de falhar.
  if (openIntent) {
    const siteMatch = text.match(
      /\b(?:abra|abre|abrir|acesse|acessar|visite|visitar)\s+(?:o\s+)?(?:site|pagina|página|aplicativo|app)\s+(?:do|da|de)?\s*(.+)$/i
    );

    if (siteMatch?.[1]) {
      const requestedSite = cleanPhrase(siteMatch[1]);

      const hasDomain = /(?:https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(
        requestedSite
      );

      if (hasDomain) {
        const candidate = /^https?:\/\//i.test(requestedSite)
          ? requestedSite
          : `https://${requestedSite.replace(/^www\./i, "www.")}`;

        try {
          const url = new URL(candidate);

          if (url.protocol === "https:" || url.protocol === "http:") {
            return {
              type: "browser.openUrl",
              url: url.toString(),
            };
          }
        } catch {
          // Usa a busca do Google logo abaixo.
        }
      }

      return {
        type: "google.search",
        query: requestedSite,
      };
    }
  }

  return null;
}

// ============================================
// ABRIR URL NO NAVEGADOR PADRAO
// ============================================

function openExternalUrl(rawUrl) {
  let parsed;

  try {
    parsed = new URL(rawUrl);
  } catch {
    throw createActionError("O endereço solicitado não é válido.", 400);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw createActionError(
      "Por segurança, só posso abrir endereços HTTP ou HTTPS.",
      400
    );
  }

  return new Promise((resolve, reject) => {
    let command;
    let args;

    if (process.platform === "win32") {
      command = "rundll32.exe";
      args = ["url.dll,FileProtocolHandler", parsed.toString()];
    } else if (process.platform === "darwin") {
      command = "open";
      args = [parsed.toString()];
    } else {
      command = "xdg-open";
      args = [parsed.toString()];
    }

    const child = spawn(command, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });

    child.once("error", (error) => {
      reject(
        createActionError(
          `Não consegui abrir o navegador: ${error.message}`,
          500
        )
      );
    });

    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

// ============================================
// BLOCO DE NOTAS
// ============================================

function launchNotepad(filePath = null) {
  return new Promise((resolve, reject) => {
    if (process.platform !== "win32") {
      reject(
        createActionError(
          "A abertura do Bloco de Notas está configurada para Windows.",
          501
        )
      );
      return;
    }

    const windowsDirectory = process.env.WINDIR || "C:\\Windows";

    const notepadExecutable = join(
      windowsDirectory,
      "System32",
      "notepad.exe"
    );

    const child = spawn(
      notepadExecutable,
      filePath ? [filePath] : [],
      {
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      }
    );

    child.once("error", (error) => {
      reject(
        createActionError(
          `Não consegui iniciar o Bloco de Notas: ${error.message}`,
          500
        )
      );
    });

    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

// ============================================
// YOUTUBE DATA API (OPCIONAL)
// ============================================

async function youtubeApiSearch(params) {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) return null;

  const url = new URL("https://www.googleapis.com/youtube/v3/search");

  url.searchParams.set("part", "snippet");
  url.searchParams.set("key", apiKey);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url);
  const data = await response.json();

  if (!response.ok) {
    throw createActionError(
      data?.error?.message || "A busca do YouTube falhou.",
      response.status
    );
  }

  return data;
}

async function executeYouTubeChannelSearch(action) {
  const channelName = cleanPhrase(action.channel);
  const topic = cleanPhrase(action.query || "");

  // Com chave de API, encontra o canal e restringe a busca ao channelId.
  if (process.env.YOUTUBE_API_KEY) {
    try {
      const channelData = await youtubeApiSearch({
        q: channelName,
        type: "channel",
        maxResults: 5,
      });

      const channels = channelData?.items ?? [];

      const bestChannel = channels
        .map((item) => ({
          item,
          score: Math.max(
            similarity(channelName, item?.snippet?.title || ""),
            normalizeText(item?.snippet?.title || "").includes(
              normalizeText(channelName)
            )
              ? 0.85
              : 0
          ),
        }))
        .sort((a, b) => b.score - a.score)[0];

      if (
        bestChannel?.item?.id?.channelId &&
        bestChannel.score >= 0.35
      ) {
        const channelId = bestChannel.item.id.channelId;

        if (topic) {
          const videoData = await youtubeApiSearch({
            q: topic,
            channelId,
            type: "video",
            order: "relevance",
            maxResults: 5,
          });

          const video = videoData?.items?.find(
            (item) => item?.id?.videoId
          );

          if (video?.id?.videoId) {
            await openExternalUrl(
              `https://www.youtube.com/watch?v=${encodeURIComponent(
                video.id.videoId
              )}`
            );

            return `Encontrei um vídeo de ${bestChannel.item.snippet.title} sobre ${topic} e abri no YouTube: ${video.snippet?.title || "vídeo encontrado"}.`;
          }
        } else {
          await openExternalUrl(
            `https://www.youtube.com/channel/${encodeURIComponent(
              channelId
            )}/videos`
          );

          return `Abri a página de vídeos do canal ${bestChannel.item.snippet.title} no YouTube.`;
        }
      }
    } catch (error) {
      console.warn(
        "FRIGATE: busca avançada do YouTube indisponível; usando pesquisa web.",
        error.message
      );
    }
  }

  // Sem API key, abre uma pesquisa com o nome do canal e o assunto.
  const query = topic
    ? `"${channelName}" ${topic}`
    : `"${channelName}" videos`;

  const url = new URL("https://www.youtube.com/results");

  url.searchParams.set("search_query", query);

  await openExternalUrl(url.toString());

  if (process.env.YOUTUBE_API_KEY) {
    return `Não consegui confirmar o canal pela API. Abri uma busca no YouTube por vídeos de ${channelName}${topic ? ` sobre ${topic}` : ""}. Confira se os resultados pertencem ao canal correto.`;
  }

  return `Abri uma busca no YouTube por vídeos de ${channelName}${topic ? ` sobre ${topic}` : ""}. Sem a chave da API, o YouTube pode mostrar resultados de outros canais também.`;
}

// ============================================
// SPOTIFY WEB API (OPCIONAL)
// ============================================

let spotifyTokenCache = {
  token: "",
  expiresAt: 0,
};

async function getSpotifyAccessToken() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

  if (!clientId || !clientSecret) return null;

  if (
    spotifyTokenCache.token &&
    Date.now() < spotifyTokenCache.expiresAt
  ) {
    return spotifyTokenCache.token;
  }

  const credentials = Buffer.from(
    `${clientId}:${clientSecret}`
  ).toString("base64");

  const response = await fetch(
    "https://accounts.spotify.com/api/token",
    {
      method: "POST",

      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },

      body: new URLSearchParams({
        grant_type: "client_credentials",
      }),
    }
  );

  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw createActionError(
      "Não consegui autenticar a busca no Spotify. Confira as credenciais do aplicativo.",
      response.status || 500
    );
  }

  spotifyTokenCache = {
    token: data.access_token,
    expiresAt:
      Date.now() + Math.max(60, data.expires_in - 60) * 1000,
  };

  return spotifyTokenCache.token;
}

async function searchSpotifyCatalog(action) {
  const token = await getSpotifyAccessToken();

  if (!token) return null;

  const kind = ["track", "playlist", "album", "artist"].includes(
    action.kind
  )
    ? action.kind
    : "track";

  const params = new URLSearchParams({
    q: action.query,
    type: kind,
    limit: "5",
  });

  const response = await fetch(
    `https://api.spotify.com/v1/search?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw createActionError(
      data?.error?.message || "A busca no Spotify falhou.",
      response.status
    );
  }

  const items = data?.[`${kind}s`]?.items ?? [];

  if (!items.length) return null;

  const best = items
    .map((item) => {
      const artists = (item.artists ?? [])
        .map((artist) => artist.name)
        .join(" ");

      const label = `${item.name || ""} ${artists}`.trim();

      return {
        item,
        score: similarity(action.query, label),
      };
    })
    .sort((a, b) => b.score - a.score)[0];

  // Evita abrir um resultado que pareça não corresponder ao pedido.
  if (!best || best.score < 0.22) return null;

  const spotifyUrl = best.item.external_urls?.spotify;

  if (!spotifyUrl) return null;

  return {
    url: spotifyUrl,
    name: best.item.name,
    artists: (best.item.artists ?? [])
      .map((artist) => artist.name)
      .join(", "),
    kind,
  };
}

async function executeSpotifySearch(action) {
  const query = cleanPhrase(action.query);

  if (!query) {
    await openExternalUrl("https://open.spotify.com/");

    return "Abri o Spotify. Não consegui identificar o nome da música ou playlist que você queria procurar.";
  }

  try {
    const result = await searchSpotifyCatalog({
      ...action,
      query,
    });

    if (result) {
      await openExternalUrl(result.url);

      const typeLabel = {
        track: "música",
        playlist: "playlist",
        album: "álbum",
        artist: "artista",
      }[result.kind] || "resultado";

      return `Encontrei ${typeLabel}: ${result.name}${result.artists ? `, de ${result.artists}` : ""}. Abri a página no Spotify. A reprodução pode precisar ser iniciada no próprio Spotify.`;
    }
  } catch (error) {
    console.warn(
      "FRIGATE: busca direta do Spotify indisponível; usando página de pesquisa.",
      error.message
    );
  }

  const url = new URL(
    `https://open.spotify.com/search/${encodeURIComponent(query)}`
  );

  await openExternalUrl(url.toString());

  return `Abri os resultados de busca do Spotify para "${query}". Se a busca direta do catálogo estiver configurada, o FRIGATE poderá abrir o item específico; sem ela, você precisará selecionar o resultado.`;
}

// ============================================
// EXECUTOR LOCAL
// ============================================

export async function executeLocalAction(action) {
  if (action?.type === "notepad.open") {
    await launchNotepad();

    return "Abri o Bloco de Notas no seu computador.";
  }

  if (action?.type === "notepad.write") {
    const content = String(action.content || "").trim();

    if (!content) {
      throw createActionError(
        "Não recebi o texto que você deseja colocar no Bloco de Notas.",
        400
      );
    }

    if (content.length > 20000) {
      throw createActionError(
        "O texto é muito grande. O limite atual é de 20.000 caracteres.",
        400
      );
    }

    const documentsFolder = join(
      homedir(),
      "Documents",
      "FRIGATE"
    );

    await mkdir(documentsFolder, { recursive: true });

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-");

    const fileName = `Nota FRIGATE ${timestamp}.txt`;
    const filePath = join(documentsFolder, fileName);

    await writeFile(filePath, content, {
      encoding: "utf8",
      flag: "wx",
    });

    try {
      await launchNotepad(filePath);

      return `Pronto! Salvei seu texto no arquivo "${fileName}" e abri no Bloco de Notas. Ele está em Documentos\\FRIGATE.`;
    } catch (error) {
      return `Seu texto foi salvo no arquivo "${fileName}" dentro de Documentos\\FRIGATE, mas não consegui abrir o Bloco de Notas automaticamente. Motivo: ${error.message}`;
    }
  }

  if (action?.type === "youtube.open") {
    await openExternalUrl("https://www.youtube.com/");

    return "Abri o YouTube.";
  }

  if (action?.type === "youtube.search") {
    const url = new URL("https://www.youtube.com/results");

    url.searchParams.set("search_query", action.query);

    await openExternalUrl(url.toString());

    return `Abri os resultados do YouTube para "${action.query}".`;
  }

  if (action?.type === "youtube.channelSearch") {
    return await executeYouTubeChannelSearch(action);
  }

  if (action?.type === "spotify.open") {
    await openExternalUrl("https://open.spotify.com/");

    return "Abri o Spotify.";
  }

  if (action?.type === "spotify.search") {
    return await executeSpotifySearch(action);
  }

  if (action?.type === "google.open") {
    await openExternalUrl("https://www.google.com/");

    return "Abri o Google.";
  }

  if (action?.type === "google.search") {
    const url = new URL("https://www.google.com/search");

    url.searchParams.set("q", action.query);

    await openExternalUrl(url.toString());

    return `Abri uma pesquisa do Google por "${action.query}".`;
  }

  if (action?.type === "browser.open") {
    const service = SERVICES.find(
      (item) => item.id === action.service
    );

    const url = action.url || service?.url;

    if (!url) {
      throw createActionError(
        "Não encontrei o endereço desse site.",
        400
      );
    }

    await openExternalUrl(url);

    return `Abri ${action.service}.`;
  }

  if (action?.type === "browser.openUrl") {
    await openExternalUrl(action.url);

    return `Abri o site ${action.url}.`;
  }

  throw createActionError(
    "Essa ação ainda não está disponível no FRIGATE.",
    400
  );
}
