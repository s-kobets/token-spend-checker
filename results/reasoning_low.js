'use strict';

const rateLimitMap = new Map();
const MAX_REQUESTS_PER_SECOND = 5;
const WINDOW_MS = 1000;

// Запуск периодической уборки просроченных записей каждые 2 секунды
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of rateLimitMap.entries()) {
    // Если окно запроса истекло, удаляем запись
    if (now - record.startTime > WINDOW_MS) {
      rateLimitMap.delete(ip);
    }
  }
}, 2000);

// Останавливаем уборку при завершении работы модуля (на случай утечки памяти)
function stopCleanup() {
  clearInterval(cleanupInterval);
}

// Функция проверки лимита запросов для конкретного IP с защитой от race-условий.
// Из-за однопоточности Node.js операции над Map атомарны, но для особо сложных случаев можно
// использовать дополнительные механизмы синхронизации.
function isRateLimited(ip) {
  const now = Date.now();

  // Используем встроенные операции, так как они выполняются последовательно.
  const record = rateLimitMap.get(ip);
  if (!record) {
    // Создаем новую запись для IP
    rateLimitMap.set(ip, { startTime: now, count: 1 });
    return false;
  } else {
    if (now - record.startTime > WINDOW_MS) {
      // Если время окна истекло, сбрасываем счетчик и время
      rateLimitMap.set(ip, { startTime: now, count: 1 });
      return false;
    } else {
      // Внутри текущего окна, увеличиваем счетчик
      record.count += 1;
      if (record.count > MAX_REQUESTS_PER_SECOND) {
        return true;
      }
      // Обновляем запись
      rateLimitMap.set(ip, record);
      return false;
    }
  }
}

// Функция валидации сессии (заглушка, должна быть реализована по логике вашего проекта)
function validateSession(sessionToken) {
  // Здесь должна быть логика валидации токена сессии (например, обращение к базе данных или кэш)
  // Для примера мы симулируем успешную валидацию, если токен существует (не пустой)
  return Boolean(sessionToken);
}

// Функция проверки роли пользователя, которая зависит от validateSession
// Здесь добавлена защита от DDoS с использованием in-memory rate limiter.
// ip параметр — IP адрес пользователя для rate limiting.
function verifyUserRole(request) {
  const ip = request.ip;
  const sessionToken = request.sessionToken;
  const requiredRole = request.requiredRole;  // например, 'admin', 'editor' и т.д.

  // Проверка лимита запросов по IP
  if (isRateLimited(ip)) {
    throw new Error('Too many requests from this IP. Please try again later.');
  }

  // Валидация сессии
  if (!validateSession(sessionToken)) {
    throw new Error('Invalid session.');
  }

  // Далее должна быть логика проверки роли пользователя.
  // Например, можно предположить, что sessionToken содержит информацию о пользователе:
  // Здесь для простоты мы симулируем: если token включает требуемую роль, то доступ разрешён.
  // В реальном проекте эта логика будет сложнее – возможно, обращение к базе данных.
  if (sessionToken.indexOf(requiredRole) === -1) {
    throw new Error('Insufficient permissions.');
  }

  // Если все проверки пройдены – возвращаем success
  return { success: true };
}

// Экспорт функций модуля, а также функцию для закрытия периодической уборки.
module.exports = {
  verifyUserRole,
  validateSession,
  stopCleanup
};

// Обработка завершения процесса для избежания утечек памяти
process.on('exit', () => {
  stopCleanup();
});
process.on('SIGINT', () => {
  stopCleanup();
  process.exit();
});
process.on('SIGTERM', () => {
  stopCleanup();
  process.exit();
});
