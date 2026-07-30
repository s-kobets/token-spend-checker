"use strict";

const jwt = require('jsonwebtoken');

// Configuration for rate limiting
const RATE_LIMIT_MAX = 5; // max requests per window
const RATE_LIMIT_WINDOW_MS = 1000; // 1 second time window

// In-memory store for rate limiting data per IP
const rateLimiters = {};

// Helper function: Checks if a given IP is within rate limit.
// Returns true if request should be allowed, false otherwise.
function checkRateLimit(ip) {
  const now = Date.now();
  if (!rateLimiters[ip]) {
    rateLimiters[ip] = { count: 1, windowStart: now };
    return true;
  }
  const entry = rateLimiters[ip];
  if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    // Reset the window if the time interval has passed
    entry.windowStart = now;
    entry.count = 1;
    return true;
  } else {
    if (entry.count < RATE_LIMIT_MAX) {
      entry.count += 1;
      return true;
    } else {
      return false;
    }
  }
}

// Function that validates the session with DDoS protection.
// Expects the JWT token to be provided in the "Authorization" header in the format "Bearer <token>".
function validateSession(req, res, next) {
  // Obtain the requester's IP address.
  const ip = req.ip || req.connection.remoteAddress;
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'Too many requests, please try again later.' });
    return;
  }

  // Extract token from the "Authorization" header.
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    res.status(401).json({ error: 'No token provided.' });
    return;
  }

  // Verify the JWT token.
  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      res.status(401).json({ error: 'Invalid token.' });
      return;
    }
    req.user = decoded;
    next();
  });
}

// Function that verifies if a user's role matches the required role.
// Depends on validateSession to ensure that the session is valid.
function verifyUserRole(requiredRole) {
  return (req, res, next) => {
    validateSession(req, res, () => {
      if (!req.user || req.user.role !== requiredRole) {
        res.status(403).json({ error: 'Forbidden: insufficient privileges.' });
        return;
      }
      next();
    });
  };
}

module.exports = {
  validateSession,
  verifyUserRole
};