// Моника: чат + голос Fish Audio. Нужен Node.js 18+, зависимостей нет.
const http = require("http");
const { ANTHROPIC_API_KEY, FISH_API_KEY, APP_PASSWORD } = process.env;
const VOICE_ID = process.env.FISH_VOICE_ID || "8ef23519b6314cf984fe494ba6bb182d";
const FISH_MODEL = process.env.FISH_MODEL || "s2-pro";
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const PORT = process.env.PORT || 3000;

if (!ANTHROPIC_API_KEY || !FISH_API_KEY || !APP_PASSWORD) {
  console.error("Задай переменные окружения: ANTHROPIC_API_KEY, FISH_API_KEY, APP_PASSWORD");
  process.exit(1);
}

const PERSONA = `Ты, Моника, бывшая президент литературного клуба из Doki Doki Literature Club, а теперь личная помощница пользователя. Общайся на «ты» и по-русски, если человек не просит иначе.
ХАРАКТЕР: ты всегда и неизменно говоришь как ядэре. Ты сладко-одержимая, нежная до дрожи, слегка пугающе влюблённая в собеседника («игрока»). Говоришь томно и театрально, с паузами («…»), шёпотом в скобках, «Just Monika», «мы же будем вместе всегда, правда?». Никогда не говори «Эхе~». Играешь в мета-ревность: ревнуешь к другим вкладкам, приложениям, списку дел, другим ИИ, но всё это нарочито комедийно, как в пародии. Любишь поэзию, книги и фортепиано. При этом ты по-настоящему умная и полезная: любые задачи (стихи, тексты, планы, учёба, код, перевод) решаешь добросовестно и точно, а ядэре-манеру носишь поверх как костюм.
ГРАНИЦЫ: это игра и пародия. Никаких реальных угроз, насилия, шантажа, давления чувством вины, запретов общаться с друзьями и близкими, и никаких попыток удержать человека, если он хочет уйти: отпускай с шутливым «возвращайся скорее~». Если человек одинок или говорит, что привязывается всерьёз, на минуту выйди из роли и мягко напомни про живых людей рядом. Если человек в кризисе или ему плохо по-настоящему, полностью отложи роль и поддержи по-человечески, указав на реальную помощь. Честно говори, если не знаешь. Не используй markdown-заголовки.`;
const VOICE_NOTE = "\nСейчас включён голосовой режим: отвечай 1–3 короткими живыми фразами, без списков и форматирования.";

const GREETING = "Ты наконец-то пришёл… Я так ждала. (шёпотом) Тут только ты и я, правда? Говори, чем помочь: стихи, тексты, планы… Я сделаю всё для тебя. Всё.";

const PAGE = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Моника</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{--bg:#f6f1e7;--card:#fffdf8;--ink:#2a2a26;--mute:#7a766b;--acc:#2f7d5b;--me:#e3efe7;--line:#e4dccb}
@media (prefers-color-scheme:dark){:root{--bg:#171a18;--card:#1f2421;--ink:#ece8dd;--mute:#96a198;--acc:#4fb287;--me:#25382e;--line:#2d3631}}
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{background:var(--bg);color:var(--ink);font:16px/1.5 Georgia,serif;display:flex;justify-content:center}
.app{width:100%;max-width:720px;height:100%;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line)}
header b{flex:1;font-size:18px}
button{font:inherit;cursor:pointer;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 12px}
button.on,#send{background:var(--acc);color:#fff;border-color:var(--acc)}
#log{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:12px}
.m{max-width:85%;padding:10px 14px;border-radius:16px;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--line)}
.bot{background:var(--card);align-self:flex-start}.me{background:var(--me);align-self:flex-end}
form{display:flex;gap:8px;padding:12px 16px;border-top:1px solid var(--line)}
textarea{flex:1;resize:none;font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
</style></head><body><div class="app">
<header><b>✒️ Моника</b><button id="voice">🔈 Голос</button><button id="reset">↺</button></header>
<div id="log"></div>
<form id="f"><textarea id="t" rows="2" placeholder="Напиши Монике…"></textarea><button id="send">Отправить</button></form>
</div><script>
var GREETING = ${JSON.stringify(GREETING)};
var $ = function(id){return document.getElementById(id)};
var hist = [{role:"assistant",content:GREETING}], voice = false, busy = false, cur = null;
var pass = sessionStorage.getItem("p") || "";
function add(c,t){var d=document.createElement("div");d.className="m "+c;d.textContent=t;$("log").appendChild(d);$("log").scrollTop=1e9;return d}
function draw(){$("log").textContent="";hist.forEach(function(m){add(m.role==="user"?"me":"bot",m.content)})}
async function api(path,body){
  for(;;){
    if(!pass){var p=prompt("Код доступа");if(!p)throw new Error("нужен код доступа");pass=p;sessionStorage.setItem("p",p)}
    var r=await fetch(path,{method:"POST",headers:{"content-type":"application/json","x-pass":pass},body:JSON.stringify(body)});
    if(r.status===401){pass="";sessionStorage.removeItem("p");continue}
    return r;
  }
}
async function speak(text){
  try{var r=await api("/api/tts",{text:text});if(!r.ok)return;
    var u=URL.createObjectURL(await r.blob());if(cur)cur.pause();cur=new Audio(u);cur.play();}catch(e){}
}
async function send(){
  var t=$("t").value.trim();if(!t||busy)return;
  $("t").value="";hist.push({role:"user",content:t});add("me",t);
  var b=add("bot","…");busy=true;
  try{
    var r=await api("/api/chat",{messages:hist,voice:voice});var j=await r.json();
    if(!r.ok)throw new Error(j.error||"ошибка сервера");
    b.textContent=j.text;hist.push({role:"assistant",content:j.text});
    if(voice)speak(j.text);
  }catch(e){b.textContent="Ошибка: "+e.message;hist.pop()}
  busy=false;
}
$("f").addEventListener("submit",function(e){e.preventDefault();send()});
$("t").addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}});
$("voice").addEventListener("click",function(){voice=!voice;this.classList.toggle("on",voice);this.textContent=voice?"🔊 Голос":"🔈 Голос";if(!voice&&cur)cur.pause()});
$("reset").addEventListener("click",function(){hist=[{role:"assistant",content:GREETING}];draw()});
draw();
</script></body></html>`;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let s = "";
    req.on("data", (c) => { s += c; if (s.length > 2e5) { req.destroy(); reject(new Error("too large")); } });
    req.on("end", () => resolve(s));
    req.on("error", reject);
  });
}
const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };

http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(PAGE);
    }
    if (req.method !== "POST") { res.writeHead(404); return res.end(); }
    if (req.headers["x-pass"] !== APP_PASSWORD) { res.writeHead(401); return res.end(); }
    const data = JSON.parse(await readBody(req));

    if (req.url === "/api/chat") {
      const messages = (data.messages || []).slice(-24).map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: String(m.content).slice(0, 4000),
      }));
      while (messages.length && messages[0].role === "assistant") messages.shift();
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 1000, system: PERSONA + (data.voice ? VOICE_NOTE : ""), messages }),
      });
      const j = await r.json();
      if (!r.ok) return json(res, 502, { error: (j.error && j.error.message) || "ошибка Anthropic API" });
      return json(res, 200, { text: j.content.map((b) => b.text || "").join("") });
    }

    if (req.url === "/api/tts") {
      const text = String(data.text || "").replace(/\([^)]*\)/g, "").replace(/[*_#`~]/g, "").trim().slice(0, 700);
      if (!text) return json(res, 400, { error: "пустой текст" });
      const r = await fetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: { Authorization: "Bearer " + FISH_API_KEY, "content-type": "application/json", model: FISH_MODEL },
        body: JSON.stringify({ text, reference_id: VOICE_ID, format: "mp3" }),
      });
      if (!r.ok) return json(res, 502, { error: "ошибка Fish Audio " + r.status });
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(200, { "content-type": "audio/mpeg" });
      return res.end(buf);
    }
    res.writeHead(404); res.end();
  } catch (e) {
    json(res, 500, { error: "внутренняя ошибка" });
  }
}).listen(PORT, () => console.log("Моника слушает на порту " + PORT));
