async function json(res) {
  const text = await res.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw Object.assign(new Error('Invalid server response'), { status: res.status });
    }
  }
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Server returned ${res.status}`), { status: res.status, data });
  }
  return data;
}

export const api = {
  me: () => fetch('/api/auth/me').then(json),
  register: (body) => fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json),
  login: (body) => fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json),
  logout: () => fetch('/api/auth/logout', { method: 'POST' }).then(json),
  bundle: () => fetch('/api/bundle').then(json),
  saveAnswer: (sectionId, questionId, answer) => fetch(`/api/answers/${sectionId}/${questionId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer }) }).then(json),
  getAnswerHistory: (sectionId, questionId) => fetch(`/api/answers/${sectionId}/${questionId}/history`).then(json),
  restoreAnswer: (sectionId, questionId, historyId) => fetch(`/api/answers/${sectionId}/${questionId}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ historyId }) }).then(json),
  deleteAnswerHistory: (sectionId, questionId, historyId) => fetch(`/api/answers/${sectionId}/${questionId}/history/${historyId}`, { method: 'DELETE' }).then(json),
  clearAnswerHistory: (sectionId, questionId) => fetch(`/api/answers/${sectionId}/${questionId}/history`, { method: 'DELETE' }).then(json),
  saveProgress: (progress) => fetch('/api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(progress) }).then(json),
  saveNote: (questionId, note) => fetch(`/api/notes/${questionId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) }).then(json),
  saveTags: (sectionId, questionId, tags) => fetch(`/api/tags/${sectionId}/${questionId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tags }) }).then(json),
};
