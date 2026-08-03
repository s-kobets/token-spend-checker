"use strict";

const RATE_LIMIT_WINDOW = 1000; // 1 second window in milliseconds
const MAX_REQUESTS_PER_WINDOW = 5;
const CLEANUP_INTERVAL = 60000; // clean up every 60 seconds

// In-memory store for rate limiter data per IP.
// Each entry is an object: { count, windowStart, lastRequest }
const rateLimiterMap = new Map();

// Middleware function to validate session and rate-limit requests per IP.
function validateSession(req, res, next) {
  // Determine client IP (adjust if behind proxies)
  const ip = req.ip || req.connection.remoteAddress;
  const now = Date.now();

  // Retrieve or initialize rate limiting data for this IP.
  let entry = rateLimiterMap.get(ip);
  if (!entry) {
    // Create a new entry for this IP.
    entry = { count: 1, windowStart: now, lastRequest: now };
    rateLimiterMap.set(ip, entry);
  } else {
    // Handle current request within the rate limit window.
    // If we're outside the window, reset the count.
    if (now - entry.windowStart > RATE_LIMIT_WINDOW) {
      entry.count = 1;
      entry.windowStart = now;
      entry.lastRequest = now;
    } else {
      entry.count++;
      entry.lastRequest = now;
    }
  }

  // If the number of requests exceeds the allowed limit, block the request.
  if (entry.count > MAX_REQUESTS_PER_WINDOW) {
    res.status(429).send("Too Many Requests");
    return;
  }

  // Dummy session validation logic – replace with actual session/token check.
  // For example, you might check for the existence of req.session.user or a valid auth header.
  if (!req.session || !req.session.user) {
    res.status(401).send("Invalid session");
    return;
  }

  // All good – proceed to next middleware.
  next();
}

// Periodically clean up stale entries from the rateLimiterMap to prevent memory leaks.
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  // Remove entries that haven't seen a request in the last 2 seconds.
  for (const [ip, entry] of rateLimiterMap) {
    if (now - entry.lastRequest > 2 * RATE_LIMIT_WINDOW) {
      rateLimiterMap.delete(ip);
    }
  }
}, CLEANUP_INTERVAL);

// Allow Node.js to exit if this is the only active timer.
cleanupInterval.unref();

// Middleware factory for role verification.
// This middleware depends on validateSession – it invokes session validation first.
function verifyUserRole(requiredRole) {
  return function (req, res, next) {
    // First, validate the session.
    validateSession(req, res, function () {
      // Assuming req.session.user.roles is an array of roles.
      if (
        req.session &&
        req.session.user &&
        Array.isArray(req.session.user.roles) &&
        req.session.user.roles.includes(requiredRole)
      ) {
        next();
      } else {
        res.status(403).send("Forbidden: Insufficient permissions");
      }
    });
  };
}

module.exports = {
  validateSession,
  verifyUserRole
};