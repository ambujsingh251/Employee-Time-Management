const authView = document.getElementById('authView');
const dashboardView = document.getElementById('dashboardView');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const formMessage = document.getElementById('formMessage');
const tokenKey = 'timetrack_token';
let currentUser = null;
let activeEntry = null;
let entries = [];
let timerId = null;

async function api(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = localStorage.getItem(tokenKey);
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && url !== '/api/auth/login' && url !== '/api/auth/register') logout(false);
    throw new Error(data.message || 'Request failed.');
  }
  return data;
}

function showMessage(message, success = false) {
  formMessage.textContent = message;
  formMessage.className = success ? 'message success' : 'message';
}

function setTab(tab) {
  const login = tab === 'login';
  loginForm.hidden = !login;
  registerForm.hidden = login;
  document.getElementById('loginTab').classList.toggle('active', login);
  document.getElementById('registerTab').classList.toggle('active', !login);
  showMessage('');
}

document.getElementById('loginTab').addEventListener('click', () => setTab('login'));
document.getElementById('registerTab').addEventListener('click', () => setTab('register'));

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = loginForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('loginEmail').value.trim(),
        password: document.getElementById('loginPassword').value
      })
    });
    localStorage.setItem(tokenKey, result.token);
    currentUser = result.user;
    await openDashboard();
  } catch (error) { showMessage(error.message); }
  finally { button.disabled = false; }
});

registerForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = registerForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('registerName').value.trim(),
        email: document.getElementById('registerEmail').value.trim(),
        department: document.getElementById('registerDepartment').value.trim(),
        password: document.getElementById('registerPassword').value
      })
    });
    localStorage.setItem(tokenKey, result.token);
    currentUser = result.user;
    await openDashboard();
  } catch (error) { showMessage(error.message); }
  finally { button.disabled = false; }
});

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${mins}m`;
}

function formatClock(date) {
  return date ? new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
}

function formatDate(date) {
  return new Date(date).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

function entryMinutes(entry) {
  if (entry.durationMinutes) return entry.durationMinutes;
  if (entry.clockOut) return Math.max(0, Math.floor((new Date(entry.clockOut) - new Date(entry.clockIn)) / 60000));
  return Math.max(0, Math.floor((Date.now() - new Date(entry.clockIn)) / 60000));
}

function updateSummary() {
  const now = new Date();
  const today = now.toDateString();
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const todayMinutes = entries.filter(entry => new Date(entry.clockIn).toDateString() === today).reduce((sum, entry) => sum + entryMinutes(entry), 0);
  const weekMinutes = entries.filter(entry => new Date(entry.clockIn) >= weekStart).reduce((sum, entry) => sum + entryMinutes(entry), 0);
  document.getElementById('todayHours').textContent = formatDuration(todayMinutes);
  document.getElementById('weekHours').textContent = formatDuration(weekMinutes);
  document.getElementById('todayDate').textContent = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function renderEntries() {
  const body = document.getElementById('entriesTable');
  document.getElementById('recordCount').textContent = `${entries.length} record${entries.length === 1 ? '' : 's'}`;
  if (!entries.length) {
    body.innerHTML = '<tr><td colspan="5" class="empty-cell">No attendance records yet.</td></tr>';
    return;
  }
  body.innerHTML = entries.map(entry => {
    const isOpen = !entry.clockOut;
    return `<tr><td>${formatDate(entry.clockIn)}</td><td>${formatClock(entry.clockIn)}</td><td>${formatClock(entry.clockOut)}</td><td>${formatDuration(entryMinutes(entry))}</td><td><span class="pill ${isOpen ? 'open' : ''}">${isOpen ? 'In progress' : 'Completed'}</span></td></tr>`;
  }).join('');
}

function renderStatus() {
  const clockIn = document.getElementById('clockInButton');
  const clockOut = document.getElementById('clockOutButton');
  const status = document.getElementById('statusValue');
  const detail = document.getElementById('statusDetail');
  const dot = document.getElementById('liveDot');
  clockIn.disabled = Boolean(activeEntry);
  clockOut.disabled = !activeEntry;
  status.textContent = activeEntry ? 'Clocked in' : 'Not clocked in';
  detail.textContent = activeEntry ? `Started at ${formatClock(activeEntry.clockIn)}` : 'Start when you are ready';
  document.getElementById('timerCaption').textContent = activeEntry ? `Started at ${formatClock(activeEntry.clockIn)}` : 'You are currently off the clock.';
  dot.classList.toggle('active', Boolean(activeEntry));
  updateTimer();
}

function updateTimer() {
  if (!activeEntry) {
    document.getElementById('timerValue').textContent = '00:00:00';
    return;
  }
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(activeEntry.clockIn)) / 1000));
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const remainder = String(seconds % 60).padStart(2, '0');
  document.getElementById('timerValue').textContent = `${hours}:${minutes}:${remainder}`;
}

async function loadDashboardData() {
  const [statusResult, entriesResult] = await Promise.all([api('/api/time/status'), api('/api/time/entries')]);
  activeEntry = statusResult.active;
  entries = entriesResult.entries;
  updateSummary();
  renderEntries();
  renderStatus();
}

async function openDashboard() {
  authView.hidden = true;
  dashboardView.hidden = false;
  document.getElementById('userName').textContent = currentUser.name;
  document.getElementById('headingName').textContent = currentUser.name.split(' ')[0];
  document.getElementById('profileName').textContent = currentUser.name;
  document.getElementById('profileEmail').textContent = currentUser.email;
  document.getElementById('profileDepartment').textContent = currentUser.department || 'General';
  document.getElementById('profileRole').textContent = currentUser.role === 'admin' ? 'Administrator' : 'Employee';
  document.getElementById('adminPanel').hidden = currentUser.role !== 'admin';
  await loadDashboardData();
  if (currentUser.role === 'admin') await loadEmployees();
  clearInterval(timerId);
  timerId = setInterval(() => {
    updateTimer();
    if (activeEntry) updateSummary();
  }, 1000);
}

async function loadEmployees() {
  const result = await api('/api/admin/employees');
  const body = document.getElementById('employeesTable');
  if (!result.employees.length) {
    body.innerHTML = '<tr><td colspan="4" class="empty-cell">No employees found.</td></tr>';
    return;
  }
  body.innerHTML = result.employees.map(employee => `<tr><td>${escapeHtml(employee.name)}</td><td>${escapeHtml(employee.email)}</td><td>${escapeHtml(employee.department || 'General')}</td><td><button class="delete-button" data-id="${employee._id}" type="button">Remove</button></td></tr>`).join('');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

document.getElementById('clockInButton').addEventListener('click', async () => {
  try {
    await api('/api/time/clock-in', { method: 'POST', body: '{}' });
    await loadDashboardData();
  } catch (error) { alert(error.message); }
});

document.getElementById('clockOutButton').addEventListener('click', async () => {
  try {
    await api('/api/time/clock-out', { method: 'POST', body: '{}' });
    await loadDashboardData();
  } catch (error) { alert(error.message); }
});

document.getElementById('employeeForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    await api('/api/admin/employees', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('employeeName').value.trim(),
        email: document.getElementById('employeeEmail').value.trim(),
        department: document.getElementById('employeeDepartment').value.trim(),
        password: document.getElementById('employeePassword').value
      })
    });
    form.reset();
    await loadEmployees();
  } catch (error) { alert(error.message); }
  finally { button.disabled = false; }
});

document.getElementById('employeesTable').addEventListener('click', async event => {
  const button = event.target.closest('[data-id]');
  if (!button || !confirm('Remove this employee and their attendance records?')) return;
  try {
    await api(`/api/admin/employees/${button.dataset.id}`, { method: 'DELETE' });
    await loadEmployees();
  } catch (error) { alert(error.message); }
});

document.getElementById('exportButton').addEventListener('click', () => {
  if (!entries.length) return alert('There are no attendance records to export.');
  const rows = [['Date', 'Clock in', 'Clock out', 'Duration (minutes)'], ...entries.map(entry => [formatDate(entry.clockIn), formatClock(entry.clockIn), formatClock(entry.clockOut), entryMinutes(entry)])];
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'my-attendance.csv';
  link.click();
  URL.revokeObjectURL(url);
});

function logout(clearToken = true) {
  if (clearToken) localStorage.removeItem(tokenKey);
  clearInterval(timerId);
  currentUser = null;
  activeEntry = null;
  entries = [];
  dashboardView.hidden = true;
  authView.hidden = false;
  setTab('login');
}

document.getElementById('logoutButton').addEventListener('click', () => logout());

(async function init() {
  const token = localStorage.getItem(tokenKey);
  if (!token) return;
  try {
    const result = await api('/api/auth/me');
    currentUser = result.user;
    await openDashboard();
  } catch (error) {
    localStorage.removeItem(tokenKey);
  }
})();
