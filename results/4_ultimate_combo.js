"use strict";
const jwt = require('jsonwebtoken');

const rateLimitMap = {};

function rateLimiter(ip) {
  const now = Date.now();
  if (!rateLimitMap[ip]) {
    rateLimitMap[ip] = [];
  }
  rateLimitMap[ip] = rateLimitMap[ip].filter(timestamp => now - timestamp < 1000);
  if (rateLimitMap[ip].length >= 5) {
    return false;
  }
  rateLimitMap[ip].push(now);
  return true;
}

function validateSession(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  if (!rateLimiter(ip)) {
    return res.status(429).json({ error: 'Too many requests from this IP' });
  }
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Authorization header missing' });
  }
  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Token missing' });
  }
  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    req.user = decoded;
    next();
  });
}

function verifyUserRole(requiredRole) {
  return function(req, res, next) {
    if (!req.user || req.user.role !== requiredRole) {
      return res.status(403).json({ error: 'Access denied' });
    }
    next();
  };
}

module.exports = {
  validateSession,
  verifyUserRole
};