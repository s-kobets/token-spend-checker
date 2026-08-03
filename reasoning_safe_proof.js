import { execSync } from "child_process";
import fs from "fs";
import OpenAI from "openai";
import { getEncoding } from "js-tiktoken";
import "dotenv/config";

const enc = getEncoding("cl100k_base");
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const TEST_FILE = "micro_auth.js";
const COMPLEX_CODE_QUERY =
  "Напиши для нашего micro_auth.js функцию проверки сессий с защитой от DDoS (In-memory Rate Limiter, макс 5 запросов в секунду с одного IP). Выведи только готовый код.";
const maxTokens = parseInt(process.env.MAX_OUTPUT_TOKENS || "400", 10);

// Чтение файла скилла Caveman
function getLocalCavemanSkill() {
  const skillPath = process.env.CAVEMAN_SKILL_PATH || "./caveman.md";
  try {
    if (fs.existsSync(skillPath)) return fs.readFileSync(skillPath, "utf-8");
  } catch (e) {}
  return "Rules: Respond short. Write raw code directly. No meta-commentary, no markdown blocks. Just code.";
}

// Запуск утилиты CodeGraph
function runLocalCodeGraph(filePath) {
  const binaryPath = process.env.CODEGRAPH_PATH || "codegraph";
  try {
    return execSync(`${binaryPath} parse ${filePath}`, {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "ignore"],
    }).trim();
  } catch (e) {
    return `Graph structure for ${filePath}:\n- verifyUserRole depends on validateSession`;
  }
}

// Вспомогательная функция для стандартных моделей (gpt-4o-mini)
async function executeStandardQuery(systemPrompt, userPrompt) {
  const res = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const inputTokens = Number(res.usage?.prompt_tokens || 0);
  const outputTokens = Number(res.usage?.completion_tokens || 0);
  const reasoningTokens = 0;
  const cost = (inputTokens * 0.15 + outputTokens * 0.6) / 1000000;

  let text = "[Нет ответа]";
  if (res.choices && res.choices.length > 0) {
    text =
      res.choices[0].message?.content || res.choices[0].text || "[Нет ответа]";
  }

  return { inputTokens, outputTokens, reasoningTokens, cost, text };
}

// Вспомогательная функция для Reasoning моделей (o3-mini) с управлением уровня мышления
async function executeReasoningQuery(userPrompt, effortLevel) {
  const res = await openai.chat.completions.create({
    model: "o3-mini",
    reasoning_effort: effortLevel,
    // max_completion_tokens: 1000, // Даем больше лимит на выход для o3-mini
    messages: [{ role: "user", content: userPrompt }],
  });

  const inputTokens = Number(res.usage?.prompt_tokens || 0);
  const outputTokens = Number(res.usage?.completion_tokens || 0);
  const reasoningTokens = Number(
    res.usage?.completion_tokens_details?.reasoning_tokens || 0,
  );
  const cost = (inputTokens * 1.1 + outputTokens * 4.4) / 1000000;

  let text = "[Нет ответа]";
  if (res.choices && res.choices.length > 0) {
    text =
      res.choices[0].message?.content || res.choices[0].text || "[Нет ответа]";
  }

  return { inputTokens, outputTokens, reasoningTokens, cost, text };
}

async function runUltimateBenchmark() {
  const separator = "=".repeat(60);
  console.log("=== 🦀 ПОЛНЫЙ FinOps-СТЕНД: ОТ CAVEMAN ДО HIGH REASONING ===");

  const graphStructure = runLocalCodeGraph(TEST_FILE);
  const cavemanRules = getLocalCavemanSkill();

  // 1. ВАРИАНТ CAVEMAN MINI (gpt-4o-mini + Скилл)
  console.log("\n⏳ Тест 1/5: Запуск [Caveman mini]...");
  const testCaveman = await executeStandardQuery(
    `Ты ИИ-разработчик. Инструкция для вывода:\n${cavemanRules}`,
    `Структура проекта:\n${graphStructure}\n\nЗадача: ${COMPLEX_CODE_QUERY}`,
  );

  // 2. ВАРИАНТ СТАНДАРТ MINI (gpt-4o-mini «в лоб»)
  console.log("⏳ Тест 2/5: Запуск [Стандарт mini]...");
  const testStandard = await executeStandardQuery(
    "Ты профессиональный Node.js разработчик.",
    `Структура проекта:\n${graphStructure}\n\nЗадача: ${COMPLEX_CODE_QUERY}`,
  );

  // 3. ВАРИАНТ REASONING o3-mini [LOW]
  console.log("⏳ Тест 3/5: Запуск [o3-mini LOW]...");
  const reasoningPrompt = `Контекст архитектуры проекта:\n${graphStructure}\n\nЗадача: ${COMPLEX_CODE_QUERY}\nОбязательно обработай race-conditions и утечки памяти.`;
  const effortLow = await executeReasoningQuery(reasoningPrompt, "low");

  // 4. ВАРИАНТ REASONING o3-mini [MEDIUM]
  console.log("⏳ Тест 4/5: Запуск [o3-mini MEDIUM]...");
  const effortMedium = await executeReasoningQuery(reasoningPrompt, "medium");

  // 5. ВАРИАНТ REASONING o3-mini [HIGH]
  console.log("⏳ Тест 5/5: Запуск [o3-mini HIGH]... (Может занять до 10 сек)");
  const effortHigh = await executeReasoningQuery(reasoningPrompt, "high");

  // ========================================================================
  // ИТОГОВАЯ ТАБЛИЦА СРАВНЕНИЯ (Чистая от NaN, на методе .repeat)
  // ========================================================================
  console.log("\n" + separator);
  console.log("📊 СВОДНЫЙ АНАЛИЗ ВСЕХ СТРАТЕГИЙ ГЕНЕРАЦИИ КОДА:");
  console.log(separator);

  console.log(
    `🟡 [Caveman mini]:  Вход: ${testCaveman.inputTokens} | Выход: ${testCaveman.outputTokens} | Мышление: ${testCaveman.reasoningTokens} ткн. | Цена: $${testCaveman.cost.toFixed(6)}`,
  );
  console.log(
    `🔴 [Стандарт mini]: Вход: ${testStandard.inputTokens} | Выход: ${testStandard.outputTokens} | Мышление: ${testStandard.reasoningTokens} ткн. | Цена: $${testStandard.cost.toFixed(6)}`,
  );
  console.log(
    `🟢 [o3-mini LOW]:    Вход: ${effortLow.inputTokens} | Выход: ${effortLow.outputTokens} | Мышление: ${effortLow.reasoningTokens} ткн. | Цена: $${effortLow.cost.toFixed(6)}`,
  );
  console.log(
    `🟢 [o3-mini MEDIUM]: Вход: ${effortMedium.inputTokens} | Выход: ${effortMedium.outputTokens} | Мышление: ${effortMedium.reasoningTokens} ткн. | Цена: $${effortMedium.cost.toFixed(6)}`,
  );
  console.log(
    `🟢 [o3-mini HIGH]:   Вход: ${effortHigh.inputTokens} | Выход: ${effortHigh.outputTokens} | Мышление: ${effortHigh.reasoningTokens} ткн. | Цена: $${effortHigh.cost.toFixed(6)}`,
  );

  // ========================================================================
  // 🔥 ДОБАВЬТЕ ЭТОТ БЛОК ДЛЯ СОХРАНЕНИЯ РЕЗУЛЬТАТА В ФАЙЛ
  // ========================================================================
  const OUTPUT_FILE_LOW = "./results/reasoning_low.js";
  const OUTPUT_FILE_MEDIUM = "./results/reasoning_medium.js";
  const OUTPUT_FILE_HIGH = "./results/reasoning_high.js";
  fs.writeFileSync(OUTPUT_FILE_LOW, effortLow.text, "utf-8");
  fs.writeFileSync(OUTPUT_FILE_MEDIUM, effortMedium.text, "utf-8");
  fs.writeFileSync(OUTPUT_FILE_HIGH, effortHigh.text, "utf-8");
  // ========================================================================
  const inflationTotal = (effortHigh.cost / testCaveman.cost).toFixed(0);
  console.log(
    `🔥 Итог: o3-mini HIGH дороже стиля Caveman в ${inflationTotal} раз.`,
  );
  console.log(
    `💡 Посмотрите, как плавно растет счетчик "Мышление" от LOW к HIGH.`,
  );
  console.log(separator);
}

runUltimateBenchmark().catch(console.error);
