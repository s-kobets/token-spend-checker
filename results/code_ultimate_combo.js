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

// In-memory rate limiter: макс 5 запросов в секунду с одного IP
const ipRateLimits = {};

/**
 * Функция проверки сессии с защитой от DDoS по IP (макс 5 запросов/секунда)
 * Если превышен лимит, возвращает объект с ошибкой.
 */
export function checkSessionWithRateLimit(token, ip) {
  const currentSec = Math.floor(Date.now() / 1000);
  if (!ipRateLimits[ip] || ipRateLimits[ip].sec !== currentSec) {
    ipRateLimits[ip] = { sec: currentSec, count: 1 };
  } else {
    ipRateLimits[ip].count++;
    if (ipRateLimits[ip].count > 5) {
      logSecurityEvent("RATE_LIMIT_EXCEEDED", "UNKNOWN", `IP: ${ip}`);
      return { valid: false, error: "Превышен лимит запросов с одного IP" };
    }
  }

  return validateSession(token);
}