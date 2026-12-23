// Every call goes to "/api/...". In development, vite.config.js forwards it to the gateway.
const TOKEN_KEY = "campusfix_token";
const USER_KEY = "campusfix_user";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status; // 0 means the server could not be reached
  }
}

export function loadSession() {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const user = JSON.parse(sessionStorage.getItem(USER_KEY) || "null");
    return token && user ? { token, user } : null;
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Storage can be blocked. The session then lasts only until the page is reloaded.
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {
    // nothing to clear
  }
}

async function request(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check that the gateway is running.");
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // the answer had no JSON body
  }
  if (!response.ok) {
    throw new ApiError(response.status, (data && data.error) || `Request failed (${response.status})`);
  }
  return data;
}

export const login = (email, password) =>
  request("/auth/login", { method: "POST", body: { email, password } });

export const register = (profile) =>
  request("/auth/register", { method: "POST", body: profile });

export const listComplaints = (token, status) =>
  request(`/handler/complaints${status ? `?status=${encodeURIComponent(status)}` : ""}`, { token });

export const changeStatus = (token, id, status, note) =>
  request(`/handler/complaints/${id}/status`, {
    method: "PATCH",
    token,
    body: note ? { status, note } : { status },
  });

// ---- Dashboard v2 ----
export const pendingEscalations = (token) =>
  request("/admin/escalations/pending", { token });

// The id in the path is the COMPLAINT id, not the escalation id.
export const decideEscalation = (token, complaintId, approve, note) =>
  request(`/admin/escalations/${complaintId}/${approve ? "approve" : "reject"}`, {
    method: "POST",
    token,
    body: note ? { note } : {},
  });

export const revealIdentity = (token, complaintId, reason) =>
  request(`/admin/complaints/${complaintId}/reveal`, {
    method: "POST",
    token,
    body: { reason },
  });

// No token: this endpoint is public.
export const publicStats = () => request("/public/stats");
export const publicLeadership = () => request("/public/leadership");
export const publicRouting = () => request("/public/routing");

// ---- Student site ----
export const createComplaint = (token, body) =>
  request("/complaints", { method: "POST", token, body });

export const myComplaints = (token) => request("/complaints/mine", { token });

export const confirmFix = (token, id, fixed, note) =>
  request(`/complaints/${id}/confirm`, {
    method: "POST",
    token,
    body: note ? { fixed, note } : { fixed },
  });

// ---- Answer flow and unassigned complaints ----
export const addDetail = (token, id, detail, aboutRole) =>
  request(`/complaints/${id}/details`, {
    method: "POST",
    token,
    body: aboutRole ? { detail, about_role: aboutRole } : { detail },
  });

export const unassignedComplaints = (token) => request("/admin/complaints/unassigned", { token });
export const orgRoles = (token) => request("/admin/org-roles", { token });
export const assignComplaint = (token, id, handlerOrgId, note) =>
  request(`/admin/complaints/${id}/assign`, {
    method: "POST",
    token,
    body: note ? { handler_org_id: handlerOrgId, note } : { handler_org_id: handlerOrgId },
  });

export const cancelComplaint = (token, id) =>
  request(`/complaints/${id}/cancel`, { method: "POST", token });
