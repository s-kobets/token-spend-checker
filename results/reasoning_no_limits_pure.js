"use strict";

const RATE_LIMIT_WINDOW_MS = 1000; // 1 second
const MAX_REQUESTS_PER_WINDOW = 5;
const CLEANUP_INTERVAL_MS = 60 * 1000; // 1 minute

// In-memory store for rate limiting data per IP
// Structure: { count: number, lastTimestamp: number }
const rateLimiter = new Map();

// Periodically clean up stale IP records to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [ip, data] of rateLimiter.entries()) {
    if (now - data.lastTimestamp > RATE_LIMIT_WINDOW_MS) {
      rateLimiter.delete(ip);
    }
  }
}, CLEANUP_INTERVAL_MS);

// Middleware to validate session and apply in-memory rate limiting,
// protecting against DDoS attack (max 5 requests per second per IP).
function validateSession(req, res, next) {
  // Identify the client IP. Check various common properties.
  const ip =
    (req.ip) ||
    (req.connection && req.connection.remoteAddress) ||
    (req.headers['x-forwarded-for'] ? req.headers['x-forwarded-for'].split(',')[0].trim() : null) ||
    'unknown';
  const now = Date.now();

  // Use a synchronous read/update from the in-memory map.
  let data = rateLimiter.get(ip);
  if (!data) {
    // No record exists: Create a new one.
    data = { count: 1, lastTimestamp: now };
    rateLimiter.set(ip, data);
  } else {
    // If outside the time window, reset the counter.
    if (now - data.lastTimestamp > RATE_LIMIT_WINDOW_MS) {
      data.count = 1;
      data.lastTimestamp = now;
    } else {
      // Within the window, increment the request count.
      data.count += 1;
    }
  }

  // Enforce rate limit: More than MAX_REQUESTS_PER_WINDOW within the window.
  if (data.count > MAX_REQUESTS_PER_WINDOW) {
    return res.status(429).send('Too Many Requests');
  }

  // Session validation logic.
  // For this example, we assume a session token is passed in the "authorization" header.
  const sessionToken = req.headers['authorization'];
  if (!sessionToken) {
    return res.status(401).send('Unauthorized: No session token provided');
  }
  // Simulate session token verification.
  if (!isValidSessionToken(sessionToken)) {
    return res.status(401).send('Unauthorized: Invalid session token');
  }

  // If all validations pass, proceed to the next middleware or route handler.
  next();
}

// Dummy function simulating session token verification.
// In a real implementation, this should check token expiry, signature, etc.
function isValidSessionToken(token) {
  // For demonstration purposes, only the token 'VALID_TOKEN' is accepted.
  return token === 'VALID_TOKEN';
}

// Function to verify the user's role.
// This middleware depends on validateSession being executed beforehand.
function verifyUserRole(req, res, next) {
  // Extract user role from the session or token.
  // For this example, we'll use a dummy extraction based on the token.
  const userRole = extractUserRole(req.headers['authorization']);
  if (userRole !== 'admin') {
    return res.status(403).send('Forbidden: Insufficient privileges');
  }
  next();
}

// Dummy helper to extract a user's role from the token.
// In a real-world scenario, this might decode a JWT or query a session store.
function extractUserRole(token) {
  // For demonstration, if the token is 'VALID_TOKEN', we treat the user as an admin.
  return token === 'VALID_TOKEN' ? 'admin' : 'user';
}

module.exports = { validateSession, verifyUserRole };