// src/auth/AuthContext.tsx
import React, { createContext, useContext, useState } from "react";
import { apiRequest } from "../api/client";
import type { User } from "../types/api";

interface AuthContextValue {
  user: User | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    localStorage.getItem("access_token")
  );
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem("user_profile");
    return raw ? (JSON.parse(raw) as User) : null;
  });

  async function login(email: string, password: string) {
    const tokens = await apiRequest<{ access: string; refresh: string }>("/auth/login/", {
      method: "POST",
      body: { email, password },
    });
    localStorage.setItem("access_token", tokens.access);
    setAccessToken(tokens.access);

    const me = await apiRequest<User>("/auth/me/", { token: tokens.access });
    localStorage.setItem("user_profile", JSON.stringify(me));
    setUser(me);
  }

  function logout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("user_profile");
    setAccessToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, accessToken, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}