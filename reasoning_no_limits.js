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

// Чтение файла скилла Caveman
function getLocalCavemanSkill() {
  const skillPath = process.env.CAVEMAN_SKILL_PATH || "./caveman.md";
  try {
    if (fs.existsSync(skillPath)) return fs.readFileSync(skillPath, "utf-8");
  } catch (e) {}
  return "Rules: Respond short. Write raw code directly. No meta-commentary, no markdown blocks. Just code. Compress logic using arrows if explaining.";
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

// Вспомогательная функция для Reasoning моделей (o3-mini)
async function executeReasoningQuery(userPrompt, effortLevel) {
  const res = await openai.chat.completions.create({
    model: "o3-mini",
    reasoning_effort: effortLevel,
    // max_completion_tokens: 4000, // Увеличили лимит до 4000, чтобы избежать обрывов (NaN)
    messages: [{ role: "user", content: userPrompt }],
  });

  const inputTokens = Number(res.usage?.prompt_tokens || 0);
  const outputTokens = Number(res.usage?.completion_tokens || 0);
  const reasoningTokens = Number(
    res.usage?.completion_tokens_details?.reasoning_tokens || 0,
  );
  const cost = (inputTokens * 1.1 + outputTokens * 4.4) / 1000000;
  const text = res.choices?.[0]?.message?.content || "[Нет ответа]";

  return { inputTokens, outputTokens, reasoningTokens, cost, text };
}

async function runReasoningConflictTest() {
  const separator = "=".repeat(60);
  console.log(
    "=== 🍏 ТЕСТ НАКЛАДНЫХ РАСХОДОВ CAVEMAN В REASONING (o3-mini HIGH) ===",
  );

  const graphStructure = runLocalCodeGraph(TEST_FILE);

  // 1. ЧИСТЫЙ REASONING (Без скилла Caveman)
  console.log("\n⏳ Тест 1/2: Запуск чистой модели o3-mini HIGH...");
  const promptPure = `Контекст архитектуры проекта:\n${graphStructure}\n\nЗадача: ${COMPLEX_CODE_QUERY}\nОбязательно обработай race-conditions и утечки памяти.`;
  const resPure = await executeReasoningQuery(promptPure, "high");

  // 2. REASONING + CAVEMAN (Пытаемся заставить «думающую» модель быть «пещерной»)
  console.log(
    "⏳ Тест 2/2: Запуск o3-mini HIGH + принудительный скилл Caveman...",
  );
  const cavemanRules = getLocalCavemanSkill();
  const promptCaveman = `ИНСТРУКЦИЯ СКИЛЛА ДЛЯ СЖАТИЯ ВЫВОДА:\n${cavemanRules}\n\nКонтекст архитектуры проекта:\n${graphStructure}\n\nЗадача: ${COMPLEX_CODE_QUERY}\nОбязательно обработай race-conditions и утечки памяти.`;
  const resCaveman = await executeReasoningQuery(promptCaveman, "high");

  // ========================================================================
  // АНАЛИЗ РЕЗУЛЬТАТОВ
  // ========================================================================
  console.log("\n" + separator);
  console.log("📊 СРАВНИТЕЛЬНЫЙ АНАЛИЗ НАКЛАДНЫХ РАСХОДОВ:");
  console.log(separator);

  console.log(
    `🟢 [Чистый o3 HIGH]:    Вход: ${resPure.inputTokens} | Выход: ${resPure.outputTokens} | Мышление: ${resPure.reasoningTokens} ткн. | Цена: $${resPure.cost.toFixed(6)}`,
  );
  console.log(
    `🟡 [o3 HIGH + Caveman]: Вход: ${resCaveman.inputTokens} | Выход: ${resCaveman.outputTokens} | Мышление: ${resCaveman.reasoningTokens} ткн. | Цена: $${resCaveman.cost.toFixed(6)}`,
  );

  console.log(separator);
  console.log("📝 СРАВНЕНИЕ ДЛИНЫ И СТИЛЯ СГЕНЕРИРОВАННОГО КОДА:");
  console.log(separator);
  console.log(
    `🟢 ЧИСТЫЙ o3 HIGH (Длина: ${resPure.text.length} симв.):\n"${resPure.text.substring(0, 150)}..."`,
  );
  console.log(
    `\n🟡 o3 HIGH + CAVEMAN (Длина: ${resCaveman.text.length} симв.):\n"${resCaveman.text.substring(0, 150)}..."`,
  );
  console.log(separator);
  // ========================================================================
  // 🔥 ДОБАВЬТЕ ЭТОТ БЛОК ДЛЯ СОХРАНЕНИЯ РЕЗУЛЬТАТА В ФАЙЛ
  // ========================================================================
  const OUTPUT_FILE_PURE = "./results/reasoning_no_limits_pure.js";
  const OUTPUT_FILE_CAVEMAN = "./results/reasoning_no_limits_caveman.js";
  fs.writeFileSync(OUTPUT_FILE_PURE, resPure.text, "utf-8");
  fs.writeFileSync(OUTPUT_FILE_CAVEMAN, resCaveman.text, "utf-8");
  // ========================================================================

  // Вычисляем чистую разницу в ризонинге
  const reasoningDiff = resCaveman.reasoningTokens - resPure.reasoningTokens;
  if (reasoningDiff > 0) {
    console.log(
      `💡 Пруф получен! Принудительный скилл Caveman УВЕЛИЧИЛ скрытое мышление на +${reasoningDiff} токенов.`,
    );
    console.log(
      `   Модель потратила ресурсы на когнитивный перевод своих мыслей в "сжатый" формат.`,
    );
  } else {
    console.log(
      `💡 Экономия на объеме кода: Caveman сократил выходной текст на ${resPure.outputTokens - resCaveman.outputTokens} токенов.`,
    );
    console.log(
      `   Посмотрите, окупилась ли эта экономия, или модель все равно думала дольше.`,
    );
  }
  console.log(separator);
}

runReasoningConflictTest().catch(console.error);
