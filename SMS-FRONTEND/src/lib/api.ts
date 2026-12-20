import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5000/api" : "/api"),
  withCredentials: true,
  headers: { "X-Requested-With": "XMLHttpRequest" },
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const url = err.config?.url || "";
    const isAuthRequest = url.includes("/auth/");
    // Only force-logout/redirect when an already-authenticated session expires,
    // NOT on login attempts — otherwise a failed login reloads the whole page.
    if (err.response?.status === 401 && !isAuthRequest) {
      localStorage.removeItem("eduflow_user");
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);

export default api;
