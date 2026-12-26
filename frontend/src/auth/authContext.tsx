import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { apiRequest, registerTokenHooks } from "../api/client";
import type { User, UserRole } from "../types/api";

interface AuthContextValue {
  user: User | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<User>;
  register: (
    email: string,
    password: string,
    role: "ATTENDEE" | "ORGANIZER"
  ) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ACCESS_KEY = "et_access_token";
const REFRESH_KEY = "et_refresh_token";
const USER_KEY = "et_user_profile";

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    localStorage.getItem(ACCESS_KEY)
  );
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  });

  const accessRef = useRef<string | null>(localStorage.getItem(ACCESS_KEY));
  const refreshRef = useRef<string | null>(localStorage.getItem(REFRESH_KEY));

  function clearSession() {
    accessRef.current = null;
    refreshRef.current = null;
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    setAccessToken(null);
    setUser(null);
  }

  function logout() {
    clearSession();
  }

  useEffect(() => {
    registerTokenHooks({
      getAccess: () => accessRef.current,
      getRefresh: () => refreshRef.current,
      onTokensRefreshed: (nextAccess) => {
        accessRef.current = nextAccess;
        localStorage.setItem(ACCESS_KEY, nextAccess);
        setAccessToken(nextAccess);
      },
      onUnauthorized: () => {
        clearSession();
      },
    });
  }, []);

  async function login(email: string, password: string): Promise<User> {
    const tokens = await apiRequest<{ access: string; refresh: string }>("/auth/login/", {
      method: "POST",
      auth: false,
      body: { email, password },
    });

    accessRef.current = tokens.access;
    refreshRef.current = tokens.refresh;
    localStorage.setItem(ACCESS_KEY, tokens.access);
    localStorage.setItem(REFRESH_KEY, tokens.refresh);
    setAccessToken(tokens.access);

    const me = await apiRequest<User>("/auth/me/", { auth: true });
    localStorage.setItem(USER_KEY, JSON.stringify(me));
    setUser(me);
    return me;
  }

  async function register(
    email: string,
    password: string,
    role: "ATTENDEE" | "ORGANIZER"
  ): Promise<User> {
    await apiRequest<{ id: number; email: string; role: UserRole }>("/auth/register/", {
      method: "POST",
      auth: false,
      body: { email, password, role },
    });
    return login(email, password);
  }

  return (
    <AuthContext.Provider value={{ user, accessToken, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}