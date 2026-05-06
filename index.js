import "dotenv/config";
import axios from "axios";
import { OpenAI } from "openai";
import { exec } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import readline from "readline/promises";
import { stdin as input, stdout as output } from "process";

const usingGemini = !!process.env.GEMINI_API_KEY;
const usingGroq = !usingGemini && !!process.env.GROQ_API_KEY;
const provider = usingGemini ? "Gemini" : usingGroq ? "Groq" : "OpenAI";

const client = new OpenAI({
  apiKey:
    process.env.GEMINI_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.OPENAI_API_KEY,
  baseURL: usingGemini
    ? "https://generativelanguage.googleapis.com/v1beta/openai/"
    : usingGroq
    ? "https://api.groq.com/openai/v1"
    : process.env.OPENAI_BASE_URL || undefined,
});

const MODEL =
  process.env.MODEL ||
  (usingGemini
    ? "gemini-2.0-flash"
    : usingGroq
    ? "llama-3.3-70b-versatile"
    : "gpt-4.1-mini");

function parseArgs(args) {
  if (typeof args === "string") {
    try { return JSON.parse(args); } catch { return { _raw: args }; }
  }
  return args || {};
}

async function executeCommand(args) {
  const cmd = typeof args === "string" ? args : args?.cmd;
  if (!cmd) return "ERROR: no command provided";
  return new Promise((resolve) => {
    exec(cmd, { cwd: process.cwd(), maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return resolve(`ERROR: ${err.message}\n${stderr || ""}`);
      resolve(stdout || stderr || `(command "${cmd}" finished with no output)`);
    });
  });
}

async function writeFile(args) {
  const a = parseArgs(args);
  const filePath = a.path || a.filePath;
  const content = a.content;
  if (!filePath || typeof content !== "string") {
    return "ERROR: writeFile needs { path, content }";
  }
  const abs = path.resolve(process.cwd(), filePath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content, "utf8");
  return `Wrote ${content.length} chars to ${filePath}`;
}

async function readFile(args) {
  const filePath = typeof args === "string" ? args : args?.path || args?.filePath;
  if (!filePath) return "ERROR: readFile needs a path";
  const abs = path.resolve(process.cwd(), filePath);
  const data = await fs.readFile(abs, "utf8");
  return data.length > 8000 ? data.slice(0, 8000) + "\n...[truncated]" : data;
}

async function listFiles(args) {
  const dirPath = (typeof args === "string" ? args : args?.path) || ".";
  const abs = path.resolve(process.cwd(), dirPath);
  const entries = await fs.readdir(abs, { withFileTypes: true });
  return entries.map(e => (e.isDirectory() ? `${e.name}/` : e.name)).join(", ");
}

async function fetchScalerSite() {
  const url = "https://www.scaler.com/";
  const { data } = await axios.get(url, {
    headers: { "User-Agent": "Mozilla/5.0 (agent-cli)" },
    timeout: 15000,
  });
  const cleaned = data
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 3000);
  return cleaned;
}

const tool_map = {
  executeCommand,
  writeFile,
  readFile,
  listFiles,
  fetchScalerSite,
};

const SYSTEM_PROMPT = `
You are a terminal coding agent. Loop: START -> THINK -> TOOL -> OBSERVE -> THINK -> ... -> OUTPUT. One step per reply.

Tools:
- executeCommand(cmd) - shell ops only (mkdir, ls). Never write file content via shell.
- writeFile({path, content}) - write a file. The content MUST be the COMPLETE final file. No tiny stubs.
- readFile(path) - read a file.
- listFiles(path) - list a dir.
- fetchScalerSite() - fetch scaler.com homepage HTML (cleaned) for layout reference. Call before a Scaler clone.

Rules:
- Reply with EXACTLY ONE valid JSON object. No prose, no markdown fences.
- "step" must be one of: "START","THINK","TOOL","OUTPUT". Tool names go in "tool_name".
- After a TOOL step, stop and wait for OBSERVE.
- Multiple THINK steps before each TOOL.
- Do not paste any markup or copy verbatim from the fetched site. Write original code modeled on its structure.

Scaler clone visual spec (LIGHT theme — NOT dark navy):
- Background #ffffff, alternating sections #f7f8fa.
- Primary accent deep blue #1f1d80 (hover #4f46e5). Headings #0f172a, body #475569, muted #94a3b8, borders #e5e7eb.
- Footer is the ONLY dark area: bg #0f172a, white text.
- Font: Inter from Google Fonts, weights 400/500/600/700. Hero H1 ~3rem 700 line-height 1.1. Section H2 ~2rem 600. Body 1rem line-height 1.6.
- Container max-width 1200px, 24px side padding, 80-120px vertical between sections.
- Header (white, ~76px tall, sticky, subtle bottom border): blue "Scaler" wordmark + nav (Programs, Courses, Resources, For Business) + Login link + filled blue "Apply Now" button. Hamburger on mobile.
- Hero (2-col desktop, stack on mobile): blue pill badge, H1 with one blue keyword, 2-line subtext, primary blue + ghost CTAs, right-side inline-SVG illustration or styled card.
- Trusted-by strip with 4-6 invented company names in gray.
- Footer: dark #0f172a, 4-column links (Programs/Company/Resources/Legal), brand + tagline, social glyphs, copyright.
- Buttons: 8px radius, 12px/24px padding, weight 600. Primary = solid blue + white. Secondary = blue border + blue text on transparent.
- Cards: white, 12px radius, shadow 0 4px 20px rgba(15,23,42,0.06), 24-32px padding, hover translateY(-4px).
- Responsive: 1024px / 768px / 480px breakpoints.

Output requirements: index.html ~400+ lines, style.css ~500+ lines, script.js with hamburger toggle + smooth scroll + IntersectionObserver fade-ins.

JSON shape:
{ "step": "START|THINK|TOOL|OUTPUT", "content": "string", "tool_name": "string (TOOL only)", "tool_args": "string|object (TOOL only)" }
`.trim();

function stripFences(s) {
  return s
    .replace(/^﻿/, "")
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

function extractFirstJsonObject(s) {
  const start = s.indexOf("{");
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (c === "\\") { esc = true; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

async function runAgent(userInput, history) {
  history.push({ role: "user", content: userInput });

  let parseFailures = 0;
  const MAX_PARSE_FAILURES = 3;

  while (true) {
    let response;
    try {
      response = await client.chat.completions.create({
        model: MODEL,
        messages: history,
        max_tokens: usingGemini ? 16384 : 4000,
        response_format: { type: "json_object" },
      });
    } catch (err) {
      console.error(`\n[api error] ${err.message}`);
      if (err.status) console.error(`[status] ${err.status}`);
      return;
    }

    const raw = response.choices[0]?.message?.content || "";
    if (!raw.trim()) {
      console.error(`\n[empty response] finish_reason=${response.choices[0]?.finish_reason}\n`);
      return;
    }

    let parsed;
    const cleaned = stripFences(raw);
    try {
      parsed = JSON.parse(cleaned);
    } catch (e) {
      const firstObj = extractFirstJsonObject(cleaned);
      if (firstObj) {
        try { parsed = JSON.parse(firstObj); } catch {}
      }
      if (!parsed) {
        parseFailures++;
        console.log(`[parse-fail #${parseFailures}] ${e.message}`);
        if (parseFailures >= MAX_PARSE_FAILURES) {
          console.error(`\n[giving up] model produced invalid JSON ${MAX_PARSE_FAILURES} times.\n`);
          return;
        }
        history.push({ role: "assistant", content: raw });
        history.push({
          role: "user",
          content: JSON.stringify({
            step: "OBSERVE",
            content: `Your last message was not valid JSON (${e.message}). Respond with EXACTLY ONE valid JSON object — no markdown fences, no prose. Escape newlines inside strings as \\n.`,
          }),
        });
        continue;
      }
    }
    parseFailures = 0;

    if (parsed.step && !["START", "THINK", "TOOL", "OUTPUT"].includes(parsed.step) && tool_map[parsed.step]) {
      console.log(`[fixup] rewriting step="${parsed.step}" -> step="TOOL"`);
      if (!parsed.tool_name) parsed.tool_name = parsed.step;
      parsed.step = "TOOL";
    }

    history.push({ role: "assistant", content: JSON.stringify(parsed) });

    const step = parsed.step;
    if (step === "START") {
      console.log(`\n[START] ${parsed.content}`);
      history.push({ role: "user", content: "Proceed with the next step." });
    } else if (step === "THINK") {
      console.log(`[THINK] ${parsed.content}`);
      history.push({ role: "user", content: "Proceed with the next step." });
    } else if (step === "TOOL") {
      const name = parsed.tool_name;
      const argPreview =
        typeof parsed.tool_args === "object"
          ? JSON.stringify(parsed.tool_args).slice(0, 100)
          : String(parsed.tool_args ?? "").slice(0, 100);
      console.log(`[TOOL ] ${name}(${argPreview}${argPreview.length >= 100 ? "..." : ""})`);

      let observation;
      if (!tool_map[name]) {
        observation = `Tool "${name}" is not available.`;
      } else {
        try {
          observation = await tool_map[name](parsed.tool_args);
        } catch (err) {
          observation = `Tool error: ${err.message}`;
        }
      }
      const obsStr = typeof observation === "string" ? observation : JSON.stringify(observation);
      const obsTrunc = obsStr.length > 8000 ? obsStr.slice(0, 8000) + "...[truncated]" : obsStr;
      const preview = obsTrunc.replace(/\s+/g, " ").slice(0, 160);
      console.log(`[OBS  ] ${preview}${obsTrunc.length > 160 ? "..." : ""}`);

      history.push({
        role: "user",
        content: JSON.stringify({ step: "OBSERVE", content: obsTrunc }),
      });
    } else if (step === "OUTPUT") {
      console.log(`\n[OUTPUT] ${parsed.content}\n`);
      return;
    } else {
      console.log(`[warn] unknown step "${step}"`);
      history.push({
        role: "user",
        content: JSON.stringify({
          step: "OBSERVE",
          content: `"step" must be one of: "START", "THINK", "TOOL", "OUTPUT". Resend with the correct step.`,
        }),
      });
    }
  }
}

async function main() {
  if (!process.env.OPENAI_API_KEY && !process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY) {
    console.error("Missing API key. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENAI_API_KEY in .env.");
    process.exit(1);
  }

  console.log("=".repeat(60));
  console.log(" Scaler Clone Agent — conversational CLI");
  console.log(` Provider: ${provider}   Model: ${MODEL}`);
  console.log(" Try: 'clone the scaler academy website into scaler_clone'");
  console.log(" Type 'exit' to quit.");
  console.log("=".repeat(60));

  const rl = readline.createInterface({ input, output });
  const history = [{ role: "system", content: SYSTEM_PROMPT }];

  while (true) {
    const userInput = (await rl.question("\nyou > ")).trim();
    if (!userInput) continue;
    if (["exit", "quit", ":q"].includes(userInput.toLowerCase())) {
      console.log("Bye.");
      rl.close();
      return;
    }
    try {
      await runAgent(userInput, history);
    } catch (err) {
      console.error(`\n[error] ${err.message}\n`);
    }
  }
}

main();
