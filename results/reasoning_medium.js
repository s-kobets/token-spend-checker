// micro_auth.js

// In-memory rate limiter storage (Map with IP as key)
// Each record: { count: Number, windowStart: Number, timeout: TimeoutObject }
const rateLimiter = new Map();

// Configuration for rate limiting
const MAX_REQUESTS_PER_SECOND = 5;
const WINDOW_DURATION_MS = 1000;

/**
 * Dummy function to validate session token.
 * Replace this implementation with real session verification logic.
 */
function isValidSession(token) {
  // In a real-world scenario, you would verify the token signature,
  // check expiration, and retrieve associated user info.
  // Here we simply treat the token 'valid-token' as valid.
  return token === 'valid-token';
}

/**
 * Middleware to validate session and apply in-memory rate limiting.
 * Protects against DDoS by limiting to MAX_REQUESTS_PER_SECOND per IP.
 * Handles race-conditions (all modifications are done synchronously)
 * and prevents memory leaks by cleaning up expired entries.
 */
function validateSession(req, res, next) {
  try {
    // Extract client IP safely
    const ip = (req.headers['x-forwarded-for'] || req.connection.remoteAddress || '').split(',')[0].trim();
    const now = Date.now();

    // Use a minimal critical section thanks to Node.js single-threaded nature.
    // To be extra cautious in asynchronous contexts, all updates in this block are synchronous.
    let record = rateLimiter.get(ip);
    if (record) {
      if (now - record.windowStart < WINDOW_DURATION_MS) {
        // Within same window
        if (record.count >= MAX_REQUESTS_PER_SECOND) {
          return res.status(429).send('Too Many Requests');
        }
        record.count++;
      } else {
        // Window expired; reset count and windowStart.
        clearTimeout(record.timeout); // Clear previous scheduled cleanup.
        record.count = 1;
        record.windowStart = now;
        // Schedule cleanup after WINDOW_DURATION_MS to avoid memory leaks.
        record.timeout = setTimeout(() => {
          rateLimiter.delete(ip);
        }, WINDOW_DURATION_MS + 100);
      }
    } else {
      // No record exists yet for this IP; create new entry.
      const timeout = setTimeout(() => {
        rateLimiter.delete(ip);
      }, WINDOW_DURATION_MS + 100);
      record = { count: 1, windowStart: now, timeout };
      rateLimiter.set(ip, record);
    }
    
    // Validate session using an authorization header.
    // Ensure header name is case-insensitive.
    const token = req.headers['authorization'];
    if (!token || !isValidSession(token)) {
      return res.status(401).send('Invalid or missing session token');
    }
    
    // Optionally, attach user info to the request object.
    // In a real implementation, this data would come from decoding the token.
    req.user = { id: 'user123', role: 'user' }; // Example user object

    next();
  } catch (err) {
    // General error handling for unexpected errors.
    return res.status(500).send('Internal Server Error');
  }
}

/**
 * Middleware to verify a user's role.
 * Depends on validateSession to provide a valid session and user information.
 * Usage: app.get('/protected', verifyUserRole('admin'), (req, res) => { ... });
 */
function verifyUserRole(requiredRole) {
  return function (req, res, next) {
    // First, validate the session.
    validateSession(req, res, function () {
      // Check if the user exists and has the required role.
      if (req.user && req.user.role === requiredRole) {
        return next();
      }
      return res.status(403).send('Forbidden: Insufficient permissions');
    });
  };
}

module.exports = {
  validateSession,
  verifyUserRole
};