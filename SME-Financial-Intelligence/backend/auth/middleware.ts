import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import fs from 'node:fs';
import path from 'node:path';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  isDemo: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (cfg.projectId) return String(cfg.projectId);
    }
  } catch {
    // Fallback below
  }
  return process.env.FIREBASE_PROJECT_ID || 'conductive-adapter-n6t0w';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  )
);

/**
 * Verifies Firebase Auth ID tokens cryptographically using Google's Secure Token JWKS.
 * Enforces strict user-level tenant isolation on every protected API endpoint.
 * Also supports an explicitly isolated demo workspace tenant (`demo-workspace`)
 * when requested via `X-Workspace-Mode: demo` (never shares data with real Google accounts).
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const workspaceMode = String(req.headers['x-workspace-mode'] || '').toLowerCase();

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token.' });
      return;
    }
    try {
      const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
        issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
        audience: FIREBASE_PROJECT_ID,
      });

      const uid = String(payload.sub || '');
      if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        res.status(401).json({ error: 'Invalid user identifier in token.' });
        return;
      }

      req.user = {
        uid,
        email: String(payload.email || `${uid}@users.local`),
        name: String(payload.name || payload.email || 'Finance User'),
        isDemo: false,
      };
      next();
      return;
    } catch (err) {
      console.error('Firebase token verification failed:', err instanceof Error ? err.message : err);
      res.status(401).json({ error: 'Session expired or invalid Google login token. Please sign in again.' });
      return;
    }
  }

  if (workspaceMode === 'demo') {
    req.user = {
      uid: 'demo-workspace-isolated',
      email: 'finance.demo@ledgerpulse.local',
      name: 'Demo Finance Lead',
      isDemo: true,
    };
    next();
    return;
  }

  res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
}
