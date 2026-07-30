"use strict";
const rateCache = new Map(), WINDOW = 1000, MAX = 5;
setInterval(() => { 
  const now = Date.now(); 
  for (const [ip, rec] of rateCache.entries()) 
    if (now - rec.ts >= WINDOW) rateCache.delete(ip); 
}, WINDOW);
function validateSession(req) {
  const ip = req.ip || req.connection?.remoteAddress || '';
  const now = Date.now();
  let rec = rateCache.get(ip);
  if (!rec || now - rec.ts >= WINDOW) rec = { ct: 1, ts: now };
  else {
    if (rec.ct >= MAX) throw new Error("Rate limit exceeded");
    rec.ct++;
  }
  rateCache.set(ip, rec);
  const token = req.headers?.authorization;
  if (!token) throw new Error("Invalid session");
  return { token, role: "user" };
}
function verifyUserRole(req, requiredRole) {
  const session = validateSession(req);
  if (session.role !== requiredRole) throw new Error("Access Denied");
  return true;
}
module.exports = { validateSession, verifyUserRole };