import fs from "fs";
import OpenAI from "openai";
import "dotenv/config";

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

// 2. Динамическая загрузка скилла Caveman из файла .env
function getLocalCavemanSkill() {
  const skillPath = process.env.CAVEMAN_SKILL_PATH || "./caveman.md";
  try {
    if (fs.existsSync(skillPath)) return fs.readFileSync(skillPath, "utf-8");
  } catch (e) {
    /* ignore */
  }
  return "Rules: Respond short. Write raw code directly. No meta-commentary, no fluff, no explanations. Just pure logic code blocks.";
}

// 3. Подготовка исходных данных
if (!fs.existsSync(TEST_FILE)) {
  console.error(`❌ Ошибка: Создайте файл ${TEST_FILE} перед запуском!`);
  process.exit(1);
}
const rawCode = fs.readFileSync(TEST_FILE, "utf-8");
const cavemanSkill = getLocalCavemanSkill();
const SUPERPOWERS_SKILL_TEXT = getLocalSuperpowerSkill();

// Формируем "грязный" контекст (код + мусорные логи), с которым столкнется агент
const bloatedContextPrompt = `${COMPLEX_QUERY}\n\nИсходный код файла:\n${rawCode}`;

async function runMegaComboTest() {
  const separator = "=".repeat(75);
  console.log(
    "=== 🦀 МЕГА-КОМБО СТЕНД: SUPERPOWERS + CAVEMAN + HEADROOM PROXY ===",
  );

  // Стандартное прямое подключение в OpenAI
  const openaiDirect = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  // Подключение через ваш локальный прозрачный сетевой прокси-сервер Headroom
  const openaiViaHeadroom = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.HEADROOM_PROXY_URL || "http://localhost:8787/v1",
  });

  // 🟢 ТЕСТ 2: УЛЬТИМАТИВНОЕ СЕТЕВОЕ КОМБО (Все инструменты вместе)
  console.log("⏳ Запуск ультимативного комбо через Headroom Proxy...");
  const resCombo = await openaiViaHeadroom.chat.completions.create({
    model: "o3-mini",
    reasoning_effort: "medium",
    // max_completion_tokens: 3500, // [5, 6]
    messages: [
      {
        role: "user",
        content: `ИНСТРУКЦИИ:\n${SUPERPOWERS_SKILL_TEXT}\n${cavemanSkill}\n\nКонтекст:\n${bloatedContextPrompt}`,
      },
    ],
  });

  // ========================================================================
  // ПАРСИНГ ДАННЫХ И МЕТРИК РИЗОНИНГА (OpenAI v7.0.0)
  // ========================================================================
  const tokensInDirect = Number(resCombo.usage?.prompt_tokens || 0);
  const tokensOutDirect = Number(resCombo.usage?.completion_tokens || 0);
  const reasoningDirect = Number(
    resCombo.usage?.completion_tokens_details?.reasoning_tokens || 0,
  );
  const costDirect = (tokensInDirect * 1.1 + tokensOutDirect * 4.4) / 1000000;
  const textDirect =
    resCombo.choices?.[0]?.message?.content || resCombo.output || "";

  const tokensInCombo = Number(resCombo.usage?.prompt_tokens || 0);
  const tokensOutCombo = Number(resCombo.usage?.completion_tokens || 0);
  const reasoningCombo = Number(
    resCombo.usage?.completion_tokens_details?.reasoning_tokens || 0,
  );
  const costCombo = (tokensInCombo * 1.1 + tokensOutCombo * 4.4) / 1000000;
  const textCombo =
    resCombo.choices?.[0]?.message?.content || resCombo.output || "";

  // ========================================================================
  // 💾 АВТОМАТИЧЕСКОЕ СОХРАНЕНИЕ ГЕНЕРАЦИИ В ФАЙЛЫ
  // ========================================================================
  const RESULTS_DIR = "./results";
  if (!fs.existsSync(RESULTS_DIR)) {
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
  }

  const FILE_COMBO = `${RESULTS_DIR}/code_ultimate_combo.js`;

  fs.writeFileSync(FILE_COMBO, textCombo, "utf-8");

  console.log(`\n💾 КОД УСПЕШНО СОХРАНЕН В ПАПКУ: ${RESULTS_DIR}/`);
  console.log(`   -> Мега-Комбо (Super + Caveman + Headroom): ${FILE_COMBO}`);

  // ========================================================================
  // ВЫВОД FinOps ТАБЛИЦЫ
  // ========================================================================
  console.log("\n" + separator);
  console.log("📊 МЕГА-КОМБО:");
  console.log(separator);
  console.log(
    `🟢 [Мега-Комбо]:   Вход: ${tokensInCombo.toString().padEnd(4)} | Выход: ${tokensOutCombo.toString().padEnd(4)} | На подумать: ${reasoningCombo.toString().padEnd(4)} ткн. | Цена: $${costCombo.toFixed(6)}`,
  );
  console.log(separator);
}

runMegaComboTest().catch(console.error);
