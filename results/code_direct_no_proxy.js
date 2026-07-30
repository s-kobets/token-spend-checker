// ========================================================================
// MICRO AUTH SERVICE v1.0.3
// Служебный модуль для проверки сессий и прав доступа пользователей
// ========================================================================

import jwt from "jsonwebtoken";

const SECRET_KEY = "prod_secret_key_dont_share";
const TOKEN_EXPIRATION_TIME = 3600; // 1 час в секундах

/**
 * Внутренняя функция логирования системных событий
 * Используется для аудита безопасности и отладки
 */
function logSecurityEvent(action, userId, status) {
  const timestamp = new Date().toISOString();
  console.log(
    `[SECURITY AUDIT] [${timestamp}] Action: ${action} | UserID: ${userId} | Status: ${status}`,
  );
}

/**
 * Валидация сырого JWT токена, полученного из заголовков запроса
 */
export function validateSession(token) {
  if (!token) {
    return { valid: false, error: "Токен отсутствует" };
  }

  try {
    const decoded = jwt.verify(token, SECRET_KEY);
    return { valid: true, payload: decoded };
  } catch (error) {
    logSecurityEvent("TOKEN_VALIDATION_FAILED", "UNKNOWN", error.message);
    return { valid: false, error: "Невалидный или просроченный токен" };
  }
}

/**
 * Критическая функция проверки прав доступа пользователя.
 * Именно этот блок будет искать и оптимизировать наш скрипт.
 */
export async function verifyUserRole(token, requiredRole = "admin") {
  const session = validateSession(token);

  if (!session.valid) {
    return { authorized: false, reason: session.error };
  }

  const user = session.payload;

  // Проверка соответствия запрашиваемой роли или абсолютных прав суперадмина
  if (user.role === requiredRole || user.role === "super_admin") {
    logSecurityEvent("ACCESS_GRANTED", user.id, `Role: ${user.role}`);
    return { authorized: true, user: user };
  }

  logSecurityEvent(
    "ACCESS_DENIED",
    user.id,
    `Required: ${requiredRole}, Got: ${user.role}`,
  );
  return {
    authorized: false,
    reason: "Недостаточно прав для выполнения операции",
  };
}

// ------------------------------------------------------------------------
// Функция проверки сессии с защитой от DDoS (In-memory Rate Limiter)
// Ограничение: максимум 5 запросов в секунду с одного IP
// ------------------------------------------------------------------------

// Хранилище для учета запросов по IP
const ipRequestMap = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const WINDOW_SIZE_MS = 1000; // 1 секунда
  const MAX_REQUESTS_PER_WINDOW = 5;

  let record = ipRequestMap.get(ip);

  if (!record) {
    // Создаем новую запись для IP
    record = { count: 1, windowStart: now };
    ipRequestMap.set(ip, record);
    return false;
  }

  if (now - record.windowStart < WINDOW_SIZE_MS) {
    // Находимся в том же временном окне
    record.count++;
    if (record.count > MAX_REQUESTS_PER_WINDOW) {
      return true;
    }
  } else {
    // Обновляем окно
    record.count = 1;
    record.windowStart = now;
  }

  return false;
}

/**
 * Функция проверки сессии с защитой от DDoS.
 * Принимает IP-адрес клиента и JWT токен.
 * Если превышен лимит запросов с IP, возвращается ошибка.
 */
export function checkSession(ip, token) {
  if (isRateLimited(ip)) {
    logSecurityEvent("RATE_LIMIT_EXCEEDED", "UNKNOWN", `IP: ${ip}`);
    return { valid: false, error: "Слишком много запросов. Попробуйте позже." };
  }

  return validateSession(token);
}