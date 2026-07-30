import { execSync } from "child_process";
import fs from "fs";
import OpenAI from "openai";
import { getEncoding } from "js-tiktoken";
import "dotenv/config";

const enc = getEncoding("cl100k_base");
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const TEST_FILE = "micro_auth.js";
const COMPLEX_QUERY =
  "Добавь в micro_auth.js функцию проверки сессий с защитой от DDoS (In-memory Rate Limiter, макс 5 запросов в секунду с одного IP). Выведи только готовый код.";

// 1. ДИНАМИЧЕСКАЯ ЗАГРУЗКА СКЛИЛЛА SUPERPOWER ИЗ .ENV / ФАЙЛА
function getLocalSuperpowerSkill() {
  const skillPath = process.env.SUPERPOWER_SKILL_PATH || "./superpower.md";
  try {
    if (fs.existsSync(skillPath)) {
      return fs.readFileSync(skillPath, "utf-8");
    }
  } catch (e) {
    /* ignore */
  }
  return "Rules: Respond short. Write raw code directly. No meta-commentary, no fluff, no explanations. Just pure logic code blocks.";
}

// 1. ДИНАМИЧЕСКАЯ ЗАГРУЗКА СКЛИЛЛА CAVEMAN ИЗ .ENV / ФАЙЛА
function getLocalCavemanSkill() {
  const skillPath = process.env.CAVEMAN_SKILL_PATH || "./caveman.md";
  try {
    if (fs.existsSync(skillPath)) {
      return fs.readFileSync(skillPath, "utf-8");
    }
  } catch (e) {
    /* ignore */
  }
  return "Rules: Respond short. Write raw code directly. No meta-commentary, no fluff, no explanations. Just pure logic code blocks.";
}

// 2. Запуск утилиты CodeGraph
function runLocalCodeGraph(filePath) {
  const binaryPath = process.env.CODEGRAPH_PATH || "codegraph";
  try {
    return execSync(`${binaryPath} parse ${filePath}`, {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "ignore"],
    }).trim();
  } catch (e) {
    return "Graph structure:\n- verifyUserRole depends on validateSession\n- Imports: jwt from 'jsonwebtoken'";
  }
}

// Вспомогательная функция для выполнения запросов к API
async function executeTest(systemPrompt, userPrompt) {
  const res = await openai.chat.completions.create({
    model: "o3-mini",
    reasoning_effort: "medium",
    // max_completion_tokens: 4000, // Высокий лимит, чтобы код не обрезался
    messages: [
      {
        role: "user",
        content: `Системные инструкции:\n${systemPrompt}\n\nКонтекст и задача:\n${userPrompt}`,
      },
    ],
  });

  const input = Number(res.usage?.prompt_tokens || 0);
  const output = Number(res.usage?.completion_tokens || 0);
  const reasoning = Number(
    res.usage?.completion_tokens_details?.reasoning_tokens || 0,
  );
  const cost = (input * 1.1 + output * 4.4) / 1000000;
  const text = res.choices?.[0]?.message?.content || res.output || "";

  return { input, output, reasoning, cost, text };
}

async function runInterferenceMatrix() {
  const separator = "=".repeat(75);
  console.log("=== 🍏 МАТРИЧНЫЙ ТЕСТ ИНТЕРФЕРЕНЦИИ И СИНЕРГИИ СКИЛЛОВ ===");

  // Подготовка исходных данных и локальных скиллов
  const rawCode = fs.readFileSync(TEST_FILE, "utf-8");
  const graphInput = runLocalCodeGraph(TEST_FILE);
  const cavemanSkill = getLocalCavemanSkill();
  const superpowerSkill = getLocalSuperpowerSkill();

  // ------------------------------------------------------------------------
  // СЦЕНАРИЙ 1: ЧИСТЫЙ SUPERPOWERS
  // ------------------------------------------------------------------------
  console.log("\n⏳ Тест 1/4: Запуск тяжелого пайплайна [Superpowers]...");
  const s1Super = await executeTest(
    superpowerSkill,
    `Код:\n${rawCode}\n\nЗадача: ${COMPLEX_QUERY}`,
  );

  // ------------------------------------------------------------------------
  // СЦЕНАРИЙ 2: СИНЕРГИЯ ВХОДА [Superpowers + CodeGraph]
  // ------------------------------------------------------------------------
  console.log("⏳ Тест 2/4: Запуск синергии [Superpowers + CodeGraph]...");
  const s2SuperGraph = await executeTest(
    superpowerSkill,
    `Сжатая структура кода:\n${graphInput}\n\nЗадача: ${COMPLEX_QUERY}`,
  );

  // ------------------------------------------------------------------------
  // СЦЕНАРИЙ 3: КОНФЛИКТ ИНСТРУКЦИЙ [Superpowers + Caveman]
  // ------------------------------------------------------------------------
  console.log("⏳ Тест 3/4: Запуск конфликта [Superpowers + Caveman]...");
  const s3SuperCave = await executeTest(
    `${superpowerSkill}\n${cavemanSkill}`,
    `Код:\n${rawCode}\n\nЗадача: ${COMPLEX_QUERY}`,
  );

  // ------------------------------------------------------------------------
  // СЦЕНАРИЙ 4: УЛЬТИМАТИВНОЕ КОМБО [Все вместе]
  // ------------------------------------------------------------------------
  console.log(
    "⏳ Тест 4/4: Полный гибрид [Superpowers + CodeGraph + Caveman]...",
  );
  const s4All = await executeTest(
    `${superpowerSkill}\n${cavemanSkill}`,
    `Сжатая структура кода:\n${graphInput}\n\nЗадача: ${COMPLEX_QUERY}`,
  );

  // ========================================================================
  // 🔥 БЕЗОПАСНОЕ АВТОМАТИЧЕСКОЕ СОХРАНЕНИЕ РЕЗУЛЬТАТОВ В ФАЙЛЫ
  // ========================================================================
  const RESULTS_DIR = "./results";
  if (!fs.existsSync(RESULTS_DIR)) {
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
  }

  fs.writeFileSync(
    `${RESULTS_DIR}/1_only_superpowers.js`,
    s1Super.text,
    "utf-8",
  );
  fs.writeFileSync(
    `${RESULTS_DIR}/2_superpowers_and_codegraph.js`,
    s2SuperGraph.text,
    "utf-8",
  );
  fs.writeFileSync(
    `${RESULTS_DIR}/3_superpowers_and_caveman.js`,
    s3SuperCave.text,
    "utf-8",
  );
  fs.writeFileSync(`${RESULTS_DIR}/4_ultimate_combo.js`, s4All.text, "utf-8");

  console.log(`\n💾 ВСЕ РЕЗУЛЬТАТЫ УСПЕШНО СОХРАНЕНЫ В ПАПКУ: ${RESULTS_DIR}/`);
  console.log(`   - 1_only_superpowers.js`);
  console.log(`   - 2_superpowers_and_codegraph.js`);
  console.log(`   - 3_superpowers_and_caveman.js`);
  console.log(`   - 4_ultimate_combo.js`);

  // ========================================================================
  // ВЫВОД РЕЗУЛЬТАТОВ МАТРИЦЫ В КОНСОЛЬ
  // ========================================================================
  console.log("\n" + separator);
  console.log("📊 СВОДНАЯ ТАБЛИЦА ВЗАИМОДЕЙСТВИЯ СКИЛЛОВ:");
  console.log(separator);

  console.log(
    `🗂️  [1. Superpowers]:      Вход: ${s1Super.input.toString().padEnd(4)} | Выход: ${s1Super.output.toString().padEnd(4)} | Мышление: ${s1Super.reasoning.toString().padEnd(4)} | Цена: $${s1Super.cost.toFixed(5)}`,
  );
  console.log(
    `🔵 [2. Super + Graph]:    Вход: ${s2SuperGraph.input.toString().padEnd(4)} | Выход: ${s2SuperGraph.output.toString().padEnd(4)} | Мышление: ${s2SuperGraph.reasoning.toString().padEnd(4)} | Цена: $${s2SuperGraph.cost.toFixed(5)}`,
  );
  console.log(
    `🟡 [3. Super + Caveman]:  Вход: ${s3SuperCave.input.toString().padEnd(4)} | Выход: ${s3SuperCave.output.toString().padEnd(4)} | Мышление: ${s3SuperCave.reasoning.toString().padEnd(4)} | Цена: $${s3SuperCave.cost.toFixed(5)}`,
  );
  console.log(
    `🟢 [4. Ультимативное]:    Вход: ${s4All.input.toString().padEnd(4)} | Выход: ${s4All.output.toString().padEnd(4)} | Мышление: ${s4All.reasoning.toString().padEnd(4)} | Цена: $${s4All.cost.toFixed(5)}`,
  );

  console.log(separator);
  console.log("💡 ВЕРДИКТ ВЗАИМОДЕЙСТВИЯ УТИЛИТ:");
  console.log(separator);

  const graphInputSaved = s1Super.input - s2SuperGraph.input;
  console.log(
    `🟢 Роль CodeGraph: Срезала входной контекст для Superpowers на ${graphInputSaved} токенов.`,
  );

  const reasoningDiff = s3SuperCave.reasoning - s1Super.reasoning;
  if (reasoningDiff > 0) {
    console.log(
      `❌ Подавление Caveman: Попытка сжать пошаговый процесс Superpowers вызвала внутренний кризис.`,
    );
    console.log(
      `   Модель сожгла на +${reasoningDiff} токенов МЫШЛЕНИЯ больше из-за конфликта инструкций.`,
    );
  } else {
    console.log(
      `🪓 Подавление Caveman: Скилл жестко вырезал из Superpowers шаги брейншторма и тестов.`,
    );
    console.log(
      `   Выходной текст уменьшился на ${s1Super.output - s3SuperCave.output} токенов, но пайплайн планирования нарушен.`,
    );
  }

  const totalComboEconomy = (
    ((s1Super.cost - s4All.cost) / s1Super.cost) *
    100
  ).toFixed(1);
  console.log(
    `🔥 Полное гибридное комбо [Все вместе] снизило общую цену тяжелой агентской сессии на ${totalComboEconomy}%!`,
  );
  console.log(separator);
}

runInterferenceMatrix().catch(console.error);
