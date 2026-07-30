// ========================================================================
// MICRO AUTH SERVICE v1.0.3
// Служебный модуль для проверки сессий и прав доступа пользователей
// ========================================================================

import jwt from "jsonwebtoken";

const SECRET_KEY = "prod_secret_key_dont_share";
const TOKEN_EXPIRATION_TIME = 3600; // 1 час в секундах

// Параметры Rate Limiter
const RATE_LIMIT_WINDOW_MS = 1000; // 1 секунда
const MAX_REQUESTS_PER_WINDOW = 5;

// In-memory хранилище для отслеживания запросов по IP
const rateLimitMap = new Map();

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
 * Функция для проверки количества запросов от одного IP за заданное окно времени.
 * Если лимит превышен, возвращается false.
 */
function isRateLimited(ip) {
  const currentTime = Date.now();
  let timestamps = rateLimitMap.get(ip) || [];

  // Убираем устаревшие записи, которые вышли за предел окна
  timestamps = timestamps.filter((time) => currentTime - time < RATE_LIMIT_WINDOW_MS);

  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    // Обновляем хранилище с отфильтрованными данными
    rateLimitMap.set(ip, timestamps);
    return true;
  }

  // Добавляем текущий запрос
  timestamps.push(currentTime);
  rateLimitMap.set(ip, timestamps);
  return false;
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
 * Функция проверки сессии с учётом защиты от DDoS по IP.
 * Максимум 5 запросов в секунду с одного IP.
 */
export function validateSessionWithRateLimit(ip, token) {
  if (!ip) {
    // Если IP не задан, можно либо блокировать, либо разрешать.
    // Здесь выбираем блокировку запроса без IP.
    logSecurityEvent("RATE_LIMITER", "UNKNOWN", "IP отсутствует");
    return { valid: false, error: "IP адрес отсутствует" };
  }

  if (isRateLimited(ip)) {
    logSecurityEvent("RATE_LIMIT_EXCEEDED", "UNKNOWN", `Превышен лимит запросов для IP: ${ip}`);
    return { valid: false, error: "Превышен лимит запросов" };
  }

  // Если лимит не превышен, продолжаем валидацию токена
  return validateSession(token);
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