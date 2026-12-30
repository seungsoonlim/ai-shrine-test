/* AI 신당 — Cloudflare Worker "aishindang-prox" 소스
   대시보드 Workers & Pages → aishindang-prox → Edit code 에 붙여넣어 배포한다.
   - POST /chat : Cloudflare Workers AI(AI 바인딩 이름 env.AI)로 점사 답변을 만든다
   - GET|POST /tts : Azure Speech(순복 목소리)로 mp3를 만든다
   비밀 값은 코드가 아니라 Worker 시크릿/변수로 둔다: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION
   (AI 바인딩은 Settings → Bindings 에서 이름 AI 로 연결해 둔다) */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

/* 캐릭터별 목소리 프로필. 클라이언트는 ?voice=jakmyeong 같은 키만 넘긴다(임의 목소리 주입 차단) */
const VOICE_PROFILES = {
  seonnyeo: { voice: "ko-KR-SoonBokNeural", rate: "12%", pitch: "-25Hz" },
  jakmyeong: { voice: "ko-KR-Hyunsu:DragonHDLatestNeural", rate: "-5%", pitch: "-25Hz" },
};
const AZURE_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const MAX_TTS_CHARS = 600;

/* 채팅: 앞 모델이 실패하거나 늦으면 다음 모델로 넘어간다 */
const WAI_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/openai/gpt-oss-120b",
  "@cf/qwen/qwen3-30b-a3b",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/meta/llama-3.1-8b-instruct",
];
const WAI_TRY_TIMEOUT_MS = 8000;

function xmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function jsonHeaders(extra) {
  return { ...CORS, "Content-Type": "application/json", ...(extra || {}) };
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function extractContent(result) {
  if (!result) return "";
  if (typeof result === "string") return result;
  if (typeof result.response === "string") return result.response;
  const choice = result.choices && result.choices[0];
  if (choice && choice.message && typeof choice.message.content === "string") return choice.message.content;
  if (choice && typeof choice.text === "string") return choice.text;
  return "";
}

async function handleChat(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: CORS });
  let body;
  try { body = await request.json(); } catch { return new Response("Bad JSON", { status: 400, headers: CORS }); }
  const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  if (!messages.length) return new Response("messages required", { status: 400, headers: CORS });
  if (!env.AI || typeof env.AI.run !== "function") {
    return new Response(JSON.stringify({ error: { message: "AI binding missing" } }), { status: 500, headers: jsonHeaders() });
  }

  let lastError = "upstream unavailable";
  for (const model of WAI_MODELS) {
    try {
      const result = await withTimeout(env.AI.run(model, { messages }), WAI_TRY_TIMEOUT_MS);
      const content = (extractContent(result) || "").trim();
      if (!content) { lastError = `${model}: empty reply`; continue; }
      const payload = {
        id: "chatcmpl-" + Date.now(),
        object: "chat.completion",
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      };
      return new Response(JSON.stringify(payload), { status: 200, headers: jsonHeaders({ "X-Shrine-Model": model }) });
    } catch (error) {
      lastError = `${model}: ${String(error && error.message ? error.message : error)}`;
    }
  }
  return new Response(JSON.stringify({ error: { message: lastError } }), { status: 502, headers: jsonHeaders() });
}

async function handleTts(request, env, url) {
  if (request.method !== "GET" && request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: CORS });
  }
  let text = "";
  let voiceKey = "";
  if (request.method === "GET") {
    text = (url.searchParams.get("text") || "").trim();
    voiceKey = (url.searchParams.get("voice") || "").trim();
  } else {
    let body = null;
    try { body = await request.json(); } catch { body = null; }
    text = body && typeof body.text === "string" ? body.text.trim() : "";
    voiceKey = body && typeof body.voice === "string" ? body.voice.trim() : "";
  }
  if (!text) return new Response("text required", { status: 400, headers: CORS });
  if (!env.AZURE_SPEECH_KEY) return new Response("AZURE_SPEECH_KEY missing", { status: 500, headers: CORS });
  const region = env.AZURE_SPEECH_REGION || "koreacentral";
  const profile = VOICE_PROFILES[voiceKey] || VOICE_PROFILES.seonnyeo;
  const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ko-KR'>" +
    "<voice name='" + profile.voice + "'><prosody rate='" + profile.rate + "' pitch='" + profile.pitch + "'>" +
    xmlEscape(text.slice(0, MAX_TTS_CHARS)) + "</prosody></voice></speak>";
  const upstream = await fetch("https://" + region + ".tts.speech.microsoft.com/cognitiveservices/v1", {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": env.AZURE_SPEECH_KEY,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": AZURE_FORMAT,
      "User-Agent": "ai-shrine-worker",
    },
    body: ssml,
  });
  if (!upstream.ok) {
    const detail = (await upstream.text()).slice(0, 300);
    return new Response("azure error " + upstream.status + ": " + detail, { status: 502, headers: CORS });
  }
  const audio = await upstream.arrayBuffer();
  return new Response(audio, {
    status: 200,
    headers: { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=3600" },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    if (url.pathname === "/tts") return handleTts(request, env, url);
    if (url.pathname === "/chat") return handleChat(request, env);
    return new Response("Not found", { status: 404, headers: CORS });
  },
};
