import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { authApi } from "../api/auth";
import type { User } from "../api/client";
import { closeScene } from "../lib/stage";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string, language?: "en" | "es" | "ja") => Promise<void>;
  updateLanguage: (language: "en" | "es" | "ja") => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    authApi
      .me()
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const signedIn = await authApi.login(email, password);
    await closeScene();
    setUser(signedIn);
  }, []);

  const register = useCallback(
    async (email: string, password: string, name: string, language?: "en" | "es" | "ja") => {
      const registered = await authApi.register(email, password, name, language);
      await closeScene();
      setUser(registered);
    },
    [],
  );

  const updateLanguage = useCallback(async (language: "en" | "es" | "ja") => {
    const updated = await authApi.updateMe({ language });
    setUser(updated);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      await closeScene();
      setUser(null);
      // Whoever signs in next on this tab must not see what this person had loaded.
      queryClient.clear();
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, updateLanguage, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
